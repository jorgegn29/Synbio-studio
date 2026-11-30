/* ============================================================================
   SynBio Studio — Interactive Circuit Canvas (Drag & Drop)
   Benchling/SnapGene-style visual genetic circuit designer
   ============================================================================ */

(function () {
  'use strict';

  // ────────────────────────────────────────────────────────────────
  // SBOL Visual 3.0 Compliant Glyphs
  // Delegates to SBOLVisual engine (sbol-visual-engine.js) for
  // high-fidelity rendering per sbolstandard.org specification
  // Fallback inline glyphs included for pre-engine loading
  // ────────────────────────────────────────────────────────────────

  /**
   * Helper: wraps SBOLVisual glyph draw call into the legacy
   * draw(ctx, x, y, w, h, selected) signature used by CircuitCanvas.
   * x,y here = top-left corner; SBOLVisual uses center coords.
   */
  function _sbolDraw(type, fallbackColor) {
    return function (ctx, x, y, w, h, selected) {
      const SV = window.SBOLVisual;
      if (SV && SV.GLYPH_REGISTRY && SV.GLYPH_REGISTRY[type]) {
        const glyph = SV.GLYPH_REGISTRY[type];
        const cx = x + w / 2;
        const cy = y + h / 2;
        const color = selected ? '#58a6ff' : glyph.color;
        if (selected) {
          ctx.save();
          ctx.shadowColor = '#58a6ff';
          ctx.shadowBlur = 10;
        }
        glyph.draw(ctx, cx, cy, w, h, color);
        if (selected) ctx.restore();
      } else {
        // Minimal fallback if engine not yet loaded
        ctx.save();
        ctx.strokeStyle = selected ? '#58a6ff' : fallbackColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
        ctx.restore();
      }
    };
  }

  const SBOL_GLYPHS = {
    promoter: {
      color: '#3fb950',
      label: 'Promoter',
      width: 50, height: 36,
      draw: _sbolDraw('promoter', '#3fb950')
    },
    enhancer: {
      color: '#2ea043',
      label: 'Enhancer',
      width: 56, height: 34,
      draw: _sbolDraw('enhancer', '#2ea043')
    },
    operator: {
      color: '#bc8cff',
      label: 'Operator',
      width: 50, height: 36,
      draw: _sbolDraw('operator', '#bc8cff')
    },
    riboswitch: {
      color: '#8b5cf6',
      label: 'Riboswitch',
      width: 56, height: 36,
      draw: _sbolDraw('riboswitch', '#8b5cf6')
    },
    aptamer: {
      color: '#a371f7',
      label: 'Aptamer',
      width: 54, height: 34,
      draw: _sbolDraw('aptamer', '#a371f7')
    },
    ribozyme: {
      color: '#6f42c1',
      label: 'Ribozyme',
      width: 54, height: 34,
      draw: _sbolDraw('ribozyme', '#6f42c1')
    },
    rbs: {
      color: '#58a6ff',
      label: 'RBS',
      width: 50, height: 36,
      draw: _sbolDraw('rbs', '#58a6ff')
    },
    spacer: {
      color: '#7d8590',
      label: 'Spacer',
      width: 42, height: 28,
      draw: _sbolDraw('spacer', '#7d8590')
    },
    scar: {
      color: '#6e7681',
      label: 'Scar',
      width: 38, height: 26,
      draw: _sbolDraw('scar', '#6e7681')
    },
    linker: {
      color: '#8b949e',
      label: 'Linker',
      width: 42, height: 26,
      draw: _sbolDraw('linker', '#8b949e')
    },
    cds: {
      color: '#d29922',
      label: 'CDS / Gene',
      width: 50, height: 36,
      draw: _sbolDraw('cds', '#d29922')
    },
    sgrna: {
      color: '#0ea5e9',
      label: 'sgRNA',
      width: 52, height: 34,
      draw: _sbolDraw('sgrna', '#0ea5e9')
    },
    signal_peptide: {
      color: '#14b8a6',
      label: 'Signal Peptide',
      width: 56, height: 34,
      draw: _sbolDraw('signal_peptide', '#14b8a6')
    },
    degron: {
      color: '#fb7185',
      label: 'Degron',
      width: 48, height: 30,
      draw: _sbolDraw('degron', '#fb7185')
    },
    reporter: {
      color: '#f0883e',
      label: 'Reporter',
      width: 50, height: 36,
      draw: _sbolDraw('reporter', '#f0883e')
    },
    enzyme: {
      color: '#f59e0b',
      label: 'Enzyme',
      width: 52, height: 36,
      draw: _sbolDraw('enzyme', '#f59e0b')
    },
    terminator: {
      color: '#f85149',
      label: 'Terminator',
      width: 50, height: 36,
      draw: _sbolDraw('terminator', '#f85149')
    },
    origin: {
      color: '#79c0ff',
      label: 'Origin of Replication',
      width: 50, height: 36,
      draw: _sbolDraw('origin', '#79c0ff')
    },
    selection_marker: {
      color: '#ef4444',
      label: 'Selection Marker',
      width: 60, height: 36,
      draw: _sbolDraw('selection_marker', '#ef4444')
    },
    insulator: {
      color: '#da3633',
      label: 'Insulator',
      width: 50, height: 36,
      draw: _sbolDraw('insulator', '#da3633')
    }
  };

  const SEMANTIC_TYPE_ALIASES = {
    inducible_promoter: 'promoter',
    repressor_operator: 'operator',
    toehold_switch: 'riboswitch',
    ribozyme_insulator: 'ribozyme',
    strong_rbs: 'rbs',
    kozak_sequence: 'rbs',
    utr_spacer: 'spacer',
    flex_linker: 'linker',
    effector_cds: 'cds',
    luciferase_reporter: 'reporter',
    pathway_enzyme: 'enzyme',
    secretion_signal: 'signal_peptide',
    double_terminator: 'terminator',
    concentric_origin: 'origin',
    shield_marker: 'selection_marker',
    fence_insulator: 'insulator',
  };

  function _customGlyphDraw(baseColor, drawShape) {
    return function (ctx, x, y, w, h, selected) {
      const color = selected ? '#58a6ff' : baseColor;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (selected) {
        ctx.shadowColor = '#58a6ff';
        ctx.shadowBlur = 10;
      }
      drawShape(ctx, x, y, w, h);
      ctx.restore();
    };
  }

  function _drawInduciblePromoter(ctx, x, y, w, h) {
    const baseY = y + h * 0.82;
    const topY = y + h * 0.18;
    const midY = y + h * 0.42;
    const stemA = x + w * 0.22;
    const stemB = x + w * 0.38;
    const arrowEnd = x + w * 0.9;
    ctx.beginPath();
    ctx.moveTo(stemA, baseY);
    ctx.lineTo(stemA, topY);
    ctx.lineTo(arrowEnd - w * 0.18, topY);
    ctx.moveTo(stemB, baseY);
    ctx.lineTo(stemB, midY);
    ctx.lineTo(arrowEnd - w * 0.2, midY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(arrowEnd, midY);
    ctx.lineTo(arrowEnd - w * 0.12, midY - h * 0.12);
    ctx.lineTo(arrowEnd - w * 0.12, midY + h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w * 0.12, y + h * 0.34, Math.min(w, h) * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }

  function _drawRepressorOperator(ctx, x, y, w, h) {
    const left = x + w * 0.18;
    const right = x + w * 0.82;
    const top = y + h * 0.2;
    const bottom = y + h * 0.8;
    const inset = w * 0.1;
    ctx.beginPath();
    ctx.moveTo(left + inset, top);
    ctx.lineTo(left, top);
    ctx.lineTo(left, bottom);
    ctx.lineTo(left + inset, bottom);
    ctx.moveTo(right - inset, top);
    ctx.lineTo(right, top);
    ctx.lineTo(right, bottom);
    ctx.lineTo(right - inset, bottom);
    ctx.stroke();
    ctx.globalAlpha = 0.18;
    ctx.fillRect(x + w * 0.32, y + h * 0.38, w * 0.36, h * 0.24);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.34, y + h * 0.5);
    ctx.lineTo(x + w * 0.66, y + h * 0.5);
    ctx.stroke();
  }

  function _drawHourglassGlyph(ctx, x, y, w, h) {
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.18, y + h * 0.16);
    ctx.lineTo(x + w * 0.5, y + h * 0.48);
    ctx.lineTo(x + w * 0.82, y + h * 0.16);
    ctx.lineTo(x + w * 0.82, y + h * 0.28);
    ctx.lineTo(x + w * 0.58, y + h * 0.5);
    ctx.lineTo(x + w * 0.82, y + h * 0.72);
    ctx.lineTo(x + w * 0.82, y + h * 0.84);
    ctx.lineTo(x + w * 0.5, y + h * 0.52);
    ctx.lineTo(x + w * 0.18, y + h * 0.84);
    ctx.lineTo(x + w * 0.18, y + h * 0.72);
    ctx.lineTo(x + w * 0.42, y + h * 0.5);
    ctx.lineTo(x + w * 0.18, y + h * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.18, y + h * 0.16);
    ctx.lineTo(x + w * 0.5, y + h * 0.48);
    ctx.lineTo(x + w * 0.82, y + h * 0.16);
    ctx.moveTo(x + w * 0.18, y + h * 0.84);
    ctx.lineTo(x + w * 0.5, y + h * 0.52);
    ctx.lineTo(x + w * 0.82, y + h * 0.84);
    ctx.stroke();
  }

  function _drawDoubleRbs(ctx, x, y, w, h) {
    const radius = Math.min(w, h) * 0.2;
    const baseline = y + h * 0.62;
    [x + w * 0.36, x + w * 0.64].forEach(centerX => {
      ctx.beginPath();
      ctx.arc(centerX, baseline, radius, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
    });
    ctx.beginPath();
    ctx.moveTo(x + w * 0.18, baseline);
    ctx.lineTo(x + w * 0.82, baseline);
    ctx.stroke();
  }

  function _drawChevronCds(ctx, x, y, w, h) {
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.1, y + h * 0.2);
    ctx.lineTo(x + w * 0.56, y + h * 0.2);
    ctx.lineTo(x + w * 0.9, y + h * 0.5);
    ctx.lineTo(x + w * 0.56, y + h * 0.8);
    ctx.lineTo(x + w * 0.1, y + h * 0.8);
    ctx.lineTo(x + w * 0.28, y + h * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.1, y + h * 0.2);
    ctx.lineTo(x + w * 0.56, y + h * 0.2);
    ctx.lineTo(x + w * 0.9, y + h * 0.5);
    ctx.lineTo(x + w * 0.56, y + h * 0.8);
    ctx.lineTo(x + w * 0.1, y + h * 0.8);
    ctx.lineTo(x + w * 0.28, y + h * 0.5);
    ctx.closePath();
    ctx.stroke();
  }

  function _drawStarReporter(ctx, x, y, w, h) {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const outer = Math.min(w, h) * 0.34;
    const inner = outer * 0.48;
    ctx.beginPath();
    for (let index = 0; index < 10; index += 1) {
      const angle = (-Math.PI / 2) + (index * Math.PI / 5);
      const radius = index % 2 === 0 ? outer : inner;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.globalAlpha = 0.2;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    ctx.save();
    ctx.fillStyle = '#0d1117';
    ctx.beginPath();
    ctx.arc(cx, cy, outer * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function _drawTwinTerminator(ctx, x, y, w, h) {
    const top = y + h * 0.24;
    const bottom = y + h * 0.78;
    const bar = w * 0.18;
    [x + w * 0.35, x + w * 0.65].forEach(stemX => {
      ctx.beginPath();
      ctx.moveTo(stemX, bottom);
      ctx.lineTo(stemX, top);
      ctx.moveTo(stemX - bar, top);
      ctx.lineTo(stemX + bar, top);
      ctx.stroke();
    });
  }

  function _drawConcentricOrigin(ctx, x, y, w, h) {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const outer = Math.min(w, h) * 0.34;
    const inner = outer * 0.56;
    ctx.beginPath();
    ctx.arc(cx, cy, outer, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, inner, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, outer * 0.78, Math.PI * 0.12, Math.PI * 1.35, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + outer * 0.72, cy - outer * 0.12);
    ctx.lineTo(cx + outer * 0.95, cy - outer * 0.04);
    ctx.lineTo(cx + outer * 0.76, cy + outer * 0.12);
    ctx.closePath();
    ctx.fill();
  }

  function _drawShieldMarker(ctx, x, y, w, h) {
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y + h * 0.12);
    ctx.lineTo(x + w * 0.82, y + h * 0.24);
    ctx.lineTo(x + w * 0.76, y + h * 0.68);
    ctx.lineTo(x + w * 0.5, y + h * 0.88);
    ctx.lineTo(x + w * 0.24, y + h * 0.68);
    ctx.lineTo(x + w * 0.18, y + h * 0.24);
    ctx.closePath();
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y + h * 0.28);
    ctx.lineTo(x + w * 0.5, y + h * 0.62);
    ctx.moveTo(x + w * 0.36, y + h * 0.45);
    ctx.lineTo(x + w * 0.64, y + h * 0.45);
    ctx.stroke();
  }

  function _drawFenceInsulator(ctx, x, y, w, h) {
    const top = y + h * 0.18;
    const bottom = y + h * 0.82;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.18, top);
    ctx.lineTo(x + w * 0.82, top);
    ctx.moveTo(x + w * 0.18, bottom);
    ctx.lineTo(x + w * 0.82, bottom);
    [x + w * 0.28, x + w * 0.5, x + w * 0.72].forEach(posX => {
      ctx.moveTo(posX, top);
      ctx.lineTo(posX, bottom);
    });
    ctx.stroke();
  }

  Object.assign(SBOL_GLYPHS, {
    inducible_promoter: { color: '#2f81f7', label: 'Inducible Promoter', width: 58, height: 36, draw: _customGlyphDraw('#2f81f7', _drawInduciblePromoter) },
    repressor_operator: { color: '#a855f7', label: 'Repressor Operator', width: 56, height: 36, draw: _customGlyphDraw('#a855f7', _drawRepressorOperator) },
    toehold_switch: { color: '#14b8a6', label: 'Toehold Switch', width: 56, height: 36, draw: _sbolDraw('engineered_region', '#14b8a6') },
    ribozyme_insulator: { color: '#e11d48', label: 'Ribozyme Insulator', width: 56, height: 36, draw: _customGlyphDraw('#e11d48', _drawHourglassGlyph) },
    strong_rbs: { color: '#2563eb', label: 'Strong RBS', width: 56, height: 34, draw: _customGlyphDraw('#2563eb', _drawDoubleRbs) },
    kozak_sequence: { color: '#f97316', label: 'Kozak Sequence', width: 56, height: 30, draw: _sbolDraw('primer_binding', '#f97316') },
    utr_spacer: { color: '#64748b', label: '5UTR Spacer', width: 52, height: 28, draw: _sbolDraw('overhang_5', '#64748b') },
    flex_linker: { color: '#0ea5e9', label: 'Flex Linker', width: 52, height: 28, draw: _sbolDraw('signature', '#0ea5e9') },
    effector_cds: { color: '#f59e0b', label: 'Effector CDS', width: 58, height: 36, draw: _customGlyphDraw('#f59e0b', _drawChevronCds) },
    luciferase_reporter: { color: '#f43f5e', label: 'Luciferase Reporter', width: 56, height: 36, draw: _customGlyphDraw('#f43f5e', _drawStarReporter) },
    pathway_enzyme: { color: '#10b981', label: 'Pathway Enzyme', width: 54, height: 36, draw: _sbolDraw('recombination', '#10b981') },
    secretion_signal: { color: '#06b6d4', label: 'Secretion Signal', width: 54, height: 32, draw: _sbolDraw('overhang_3', '#06b6d4') },
    double_terminator: { color: '#dc2626', label: 'Double Terminator', width: 54, height: 36, draw: _customGlyphDraw('#dc2626', _drawTwinTerminator) },
    concentric_origin: { color: '#0f766e', label: 'Concentric Origin', width: 54, height: 36, draw: _customGlyphDraw('#0f766e', _drawConcentricOrigin) },
    shield_marker: { color: '#7c3aed', label: 'Shield Marker', width: 54, height: 36, draw: _customGlyphDraw('#7c3aed', _drawShieldMarker) },
    fence_insulator: { color: '#be123c', label: 'Fence Insulator', width: 54, height: 36, draw: _customGlyphDraw('#be123c', _drawFenceInsulator) },
  });

  const CONNECTION_TYPES = {
    activation: { label: 'Activacion', glyph: '→', color: '#3fb950' },
    repression: { label: 'Represion', glyph: '⊣', color: '#f85149' },
    regulation: { label: 'Regulacion', glyph: '↔', color: '#8b949e' },
  };

  const PALETTE_GROUPS = [
    {
      id: 'regulation',
      label: 'Regulacion',
      parts: [
        'promoter',
        'enhancer',
        'operator',
        'riboswitch',
        'aptamer',
        'ribozyme',
        { type: 'inducible_promoter', label: 'Inducible P', name: 'pInducible', properties: { registry: 'pTet', strength: 'inducible', type: 'inducible' }, description: 'Promotor inducible listo para compuertas reguladas.' },
        { type: 'repressor_operator', label: 'Repressor Op', name: 'TetO_gate', properties: { registry: 'TetO', repressor: 'TetR', type: 'negative' }, description: 'Operador de represión tipo Tet.' },
        { type: 'toehold_switch', label: 'Toehold', name: 'Toehold_A', properties: { registry: 'THS-A', ligand: 'trigger_RNA', mode: 'translational' }, description: 'Entrada regulatoria basada en RNA.' },
        { type: 'ribozyme_insulator', label: 'RiboJ Iso', name: 'RiboJ_core', properties: { registry: 'RiboJ', cleavage: 'self-cleaving', insulation: 'high' }, description: 'Ribozima aislante para desacoplar contexto.' },
      ],
    },
    {
      id: 'translation',
      label: 'Traduccion',
      parts: [
        'rbs',
        'spacer',
        'scar',
        'linker',
        { type: 'strong_rbs', label: 'Strong RBS', name: 'B0034_strong', properties: { registry: 'BBa_B0034', strength: '1.0', type: 'strong' }, description: 'RBS fuerte para alta traduccion.' },
        { type: 'kozak_sequence', label: 'Kozak Seq', name: 'Kozak_opt', properties: { registry: 'Kozak_consensus', strength: '0.85', type: 'eukaryotic-kozak' }, description: 'Secuencia Kozak para expresion eucariota.' },
        { type: 'utr_spacer', label: '5UTR Spacer', name: 'UTR_spacer', properties: { registry: 'UTR_buffer', lengthBp: '24', role: '5utr' }, description: 'Espaciador 5UTR para ajustar contexto translacional.' },
        { type: 'flex_linker', label: 'Flex Linker', name: 'GS_linker', properties: { registry: '(GGGGS)2', linkerType: 'flexible', lengthAA: '10' }, description: 'Linker flexible para fusiones proteicas.' },
      ],
    },
    {
      id: 'coding',
      label: 'Carga funcional',
      parts: [
        'cds',
        'reporter',
        'enzyme',
        'sgrna',
        'signal_peptide',
        'degron',
        { type: 'effector_cds', label: 'Effector CDS', name: 'effectorX', properties: { registry: 'Effector_X', product: 'EffectorX', length: '780', codonOptimized: true }, description: 'Carga funcional efectora lista para expresion.' },
        { type: 'luciferase_reporter', label: 'Luciferase', name: 'NanoLuc', properties: { registry: 'NanoLuc', fluorescence: 'luminescent', excitation: 'n/a', emission: '460nm' }, description: 'Reporter luminiscente de alta sensibilidad.' },
        { type: 'pathway_enzyme', label: 'Path Enzyme', name: 'enzymeStep', properties: { registry: 'PathwayEnz', product: 'Catalytic step', pathwayRole: 'rate-limiting', km: '25uM' }, description: 'Enzima para rutas metabolicas o cassettes de produccion.' },
        { type: 'secretion_signal', label: 'Sec Tag', name: 'PelB_tag', properties: { registry: 'PelB', localization: 'periplasmic', cleavageSite: 'AXA' }, description: 'Péptido señal para exporte y secrecion.' },
      ],
    },
    {
      id: 'vector',
      label: 'Vector y aislamiento',
      parts: [
        'terminator',
        'origin',
        'selection_marker',
        'insulator',
        { type: 'double_terminator', label: 'Double Term', name: 'DoubleTerm', properties: { registry: 'BBa_B0015', efficiency: '99%', type: 'double' }, description: 'Terminacion reforzada con doble terminador.' },
        { type: 'concentric_origin', label: 'Low-copy Ori', name: 'pSC101_ori', properties: { registry: 'pSC101', copyNumber: 'low (~5)', incompatibilityGroup: 'pSC101' }, description: 'Origen de baja copia para reducir burden.' },
        { type: 'shield_marker', label: 'Kan Marker', name: 'KanR', properties: { registry: 'KanR', antibiotic: 'kanamycin', resistanceLevel: 'high' }, description: 'Marcador de seleccion por kanamicina.' },
        { type: 'fence_insulator', label: 'RiboJ Ins', name: 'RiboJ_iso', properties: { registry: 'RiboJ', type: 'ribozyme-based' }, description: 'Aislante ribozimico para modular contexto.' },
      ],
    },
  ];

  const PRESET_CIRCUITS = {
    biosensor: {
      label: 'Biosensor',
      parts: [
        { type: 'promoter', name: 'pArs', properties: { registry: 'Pars', strength: 'inducible', type: 'metal-sensing' } },
        { type: 'operator', name: 'ArsO', properties: { repressor: 'ArsR', type: 'negative' } },
        { type: 'rbs', name: 'B0034' },
        { type: 'cds', name: 'arsR', properties: { product: 'ArsR', length: '351' } },
        { type: 'terminator', name: 'B0015' },
        { type: 'promoter', name: 'pOutput', properties: { registry: 'BBa_J23105', strength: '0.7', type: 'regulated' } },
        { type: 'rbs', name: 'B0032', properties: { registry: 'BBa_B0032', strength: '0.6' } },
        { type: 'reporter', name: 'sfGFP', properties: { registry: 'BBa_E0040', fluorescence: 'green', excitation: '488nm', emission: '509nm' } },
        { type: 'terminator', name: 'doubleTerm' },
      ],
      connections: [
        { from: 'arsR', to: 'pArs', type: 'repression' },
        { from: 'pArs', to: 'pOutput', type: 'activation' },
      ],
    },
    toggle: {
      label: 'Toggle Switch',
      parts: [
        { type: 'promoter', name: 'pLac' },
        { type: 'operator', name: 'LacO', properties: { repressor: 'LacI', type: 'negative' } },
        { type: 'rbs', name: 'RBS_A' },
        { type: 'cds', name: 'lacI', properties: { product: 'LacI', length: '1080' } },
        { type: 'terminator', name: 'Term_A' },
        { type: 'promoter', name: 'pTet' },
        { type: 'operator', name: 'TetO', properties: { repressor: 'TetR', type: 'negative' } },
        { type: 'rbs', name: 'RBS_B' },
        { type: 'cds', name: 'tetR', properties: { product: 'TetR', length: '624' } },
        { type: 'reporter', name: 'GFP' },
        { type: 'terminator', name: 'Term_B' },
      ],
      connections: [
        { from: 'lacI', to: 'pTet', type: 'repression' },
        { from: 'tetR', to: 'pLac', type: 'repression' },
      ],
    },
    crispri: {
      label: 'CRISPRi',
      parts: [
        { type: 'promoter', name: 'pConst' },
        { type: 'rbs', name: 'RBS_dCas9' },
        { type: 'cds', name: 'dCas9', properties: { product: 'dCas9', length: '4107' } },
        { type: 'degron', name: 'LVA', properties: { type: 'degron', registry: 'ssrA-LVA' } },
        { type: 'terminator', name: 'Term_dCas9' },
        { type: 'promoter', name: 'pGuide' },
        { type: 'ribozyme', name: 'RiboJ' },
        { type: 'sgrna', name: 'sgRNA_target', properties: { guide: 'lacZ_123', scaffold: 'SpCas9' } },
        { type: 'terminator', name: 'Term_gRNA' },
      ],
      connections: [
        { from: 'sgRNA_target', to: 'dCas9', type: 'activation' },
      ],
    },
    metabolic: {
      label: 'Pathway',
      parts: [
        { type: 'promoter', name: 'pPath' },
        { type: 'rbs', name: 'RBS_1' },
        { type: 'enzyme', name: 'crtE', properties: { product: 'GGPP synthase', length: '930' } },
        { type: 'linker', name: 'Linker_A' },
        { type: 'enzyme', name: 'crtB', properties: { product: 'Phytoene synthase', length: '936' } },
        { type: 'linker', name: 'Linker_B' },
        { type: 'enzyme', name: 'crtI', properties: { product: 'Desaturase', length: '1488' } },
        { type: 'terminator', name: 'Term_path' },
      ],
      connections: [
        { from: 'pPath', to: 'crtE', type: 'activation' },
        { from: 'crtE', to: 'crtB', type: 'activation' },
        { from: 'crtB', to: 'crtI', type: 'activation' },
      ],
    },
    plasmid: {
      label: 'Plasmido',
      parts: [
        { type: 'origin', name: 'p15A_ori', properties: { registry: 'p15A', copyNumber: 'medium', incompatibilityGroup: 'p15A' } },
        { type: 'selection_marker', name: 'KanR', properties: { registry: 'KanR', antibiotic: 'kanamycin' } },
        { type: 'insulator', name: 'RiboJ_iso' },
        { type: 'promoter', name: 'pBAD' },
        { type: 'rbs', name: 'B0034' },
        { type: 'reporter', name: 'mCherry', properties: { registry: 'mCherry', fluorescence: 'red', excitation: '587nm', emission: '610nm' } },
        { type: 'terminator', name: 'rrnB_T1' },
      ],
      connections: [
        { from: 'pBAD', to: 'mCherry', type: 'activation' },
      ],
    },
    feedforward: {
      label: 'Feed-Forward',
      parts: [
        { type: 'inducible_promoter', name: 'pSensor_ff', properties: { registry: 'pBAD', strength: 'inducible', type: 'sensor' } },
        { type: 'repressor_operator', name: 'AraO_ff', properties: { registry: 'AraO', repressor: 'AraC', type: 'negative' } },
        { type: 'strong_rbs', name: 'B0034_ff', properties: { registry: 'BBa_B0034', strength: '1.0' } },
        { type: 'cds', name: 'araC_ff', properties: { product: 'AraC', length: '876' } },
        { type: 'double_terminator', name: 'Term_reg_ff', properties: { registry: 'BBa_B0015', efficiency: '99%', type: 'double' } },
        { type: 'promoter', name: 'pAct_ff', properties: { registry: 'BBa_J23119', strength: '0.8', type: 'constitutive' } },
        { type: 'strong_rbs', name: 'StrongRBS_ff', properties: { registry: 'BBa_B0034', strength: '1.0', type: 'strong' } },
        { type: 'luciferase_reporter', name: 'NanoLuc_ff', properties: { registry: 'NanoLuc', fluorescence: 'luminescent', excitation: 'n/a', emission: '460nm' } },
        { type: 'double_terminator', name: 'DoubleTerm_ff', properties: { registry: 'BBa_B0015', efficiency: '99%', type: 'double' } },
      ],
      connections: [
        { from: 'pSensor_ff', to: 'araC_ff', type: 'activation' },
        { from: 'araC_ff', to: 'pAct_ff', type: 'activation' },
        { from: 'pAct_ff', to: 'NanoLuc_ff', type: 'activation' },
      ],
    },
    dual_output: {
      label: 'Dual Output',
      parts: [
        { type: 'concentric_origin', name: 'p15A_dual', properties: { registry: 'p15A', copyNumber: 'medium', incompatibilityGroup: 'p15A' } },
        { type: 'shield_marker', name: 'CmR_dual', properties: { registry: 'CmR', antibiotic: 'chloramphenicol', resistanceLevel: 'standard' } },
        { type: 'promoter', name: 'pDual', properties: { registry: 'BBa_J23105', strength: '0.7', type: 'constitutive' } },
        { type: 'rbs', name: 'RBS_dual_1', properties: { registry: 'BBa_B0032', strength: '0.7' } },
        { type: 'reporter', name: 'mNeon_dual', properties: { registry: 'mNeonGreen', fluorescence: 'green', excitation: '506nm', emission: '517nm' } },
        { type: 'fence_insulator', name: 'RiboJ_dual', properties: { registry: 'RiboJ', type: 'ribozyme-based' } },
        { type: 'strong_rbs', name: 'RBS_dual_2', properties: { registry: 'BBa_B0034', strength: '1.0' } },
        { type: 'luciferase_reporter', name: 'mCherry_dual', properties: { registry: 'mCherry', fluorescence: 'red', excitation: '587nm', emission: '610nm' } },
        { type: 'terminator', name: 'Term_dual', properties: { registry: 'BBa_B0015', efficiency: '98.4%' } },
      ],
      connections: [
        { from: 'pDual', to: 'mNeon_dual', type: 'activation' },
        { from: 'pDual', to: 'mCherry_dual', type: 'activation' },
      ],
    },
    mammalian: {
      label: 'Mammalian',
      parts: [
        { type: 'concentric_origin', name: 'SV40_ori', properties: { registry: 'SV40', copyNumber: 'episomal', incompatibilityGroup: 'mammalian' } },
        { type: 'shield_marker', name: 'NeoR_mam', properties: { registry: 'NeoR', antibiotic: 'G418', resistanceLevel: 'stable' } },
        { type: 'fence_insulator', name: 'cHS4', properties: { registry: 'cHS4', type: 'chromatin-barrier' } },
        { type: 'promoter', name: 'pEF1a_mam', properties: { registry: 'pEF1a', strength: '0.85', type: 'constitutive' } },
        { type: 'kozak_sequence', name: 'Kozak_mam', properties: { registry: 'Kozak_consensus', strength: '0.85', type: 'eukaryotic-kozak' } },
        { type: 'secretion_signal', name: 'IgK_signal', properties: { registry: 'IgK', localization: 'secreted', cleavageSite: 'ASA' } },
        { type: 'luciferase_reporter', name: 'NanoLuc_mam', properties: { registry: 'NanoLuc', fluorescence: 'luminescent', excitation: 'n/a', emission: '460nm' } },
        { type: 'terminator', name: 'SV40_polyA', properties: { registry: 'SV40_polyA', efficiency: 'high', type: 'polyA' } },
      ],
      connections: [
        { from: 'pEF1a_mam', to: 'NanoLuc_mam', type: 'activation' },
      ],
    },
    insulated_vector: {
      label: 'Insulated Vec',
      parts: [
        { type: 'concentric_origin', name: 'pSC101_safe', properties: { registry: 'pSC101', copyNumber: 'low (~5)', incompatibilityGroup: 'pSC101' } },
        { type: 'shield_marker', name: 'KanR_safe', properties: { registry: 'KanR', antibiotic: 'kanamycin', resistanceLevel: 'high' } },
        { type: 'fence_insulator', name: 'RiboJ_5p', properties: { registry: 'RiboJ', type: 'ribozyme-based' } },
        { type: 'promoter', name: 'pConst_safe', properties: { registry: 'BBa_J23114', strength: '0.35', type: 'low-burden' } },
        { type: 'rbs', name: 'B0032_safe', properties: { registry: 'BBa_B0032', strength: '0.6', type: 'balanced' } },
        { type: 'reporter', name: 'mScarlet_safe', properties: { registry: 'mScarlet-I', fluorescence: 'red', excitation: '569nm', emission: '594nm' } },
        { type: 'double_terminator', name: 'Term_safe_1', properties: { registry: 'BBa_B0015', efficiency: '99%', type: 'double' } },
        { type: 'terminator', name: 'Term_safe_2', properties: { registry: 'L3S2P21', efficiency: '98%', type: 'bidirectional' } },
        { type: 'fence_insulator', name: 'RiboJ_3p', properties: { registry: 'RiboJ', type: 'ribozyme-based' } },
      ],
      connections: [
        { from: 'pConst_safe', to: 'mScarlet_safe', type: 'activation' },
      ],
    },
  };

  const QUICK_MODULES = {
    sensor_input: {
      label: 'Sensor',
      description: 'Entrada inducible con sensor y reporter downstream',
      parts: [
        { type: 'promoter', name: 'pSensor', properties: { strength: 'inducible', type: 'sensor-input' } },
        { type: 'operator', name: 'SensorO', properties: { repressor: 'SensorR', type: 'negative' } },
        { type: 'rbs', name: 'RBS_sensor' },
        { type: 'reporter', name: 'Reporter_out', properties: { fluorescence: 'green', registry: 'sfGFP' } },
        { type: 'terminator', name: 'Term_sensor' },
      ],
      connections: [
        { from: 'pSensor', to: 'Reporter_out', type: 'activation' },
      ],
    },
    crispr_control: {
      label: 'CRISPRi',
      description: 'Módulo de represión con dCas9 y guía programable',
      parts: [
        { type: 'promoter', name: 'pCRISPRi' },
        { type: 'rbs', name: 'RBS_dCas9' },
        { type: 'cds', name: 'dCas9', properties: { product: 'dCas9', length: '4107' } },
        { type: 'terminator', name: 'Term_dCas9' },
        { type: 'promoter', name: 'pGuide' },
        { type: 'sgrna', name: 'sgRNA_programmable', properties: { guide: 'target_gene', scaffold: 'SpCas9' } },
        { type: 'terminator', name: 'Term_guide' },
      ],
      connections: [
        { from: 'sgRNA_programmable', to: 'dCas9', type: 'activation' },
      ],
    },
    secretion_output: {
      label: 'Secreción',
      description: 'Salida proteica con péptido señal y reporter de secreción',
      parts: [
        { type: 'promoter', name: 'pSecretion' },
        { type: 'rbs', name: 'RBS_sec' },
        { type: 'signal_peptide', name: 'PelB', properties: { localization: 'periplasmic' } },
        { type: 'cds', name: 'cargoProtein', properties: { product: 'Cargo', length: '900' } },
        { type: 'reporter', name: 'SecReporter', properties: { fluorescence: 'amber', registry: 'mNeonGreen' } },
        { type: 'terminator', name: 'Term_sec' },
      ],
      connections: [
        { from: 'pSecretion', to: 'cargoProtein', type: 'activation' },
      ],
    },
    kill_switch: {
      label: 'Kill Switch',
      description: 'Módulo de biocontención con tóxico y control regulatorio',
      parts: [
        { type: 'promoter', name: 'pContainment', properties: { strength: 'conditional', type: 'safety' } },
        { type: 'operator', name: 'KillSwitchO', properties: { repressor: 'GateR', type: 'negative' } },
        { type: 'rbs', name: 'RBS_kill' },
        { type: 'cds', name: 'ccdB', properties: { product: 'CcdB toxin', biosafetyLevel: 'bsl-2' } },
        { type: 'degron', name: 'LVA' },
        { type: 'terminator', name: 'Term_kill' },
      ],
      connections: [
        { from: 'KillSwitchO', to: 'ccdB', type: 'repression' },
      ],
    },
    plasmid_backbone: {
      label: 'Backbone',
      description: 'Backbone plasmídico mínimo con ori y marcador',
      parts: [
        { type: 'origin', name: 'pMB1_ori', properties: { copyNumber: 'medium', incompatibilityGroup: 'ColE1' } },
        { type: 'selection_marker', name: 'AmpR', properties: { antibiotic: 'ampicillin' } },
        { type: 'insulator', name: 'RiboJ_iso' },
      ],
      connections: [],
    },
  };

  const CHASSIS_DESIGN_TEMPLATES = {
    gram_neg: {
      label: 'Bacteria plasmid board',
      focus: 'Backbone plasmidico + cassette inducible + reporter',
      parts: [
        { type: 'concentric_origin', name: 'p15A_host_ori', properties: { registry: 'p15A', copyNumber: 'medium-low', incompatibilityGroup: 'p15A' } },
        { type: 'shield_marker', name: 'KanR_host_marker', properties: { registry: 'KanR', antibiotic: 'kanamycin', resistanceLevel: 'standard' } },
        { type: 'inducible_promoter', name: 'pHost_inducible', properties: { registry: 'pTet', strength: 'inducible', type: 'host-aware' } },
        { type: 'strong_rbs', name: 'B0034_host', properties: { registry: 'BBa_B0034', strength: '1.0' } },
        { type: 'reporter', name: 'host_reporter', properties: { registry: 'sfGFP', fluorescence: 'green' } },
        { type: 'double_terminator', name: 'B0015_host_term', properties: { registry: 'BBa_B0015', efficiency: '99%' } },
      ],
      connections: [{ from: 'pHost_inducible', to: 'host_reporter', type: 'activation' }],
    },
    gram_pos: {
      label: 'Gram+ secretion board',
      focus: 'Promotor gram positivo + salida secretada + terminacion fuerte',
      parts: [
        { type: 'concentric_origin', name: 'pUB110_host_ori', properties: { registry: 'pUB110', copyNumber: 'medium', incompatibilityGroup: 'gram-positive' } },
        { type: 'shield_marker', name: 'SpecR_host_marker', properties: { registry: 'SpecR', antibiotic: 'spectinomycin' } },
        { type: 'promoter', name: 'Pveg_host', properties: { registry: 'Pveg', strength: 'constitutive', type: 'gram-positive' } },
        { type: 'strong_rbs', name: 'RBS_host_gp', properties: { registry: 'RBS_Bsub', strength: 'balanced' } },
        { type: 'secretion_signal', name: 'Sec_signal_host', properties: { registry: 'AmyQ_signal', localization: 'secreted' } },
        { type: 'reporter', name: 'secreted_reporter', properties: { registry: 'secreted_reporter', fluorescence: 'green' } },
        { type: 'double_terminator', name: 'Term_host_gp', properties: { registry: 'B_subtilis_term', efficiency: 'high' } },
      ],
      connections: [{ from: 'Pveg_host', to: 'secreted_reporter', type: 'activation' }],
    },
    yeast: {
      label: 'Yeast expression board',
      focus: 'Origen/marker eucariota + promoter Pol II + Kozak + salida',
      parts: [
        { type: 'concentric_origin', name: '2mu_host_ori', properties: { registry: '2mu', copyNumber: 'episomal', incompatibilityGroup: 'yeast' } },
        { type: 'shield_marker', name: 'URA3_host_marker', properties: { registry: 'URA3', antibiotic: 'auxotrophy' } },
        { type: 'fence_insulator', name: 'yeast_5p_buffer', properties: { registry: 'yeast_UAS_buffer', type: 'context-buffer' } },
        { type: 'promoter', name: 'pTEF1_host', properties: { registry: 'pTEF1', strength: 'constitutive', type: 'yeast-polII' } },
        { type: 'kozak_sequence', name: 'Kozak_host', properties: { registry: 'Kozak_consensus', strength: '0.85' } },
        { type: 'luciferase_reporter', name: 'NanoLuc_yeast', properties: { registry: 'NanoLuc', fluorescence: 'luminescent' } },
        { type: 'terminator', name: 'CYC1_polyA_host', properties: { registry: 'CYC1_terminator', type: 'polyA' } },
      ],
      connections: [{ from: 'pTEF1_host', to: 'NanoLuc_yeast', type: 'activation' }],
    },
    mammalian: {
      label: 'Mammalian expression board',
      focus: 'Vector mamifero + promoter Pol II + Kozak + reporter',
      preset: 'mammalian',
    },
    plant: {
      label: 'Plant MoClo board',
      focus: 'Promotor vegetal + UTR + reporter + terminacion vegetal',
      parts: [
        { type: 'concentric_origin', name: 'plant_transfer_backbone', properties: { registry: 'plant_transfer_vector', copyNumber: 'shuttle', incompatibilityGroup: 'plant' } },
        { type: 'shield_marker', name: 'plant_selectable_marker', properties: { registry: 'plant_marker', resistanceLevel: 'screening' } },
        { type: 'promoter', name: 'p35S_host', properties: { registry: 'p35S', strength: 'constitutive', type: 'plant' } },
        { type: 'utr_spacer', name: 'plant_5UTR', properties: { registry: 'plant_5UTR', role: 'translation-context' } },
        { type: 'reporter', name: 'plant_reporter', properties: { registry: 'mNeonGreen', fluorescence: 'green' } },
        { type: 'terminator', name: 'NOS_term_host', properties: { registry: 'NOS_terminator', type: 'plant-terminator' } },
      ],
      connections: [{ from: 'p35S_host', to: 'plant_reporter', type: 'activation' }],
    },
    cell_free: {
      label: 'Cell-free TX-TL board',
      focus: 'Plantilla compacta T7/TX-TL con lectura directa',
      parts: [
        { type: 'promoter', name: 'pT7_cellfree', properties: { registry: 'pT7', strength: 'orthogonal', type: 'cell-free' } },
        { type: 'utr_spacer', name: 'TXTL_UTR_buffer', properties: { registry: 'TXTL_5UTR', role: 'context-buffer' } },
        { type: 'strong_rbs', name: 'RBS_cellfree', properties: { registry: 'BBa_B0034', strength: '1.0' } },
        { type: 'luciferase_reporter', name: 'NanoLuc_cellfree', properties: { registry: 'NanoLuc', fluorescence: 'luminescent' } },
        { type: 'terminator', name: 'T7Te_cellfree', properties: { registry: 'T7Te', efficiency: 'high' } },
      ],
      connections: [{ from: 'pT7_cellfree', to: 'NanoLuc_cellfree', type: 'activation' }],
    },
    insect: {
      label: 'Insect expression board',
      focus: 'Promotor baculovirus/insecto + Kozak + salida secretada',
      parts: [
        { type: 'concentric_origin', name: 'baculo_transfer_backbone', properties: { registry: 'baculovirus_transfer', copyNumber: 'transfer' } },
        { type: 'promoter', name: 'pPolh_host', properties: { registry: 'pPolh', strength: 'late-high', type: 'insect' } },
        { type: 'kozak_sequence', name: 'Kozak_insect', properties: { registry: 'insect_Kozak', strength: '0.8' } },
        { type: 'secretion_signal', name: 'gp67_signal', properties: { registry: 'gp67', localization: 'secreted' } },
        { type: 'reporter', name: 'insect_reporter', properties: { registry: 'mCherry', fluorescence: 'red' } },
        { type: 'terminator', name: 'SV40_polyA_insect', properties: { registry: 'SV40_polyA', type: 'polyA' } },
      ],
      connections: [{ from: 'pPolh_host', to: 'insect_reporter', type: 'activation' }],
    },
    cyanobacteria: {
      label: 'Cyanobacteria light board',
      focus: 'Promotor fotosintetico + cassette reporter de baja carga',
      parts: [
        { type: 'concentric_origin', name: 'cyano_shuttle_backbone', properties: { registry: 'cyanobacteria_shuttle', copyNumber: 'low' } },
        { type: 'promoter', name: 'Pcpc560_host', properties: { registry: 'Pcpc560', strength: 'light-responsive', type: 'cyanobacteria' } },
        { type: 'strong_rbs', name: 'RBS_cyano', properties: { registry: 'cyano_RBS', strength: 'balanced' } },
        { type: 'reporter', name: 'cyano_reporter', properties: { registry: 'sfGFP', fluorescence: 'green' } },
        { type: 'double_terminator', name: 'Term_cyano', properties: { registry: 'cyano_terminator', efficiency: 'high' } },
      ],
      connections: [{ from: 'Pcpc560_host', to: 'cyano_reporter', type: 'activation' }],
    },
  };

  const HOST_PROFILES = {
    E_coli: {
      label: 'E. coli K-12 / general',
      category: 'Bacterias',
      hostClass: 'gram_neg',
      baselineBsl: 1,
      notes: 'Perfil bacteriano general para prototipado rapido, alta disponibilidad de partes y compatibilidad amplia de backbones.',
      transform: {
        chemical: { maxKb: 15, method: 'Entrada quimica estandar', note: 'Adecuada para plasmidos compactos y screening inicial.' },
        electro: { maxKb: 50, method: 'Electroporacion', note: 'Ventana amplia para constructs medianos y bibliotecas controladas.' },
      },
    },
    E_coli_BL21: {
      label: 'E. coli BL21(DE3)',
      category: 'Bacterias',
      hostClass: 'gram_neg',
      baselineBsl: 1,
      notes: 'Chassis de expresion proteica con arquitectura T7/DE3, pensado para cassettes inducibles y lectura de rendimiento.',
      transform: {
        chemical: { maxKb: 15, method: 'Entrada quimica de plasmido', note: 'Buena para constructos compactos y comparacion de promotores T7/lac.' },
        electro: { maxKb: 45, method: 'Electrocompetencia', note: 'Preferible para variantes de backbone y cargas funcionales medianas.' },
      },
    },
    E_coli_DH5A: {
      label: 'E. coli DH5α',
      category: 'Bacterias',
      hostClass: 'gram_neg',
      baselineBsl: 1,
      notes: 'Chassis de clonacion general: estable para propagacion de plasmidos, verificaciones de ensamblaje y preparacion de material.',
      transform: {
        chemical: { maxKb: 18, method: 'Clonacion quimica', note: 'Prioriza fidelidad de ensamblaje, seleccion clara y confirmacion por secuencia.' },
        electro: { maxKb: 55, method: 'Electroporacion de clonacion', note: 'Util para bibliotecas y constructs de tamano medio.' },
      },
    },
    E_coli_MG1655: {
      label: 'E. coli MG1655',
      category: 'Bacterias',
      hostClass: 'gram_neg',
      baselineBsl: 1,
      notes: 'Cepa referencia K-12 para circuitos fisiologicos, modelos de crecimiento y comparacion con literatura de sistemas.',
      transform: {
        chemical: { maxKb: 14, method: 'Entrada plasmidica de referencia', note: 'Conviene controlar copy number y burden para lecturas fisiologicas.' },
        electro: { maxKb: 45, method: 'Electroporacion de referencia', note: 'Adecuada para cassettes medianos y validacion de fenotipo.' },
      },
    },
    E_coli_Nissle: {
      label: 'E. coli Nissle 1917',
      category: 'Bacterias',
      hostClass: 'gram_neg',
      baselineBsl: 1,
      notes: 'Perfil probiotico/terapeutico que exige diseno conservador, trazabilidad de contencion y lectura cuidadosa de carga genetica.',
      transform: {
        chemical: { maxKb: 12, method: 'Entrada plasmidica controlada', note: 'Usar cassettes compactos, marcadores trazables y evaluacion de estabilidad.' },
        electro: { maxKb: 35, method: 'Electroentrada controlada', note: 'Mejor para backbones moderados con controles de biocontencion.' },
      },
    },
    B_subtilis: {
      label: 'B. subtilis 168',
      category: 'Bacterias',
      hostClass: 'gram_pos',
      baselineBsl: 1,
      notes: 'Chassis Gram+ para secrecion, enzimas extracelulares y circuitos alternativos a E. coli.',
      transform: {
        natural: { maxKb: 10, method: 'Competencia natural', note: 'Mejor con cassettes compactos y ensamblajes de baja repeticion.' },
        electro: { maxKb: 25, method: 'Electroporacion Gram+', note: 'Ventana practica para disenos de tamano medio.' },
      },
    },
    P_putida: {
      label: 'P. putida KT2440',
      category: 'Bacterias',
      hostClass: 'gram_neg',
      baselineBsl: 1,
      notes: 'Chassis metabolico robusto para biorremediacion, tolerancia a solventes y rutas con estres quimico.',
      transform: {
        plasmid: { maxKb: 12, method: 'Backbone broad-host-range', note: 'Seleccionar origen compatible y carga metabolica moderada.' },
        electro: { maxKb: 30, method: 'Electroentrada de ruta', note: 'Adecuada para constructs moderados y validacion por capas.' },
      },
    },
    C_glutamicum: {
      label: 'C. glutamicum',
      category: 'Bacterias',
      hostClass: 'gram_pos',
      baselineBsl: 1,
      notes: 'Chassis industrial para aminoacidos y rutas de produccion, con foco en burden, balance redox y estabilidad de expresion.',
      transform: {
        plasmid: { maxKb: 14, method: 'Vector industrial compatible', note: 'Ajustar copy number y marcadores para mantener productividad.' },
        electro: { maxKb: 28, method: 'Electroentrada industrial', note: 'Preferible para cassettes medianos y rutas modulares.' },
      },
    },
    V_natriegens: {
      label: 'V. natriegens',
      category: 'Bacterias',
      hostClass: 'gram_neg',
      baselineBsl: 1,
      notes: 'Chassis de crecimiento ultrarrapido para ciclos DBTL cortos, bibliotecas compactas y lectura temprana de circuito.',
      transform: {
        chemical: { maxKb: 12, method: 'Entrada adaptada a crecimiento rapido', note: 'Mantener constructs compactos para explotar la velocidad del host.' },
        electro: { maxKb: 35, method: 'Electrocompetencia rapida', note: 'Util para cassettes medianos y comparacion acelerada de variantes.' },
      },
    },
    Synechocystis: {
      label: 'Synechocystis PCC6803',
      category: 'Bacterias',
      hostClass: 'cyanobacteria',
      baselineBsl: 1,
      notes: 'Cianobacteria modelo para circuitos fotosinteticos, sensores de luz y rutas ligadas a carbono.',
      transform: {
        natural: { maxKb: 18, method: 'Construct integrado trazable', note: 'Prioriza flanqueos claros, segregacion y validacion por capas.' },
        shuttle: { maxKb: 25, method: 'Vector shuttle fotosintetico', note: 'Util para prototipos episomales y comparacion de arquitecturas.' },
      },
    },
    Mycoplasma_mycoides: {
      label: 'Mycoplasma mycoides',
      category: 'Bacterias',
      hostClass: 'minimal_bacteria',
      baselineBsl: 2,
      notes: 'Chassis de genoma minimo con alto control regulatorio; el canvas lo trata como perfil avanzado con contencion y revision obligatoria.',
      transform: {
        genome: { maxKb: 20, method: 'Construct minimo revisado', note: 'Requiere trazabilidad, revision BSL-2 y validacion de dependencia del host.' },
        staged: { maxKb: 45, method: 'Diseno por etapas', note: 'Separar arquitectura, ensamblaje y verificacion antes de cualquier build.' },
      },
    },
    S_cerevisiae: {
      label: 'S. cerevisiae S288C',
      category: 'Levaduras',
      hostClass: 'yeast',
      baselineBsl: 1,
      notes: 'Levadura de referencia para ensamblajes largos, circuitos eucariotas sencillos y rutas metabolicas.',
      transform: {
        chemical: { maxKb: 20, method: 'LiAc/PEG/ssDNA', note: 'Adecuado para cassettes medianos y ensamblaje homologico.' },
        electro: { maxKb: 100, method: 'Electroporacion de levadura', note: 'Ventana amplia para constructs grandes y cromosomas artificiales.' },
      },
    },
    S_cerevisiae_W303: {
      label: 'S. cerevisiae W303',
      category: 'Levaduras',
      hostClass: 'yeast',
      baselineBsl: 1,
      notes: 'Cepa de investigacion para genetica de levadura, circuitos regulados y comparacion de fenotipos en laboratorio.',
      transform: {
        chemical: { maxKb: 20, method: 'Entrada LiAc/PEG', note: 'Buen encaje para plasmidos episomales y seleccion auxotrofica.' },
        electro: { maxKb: 85, method: 'Electroentrada eucariota', note: 'Util para constructs mayores con control de recombinacion.' },
      },
    },
    P_pastoris: {
      label: 'P. pastoris (Komagataella)',
      category: 'Levaduras',
      hostClass: 'yeast',
      baselineBsl: 1,
      notes: 'Levadura fuerte para expresion y secrecion eucariota con cassettes inducibles o constitutivos.',
      transform: {
        chemical: { maxKb: 18, method: 'Entrada de cassette compacto', note: 'Buena para screening inicial y comparacion de señales de secrecion.' },
        electro: { maxKb: 65, method: 'Electrocompetencia de integracion', note: 'Preferible para integraciones o constructs de mayor tamano.' },
      },
    },
    Y_lipolytica: {
      label: 'Y. lipolytica',
      category: 'Levaduras',
      hostClass: 'yeast',
      baselineBsl: 1,
      notes: 'Levadura oleaginosa para lipidos, rutas hidrofobicas y bioproduccion con control de compartimentalizacion.',
      transform: {
        chemical: { maxKb: 18, method: 'Entrada de ruta oleaginosa', note: 'Mantener modulos balanceados para evitar carga metabolica excesiva.' },
        electro: { maxKb: 70, method: 'Electroentrada de levadura oleaginosa', note: 'Mejor para rutas apiladas y integracion modular.' },
      },
    },
    K_marxianus: {
      label: 'K. marxianus',
      category: 'Levaduras',
      hostClass: 'yeast',
      baselineBsl: 1,
      notes: 'Levadura termotolerante para procesos robustos, secrecion y circuitos bajo condiciones de cultivo exigentes.',
      transform: {
        chemical: { maxKb: 16, method: 'Entrada de cassette termotolerante', note: 'Validar promotor, temperatura y estabilidad de salida.' },
        electro: { maxKb: 60, method: 'Electroentrada de proceso', note: 'Adecuada para constructs medianos y rutas de produccion.' },
      },
    },
    S_pombe: {
      label: 'S. pombe',
      category: 'Levaduras',
      hostClass: 'yeast',
      baselineBsl: 1,
      notes: 'Levadura de fision para regulacion eucariota, ciclo celular y modelos donde la arquitectura de S. cerevisiae no basta.',
      transform: {
        chemical: { maxKb: 16, method: 'Entrada de fision yeast', note: 'Ajustar promotores, terminadores y seleccion especificos.' },
        electro: { maxKb: 55, method: 'Electroentrada eucariota', note: 'Util para cassettes medianos con validacion de expresion.' },
      },
    },
    HEK293: {
      label: 'HEK293T',
      category: 'Mamiferos',
      hostClass: 'mammalian',
      baselineBsl: 2,
      notes: 'Linea humana de expresion transitoria y validacion celular, con foco en delivery, viabilidad y control fino de promoter/UTR.',
      transform: {
        chemical: { maxKb: 15, method: 'Transfeccion transitoria', note: 'Controlar toxicidad, pureza de vector y respuesta celular.' },
        electro: { maxKb: 50, method: 'Electroporacion celular', note: 'Mas robusta para constructs grandes y formatos de edicion.' },
      },
    },
    CHO: {
      label: 'CHO-K1',
      category: 'Mamiferos',
      hostClass: 'mammalian',
      baselineBsl: 1,
      notes: 'Linea de produccion recombinante para bioprocesos, expresion estable y optimizacion de salida secretada.',
      transform: {
        chemical: { maxKb: 15, method: 'Transfeccion de bioproduccion', note: 'Priorizar viabilidad, seleccion estable y carga moderada.' },
        electro: { maxKb: 50, method: 'Nucleofeccion/electroentrada', note: 'Mejor para ADN grande y lineas con baja entrada quimica.' },
      },
    },
    HeLa: {
      label: 'HeLa',
      category: 'Mamiferos',
      hostClass: 'mammalian',
      baselineBsl: 2,
      notes: 'Linea humana robusta para ensayos celulares, reporters y validacion de regulacion mamifera con controles de bioseguridad.',
      transform: {
        chemical: { maxKb: 14, method: 'Transfeccion celular robusta', note: 'Monitorizar viabilidad, carga genetica y lectura temporal.' },
        electro: { maxKb: 45, method: 'Electroentrada celular', note: 'Adecuada para constructs medianos y comparativas de promotor.' },
      },
    },
    Jurkat: {
      label: 'Jurkat',
      category: 'Mamiferos',
      hostClass: 'mammalian',
      baselineBsl: 2,
      notes: 'Linea T para circuitos inmunologicos, reporters de señalizacion y disenos donde delivery y viabilidad son el cuello de botella.',
      transform: {
        chemical: { maxKb: 10, method: 'Delivery celular sensible', note: 'Usar constructs compactos y controles de viabilidad estrictos.' },
        electro: { maxKb: 40, method: 'Electroentrada de suspension', note: 'Preferible para modulos medianos y lectura funcional.' },
      },
    },
    iPSC: {
      label: 'iPSC',
      category: 'Mamiferos',
      hostClass: 'mammalian',
      baselineBsl: 2,
      notes: 'Celulas madre pluripotentes para circuitos de diferenciacion y modelos avanzados; requiere bajo burden y trazabilidad fina.',
      transform: {
        transient: { maxKb: 10, method: 'Delivery transitorio conservador', note: 'Priorizar viabilidad, pluripotencia y minima perturbacion.' },
        stable: { maxKb: 35, method: 'Construct estable revisado', note: 'Necesita control de integracion, clonalidad y off-target si aplica.' },
      },
    },
    Plant: {
      label: 'Planta / tejido vegetal',
      category: 'Plantas',
      hostClass: 'plant',
      baselineBsl: 1,
      notes: 'Perfil vegetal general para promotores de planta, apilado modular y lectura fenotipica.',
      transform: {
        transient: { maxKb: 25, method: 'Expresion transitoria vegetal', note: 'Adecuada para prototipos rapidos y comparacion de reguladores.' },
        stable: { maxKb: 45, method: 'Construct estable vegetal', note: 'Requiere trazabilidad de integracion, silenciamiento y linea.' },
      },
    },
    Arabidopsis_thaliana: {
      label: 'Arabidopsis thaliana',
      category: 'Plantas',
      hostClass: 'plant',
      baselineBsl: 1,
      notes: 'Planta modelo para genetica, promotores vegetales y validacion estable de circuitos en desarrollo y fenotipo.',
      transform: {
        transient: { maxKb: 22, method: 'Ensayo vegetal transitorio', note: 'Util para prevalidar arquitectura antes de lineas estables.' },
        stable: { maxKb: 40, method: 'Linea vegetal estable', note: 'Controlar integracion, segregacion y fenotipo.' },
      },
    },
    Nicotiana_benthamiana: {
      label: 'Nicotiana benthamiana',
      category: 'Plantas',
      hostClass: 'plant',
      baselineBsl: 1,
      notes: 'Plataforma vegetal de expresion transitoria para reporters, proteinas y comparacion rapida de cassettes.',
      transform: {
        transient: { maxKb: 28, method: 'Expresion transitoria de hoja', note: 'Muy adecuada para lectura rapida de promotores y reporters.' },
        stable: { maxKb: 45, method: 'Construct vegetal estable', note: 'Reservar para arquitecturas ya depuradas en transitorio.' },
      },
    },
    Chlamydomonas: {
      label: 'Chlamydomonas',
      category: 'Plantas',
      hostClass: 'plant',
      baselineBsl: 1,
      notes: 'Alga verde modelo para circuitos fotosinteticos, cloroplasto/nucleo y lectura de crecimiento bajo luz.',
      transform: {
        nuclear: { maxKb: 18, method: 'Construct nuclear de alga', note: 'Ajustar UTRs, intrones y seleccion al contexto algal.' },
        chloroplast: { maxKb: 30, method: 'Construct plastidial', note: 'Usar flanqueos y validacion de segregacion por capas.' },
      },
    },
    Physcomitrella_patens: {
      label: 'Physcomitrella patens',
      category: 'Plantas',
      hostClass: 'plant',
      baselineBsl: 1,
      notes: 'Musgo modelo para recombinacion dirigida, desarrollo vegetal y disenos donde el contexto multicelular importa.',
      transform: {
        transient: { maxKb: 18, method: 'Prototipo en musgo', note: 'Validar expresion y fenotipo antes de integraciones complejas.' },
        stable: { maxKb: 42, method: 'Integracion dirigida', note: 'Requiere confirmacion de locus, expresion y estabilidad.' },
      },
    },
    Cell_free: {
      label: 'Cell-free TX-TL',
      category: 'Cell-Free',
      hostClass: 'cell_free',
      baselineBsl: 1,
      notes: 'Sistema acelular general para prototipado rapido, benchmarking de regulacion y comparacion antes de ir a vivo.',
      transform: {
        template: { maxKb: 18, method: 'Plantilla DNA/RNA', note: 'Mejor con circuitos compactos, controles claros y lectura directa.' },
        plasmid: { maxKb: 25, method: 'Plantilla plasmidica ligera', note: 'Util para comparar el mismo diseno contra hosts vivos.' },
      },
    },
    PURE_system: {
      label: 'PURE system',
      category: 'Cell-Free',
      hostClass: 'cell_free',
      baselineBsl: 1,
      notes: 'TX-TL reconstituido de alta definicion para aislar arquitectura regulatoria y medir componentes sin extracto complejo.',
      transform: {
        linear: { maxKb: 12, method: 'Plantilla lineal definida', note: 'Ideal para modulos cortos, controles negativos y calibracion.' },
        plasmid: { maxKb: 20, method: 'Plantilla circular definida', note: 'Mejor para comparaciones reproducibles de cassettes compactos.' },
      },
    },
    E_coli_extract_S30: {
      label: 'E. coli extract S30',
      category: 'Cell-Free',
      hostClass: 'cell_free',
      baselineBsl: 1,
      notes: 'Extracto bacteriano para validar promotores, RBS y cineticas TX-TL cercanas a contexto E. coli sin celula viva.',
      transform: {
        linear: { maxKb: 14, method: 'Plantilla lineal bacteriana', note: 'Usar controles de degradacion y expresion de referencia.' },
        plasmid: { maxKb: 25, method: 'Plantilla plasmidica bacteriana', note: 'Buen encaje para comparar con el mismo circuito in vivo.' },
      },
    },
    Wheat_germ_extract: {
      label: 'Wheat germ extract',
      category: 'Cell-Free',
      hostClass: 'cell_free',
      baselineBsl: 1,
      notes: 'Extracto vegetal para expresion eucariota in vitro, traduccion dependiente de contexto y screening sin cultivo vegetal.',
      transform: {
        template: { maxKb: 16, method: 'Plantilla eucariota in vitro', note: 'Ajustar UTR/Kozak y controles de estabilidad de mRNA.' },
        plasmid: { maxKb: 22, method: 'Plantilla plasmidica vegetal', note: 'Util para comparar cassettes vegetales antes de transitorio.' },
      },
    },
    Rabbit_reticulocyte: {
      label: 'Rabbit reticulocyte',
      category: 'Cell-Free',
      hostClass: 'cell_free',
      baselineBsl: 1,
      notes: 'Extracto mamifero cell-free para lectura de traduccion eucariota y comparacion previa a lineas celulares.',
      transform: {
        template: { maxKb: 15, method: 'Plantilla eucariota in vitro', note: 'Priorizar UTR/Kozak, longitud contenida y controles de traduccion.' },
        plasmid: { maxKb: 22, method: 'Plantilla plasmidica mamifera', note: 'Buen puente hacia HEK293T/CHO con menor friccion inicial.' },
      },
    },
    Insect: {
      label: 'Insecto / baculovirus',
      category: 'Insectos',
      hostClass: 'insect',
      baselineBsl: 1,
      notes: 'Perfil eucariota de insecto para expresion proteica compleja y cassettes asociados a baculovirus.',
      transform: {
        transient: { maxKb: 20, method: 'Vector de transferencia', note: 'Enfocado a cassettes de expresion y lectura temporal.' },
        baculovirus: { maxKb: 60, method: 'Backbone baculovirus', note: 'Adecuado para disenos grandes con control de integridad.' },
      },
    },
    Sf9_Spodoptera: {
      label: 'Sf9 (Spodoptera)',
      category: 'Insectos',
      hostClass: 'insect',
      baselineBsl: 1,
      notes: 'Linea Sf9 para sistemas baculovirus, expresion de proteinas complejas y workflows de produccion en suspension.',
      transform: {
        transient: { maxKb: 20, method: 'Transferencia Sf9', note: 'Adecuada para prelectura de cassette y expresion temporal.' },
        baculovirus: { maxKb: 65, method: 'Formato baculovirus', note: 'Mejor para cargas grandes y produccion eucariota compleja.' },
      },
    },
    S2_Drosophila: {
      label: 'S2 (Drosophila)',
      category: 'Insectos',
      hostClass: 'insect',
      baselineBsl: 1,
      notes: 'Celulas Schneider S2 para regulacion de insecto, expresion inducible y comparacion sin arquitectura baculovirus.',
      transform: {
        transient: { maxKb: 18, method: 'Transfeccion S2', note: 'Util para cassettes compactos y lectura temporal.' },
        stable: { maxKb: 42, method: 'Linea S2 estable', note: 'Reservar para circuitos depurados con seleccion y expresion controlada.' },
      },
    },
  };

  const HOST_PROFILE_GROUP_ORDER = ['Bacterias', 'Levaduras', 'Mamiferos', 'Plantas', 'Cell-Free', 'Insectos'];

  const PROMOTER_COMPAT = {
    pTet: { hosts: ['gram_neg'], mechanism: 'sigma70 / TetR', requires: null },
    pLac: { hosts: ['gram_neg'], mechanism: 'sigma70 / LacI', requires: null },
    pBAD: { hosts: ['gram_neg'], mechanism: 'sigma70 / AraC', requires: null },
    pBad: { hosts: ['gram_neg'], mechanism: 'sigma70 / AraC', requires: null },
    BBa_J23100: { hosts: ['gram_neg'], mechanism: 'promotor constitutivo Anderson', requires: null },
    BBa_J23119: { hosts: ['gram_neg'], mechanism: 'promotor constitutivo Anderson', requires: null },
    BBa_J23114: { hosts: ['gram_neg'], mechanism: 'promotor constitutivo Anderson low-burden', requires: null },
    BBa_J23105: { hosts: ['gram_neg'], mechanism: 'promotor constitutivo Anderson moderado', requires: null },
    pLux: { hosts: ['gram_neg'], mechanism: 'LuxR/AHL', requires: null },
    Pars: { hosts: ['gram_neg'], mechanism: 'ArsR sensor', requires: null },
    Pveg: { hosts: ['gram_pos'], mechanism: 'sigmaA constitutivo', requires: null },
    Pspac: { hosts: ['gram_pos'], mechanism: 'IPTG inducible', requires: null },
    pGAL1: { hosts: ['yeast'], mechanism: 'Gal4 / galactosa', requires: null },
    pTEF1: { hosts: ['yeast'], mechanism: 'constitutivo de elongación', requires: null },
    pGPD: { hosts: ['yeast'], mechanism: 'constitutivo fuerte', requires: null },
    pAOX1: { hosts: ['yeast'], mechanism: 'promotor AOX1 para Komagataella/Pichia', requires: null },
    pCMV: { hosts: ['mammalian'], mechanism: 'CMV IE / Pol II', requires: null },
    pEF1a: { hosts: ['mammalian'], mechanism: 'EF1a / Pol II', requires: null },
    pCAG: { hosts: ['mammalian'], mechanism: 'CMV enhancer + beta-actina', requires: null },
    TRE3G: { hosts: ['mammalian'], mechanism: 'Tet-On 3G / doxiciclina', requires: 'rtTA/Tet-On 3G' },
    p35S: { hosts: ['plant'], mechanism: 'CaMV 35S', requires: null },
    pUbi: { hosts: ['plant'], mechanism: 'promotor ubiquitina vegetal', requires: null },
    pPolh: { hosts: ['insect'], mechanism: 'promotor poliedrina baculovirus', requires: null },
    p10: { hosts: ['insect'], mechanism: 'promotor p10 baculovirus', requires: null },
    Pcpc560: { hosts: ['cyanobacteria'], mechanism: 'promotor cianobacteriano sensible a contexto fotosintetico', requires: null },
    pT7: { hosts: ['gram_neg', 'gram_pos', 'yeast', 'mammalian', 'cell_free'], mechanism: 'promotor ortogonal T7', requires: 'T7_RNAP' },
  };

  const ORI_COPY = {
    pMB1: { copies: 500, range: '300-700', note: 'High copy' },
    ColE1: { copies: 30, range: '15-40', note: 'Medium copy' },
    p15A: { copies: 15, range: '10-20', note: 'Medium-low copy' },
    pSC101: { copies: 5, range: '3-8', note: 'Low copy' },
    F_ori: { copies: 1, range: '1-2', note: 'Single copy / BAC-like' },
    pBBR1: { copies: 10, range: '5-15', note: 'Broad host range' },
    '2mu': { copies: 60, range: '40-80', note: 'Yeast episomal' },
    CEN_ARS: { copies: 1, range: '1-2', note: 'Yeast centromeric' },
  };

  const VARIANT_PROFILES = {
    low_burden: {
      label: 'Low-burden',
      description: 'Reduce copy number, fuerza transcripcional y carga traduccional.',
      tone: 'green',
    },
    high_expression: {
      label: 'High-expression',
      description: 'Empuja salida máxima con promotores/RBS fuertes y backbone de mayor copy number.',
      tone: 'amber',
    },
    inducible: {
      label: 'Inducible',
      description: 'Reconfigura el cassette hacia control inducible con capa regulatoria explícita.',
      tone: 'blue',
    },
    safer: {
      label: 'Safer',
      description: 'Prioriza arquitectura contenida, baja copia y aislamiento funcional.',
      tone: 'violet',
    },
  };

  const SAVED_DESIGNS_STORAGE_KEY = 'synbio_circuit_canvas_saved_designs_v1';

  // ────────────────────────────────────────────────────────────────
  // CIRCUIT CANVAS CLASS
  // ────────────────────────────────────────────────────────────────
  class CircuitCanvas {
    constructor(containerEl) {
      this.container = typeof containerEl === 'string' ? document.getElementById(containerEl) : containerEl;
      if (!this.container) {
        throw new Error('No se encontro el contenedor del Circuit Canvas');
      }
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'circuit-canvas';
      this.ctx = this.canvas.getContext('2d');

      // State
      this.parts = [];           // Array of placed parts
      this.connections = [];     // Regulatory connections
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this.hoveredPart = null;
      this.dragging = null;      // { part, offsetX, offsetY }
      this.connecting = null;    // { fromPart, fromX, fromY }
      this.selectionBox = null;
      this.clipboardSnapshot = null;
      this.pan = { x: 40, y: 60 };
      this.zoom = 1.0;
      this.gridSize = 20;
      this.viewOptions = {
        grid: true,
        bands: true,
        connections: true,
        diagnostics: true,
        minimap: true,
        snap: false,
      };
      this._spacePanActive = false;
      this._suppressNextContextMenu = false;
      this.nextId = 1;
      this.undoStack = [];
      this.redoStack = [];
      this.backboneY = 200;
      this.transcriptionUnits = { tus: [], orphans: [] };
      this.validationState = {
        markers: [],
        cards: [],
        partMatches: {},
        summary: { errors: 0, warnings: 0, infos: 0 }
      };
      this.currentCode = '';
      this.workbenchTab = 'megaboard';
      this.searchState = { query: '', matches: [], index: -1 };
      this.selectedHostProfile = 'auto';
      this.activeChassisContext = this._readExternalChassisContext();
      const activeChassisHost = this._inferHostProfileKeyFromChassis(this.activeChassisContext);
      if (activeChassisHost) this.selectedHostProfile = activeChassisHost;
      this.bundleCache = [];
      this.variantCache = [];
      this.savedDesigns = this._loadSavedDesignLibrary();
      this.inventoryAuditState = { status: 'idle', generatedAt: '', summary: null, requirements: [], dashboard: null, error: '' };
      this.runtimeSimulationState = { status: 'idle', kind: 'ode', summary: null, model: null, error: '', startedAt: '', completedAt: '' };
      this.liveSimulationState = {
        status: 'idle',
        kind: 'ode',
        trajectory: [],
        model: null,
        backend: '',
        error: '',
        signature: '',
        requestId: 0,
        playhead: 0,
        playing: false,
        speed: 1,
        currentPoint: null,
        peaks: { mRNA: 0, protein: 0, fluorescence: 0 },
        animationFrame: 0,
        lastFrameAt: 0,
        lastPaintAt: 0,
        lastHudAt: 0,
      };
      this._liveSimulationDebounce = null;
      this.experimentPacketState = { status: 'idle', protocolId: '', title: '', createdAt: '', summary: null, error: '' };

      // Build UI
      this._buildUI();
      this._bindEvents();
      this._resize();
      this._refreshOperationalState();
      this._updateWorkbench();
      this._updateLiveSimulationHud();
      this._render();
    }

    _buildUI() {
      const paletteMarkup = PALETTE_GROUPS.map(group => `
        <div class="cc-palette-section">
          <span class="cc-toolbar-title">${group.label}</span>
          <div class="cc-palette-buttons">
            ${group.parts.map((definition) => {
              const entry = typeof definition === 'string' ? { type: definition } : definition;
              const glyph = SBOL_GLYPHS[entry.type];
              const encodedEntry = encodeURIComponent(JSON.stringify(entry));
              const buttonLabel = entry.label || glyph.label;
              const buttonTitle = entry.description || buttonLabel;
              return `
                <button class="cc-part-btn" data-part="${entry.type}" data-part-config="${encodedEntry}" title="${buttonTitle}" draggable="true">
                  <span class="cc-part-dot" style="background:${glyph.color};"></span>
                  ${buttonLabel}
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `).join('');

      const presetMarkup = Object.entries(PRESET_CIRCUITS).map(([presetId, preset]) => `
        <button class="cc-preset-btn" data-preset="${presetId}" title="Cargar preset ${preset.label}">${preset.label}</button>
      `).join('');

      this.toolbar = document.createElement('div');
      this.toolbar.className = 'cc-toolbar';
      this.toolbar.innerHTML = `
        <div class="cc-toolbar-group cc-parts-palette">
          ${paletteMarkup}
        </div>
        <div class="cc-toolbar-group cc-presets">
          <span class="cc-toolbar-title">PRESETS</span>
          <div class="cc-preset-list">
            ${presetMarkup}
          </div>
        </div>
        <div class="cc-toolbar-group cc-quick-modules">
          <span class="cc-toolbar-title">MODULOS</span>
          <div class="cc-module-list">
            ${Object.entries(QUICK_MODULES).map(([moduleId, module]) => `
              <button class="cc-module-btn" data-module="${moduleId}" title="${module.description}">${module.label}</button>
            `).join('')}
          </div>
        </div>
        <div class="cc-toolbar-group cc-actions">
          <button class="cc-mega-launch-btn" id="ccMegaBioCad" title="Abrir BioCAD Board masivo">BIOCAD BOARD</button>
          <button class="cc-action-btn cc-to3d-btn" id="ccTo3d" title="Leer este circuito y ponerlo en el atlas 3D">3D</button>
          <button class="cc-action-btn" id="ccUndo" title="Deshacer (Ctrl+Z)">↩</button>
          <button class="cc-action-btn" id="ccRedo" title="Rehacer (Ctrl+Y)">↪</button>
          <button class="cc-action-btn" id="ccDelete" title="Eliminar seleccionado (Del)">🗑</button>
          <button class="cc-action-btn" id="ccClear" title="Vaciar canvas">⌫</button>
          <button class="cc-action-btn cc-autolayout-btn" id="ccAutoLayout" title="Auto-Layout 5'→3' (ordena partes automáticamente)">🧬</button>
          <button class="cc-action-btn" id="ccZoomIn" title="Zoom In">+</button>
          <button class="cc-action-btn" id="ccZoomOut" title="Zoom Out">−</button>
          <button class="cc-action-btn" id="ccFit" title="Ajustar vista">⊞</button>
          <button class="cc-action-btn" id="ccExport" title="Exportar como imagen">📷</button>
          <button class="cc-action-btn" id="ccExportSvg" title="Exportar como SVG">⬡</button>
          <button class="cc-action-btn" id="ccToCode" title="Generar código BioScript">⟨/⟩</button>
          <button class="cc-action-btn" id="ccFromCode" title="Importar desde código">📥</button>
          <button class="cc-action-btn" id="ccNetwork" title="Abrir red regulatoria">🕸</button>
          <button class="cc-action-btn" id="ccPlasmid" title="Abrir mapa plasmídico">⭕</button>
          <button class="cc-action-btn" id="ccSequenceAtlas" title="Abrir atlas masivo de secuencias">Σ</button>
          <button class="cc-action-btn" id="ccAssemblyQc" title="Abrir planner de assembly y QC">⚙</button>
          <button class="cc-action-btn" id="ccExperimentOps" title="Abrir runbook experimental">▣</button>
        </div>
        <div class="cc-toolbar-group cc-selection-tools">
          <span class="cc-toolbar-title">EDICION</span>
          <div class="cc-tool-row">
            <button class="cc-action-btn" id="ccSelectAll" title="Seleccionar todas las partes">□</button>
            <button class="cc-action-btn" id="ccDuplicateSelection" title="Duplicar selección">⧉</button>
            <button class="cc-action-btn" id="ccCopySelection" title="Copiar selección">⧆</button>
            <button class="cc-action-btn" id="ccPasteSelection" title="Pegar selección">⧇</button>
            <button class="cc-action-btn" id="ccAlignBackbone" title="Alinear selección al backbone">↕</button>
            <button class="cc-action-btn" id="ccDistributeSelection" title="Distribuir selección horizontalmente">⇔</button>
            <button class="cc-action-btn" id="ccBringFront" title="Traer selección al frente">⇧</button>
            <button class="cc-action-btn" id="ccSendBack" title="Enviar selección al fondo">⇩</button>
          </div>
        </div>
        <div class="cc-toolbar-group cc-view-tools">
          <span class="cc-toolbar-title">VISTA</span>
          <div class="cc-view-toggle-row">
            <label class="cc-toggle-chip"><input id="ccToggleGrid" type="checkbox" checked>Grid</label>
            <label class="cc-toggle-chip"><input id="ccToggleBands" type="checkbox" checked>TUs</label>
            <label class="cc-toggle-chip"><input id="ccToggleConnections" type="checkbox" checked>Red</label>
            <label class="cc-toggle-chip"><input id="ccToggleDiagnostics" type="checkbox" checked>QA</label>
            <label class="cc-toggle-chip"><input id="ccToggleMinimap" type="checkbox" checked>Mini</label>
            <label class="cc-toggle-chip"><input id="ccToggleSnap" type="checkbox">Snap</label>
          </div>
        </div>
        <div class="cc-toolbar-group cc-search-group">
          <span class="cc-toolbar-title">BUSCAR</span>
          <div class="cc-search-shell">
            <input id="ccSearchInput" class="cc-search-input" type="text" placeholder="Parte, tipo, registro...">
            <button class="cc-action-btn" id="ccSearchNext" title="Siguiente coincidencia">⌕</button>
          </div>
        </div>
        <div class="cc-toolbar-group cc-info">
          <span id="ccPartCount">0 partes</span>
          <span id="ccSelectionStatus" class="cc-semantic-badge" title="Selección activa">0 sel</span>
          <span id="ccZoomLevel">100%</span>
          <span id="ccSemanticLevel" class="cc-semantic-badge" title="Nivel de zoom semántico">Part</span>
          <span id="ccValidationStatus" class="cc-semantic-badge" title="Validación biológica en tiempo real">0 reglas</span>
          <span id="ccSearchStatus" class="cc-semantic-badge" title="Resultados de búsqueda">0 match</span>
        </div>
      `;
      this.container.appendChild(this.toolbar);

      this.body = document.createElement('div');
      this.body.className = 'cc-body';
      this.workspace = document.createElement('div');
      this.workspace.className = 'cc-workspace';
      this.viewport = document.createElement('div');
      this.viewport.className = 'cc-canvas-viewport';
      this.viewport.appendChild(this.canvas);
      this.liveSimulationHud = document.createElement('div');
      this.liveSimulationHud.className = 'cc-live-simulation';
      this.liveSimulationHud.innerHTML = `
        <div class="cc-live-sim-head">
          <span class="cc-live-sim-dot" data-live-sim-dot></span>
          <div class="cc-live-sim-title">
            <strong>Interpretación funcional</strong>
            <span data-live-sim-status>Esperando un circuito expresable</span>
          </div>
          <div class="cc-live-sim-controls">
            <button type="button" data-live-sim-action="toggle" title="Reproducir o pausar la interpretación">▶</button>
            <button type="button" data-live-sim-action="reset" title="Reiniciar la trayectoria">↺</button>
            <button type="button" data-live-sim-action="rerun" title="Recalcular desde el circuito">⟳</button>
            <select data-live-sim-speed title="Velocidad de reproducción">
              <option value="0.5">0.5×</option>
              <option value="1" selected>1×</option>
              <option value="2">2×</option>
              <option value="4">4×</option>
            </select>
          </div>
        </div>
        <div class="cc-live-sim-metrics">
          <span><strong data-live-sim-time>—</strong><small>min</small></span>
          <span><strong data-live-sim-mrna>—</strong><small>mRNA nM</small></span>
          <span><strong data-live-sim-protein>—</strong><small>proteína nM</small></span>
          <span><strong data-live-sim-signal>—</strong><small>señal</small></span>
        </div>
        <div class="cc-live-sim-caption" data-live-sim-caption>Modelo ODE agregado derivado de promotores, RBS, regulación, host y carga del diseño.</div>
      `;
      this.viewport.appendChild(this.liveSimulationHud);
      this.workspace.appendChild(this.viewport);

      this.workbench = document.createElement('div');
      this.workbench.className = 'cc-workbench';
      this.workbench.innerHTML = `
        <div class="cc-workbench-header">
          <div>
            <div class="cc-workbench-title">Research Workbench</div>
            <div class="cc-workbench-subtitle">Resumen funcional, inventario y plan experimental del circuito</div>
          </div>
          <div class="cc-workbench-tabs">
            <button class="cc-workbench-tab active" data-workbench-tab="overview">Overview</button>
            <button class="cc-workbench-tab" data-workbench-tab="qa">QA</button>
            <button class="cc-workbench-tab" data-workbench-tab="inventory">Inventario</button>
            <button class="cc-workbench-tab" data-workbench-tab="build">Build</button>
            <button class="cc-workbench-tab" data-workbench-tab="megaboard">BioCAD</button>
            <button class="cc-workbench-tab" data-workbench-tab="hosts">Hosts</button>
            <button class="cc-workbench-tab" data-workbench-tab="catalog">Catalogo</button>
            <button class="cc-workbench-tab" data-workbench-tab="variants">Variantes</button>
            <button class="cc-workbench-tab" data-workbench-tab="assembly">Assembly</button>
            <button class="cc-workbench-tab" data-workbench-tab="sequences">Secuencias</button>
            <button class="cc-workbench-tab" data-workbench-tab="simulation">Sim</button>
            <button class="cc-workbench-tab" data-workbench-tab="experiment">Experimentos</button>
            <button class="cc-workbench-tab" data-workbench-tab="compare">Compare</button>
            <button class="cc-workbench-tab" data-workbench-tab="resources">Recursos</button>
          </div>
        </div>
        <div class="cc-workbench-content" id="ccWorkbenchContent"></div>
      `;
      this.workspace.appendChild(this.workbench);
      this.body.appendChild(this.workspace);

      // Properties panel
      this.propsPanel = document.createElement('div');
      this.propsPanel.className = 'cc-props-panel';
      this.propsPanel.innerHTML = '<div class="cc-props-empty">Selecciona una parte para ver propiedades</div>';
      this.body.appendChild(this.propsPanel);
      this.container.appendChild(this.body);
    }

    _bindEvents() {
      // ── Palette drag ──
      this.toolbar.querySelectorAll('.cc-part-btn').forEach(btn => {
        btn.addEventListener('dragstart', e => {
          e.dataTransfer.setData('application/x-synbio-palette-part', btn.dataset.partConfig || '');
          e.dataTransfer.setData('text/plain', btn.dataset.part);
          e.dataTransfer.effectAllowed = 'copy';
        });
        btn.addEventListener('click', () => {
          this._addPartToBackbone(this._decodePaletteEntry(btn.dataset.partConfig, btn.dataset.part));
        });
      });
      this.toolbar.querySelectorAll('[data-preset]').forEach(btn => {
        btn.addEventListener('click', () => this._loadPreset(btn.dataset.preset));
      });
      this.toolbar.querySelectorAll('[data-module]').forEach(btn => {
        btn.addEventListener('click', () => this._insertModule(btn.dataset.module));
      });
      this.toolbar.querySelector('#ccSearchInput')?.addEventListener('input', (e) => {
        this._updateSearchState(e.target.value || '');
      });
      this.toolbar.querySelector('#ccSearchInput')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this._focusNextSearchResult();
        }
      });
      this.toolbar.querySelector('#ccSearchNext')?.addEventListener('click', () => this._focusNextSearchResult());

      // ── Canvas drop ──
      this.canvas.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
      this.canvas.addEventListener('drop', e => {
        e.preventDefault();
        const libraryPayload = e.dataTransfer.getData('application/x-synbio-part');
        if (libraryPayload) {
          try {
            const payload = JSON.parse(libraryPayload);
            const rect = this.canvas.getBoundingClientRect();
            const x = (e.clientX - rect.left - this.pan.x) / this.zoom;
            const y = (e.clientY - rect.top - this.pan.y) / this.zoom;
            this.addLibraryPart(payload, { x, y });
            return;
          } catch (err) {
            if (typeof window._synbioLog === 'function') {
              window._synbioLog(`Error leyendo payload de Parts Library: ${err.message}`, 'error');
            }
          }
        }
        const palettePayload = e.dataTransfer.getData('application/x-synbio-palette-part');
        if (palettePayload) {
          const paletteEntry = this._decodePaletteEntry(palettePayload);
          if (paletteEntry?.type && SBOL_GLYPHS[paletteEntry.type]) {
            const rect = this.canvas.getBoundingClientRect();
            const x = (e.clientX - rect.left - this.pan.x) / this.zoom;
            const y = (e.clientY - rect.top - this.pan.y) / this.zoom;
            this._addPalettePart(paletteEntry, x, y);
            return;
          }
        }
        const partType = e.dataTransfer.getData('text/plain');
        if (partType && SBOL_GLYPHS[partType]) {
          const rect = this.canvas.getBoundingClientRect();
          const x = (e.clientX - rect.left - this.pan.x) / this.zoom;
          const y = (e.clientY - rect.top - this.pan.y) / this.zoom;
          this._addPart(partType, x, y);
        }
      });

      // ── Mouse interactions ──
      this.canvas.addEventListener('mousedown', e => this._onMouseDown(e));
      this.canvas.addEventListener('mousemove', e => this._onMouseMove(e));
      this.canvas.addEventListener('mouseup', e => this._onMouseUp(e));
      this.canvas.addEventListener('dblclick', e => this._onDblClick(e));
      this.canvas.addEventListener('wheel', e => this._onWheel(e));
      this.canvas.addEventListener('contextmenu', e => this._onContextMenu(e));
      window.addEventListener('mousemove', e => {
        if ((this._panStart || this.dragging || this.connecting || this.selectionBox) && e.target !== this.canvas) {
          this._onMouseMove(e);
        }
      });
      window.addEventListener('mouseup', e => {
        if (this._panStart || this.dragging || this.connecting || this.selectionBox) this._onMouseUp(e);
      });

      // ── Keyboard ──
      document.addEventListener('keydown', e => {
        if (!this.container.offsetParent) return; // not visible
        if (this._isTextEditingTarget(e.target)) return;
        if (e.code === 'Space') {
          e.preventDefault();
          this._setSpacePanActive(true);
          return;
        }
        const commandKey = e.ctrlKey || e.metaKey;
        const key = String(e.key || '').toLowerCase();
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this._deleteSelected(); }
        if (commandKey && key === 'z') { e.preventDefault(); this._undo(); }
        if ((commandKey && key === 'y') || (commandKey && e.shiftKey && key === 'z')) { e.preventDefault(); this._redo(); }
        if (commandKey && key === 'a') { e.preventDefault(); this._selectAllParts(); }
        if (commandKey && key === 'c') { e.preventDefault(); this._copySelection(); }
        if (commandKey && key === 'v') { e.preventDefault(); this._pasteSelection(); }
        if (commandKey && key === 'd') { e.preventDefault(); this._duplicateSelection(); }
        if (e.key === 'Escape') { e.preventDefault(); this._clearSelection(); }
        if (!commandKey && key === 'f') { e.preventDefault(); this._getSelectedParts().length ? this._fitSelectionView() : this._fitView(); }
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          const step = e.shiftKey ? this.gridSize : 5;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          this._nudgeSelection(dx, dy);
        }
      });
      document.addEventListener('keyup', e => {
        if (e.code === 'Space') this._setSpacePanActive(false);
      });

      // ── Toolbar actions ──
      this.toolbar.querySelector('#ccTo3d')?.addEventListener('click', () => {
        if (typeof window._synbioAPI?.ingestCanvasCircuitIntoChassis3d === 'function') {
          window._synbioAPI.ingestCanvasCircuitIntoChassis3d();
        }
      });
      this.toolbar.querySelector('#ccUndo')?.addEventListener('click', () => this._undo());
      this.toolbar.querySelector('#ccRedo')?.addEventListener('click', () => this._redo());
      this.toolbar.querySelector('#ccDelete')?.addEventListener('click', () => this._deleteSelected());
      this.toolbar.querySelector('#ccClear')?.addEventListener('click', () => this.clear());
      this.toolbar.querySelector('#ccAutoLayout')?.addEventListener('click', () => this._autoLayout());
      this.toolbar.querySelector('#ccZoomIn')?.addEventListener('click', () => { this._semanticZoom(-100); });
      this.toolbar.querySelector('#ccZoomOut')?.addEventListener('click', () => { this._semanticZoom(100); });
      this.toolbar.querySelector('#ccFit')?.addEventListener('click', () => this._fitView());
      this.toolbar.querySelector('#ccExport')?.addEventListener('click', () => this._exportImage());
      this.toolbar.querySelector('#ccExportSvg')?.addEventListener('click', () => this._exportSVG());
      this.toolbar.querySelector('#ccToCode')?.addEventListener('click', () => this._generateCode());
      this.toolbar.querySelector('#ccFromCode')?.addEventListener('click', () => this._importFromCode());
      this.toolbar.querySelector('#ccNetwork')?.addEventListener('click', () => this._openNetworkForSelection());
      this.toolbar.querySelector('#ccPlasmid')?.addEventListener('click', () => window.PlasmidMap?.toggle?.());
      this.toolbar.querySelector('#ccMegaBioCad')?.addEventListener('click', () => { this.workbenchTab = 'megaboard'; this._updateWorkbench(); });
      this.toolbar.querySelector('#ccSequenceAtlas')?.addEventListener('click', () => { this.workbenchTab = 'sequences'; this._updateWorkbench(); });
      this.toolbar.querySelector('#ccAssemblyQc')?.addEventListener('click', () => { this.workbenchTab = 'assembly'; this._updateWorkbench(); });
      this.toolbar.querySelector('#ccExperimentOps')?.addEventListener('click', () => { this.workbenchTab = 'experiment'; this._updateWorkbench(); });
      this.toolbar.querySelector('#ccSelectAll')?.addEventListener('click', () => this._selectAllParts());
      this.toolbar.querySelector('#ccDuplicateSelection')?.addEventListener('click', () => this._duplicateSelection());
      this.toolbar.querySelector('#ccCopySelection')?.addEventListener('click', () => this._copySelection());
      this.toolbar.querySelector('#ccPasteSelection')?.addEventListener('click', () => this._pasteSelection());
      this.toolbar.querySelector('#ccAlignBackbone')?.addEventListener('click', () => this._alignSelection('backbone'));
      this.toolbar.querySelector('#ccDistributeSelection')?.addEventListener('click', () => this._distributeSelection('x'));
      this.toolbar.querySelector('#ccBringFront')?.addEventListener('click', () => this._moveSelectionLayer('front'));
      this.toolbar.querySelector('#ccSendBack')?.addEventListener('click', () => this._moveSelectionLayer('back'));
      this.toolbar.querySelector('#ccToggleGrid')?.addEventListener('change', e => this._setViewOption('grid', e.target.checked));
      this.toolbar.querySelector('#ccToggleBands')?.addEventListener('change', e => this._setViewOption('bands', e.target.checked));
      this.toolbar.querySelector('#ccToggleConnections')?.addEventListener('change', e => this._setViewOption('connections', e.target.checked));
      this.toolbar.querySelector('#ccToggleDiagnostics')?.addEventListener('change', e => this._setViewOption('diagnostics', e.target.checked));
      this.toolbar.querySelector('#ccToggleMinimap')?.addEventListener('change', e => this._setViewOption('minimap', e.target.checked));
      this.toolbar.querySelector('#ccToggleSnap')?.addEventListener('change', e => this._setViewOption('snap', e.target.checked));
      this.liveSimulationHud?.addEventListener('click', event => {
        const actionButton = event.target.closest('[data-live-sim-action]');
        if (!actionButton) return;
        const action = actionButton.dataset.liveSimAction;
        if (action === 'toggle') this._toggleLiveSimulationPlayback();
        if (action === 'reset') this._resetLiveSimulationPlayback();
        if (action === 'rerun') this._scheduleLiveSimulation({ immediate: true, force: true });
      });
      this.liveSimulationHud?.querySelector('[data-live-sim-speed]')?.addEventListener('change', event => {
        const speed = Number(event.target.value || 1);
        this.liveSimulationState.speed = Number.isFinite(speed) ? Math.max(0.25, Math.min(8, speed)) : 1;
        this._updateLiveSimulationHud();
      });

      this.workbench?.addEventListener('click', e => {
        const tabBtn = e.target.closest('[data-workbench-tab]');
        if (tabBtn) {
          this.workbenchTab = tabBtn.dataset.workbenchTab;
          this._updateWorkbench();
          return;
        }
        const focusBtn = e.target.closest('[data-focus-part-id]');
        if (focusBtn) {
          const partId = Number(focusBtn.dataset.focusPartId || 0);
          const part = this.parts.find(candidate => candidate.id === partId);
          if (part) {
            this.selectedPart = part;
            this._centerOnPart(part);
            this._showProps(part);
            this._render();
          }
          return;
        }
        const addBtn = e.target.closest('[data-add-part]');
        if (addBtn) {
          this._addPartToBackbone(addBtn.dataset.addPart);
          return;
        }
        const moduleBtn = e.target.closest('[data-add-module]');
        if (moduleBtn) {
          this._insertModule(moduleBtn.dataset.addModule);
          return;
        }
        const catalogBtn = e.target.closest('[data-add-catalog-part]');
        if (catalogBtn) {
          this._insertCatalogPartByName(catalogBtn.dataset.addCatalogPart);
          return;
        }
        const bundleBtn = e.target.closest('[data-add-bundle-index]');
        if (bundleBtn) {
          this._insertRecommendedBundle(Number(bundleBtn.dataset.addBundleIndex || -1));
          return;
        }
        const variantBtn = e.target.closest('[data-apply-variant-index]');
        if (variantBtn) {
          this._applyVariantByIndex(Number(variantBtn.dataset.applyVariantIndex || -1));
          return;
        }
        const snapshotBtn = e.target.closest('[data-load-comparison-candidate]');
        if (snapshotBtn) {
          this._applyComparisonCandidate(snapshotBtn.dataset.loadComparisonCandidate || '');
          return;
        }
        const saveDesignBtn = e.target.closest('[data-save-current-design]');
        if (saveDesignBtn) {
          this._saveCurrentDesignSnapshot();
          return;
        }
        const deleteSavedBtn = e.target.closest('[data-delete-saved-design-id]');
        if (deleteSavedBtn) {
          this._deleteSavedDesignSnapshot(deleteSavedBtn.dataset.deleteSavedDesignId || '');
          return;
        }
        const exportAssemblyBtn = e.target.closest('[data-export-assembly-protocol]');
        if (exportAssemblyBtn) {
          this._exportAssemblyProtocol(exportAssemblyBtn.dataset.exportAssemblyProtocol || 'all');
          return;
        }
        const exportFragmentBtn = e.target.closest('[data-export-assembly-fragment-index]');
        if (exportFragmentBtn) {
          this._exportAssemblyProtocol(`fragment:${exportFragmentBtn.dataset.exportAssemblyFragmentIndex || ''}`);
          return;
        }
        const openToolBtn = e.target.closest('[data-open-tool-panel]');
        if (openToolBtn) {
          this._openToolPanel(openToolBtn.dataset.openToolPanel || '');
          return;
        }
        const openWorkbenchTabBtn = e.target.closest('[data-open-workbench-tab]');
        if (openWorkbenchTabBtn) {
          this.workbenchTab = openWorkbenchTabBtn.dataset.openWorkbenchTab || 'overview';
          this._updateWorkbench();
          return;
        }
        const openVisualPanelBtn = e.target.closest('[data-open-visual-panel]');
        if (openVisualPanelBtn) {
          const panel = openVisualPanelBtn.dataset.openVisualPanel || '';
          if (panel === 'network') this._openNetworkForSelection();
          if (panel === 'plasmid') window.PlasmidMap?.toggle?.();
          return;
        }
        const chassisTemplateBtn = e.target.closest('[data-load-chassis-template]');
        if (chassisTemplateBtn) {
          this._loadChassisDesignTemplate(chassisTemplateBtn.dataset.loadChassisTemplate || 'auto');
          return;
        }
        const chassisPartsBtn = e.target.closest('[data-open-chassis-parts]');
        if (chassisPartsBtn) {
          this._openActiveChassisParts();
          return;
        }
        const megaActionBtn = e.target.closest('[data-mega-action]');
        if (megaActionBtn) {
          const action = megaActionBtn.dataset.megaAction || '';
          if (action === 'load-sequences') {
            this.parts.forEach(part => this._loadSequenceForPart(part, 'biocad-board'));
            this.workbenchTab = 'megaboard';
            this._updateWorkbench();
          } else if (action === 'clear-sequences') {
            this.parts.forEach(part => this._clearSequenceOverrideForPart(part, 'biocad-board'));
            this.workbenchTab = 'megaboard';
            this._updateWorkbench();
          } else if (action === 'auto-layout') {
            this._autoLayout();
            this.workbenchTab = 'megaboard';
            this._updateWorkbench();
          } else if (action === 'inventory') {
            void this._runInventoryAudit();
          } else if (action === 'packet') {
            void this._createExperimentPacket();
          }
          return;
        }
        const exportSequenceBtn = e.target.closest('[data-export-sequence-fasta]');
        if (exportSequenceBtn) {
          this._exportSequenceFasta(exportSequenceBtn.dataset.exportSequenceFasta || 'construct');
          return;
        }
        const loadPartSeqBtn = e.target.closest('[data-seq-load-part-id]');
        if (loadPartSeqBtn) {
          const part = this.parts.find(candidate => candidate.id === Number(loadPartSeqBtn.dataset.seqLoadPartId || 0));
          if (part) {
            this._loadSequenceForPart(part, 'atlas');
          }
          return;
        }
        const clearPartSeqBtn = e.target.closest('[data-seq-clear-part-id]');
        if (clearPartSeqBtn) {
          const part = this.parts.find(candidate => candidate.id === Number(clearPartSeqBtn.dataset.seqClearPartId || 0));
          if (part) {
            this._clearSequenceOverrideForPart(part, 'atlas');
          }
          return;
        }
        const runAuditBtn = e.target.closest('[data-run-inventory-audit]');
        if (runAuditBtn) {
          void this._runInventoryAudit();
          return;
        }
        const runSimBtn = e.target.closest('[data-run-runtime-simulation]');
        if (runSimBtn) {
          void this._runRuntimeSimulation(runSimBtn.dataset.runRuntimeSimulation || 'ode');
          return;
        }
        const createExperimentBtn = e.target.closest('[data-create-experiment-packet]');
        if (createExperimentBtn) {
          void this._createExperimentPacket();
          return;
        }
        const openNotebookBtn = e.target.closest('[data-open-lab-notebook]');
        if (openNotebookBtn) {
          void this._openLabNotebook();
          return;
        }
        const openReviewBtn = e.target.closest('[data-open-design-review]');
        if (openReviewBtn) {
          this._openDesignReview();
          return;
        }
        const reviewActionBtn = e.target.closest('[data-review-action]');
        if (reviewActionBtn) {
          void this._applyReviewQuickAction(reviewActionBtn.dataset.reviewAction || '');
        }
      });

      this.workbench?.addEventListener('change', e => {
        const hostSelect = e.target.closest('[data-host-profile-select]');
        if (hostSelect) {
          this.selectedHostProfile = hostSelect.value || 'auto';
          this._updateWorkbench();
          this._scheduleLiveSimulation({ force: true });
        }
      });

      // ── Resize ──
      this._handleWindowResize = () => this.relayout();
      window.addEventListener('resize', this._handleWindowResize);
      this._handleChassisContextChange = event => {
        if (event.detail) this.applyChassisContext(event.detail, { openHosts: true, source: 'explorer-event' });
        else { this.activeChassisContext = null; this._updateWorkbench(); this._render(); }
      };
      window.addEventListener('synbio:chassis-context-changed', this._handleChassisContextChange);
      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObserver = new ResizeObserver(() => this.relayout());
        this._resizeObserver.observe(this.container);
        if (this.viewport) this._resizeObserver.observe(this.viewport);
      }
    }

    // ────────────────────────────────────────────────────────────
    // Part Management
    // ────────────────────────────────────────────────────────────
    _addPart(type, x, y, name, meta) {
      const glyph = SBOL_GLYPHS[type];
      if (!glyph) return;
      if (!meta?.skipUndo) this._saveUndo();
      const part = {
        id: this.nextId++,
        type,
        name: name || `${glyph.label}_${this.nextId - 1}`,
        x: (meta?.snapToGrid ?? this.viewOptions.snap) ? Math.round(x / this.gridSize) * this.gridSize : x,
        y: (meta?.snapToGrid ?? this.viewOptions.snap) ? Math.round(y / this.gridSize) * this.gridSize : y,
        width: glyph.width,
        height: glyph.height,
        properties: Object.assign(this._defaultProps(type), meta?.properties || {}),
        trace: this._createTraceMeta(name || `${glyph.label}_${this.nextId - 1}`, meta?.source || 'canvas', meta?.sourceLine || null),
      };
      this.parts.push(part);
      if (!meta?.silent) {
        this.selectedPart = part;
        this.selectedPartIds = new Set([part.id]);
        this._updateInfo();
        this._showProps(part);
        this._render();
        this._emitSelectionChange('add-part');
        this._emitChange();
      }
      return part;
    }

    _decodePaletteEntry(serializedEntry, fallbackType) {
      if (!serializedEntry) {
        return fallbackType ? { type: fallbackType } : null;
      }
      try {
        const parsed = JSON.parse(decodeURIComponent(serializedEntry));
        return parsed?.type ? parsed : (fallbackType ? { type: fallbackType } : null);
      } catch {
        return fallbackType ? { type: fallbackType } : null;
      }
    }

    _addPalettePart(entry, x, y) {
      const paletteEntry = typeof entry === 'string' ? { type: entry } : entry;
      const glyph = SBOL_GLYPHS[paletteEntry?.type];
      if (!glyph) return null;
      const partName = paletteEntry.name
        ? this._ensureUniqueDesignName({ parts: this.parts }, paletteEntry.name)
        : undefined;
      return this._addPart(paletteEntry.type, x, y, partName, {
        properties: paletteEntry.properties || {},
        source: paletteEntry.source || `palette:${paletteEntry.type}`,
      });
    }

    _addPartToBackbone(entry) {
      // Auto-place on backbone sequentially
      const paletteEntry = typeof entry === 'string' ? { type: entry } : entry;
      const glyph = SBOL_GLYPHS[paletteEntry?.type];
      if (!glyph) return;
      const lastX = this.parts.length > 0
        ? Math.max(...this.parts.map(p => p.x + p.width)) + 15
        : 40;
      this._addPalettePart(paletteEntry, lastX, this.backboneY - glyph.height);

      // Optionally auto-sort after adding if auto-layout mode is active
      if (this._autoLayoutMode) {
        this._autoLayout();
      }
    }

    _buildLibraryContext() {
      const hostSet = new Set();
      const compatibility = new Set();
      let maxBiosafety = 1;

      for (const part of this.parts) {
        const props = part.properties || {};
        const hosts = Array.isArray(props.hostCompatibility) ? props.hostCompatibility : [];
        const tags = Array.isArray(props.compatibilityTags) ? props.compatibilityTags : [];
        const biosafetyText = String(props.biosafetyLevel || '').toLowerCase();
        hosts.forEach(host => hostSet.add(String(host)));
        tags.forEach(tag => compatibility.add(String(tag)));
        const bslNumber = Number((biosafetyText.match(/[0-9]+/) || [1])[0]);
        maxBiosafety = Math.max(maxBiosafety, bslNumber || 1);
      }

      return {
        existingHostSet: Array.from(hostSet),
        existingCompatibilityTags: Array.from(compatibility),
        maxBiosafety,
      };
    }

    _semanticType(partOrType) {
      const raw = typeof partOrType === 'string'
        ? String(partOrType)
        : String(partOrType?.type || '');
      return SEMANTIC_TYPE_ALIASES[raw] || raw;
    }

    _isSemanticType(partOrType, expectedType) {
      return this._semanticType(partOrType) === expectedType;
    }

    _matchesSemanticType(partOrType, expectedTypes) {
      return expectedTypes.includes(this._semanticType(partOrType));
    }

    addLibraryPart(payload, position = {}) {
      if (!payload) return { ok: false, validation: { errors: ['Payload vacío'], warnings: [] } };

      const context = this._buildLibraryContext();
      const validation = window.SynBioData?.validatePartContext?.(payload, context) || { ok: true, errors: [], warnings: [] };
      if (!validation.ok) {
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`Inserción bloqueada: ${validation.errors.join('; ')}`, 'warning');
        }
        return { ok: false, validation };
      }

      const glyphType = payload.glyphType && SBOL_GLYPHS[payload.glyphType] ? payload.glyphType : 'cds';
      const glyph = SBOL_GLYPHS[glyphType];
      const fallbackX = this.parts.length > 0
        ? Math.max(...this.parts.map(part => part.x + part.width)) + 20
        : 40;
      const x = Number.isFinite(position.x) ? position.x : fallbackX;
      const y = Number.isFinite(position.y) ? position.y : this.backboneY - glyph.height;
      const part = this._addPart(glyphType, x, y, payload.name, {
        source: 'parts-library',
        properties: {
          registry: payload.registry || '',
          originalType: payload.type || '',
          sourceCategory: payload.category || '',
          hostCompatibility: payload.hostCompatibility || [],
          compatibilityTags: payload.compatibilityTags || [],
          biosafetyLevel: payload.biosafetyLevel || 'bsl-1',
          evidenceLevel: payload.evidenceLevel || 'low',
          riskLevel: payload.riskLevel || 'low',
          burdenLevel: payload.burdenLevel || 'low',
          gcContent: payload.gcContent,
          lengthBp: payload.len,
          provenance: payload.provenance || '',
          functionTag: payload.primaryFunction || '',
          description: payload.desc || '',
        },
      });

      if (validation.warnings.length && typeof window._synbioLog === 'function') {
        window._synbioLog(`Parte insertada con advertencias: ${validation.warnings.join('; ')}`, 'warn');
      } else if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Parte insertada desde Parts Library: ${payload.name}`, 'success');
      }

      return { ok: true, validation, part };
    }

    _defaultProps(type) {
      const semanticType = this._semanticType(type);
      const defaults = {
        promoter: { registry: 'BBa_J23100', strength: '1.0', type: 'constitutive' },
        enhancer: { registry: '', strength: 'modulatory', type: 'enhancer' },
        riboswitch: { registry: '', ligand: 'theophylline', mode: 'translational' },
        aptamer: { registry: '', ligand: 'ATP', kd: 'n/d' },
        ribozyme: { registry: 'RiboJ', cleavage: 'self-cleaving', insulation: 'high' },
        rbs: { registry: 'BBa_B0034', strength: '1.0', type: 'standard' },
        spacer: { registry: '', lengthBp: '20', role: 'buffer' },
        scar: { registry: '', lengthBp: '4', role: 'assembly scar' },
        linker: { registry: '', linkerType: 'flexible', lengthAA: '5' },
        cds: { registry: '', product: 'GFP', length: '720', codonOptimized: false },
        sgrna: { registry: '', guide: 'target_01', scaffold: 'SpCas9' },
        signal_peptide: { registry: '', localization: 'secreted', cleavageSite: 'standard' },
        degron: { registry: 'LVA', type: 'proteolytic', halfLife: 'short' },
        terminator: { registry: 'BBa_B0015', efficiency: '98.4%', type: 'bidirectional' },
        operator: { registry: '', repressor: 'LacI', type: 'negative' },
        reporter: { registry: 'BBa_E0040', fluorescence: 'green', excitation: '488nm', emission: '509nm' },
        enzyme: { registry: '', product: 'Enzyme', pathwayRole: 'conversion', km: 'n/d' },
        origin: { registry: 'pUC', copyNumber: 'high (~500)', incompatibilityGroup: 'ColE1' },
        selection_marker: { registry: 'AmpR', antibiotic: 'ampicillin', resistanceLevel: 'standard' },
        insulator: { registry: 'BBa_B0040', type: 'ribozyme-based' },
      };
      const customDefaults = {
        inducible_promoter: { registry: 'pTet', strength: 'inducible', type: 'inducible' },
        repressor_operator: { registry: 'TetO', repressor: 'TetR', type: 'negative' },
        toehold_switch: { registry: 'THS-A', ligand: 'trigger_RNA', mode: 'translational' },
        ribozyme_insulator: { registry: 'RiboJ', cleavage: 'self-cleaving', insulation: 'high', lengthBp: '75' },
        strong_rbs: { registry: 'BBa_B0034', strength: '1.0', type: 'strong' },
        kozak_sequence: { registry: 'Kozak_consensus', strength: '0.85', type: 'eukaryotic-kozak', lengthBp: '12' },
        utr_spacer: { registry: 'UTR_buffer', lengthBp: '24', role: '5utr' },
        flex_linker: { registry: '(GGGGS)2', linkerType: 'flexible', lengthAA: '10' },
        effector_cds: { registry: 'Effector_X', product: 'EffectorX', length: '780', codonOptimized: true },
        luciferase_reporter: { registry: 'NanoLuc', fluorescence: 'luminescent', excitation: 'n/a', emission: '460nm', length: '513' },
        pathway_enzyme: { registry: 'PathwayEnz', product: 'Catalytic step', pathwayRole: 'rate-limiting', km: '25uM', length: '1050' },
        secretion_signal: { registry: 'PelB', localization: 'periplasmic', cleavageSite: 'AXA', lengthBp: '66' },
        double_terminator: { registry: 'BBa_B0015', efficiency: '99%', type: 'double', lengthBp: '90' },
        concentric_origin: { registry: 'pSC101', copyNumber: 'low (~5)', incompatibilityGroup: 'pSC101', lengthBp: '900' },
        shield_marker: { registry: 'KanR', antibiotic: 'kanamycin', resistanceLevel: 'high', lengthBp: '900' },
        fence_insulator: { registry: 'RiboJ', type: 'ribozyme-based', lengthBp: '60' },
      };
      return Object.assign({}, defaults[semanticType] || {}, customDefaults[type] || {});
    }

    _loadPreset(presetId) {
      const preset = PRESET_CIRCUITS[presetId];
      if (!preset) return;

      this._saveUndo();
      this.parts = [];
      this.connections = [];
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this.nextId = 1;

      let cursorX = 40;
      preset.parts.forEach((definition) => {
        const glyph = SBOL_GLYPHS[definition.type] || SBOL_GLYPHS.cds;
        const x = typeof definition.x === 'number' ? definition.x : cursorX;
        const y = typeof definition.y === 'number' ? definition.y : this.backboneY - glyph.height;
        this._addPart(definition.type, x, y, definition.name, {
          properties: definition.properties || {},
          source: `preset:${presetId}`,
          silent: true,
          skipUndo: true,
        });
        if (typeof definition.x !== 'number') {
          cursorX += glyph.width + 18;
        }
      });

      preset.connections.forEach((connection) => {
        const fromPart = this.parts.find((part) => part.name === connection.from);
        const toPart = this.parts.find((part) => part.name === connection.to);
        if (!fromPart || !toPart) return;
        this.connections.push({
          from: fromPart.id,
          to: toPart.id,
          type: connection.type,
          label: CONNECTION_TYPES[connection.type]?.glyph || '↔',
        });
      });

      this._fitView();
      this._refreshOperationalState();
      this._selectAllParts({ reason: 'preset-loaded', silentLog: true });
      this._render();
      this._emitChange();
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Preset cargado: ${preset.label} (${this.parts.length} partes)`, 'success');
      }
    }

    _insertModule(moduleId) {
      const module = QUICK_MODULES[moduleId];
      if (!module) return;
      this._saveUndo();
      const startX = this.parts.length > 0
        ? Math.max(...this.parts.map(part => part.x + part.width)) + 50
        : 40;
      let cursorX = startX;
      const localMap = {};
      module.parts.forEach(definition => {
        const glyph = SBOL_GLYPHS[definition.type] || SBOL_GLYPHS.cds;
        const part = this._addPart(definition.type, cursorX, this.backboneY - glyph.height, definition.name, {
          properties: definition.properties || {},
          source: `module:${moduleId}`,
          silent: true,
          skipUndo: true,
        });
        localMap[definition.name] = part;
        cursorX += glyph.width + 18;
      });
      module.connections.forEach(connection => {
        const fromPart = localMap[connection.from];
        const toPart = localMap[connection.to];
        if (!fromPart || !toPart) return;
        this.connections.push({
          from: fromPart.id,
          to: toPart.id,
          type: connection.type,
          label: CONNECTION_TYPES[connection.type]?.glyph || '↔',
        });
      });
      this.selectedPart = localMap[module.parts[0]?.name] || null;
      this.selectedPartIds = this.selectedPart ? new Set([this.selectedPart.id]) : new Set();
      if (this.selectedPart) this._showProps(this.selectedPart);
      this._fitView();
      this._refreshOperationalState();
      this._updateWorkbench();
      this._render();
      this._emitSelectionChange('module-inserted');
      this._emitChange();
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Módulo insertado: ${module.label} (${module.parts.length} partes)`, 'success');
      }
    }

    _createTraceMeta(name, source, sourceLine) {
      const stamp = new Date().toISOString();
      return {
        source: source || 'canvas',
        sourceLine: sourceLine || null,
        createdAt: stamp,
        lastModifiedAt: stamp,
        sourceName: name || '',
        history: [`${stamp} · creado desde ${source || 'canvas'}`],
      };
    }

    _touchPart(part, action) {
      if (!part) return;
      if (!part.trace) {
        part.trace = this._createTraceMeta(part.name, 'canvas', null);
      }
      const stamp = new Date().toISOString();
      part.trace.lastModifiedAt = stamp;
      part.trace.history = part.trace.history || [];
      part.trace.history.unshift(`${stamp} · ${action}`);
      part.trace.history = part.trace.history.slice(0, 6);
    }

    _isTextEditingTarget(target) {
      const el = target && target.closest ? target.closest('input, textarea, select, [contenteditable="true"]') : null;
      return !!el;
    }

    _getSelectedParts() {
      const ids = this.selectedPartIds instanceof Set ? this.selectedPartIds : new Set();
      if (!ids.size && this.selectedPart) ids.add(this.selectedPart.id);
      return this.parts.filter(part => ids.has(part.id));
    }

    _isPartSelected(part) {
      if (!part) return false;
      return this.selectedPartIds?.has(part.id) || this.selectedPart?.id === part.id;
    }

    _isWholeCircuitSelected() {
      return this.parts.length > 0 && this._getSelectedParts().length === this.parts.length;
    }

    _syncSelectedPart(primaryPart) {
      if (primaryPart) {
        this.selectedPart = primaryPart;
      } else {
        const selected = this._getSelectedParts();
        this.selectedPart = selected.length === 1 ? selected[0] : null;
      }
      const selectedCount = this._getSelectedParts().length;
      if (selectedCount > 1) this._showBatchProps();
      else if (this.selectedPart) this._showProps(this.selectedPart);
      else this._showPropsEmpty();
    }

    _selectSinglePart(part) {
      this.selectedPartIds = new Set(part ? [part.id] : []);
      this.selectedPart = part || null;
      if (part) this._showProps(part);
      else this._showPropsEmpty();
      this._updateInfo();
      this._emitSelectionChange('single');
    }

    _togglePartSelection(part) {
      if (!part) return;
      const next = new Set(this.selectedPartIds || []);
      if (next.has(part.id)) next.delete(part.id);
      else next.add(part.id);
      this.selectedPartIds = next;
      this._syncSelectedPart(next.has(part.id) ? part : null);
      this._updateInfo();
      this._emitSelectionChange('toggle');
    }

    _clearSelection() {
      const hadSelection = this._getSelectedParts().length > 0;
      this.selectedPartIds = new Set();
      this.selectedPart = null;
      this.selectionBox = null;
      this._showPropsEmpty();
      this._updateInfo();
      this._render();
      if (hadSelection) this._emitSelectionChange('clear');
    }

    _selectAllParts(options = {}) {
      if (!this.parts.length) return;
      this.selectedPartIds = new Set(this.parts.map(part => part.id));
      this.selectedPart = null;
      this._showBatchProps();
      this._updateInfo();
      if (options.fit !== false) this._fitSelectionView({ padding: 70, render: false });
      this._render();
      this._emitSelectionChange(options.reason || 'select-all');
      if (!options.silentLog && typeof window._synbioLog === 'function') {
        window._synbioLog(`Circuito completo seleccionado (${this.parts.length} partes)`, 'info');
      }
    }

    _getSelectionBounds(parts) {
      const selected = parts || this._getSelectedParts();
      if (!selected.length) return null;
      const minX = Math.min(...selected.map(part => part.x));
      const minY = Math.min(...selected.map(part => part.y));
      const maxX = Math.max(...selected.map(part => part.x + part.width));
      const maxY = Math.max(...selected.map(part => part.y + part.height));
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }

    _normalizeSelectionRect(box) {
      if (!box) return null;
      const minX = Math.min(box.startX, box.endX);
      const maxX = Math.max(box.startX, box.endX);
      const minY = Math.min(box.startY, box.endY);
      const maxY = Math.max(box.startY, box.endY);
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }

    _selectPartsInBox(box) {
      const rect = this._normalizeSelectionRect(box);
      if (!rect || (rect.width < 4 && rect.height < 4)) return false;
      const next = box.append ? new Set(this.selectedPartIds || []) : new Set();
      this.parts.forEach(part => {
        const overlaps = part.x <= rect.maxX && part.x + part.width >= rect.minX && part.y <= rect.maxY && part.y + part.height >= rect.minY;
        if (overlaps) next.add(part.id);
      });
      this.selectedPartIds = next;
      this._syncSelectedPart(null);
      this._updateInfo();
      this._emitSelectionChange('box');
      return true;
    }

    _copySelection() {
      const selected = this._getSelectedParts();
      if (!selected.length) return;
      const selectedIds = new Set(selected.map(part => part.id));
      this.clipboardSnapshot = {
        parts: JSON.parse(JSON.stringify(selected)),
        connections: JSON.parse(JSON.stringify(this.connections.filter(conn => selectedIds.has(conn.from) && selectedIds.has(conn.to)))),
      };
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Selección copiada: ${selected.length} parte(s)`, 'info');
      }
    }

    _pasteSelection() {
      if (!this.clipboardSnapshot?.parts?.length) return;
      this._duplicateSelection(this.clipboardSnapshot);
    }

    _duplicateSelection(snapshot) {
      const sourceParts = snapshot?.parts || this._getSelectedParts();
      if (!sourceParts.length) return;
      const sourceConnections = snapshot?.connections || this.connections.filter(conn => sourceParts.some(part => part.id === conn.from) && sourceParts.some(part => part.id === conn.to));
      this._saveUndo();
      const oldToNew = new Map();
      const offset = snapshot ? 36 : 28;
      const newIds = [];
      sourceParts.forEach(source => {
        const glyph = SBOL_GLYPHS[source.type] || SBOL_GLYPHS.cds;
        const nextId = this.nextId++;
        const baseName = snapshot ? source.name : `${source.name}_copy`;
        const duplicate = JSON.parse(JSON.stringify(source));
        duplicate.id = nextId;
        duplicate.name = this._ensureUniqueDesignName({ parts: this.parts }, baseName);
        duplicate.x = Math.round((source.x + offset) / this.gridSize) * this.gridSize;
        duplicate.y = Math.round((source.y + offset) / this.gridSize) * this.gridSize;
        duplicate.width = glyph.width;
        duplicate.height = glyph.height;
        duplicate.trace = this._createTraceMeta(duplicate.name, snapshot ? 'clipboard-paste' : 'canvas-duplicate', null);
        this.parts.push(duplicate);
        oldToNew.set(source.id, nextId);
        newIds.push(nextId);
      });
      sourceConnections.forEach(conn => {
        const from = oldToNew.get(conn.from);
        const to = oldToNew.get(conn.to);
        if (!from || !to) return;
        this.connections.push({ ...JSON.parse(JSON.stringify(conn)), from, to });
      });
      this.selectedPartIds = new Set(newIds);
      this.selectedPart = this.parts.find(part => part.id === newIds[0]) || null;
      this._refreshOperationalState();
      this._syncSelectedPart(this.selectedPart);
      this._render();
      this._emitChange();
    }

    _alignSelection(mode) {
      const selected = this._getSelectedParts();
      if (selected.length < 2 && mode !== 'backbone') return;
      this._saveUndo();
      const bounds = this._getSelectionBounds(selected);
      selected.forEach(part => {
        if (mode === 'left') part.x = bounds.minX;
        if (mode === 'center') part.x = Math.round((bounds.minX + bounds.width / 2 - part.width / 2) / this.gridSize) * this.gridSize;
        if (mode === 'right') part.x = bounds.maxX - part.width;
        if (mode === 'top') part.y = bounds.minY;
        if (mode === 'middle') part.y = Math.round((bounds.minY + bounds.height / 2 - part.height / 2) / this.gridSize) * this.gridSize;
        if (mode === 'bottom') part.y = bounds.maxY - part.height;
        if (mode === 'backbone') part.y = this.backboneY - part.height;
        this._touchPart(part, `alineada (${mode})`);
      });
      this._render();
      this._emitChange();
      this._syncSelectedPart(this.selectedPart);
    }

    _distributeSelection(axis) {
      const selected = this._getSelectedParts().sort((a, b) => axis === 'y' ? a.y - b.y : a.x - b.x);
      if (selected.length < 3) return;
      this._saveUndo();
      const first = selected[0];
      const last = selected[selected.length - 1];
      if (axis === 'y') {
        const span = (last.y - first.y) / (selected.length - 1);
        selected.forEach((part, index) => { part.y = Math.round((first.y + span * index) / this.gridSize) * this.gridSize; this._touchPart(part, 'distribuida verticalmente'); });
      } else {
        const span = (last.x - first.x) / (selected.length - 1);
        selected.forEach((part, index) => { part.x = Math.round((first.x + span * index) / this.gridSize) * this.gridSize; this._touchPart(part, 'distribuida horizontalmente'); });
      }
      this._render();
      this._emitChange();
      this._syncSelectedPart(this.selectedPart);
    }

    _moveSelectionLayer(direction) {
      const selected = this._getSelectedParts();
      if (!selected.length) return;
      const selectedIds = new Set(selected.map(part => part.id));
      this._saveUndo();
      const moving = this.parts.filter(part => selectedIds.has(part.id));
      const rest = this.parts.filter(part => !selectedIds.has(part.id));
      this.parts = direction === 'back' ? [...moving, ...rest] : [...rest, ...moving];
      this._render();
      this._emitChange();
    }

    _nudgeSelection(dx, dy) {
      const selected = this._getSelectedParts();
      if (!selected.length) return;
      this._saveUndo();
      selected.forEach(part => {
        part.x += dx;
        part.y += dy;
        this._touchPart(part, `desplazada ${dx},${dy}`);
      });
      this._render();
      this._emitChange();
      this._syncSelectedPart(this.selectedPart);
    }

    _setViewOption(key, value) {
      if (!Object.prototype.hasOwnProperty.call(this.viewOptions, key)) return;
      this.viewOptions[key] = Boolean(value);
      this._render();
    }

    _setSpacePanActive(active) {
      this._spacePanActive = Boolean(active);
      if (!this.canvas || this._panStart || this.dragging || this.connecting) return;
      this.canvas.style.cursor = this._spacePanActive ? 'grab' : (this.hoveredPart ? 'pointer' : 'default');
    }

    _deleteSelected() {
      const selected = this._getSelectedParts();
      if (!selected.length) return;
      this._saveUndo();
      const ids = new Set(selected.map(part => part.id));
      this.parts = this.parts.filter(p => !ids.has(p.id));
      this.connections = this.connections.filter(c => !ids.has(c.from) && !ids.has(c.to));
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this._showPropsEmpty();
      this._updateInfo();
      this._render();
      this._emitChange();
    }

    // ────────────────────────────────────────────────────────────
    // Mouse Handlers
    // ────────────────────────────────────────────────────────────
    _getCanvasPos(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left - this.pan.x) / this.zoom,
        y: (e.clientY - rect.top - this.pan.y) / this.zoom,
      };
    }

    _hitTest(mx, my) {
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        if (mx >= p.x && mx <= p.x + p.width && my >= p.y && my <= p.y + p.height) {
          return p;
        }
      }
      return null;
    }

    _onMouseDown(e) {
      const pos = this._getCanvasPos(e);

      if (e.button === 1 || e.button === 2 || (e.button === 0 && (e.altKey || this._spacePanActive))) {
        if (e.button !== 2) e.preventDefault();
        this._panStart = { x: e.clientX - this.pan.x, y: e.clientY - this.pan.y, button: e.button, mode: 'gesture', moved: false, startX: e.clientX, startY: e.clientY };
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      if (e.shiftKey) {
        // Shift+click = start connection
        const hit = this._hitTest(pos.x, pos.y);
        if (hit) {
          this.connecting = { fromPart: hit, fromX: pos.x, fromY: pos.y, toX: pos.x, toY: pos.y };
        }
        return;
      }

      const hit = this._hitTest(pos.x, pos.y);
      if (hit) {
        if (e.ctrlKey || e.metaKey) {
          this._togglePartSelection(hit);
        } else if (!this._isPartSelected(hit)) {
          this._selectSinglePart(hit);
        }
        const selected = this._getSelectedParts();
        this.dragging = {
          part: hit,
          offsetX: pos.x - hit.x,
          offsetY: pos.y - hit.y,
          moved: false,
          group: selected.length > 1 && this._isPartSelected(hit)
            ? selected.map(part => ({ part, offsetX: pos.x - part.x, offsetY: pos.y - part.y }))
            : null,
        };
      } else {
        const hadSelection = this._getSelectedParts().length > 0;
        if (!e.ctrlKey && !e.metaKey) {
          this._panStart = { x: e.clientX - this.pan.x, y: e.clientY - this.pan.y, button: e.button, mode: 'background', moved: false, startX: e.clientX, startY: e.clientY, clearOnClick: hadSelection };
          this.canvas.style.cursor = 'grabbing';
          this._render();
          return;
        }
        this.selectionBox = {
          startX: pos.x,
          startY: pos.y,
          endX: pos.x,
          endY: pos.y,
          append: e.ctrlKey || e.metaKey,
        };
      }
      this._render();
    }

    _onMouseMove(e) {
      const pos = this._getCanvasPos(e);

      if (this._panStart) {
        if (Math.abs(e.clientX - this._panStart.startX) > 3 || Math.abs(e.clientY - this._panStart.startY) > 3) {
          this._panStart.moved = true;
        }
        this.pan.x = e.clientX - this._panStart.x;
        this.pan.y = e.clientY - this._panStart.y;
        this._render();
        return;
      }

      if (this.connecting) {
        this.connecting.toX = pos.x;
        this.connecting.toY = pos.y;
        this._render();
        return;
      }

      if (this.selectionBox) {
        this.selectionBox.endX = pos.x;
        this.selectionBox.endY = pos.y;
        this._render();
        return;
      }

      if (this.dragging) {
        if (!this.dragging.moved) {
          this._saveUndo();
          this.dragging.moved = true;
        }
        const group = this.dragging.group || [{ part: this.dragging.part, offsetX: this.dragging.offsetX, offsetY: this.dragging.offsetY }];
        group.forEach(item => {
          const nextX = pos.x - item.offsetX;
          const nextY = pos.y - item.offsetY;
          if (this.viewOptions.snap && !e.altKey) {
            item.part.x = Math.round(nextX / this.gridSize) * this.gridSize;
            item.part.y = Math.round(nextY / this.gridSize) * this.gridSize;
          } else {
            item.part.x = nextX;
            item.part.y = nextY;
          }
        });
        this._render();
        return;
      }

      // Hover detection
      const hit = this._hitTest(pos.x, pos.y);
      if (hit !== this.hoveredPart) {
        this.hoveredPart = hit;
        this.canvas.style.cursor = hit ? 'pointer' : (this._spacePanActive ? 'grab' : 'default');
        this._render();
      }
    }

    _onMouseUp(e) {
      if (this._panStart) {
        const panState = this._panStart;
        if (panState.button === 2 && panState.moved) this._suppressNextContextMenu = true;
        this._panStart = null;
        this.canvas.style.cursor = this._spacePanActive ? 'grab' : 'default';
        if (panState.mode === 'background' && panState.clearOnClick && !panState.moved) {
          this._clearSelection();
        }
        return;
      }

      if (this.connecting) {
        const pos = this._getCanvasPos(e);
        const hit = this._hitTest(pos.x, pos.y);
        if (hit && hit.id !== this.connecting.fromPart.id) {
          this._saveUndo();
          this.connections.push({
            from: this.connecting.fromPart.id,
            to: hit.id,
            type: 'activation',
            label: CONNECTION_TYPES.activation.glyph,
          });
          this._emitChange();
        }
        this.connecting = null;
        this._render();
        return;
      }

      if (this.selectionBox) {
        const selected = this._selectPartsInBox(this.selectionBox);
        this.selectionBox = null;
        if (!selected && !e.ctrlKey && !e.metaKey) {
          this._clearSelection();
        }
        this._render();
        return;
      }

      if (this.dragging) {
        const movedParts = this.dragging.group?.map(item => item.part) || [this.dragging.part];
        movedParts.forEach(part => this._touchPart(part, 'reposicionada en canvas'));
        this.dragging = null;
        if (movedParts.length) this._emitChange();
      }
    }

    _onDblClick(e) {
      const pos = this._getCanvasPos(e);
      const hit = this._hitTest(pos.x, pos.y);
      if (hit) {
        // Edit name inline
        const newName = prompt('Nombre de la parte:', hit.name);
        if (newName && newName.trim()) {
          this._saveUndo();
          hit.name = newName.trim();
          this._touchPart(hit, 'renombrada');
          this._showProps(hit);
          this._render();
          this._emitChange();
        }
      } else {
        this._getSelectedParts().length ? this._fitSelectionView() : this._fitView();
      }
    }

    _onWheel(e) {
      e.preventDefault();
      if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0)) {
        this.pan.x -= e.deltaX || e.deltaY;
        this.pan.y -= e.shiftKey ? 0 : e.deltaY;
        this._render();
        return;
      }
      this._semanticZoom(e.deltaY, { anchorEvent: e, anchorWorld: this._getCanvasPos(e) });
    }

    _semanticZoom(deltaY, options = {}) {
      const previousAnchor = options.anchorWorld || null;
      const anchorEvent = options.anchorEvent || null;
      var AL = window.AutoLayout;
      if (AL && AL.handleSemanticWheel) {
        var result = AL.handleSemanticWheel(this.zoom, deltaY, { smooth: true, accelerate: true });
        this.zoom = result.zoom;
        if (result.changed && typeof window._synbioLog === 'function') {
          window._synbioLog('Zoom semántico: ' + result.level.label, 'info');
        }
      } else {
        var delta = deltaY > 0 ? 0.92 : 1.08;
        this.zoom = Math.max(0.1, Math.min(20, this.zoom * delta));
      }
      if (previousAnchor && anchorEvent) {
        const rect = this.canvas.getBoundingClientRect();
        this.pan.x = anchorEvent.clientX - rect.left - previousAnchor.x * this.zoom;
        this.pan.y = anchorEvent.clientY - rect.top - previousAnchor.y * this.zoom;
      }
      this._updateInfo();
      this._render();
    }

    _autoLayout() {
      var AL = window.AutoLayout;
      if (!AL) return;
      if (this.parts.length === 0) {
        if (typeof window._synbioLog === 'function') window._synbioLog('No hay partes para organizar', 'warn');
        return;
      }
      this._saveUndo();
      AL.autoSortCanvasParts(this.parts, this.backboneY, 60);
      this.parts.forEach(part => this._touchPart(part, 'reordenada por unidades transcripcionales'));
      this._fitView();
      this._render();
      this._emitChange();
      if (typeof window._synbioLog === 'function') window._synbioLog("Auto-layout 5'→3' aplicado ✓ (" + this.parts.length + ' partes reordenadas)', 'success');
    }

    _onContextMenu(e) {
      e.preventDefault();
      if (this._suppressNextContextMenu) {
        this._suppressNextContextMenu = false;
        return;
      }
      const pos = this._getCanvasPos(e);
      const hit = this._hitTest(pos.x, pos.y);
      if (hit) {
        this.selectedPart = hit;
        this._showContextMenu(e.clientX, e.clientY, hit);
        this._render();
      }
    }

    _showContextMenu(cx, cy, part) {
      // Remove existing
      document.querySelectorAll('.cc-context-menu').forEach(m => m.remove());
      if (part && !this._isPartSelected(part)) {
        this._selectSinglePart(part);
      }
      const selectionCount = this._getSelectedParts().length;
      const menu = document.createElement('div');
      menu.className = 'cc-context-menu';
      menu.innerHTML = `
        <div class="cc-cm-heading">${selectionCount > 1 ? `${selectionCount} partes seleccionadas` : this._escapeHtml(part.name)}</div>
        ${selectionCount === 1 ? '<div class="cc-cm-item" data-action="rename">✏️ Renombrar</div>' : ''}
        <div class="cc-cm-item" data-action="duplicate">📋 Duplicar selección</div>
        <div class="cc-cm-item" data-action="copy">⧆ Copiar selección</div>
        <div class="cc-cm-item" data-action="align-backbone">↕ Alinear al backbone</div>
        <div class="cc-cm-item" data-action="distribute-x">⇔ Distribuir horizontal</div>
        <div class="cc-cm-item" data-action="front">⇧ Traer al frente</div>
        <div class="cc-cm-item" data-action="back">⇩ Enviar al fondo</div>
        ${selectionCount === 1 ? '<div class="cc-cm-item" data-action="connect">🔗 Conectar (Shift+Click)</div>' : ''}
        <div class="cc-cm-sep"></div>
        <div class="cc-cm-item danger" data-action="delete">🗑️ Eliminar selección</div>
      `;
      menu.style.left = cx + 'px';
      menu.style.top = cy + 'px';
      document.body.appendChild(menu);

      menu.addEventListener('click', e => {
        const action = e.target.closest('[data-action]')?.dataset.action;
        if (action === 'rename') {
          const n = prompt('Nombre:', part.name);
          if (n) { this._saveUndo(); part.name = n; this._touchPart(part, 'renombrada desde menú contextual'); this._render(); this._emitChange(); this._showProps(part); }
        } else if (action === 'duplicate') {
          this._duplicateSelection();
        } else if (action === 'copy') {
          this._copySelection();
        } else if (action === 'align-backbone') {
          this._alignSelection('backbone');
        } else if (action === 'distribute-x') {
          this._distributeSelection('x');
        } else if (action === 'front') {
          this._moveSelectionLayer('front');
        } else if (action === 'back') {
          this._moveSelectionLayer('back');
        } else if (action === 'delete') {
          this._deleteSelected();
        }
        menu.remove();
      });

      setTimeout(() => {
        const dismiss = () => { menu.remove(); document.removeEventListener('click', dismiss); };
        document.addEventListener('click', dismiss);
      }, 50);
    }

    // ────────────────────────────────────────────────────────────
    // Undo/Redo
    // ────────────────────────────────────────────────────────────
    _saveUndo() {
      this.undoStack.push(JSON.stringify({ parts: this.parts, connections: this.connections }));
      this.redoStack = [];
      if (this.undoStack.length > 50) this.undoStack.shift();
    }

    _undo() {
      if (this.undoStack.length === 0) return;
      this.redoStack.push(JSON.stringify({ parts: this.parts, connections: this.connections }));
      const state = JSON.parse(this.undoStack.pop());
      this.parts = state.parts;
      this.connections = state.connections;
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this.nextId = Math.max(0, ...this.parts.map(part => part.id || 0)) + 1;
      this._refreshOperationalState();
      this._showPropsEmpty();
      this._updateInfo();
      this._render();
      this._emitChange();
    }

    _redo() {
      if (this.redoStack.length === 0) return;
      this.undoStack.push(JSON.stringify({ parts: this.parts, connections: this.connections }));
      const state = JSON.parse(this.redoStack.pop());
      this.parts = state.parts;
      this.connections = state.connections;
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this.nextId = Math.max(0, ...this.parts.map(part => part.id || 0)) + 1;
      this._refreshOperationalState();
      this._showPropsEmpty();
      this._updateInfo();
      this._render();
      this._emitChange();
    }

    // ────────────────────────────────────────────────────────────
    // Rendering
    // ────────────────────────────────────────────────────────────
    _resize() {
      const target = this.viewport || this.container;
      const rect = target.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width || 320));
      const height = Math.max(260, Math.floor(rect.height || 260));
      this.canvas.width = width * window.devicePixelRatio;
      this.canvas.height = height * window.devicePixelRatio;
      this.canvas.style.width = width + 'px';
      this.canvas.style.height = height + 'px';
      this.ctx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
      this._render();
    }

    relayout(options = {}) {
      this._resize();
      if (options.fit && this.parts.length > 0) {
        this._fitView();
      }
    }

    _render(options = {}) {
      const ctx = this.ctx;
      const w = this.canvas.width / window.devicePixelRatio;
      const h = this.canvas.height / window.devicePixelRatio;

      // Clear
      ctx.clearRect(0, 0, w, h);

      // Background
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, 0, w, h);

      // Grid
      ctx.save();
      ctx.translate(this.pan.x, this.pan.y);
      ctx.scale(this.zoom, this.zoom);

      if (this.viewOptions.grid) this._drawGrid(ctx, w, h);
      if (this.viewOptions.bands) this._drawTranscriptionUnitBands(ctx);
      this._drawBackbone(ctx, w);
      if (this.viewOptions.connections) this._drawConnections(ctx);
      this._drawParts(ctx);
      this._drawLiveFunctionalOverlay(ctx);
      this._drawSelectionOverlays(ctx);

      // Active connection line
      if (this.connecting) {
        ctx.save();
        ctx.strokeStyle = '#58a6ff';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(this.connecting.fromX, this.connecting.fromY);
        ctx.lineTo(this.connecting.toX, this.connecting.toY);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();

      // Zoom level indicator overlay (rendered in screen space)
      var AL = window.AutoLayout;
      if (AL && AL.renderZoomIndicator) {
        var cw = this.canvas.width / window.devicePixelRatio;
        var ch = this.canvas.height / window.devicePixelRatio;
        AL.renderZoomIndicator(ctx, this.zoom, cw, ch);
      }
      if (this.viewOptions.minimap) this._drawMinimap(ctx, w, h);

      // Update info
      if (!options.skipInfo) this._updateInfo();
    }

    _drawGrid(ctx, w, h) {
      ctx.save();
      ctx.strokeStyle = 'rgba(48,54,61,0.3)';
      ctx.lineWidth = 0.5;
      const g = this.gridSize;
      const startX = -Math.ceil(this.pan.x / this.zoom / g) * g - g * 5;
      const startY = -Math.ceil(this.pan.y / this.zoom / g) * g - g * 5;
      const endX = startX + w / this.zoom + g * 10;
      const endY = startY + h / this.zoom + g * 10;
      for (let x = startX; x < endX; x += g) {
        ctx.beginPath(); ctx.moveTo(x, startY); ctx.lineTo(x, endY); ctx.stroke();
      }
      for (let y = startY; y < endY; y += g) {
        ctx.beginPath(); ctx.moveTo(startX, y); ctx.lineTo(endX, y); ctx.stroke();
      }
      ctx.restore();
    }

    _drawBackbone(ctx, w) {
      if (this.parts.length === 0) return;
      ctx.save();
      ctx.strokeStyle = '#484f58';
      ctx.lineWidth = 3;
      const sortedParts = [...this.parts].sort((a, b) => a.x - b.x);
      const firstX = sortedParts[0].x - 20;
      const lastX = sortedParts[sortedParts.length - 1].x + sortedParts[sortedParts.length - 1].width + 20;
      ctx.beginPath();
      ctx.moveTo(firstX, this.backboneY);
      ctx.lineTo(lastX, this.backboneY);
      ctx.stroke();

      // 5'→3' direction arrows along backbone
      ctx.fillStyle = '#6e7681';
      var arrowSpacing = 80;
      for (var ax = firstX + 40; ax < lastX - 15; ax += arrowSpacing) {
        ctx.beginPath();
        ctx.moveTo(ax + 5, this.backboneY);
        ctx.lineTo(ax - 3, this.backboneY - 4);
        ctx.lineTo(ax - 3, this.backboneY + 4);
        ctx.closePath();
        ctx.fill();
      }

      // End arrow
      ctx.beginPath();
      ctx.moveTo(lastX, this.backboneY);
      ctx.lineTo(lastX - 8, this.backboneY - 5);
      ctx.lineTo(lastX - 8, this.backboneY + 5);
      ctx.closePath();
      ctx.fill();

      // 5' / 3' labels
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#6e7681';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText("5'", firstX - 8, this.backboneY - 5);
      ctx.fillText("3'", lastX + 8, this.backboneY - 5);

      ctx.restore();
    }

    _drawTranscriptionUnitBands(ctx) {
      const tus = this.transcriptionUnits?.tus || [];
      if (!tus.length) return;
      ctx.save();
      tus.forEach((tu, index) => {
        const refs = (tu.parts || []).map(part => part._ref || this.parts.find(candidate => candidate.name === part.name)).filter(Boolean);
        if (!refs.length) return;
        const minX = Math.min.apply(null, refs.map(part => part.x)) - 10;
        const maxX = Math.max.apply(null, refs.map(part => part.x + part.width)) + 10;
        const bandY = this.backboneY - 78;
        const bandH = 96;
        ctx.fillStyle = index % 2 === 0 ? 'rgba(31,111,235,0.10)' : 'rgba(63,185,80,0.08)';
        ctx.strokeStyle = index % 2 === 0 ? 'rgba(88,166,255,0.45)' : 'rgba(63,185,80,0.35)';
        ctx.lineWidth = 1;
        ctx.fillRect(minX, bandY, maxX - minX, bandH);
        ctx.strokeRect(minX, bandY, maxX - minX, bandH);
        ctx.fillStyle = '#8b949e';
        ctx.font = '11px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`TU ${index + 1}: ${tu.name || 'unidad transcripcional'}`, minX + 8, bandY + 14);
      });
      ctx.restore();
    }

    _drawConnections(ctx) {
      var AL = window.AutoLayout;
      if (AL && AL.routeCanvasConnections && this.connections.length > 0) {
        // Use intelligent routed connections from AutoLayout engine
        var routed = AL.routeCanvasConnections(this.connections, this.parts);
        AL.renderRoutedConnections(ctx, routed, { showLabels: true, scale: 1 });

        // Draw labels for named connections
        for (var i = 0; i < this.connections.length; i++) {
          var conn = this.connections[i];
          if (!conn.label) continue;
          var fromPart = this.parts.find(function(p){ return p.id === conn.from; });
          var toPart = this.parts.find(function(p){ return p.id === conn.to; });
          if (!fromPart || !toPart) continue;
          ctx.save();
          ctx.fillStyle = '#8b949e';
          ctx.font = '11px sans-serif';
          ctx.textAlign = 'center';
          var mx = (fromPart.x + fromPart.width / 2 + toPart.x + toPart.width / 2) / 2;
          var my = Math.min(fromPart.y, toPart.y) - 50;
          ctx.fillText(conn.label, mx, my);
          ctx.restore();
        }
      } else {
        // Fallback: basic connection drawing
        for (var ci = 0; ci < this.connections.length; ci++) {
          var c = this.connections[ci];
          var fp = this.parts.find(function(p){ return p.id === c.from; });
          var tp = this.parts.find(function(p){ return p.id === c.to; });
          if (!fp || !tp) continue;

          ctx.save();
          var isRep = c.type === 'repression';
          ctx.strokeStyle = isRep ? '#f85149' : '#58a6ff';
          ctx.lineWidth = 2;
          ctx.setLineDash(isRep ? [6, 4] : []);

          var fx = fp.x + fp.width / 2;
          var fy = fp.y;
          var tx = tp.x + tp.width / 2;
          var ty = tp.y;
          var cpY = Math.min(fy, ty) - 40;
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.quadraticCurveTo((fx + tx) / 2, cpY, tx, ty);
          ctx.stroke();

          var angle = Math.atan2(ty - cpY, tx - (fx + tx) / 2);
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx - 8 * Math.cos(angle - 0.4), ty - 8 * Math.sin(angle - 0.4));
          ctx.lineTo(tx - 8 * Math.cos(angle + 0.4), ty - 8 * Math.sin(angle + 0.4));
          ctx.closePath();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fill();
          ctx.restore();
        }
      }
    }

    _drawParts(ctx) {
      const wholeCircuitSelected = this._isWholeCircuitSelected();
      for (const part of this.parts) {
        const glyph = SBOL_GLYPHS[part.type];
        if (!glyph) continue;
        const isSelected = this._isPartSelected(part);
        const isHovered = this.hoveredPart?.id === part.id;
        const isSearchMatch = (this.searchState.matches || []).includes(part.id);

        // Selection highlight
        if (isSelected) {
          ctx.save();
          ctx.strokeStyle = wholeCircuitSelected ? '#3fb950' : '#58a6ff';
          ctx.lineWidth = wholeCircuitSelected ? 2 : 1;
          ctx.setLineDash(wholeCircuitSelected ? [] : [4, 3]);
          if (wholeCircuitSelected) {
            ctx.fillStyle = 'rgba(63,185,80,0.10)';
            ctx.fillRect(part.x - 5, part.y - 5, part.width + 10, part.height + 10);
          }
          ctx.strokeRect(part.x - 4, part.y - 4, part.width + 8, part.height + 8);
          ctx.restore();
        } else if (isSearchMatch) {
          ctx.save();
          ctx.strokeStyle = 'rgba(88,166,255,0.7)';
          ctx.lineWidth = 1;
          ctx.strokeRect(part.x - 6, part.y - 6, part.width + 12, part.height + 12);
          ctx.restore();
        }

        // Hover glow
        if (isHovered && !isSelected) {
          ctx.save();
          ctx.shadowColor = glyph.color;
          ctx.shadowBlur = 8;
          ctx.restore();
        }

        // Draw glyph
        glyph.draw(ctx, part.x, part.y, part.width, part.height, isSelected);

        // Label
        ctx.save();
        ctx.fillStyle = isSelected ? '#ffffff' : '#c9d1d9';
        ctx.font = `${isSelected ? 'bold ' : ''}11px 'Segoe UI', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(part.name, part.x + part.width / 2, part.y + part.height + 16);

        const diagnosticLevel = this.viewOptions.diagnostics ? this.validationState.partMatches?.[part.id] : null;
        if (diagnosticLevel) {
          const color = diagnosticLevel === 'error' ? '#f85149' : diagnosticLevel === 'warning' ? '#d29922' : '#58a6ff';
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(part.x + part.width - 4, part.y + 6, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawLiveFunctionalOverlay(ctx) {
      const state = this.liveSimulationState;
      const point = state?.currentPoint;
      if (state?.status !== 'ready' || !point || !this.parts.length) return;

      const safeRatio = (value, peak) => Math.max(0, Math.min(1, Number(value || 0) / Math.max(Number(peak || 0), 1e-9)));
      const mRnaLevel = safeRatio(point.mRNA_nM ?? point.mRNA, state.peaks.mRNA);
      const proteinLevel = safeRatio(point.protein_nM ?? point.protein, state.peaks.protein);
      const signalLevel = safeRatio(point.fluorescence, state.peaks.fluorescence);
      const phase = Math.max(0, Math.min(1, Number(state.playhead || 0)));
      const expressionTypes = ['cds', 'enzyme', 'reporter', 'sgrna'];
      const units = (this.transcriptionUnits?.tus || []).map(tu => {
        const refs = (tu.parts || []).map(part => part._ref || this.parts.find(candidate => candidate.id === part.id || candidate.name === part.name)).filter(Boolean);
        return refs;
      }).filter(refs => refs.length);
      if (!units.length) units.push([...this.parts].sort((left, right) => left.x - right.x));

      ctx.save();
      units.forEach((refs, unitIndex) => {
        const ordered = [...refs].sort((left, right) => left.x - right.x);
        const promoter = ordered.find(part => this._isSemanticType(part, 'promoter'));
        const coding = ordered.filter(part => this._matchesSemanticType(part, expressionTypes));
        if (!promoter || !coding.length) return;
        const startX = promoter.x + promoter.width * 0.72;
        const lastPart = ordered[ordered.length - 1];
        const endX = lastPart.x + lastPart.width;
        const trackY = this.backboneY;
        const lanePhase = (phase * 3 + unitIndex * 0.27) % 1;
        const polymeraseX = startX + Math.max(0, endX - startX) * lanePhase;

        ctx.strokeStyle = `rgba(57, 211, 83, ${0.18 + mRnaLevel * 0.55})`;
        ctx.lineWidth = 5 + mRnaLevel * 4;
        ctx.shadowColor = '#3fb950';
        ctx.shadowBlur = 5 + mRnaLevel * 13;
        ctx.beginPath();
        ctx.moveTo(startX, trackY);
        ctx.lineTo(polymeraseX, trackY);
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = '#fff1b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(polymeraseX, trackY, 5 + mRnaLevel * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0d1117';
        ctx.font = 'bold 7px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('P', polymeraseX, trackY + 0.5);

        coding.forEach((part, codingIndex) => {
          const strandY = part.y + part.height + 29 + codingIndex * 3;
          const strandStart = part.x - 4;
          const strandEnd = part.x + part.width + 8;
          ctx.strokeStyle = `rgba(88, 166, 255, ${0.25 + mRnaLevel * 0.7})`;
          ctx.lineWidth = 1.5 + mRnaLevel;
          ctx.beginPath();
          for (let step = 0; step <= 24; step += 1) {
            const fraction = step / 24;
            const x = strandStart + (strandEnd - strandStart) * fraction;
            const y = strandY + Math.sin(fraction * Math.PI * 6 + phase * Math.PI * 8) * (2 + mRnaLevel * 2);
            if (step === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          const ribosomePhase = (phase * 4 + codingIndex * 0.31 + unitIndex * 0.19) % 1;
          const ribosomeX = strandStart + (strandEnd - strandStart) * ribosomePhase;
          ctx.fillStyle = `rgba(188, 140, 255, ${0.45 + proteinLevel * 0.55})`;
          ctx.shadowColor = '#bc8cff';
          ctx.shadowBlur = 4 + proteinLevel * 10;
          ctx.beginPath();
          ctx.arc(ribosomeX, strandY, 4 + proteinLevel * 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;

          const isReporter = this._isSemanticType(part, 'reporter');
          const glowLevel = isReporter ? Math.max(proteinLevel * 0.45, signalLevel) : proteinLevel * 0.4;
          if (glowLevel > 0.03) {
            const centerX = part.x + part.width / 2;
            const centerY = part.y + part.height / 2;
            const radius = Math.max(part.width, part.height) * (0.65 + glowLevel * 0.35);
            const gradient = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, radius);
            const color = isReporter ? '63, 255, 127' : '210, 153, 34';
            gradient.addColorStop(0, `rgba(${color}, ${0.2 + glowLevel * 0.42})`);
            gradient.addColorStop(1, `rgba(${color}, 0)`);
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      });

      this.connections.forEach((connection, index) => {
        const from = this.parts.find(part => part.id === connection.from);
        const to = this.parts.find(part => part.id === connection.to);
        if (!from || !to) return;
        const fromX = from.x + from.width / 2;
        const fromY = from.y;
        const toX = to.x + to.width / 2;
        const toY = to.y;
        const controlX = (fromX + toX) / 2;
        const controlY = Math.min(fromY, toY) - 40;
        const connectionPhase = (phase * 2.6 + index * 0.23) % 1;
        const inverse = 1 - connectionPhase;
        const particleX = inverse * inverse * fromX + 2 * inverse * connectionPhase * controlX + connectionPhase * connectionPhase * toX;
        const particleY = inverse * inverse * fromY + 2 * inverse * connectionPhase * controlY + connectionPhase * connectionPhase * toY;
        const isRepression = connection.type === 'repression';
        const activity = isRepression ? Math.max(0.2, 1 - proteinLevel * 0.65) : Math.max(0.2, proteinLevel);
        const color = isRepression ? '#f85149' : '#58a6ff';
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 5 + activity * 12;
        ctx.globalAlpha = 0.35 + activity * 0.65;
        if (isRepression) {
          ctx.fillRect(particleX - 5, particleY - 2, 10, 4);
        } else {
          ctx.beginPath();
          ctx.arc(particleX, particleY, 3 + activity * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.restore();
    }

    _drawSelectionOverlays(ctx) {
      const selected = this._getSelectedParts();
      if (selected.length > 1) {
        const bounds = this._getSelectionBounds(selected);
        if (bounds) {
          const wholeCircuitSelected = this._isWholeCircuitSelected();
          ctx.save();
          ctx.strokeStyle = wholeCircuitSelected ? 'rgba(63,185,80,0.95)' : 'rgba(88,166,255,0.9)';
          ctx.lineWidth = wholeCircuitSelected ? 2 : 1;
          ctx.setLineDash(wholeCircuitSelected ? [] : [6, 4]);
          ctx.strokeRect(bounds.minX - 10, bounds.minY - 10, bounds.width + 20, bounds.height + 20);
          ctx.fillStyle = wholeCircuitSelected ? 'rgba(63,185,80,0.12)' : 'rgba(88,166,255,0.10)';
          ctx.fillRect(bounds.minX - 10, bounds.minY - 10, bounds.width + 20, bounds.height + 20);
          ctx.fillStyle = wholeCircuitSelected ? '#3fb950' : '#58a6ff';
          ctx.font = 'bold 11px "Segoe UI", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(wholeCircuitSelected ? `Circuito completo · ${selected.length} partes` : `${selected.length} partes`, bounds.minX - 8, bounds.minY - 16);
          ctx.restore();
        }
      }
      if (this.selectionBox) {
        const rect = this._normalizeSelectionRect(this.selectionBox);
        if (rect) {
          ctx.save();
          ctx.fillStyle = 'rgba(88,166,255,0.10)';
          ctx.strokeStyle = 'rgba(88,166,255,0.85)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.fillRect(rect.minX, rect.minY, rect.width, rect.height);
          ctx.strokeRect(rect.minX, rect.minY, rect.width, rect.height);
          ctx.restore();
        }
      }
    }

    _drawMinimap(ctx, w, h) {
      if (!this.parts.length || w < 420 || h < 320) return;
      const bounds = this._getSelectionBounds(this.parts);
      if (!bounds) return;
      const mmW = 180;
      const mmH = 92;
      const pad = 14;
      const x = w - mmW - pad;
      const y = h - mmH - pad;
      const worldPad = 60;
      const worldW = Math.max(1, bounds.width + worldPad * 2);
      const worldH = Math.max(1, bounds.height + worldPad * 2);
      const scale = Math.min((mmW - 18) / worldW, (mmH - 18) / worldH);
      const originX = bounds.minX - worldPad;
      const originY = bounds.minY - worldPad;
      ctx.save();
      ctx.fillStyle = 'rgba(13,17,23,0.84)';
      ctx.strokeStyle = 'rgba(48,54,61,0.9)';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, mmW, mmH);
      ctx.strokeRect(x, y, mmW, mmH);
      this.parts.forEach(part => {
        const glyph = SBOL_GLYPHS[part.type] || SBOL_GLYPHS.cds;
        const px = x + 9 + (part.x - originX) * scale;
        const py = y + 9 + (part.y - originY) * scale;
        ctx.fillStyle = this._isPartSelected(part) ? '#58a6ff' : glyph.color;
        ctx.fillRect(px, py, Math.max(3, part.width * scale), Math.max(3, part.height * scale));
      });
      const viewMinX = -this.pan.x / this.zoom;
      const viewMinY = -this.pan.y / this.zoom;
      const viewW = w / this.zoom;
      const viewH = h / this.zoom;
      ctx.strokeStyle = 'rgba(230,237,243,0.75)';
      ctx.setLineDash([3, 2]);
      ctx.strokeRect(x + 9 + (viewMinX - originX) * scale, y + 9 + (viewMinY - originY) * scale, viewW * scale, viewH * scale);
      ctx.fillStyle = '#8b949e';
      ctx.font = '9px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('mini map', x + 10, y + 12);
      ctx.restore();
    }

    // ────────────────────────────────────────────────────────────
    // Properties Panel
    // ────────────────────────────────────────────────────────────
    _showProps(part) {
      const glyph = SBOL_GLYPHS[part.type];
      const partRules = this._rulesForPart(part);
      const relatedConnections = this.connections.filter(conn => conn.from === part.id || conn.to === part.id);
      const trace = part.trace || this._createTraceMeta(part.name, 'canvas', null);
      const manualSequence = this._sanitizeSequenceInput(part.properties?.sequence || '');
      const resolvedSequence = this._resolveCanvasPartSequence(part);
      const effectiveSequence = manualSequence || resolvedSequence?.sequence || '';
      const sequenceAnalysis = effectiveSequence && window.RealAlgorithms?.analyzeSequence
        ? window.RealAlgorithms.analyzeSequence(effectiveSequence)
        : null;
      const sequenceSource = manualSequence
        ? 'manual / editable'
        : resolvedSequence?.source || 'sin secuencia resuelta';
      const activeHost = this._resolveActiveHost(this._computeCircuitAnalytics());
      const deepSequence = this._analyzeSequenceDeep(effectiveSequence, activeHost, { part, windowSize: 80 });
      let html = `
        <div class="cc-props-header" style="border-left: 3px solid ${glyph.color};">
          <strong>${part.name}</strong>
          <span class="cc-props-type">${glyph.label}</span>
        </div>
        <div class="cc-props-fields">
          <label>Nombre<input type="text" class="cc-prop-input" data-prop="name" value="${part.name}"></label>
          <label>Tipo<input type="text" class="cc-prop-input" value="${part.type}" disabled></label>
      `;
      for (const [key, val] of Object.entries(part.properties).filter(([key]) => key !== 'sequenceRepoDisabled')) {
        const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
        html += `<label>${label}<input type="text" class="cc-prop-input" data-prop="prop.${key}" value="${val}"></label>`;
      }
      html += `
          <label>Posición X<input type="number" class="cc-prop-input" data-prop="x" value="${part.x}"></label>
          <label>Posición Y<input type="number" class="cc-prop-input" data-prop="y" value="${part.y}"></label>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Conexiones regulatorias</div>
          ${relatedConnections.length ? relatedConnections.map(conn => {
            const peerId = conn.from === part.id ? conn.to : conn.from;
            const peer = this.parts.find(candidate => candidate.id === peerId);
            const direction = conn.from === part.id ? 'saliente' : 'entrante';
            return `
              <div class="cc-conn-row">
                <span>${direction}: ${peer ? peer.name : 'parte eliminada'}</span>
                <select data-conn-type="${conn.from}:${conn.to}">
                  ${Object.entries(CONNECTION_TYPES).map(([type, meta]) => `<option value="${type}" ${conn.type === type ? 'selected' : ''}>${meta.label}</option>`).join('')}
                </select>
                <button type="button" data-conn-delete="${conn.from}:${conn.to}">Eliminar</button>
              </div>
            `;
          }).join('') : '<div class="cc-props-empty">Sin conexiones para esta parte</div>'}
          <div class="cc-conn-add-row">
            <select id="ccPropConnectTarget">
              <option value="">Conectar con…</option>
              ${this.parts.filter(candidate => candidate.id !== part.id).map(candidate => `<option value="${candidate.id}">${candidate.name}</option>`).join('')}
            </select>
            <select id="ccPropConnectType">
              ${Object.entries(CONNECTION_TYPES).map(([type, meta]) => `<option value="${type}">${meta.label}</option>`).join('')}
            </select>
            <button type="button" id="ccPropConnectAdd">Añadir</button>
          </div>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Reglas biológicas visibles</div>
          ${partRules.length ? partRules.map(rule => `<div class="cc-rule-card cc-rule-${rule.severity}">${this._escapeHtml(rule.message)}</div>`).join('') : '<div class="cc-props-empty">Sin reglas activas para esta parte</div>'}
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Secuencia de la parte</div>
          <div class="cc-sequence-meta-grid">
            <div class="cc-sequence-stat"><span>${effectiveSequence.length || 0}</span><small>bp</small></div>
            <div class="cc-sequence-stat"><span>${sequenceAnalysis ? sequenceAnalysis.gc.toFixed(1) : 'N/D'}</span><small>GC%</small></div>
            <div class="cc-sequence-stat"><span>${sequenceAnalysis ? sequenceAnalysis.tm.toFixed(1) : 'N/D'}</span><small>Tm ref</small></div>
            <div class="cc-sequence-stat"><span>${this._escapeHtml(sequenceSource)}</span><small>origen</small></div>
          </div>
          <div class="cc-sequence-meta-grid compact">
            <div class="cc-sequence-stat"><span>${deepSequence.cai != null ? deepSequence.cai.toFixed(2) : 'N/D'}</span><small>CAI ${this._escapeHtml(deepSequence.organism)}</small></div>
            <div class="cc-sequence-stat"><span>${deepSequence.analysis?.orfs?.length || 0}</span><small>ORFs</small></div>
            <div class="cc-sequence-stat"><span>${deepSequence.typeIisSites.reduce((sum, site) => sum + site.count, 0)}</span><small>Type IIS</small></div>
            <div class="cc-sequence-stat"><span>${deepSequence.readiness}</span><small>readiness</small></div>
          </div>
          <label>DNA editable
            <textarea class="cc-prop-input cc-sequence-editor" data-prop="prop.sequence" rows="6">${this._escapeHtml(manualSequence || resolvedSequence?.sequence || '')}</textarea>
          </label>
          <div class="cc-conn-add-row">
            <button type="button" id="ccLoadRepoSequence">Usar secuencia del repo</button>
            <button type="button" id="ccClearPartSequence">Borrar override</button>
          </div>
          <div class="cc-seq-chip-row">${this._renderSequenceAlertChips(deepSequence.alerts, 4)}</div>
          <div class="cc-seq-chip-row">${this._renderSequenceMotifChips(deepSequence.motifs, 5)}</div>
          <div class="cc-seq-mini-lab">
            <div><strong>Primers QC:</strong> ${deepSequence.primers?.forward?.sequence ? `${this._escapeHtml(deepSequence.primers.forward.sequence)} / ${this._escapeHtml(deepSequence.primers.reverse.sequence)}` : 'pendiente'}</div>
            <div><strong>Ventanas GC:</strong> ${deepSequence.gcWindows.min != null ? `${deepSequence.gcWindows.min.toFixed(1)}-${deepSequence.gcWindows.max.toFixed(1)}%` : 'N/D'}</div>
            <div><strong>Cortadores únicos:</strong> ${deepSequence.uniqueCutters.length ? this._escapeHtml(deepSequence.uniqueCutters.slice(0, 5).map(site => site.enzyme).join(', ')) : 'sin digest único común'}</div>
          </div>
          ${effectiveSequence
            ? `<div class="cc-sequence-box">${this._escapeHtml(this._formatSequenceBlocks(effectiveSequence))}</div>`
            : '<div class="cc-props-empty">No hay secuencia resuelta todavía para esta parte.</div>'}
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Trazabilidad</div>
          <div class="cc-trace-line"><strong>Origen:</strong> ${this._escapeHtml(trace.source || 'canvas')}</div>
          <div class="cc-trace-line"><strong>Línea fuente:</strong> ${trace.sourceLine || 'n/d'}</div>
          <div class="cc-trace-line"><strong>Creada:</strong> ${this._escapeHtml(trace.createdAt || '')}</div>
          <div class="cc-trace-line"><strong>Último cambio:</strong> ${this._escapeHtml(trace.lastModifiedAt || '')}</div>
          <div class="cc-trace-line"><strong>Historial:</strong></div>
          <div class="cc-trace-history">${(trace.history || []).map(item => `<div>${this._escapeHtml(item)}</div>`).join('')}</div>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Subvistas operativas</div>
          <div class="cc-operational-grid">
            <button type="button" class="cc-operational-card" id="ccOpenMegaBioCadFromProps"><strong>BioCAD Board</strong><span>Mapa visual masivo: circuito, secuencia, build, QC y experimento.</span></button>
            <button type="button" class="cc-operational-card" id="ccOpenPlasmidFromProps"><strong>Mapa plasmídico</strong><span>Backbone, ori, marcador y digest circular.</span></button>
            <button type="button" class="cc-operational-card" id="ccOpenNetworkFromProps"><strong>Red regulatoria</strong><span>Activaciones, represiones y loops lógicos.</span></button>
            <button type="button" class="cc-operational-card" id="ccOpenSequenceAtlasFromProps"><strong>Atlas de secuencia</strong><span>Matriz masiva de partes, fragmentos, CAI y QC.</span></button>
            <button type="button" class="cc-operational-card" id="ccOpenAssemblyQcFromProps"><strong>Assembly/QC</strong><span>Junciones, primers, Type IIS e inventario LIMS.</span></button>
            <button type="button" class="cc-operational-card" id="ccOpenExperimentOpsFromProps"><strong>Runbook experimental</strong><span>Controles, timeline y packet de Lab Notebook.</span></button>
          </div>
        </div>
      `;
      this.propsPanel.innerHTML = html;

      // Bind property changes
      this.propsPanel.querySelectorAll('.cc-prop-input:not([disabled])').forEach(input => {
        input.addEventListener('change', () => {
          const prop = input.dataset.prop;
          if (prop === 'name') { part.name = input.value; }
          else if (prop === 'x') { part.x = parseInt(input.value) || 0; }
          else if (prop === 'y') { part.y = parseInt(input.value) || 0; }
          else if (prop.startsWith('prop.')) {
            const key = prop.replace('prop.', '');
            part.properties[key] = key === 'sequence' ? this._sanitizeSequenceInput(input.value) : input.value;
            if (key === 'sequence') {
              part.properties.lengthBp = part.properties[key] ? String(part.properties[key].length) : part.properties.lengthBp;
            }
          }
          this._touchPart(part, `propiedad actualizada: ${prop}`);
          this._render();
          this._emitChange();
        });
      });

      this.propsPanel.querySelectorAll('[data-conn-type]').forEach(select => {
        select.addEventListener('change', () => {
          const ids = select.getAttribute('data-conn-type').split(':').map(Number);
          const conn = this.connections.find(candidate => candidate.from === ids[0] && candidate.to === ids[1]);
          if (!conn) return;
          conn.type = select.value;
          conn.label = CONNECTION_TYPES[select.value]?.glyph || '↔';
          this._touchPart(part, `conexion ${select.value}`);
          this._render();
          this._emitChange();
          this._showProps(part);
        });
      });

      this.propsPanel.querySelectorAll('[data-conn-delete]').forEach(button => {
        button.addEventListener('click', () => {
          const ids = button.getAttribute('data-conn-delete').split(':').map(Number);
          this.connections = this.connections.filter(candidate => !(candidate.from === ids[0] && candidate.to === ids[1]));
          this._touchPart(part, 'conexion eliminada');
          this._render();
          this._emitChange();
          this._showProps(part);
        });
      });

      this.propsPanel.querySelector('#ccPropConnectAdd')?.addEventListener('click', () => {
        const targetId = Number(this.propsPanel.querySelector('#ccPropConnectTarget')?.value || 0);
        const connType = this.propsPanel.querySelector('#ccPropConnectType')?.value || 'activation';
        if (!targetId) return;
        const exists = this.connections.some(conn => conn.from === part.id && conn.to === targetId);
        if (!exists) {
          this.connections.push({
            from: part.id,
            to: targetId,
            type: connType,
            label: CONNECTION_TYPES[connType]?.glyph || '↔',
          });
          this._touchPart(part, `conexion ${connType} añadida`);
          this._render();
          this._emitChange();
        }
        this._showProps(part);
      });
              this.propsPanel.querySelector('#ccLoadRepoSequence')?.addEventListener('click', () => {
                this._loadSequenceForPart(part, 'panel');
                this._showProps(part);
              });
              this.propsPanel.querySelector('#ccClearPartSequence')?.addEventListener('click', () => {
                this._clearSequenceOverrideForPart(part, 'panel');
                this._showProps(part);
              });

  this.propsPanel.querySelector('#ccOpenMegaBioCadFromProps')?.addEventListener('click', () => { this.workbenchTab = 'megaboard'; this._updateWorkbench(); });
      this.propsPanel.querySelector('#ccOpenPlasmidFromProps')?.addEventListener('click', () => window.PlasmidMap?.toggle?.());
      this.propsPanel.querySelector('#ccOpenNetworkFromProps')?.addEventListener('click', () => window.NetworkDiagram?.toggle?.());
      this.propsPanel.querySelector('#ccOpenSequenceAtlasFromProps')?.addEventListener('click', () => { this.workbenchTab = 'sequences'; this._updateWorkbench(); });
      this.propsPanel.querySelector('#ccOpenAssemblyQcFromProps')?.addEventListener('click', () => { this.workbenchTab = 'assembly'; this._updateWorkbench(); });
      this.propsPanel.querySelector('#ccOpenExperimentOpsFromProps')?.addEventListener('click', () => { this.workbenchTab = 'experiment'; this._updateWorkbench(); });
      this._updateWorkbench();
    }

    _showBatchProps() {
      const selected = this._getSelectedParts();
      if (selected.length <= 1) {
        if (selected[0]) this._showProps(selected[0]);
        else this._showPropsEmpty();
        return;
      }
      const bounds = this._getSelectionBounds(selected);
      const typeCounts = selected.reduce((acc, part) => {
        const label = SBOL_GLYPHS[part.type]?.label || part.type;
        acc[label] = (acc[label] || 0) + 1;
        return acc;
      }, {});
      const selectedIds = new Set(selected.map(part => part.id));
      const internalConnections = this.connections.filter(conn => selectedIds.has(conn.from) && selectedIds.has(conn.to));
      const externalConnections = this.connections.filter(conn => selectedIds.has(conn.from) !== selectedIds.has(conn.to));
      this.propsPanel.innerHTML = `
        <div class="cc-props-header cc-batch-header">
          <strong>${selected.length} partes seleccionadas</strong>
          <span class="cc-props-type">Edición masiva y orden de constructo</span>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Acciones de lote</div>
          <div class="cc-batch-actions">
            <button type="button" data-batch-action="duplicate">Duplicar</button>
            <button type="button" data-batch-action="copy">Copiar</button>
            <button type="button" data-batch-action="align-backbone">Backbone</button>
            <button type="button" data-batch-action="align-top">Top</button>
            <button type="button" data-batch-action="align-middle">Centro Y</button>
            <button type="button" data-batch-action="distribute-x">Distribuir X</button>
            <button type="button" data-batch-action="front">Frente</button>
            <button type="button" data-batch-action="back">Fondo</button>
            <button type="button" class="danger" data-batch-action="delete">Eliminar</button>
          </div>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Resumen de selección</div>
          <div class="cc-sequence-meta-grid compact">
            <div class="cc-sequence-stat"><span>${selected.length}</span><small>partes</small></div>
            <div class="cc-sequence-stat"><span>${Object.keys(typeCounts).length}</span><small>tipos</small></div>
            <div class="cc-sequence-stat"><span>${internalConnections.length}</span><small>conexiones internas</small></div>
            <div class="cc-sequence-stat"><span>${externalConnections.length}</span><small>bordes externos</small></div>
          </div>
          <div class="cc-wb-fact"><strong>Área:</strong> ${Math.round(bounds.width)} × ${Math.round(bounds.height)} px canvas</div>
          <div class="cc-wb-fact"><strong>Tipos:</strong> ${this._escapeHtml(Object.entries(typeCounts).map(([name, count]) => `${name} x${count}`).join(' · '))}</div>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Partes seleccionadas</div>
          <div class="cc-wb-scroll">
            ${selected.map(part => `
              <div class="cc-wb-list-row is-selected">
                <div>
                  <div class="cc-wb-list-title">${this._escapeHtml(part.name)}</div>
                  <div class="cc-wb-list-meta">${this._escapeHtml(SBOL_GLYPHS[part.type]?.label || part.type)} · x${Math.round(part.x)} y${Math.round(part.y)}</div>
                </div>
                <button type="button" class="cc-wb-mini-btn" data-focus-part-id="${part.id}">Foco</button>
              </div>
            `).join('')}
          </div>
        </div>
      `;

      this.propsPanel.querySelectorAll('[data-batch-action]').forEach(button => {
        button.addEventListener('click', () => {
          const action = button.dataset.batchAction;
          if (action === 'duplicate') this._duplicateSelection();
          if (action === 'copy') this._copySelection();
          if (action === 'align-backbone') this._alignSelection('backbone');
          if (action === 'align-top') this._alignSelection('top');
          if (action === 'align-middle') this._alignSelection('middle');
          if (action === 'distribute-x') this._distributeSelection('x');
          if (action === 'front') this._moveSelectionLayer('front');
          if (action === 'back') this._moveSelectionLayer('back');
          if (action === 'delete') this._deleteSelected();
        });
      });
      this.propsPanel.querySelectorAll('[data-focus-part-id]').forEach(button => {
        button.addEventListener('click', () => {
          const part = this.parts.find(candidate => candidate.id === Number(button.dataset.focusPartId || 0));
          if (!part) return;
          this._selectSinglePart(part);
          this._centerOnPart(part);
          this._render();
        });
      });
      this._updateWorkbench();
    }

    _showPropsEmpty() {
      const cards = this.validationState.cards || [];
      this.propsPanel.innerHTML = `
        <div class="cc-props-empty">Selecciona una parte para ver propiedades</div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Estado operativo</div>
          <div class="cc-trace-line"><strong>TUs detectadas:</strong> ${(this.transcriptionUnits?.tus || []).length}</div>
          <div class="cc-trace-line"><strong>Partes huérfanas:</strong> ${(this.transcriptionUnits?.orphans || []).length}</div>
          <div class="cc-trace-line"><strong>Conexiones:</strong> ${this.connections.length}</div>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Presets rápidos</div>
          <div class="cc-quick-preset-grid">
            ${Object.entries(PRESET_CIRCUITS).map(([presetId, preset]) => `<button type="button" class="cc-quick-preset-btn" data-empty-preset="${presetId}">${preset.label}</button>`).join('')}
          </div>
        </div>
        <div class="cc-props-section">
          <div class="cc-props-subtitle">Reglas biológicas visibles</div>
          ${cards.length ? cards.slice(0, 6).map(rule => `<div class="cc-rule-card cc-rule-${rule.severity}">${this._escapeHtml(rule.message)}</div>`).join('') : '<div class="cc-props-empty">Sin reglas activas</div>'}
        </div>
      `;

      this.propsPanel.querySelectorAll('[data-empty-preset]').forEach((button) => {
        button.addEventListener('click', () => this._loadPreset(button.dataset.emptyPreset));
      });
      this._updateWorkbench();
    }

    _updateInfo() {
      const countEl = this.toolbar.querySelector('#ccPartCount');
      const selectionEl = this.toolbar.querySelector('#ccSelectionStatus');
      const zoomEl = this.toolbar.querySelector('#ccZoomLevel');
      const levelEl = this.toolbar.querySelector('#ccSemanticLevel');
      const validationEl = this.toolbar.querySelector('#ccValidationStatus');
      if (countEl) {
        const title = this.circuitTitle ? ` · ${this.circuitTitle}` : '';
        countEl.textContent = `${this.parts.length} partes${title}`;
        countEl.title = this.circuitTitle || '';
      }
      if (selectionEl) {
        const selectedCount = this._getSelectedParts().length;
        const wholeCircuit = this.parts.length > 0 && selectedCount === this.parts.length;
        selectionEl.textContent = wholeCircuit ? 'Circuito completo' : `${selectedCount} sel`;
        selectionEl.style.color = selectedCount ? '#58a6ff' : '#6e7681';
      }
      if (zoomEl) zoomEl.textContent = `${Math.round(this.zoom * 100)}%`;
      if (levelEl) {
        var AL = window.AutoLayout;
        if (AL && AL.getSemanticZoomLevel) {
          var level = AL.getSemanticZoomLevel(this.zoom);
          levelEl.textContent = level.name;
          levelEl.title = level.label;
        }
      }
      if (validationEl) {
        const summary = this.validationState.summary || { errors: 0, warnings: 0 };
        validationEl.textContent = `${summary.errors}E/${summary.warnings}W`;
        validationEl.style.color = summary.errors ? '#f85149' : summary.warnings ? '#d29922' : '#3fb950';
      }
      const searchEl = this.toolbar.querySelector('#ccSearchStatus');
      if (searchEl) {
        const total = this.searchState.matches.length;
        const active = total > 0 ? `${(this.searchState.index + total) % total + 1}/${total}` : '0';
        searchEl.textContent = `${active} match`;
        searchEl.style.color = total ? '#58a6ff' : '#6e7681';
      }
    }

    _updateSearchState(query) {
      const normalized = String(query || '').trim().toLowerCase();
      this.searchState.query = normalized;
      if (!normalized) {
        this.searchState.matches = [];
        this.searchState.index = -1;
        this.hoveredPart = null;
        this._updateInfo();
        this._render();
        return;
      }
      this.searchState.matches = this.parts
        .filter(part => this._partMatchesQuery(part, normalized))
        .map(part => part.id);
      this.searchState.index = this.searchState.matches.length ? 0 : -1;
      this._updateInfo();
      this._focusNextSearchResult(true);
    }

    _partMatchesQuery(part, query) {
      const fields = [
        part.name,
        part.type,
        SBOL_GLYPHS[part.type]?.label,
        part.properties?.registry,
        part.properties?.product,
        part.properties?.description,
        part.properties?.functionTag,
      ].filter(Boolean).map(value => String(value).toLowerCase());
      return fields.some(value => value.includes(query));
    }

    _focusNextSearchResult(preserveIndex) {
      const matches = this.searchState.matches || [];
      if (!matches.length) {
        this._updateInfo();
        return;
      }
      if (!preserveIndex) {
        this.searchState.index = (this.searchState.index + 1) % matches.length;
      }
      const part = this.parts.find(candidate => candidate.id === matches[this.searchState.index]);
      if (!part) return;
      this.selectedPart = part;
      this._centerOnPart(part);
      this._showProps(part);
      this._render();
    }

    _parseBiosafetyLevel(value) {
      const parsed = Number(String(value || '').match(/[0-9]+/)?.[0] || 1);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    }

    _mapDecisionPartToGlyph(part) {
      if (!part) return 'cds';
      if (part.type === 'Promoter') return 'promoter';
      if (part.type === 'RBS') return 'rbs';
      if (part.type === 'CDS') return (part.functionTags || []).includes('reporting') ? 'reporter' : 'cds';
      if (part.type === 'Terminator') return 'terminator';
      if (part.type === 'Origin') return 'origin';
      if (part.type === 'Resistance') return 'selection_marker';
      if (part.type === 'Regulator') return 'operator';
      if (part.type === 'CRISPR') return /guide|grna|sg/i.test(`${part.name} ${part.desc}`) ? 'sgrna' : 'cds';
      return 'cds';
    }

    _buildDecisionPayload(part) {
      return {
        id: part.name,
        name: part.name,
        desc: part.desc || '',
        glyphType: this._mapDecisionPartToGlyph(part),
        type: part.type,
        category: part.category,
        primaryFunction: part.primaryFunction,
        hostCompatibility: part.hostCompatibility || [],
        compatibilityTags: part.compatibilityTags || [],
        biosafetyLevel: part.biosafetyLevel || 'bsl-1',
        evidenceLevel: part.evidenceLevel || 'low',
        riskLevel: part.riskLevel || 'low',
        burdenLevel: part.burdenLevel || 'low',
        gcContent: typeof part.gcContent === 'number' ? part.gcContent : null,
        len: Number(part.sequenceLength || part.len || 0),
        provenance: part.provenance?.sourceSummary || part.igem || 'Curated dataset',
        registry: part.igem || '',
      };
    }

    _insertCatalogPartByName(partName) {
      if (!partName || !window.SynBioData?.findPartByName) return;
      const part = window.SynBioData.findPartByName(partName);
      if (!part) return;
      const result = this.addLibraryPart(this._buildDecisionPayload(part));
      if (result?.ok === false && typeof window._synbioLog === 'function') {
        window._synbioLog(`Insercion bloqueada para ${partName}: ${(result.validation?.errors || []).join('; ')}`, 'warning');
      }
    }

    _insertRecommendedBundle(index) {
      const bundle = this.bundleCache[index];
      if (!bundle || !Array.isArray(bundle.parts)) return;
      bundle.parts.forEach(part => this._insertCatalogPartByName(part.name));
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Bundle insertado: ${bundle.title} (${bundle.parts.length} partes)`, 'success');
      }
    }

    _readExternalChassisContext() {
      try {
        const context = window._synbioAPI?.getActiveChassisContext?.();
        return context && typeof context === 'object' ? { ...context } : null;
      } catch {
        return null;
      }
    }

    _normalizeChassisText(value) {
      return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9+.-]+/g, ' ')
        .trim();
    }

    _inferHostProfileKeyFromChassis(context) {
      if (!context) return null;
      const text = this._normalizeChassisText([context.name, context.host, context.category, context.description].join(' '));
      if (!text) return null;
      if (/dh5|dh5a/.test(text)) return 'E_coli_DH5A';
      if (/bl21|de3|t7 expression/.test(text)) return 'E_coli_BL21';
      if (/mg1655|k 12|k12/.test(text)) return 'E_coli_MG1655';
      if (/nissle/.test(text)) return 'E_coli_Nissle';
      if (/putida|kt2440/.test(text)) return 'P_putida';
      if (/glutamicum/.test(text)) return 'C_glutamicum';
      if (/subtilis|gram\+|gram positive|gram positivo/.test(text)) return 'B_subtilis';
      if (/natriegens/.test(text)) return 'V_natriegens';
      if (/synechocystis|cyanobacter|cianobacter/.test(text)) return 'Synechocystis';
      if (/mycoplasma|mycoides/.test(text)) return 'Mycoplasma_mycoides';
      if (/w303/.test(text)) return 'S_cerevisiae_W303';
      if (/s288c|cerevisiae/.test(text)) return 'S_cerevisiae';
      if (/pastoris|komagataella/.test(text)) return 'P_pastoris';
      if (/lipolytica/.test(text)) return 'Y_lipolytica';
      if (/marxianus/.test(text)) return 'K_marxianus';
      if (/pombe|fision|fission/.test(text)) return 'S_pombe';
      if (/pure system|\bpure\b/.test(text)) return 'PURE_system';
      if (/s30|e coli extract|coli extract/.test(text)) return 'E_coli_extract_S30';
      if (/wheat germ|trigo/.test(text)) return 'Wheat_germ_extract';
      if (/rabbit|reticulocyte|reticulocito/.test(text)) return 'Rabbit_reticulocyte';
      if (/cell free|cell-free|tx tl|extract|acelular/.test(text)) return 'Cell_free';
      if (/cho|cho-k1/.test(text)) return 'CHO';
      if (/hela/.test(text)) return 'HeLa';
      if (/jurkat/.test(text)) return 'Jurkat';
      if (/ipsc|pluripotent|pluripotente/.test(text)) return 'iPSC';
      if (/hek|293/.test(text)) return 'HEK293';
      if (/arabidopsis/.test(text)) return 'Arabidopsis_thaliana';
      if (/nicotiana|benthamiana/.test(text)) return 'Nicotiana_benthamiana';
      if (/chlamydomonas|alga/.test(text)) return 'Chlamydomonas';
      if (/physcomitrella|patens|musgo|moss/.test(text)) return 'Physcomitrella_patens';
      if (/plant|planta/.test(text)) return 'Plant';
      if (/sf9|spodoptera/.test(text)) return 'Sf9_Spodoptera';
      if (/\bs2\b|drosophila|schneider/.test(text)) return 'S2_Drosophila';
      if (/insect|insecto|baculovirus/.test(text)) return 'Insect';
      if (/yeast|levadur/.test(text)) return 'S_cerevisiae';
      if (/mammalian|mamifer|human|humano|cell line|celula/.test(text)) return 'HEK293';
      if (/coli|dh5|mg1655|nissle|bacter/.test(text)) return 'E_coli';
      return null;
    }

    _chassisTemplateKeyForHost(activeHost) {
      const hostClass = HOST_PROFILES[activeHost]?.hostClass || 'gram_neg';
      return CHASSIS_DESIGN_TEMPLATES[hostClass] ? hostClass : 'gram_neg';
    }

    _buildChassisDesignMeta(activeHost, analytics) {
      const context = this.activeChassisContext || this._readExternalChassisContext();
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const hostClass = hostProfile.hostClass || 'gram_neg';
      const templateKey = this._chassisTemplateKeyForHost(activeHost);
      const template = CHASSIS_DESIGN_TEMPLATES[templateKey] || CHASSIS_DESIGN_TEMPLATES.gram_neg;
      const formMap = {
        gram_neg: 'Procariota plasmidico modular',
        gram_pos: 'Procariota Gram+ con salida secretada',
        cyanobacteria: 'Procariota fotosintetico',
        yeast: 'Eucariota unicelular',
        mammalian: 'Linea celular eucariota',
        plant: 'Sistema vegetal multicelular',
        cell_free: 'Sistema acelular TX-TL',
        insect: 'Linea de insecto / baculovirus',
      };
      const functionMap = {
        gram_neg: 'clonaje, biosensores, expresion y rutas metabolicas rapidas',
        gram_pos: 'secrecion, enzimas extracelulares y circuitos alternativos a E. coli',
        cyanobacteria: 'captura de carbono, sensores de luz y rutas fotosinteticas',
        yeast: 'ensamblaje largo, secrecion e ingenieria metabolica eucariota',
        mammalian: 'validacion celular, expresion compleja y lectura translacional',
        plant: 'expresion vegetal, circuitos fotosinteticos y fenotipos de tejido',
        cell_free: 'prototipado inmediato, benchmarking y combinaciones sin celula viva',
        insect: 'expresion eucariota compleja y workflows de baculovirus',
      };
      const partNames = Array.isArray(context?.partNames) ? context.partNames : [];
      return {
        context,
        hostProfile,
        hostClass,
        template,
        templateKey,
        name: context?.name || hostProfile.label,
        hostLabel: hostProfile.label,
        category: context?.category || hostClass,
        biosafetyLabel: context?.biosafetyLabel || `BSL-${analytics?.maxBsl || hostProfile.baselineBsl || 1}`,
        description: context?.description || hostProfile.notes,
        form: formMap[hostClass] || formMap.gram_neg,
        function: functionMap[hostClass] || functionMap.gram_neg,
        partNames,
        bundleTitle: context?.bundleTitle || 'Bundle host-aware pendiente',
      };
    }

    applyChassisContext(context, options = {}) {
      const incoming = context && typeof context === 'object' ? { ...context } : this._readExternalChassisContext();
      if (!incoming) return false;
      this.activeChassisContext = incoming;
      const hostKey = this._inferHostProfileKeyFromChassis(incoming);
      if (hostKey) this.selectedHostProfile = hostKey;
      if (options.openHosts) this.workbenchTab = 'hosts';
      this._updateWorkbench();
      this._render();
      if (typeof window._synbioLog === 'function' && options.source !== 'constructor') {
        window._synbioLog(`Circuit Canvas host-aware: ${incoming.name || incoming.host || 'chassis'} -> ${HOST_PROFILES[this.selectedHostProfile]?.label || this.selectedHostProfile}`, 'success');
      }
      return true;
    }

    _loadChassisDesignTemplate(templateKey = 'auto') {
      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const resolvedKey = templateKey === 'auto' ? this._chassisTemplateKeyForHost(activeHost) : templateKey;
      const template = CHASSIS_DESIGN_TEMPLATES[resolvedKey] || CHASSIS_DESIGN_TEMPLATES.gram_neg;
      if (template.preset) {
        this._loadPreset(template.preset);
        this.workbenchTab = 'megaboard';
        this._updateWorkbench();
        return;
      }

      this._saveUndo();
      this.parts = [];
      this.connections = [];
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this.nextId = 1;

      let cursorX = 40;
      const localMap = {};
      (template.parts || []).forEach(definition => {
        const glyph = SBOL_GLYPHS[definition.type] || SBOL_GLYPHS.cds;
        const part = this._addPart(definition.type, cursorX, this.backboneY - glyph.height, definition.name, {
          properties: definition.properties || {},
          source: `chassis:${resolvedKey}`,
          silent: true,
          skipUndo: true,
        });
        if (part) localMap[definition.name] = part;
        cursorX += glyph.width + 18;
      });
      (template.connections || []).forEach(connection => {
        const fromPart = localMap[connection.from];
        const toPart = localMap[connection.to];
        if (!fromPart || !toPart) return;
        this.connections.push({
          from: fromPart.id,
          to: toPart.id,
          type: connection.type,
          label: CONNECTION_TYPES[connection.type]?.glyph || '↔',
        });
      });

      this.workbenchTab = 'megaboard';
      this._fitView();
      this._refreshOperationalState();
      this._selectAllParts({ reason: 'chassis-template-loaded', silentLog: true });
      this._render();
      this._emitChange();
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`BioCAD Board de chassis cargado: ${template.label}`, 'success');
      }
    }

    _openActiveChassisParts() {
      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const meta = this._buildChassisDesignMeta(activeHost, analytics);
      const searchText = meta.partNames.slice(0, 5).join(' ') || meta.name;
      const ok = window._synbioAPI?.queryPartsLibrary?.({
        host: meta.context?.host || meta.hostLabel,
        biosafety: String(meta.biosafetyLabel || '').toLowerCase().replace('bsl-', 'bsl-') || 'any',
        searchText,
      });
      if (!ok && typeof window._synbioLog === 'function') {
        window._synbioLog('No se pudo abrir Parts Library con contexto de chassis activo.', 'warning');
      }
    }

    _hostProfileGroups() {
      const grouped = new Map();
      Object.entries(HOST_PROFILES).forEach(([key, profile]) => {
        const group = profile.category || 'Otros';
        if (!grouped.has(group)) grouped.set(group, []);
        grouped.get(group).push([key, profile]);
      });
      const ordered = HOST_PROFILE_GROUP_ORDER
        .filter(group => grouped.has(group))
        .map(group => [group, grouped.get(group)]);
      grouped.forEach((entries, group) => {
        if (!HOST_PROFILE_GROUP_ORDER.includes(group)) ordered.push([group, entries]);
      });
      return ordered;
    }

    _renderHostProfileOptions(activeHost) {
      return this._hostProfileGroups().map(([group, entries]) => `
        <optgroup label="${this._escapeHtml(group)}">
          ${entries.map(([key, profile]) => `<option value="${key}" ${activeHost === key && this.selectedHostProfile !== 'auto' ? 'selected' : ''}>${this._escapeHtml(profile.label)}</option>`).join('')}
        </optgroup>
      `).join('');
    }

    _renderHostCoverageStrip(activeHost) {
      return `
        <div class="cc-host-coverage-grid">
          ${this._hostProfileGroups().map(([group, entries]) => {
            const activeInGroup = entries.some(([key]) => key === activeHost);
            const labels = entries.map(([, profile]) => profile.label).join(' · ');
            return `
              <div class="cc-host-coverage-card ${activeInGroup ? 'active' : ''}" title="${this._escapeHtml(labels)}">
                <span>${this._escapeHtml(group)}</span>
                <strong>${entries.length}</strong>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    _renderActiveChassisRibbon(activeHost, analytics) {
      if (!this.activeChassisContext) return '';
      const meta = this._buildChassisDesignMeta(activeHost, analytics);
      const chips = [
        meta.biosafetyLabel,
        meta.hostLabel,
        meta.form,
        `${meta.partNames.length || 0} partes sugeridas`,
      ].filter(Boolean);
      return `
        <div class="cc-chassis-ribbon">
          <div class="cc-chassis-ribbon-main">
            <div class="cc-chassis-eyebrow">CHASSIS ACTIVO DESDE SYNBIO EXPLORER</div>
            <div class="cc-chassis-title">${this._escapeHtml(meta.name)}</div>
            <div class="cc-chassis-desc">${this._escapeHtml(meta.description)}</div>
            <div class="cc-chassis-chip-row">${chips.map(chip => `<span>${this._escapeHtml(chip)}</span>`).join('')}</div>
          </div>
          <div class="cc-chassis-ribbon-side">
            <div class="cc-chassis-mini"><strong>Forma</strong><span>${this._escapeHtml(meta.form)}</span></div>
            <div class="cc-chassis-mini"><strong>Funcion</strong><span>${this._escapeHtml(meta.function)}</span></div>
            <div class="cc-chassis-actions">
              <button type="button" class="cc-wb-mini-btn" data-load-chassis-template="${this._escapeHtml(meta.templateKey)}">Crear BioCAD</button>
              <button type="button" class="cc-wb-mini-btn" data-open-visual-panel="plasmid">Mapa plasmidico</button>
              <button type="button" class="cc-wb-mini-btn" data-open-visual-panel="network">Red regulatoria</button>
              <button type="button" class="cc-wb-mini-btn" data-open-chassis-parts>Partes</button>
            </div>
          </div>
        </div>
      `;
    }

    _extractHostFromCode() {
      const match = String(this.currentCode || '').match(/host\s*:\s*"?([A-Za-z0-9_.-]+)"?/i);
      return match?.[1] || null;
    }

    _resolveActiveHost(analytics) {
      if (this.selectedHostProfile && this.selectedHostProfile !== 'auto') {
        return this.selectedHostProfile;
      }
      const chassisHost = this._inferHostProfileKeyFromChassis(this.activeChassisContext || this._readExternalChassisContext());
      if (chassisHost && HOST_PROFILES[chassisHost]) return chassisHost;
      const codeHost = this._extractHostFromCode();
      if (codeHost && HOST_PROFILES[codeHost]) return codeHost;
      const inferredCodeHost = this._inferHostProfileKeyFromChassis({ host: codeHost });
      if (inferredCodeHost && HOST_PROFILES[inferredCodeHost]) return inferredCodeHost;
      const consensus = analytics?.hostConsensus;
      if (consensus && HOST_PROFILES[consensus]) return consensus;
      const inferredConsensus = this._inferHostProfileKeyFromChassis({ host: consensus });
      if (inferredConsensus && HOST_PROFILES[inferredConsensus]) return inferredConsensus;
      return 'E_coli';
    }

    _estimateConstructSizeBp(designState) {
      const parts = designState?.parts || this.parts;
      let total = 0;
      parts.forEach(part => {
        total += this._estimatePartLengthBp(part);
      });
      return total;
    }

    _hostCompatibilityChecks(activeHost, designState) {
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const promoterParts = (designState?.parts || this.parts).filter(part => this._isSemanticType(part, 'promoter'));
      return promoterParts.map(part => {
        const registry = String(part.properties?.registry || part.name || '').trim();
        const compat = PROMOTER_COMPAT[registry] || PROMOTER_COMPAT[part.name] || null;
        if (!compat) {
          return {
            name: part.name,
            registry,
            status: 'unknown',
            detail: 'Sin anotacion específica de compatibilidad en la base local.',
          };
        }
        const ok = compat.hosts.includes(hostProfile.hostClass);
        return {
          name: part.name,
          registry,
          status: ok ? (compat.requires ? 'conditional' : 'ok') : 'error',
          detail: ok
            ? `${compat.mechanism}${compat.requires ? ` · requiere ${compat.requires}` : ''}`
            : `No alineado con clase ${hostProfile.hostClass}. ${compat.mechanism}`,
        };
      });
    }

    _estimateOriginCopy() {
      const parts = arguments[0]?.parts || this.parts;
      const origin = parts.find(part => this._isSemanticType(part, 'origin'));
      if (!origin) return null;
      const registry = String(origin.properties?.registry || origin.name || '');
      const key = Object.keys(ORI_COPY).find(entry => registry.includes(entry) || origin.name.includes(entry));
      return key ? { key, ...ORI_COPY[key] } : null;
    }

    _cloneDesignState(designState) {
      const source = designState || { parts: this.parts, connections: this.connections };
      return JSON.parse(JSON.stringify({
        parts: source.parts || [],
        connections: source.connections || [],
      }));
    }

    _detectTranscriptionUnitsForParts(parts) {
      const AL = window.AutoLayout;
      if (!AL?.detectTranscriptionUnits) {
        return { tus: [], orphans: [] };
      }
      return AL.detectTranscriptionUnits((parts || []).map(part => ({
        type: this._semanticType(part),
        name: part.name,
        _ref: part,
      })));
    }

    _estimatePartLengthBp(part) {
      const props = part?.properties || {};
      const semanticType = this._semanticType(part);
      const numeric = Number(props.lengthBp || props.length || 0);
      if (Number.isFinite(numeric) && numeric > 0) {
        return numeric;
      }
      if (semanticType === 'promoter') return 80;
      if (semanticType === 'operator') return 30;
      if (semanticType === 'rbs') return 25;
      if (semanticType === 'riboswitch') return 140;
      if (semanticType === 'aptamer') return 95;
      if (semanticType === 'ribozyme') return 75;
      if (semanticType === 'terminator') return 60;
      if (semanticType === 'origin') return 900;
      if (semanticType === 'selection_marker') return 900;
      if (semanticType === 'reporter') return 720;
      if (semanticType === 'cds') return 900;
      if (semanticType === 'enzyme') return 1000;
      if (semanticType === 'sgrna') return 120;
      return 120;
    }

    _ensureUniqueDesignName(design, baseName) {
      const names = new Set((design.parts || []).map(part => String(part.name || '')));
      if (!names.has(baseName)) return baseName;
      let index = 2;
      while (names.has(`${baseName}_${index}`)) index += 1;
      return `${baseName}_${index}`;
    }

    _appendDesignPart(design, type, baseName, properties, sourceTag) {
      const glyph = SBOL_GLYPHS[type] || SBOL_GLYPHS.cds;
      const newId = Math.max(0, ...(design.parts || []).map(part => part.id || 0)) + 1;
      const name = this._ensureUniqueDesignName(design, baseName || `${glyph.label}_${newId}`);
      const part = {
        id: newId,
        type,
        name,
        x: 0,
        y: this.backboneY - glyph.height,
        width: glyph.width,
        height: glyph.height,
        properties: Object.assign(this._defaultProps(type), properties || {}),
        trace: this._createTraceMeta(name, sourceTag || 'variant-generator', null),
      };
      design.parts.push(part);
      return part;
    }

    _reflowDesignParts(design) {
      const ordered = [...(design.parts || [])].sort((a, b) => (a.x || 0) - (b.x || 0) || a.id - b.id);
      let cursorX = 40;
      ordered.forEach(part => {
        const glyph = SBOL_GLYPHS[part.type] || SBOL_GLYPHS.cds;
        part.width = glyph.width;
        part.height = glyph.height;
        part.x = cursorX;
        part.y = this.backboneY - glyph.height;
        cursorX += glyph.width + 18;
      });
      design.parts = ordered;
    }

    _selectPromoterPreset(hostClass, variantKey) {
      const presets = {
        gram_neg: {
          low_burden: { registry: 'BBa_J23114', strength: '0.35', type: 'constitutive' },
          high_expression: { registry: 'BBa_J23119', strength: '1.2', type: 'constitutive' },
          inducible: { registry: 'pBAD', strength: 'inducible', type: 'inducible', inducer: 'L-arabinosa' },
          safer: { registry: 'BBa_J23105', strength: '0.45', type: 'constrained' },
        },
        gram_pos: {
          low_burden: { registry: 'Pveg', strength: '0.45', type: 'constitutive' },
          high_expression: { registry: 'Pveg', strength: '1.0', type: 'constitutive' },
          inducible: { registry: 'Pspac', strength: 'inducible', type: 'inducible', inducer: 'IPTG' },
          safer: { registry: 'Pspac', strength: '0.4', type: 'constrained', inducer: 'IPTG low-dose' },
        },
        yeast: {
          low_burden: { registry: 'pTEF1', strength: '0.5', type: 'constitutive' },
          high_expression: { registry: 'pGPD', strength: '1.1', type: 'constitutive' },
          inducible: { registry: 'pGAL1', strength: 'inducible', type: 'inducible', inducer: 'galactosa' },
          safer: { registry: 'pTEF1', strength: '0.45', type: 'constrained' },
        },
        mammalian: {
          low_burden: { registry: 'pEF1a', strength: '0.45', type: 'constitutive' },
          high_expression: { registry: 'pCAG', strength: '1.1', type: 'constitutive' },
          inducible: { registry: 'TRE3G', strength: 'inducible', type: 'inducible', inducer: 'doxiciclina' },
          safer: { registry: 'pEF1a', strength: '0.4', type: 'constrained' },
        },
      };
      const family = presets[hostClass] || presets.gram_neg;
      return family[variantKey] || family.low_burden;
    }

    _applyOriginPreset(originPart, hostClass, variantKey, design) {
      if (!originPart) return;
      const presets = {
        gram_neg: {
          low_burden: { registry: 'pSC101', copyNumber: 'low (~5)' },
          high_expression: { registry: 'pMB1', copyNumber: 'high (~500)' },
          inducible: { registry: 'p15A', copyNumber: 'medium (~15)' },
          safer: { registry: 'pSC101', copyNumber: 'low (~5)' },
        },
        gram_pos: {
          low_burden: { registry: 'p15A', copyNumber: 'medium-low' },
          high_expression: { registry: 'pMB1', copyNumber: 'medium-high' },
          inducible: { registry: 'p15A', copyNumber: 'medium-low' },
          safer: { registry: 'pSC101', copyNumber: 'low' },
        },
        yeast: {
          low_burden: { registry: 'CEN_ARS', copyNumber: 'single copy' },
          high_expression: { registry: '2mu', copyNumber: 'high (~60)' },
          inducible: { registry: '2mu', copyNumber: 'medium-high' },
          safer: { registry: 'CEN_ARS', copyNumber: 'single copy' },
        },
        mammalian: {
          low_burden: { registry: originPart.properties?.registry || originPart.name, copyNumber: 'episomal / controlled' },
          high_expression: { registry: originPart.properties?.registry || originPart.name, copyNumber: 'episomal / high dose' },
          inducible: { registry: originPart.properties?.registry || originPart.name, copyNumber: 'episomal / tuned' },
          safer: { registry: originPart.properties?.registry || originPart.name, copyNumber: 'low dose delivery' },
        },
      };
      const family = presets[hostClass] || presets.gram_neg;
      Object.assign(originPart.properties, family[variantKey] || family.low_burden);
      originPart.name = this._ensureUniqueDesignName({ parts: (design?.parts || []).filter(part => part.id !== originPart.id) }, `${originPart.properties.registry}_ori`);
    }

    _computeHostFitScore(activeHost, designState) {
      const checks = this._hostCompatibilityChecks(activeHost, designState);
      if (!checks.length) return 55;
      let total = 0;
      checks.forEach(check => {
        total += check.status === 'ok' ? 100 : check.status === 'conditional' ? 65 : check.status === 'unknown' ? 50 : 10;
      });
      return Math.round(total / checks.length);
    }

    _loadSavedDesignLibrary() {
      try {
        const raw = localStorage.getItem(SAVED_DESIGNS_STORAGE_KEY);
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        return [];
      }
    }

    _persistSavedDesignLibrary() {
      try {
        localStorage.setItem(SAVED_DESIGNS_STORAGE_KEY, JSON.stringify(this.savedDesigns || []));
      } catch (_) {
        if (typeof window._synbioLog === 'function') {
          window._synbioLog('No se pudo persistir la librería de diseños del canvas', 'warning');
        }
      }
    }

    _suggestDesignName() {
      const activeHost = this._resolveActiveHost(this._computeCircuitAnalytics());
      const date = new Date();
      const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return `design_${activeHost}_${stamp}`;
    }

    _saveCurrentDesignSnapshot() {
      if (!this.parts.length) {
        if (typeof window._synbioLog === 'function') window._synbioLog('No hay diseño que guardar', 'warn');
        return;
      }
      const proposed = this._suggestDesignName();
      const name = prompt('Nombre del diseño guardado:', proposed);
      if (!name || !String(name).trim()) return;
      const trimmed = String(name).trim();
      const activeHost = this._resolveActiveHost(this._computeCircuitAnalytics());
      const existingIndex = this.savedDesigns.findIndex(entry => String(entry.name || '').toLowerCase() === trimmed.toLowerCase());
      if (existingIndex >= 0 && !confirm(`Ya existe un diseño llamado "${trimmed}". ¿Quieres sobrescribirlo?`)) {
        return;
      }
      const analytics = this._computeCircuitAnalytics();
      const entry = {
        id: existingIndex >= 0 ? this.savedDesigns[existingIndex].id : `ccd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name: trimmed,
        savedAt: new Date().toISOString(),
        host: activeHost,
        partCount: this.parts.length,
        connectionCount: this.connections.length,
        analytics: {
          burdenScore: analytics.burdenScore,
          observability: analytics.observability,
          plasmidReadiness: analytics.plasmidReadiness,
          maxBsl: analytics.maxBsl,
        },
        design: this._cloneDesignState(),
      };
      if (existingIndex >= 0) this.savedDesigns.splice(existingIndex, 1, entry);
      else this.savedDesigns.unshift(entry);
      this.savedDesigns = this.savedDesigns.slice(0, 24);
      this._persistSavedDesignLibrary();
      this._updateWorkbench();
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Diseño guardado en librería local: ${trimmed}`, 'success');
      }
    }

    _deleteSavedDesignSnapshot(designId) {
      if (!designId) return;
      const target = this.savedDesigns.find(entry => entry.id === designId);
      if (!target) return;
      if (!confirm(`Eliminar el diseño guardado "${target.name}" de la librería local?`)) return;
      this.savedDesigns = this.savedDesigns.filter(entry => entry.id !== designId);
      this._persistSavedDesignLibrary();
      this._updateWorkbench();
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Diseño eliminado: ${target.name}`, 'info');
      }
    }

    _slugifyFileName(value) {
      return String(value || 'circuit_design')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'circuit_design';
    }

    _downloadTextFile(filename, content) {
      const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
      const link = document.createElement('a');
      link.download = filename;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    _downloadPlainTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
      const blob = new Blob([content], { type: mimeType });
      const link = document.createElement('a');
      link.download = filename;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    _buildFragmentChecklist(fragment, activeHost) {
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const parts = fragment.parts || [];
      const needsLongPcr = fragment.bp >= 2500;
      const includesCoding = parts.some(part => ['cds', 'enzyme', 'reporter'].includes(part.type));
      return [
        `Diseñar primers para ${fragment.preferredMethod === 'Golden Gate' ? 'overhangs de 4 bp' : 'overlaps de 24-32 bp'} en ${fragment.name}.`,
        needsLongPcr ? 'Usar polimerasa high-fidelity y validar tamaño por gel antes de ensamblar.' : 'PCR estándar de validación y limpieza en columna.',
        includesCoding ? 'Verificar marco de lectura y terminación dentro del fragmento antes del cierre final.' : 'Confirmar orden regulatorio y orientación de partes no codificantes.',
        `Preparar QC intermedio compatible con ${hostProfile.label} antes del ensamblaje final.`,
      ];
    }

    _buildAssemblyProtocolMarkdown(activeHost, analytics, assembly, options) {
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const scope = options?.fragmentIndex;
      const fragments = Number.isInteger(scope) ? [assembly.fragmentCards[scope]].filter(Boolean) : assembly.fragmentCards;
      const title = Number.isInteger(scope)
        ? `Protocol ${fragments[0]?.name || 'Fragment'}`
        : 'Protocol Assembly Plan';
      const lines = [
        `# ${title}`,
        '',
        `- Host objetivo: ${hostProfile.label}`,
        `- Diseño activo: ${this.parts.length} partes, ${this.connections.length} conexiones`,
        `- Tamaño estimado: ${(assembly.constructBp / 1000).toFixed(1)} kb`,
        `- Método dominante: ${assembly.dominantMethod}`,
        `- Feasibility score: ${assembly.feasibilityScore}/100`,
        `- Burden estimado: ${analytics.burdenScore}/100`,
        '',
        '## Riesgos globales',
        '',
      ];

      if (assembly.riskPoints.length) {
        assembly.riskPoints.forEach(risk => {
          lines.push(`- [${risk.severity.toUpperCase()}] ${risk.title}: ${risk.detail}`);
        });
      } else {
        lines.push('- Sin flags globales críticos para el construct actual.');
      }

      fragments.forEach(fragment => {
        lines.push('');
        lines.push(`## ${fragment.name}`);
        lines.push('');
        lines.push(`- Tamaño: ${fragment.bp} bp`);
        lines.push(`- Método preferente: ${fragment.preferredMethod}`);
        lines.push(`- Overlaps/overhangs: ${fragment.overlaps}`);
        lines.push(`- Partes: ${fragment.parts.map(part => part.name).join(', ')}`);
        lines.push('');
        lines.push('### Checklist experimental');
        lines.push('');
        this._buildFragmentChecklist(fragment, activeHost).forEach(item => {
          lines.push(`- [ ] ${item}`);
        });
        lines.push('');
        lines.push('### Puntos de riesgo del fragmento');
        lines.push('');
        (fragment.risks.length ? fragment.risks : ['Sin flags mayores para el fragmento con la heurística local.']).forEach(item => {
          lines.push(`- ${item}`);
        });
      });

      if (!Number.isInteger(scope) && assembly.junctions.length) {
        lines.push('');
        lines.push('## Junciones críticas');
        lines.push('');
        assembly.junctions.forEach(junction => {
          lines.push(`- ${junction.left.name} -> ${junction.right.name}: ${junction.strategy} (${junction.overlap}) · ${junction.reason}`);
        });
      }

      return lines.join('\n');
    }

    _exportAssemblyProtocol(scopeToken) {
      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const assembly = this._computeAssemblyPlan(activeHost, analytics);
      const fragmentIndex = /^fragment:(\d+)$/.test(String(scopeToken || '')) ? Number(String(scopeToken).match(/^fragment:(\d+)$/)?.[1]) : null;
      const markdown = this._buildAssemblyProtocolMarkdown(activeHost, analytics, assembly, { fragmentIndex });
      const suffix = Number.isInteger(fragmentIndex) ? `fragment_${fragmentIndex + 1}` : 'assembly_protocol';
      const fileName = `${this._slugifyFileName(this._suggestDesignName())}_${suffix}.md`;
      this._downloadTextFile(fileName, markdown);
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Protocolo exportado: ${fileName}`, 'success');
      }
    }

    _openToolPanel(panelName) {
      if (!panelName) return;
      const TP = window.ToolPanels;
      const launchContext = this._buildToolPanelContext(panelName);
      if (TP?.open) {
        TP.open(panelName, launchContext ? { context: launchContext } : undefined);
        if (typeof window._synbioLog === 'function') {
          if (panelName === 'Primer Designer' && !launchContext?.templateSequence) {
            window._synbioLog('Primer Designer abierto sin semilla completa: faltan secuencias reales del repo para cubrir el diseño entero.', 'warn');
          } else if (launchContext?.source === 'circuit-canvas') {
            window._synbioLog(`Panel abierto desde canvas con contexto operativo: ${panelName}`, 'success');
          } else {
            window._synbioLog(`Panel abierto desde canvas: ${panelName}`, 'info');
          }
        }
        return;
      }
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`No se pudo abrir el panel ${panelName}: ToolPanels no está disponible.`, 'warn');
      }
    }

    _mapProtocolHostValue(activeHost) {
      const normalized = String(activeHost || '').toLowerCase();
      if (normalized.includes('cerevisiae') || normalized.includes('yeast')) return 'yeast';
      if (normalized.includes('subtilis') || normalized.includes('bsub')) return 'bsub';
      return 'ecoli';
    }

    _normalizeSequenceLookupKey(value) {
      return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '');
    }

    _sanitizeSequenceInput(value) {
      return String(value || '').toUpperCase().replace(/[^ATCG]/g, '');
    }

    _formatSequenceBlocks(sequence, lineLength = 60, chunkSize = 10) {
      const seq = this._sanitizeSequenceInput(sequence);
      if (!seq) return '';
      const lines = [];
      for (let index = 0; index < seq.length; index += lineLength) {
        const line = seq.slice(index, index + lineLength);
        const chunks = [];
        for (let chunkIndex = 0; chunkIndex < line.length; chunkIndex += chunkSize) {
          chunks.push(line.slice(chunkIndex, chunkIndex + chunkSize));
        }
        lines.push(chunks.join(' '));
      }
      return lines.join('\n');
    }

    _extractRepoDnaSequence(value) {
      const raw = String(value || '').trim().toUpperCase();
      if (!raw || !/^[ACGTRYSWKMBDHVN\s-]+$/.test(raw)) return '';
      const sequence = raw.replace(/[^ATCG]/g, '');
      return sequence.length >= 12 ? sequence : '';
    }

    _buildSequenceLookupCandidates(part) {
      const base = [
        part?.properties?.registry,
        part?.name,
        part?.properties?.product,
        part?.properties?.antibiotic,
        part?.properties?.functionTag,
      ].filter(Boolean).map(value => String(value).trim());
      const aliasMap = {
        bba_e0040: ['sfGFP', 'GFP'],
        sfgfp: ['BBa_E0040', 'GFP'],
        gfp: ['BBa_E0040', 'sfGFP'],
        mcherry: ['mCherry'],
        bba_b0015: ['T_B0015', 'doubleTerm'],
        doubleterm: ['BBa_B0015', 'T_B0015'],
        bba_b0034: ['B0034'],
        bba_b0032: ['B0032'],
        ampr: ['AMPICILLIN_RESISTANCE_CDS', 'ampicillin'],
        ampicillin: ['AMPICILLIN_RESISTANCE_CDS', 'AmpR'],
        kanr: ['KANAMYCIN_RESISTANCE_CDS', 'kanamycin'],
        kanamycin: ['KANAMYCIN_RESISTANCE_CDS', 'KanR'],
        camr: ['CHLORAMPHENICOL_RESISTANCE_CDS', 'chloramphenicol'],
        chloramphenicol: ['CHLORAMPHENICOL_RESISTANCE_CDS'],
        ptet: ['pTet'],
        plac: ['pLac'],
        plux: ['pLux'],
        pbad: ['pBad'],
        pars: ['Pars'],
        pmer: ['Pmer'],
        ptef1: ['pTEF1'],
        pef1a: ['pEF1A_PROMOTER', 'pEF1a'],
        pgal1: ['pGAL1'],
      };
      const expanded = [...base];
      base.forEach((item) => {
        const normalized = this._normalizeSequenceLookupKey(item);
        (aliasMap[normalized] || []).forEach(alias => expanded.push(alias));
      });
      return [...new Set(expanded.filter(Boolean))];
    }

    _findRepoSequenceMatch(part) {
      const db = window.BioIntelliSense?.PARTS_DB;
      if (!db || typeof db !== 'object') return null;
      const candidates = this._buildSequenceLookupCandidates(part);
      const normalizedCandidates = [...new Set(candidates.map(item => this._normalizeSequenceLookupKey(item)).filter(Boolean))];
      if (!normalizedCandidates.length) return null;

      let bestMatch = null;
      let bestScore = 0;
      Object.entries(db).forEach(([key, entry]) => {
        const sequence = this._extractRepoDnaSequence(entry?.sequence);
        if (!sequence) return;
        const haystack = [
          key,
          entry?.name,
          entry?.registry,
          entry?.product,
          entry?.gene,
          ...(Array.isArray(entry?.aliases) ? entry.aliases : []),
          ...(Array.isArray(entry?.synonyms) ? entry.synonyms : []),
        ].filter(Boolean).map(item => this._normalizeSequenceLookupKey(item));
        const normalizedKey = this._normalizeSequenceLookupKey(key);
        let score = 0;
        normalizedCandidates.forEach((candidate) => {
          if (!candidate) return;
          if (candidate === normalizedKey) score = Math.max(score, 180);
          if (haystack.includes(candidate)) score = Math.max(score, 160);
          if (candidate.length >= 4 && (normalizedKey.includes(candidate) || candidate.includes(normalizedKey))) {
            score = Math.max(score, 120);
          }
          if (candidate.length >= 4 && haystack.some(token => token.includes(candidate) || candidate.includes(token))) {
            score = Math.max(score, 105);
          }
        });
        if (score > bestScore) {
          bestScore = score;
          bestMatch = { key, entry, sequence, score };
        }
      });
      return bestScore >= 105 ? bestMatch : null;
    }

    _makeFallbackPartSequence(part) {
      const motifs = {
        promoter: 'TTGACATATAATGCTAGC',
        rbs: 'AGGAGGTAATAATG',
        kozak_sequence: 'GCCACCATGG',
        cds: 'ATGGCTGCTGCTGAACTGGCTGCTGCTTAA',
        reporter: 'ATGGTGAGCAAGGGCGAGGAGCTGTTCACCGGGGTGGTGCCCATCCTGGTCGAGCTGGACGGCGACGTAAACGGCCACAAGTTCAGCGTGTCCGGCGAGGGCGAGGGCGATGCCACCTACGGCAAGCTGACCCTGAAGTTCATCTGCACCACCGGCAAGCTGCCCGTGCCCTGGCCCACCCTCGTGACCACCCTGACCTACGGCGTGCAGTGCTTCAGCCGCTACCCCGACCACATGAAGCAGCACGACTTCTTCAAGTCCGCCATGCCCGAAGGCTACGTCCAGGAGCGCACCATCTTCTTCAAGGACGACGGCAACTACAAGACCCGCGCCGAGGTGAAGTTCGAGGGCGACACCCTGGTGAACCGCATCGAGCTGAAGGGCATCGACTTCAAGGAGGACGGCAACATCCTGGGGCACAAGCTGGAGTACAACTACAACAGCCACAACGTCTATATCATGGCCGACAAGCAGAAGAACGGCATCAAGGTGAACTTCAAGATCCGCCACAACATCGAGGACGGCAGCGTGCAGCTCGCCGACCACTACCAGCAGAACACCCCCATCGGCGACGGCCCCGTGCTGCTGCCCGACAACCACTACCTGAGCACCCAGTCCGCCCTGAGCAAAGACCCCAACGAGAAGCGCGATCACATGGTCCTGCTGGAGTTCGTGACCGCCGCCGGGATCACTCTCGGCATGGACGAGCTGTACAAGTAA',
        terminator: 'GCCGCCAGGGTTTTCCCAGTCACGACGTTGTAAAACGACGGCCAGT',
        origin: 'TTATCCACAAGAATTTAATCTTCCTACATGAAAAAATCCTTGGTATGAAATGGCTTCTCCCG',
        selection_marker: 'ATGAGTATTCAACATTTCCGTGTCGCCCTTATTCCCTTTTTTGCGGCATTTTGCCTTCCTGTTTTTGCTCACCCAGAAACGCTGGTGAAAGTAAAAGATGCTGAAGATCAGTTGGGTGCACGAGTGGGTTACATCGAACTGGATCTCAACAGCGGTAAGATCCTTGAGAGTTTTCGCCCCGAAGAACGTTTTCCAATGATGAGCACTTTTAA',
      };
      const semanticType = this._semanticType(part);
      const base = motifs[part?.type] || motifs[semanticType] || 'ATGAAAGCTGCTGCTGGTGCTGCTGCTTAAGGATCCGCTAGCTAA';
      const requestedLength = Number(part?.properties?.lengthBp || part?.properties?.length || 0);
      if (!requestedLength || requestedLength <= base.length) return base;
      return base.repeat(Math.ceil(requestedLength / base.length)).slice(0, requestedLength);
    }

    _loadSequenceForPart(part, source = 'panel') {
      if (!part) return false;
      const repoSequence = this._findRepoSequenceMatch(part);
      const sequence = repoSequence?.sequence || this._makeFallbackPartSequence(part);
      if (!sequence) return false;
      part.properties.sequence = sequence;
      part.properties.sequenceSource = repoSequence?.key || `template:${part.type}`;
      part.properties.lengthBp = String(sequence.length);
      delete part.properties.sequenceRepoDisabled;
      this._touchPart(part, repoSequence?.key ? `secuencia cargada desde repo:${repoSequence.key}` : `secuencia plantilla cargada desde ${source}`);
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(repoSequence?.key ? `Secuencia cargada: ${part.name} <- ${repoSequence.key}` : `Sin match de repo para ${part.name}; cargada plantilla editable ${sequence.length} bp.`, repoSequence?.key ? 'success' : 'warn');
      }
      this._render();
      this._emitChange();
      return true;
    }

    _clearSequenceOverrideForPart(part, source = 'panel') {
      if (!part) return false;
      delete part.properties.sequence;
      delete part.properties.sequenceSource;
      delete part.properties.lengthBp;
      part.properties.sequenceRepoDisabled = true;
      this._touchPart(part, `secuencia manual limpiada desde ${source}`);
      if (typeof window._synbioLog === 'function') window._synbioLog(`Override de secuencia borrado en ${part.name}. Auto-repo pausado hasta volver a usar secuencia del repo.`, 'info');
      this._render();
      this._emitChange();
      return true;
    }

    _resolveCanvasPartSequence(part) {
      const inlineSequence = this._extractRepoDnaSequence(part?.properties?.sequence || part?.sequence || '');
      if (inlineSequence) {
        return {
          sequence: inlineSequence,
          source: 'canvas-inline',
          label: part?.properties?.registry || part?.name || 'custom',
        };
      }
      if (part?.properties?.sequenceRepoDisabled) return null;
      const repoMatch = this._findRepoSequenceMatch(part);
      if (!repoMatch) return null;
      return {
        sequence: repoMatch.sequence,
        source: `repo:${repoMatch.key}`,
        label: repoMatch.key,
      };
    }

    _buildCanvasSequenceContext() {
      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const assembly = this._computeAssemblyPlan(activeHost, analytics);
      const designName = this._suggestDesignName();
      const orderedParts = [...this.parts].sort((a, b) => (a.x - b.x) || (a.id - b.id));
      const resolutionCache = new Map();
      const resolvePart = (part) => {
        if (!part) return null;
        if (!resolutionCache.has(part.id)) {
          resolutionCache.set(part.id, this._resolveCanvasPartSequence(part));
        }
        return resolutionCache.get(part.id);
      };
      const buildFragmentRecord = (label, parts, preferredMethod, index = 0) => {
        const resolved = parts.map((part) => ({ part, resolution: resolvePart(part) }));
        const sequence = resolved.map(item => item.resolution?.sequence || '').join('');
        const unresolvedParts = resolved.filter(item => !item.resolution?.sequence).map(item => item.part.name);
        return {
          index,
          label,
          preferredMethod,
          sequence,
          partNames: parts.map(part => part.name),
          partIds: parts.map(part => part.id),
          sourceLabels: resolved.map(item => item.resolution?.label || 'sin secuencia'),
          resolvedParts: resolved.filter(item => item.resolution?.sequence).length,
          totalParts: resolved.length,
          unresolvedParts,
        };
      };

      let fragments = (assembly?.fragmentCards || []).map((fragment, index) => {
        const fragmentParts = (fragment.parts || [])
          .map(item => item?._ref || this.parts.find(candidate => candidate.name === item.name))
          .filter(Boolean);
        return buildFragmentRecord(
          fragment.name || `Fragmento ${index + 1}`,
          fragmentParts,
          fragment.preferredMethod || assembly?.dominantMethod || analytics?.assemblyStrategy || 'PCR',
          index
        );
      });

      if (!fragments.length) {
        fragments = [buildFragmentRecord('Constructo completo', orderedParts, assembly?.dominantMethod || analytics?.assemblyStrategy || 'PCR', 0)];
      }

      const bestFragment = [...fragments]
        .sort((left, right) => {
          const leftScore = left.sequence.length + (left.resolvedParts * 40) - (left.unresolvedParts.length * 120);
          const rightScore = right.sequence.length + (right.resolvedParts * 40) - (right.unresolvedParts.length * 120);
          return rightScore - leftScore;
        })[0] || null;
      const fullSequence = orderedParts.map(part => resolvePart(part)?.sequence || '').join('');
      const unresolvedParts = orderedParts.filter(part => !resolvePart(part)?.sequence).map(part => part.name);
      const dominantMethod = String(assembly?.dominantMethod || analytics?.assemblyStrategy || 'PCR');
      const lowerMethod = dominantMethod.toLowerCase();
      const primerType = lowerMethod.includes('golden') ? 'golden' : lowerMethod.includes('gibson') ? 'gibson' : 'pcr';
      const protocolType = lowerMethod.includes('golden') ? 'goldengate' : lowerMethod.includes('gibson') ? 'gibson' : 'validation-plan';
      const summary = bestFragment
        ? `${bestFragment.label}: ${bestFragment.sequence.length} bp con ${bestFragment.resolvedParts}/${bestFragment.totalParts} partes resueltas desde la base de secuencias del repo.`
        : 'No se pudo resolver una plantilla suficiente desde la base de secuencias del repo.';

      return {
        source: 'circuit-canvas',
        designName,
        activeHost,
        protocolOrganism: this._mapProtocolHostValue(activeHost),
        recommendedAssembly: dominantMethod,
        primerType,
        protocolType,
        bioscriptSource: this._buildBioScriptCode(),
        bestFragment,
        fragments,
        fullSequence,
        unresolvedParts,
        summary,
      };
    }

    _mapHostToCodonOrganism(activeHost) {
      if (activeHost === 'S_cerevisiae') return 'S. cerevisiae';
      if (activeHost === 'HEK293' || activeHost === 'CHO') return 'H. sapiens';
      return 'E. coli K-12';
    }

    _findHomopolymerRuns(sequence, minLength = 6) {
      const seq = this._sanitizeSequenceInput(sequence);
      const runs = [];
      let start = 0;
      for (let index = 1; index <= seq.length; index += 1) {
        if (seq[index] !== seq[start]) {
          const length = index - start;
          if (length >= minLength) {
            runs.push({ base: seq[start], start: start + 1, end: index, length });
          }
          start = index;
        }
      }
      return runs.sort((left, right) => right.length - left.length).slice(0, 12);
    }

    _computeGcWindowProfile(sequence, requestedWindow = 120) {
      const seq = this._sanitizeSequenceInput(sequence);
      if (!seq) return { windows: [], min: null, max: null, avg: null, outliers: [] };
      const windowSize = Math.max(30, Math.min(requestedWindow, Math.max(30, seq.length)));
      const step = Math.max(20, Math.floor(windowSize / 2));
      const windows = [];
      for (let start = 0; start < seq.length; start += step) {
        const segment = seq.slice(start, start + windowSize);
        if (segment.length < Math.min(30, windowSize)) break;
        const gc = window.RealAlgorithms?.gcContent
          ? window.RealAlgorithms.gcContent(segment)
          : ((segment.match(/[GC]/g) || []).length / segment.length) * 100;
        windows.push({ start: start + 1, end: start + segment.length, gc });
        if (start + windowSize >= seq.length) break;
      }
      const values = windows.map(item => item.gc);
      return {
        windows,
        min: values.length ? Math.min(...values) : null,
        max: values.length ? Math.max(...values) : null,
        avg: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
        outliers: windows.filter(item => item.gc < 30 || item.gc > 70).slice(0, 10),
      };
    }

    _topCodons(sequence, limit = 8) {
      const seq = this._sanitizeSequenceInput(sequence);
      const table = window.RealAlgorithms?.GENETIC_CODE || {};
      const counts = {};
      for (let index = 0; index + 2 < seq.length; index += 3) {
        const codon = seq.slice(index, index + 3);
        if (!table[codon]) continue;
        counts[codon] = (counts[codon] || 0) + 1;
      }
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0) || 1;
      return Object.entries(counts)
        .map(([codon, count]) => ({ codon, aa: table[codon] || '?', count, pct: (count / total) * 100 }))
        .sort((left, right) => right.count - left.count)
        .slice(0, limit);
    }

    _detectSequenceMotifs(sequence) {
      const seq = this._sanitizeSequenceInput(sequence);
      const motifs = [
        { id: 'shine-dalgarno', label: 'Shine-Dalgarno', pattern: /AGGAGG|GGAG|AAGGAG/g, severity: 'ready' },
        { id: 'kozak', label: 'Kozak core', pattern: /GCCACCATGG|ACCATGG/g, severity: 'ready' },
        { id: 'poly-a', label: 'polyA signal', pattern: /AATAAA|ATTAAA/g, severity: 'info' },
        { id: 'tata', label: 'TATA-like', pattern: /TATAAT|TATAAA/g, severity: 'info' },
        { id: 'rho-tail', label: 'U-rich/T-rich tail', pattern: /T{6,}/g, severity: 'warning' },
        { id: 'gc-clamp', label: 'GC clamp', pattern: /[GC]{5,}/g, severity: 'warning' },
      ];
      return motifs.map(motif => {
        const matches = [];
        const regex = new RegExp(motif.pattern.source, motif.pattern.flags);
        let match;
        while ((match = regex.exec(seq)) !== null) {
          matches.push({ start: match.index + 1, end: match.index + match[0].length, value: match[0] });
          if (matches.length >= 12) break;
        }
        return { ...motif, matches, count: matches.length };
      }).filter(item => item.count > 0);
    }

    _buildSequenceAlerts(deep) {
      const alerts = [];
      if (!deep?.sequence) {
        return [{ severity: 'missing', message: 'Sin secuencia resuelta.' }];
      }
      const analysis = deep.analysis || {};
      if (analysis.gc < 30 || analysis.gc > 70) {
        alerts.push({ severity: 'warning', message: `GC global fuera de rango cómodo (${analysis.gc.toFixed(1)}%).` });
      }
      if (deep.gcWindows?.outliers?.length) {
        alerts.push({ severity: 'warning', message: `${deep.gcWindows.outliers.length} ventana(s) locales con GC extremo.` });
      }
      if (deep.homopolymers.length) {
        const longest = deep.homopolymers[0];
        alerts.push({ severity: longest.length >= 9 ? 'critical' : 'warning', message: `Homopolímero ${longest.base}x${longest.length} en ${longest.start}-${longest.end}.` });
      }
      if ((analysis.repeats || []).some(item => item.length >= 12 && item.count >= 3)) {
        alerts.push({ severity: 'warning', message: 'Repeticiones directas largas detectadas; revisar estabilidad y recombinación.' });
      }
      if (deep.typeIisSites.length) {
        alerts.push({ severity: 'critical', message: `Sitios Type IIS internos: ${deep.typeIisSites.map(site => `${site.enzyme} x${site.count}`).join(', ')}.` });
      }
      if (deep.primers?.tmDifference > 5) {
        alerts.push({ severity: 'warning', message: `Primers QC con ΔTm ${deep.primers.tmDifference.toFixed(1)}°C.` });
      }
      if (deep.foi?.hits?.length) {
        alerts.push({ severity: 'critical', message: `Precheck bioseguridad con ${deep.foi.hits.length} FOI(s); revisar en Biosecurity Workbench.` });
      }
      if (!alerts.length) {
        alerts.push({ severity: 'ready', message: 'Secuencia sin flags mayores con heurística local.' });
      }
      return alerts;
    }

    _analyzeSequenceDeep(sequence, activeHost, options = {}) {
      const seq = this._sanitizeSequenceInput(sequence);
      const RA = window.RealAlgorithms;
      const organism = this._mapHostToCodonOrganism(activeHost);
      if (!seq) {
        return {
          sequence: '',
          organism,
          analysis: null,
          cai: null,
          topCodons: [],
          proteinSummary: null,
          restrictionSites: [],
          uniqueCutters: [],
          typeIisSites: [],
          primers: null,
          foi: null,
          gcWindows: { windows: [], min: null, max: null, avg: null, outliers: [] },
          homopolymers: [],
          motifs: [],
          alerts: [{ severity: 'missing', message: 'Sin secuencia resuelta.' }],
          readiness: 0,
        };
      }
      const analysis = RA?.analyzeSequence ? RA.analyzeSequence(seq) : {
        length: seq.length,
        gc: ((seq.match(/[GC]/g) || []).length / seq.length) * 100,
        at: 100 - (((seq.match(/[GC]/g) || []).length / seq.length) * 100),
        tm: RA?.calculateTm ? RA.calculateTm(seq.slice(0, Math.min(seq.length, 60))) : 0,
        deltaG: RA?.calculateDeltaG ? RA.calculateDeltaG(seq.slice(0, Math.min(seq.length, 60))) : 0,
        orfs: [],
        repeats: [],
      };
      const cai = seq.length >= 60 && RA?.calculateCAI ? RA.calculateCAI(seq, organism) : null;
      const protein = seq.length >= 9 && RA?.translateDNA ? RA.translateDNA(seq.slice(0, Math.floor(seq.length / 3) * 3)) : '';
      const proteinSummary = protein ? {
        length: protein.length,
        mw: RA?.proteinMW ? RA.proteinMW(protein) : null,
        pi: RA?.proteinPI ? RA.proteinPI(protein) : null,
        gravy: RA?.proteinGRAVY ? RA.proteinGRAVY(protein) : null,
        preview: protein.slice(0, 80),
      } : null;
      const commonEnzymes = ['EcoRI', 'BamHI', 'HindIII', 'XbaI', 'SpeI', 'PstI', 'NdeI', 'XhoI', 'NheI', 'NotI', 'BglII', 'KpnI', 'SacI'];
      const typeIisEnzymes = ['BsaI', 'BbsI', 'BsmBI', 'SapI'];
      const restrictionSites = RA?.findRestrictionSites ? RA.findRestrictionSites(seq, commonEnzymes) : [];
      const typeIisSites = RA?.findRestrictionSites ? RA.findRestrictionSites(seq, typeIisEnzymes) : [];
      const primers = seq.length >= 40 && RA?.designPrimers
        ? RA.designPrimers(seq, { targetTm: options.targetTm || 60, minLength: 18, maxLength: 28 })
        : null;
      const foi = seq.length >= 90 && seq.length <= 30000 && RA?.foiScan ? RA.foiScan(seq) : null;
      const deep = {
        sequence: seq,
        organism,
        analysis,
        cai,
        topCodons: this._topCodons(seq, 10),
        proteinSummary,
        restrictionSites,
        uniqueCutters: restrictionSites.filter(site => site.count === 1),
        typeIisSites,
        primers,
        foi,
        gcWindows: this._computeGcWindowProfile(seq, options.windowSize || 120),
        homopolymers: this._findHomopolymerRuns(seq, options.minHomopolymer || 6),
        motifs: this._detectSequenceMotifs(seq),
        alerts: [],
        readiness: 0,
      };
      deep.alerts = this._buildSequenceAlerts(deep);
      deep.readiness = this._scoreSequenceReadiness(deep, options);
      return deep;
    }

    _scoreSequenceReadiness(deep) {
      if (!deep?.sequence) return 0;
      let score = 100;
      const gc = deep.analysis?.gc;
      if (gc != null) score -= Math.max(0, Math.abs(gc - 50) - 18) * 1.2;
      score -= (deep.gcWindows?.outliers?.length || 0) * 4;
      score -= Math.min(24, (deep.homopolymers?.length || 0) * 6);
      score -= Math.min(26, (deep.typeIisSites || []).reduce((sum, site) => sum + site.count * 7, 0));
      score -= Math.min(16, (deep.analysis?.repeats || []).filter(item => item.length >= 10).length * 4);
      if (deep.primers?.tmDifference > 5) score -= 8;
      if (deep.foi?.hits?.length) score -= 28;
      return Math.max(0, Math.min(100, Math.round(score)));
    }

    _sequenceSeverityFromReadiness(score) {
      if (score >= 82) return 'ready';
      if (score >= 58) return 'warning';
      if (score > 0) return 'critical';
      return 'missing';
    }

    _buildSequenceMassMatrix(context, activeHost) {
      const orderedParts = [...this.parts].sort((a, b) => (a.x - b.x) || (a.id - b.id));
      const records = orderedParts.map((part, index) => {
        const resolution = this._resolveCanvasPartSequence(part);
        const manualSequence = this._sanitizeSequenceInput(part.properties?.sequence || '');
        const sequence = manualSequence || resolution?.sequence || '';
        const deep = this._analyzeSequenceDeep(sequence, activeHost, { part, windowSize: 90 });
        const source = manualSequence ? 'manual' : resolution?.source || 'sin secuencia';
        const readiness = deep.readiness;
        return {
          index,
          part,
          sequence,
          resolution,
          source,
          deep,
          readiness,
          severity: this._sequenceSeverityFromReadiness(readiness),
        };
      });
      const resolved = records.filter(record => record.sequence);
      const totalBp = resolved.reduce((sum, record) => sum + record.sequence.length, 0);
      const avgGc = resolved.length
        ? resolved.reduce((sum, record) => sum + (record.deep.analysis?.gc || 0), 0) / resolved.length
        : 0;
      const avgCaiRecords = resolved.filter(record => record.deep.cai != null);
      const avgCai = avgCaiRecords.length
        ? avgCaiRecords.reduce((sum, record) => sum + record.deep.cai, 0) / avgCaiRecords.length
        : null;
      const issueList = records.flatMap(record => record.deep.alerts.map(alert => ({ ...alert, part: record.part, record })));
      const criticalCount = issueList.filter(item => item.severity === 'critical').length;
      const warningCount = issueList.filter(item => item.severity === 'warning').length;
      const readiness = records.length
        ? Math.round(records.reduce((sum, record) => sum + record.readiness, 0) / records.length)
        : 0;
      return {
        records,
        summary: {
          totalParts: records.length,
          resolvedParts: resolved.length,
          unresolvedParts: records.length - resolved.length,
          totalBp,
          avgGc,
          avgCai,
          readiness,
          criticalCount,
          warningCount,
          fullSequenceBp: context?.fullSequence?.length || 0,
          typeIisCount: records.reduce((sum, record) => sum + record.deep.typeIisSites.reduce((siteSum, site) => siteSum + site.count, 0), 0),
        },
        issues: issueList,
      };
    }

    _renderSequenceAtlasVisual(context, matrix, constructDeep) {
      const records = matrix?.records || [];
      if (!records.length) return '<div class="cc-wb-empty">No hay partes para dibujar un atlas molecular.</div>';
      const totalBp = Math.max(1, records.reduce((sum, record) => sum + Math.max(record.sequence.length, 24), 0));
      const trackHtml = records.map((record) => {
        const bp = Math.max(record.sequence.length, 24);
        const width = Math.max(6, (bp / totalBp) * 100);
        const label = `${record.part.name} · ${record.sequence.length || 0} bp · ready ${record.readiness}`;
        return `
          <button type="button" class="cc-seq-atlas-segment ${this._escapeHtml(record.severity)}" data-focus-part-id="${record.part.id}" style="flex-basis:${width.toFixed(2)}%;" title="${this._escapeHtml(label)}">
            <span>${this._escapeHtml(record.part.name)}</span>
            <small>${record.sequence.length || 0} bp</small>
          </button>
        `;
      }).join('');
      const windows = constructDeep?.gcWindows?.windows || [];
      const heatHtml = windows.length ? windows.slice(0, 64).map((windowItem) => {
        const status = windowItem.gc < 30 || windowItem.gc > 70 ? 'critical' : windowItem.gc < 40 || windowItem.gc > 60 ? 'warning' : 'ready';
        return `<div class="cc-seq-heat-cell ${status}" title="${windowItem.start}-${windowItem.end}: ${windowItem.gc.toFixed(1)}% GC"></div>`;
      }).join('') : '<div class="cc-seq-heat-empty">sin ventanas GC</div>';
      const motifHtml = (constructDeep?.motifs || []).slice(0, 8).map((motif) => `
        <div class="cc-seq-lane-chip ${this._escapeHtml(motif.severity || 'info')}">
          <strong>${this._escapeHtml(motif.label)}</strong><span>${motif.count} hit(s)</span>
        </div>
      `).join('') || '<div class="cc-seq-lane-chip missing"><strong>Motivos</strong><span>sin hits destacados</span></div>';
      const digestHtml = (constructDeep?.restrictionSites || []).slice(0, 8).map((site) => `
        <div class="cc-seq-lane-chip ${site.count === 1 ? 'ready' : 'warning'}">
          <strong>${this._escapeHtml(site.enzyme)}</strong><span>${site.count} corte(s)</span>
        </div>
      `).join('') || '<div class="cc-seq-lane-chip missing"><strong>Digest</strong><span>sin cortes comunes</span></div>';
      return `
        <div class="cc-seq-atlas-visual">
          <div class="cc-seq-atlas-ruler"><span>0 bp</span><span>${context.fullSequence.length || 0} bp</span></div>
          <div class="cc-seq-atlas-track">${trackHtml}</div>
          <div class="cc-seq-heatmap"><span>GC local</span><div>${heatHtml}</div></div>
          <div class="cc-seq-lane-grid">
            <div class="cc-seq-lane"><div class="cc-seq-lane-title">Motivos funcionales</div>${motifHtml}</div>
            <div class="cc-seq-lane"><div class="cc-seq-lane-title">Digest molecular</div>${digestHtml}</div>
          </div>
        </div>
      `;
    }

    _renderAssemblyBuildVisual(assembly, diagnostics) {
      const fragments = assembly?.fragmentCards || [];
      const checks = diagnostics?.fragmentChecks || [];
      const nodeHtml = fragments.length ? fragments.map((fragment, index) => {
        const check = checks[index];
        const status = check?.findings?.some(item => item.severity === 'critical') ? 'critical' : check?.findings?.some(item => item.severity === 'warning') ? 'warning' : 'ready';
        return `
          <div class="cc-assembly-node ${status}">
            <div class="cc-assembly-node-badge">F${index + 1}</div>
            <strong>${this._escapeHtml(fragment.name)}</strong>
            <span>${fragment.bp} bp · ${this._escapeHtml(fragment.preferredMethod)}</span>
          </div>
        `;
      }).join('<div class="cc-assembly-arrow">→</div>') : '<div class="cc-wb-empty">Sin fragmentos para renderizar el flujo.</div>';
      const stages = [
        { label: 'Freeze', value: `${assembly?.constructBp || 0} bp`, status: assembly?.constructBp ? 'ready' : 'missing' },
        { label: 'Fragmentos', value: String(fragments.length || 0), status: fragments.length ? 'ready' : 'missing' },
        { label: 'Junciones', value: String(assembly?.junctions?.length || 0), status: assembly?.junctions?.some(item => item.riskLevel === 'high') ? 'warning' : 'ready' },
        { label: 'Feasibility', value: `${assembly?.feasibilityScore || 0}/100`, status: assembly?.feasibilityScore >= 70 ? 'ready' : assembly?.feasibilityScore >= 45 ? 'warning' : 'critical' },
        { label: 'QC', value: String(checks.length || 0), status: checks.length ? 'ready' : 'missing' },
      ].map(stage => `
        <div class="cc-assembly-stage ${stage.status}">
          <span>${this._escapeHtml(stage.label)}</span><strong>${this._escapeHtml(stage.value)}</strong>
        </div>
      `).join('');
      return `
        <div class="cc-assembly-build-visual">
          <div class="cc-assembly-stage-grid">${stages}</div>
          <div class="cc-assembly-flow">${nodeHtml}</div>
        </div>
      `;
    }

    _renderAssemblyGelVisual(diagnostics) {
      const checks = diagnostics?.fragmentChecks || [];
      if (!checks.length) return '<div class="cc-wb-empty">El gel virtual necesita secuencias resueltas para estimar bandas.</div>';
      const maxBp = Math.max(500, ...checks.map(check => check.sequenceLength || 0));
      const lanes = checks.slice(0, 8).map((check, index) => {
        const bandTop = 82 - Math.min(72, ((check.sequenceLength || 0) / maxBp) * 72);
        const status = check.findings.some(item => item.severity === 'critical') ? 'critical' : check.findings.some(item => item.severity === 'warning') ? 'warning' : 'ready';
        return `
          <div class="cc-gel-lane ${status}">
            <div class="cc-gel-band" style="top:${bandTop.toFixed(1)}%;"></div>
            <span>${this._escapeHtml(`F${index + 1}`)}</span>
            <small>${check.sequenceLength || 0} bp</small>
          </div>
        `;
      }).join('');
      return `
        <div class="cc-gel-visual">
          <div class="cc-gel-ladder"><span>10 kb</span><span>3 kb</span><span>1 kb</span><span>500 bp</span></div>
          <div class="cc-gel-lanes">${lanes}</div>
        </div>
      `;
    }

    _renderExperimentTimelineVisual(plan) {
      const items = plan?.timeline || [];
      if (!items.length) return '<div class="cc-wb-empty">Sin hitos para dibujar timeline experimental.</div>';
      return `
        <div class="cc-exp-timeline-visual">
          ${items.map((item, index) => `
            <div class="cc-exp-step ${index === 0 ? 'active' : ''}">
              <div class="cc-exp-step-dot">${index + 1}</div>
              <div><strong>D${index}</strong><span>${this._escapeHtml(item)}</span></div>
            </div>
          `).join('')}
        </div>
      `;
    }

    _renderExperimentPlateVisual(plan, assembly) {
      const controls = plan?.controls || [];
      const labels = ['BLK', 'NEG', 'POS', 'REF', ...controls.map((_, index) => `C${index + 1}`), ...Array.from({ length: Math.max(0, 48 - controls.length - 4) }, (_, index) => index < (assembly?.fragmentCards?.length || 1) * 3 ? `D${index + 1}` : '')];
      const wells = labels.slice(0, 48).map((label, index) => {
        const cls = !label ? 'empty' : label === 'NEG' ? 'negative' : label === 'POS' || label === 'REF' ? 'positive' : label.startsWith('C') ? 'control' : 'sample';
        return `<div class="cc-plate-well ${cls}" title="${this._escapeHtml(label || 'vacío')}">${this._escapeHtml(label)}</div>`;
      }).join('');
      return `
        <div class="cc-plate-visual">
          <div class="cc-plate-labels"><span>A</span><span>B</span><span>C</span><span>D</span><span>E</span><span>F</span></div>
          <div class="cc-plate-grid">${wells}</div>
        </div>
      `;
    }

    _renderExperimentRunbookBoard(plan, assembly, packetState) {
      const cards = [
        { label: 'Diseño', value: plan?.assay?.host || 'host', status: 'ready' },
        { label: 'Build', value: assembly?.dominantMethod || 'assembly', status: assembly?.feasibilityScore >= 60 ? 'ready' : 'warning' },
        { label: 'Controles', value: String(plan?.controls?.length || 0), status: (plan?.controls?.length || 0) >= 3 ? 'ready' : 'warning' },
        { label: 'Packet', value: packetState?.status === 'ready' ? 'creado' : 'pendiente', status: packetState?.status === 'ready' ? 'ready' : 'missing' },
      ];
      return `
        <div class="cc-runbook-board">
          ${cards.map(card => `
            <div class="cc-runbook-card ${card.status}">
              <span>${this._escapeHtml(card.label)}</span><strong>${this._escapeHtml(card.value)}</strong>
            </div>
          `).join('')}
        </div>
      `;
    }

    _renderBioCadMegaBoard(activeHost, analytics) {
      const context = this._buildCanvasSequenceContext();
      const matrix = this._buildSequenceMassMatrix(context, activeHost);
      const assembly = this._computeAssemblyPlan(activeHost, analytics);
      const diagnostics = this._computeAssemblyDiagnostics(activeHost, analytics, assembly);
      const plan = this._computeExperimentPlan(activeHost, analytics);
      const constructDeep = this._analyzeSequenceDeep(context.fullSequence, activeHost, { windowSize: 180 });
      const recordByPart = new Map(matrix.records.map(record => [record.part.id, record]));
      const center = 210;
      const radius = this.parts.length > 9 ? 160 : 135;
      const nodeCoords = new Map();
      const nodes = this.parts.map((part, index) => {
        const angle = (Math.PI * 2 * index / Math.max(this.parts.length, 1)) - Math.PI / 2;
        const x = center + Math.cos(angle) * radius;
        const y = center + Math.sin(angle) * radius;
        nodeCoords.set(part.id, { x, y });
        const record = recordByPart.get(part.id);
        const severity = record?.severity || 'missing';
        const glyph = SBOL_GLYPHS[part.type] || { color: '#8b949e', label: part.type };
        const size = Math.max(15, Math.min(30, 15 + Math.sqrt(Math.max(record?.sequence?.length || 0, 0)) / 5));
        const label = `${part.name} · ${glyph.label} · ${record?.readiness || 0}/100`;
        return `
          <g class="cc-mega-node ${this._escapeHtml(severity)}" data-focus-part-id="${part.id}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" title="${this._escapeHtml(label)}">
            <circle r="${size.toFixed(1)}" style="--node-color:${this._escapeHtml(glyph.color)}"></circle>
            <text y="4">${this._escapeHtml(String(part.name || part.type).slice(0, 5))}</text>
          </g>
        `;
      }).join('');
      const edges = this.connections.map((connection) => {
        const from = nodeCoords.get(connection.from);
        const to = nodeCoords.get(connection.to);
        if (!from || !to) return '';
        return `<line class="cc-mega-edge ${this._escapeHtml(connection.type || 'connection')}" x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${to.x.toFixed(1)}" y2="${to.y.toFixed(1)}"></line>`;
      }).join('');
      const scoreTiles = [
        { label: 'SEQ', value: matrix.summary.readiness, status: this._sequenceSeverityFromReadiness(matrix.summary.readiness) },
        { label: 'ASM', value: assembly.feasibilityScore, status: assembly.feasibilityScore >= 70 ? 'ready' : assembly.feasibilityScore >= 45 ? 'warning' : 'critical' },
        { label: 'NET', value: Math.min(100, Math.round((this.connections.length / Math.max(1, this.parts.length - 1)) * 100)), status: this.connections.length ? 'ready' : 'missing' },
        { label: 'OBS', value: analytics.observability || 0, status: (analytics.observability || 0) >= 65 ? 'ready' : (analytics.observability || 0) >= 35 ? 'warning' : 'critical' },
        { label: 'CTL', value: analytics.controllability || 0, status: (analytics.controllability || 0) >= 65 ? 'ready' : (analytics.controllability || 0) >= 35 ? 'warning' : 'critical' },
        { label: 'SAFE', value: Math.max(0, 100 - (analytics.burdenScore || 0) - Math.max(0, (analytics.maxBsl || 1) - 1) * 18), status: (analytics.maxBsl || 1) <= 1 ? 'ready' : 'warning' },
      ].map(tile => `
        <div class="cc-mega-score-tile ${tile.status}"><span>${this._escapeHtml(tile.label)}</span><strong>${Math.round(tile.value)}</strong></div>
      `).join('');
      const skyline = matrix.records.slice(0, 72).map((record) => {
        const gc = record.deep.analysis?.gc != null ? Math.round(record.deep.analysis.gc) : 0;
        return `
          <button type="button" class="cc-mega-skybar ${this._escapeHtml(record.severity)}" data-focus-part-id="${record.part.id}" style="--ready:${Math.max(6, record.readiness)}%; --gc:${Math.max(4, Math.min(96, gc))}%;" title="${this._escapeHtml(`${record.part.name}: ready ${record.readiness}, GC ${gc}%`)}">
            <span></span>
          </button>
        `;
      }).join('') || '<div class="cc-wb-empty">Sin skyline molecular.</div>';
      const fragmentFlow = (assembly.fragmentCards || []).slice(0, 12).map((fragment, index) => {
        const check = diagnostics.fragmentChecks?.[index];
        const status = check?.findings?.some(item => item.severity === 'critical') ? 'critical' : check?.findings?.some(item => item.severity === 'warning') ? 'warning' : 'ready';
        return `
          <div class="cc-mega-fragment ${status}" title="${this._escapeHtml(`${fragment.name} · ${fragment.bp} bp · ${fragment.preferredMethod}`)}">
            <span>F${index + 1}</span><strong>${fragment.bp}</strong>
          </div>
        `;
      }).join('') || '<div class="cc-wb-empty">Sin build flow.</div>';
      const gcCells = (constructDeep.gcWindows?.windows || []).slice(0, 96).map(windowItem => {
        const status = windowItem.gc < 30 || windowItem.gc > 70 ? 'critical' : windowItem.gc < 40 || windowItem.gc > 60 ? 'warning' : 'ready';
        return `<div class="cc-mega-cell ${status}" title="${windowItem.start}-${windowItem.end}: ${windowItem.gc.toFixed(1)}% GC"></div>`;
      }).join('') || '<div class="cc-mega-cell missing"></div>';
      const motifCells = [...(constructDeep.motifs || []), ...(constructDeep.typeIisSites || [])].slice(0, 18).map((item) => `
        <div class="cc-mega-token ${this._escapeHtml(item.severity || (item.count === 1 ? 'ready' : 'warning'))}" title="${this._escapeHtml(item.label || item.enzyme || 'motif')}"></div>
      `).join('') || '<div class="cc-mega-token missing"></div>';
      const actionDock = [
        { label: 'NET', action: 'network' },
        { label: 'PLS', action: 'plasmid' },
        { label: 'SEQ', tab: 'sequences' },
        { label: 'ASM', tab: 'assembly' },
        { label: 'EXP', tab: 'experiment' },
        { label: 'FASTA', exportScope: 'construct' },
      ].map(item => item.action === 'network'
        ? '<button type="button" class="cc-mega-dock-btn" data-open-visual-panel="network">NET</button>'
        : item.action === 'plasmid'
          ? '<button type="button" class="cc-mega-dock-btn" data-open-visual-panel="plasmid">PLS</button>'
          : item.exportScope
            ? `<button type="button" class="cc-mega-dock-btn" data-export-sequence-fasta="${item.exportScope}">${this._escapeHtml(item.label)}</button>`
            : `<button type="button" class="cc-mega-dock-btn" data-open-workbench-tab="${this._escapeHtml(item.tab)}">${this._escapeHtml(item.label)}</button>`).join('');
      const readiness = Math.round((matrix.summary.readiness + assembly.feasibilityScore + (analytics.observability || 0) + (analytics.controllability || 0)) / 4);
      const workActions = [
        { label: 'SEQ ALL', action: 'load-sequences', status: matrix.summary.unresolvedParts ? 'warning' : 'ready' },
        { label: 'LAYOUT', action: 'auto-layout', status: this.parts.length ? 'ready' : 'missing' },
        { label: 'LIMS', action: 'inventory', status: this.inventoryAuditState?.status === 'ready' ? 'ready' : 'warning' },
        { label: 'PACKET', action: 'packet', status: this.experimentPacketState?.status === 'ready' ? 'ready' : 'warning' },
        { label: 'RESET SEQ', action: 'clear-sequences', status: 'critical' },
      ].map(item => `
        <button type="button" class="cc-mega-work-action ${item.status}" data-mega-action="${this._escapeHtml(item.action)}">${this._escapeHtml(item.label)}</button>
      `).join('');
      return `
        <div class="cc-mega-board">
          <div class="cc-mega-command">
            <div class="cc-mega-orbit-shell">
              <svg class="cc-mega-orbit" viewBox="0 0 420 420" role="img" aria-label="BioCAD circuit map">
                <defs>
                  <radialGradient id="ccMegaCore" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stop-color="#58a6ff" stop-opacity="0.38"></stop>
                    <stop offset="100%" stop-color="#0d1117" stop-opacity="0"></stop>
                  </radialGradient>
                </defs>
                <circle class="cc-mega-core-glow" cx="210" cy="210" r="190"></circle>
                <circle class="cc-mega-ring" cx="210" cy="210" r="160"></circle>
                <circle class="cc-mega-ring muted" cx="210" cy="210" r="92"></circle>
                ${edges}
                <g class="cc-mega-core">
                  <circle cx="210" cy="210" r="58"></circle>
                  <text x="210" y="205">${readiness}</text>
                  <text x="210" y="226">BIOCAD</text>
                </g>
                ${nodes}
              </svg>
            </div>
            <div class="cc-mega-dock">${actionDock}</div>
          </div>
          <div class="cc-mega-side">
            <div class="cc-mega-score-grid">${scoreTiles}</div>
            <div class="cc-mega-visual-card"><div class="cc-mega-card-title">SEQ SKYLINE</div><div class="cc-mega-skyline">${skyline}</div></div>
            <div class="cc-mega-visual-card"><div class="cc-mega-card-title">GC HEATFIELD</div><div class="cc-mega-cell-grid">${gcCells}</div></div>
            <div class="cc-mega-visual-card"><div class="cc-mega-card-title">BUILD FLOW</div><div class="cc-mega-fragment-flow">${fragmentFlow}</div></div>
            <div class="cc-mega-visual-card"><div class="cc-mega-card-title">MOTIF RADAR</div><div class="cc-mega-token-grid">${motifCells}</div></div>
            <div class="cc-mega-work-console">${workActions}</div>
          </div>
          <div class="cc-mega-bottom">
            ${this._renderAssemblyGelVisual(diagnostics)}
            ${this._renderExperimentPlateVisual(plan, assembly)}
          </div>
        </div>
      `;
    }

    _renderSequenceAlertChips(alerts, limit = 5) {
      const visible = (alerts || []).slice(0, limit);
      if (!visible.length) return '<div class="cc-seq-chip missing">sin datos</div>';
      return visible.map(alert => `<div class="cc-seq-chip ${this._escapeHtml(alert.severity)}">${this._escapeHtml(alert.message)}</div>`).join('');
    }

    _renderSequenceMotifChips(motifs, limit = 8) {
      const visible = (motifs || []).slice(0, limit);
      if (!visible.length) return '<div class="cc-seq-chip missing">sin motivos destacados</div>';
      return visible.map(motif => `<div class="cc-seq-chip ${this._escapeHtml(motif.severity || 'info')}">${this._escapeHtml(motif.label)} x${motif.count}</div>`).join('');
    }

    _buildSequenceFasta(scope) {
      const context = this._buildCanvasSequenceContext();
      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const matrix = this._buildSequenceMassMatrix(context, activeHost);
      const cleanName = value => String(value || 'sequence').replace(/[^A-Za-z0-9_.-]+/g, '_');
      if (scope === 'parts') {
        return matrix.records
          .filter(record => record.sequence)
          .map(record => `>${cleanName(record.part.name)}|${record.part.type}|${record.source}|${record.sequence.length}bp\n${this._formatSequenceBlocks(record.sequence, 80, 80).replace(/ /g, '')}`)
          .join('\n');
      }
      if (scope === 'fragments') {
        return (context.fragments || [])
          .filter(fragment => fragment.sequence)
          .map(fragment => `>${cleanName(fragment.label)}|${fragment.preferredMethod}|${fragment.sequence.length}bp\n${this._formatSequenceBlocks(fragment.sequence, 80, 80).replace(/ /g, '')}`)
          .join('\n');
      }
      return context.fullSequence
        ? `>${cleanName(context.designName)}|construct|${context.fullSequence.length}bp\n${this._formatSequenceBlocks(context.fullSequence, 80, 80).replace(/ /g, '')}`
        : '';
    }

    _exportSequenceFasta(scope) {
      const fasta = this._buildSequenceFasta(scope);
      if (!fasta) {
        if (typeof window._synbioLog === 'function') window._synbioLog('No hay secuencias resueltas para exportar en FASTA.', 'warn');
        return;
      }
      const fileName = `${this._slugifyFileName(this._suggestDesignName())}_${scope || 'construct'}.fasta`;
      this._downloadPlainTextFile(fileName, fasta, 'text/plain;charset=utf-8');
      if (typeof window._synbioLog === 'function') window._synbioLog(`FASTA exportado: ${fileName}`, 'success');
    }

    _buildToolPanelContext(panelName) {
      if (!panelName) return;
      if (!['Primer Designer', 'Protocol Generator'].includes(panelName) || !this.parts.length) {
        return null;
      }
      const context = this._buildCanvasSequenceContext();
      if (panelName === 'Primer Designer') {
        return {
          source: 'circuit-canvas',
          designName: context.designName,
          host: HOST_PROFILES[context.activeHost]?.label || context.activeHost,
          fragmentLabel: context.bestFragment?.label || 'Constructo completo',
          templateSequence: context.bestFragment?.sequence || context.fullSequence || '',
          primerType: context.primerType,
          targetTm: context.primerType === 'golden' ? 62 : 60,
          autoRun: Boolean((context.bestFragment?.sequence || context.fullSequence || '').length >= 20),
          resolvedParts: context.bestFragment?.resolvedParts || 0,
          totalParts: context.bestFragment?.totalParts || this.parts.length,
          unresolvedParts: context.bestFragment?.unresolvedParts || context.unresolvedParts,
          summary: context.summary,
        };
      }
      return {
        source: 'circuit-canvas',
        designName: context.designName,
        organism: context.protocolOrganism,
        defaultType: context.protocolType,
        recommendedAssembly: context.recommendedAssembly,
        fragmentLabel: context.bestFragment?.label || '',
        bioscriptSource: context.bioscriptSource,
        autoRun: Boolean(context.bioscriptSource || context.protocolType !== 'validation-plan'),
        summary: context.summary,
      };
    }

    _computeAssemblyDiagnostics(activeHost, analytics, assembly) {
      const context = this._buildCanvasSequenceContext();
      const RA = window.RealAlgorithms;
      const lowerMethod = String(assembly?.dominantMethod || context.recommendedAssembly || '').toLowerCase();
      const assemblyEnzymes = lowerMethod.includes('golden') ? ['BsaI', 'BbsI', 'BsmBI', 'SapI'] : [];
      const diagnosticEnzymes = ['EcoRI', 'BamHI', 'HindIII', 'XbaI', 'SpeI', 'PstI', 'NdeI', 'XhoI', 'NheI'];
      const fullSequence = this._sanitizeSequenceInput(context.fullSequence || '');
      const digestSites = fullSequence && RA?.findRestrictionSites
        ? RA.findRestrictionSites(fullSequence, [...new Set([...assemblyEnzymes, ...diagnosticEnzymes])])
        : [];
      const uniqueCutters = digestSites.filter(site => !assemblyEnzymes.includes(site.enzyme) && site.count === 1).slice(0, 6);
      const overhangs = assemblyEnzymes.length && RA?.designGoldenGateOverhangs
        ? RA.designGoldenGateOverhangs(context.fragments.length || 1)
        : [];

      const fragmentChecks = context.fragments.map((fragment, index) => {
        const seq = this._sanitizeSequenceInput(fragment.sequence || '');
        const analysis = seq && RA?.analyzeSequence ? RA.analyzeSequence(seq) : null;
        const primers = seq.length >= 40 && RA?.designPrimers
          ? RA.designPrimers(seq, { targetTm: lowerMethod.includes('golden') ? 62 : 60, minLength: 18, maxLength: 28 })
          : null;
        const internalSites = seq && assemblyEnzymes.length && RA?.findRestrictionSites
          ? RA.findRestrictionSites(seq, assemblyEnzymes)
          : [];
        const findings = [];
        if (!seq) {
          findings.push({ severity: 'missing', message: 'Sin secuencia suficiente para validar este fragmento.' });
        }
        if (fragment.unresolvedParts.length) {
          findings.push({ severity: 'warning', message: `Partes sin secuencia repo: ${fragment.unresolvedParts.join(', ')}.` });
        }
        if (internalSites.length) {
          findings.push({ severity: 'critical', message: `Sitios internos incompatibles para ${assemblyEnzymes.join('/')} en ${internalSites.map(site => `${site.enzyme}(${site.count})`).join(', ')}.` });
        }
        if (analysis && (analysis.gc < 30 || analysis.gc > 70)) {
          findings.push({ severity: 'warning', message: `GC del fragmento fuera de rango cómodo (${analysis.gc.toFixed(1)}%).` });
        }
        if (analysis?.repeats?.[0] && analysis.repeats[0].count >= 3) {
          findings.push({ severity: 'warning', message: `Repetición dominante ${analysis.repeats[0].sequence} x${analysis.repeats[0].count}; conviene revisar homología y estabilidad.` });
        }
        if (primers?.tmDifference > 5) {
          findings.push({ severity: 'warning', message: `Primers de QC con ΔTm ${primers.tmDifference.toFixed(1)}°C; conviene retocar o rediseñar.` });
        }
        if (!findings.length) {
          findings.push({ severity: 'ready', message: 'Fragmento validable con la información de secuencia disponible.' });
        }
        return {
          index,
          label: fragment.label,
          sequenceLength: seq.length,
          analysis,
          primers,
          internalSites,
          findings,
          unresolvedParts: fragment.unresolvedParts,
        };
      });

      const globalFindings = [];
      if (context.unresolvedParts.length) {
        globalFindings.push({ severity: 'warning', message: `El constructo aún tiene partes sin secuencia real: ${context.unresolvedParts.join(', ')}.` });
      }
      if (!fullSequence) {
        globalFindings.push({ severity: 'critical', message: 'No hay secuencia completa suficiente para validar digestión ni amplicones del constructo.' });
      }
      if (assemblyEnzymes.length) {
        const internalAssemblySites = digestSites.filter(site => assemblyEnzymes.includes(site.enzyme));
        if (internalAssemblySites.length) {
          globalFindings.push({ severity: 'critical', message: `Se detectan sitios internos de assembly (${internalAssemblySites.map(site => `${site.enzyme} x${site.count}`).join(', ')}) dentro del constructo.` });
        } else {
          globalFindings.push({ severity: 'ready', message: `No se detectan sitios internos de ${assemblyEnzymes.join('/')} en la secuencia resuelta.` });
        }
      }
      if (uniqueCutters.length) {
        globalFindings.push({ severity: 'ready', message: `Digestión diagnóstica disponible con ${uniqueCutters.map(site => site.enzyme).join(', ')}.` });
      } else if (fullSequence) {
        globalFindings.push({ severity: 'warning', message: 'No hay cortadores únicos diagnósticos entre las enzimas comunes evaluadas.' });
      }
      if (!globalFindings.length) {
        globalFindings.push({ severity: 'warning', message: 'La validación de assembly sigue parcial por falta de secuencia o de puntos diagnósticos.' });
      }

      return {
        context,
        assemblyEnzymes,
        overhangs,
        uniqueCutters,
        digestSites,
        globalFindings,
        fragmentChecks,
      };
    }

    _openDesignReview() {
      const DR = window.DesignReviewEngine;
      if (DR?.toggle) {
        DR.toggle();
        if (typeof window._synbioLog === 'function') {
          window._synbioLog('Design Review abierto desde el canvas.', 'info');
        }
        return;
      }
      if (typeof window._synbioLog === 'function') {
        window._synbioLog('Design Review no está disponible en esta sesión.', 'warn');
      }
    }

    _normalizeInventoryText(value) {
      return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    }

    _buildAssemblyInventoryRequirements(activeHost, analytics, assembly) {
      const requirements = [];
      const addRequirement = (requirement) => {
        if (!requirement?.id) return;
        if (requirements.some(entry => entry.id === requirement.id)) return;
        requirements.push(requirement);
      };
      const dominant = String(assembly?.dominantMethod || '').toLowerCase();
      const markerAntibiotics = this.parts
        .filter(part => this._isSemanticType(part, 'selection_marker'))
        .map(part => String(part.properties?.antibiotic || part.name || '').trim())
        .filter(Boolean);
      const promoterText = this.parts.map(part => `${part.name} ${part.properties?.registry || ''}`.toLowerCase()).join(' ');
      const needsT7Expression = /\bt7\b/.test(promoterText);

      addRequirement({
        id: 'cloning-host',
        label: activeHost === 'S_cerevisiae' ? 'Cepa de clonaje de levadura / shuttle host' : 'Cepa de clonaje competente',
        stockType: 'strain',
        preferredNames: activeHost === 'S_cerevisiae' ? ['BY4741', 'CEN.PK', 'S. cerevisiae'] : ['DH5a', 'Top10', 'Neb 5 alpha'],
        aliases: activeHost === 'S_cerevisiae' ? ['yeast', 's cerevisiae', 'shuttle'] : ['dh5a', 'top10', 'cloning strain', 'competent'],
        rationale: 'Host de clonaje necesario para ensamblaje, recuperación y screening inicial.',
      });

      if (needsT7Expression) {
        addRequirement({
          id: 'expression-host',
          label: 'Host de expresión T7',
          stockType: 'strain',
          preferredNames: ['BL21', 'BL21(DE3)', 'T7 express'],
          aliases: ['bl21', 'de3', 't7 expression'],
          rationale: 'El circuito contiene firmas T7 y conviene disponer de host de expresión compatible para validación.',
        });
      }

      if (dominant.includes('golden gate')) {
        addRequirement({
          id: 'golden-gate-enzyme',
          label: 'Type IIS para Golden Gate',
          stockType: 'enzyme',
          preferredNames: ['BsaI-HFv2', 'BsmBI', 'BbsI'],
          aliases: ['bsai', 'bsai hfv2', 'bsmbi', 'bbsi', 'type iis'],
          rationale: 'Golden Gate necesita una enzima Type IIS disponible y en fecha.',
        });
        addRequirement({
          id: 't4-ligase',
          label: 'T4 DNA Ligase',
          stockType: 'enzyme',
          preferredNames: ['T4 DNA Ligase'],
          aliases: ['t4 ligase', 'dna ligase'],
          rationale: 'Requerida para la ligación cíclica en Golden Gate.',
        });
      }

      if (dominant.includes('gibson') || dominant.includes('hibrida') || dominant.includes('híbrida')) {
        addRequirement({
          id: 'gibson-mix',
          label: 'Master mix Gibson',
          stockType: 'reagent',
          preferredNames: ['Gibson Assembly Master Mix', 'Gibson Master Mix', 'NEBuilder HiFi'],
          aliases: ['gibson master mix', 'gibson assembly', 'nebuilder hifi'],
          rationale: 'Necesario para ensamblaje por homología y cierre final de constructos largos.',
        });
      }

      if (assembly?.fragmentCards?.length) {
        addRequirement({
          id: 'pcr-polymerase',
          label: 'Polimerasa de alta fidelidad',
          stockType: 'enzyme',
          preferredNames: ['Q5', 'Phusion', 'HiFi polymerase'],
          aliases: ['q5', 'phusion', 'high fidelity polymerase', 'hifi polymerase'],
          rationale: 'Los fragmentos del plan requieren amplificación de alta fidelidad para build y colony PCR.',
        });
        addRequirement({
          id: 'sequencing-primers',
          label: 'Primers de secuenciación / QC',
          stockType: 'primer',
          preferredNames: ['M13_fwd', 'M13_rev', 'T7_promoter', 'T7_term'],
          aliases: ['m13', 't7', 'seq primer', 'sequencing primer'],
          rationale: 'Benchling y SnapGene apoyan la verificación de junciones con Sanger; conviene validar disponibilidad de primers.',
        });
      }

      markerAntibiotics.forEach(antibiotic => {
        const normalized = this._normalizeInventoryText(antibiotic);
        addRequirement({
          id: `antibiotic-${normalized}`,
          label: `Antibiótico de selección: ${antibiotic}`,
          stockType: 'reagent',
          preferredNames: [antibiotic],
          aliases: [normalized, `${normalized} salt`, `${normalized} plates`],
          rationale: 'El marcador del backbone exige placas o stock del antibiótico correspondiente para selección clonal.',
        });
      });

      if (activeHost === 'HEK293' || activeHost === 'CHO') {
        addRequirement({
          id: 'transfection-reagent',
          label: 'Reactivo de transfección',
          stockType: 'reagent',
          preferredNames: ['PEI', 'Lipofectamine', 'FuGENE'],
          aliases: ['pei', 'lipofectamine', 'transfection reagent', 'fugene'],
          rationale: 'La validación en mamífero necesita un reactivo de entrega compatible con el host.',
        });
      }

      return requirements;
    }

    _matchInventoryRequirement(requirement, inventory) {
      const preferred = (requirement.preferredNames || []).map(entry => this._normalizeInventoryText(entry));
      const aliases = (requirement.aliases || []).map(entry => this._normalizeInventoryText(entry));
      const scored = (inventory || []).map(batch => {
        const haystack = this._normalizeInventoryText([
          batch.name,
          batch.batchCode,
          batch.catalogNumber,
          batch.supplier,
          batch.storageLocation,
          batch.notes,
          JSON.stringify(batch.metadata || {}),
        ].filter(Boolean).join(' '));
        let score = 0;
        if (batch.stockType === requirement.stockType) score += 10;
        if (preferred.some(name => haystack.includes(name))) score += 16;
        if (aliases.some(alias => haystack.includes(alias))) score += 8;
        if (batch.alert?.severity === 'ok') score += 3;
        if (batch.alert?.severity === 'warning') score += 1;
        if (batch.alert?.severity === 'critical' || batch.alert?.severity === 'expired') score -= 6;
        return { batch, score };
      }).filter(entry => entry.score >= 10).sort((left, right) => right.score - left.score);

      const top = scored[0]?.batch || null;
      let status = 'missing';
      if (top) {
        status = top.alert?.severity === 'ok'
          ? 'ready'
          : top.alert?.severity === 'warning'
            ? 'warning'
            : 'critical';
      }

      return {
        status,
        top,
        matches: scored.slice(0, 3).map(entry => entry.batch),
      };
    }

    _summarizeInventoryAudit(requirements, dashboard) {
      const summary = { ready: 0, warning: 0, critical: 0, missing: 0 };
      requirements.forEach(item => {
        summary[item.status] = (summary[item.status] || 0) + 1;
      });
      summary.total = requirements.length;
      summary.alerts = Array.isArray(dashboard?.alerts) ? dashboard.alerts.length : 0;
      summary.batches = Array.isArray(dashboard?.batches) ? dashboard.batches.length : 0;
      return summary;
    }

    async _runInventoryAudit() {
      if (this.inventoryAuditState.status === 'loading') return;
      if (!window.synbio?.experimentalDataListInventory) {
        this.inventoryAuditState = {
          status: 'error',
          generatedAt: '',
          summary: null,
          requirements: [],
          dashboard: null,
          error: 'El bridge LIMS no está disponible en esta sesión.',
        };
        this._updateWorkbench();
        return;
      }

      this.inventoryAuditState = {
        status: 'loading',
        generatedAt: '',
        summary: null,
        requirements: [],
        dashboard: null,
        error: '',
      };
      this._updateWorkbench();

      try {
        const analytics = this._computeCircuitAnalytics();
        const activeHost = this._resolveActiveHost(analytics);
        const assembly = this._computeAssemblyPlan(activeHost, analytics);
        const inventoryResponse = await window.synbio.experimentalDataListInventory({ includeArchived: false });
        if (!inventoryResponse?.success) throw new Error(inventoryResponse?.error || 'No se pudo cargar el inventario experimental.');
        const dashboardResponse = window.synbio.experimentalDataInventoryDashboard
          ? await window.synbio.experimentalDataInventoryDashboard(30)
          : null;
        const inventory = Array.isArray(inventoryResponse.inventory) ? inventoryResponse.inventory : [];
        const dashboard = dashboardResponse?.success ? dashboardResponse.dashboard : null;
        const requirements = this._buildAssemblyInventoryRequirements(activeHost, analytics, assembly).map(requirement => {
          const match = this._matchInventoryRequirement(requirement, inventory);
          return { ...requirement, ...match };
        });
        this.inventoryAuditState = {
          status: 'ready',
          generatedAt: new Date().toISOString(),
          summary: this._summarizeInventoryAudit(requirements, dashboard),
          requirements,
          dashboard,
          error: '',
        };
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`Auditoría LIMS completada: ${requirements.length} requisito(s) evaluados.`, 'success');
        }
      } catch (error) {
        this.inventoryAuditState = {
          status: 'error',
          generatedAt: '',
          summary: null,
          requirements: [],
          dashboard: null,
          error: error?.message || 'Error desconocido auditando inventario.',
        };
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`Error en auditoría LIMS: ${error?.message || error}`, 'error');
        }
      }

      this._updateWorkbench();
    }

    _liveSimulationSignature() {
      return JSON.stringify({
        host: this.selectedHostProfile || 'auto',
        parts: this.parts.map(part => ({
          id: part.id,
          type: part.type,
          name: part.name,
          strength: part.properties?.strength ?? '',
          registry: part.properties?.registry ?? '',
          sequence: part.properties?.sequence ?? '',
        })),
        connections: this.connections.map(connection => ({
          from: connection.from,
          to: connection.to,
          type: connection.type,
        })),
      });
    }

    _liveSimulationReadiness() {
      if (!this.parts.length) return { runnable: false, status: 'idle', message: 'Añade un circuito para iniciar la interpretación' };
      const hasPromoter = this.parts.some(part => this._isSemanticType(part, 'promoter'));
      const hasOutput = this.parts.some(part => this._matchesSemanticType(part, ['cds', 'enzyme', 'reporter', 'sgrna']));
      if (!hasPromoter || !hasOutput) {
        const missing = [!hasPromoter ? 'promotor' : '', !hasOutput ? 'CDS/reporter' : ''].filter(Boolean).join(' y ');
        return { runnable: false, status: 'incomplete', message: `Falta ${missing} para ejecutar el modelo` };
      }
      return { runnable: true, status: 'scheduled', message: 'Preparando modelo funcional del circuito' };
    }

    _scheduleLiveSimulation(options = {}) {
      const readiness = this._liveSimulationReadiness();
      const signature = this._liveSimulationSignature();
      if (this._liveSimulationDebounce) {
        clearTimeout(this._liveSimulationDebounce);
        this._liveSimulationDebounce = null;
      }

      if (!readiness.runnable) {
        this._stopLiveSimulationPlayback();
        const nextRequestId = Number(this.liveSimulationState.requestId || 0) + 1;
        this.liveSimulationState = {
          ...this.liveSimulationState,
          status: readiness.status,
          trajectory: [],
          model: null,
          backend: '',
          error: readiness.message,
          signature,
          requestId: nextRequestId,
          playhead: 0,
          playing: false,
          currentPoint: null,
          peaks: { mRNA: 0, protein: 0, fluorescence: 0 },
        };
        this._updateLiveSimulationHud();
        this._render();
        return null;
      }

      if (!options.force && signature === this.liveSimulationState.signature
        && ['loading', 'ready', 'scheduled'].includes(this.liveSimulationState.status)) {
        return null;
      }

      this._stopLiveSimulationPlayback();
      const requestId = Number(this.liveSimulationState.requestId || 0) + 1;
      this.liveSimulationState = {
        ...this.liveSimulationState,
        status: 'scheduled',
        trajectory: [],
        model: null,
        backend: '',
        error: '',
        signature,
        requestId,
        playhead: 0,
        playing: false,
        currentPoint: null,
        peaks: { mRNA: 0, protein: 0, fluorescence: 0 },
      };
      this._updateLiveSimulationHud();
      const run = () => {
        this._liveSimulationDebounce = null;
        void this._runLiveFunctionalSimulation(signature, requestId);
      };
      if (options.immediate) run();
      else this._liveSimulationDebounce = setTimeout(run, 320);
      return requestId;
    }

    async _runLiveFunctionalSimulation(signature = this._liveSimulationSignature(), requestId = null) {
      const runtime = window.SimulationRuntime;
      const activeRequestId = requestId ?? (Number(this.liveSimulationState.requestId || 0) + 1);
      if (!runtime?.runODE) {
        this.liveSimulationState = {
          ...this.liveSimulationState,
          status: 'error',
          error: 'SimulationRuntime no está disponible.',
          requestId: activeRequestId,
          signature,
        };
        this._updateLiveSimulationHud();
        return null;
      }

      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const model = this._buildRuntimeSimulationModel(activeHost, analytics);
      this.liveSimulationState = {
        ...this.liveSimulationState,
        status: 'loading',
        kind: 'ode',
        model,
        error: '',
        signature,
        requestId: activeRequestId,
      };
      this._updateLiveSimulationHud();
      this._emitLiveSimulationEvent();

      try {
        const tMax = activeHost === 'HEK293' || activeHost === 'CHO' ? 720 : 360;
        const result = await runtime.runODE(model, { tMax, dt: 0.5 });
        if (activeRequestId !== this.liveSimulationState.requestId || signature !== this._liveSimulationSignature()) return null;
        this._adoptLiveSimulationResult('ode', result, model, signature, activeRequestId);
        const summary = this._summarizeRuntimeSimulationResult('ode', result);
        this.runtimeSimulationState = {
          status: 'ready',
          kind: 'ode',
          summary,
          model,
          error: '',
          startedAt: this.runtimeSimulationState.startedAt || new Date().toISOString(),
          completedAt: new Date().toISOString(),
        };
        this._updateWorkbench();
        return result;
      } catch (error) {
        if (activeRequestId !== this.liveSimulationState.requestId) return null;
        this._stopLiveSimulationPlayback();
        this.liveSimulationState = {
          ...this.liveSimulationState,
          status: 'error',
          trajectory: [],
          backend: '',
          error: error?.message || 'Error ejecutando la interpretación funcional.',
          playing: false,
          currentPoint: null,
        };
        this._updateLiveSimulationHud();
        this._emitLiveSimulationEvent();
        this._render();
        return null;
      }
    }

    _adoptLiveSimulationResult(kind, result, model, signature = this._liveSimulationSignature(), requestId = this.liveSimulationState.requestId) {
      const trajectory = Array.isArray(result?.trajectory) ? result.trajectory : [];
      if (!trajectory.length) {
        this.liveSimulationState = {
          ...this.liveSimulationState,
          status: 'error',
          error: 'El runtime no devolvió una trayectoria utilizable.',
          trajectory: [],
          playing: false,
          currentPoint: null,
        };
        this._updateLiveSimulationHud();
        return;
      }
      const peaks = trajectory.reduce((accumulator, point) => ({
        mRNA: Math.max(accumulator.mRNA, Number(point.mRNA_nM ?? point.mRNA ?? 0)),
        protein: Math.max(accumulator.protein, Number(point.protein_nM ?? point.protein ?? 0)),
        fluorescence: Math.max(accumulator.fluorescence, Number(point.fluorescence || 0)),
      }), { mRNA: 0, protein: 0, fluorescence: 0 });
      const speed = this.liveSimulationState.speed || 1;
      this._stopLiveSimulationPlayback();
      this.liveSimulationState = {
        ...this.liveSimulationState,
        status: 'ready',
        kind,
        trajectory,
        model,
        backend: result?.backend || 'runtime',
        error: '',
        signature,
        requestId,
        playhead: 0,
        playing: false,
        speed,
        currentPoint: trajectory[0],
        peaks,
        lastFrameAt: 0,
        lastPaintAt: 0,
        lastHudAt: 0,
      };
      this._updateLiveSimulationHud();
      this._emitLiveSimulationEvent();
      this._startLiveSimulationPlayback();
    }

    _liveTrajectoryPointAt(playhead = this.liveSimulationState.playhead) {
      const trajectory = this.liveSimulationState.trajectory || [];
      if (!trajectory.length) return null;
      if (trajectory.length === 1) return trajectory[0];
      const position = Math.max(0, Math.min(1, playhead)) * (trajectory.length - 1);
      const leftIndex = Math.floor(position);
      const rightIndex = Math.min(trajectory.length - 1, leftIndex + 1);
      const fraction = position - leftIndex;
      const left = trajectory[leftIndex] || trajectory[0];
      const right = trajectory[rightIndex] || left;
      const interpolate = key => Number(left[key] || 0) + (Number(right[key] || 0) - Number(left[key] || 0)) * fraction;
      return {
        ...left,
        t: interpolate('t'),
        mRNA: interpolate('mRNA'),
        protein: interpolate('protein'),
        proteinMature: interpolate('proteinMature'),
        mRNA_nM: interpolate('mRNA_nM'),
        protein_nM: interpolate('protein_nM'),
        mature_nM: interpolate('mature_nM'),
        fluorescence: interpolate('fluorescence'),
      };
    }

    _startLiveSimulationPlayback() {
      const state = this.liveSimulationState;
      if (state.status !== 'ready' || !state.trajectory.length || state.animationFrame) return;
      state.playing = true;
      state.lastFrameAt = performance.now();
      state.lastPaintAt = 0;
      const tick = now => {
        state.animationFrame = 0;
        if (!state.playing || state.status !== 'ready') return;
        const elapsed = Math.max(0, Math.min(100, now - state.lastFrameAt));
        state.lastFrameAt = now;
        state.playhead = (state.playhead + (elapsed * state.speed) / 18000) % 1;
        state.currentPoint = this._liveTrajectoryPointAt(state.playhead);
        if (!state.lastPaintAt || now - state.lastPaintAt >= 32) {
          state.lastPaintAt = now;
          this._render({ skipInfo: true });
          this._emitSharedSimulationState();
        }
        if (!state.lastHudAt || now - state.lastHudAt >= 120) {
          state.lastHudAt = now;
          this._updateLiveSimulationHud();
        }
        state.animationFrame = requestAnimationFrame(tick);
      };
      state.animationFrame = requestAnimationFrame(tick);
      this._updateLiveSimulationHud();
      this._emitLiveSimulationEvent();
    }

    _stopLiveSimulationPlayback() {
      const state = this.liveSimulationState;
      if (state?.animationFrame) cancelAnimationFrame(state.animationFrame);
      if (state) {
        state.animationFrame = 0;
        state.playing = false;
        state.lastFrameAt = 0;
      }
      this._updateLiveSimulationHud();
    }

    _toggleLiveSimulationPlayback() {
      if (this.liveSimulationState.status !== 'ready') {
        this._scheduleLiveSimulation({ immediate: true, force: true });
        return;
      }
      if (this.liveSimulationState.playing) {
        this._stopLiveSimulationPlayback();
        this._render();
        this._emitLiveSimulationEvent();
      } else {
        this._startLiveSimulationPlayback();
      }
    }

    _resetLiveSimulationPlayback() {
      if (this.liveSimulationState.status !== 'ready') {
        this._scheduleLiveSimulation({ immediate: true, force: true });
        return;
      }
      this.liveSimulationState.playhead = 0;
      this.liveSimulationState.currentPoint = this._liveTrajectoryPointAt(0);
      this._render();
      if (!this.liveSimulationState.playing) this._startLiveSimulationPlayback();
      else this._updateLiveSimulationHud();
    }

    _updateLiveSimulationHud() {
      const hud = this.liveSimulationHud;
      if (!hud) return;
      const state = this.liveSimulationState;
      const statusEl = hud.querySelector('[data-live-sim-status]');
      const dotEl = hud.querySelector('[data-live-sim-dot]');
      const toggleEl = hud.querySelector('[data-live-sim-action="toggle"]');
      const captionEl = hud.querySelector('[data-live-sim-caption]');
      const point = state.currentPoint;
      const statusLabels = {
        idle: 'Esperando un circuito expresable',
        incomplete: state.error || 'Circuito incompleto',
        scheduled: 'Analizando cambios del circuito…',
        loading: 'Ejecutando ODE en el worker…',
        ready: state.playing ? `EN VIVO · ${String(state.backend || 'runtime')}` : `Pausada · ${String(state.backend || 'runtime')}`,
        error: state.error || 'No se pudo ejecutar el modelo',
      };
      if (statusEl) statusEl.textContent = statusLabels[state.status] || state.status;
      if (dotEl) dotEl.className = `cc-live-sim-dot ${state.status}${state.playing ? ' playing' : ''}`;
      if (toggleEl) {
        toggleEl.textContent = state.playing ? 'Ⅱ' : '▶';
        toggleEl.title = state.playing ? 'Pausar interpretación' : 'Reproducir interpretación';
      }
      const writeMetric = (selector, value, digits = 1) => {
        const element = hud.querySelector(selector);
        if (!element) return;
        const numeric = Number(value);
        element.textContent = Number.isFinite(numeric) ? numeric.toFixed(digits) : '—';
      };
      writeMetric('[data-live-sim-time]', point?.t, 1);
      writeMetric('[data-live-sim-mrna]', point?.mRNA_nM ?? point?.mRNA, 1);
      writeMetric('[data-live-sim-protein]', point?.protein_nM ?? point?.protein, 1);
      writeMetric('[data-live-sim-signal]', point?.fluorescence, 0);
      if (captionEl) {
        captionEl.textContent = state.model
          ? `ODE derivada del diseño · k_txn ${state.model.k_txn} · k_tln ${state.model.k_tln} · velocidad ${state.speed}×`
          : 'Modelo ODE agregado derivado de promotores, RBS, regulación, host y carga del diseño.';
      }
    }

    _emitLiveSimulationEvent() {
      const state = this.getLiveSimulationState();
      window.dispatchEvent(new CustomEvent('circuit-canvas-simulation', { detail: state }));
    }

    _emitSharedSimulationState() {
      const point = this.liveSimulationState.currentPoint;
      if (!point) return;
      const mRNA = Math.max(0, Number(point.mRNA_nM ?? point.mRNA ?? 0));
      const protein = Math.max(0, Number(point.protein_nM ?? point.protein ?? 0));
      const speciesIds = ['mRNA', 'protein', 'proteinMature'];
      const concentrations = [mRNA, protein, Math.max(0, Number(point.mature_nM ?? point.proteinMature ?? protein))];
      this.parts.forEach(part => {
        const isCoding = this._matchesSemanticType(part, ['cds', 'enzyme', 'reporter', 'sgrna']);
        speciesIds.push(String(part.name || `part_${part.id}`));
        concentrations.push(isCoding ? protein : mRNA);
      });
      window.dispatchEvent(new CustomEvent('simulation-state-update', {
        detail: {
          speciesIds,
          concentrations,
          time: Number(point.t || 0),
          source: 'circuit-canvas',
          playing: Boolean(this.liveSimulationState.playing),
        },
      }));
    }

    _buildRuntimeSimulationModel(activeHost, analytics) {
      const promoters = this.parts.filter(part => this._isSemanticType(part, 'promoter'));
      const rbsParts = this.parts.filter(part => this._isSemanticType(part, 'rbs'));
      const degronCount = this.parts.filter(part => part.type === 'degron').length;
      const activationCount = this.connections.filter(conn => conn.type === 'activation').length;
      const repressionCount = this.connections.filter(conn => conn.type === 'repression').length;
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const strengthToNumber = (value, fallback) => {
        const normalized = String(value ?? '').trim().toLowerCase();
        const direct = Number.parseFloat(normalized);
        if (Number.isFinite(direct)) return direct;
        if (normalized.includes('high') || normalized.includes('strong')) return 1.1;
        if (normalized.includes('low') || normalized.includes('weak')) return 0.35;
        if (normalized.includes('induc')) return 0.8;
        if (normalized.includes('medium') || normalized.includes('standard') || normalized.includes('balanced')) return 0.65;
        return fallback;
      };
      const promoterStrength = promoters.length
        ? promoters.reduce((sum, part) => sum + strengthToNumber(part.properties?.strength, 0.75), 0) / promoters.length
        : 0.5;
      const rbsStrength = rbsParts.length
        ? rbsParts.reduce((sum, part) => sum + strengthToNumber(part.properties?.strength, 0.7), 0) / rbsParts.length
        : 0.55;
      const hostDecay = {
        gram_neg: { mrna: 0.018, protein: 0.0022, molToNM: 22 },
        gram_pos: { mrna: 0.016, protein: 0.0028, molToNM: 18 },
        yeast: { mrna: 0.012, protein: 0.0018, molToNM: 10 },
        mammalian: { mrna: 0.008, protein: 0.0012, molToNM: 6 },
      }[hostProfile.hostClass] || { mrna: 0.018, protein: 0.0022, molToNM: 20 };
      const kTxn = Math.max(0.01, Math.min(0.25, 0.025 + promoterStrength * 0.08 + activationCount * 0.012 - repressionCount * 0.009));
      const kTln = Math.max(0.03, Math.min(0.4, 0.05 + rbsStrength * 0.16 + analytics.codingCount * 0.008));
      const dMrna = Math.max(0.005, Math.min(0.08, hostDecay.mrna + analytics.burdenScore * 0.00045));
      const dProtein = Math.max(0.0008, Math.min(0.08, hostDecay.protein + degronCount * 0.012 + (analytics.maxBsl >= 2 ? 0.001 : 0)));
      const kMat = analytics.reporterCount > 0 ? 0.018 + Math.min(analytics.reporterCount, 2) * 0.005 : 0.006;
      return {
        k_txn: Number(kTxn.toFixed(4)),
        k_tln: Number(kTln.toFixed(4)),
        d_mRNA: Number(dMrna.toFixed(4)),
        d_protein: Number(dProtein.toFixed(4)),
        k_mat: Number(kMat.toFixed(4)),
        molToNM: hostDecay.molToNM,
        flPerNM: analytics.reporterCount > 0 ? 7.5 + analytics.reporterCount * 1.5 : 1.2,
      };
    }

    _summarizeRuntimeSimulationResult(kind, result) {
      const trajectory = Array.isArray(result?.trajectory) ? result.trajectory : [];
      if (!trajectory.length) {
        return {
          backend: result?.backend || 'unknown',
          elapsedMs: result?.elapsedMs || 0,
          peakProtein: 0,
          endpointProtein: 0,
          peakFluorescence: 0,
          endpointFluorescence: 0,
          halfTime: null,
          noiseCv: null,
          checkpoints: [],
          message: result?.message || 'Sin trayectoria retornada.',
          kind,
        };
      }
      const endpoint = trajectory[trajectory.length - 1];
      const peakProtein = trajectory.reduce((max, point) => Math.max(max, Number(point.protein_nM || 0)), 0);
      const peakFluorescence = trajectory.reduce((max, point) => Math.max(max, Number(point.fluorescence || 0)), 0);
      const halfTarget = peakProtein / 2;
      const halfPoint = trajectory.find(point => Number(point.protein_nM || 0) >= halfTarget) || null;
      let noiseCv = null;
      if (kind === 'ssa' && result?.summary?.protein_nM_mean?.length && result?.summary?.protein_nM_std?.length) {
        const lastMean = Number(result.summary.protein_nM_mean[result.summary.protein_nM_mean.length - 1] || 0);
        const lastStd = Number(result.summary.protein_nM_std[result.summary.protein_nM_std.length - 1] || 0);
        noiseCv = lastMean > 0 ? Number((lastStd / lastMean).toFixed(3)) : null;
      }
      const checkpoints = [trajectory[0], trajectory[Math.floor(trajectory.length / 2)], endpoint]
        .filter(Boolean)
        .map(point => ({
          t: Number(point.t || 0),
          protein: Number(point.protein_nM || 0),
          fluorescence: Number(point.fluorescence || 0),
        }));
      return {
        backend: result?.backend || 'unknown',
        elapsedMs: Number(result?.elapsedMs || 0),
        peakProtein: Number(peakProtein.toFixed(1)),
        endpointProtein: Number((endpoint.protein_nM || 0).toFixed(1)),
        peakFluorescence: Number(peakFluorescence.toFixed(1)),
        endpointFluorescence: Number((endpoint.fluorescence || 0).toFixed(1)),
        halfTime: halfPoint ? Number((halfPoint.t || 0).toFixed(1)) : null,
        noiseCv,
        checkpoints,
        message: result?.message || '',
        kind,
      };
    }

    async _runRuntimeSimulation(kind) {
      const runtime = window.SimulationRuntime;
      if (!runtime || (kind === 'ssa' ? !runtime.runSSA : !runtime.runODE)) {
        this.runtimeSimulationState = {
          status: 'error',
          kind,
          summary: null,
          model: null,
          error: 'SimulationRuntime no está disponible en esta sesión.',
          startedAt: '',
          completedAt: '',
        };
        this._updateWorkbench();
        return;
      }
      if (this.runtimeSimulationState.status === 'loading') return;

      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const model = this._buildRuntimeSimulationModel(activeHost, analytics);
      this.runtimeSimulationState = {
        status: 'loading',
        kind,
        summary: null,
        model,
        error: '',
        startedAt: new Date().toISOString(),
        completedAt: '',
      };
      this._updateWorkbench();

      try {
        const tMax = activeHost === 'HEK293' || activeHost === 'CHO' ? 720 : 360;
        const result = kind === 'ssa'
          ? await runtime.runSSA(model, {
              tMax,
              nReplicas: Math.max(8, Math.min(32, (analytics.tuCount || 1) * 8)),
              maxEvents: 30000,
              sampleEvery: 2,
            })
          : await runtime.runODE(model, { tMax, dt: 0.5 });
        const summary = this._summarizeRuntimeSimulationResult(kind, result);
        this._adoptLiveSimulationResult(kind, result, model);
        this.runtimeSimulationState = {
          status: 'ready',
          kind,
          summary,
          model,
          error: '',
          startedAt: this.runtimeSimulationState.startedAt,
          completedAt: new Date().toISOString(),
        };
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`Simulación ${kind.toUpperCase()} completada en ${summary.backend}.`, 'success');
        }
      } catch (error) {
        this.runtimeSimulationState = {
          status: 'error',
          kind,
          summary: null,
          model,
          error: error?.message || 'Error ejecutando simulación.',
          startedAt: this.runtimeSimulationState.startedAt,
          completedAt: '',
        };
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`Error en simulación ${kind.toUpperCase()}: ${error?.message || error}`, 'error');
        }
      }

      this._updateWorkbench();
    }

    async _openLabNotebook() {
      const notebook = window.LabNotebookEngine;
      if (!notebook) {
        if (typeof window._synbioLog === 'function') {
          window._synbioLog('Lab Notebook no está disponible en esta sesión.', 'warning');
        }
        return;
      }
      try {
        if (typeof notebook.show === 'function') await notebook.show();
        else if (typeof notebook.toggle === 'function') notebook.toggle();
      } catch (error) {
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`No se pudo abrir Lab Notebook: ${error?.message || error}`, 'error');
        }
      }
    }

    _buildExperimentPacketSummary(protocol, plan, assembly) {
      return {
        host: plan.assay.host,
        readout: plan.readout,
        controls: plan.controls.length,
        timelineSteps: plan.timeline.length,
        fragmentCount: assembly.fragmentCards.length,
        dominantMethod: assembly.dominantMethod,
        constructKb: Number((assembly.constructBp / 1000).toFixed(1)),
        taskCount: Array.isArray(protocol.tasks) ? protocol.tasks.length : 0,
      };
    }

    async _createExperimentPacket() {
      if (this.experimentPacketState.status === 'loading') return;
      if (!this.parts.length) {
        this.experimentPacketState = {
          status: 'error',
          protocolId: '',
          title: '',
          createdAt: '',
          summary: null,
          error: 'No hay diseño activo en el canvas para generar un packet experimental.',
        };
        this._updateWorkbench();
        return;
      }

      const notebook = window.LabNotebookEngine;
      if (!notebook?.createProtocol || !notebook?.saveProtocol) {
        this.experimentPacketState = {
          status: 'error',
          protocolId: '',
          title: '',
          createdAt: '',
          summary: null,
          error: 'Lab Notebook Engine no expone createProtocol/saveProtocol en esta sesión.',
        };
        this._updateWorkbench();
        return;
      }

      this.experimentPacketState = {
        status: 'loading',
        protocolId: '',
        title: '',
        createdAt: '',
        summary: null,
        error: '',
      };
      this._updateWorkbench();

      try {
        const analytics = this._computeCircuitAnalytics();
        const activeHost = this._resolveActiveHost(analytics);
        const plan = this._computeExperimentPlan(activeHost, analytics);
        const assembly = this._computeAssemblyPlan(activeHost, analytics);
        const designName = this._suggestDesignName();
        const protocol = notebook.createProtocol(`Experiment Packet · ${designName}`);
        const updateSection = (type, content) => {
          const section = protocol.sections.find(entry => entry.type === type);
          if (!section) return;
          section.content = content;
          section.updated_at = new Date().toISOString();
        };
        const fragmentList = assembly.fragmentCards.length
          ? assembly.fragmentCards.map(fragment => `- ${fragment.name}: ${fragment.bp} bp · ${fragment.preferredMethod} · ${fragment.parts.map(part => part.name).join(', ')}`).join('\n')
          : '- No se definieron fragmentos de assembly para el diseño actual.';
        const controlsList = plan.controls.map(item => `- ${item}`).join('\n');
        const timelineList = plan.timeline.map((item, index) => `${index + 1}. ${item}`).join('\n');
        const materials = [
          `- Host objetivo: ${plan.assay.host}`,
          `- Medio base: ${plan.assay.media}`,
          `- Formato experimental: ${plan.assay.format}`,
          `- Réplicas: ${plan.assay.replicates}`,
          `- Método dominante de montaje: ${assembly.dominantMethod}`,
          `- Controles: ${plan.controls.length}`,
          fragmentList,
        ].join('\n');
        const procedure = [
          `1. Preparar cultivo/transfección en ${plan.assay.host} usando ${plan.assay.media}.`,
          `2. Montar el constructo con estrategia ${assembly.dominantMethod} y validar ${assembly.fragmentCards.length || 1} bloque(s) previos.`,
          `3. Ejecutar screening en ${plan.assay.format} con ${plan.assay.replicates}.`,
          `4. Capturar readout principal: ${plan.readout}.`,
          '5. Registrar desvíos, viabilidad y burden antes de decidir siguiente iteración.',
          '',
          'Cronograma base:',
          timelineList,
        ].join('\n');
        const observations = [
          'Checklist de controles:',
          controlsList,
          '',
          'Notas operativas:',
          `- Circuito ${plan.hasInducible ? 'inducible, incluir curva dosis-respuesta y baseline sin inductor.' : 'constitutivo, priorizar estabilidad temporal y normalización por biomasa.'}`,
          `- Burden ${plan.hasGrowthImpact ? 'alto o potencialmente limitante, medir viabilidad y tasa de crecimiento como endpoint crítico.' : 'moderado, registrar crecimiento como control de rutina.'}`,
        ].join('\n');
        const results = [
          `- Readout primario: ${plan.readout}`,
          `- Construct size: ${(assembly.constructBp / 1000).toFixed(1)} kb`,
          `- Feasibility score: ${assembly.feasibilityScore}/100`,
          `- Observability score: ${analytics.observability}/100`,
        ].join('\n');
        const analysis = [
          'Riesgos a revisar:',
          ...(assembly.riskPoints.length
            ? assembly.riskPoints.map(risk => `- [${risk.severity}] ${risk.title}: ${risk.detail}`)
            : ['- Sin flags globales críticos según heurística local.']),
          '',
          'Decision gates:',
          '- Continuar a caracterización si el control positivo separa claramente del vacío.',
          '- Replantear arquitectura si burden o viabilidad comprometen la señal.',
          '- Pasar a primers/restriction map si assembly requiere cierre fino de junctions.',
        ].join('\n');
        const references = [
          '- Protocol Generator interno de SynBio Studio',
          '- Primer Designer interno para overhangs/primers de validación',
          '- Lab Notebook integrado para trazabilidad de ejecución y resultados',
        ].join('\n');

        updateSection('objective', `Construir y ejecutar un experimento reproducible para ${designName} en ${plan.assay.host}, con salida ${plan.readout.toLowerCase()} y criterios explícitos de control, viabilidad y decisión.`);
        updateSection('materials', materials);
        updateSection('procedure', procedure);
        updateSection('observations', observations);
        updateSection('results', results);
        updateSection('analysis', analysis);
        updateSection('safety', `BSL objetivo: ${analytics.maxBsl}. Mantener registro de burden/viabilidad${plan.hasGrowthImpact ? ' como punto de liberación obligatorio' : ''} y revisar controles negativos antes de repetir el montaje.`);
        updateSection('references', references);

        protocol.metadata.organism = activeHost;
        protocol.metadata.biosafety_level = analytics.maxBsl;
        protocol.metadata.plasmids = [designName];
        protocol.metadata.strains = [plan.assay.host];
        protocol.metadata.tags = ['experiment-packet', assembly.dominantMethod.toLowerCase(), activeHost, plan.hasInducible ? 'inducible' : 'constitutive'];
        protocol.tasks = [
          {
            id: `task_${Date.now()}_controls`,
            protocolId: protocol.id,
            title: 'Preparar controles y condiciones',
            description: 'Montar vacío, positivo y control de crecimiento antes de iniciar screening.',
            assignee: null,
            reporter: { siteId: protocol.author.siteId, name: protocol.author.name },
            status: 'pending',
            priority: 'high',
            due_date: null,
            section_ref: 'observations',
            experiment_link: protocol.id,
            created_at: new Date().toISOString(),
            completed_at: null,
            comments: [],
          },
          {
            id: `task_${Date.now()}_screen`,
            protocolId: protocol.id,
            title: 'Ejecutar screening y captura de readout',
            description: `Correr ${plan.assay.format} y registrar ${plan.readout.toLowerCase()} con normalización adecuada.`,
            assignee: null,
            reporter: { siteId: protocol.author.siteId, name: protocol.author.name },
            status: 'pending',
            priority: 'high',
            due_date: null,
            section_ref: 'procedure',
            experiment_link: protocol.id,
            created_at: new Date().toISOString(),
            completed_at: null,
            comments: [],
          },
          {
            id: `task_${Date.now()}_review`,
            protocolId: protocol.id,
            title: 'Revisar resultados y decidir siguiente iteración',
            description: 'Comparar señal, viabilidad y burden contra el gate de decisión definido.',
            assignee: null,
            reporter: { siteId: protocol.author.siteId, name: protocol.author.name },
            status: 'pending',
            priority: 'medium',
            due_date: null,
            section_ref: 'analysis',
            experiment_link: protocol.id,
            created_at: new Date().toISOString(),
            completed_at: null,
            comments: [],
          },
        ];

        if (protocol.notebook?.cells && Array.isArray(protocol.notebook.cells)) {
          protocol.notebook.cells.push({
            id: `nb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: 'markdown',
            title: 'Experiment Packet Checklist',
            source: [
              `# ${protocol.title}`,
              '',
              '## Controles',
              ...plan.controls.map(item => `- ${item}`),
              '',
              '## Timeline',
              ...plan.timeline.map(item => `- ${item}`),
              '',
              '## Fragmentos a validar',
              ...assembly.fragmentCards.map(fragment => `- ${fragment.name}: ${fragment.preferredMethod} · ${fragment.bp} bp`),
            ].join('\n'),
            output: null,
            executionCount: null,
            updated_at: new Date().toISOString(),
          });
        }

        await notebook.saveProtocol(protocol);
        if (typeof notebook.show === 'function') await notebook.show();

        this.experimentPacketState = {
          status: 'ready',
          protocolId: protocol.id,
          title: protocol.title,
          createdAt: new Date().toISOString(),
          summary: this._buildExperimentPacketSummary(protocol, plan, assembly),
          error: '',
        };
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`Packet experimental guardado en Lab Notebook: ${protocol.title}`, 'success');
        }
      } catch (error) {
        this.experimentPacketState = {
          status: 'error',
          protocolId: '',
          title: '',
          createdAt: '',
          summary: null,
          error: error?.message || 'No se pudo generar el packet experimental.',
        };
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`Error generando packet experimental: ${error?.message || error}`, 'error');
        }
      }

      this._updateWorkbench();
    }

    _applyVariantTransform(variantKey, activeHost, analytics) {
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const design = this._cloneDesignState();
      const profile = VARIANT_PROFILES[variantKey] || VARIANT_PROFILES.low_burden;
      const promoterPreset = this._selectPromoterPreset(hostProfile.hostClass, variantKey);
      const notes = [];
      const codingParts = design.parts.filter(part => this._matchesSemanticType(part, ['cds', 'enzyme', 'reporter']));
      const promoterParts = design.parts.filter(part => this._isSemanticType(part, 'promoter'));
      const rbsParts = design.parts.filter(part => this._isSemanticType(part, 'rbs'));
      const originPart = design.parts.find(part => this._isSemanticType(part, 'origin'));
      const hasInsulator = design.parts.some(part => this._isSemanticType(part, 'insulator'));
      const hasOperator = design.parts.some(part => this._matchesSemanticType(part, ['operator', 'riboswitch']));

      promoterParts.forEach(part => {
        Object.assign(part.properties, promoterPreset);
        if (promoterPreset.registry) {
          part.properties.registry = promoterPreset.registry;
        }
      });

      if (variantKey === 'low_burden') {
        rbsParts.forEach(part => Object.assign(part.properties, { registry: 'BBa_B0032', strength: '0.45' }));
        codingParts.forEach(part => { part.properties.codonOptimized = false; });
        if (!hasInsulator) {
          this._appendDesignPart(design, 'insulator', 'RiboJ_buffer', { registry: 'RiboJ', type: 'insulated' }, 'variant:low_burden');
          notes.push('Añade insulación ribozímica para amortiguar carga contextual.');
        }
        if (!design.parts.some(part => part.type === 'degron') && codingParts.length) {
          this._appendDesignPart(design, 'degron', 'LVA_load', { registry: 'LVA', halfLife: 'short' }, 'variant:low_burden');
          notes.push('Introduce degron para recortar acumulación de proteína.');
        }
        notes.push('Promotores y RBS rebajados para minimizar burden y leakiness.');
      } else if (variantKey === 'high_expression') {
        rbsParts.forEach(part => Object.assign(part.properties, { registry: 'BBa_B0034', strength: '1.0' }));
        codingParts.forEach(part => { part.properties.codonOptimized = true; });
        if (!design.parts.some(part => this._isSemanticType(part, 'terminator'))) {
          this._appendDesignPart(design, 'terminator', 'B0015_output', { registry: 'BBa_B0015', efficiency: '98.4%' }, 'variant:high_expression');
          notes.push('Se fuerza terminación fuerte para mantener throughput entre módulos.');
        }
        notes.push('Backbone y cassette orientados a maximizar output medible.');
      } else if (variantKey === 'inducible') {
        rbsParts.forEach(part => Object.assign(part.properties, { strength: '0.7', registry: part.properties?.registry || 'BBa_B0032' }));
        if (!hasOperator) {
          const operator = this._appendDesignPart(design, 'operator', 'Inducible_gate', {
            registry: promoterPreset.registry === 'pGAL1' ? 'Gal4_gate' : promoterPreset.registry === 'TRE3G' ? 'TetO' : 'AraC_gate',
            repressor: promoterPreset.registry === 'pGAL1' ? 'Gal80' : promoterPreset.registry === 'TRE3G' ? 'TetR/rtTA' : 'AraC',
            type: 'inducible',
          }, 'variant:inducible');
          const targetPromoter = design.parts.find(part => this._isSemanticType(part, 'promoter'));
          if (targetPromoter) {
            design.connections.push({
              from: operator.id,
              to: targetPromoter.id,
              type: 'repression',
              label: CONNECTION_TYPES.repression.glyph,
            });
          }
          notes.push('Se añade puerta regulatoria para control de inducción explícito.');
        }
        notes.push(`Promotores movidos a régimen inducible con ${promoterPreset.inducer || 'inductor específico'}.`);
      } else if (variantKey === 'safer') {
        rbsParts.forEach(part => Object.assign(part.properties, { registry: 'BBa_B0032', strength: '0.4' }));
        codingParts.forEach(part => {
          part.properties.containment = 'reduced-dose';
          part.properties.expressionCap = 'conservative';
        });
        if (!hasInsulator) {
          this._appendDesignPart(design, 'insulator', 'Safety_insulator', { registry: 'RiboJ', type: 'isolation' }, 'variant:safer');
        }
        if (!design.parts.some(part => this._isSemanticType(part, 'terminator'))) {
          this._appendDesignPart(design, 'terminator', 'Safety_term', { registry: 'BBa_B0015', efficiency: '98.4%' }, 'variant:safer');
        }
        notes.push('Arquitectura contenida con baja copia, insulación y cap de expresión.');
      }

      if (originPart) {
        this._applyOriginPreset(originPart, hostProfile.hostClass, variantKey, design);
      }

      this._reflowDesignParts(design);
      const nextAnalytics = this._computeCircuitAnalytics({
        parts: design.parts,
        connections: design.connections,
      });
      const hostFit = this._computeHostFitScore(activeHost, design);
      const deltaBurden = nextAnalytics.burdenScore - analytics.burdenScore;
      const deltaSignal = nextAnalytics.observability - analytics.observability;
      return {
        key: variantKey,
        label: profile.label,
        description: profile.description,
        tone: profile.tone,
        notes,
        design,
        analytics: nextAnalytics,
        hostFit,
        deltaBurden,
        deltaSignal,
      };
    }

    _generateAutomaticVariants(activeHost, analytics) {
      if (!this.parts.length) return [];
      return Object.keys(VARIANT_PROFILES).map(key => this._applyVariantTransform(key, activeHost, analytics));
    }

    _applyVariantByIndex(index) {
      const candidate = this.variantCache[index];
      if (!candidate?.design) return;
      this._replaceDesignState(candidate.design, `variante ${candidate.label}`);
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Variante aplicada: ${candidate.label}`, 'success');
      }
    }

    _replaceDesignState(designState, sourceLabel) {
      if (!designState) return;
      this._saveUndo();
      const snapshot = this._cloneDesignState(designState);
      this.parts = snapshot.parts || [];
      this.connections = snapshot.connections || [];
      this.nextId = Math.max(0, ...this.parts.map(part => part.id || 0)) + 1;
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this._refreshOperationalState();
      this._showPropsEmpty();
      this._updateInfo();
      this._fitView();
      this._render();
      this._emitChange();
      if (sourceLabel && typeof window._synbioLog === 'function') {
        window._synbioLog(`Diseño cargado desde ${sourceLabel}`, 'info');
      }
    }

    _computeAssemblyPlan(activeHost, analytics, designState) {
      const state = designState || { parts: this.parts, connections: this.connections };
      const parts = state.parts || [];
      const connections = state.connections || [];
      const transcriptionUnits = state.transcriptionUnits || this._detectTranscriptionUnitsForParts(parts);
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const sorted = [...parts].sort((a, b) => a.x - b.x);
      const originCount = parts.filter(part => this._isSemanticType(part, 'origin')).length;
      const markerCount = parts.filter(part => this._isSemanticType(part, 'selection_marker')).length;
      const constructBp = this._estimateConstructSizeBp(state);
      const transformLimit = Math.max(...Object.values(hostProfile.transform || {}).map(entry => entry.maxKb || 0));

      const fragmentGroups = transcriptionUnits.tus?.length
        ? transcriptionUnits.tus.map(tu => ({ parts: (tu.parts || []).map(part => part._ref || parts.find(candidate => candidate.name === part.name)).filter(Boolean) }))
        : sorted.reduce((acc, part, index) => {
          const bucket = Math.floor(index / 4);
          acc[bucket] = acc[bucket] || { parts: [] };
          acc[bucket].parts.push(part);
          return acc;
        }, []).filter(Boolean);

      const fragmentCards = fragmentGroups.map((group, index) => {
        const fragmentBp = group.parts.reduce((sum, part) => sum + this._estimatePartLengthBp(part), 0);
        const preferredMethod = fragmentBp <= 2200 && group.parts.length <= 6 ? 'Golden Gate' : fragmentBp <= 6000 ? 'Gibson' : 'Jerárquico';
        const overlaps = preferredMethod === 'Golden Gate'
          ? `${Math.max(1, group.parts.length - 1)} overhangs ortogonales de 4 bp`
          : `${Math.max(1, group.parts.length - 1)} overlaps homólogos de 24-32 bp`;
        const risks = [];
        if (fragmentBp > 3000 && preferredMethod === 'Golden Gate') risks.push('Fragmento largo para Golden Gate en una sola ronda.');
        if (group.parts.filter(part => this._matchesSemanticType(part, ['promoter', 'operator', 'riboswitch'])).length >= 3) risks.push('Alta densidad regulatoria; vigilar recombinación y leakiness.');
        if (group.parts.some(part => this._estimatePartLengthBp(part) >= 1500)) risks.push('Existe un bloque largo que puede penalizar PCR o síntesis.');
        if (group.parts.some((part, partIndex) => this._isSemanticType(part, 'cds') && !group.parts.slice(partIndex + 1).some(candidate => this._isSemanticType(candidate, 'terminator')))) risks.push('Hay CDS sin terminador aguas abajo dentro del fragmento.');
        return {
          name: `Fragmento ${index + 1}`,
          parts: group.parts,
          bp: fragmentBp,
          preferredMethod,
          overlaps,
          risks,
        };
      });

      const junctions = [];
      for (let index = 0; index < sorted.length - 1; index += 1) {
        const left = sorted[index];
        const right = sorted[index + 1];
        const leftType = this._semanticType(left);
        const rightType = this._semanticType(right);
        const repeatedFamily = leftType === rightType;
        const needsBuffer = ['cds', 'enzyme', 'reporter'].includes(leftType) && ['promoter', 'operator'].includes(rightType);
        const highGc = [left, right].some(part => Number(part.properties?.gcContent || 0) >= 65);
        const riskLevel = repeatedFamily || highGc ? 'high' : needsBuffer ? 'medium' : 'low';
        junctions.push({
          left,
          right,
          strategy: repeatedFamily ? 'Gibson con overlaps largos y control de repetidos' : 'Golden Gate con overhang ortogonal',
          overlap: repeatedFamily ? '28-34 bp' : '4 bp',
          riskLevel,
          reason: repeatedFamily
            ? 'Repetición local que puede favorecer recombinación o mis-assemblies.'
            : highGc
              ? 'Junción con bloque de GC elevado; revisar Tm y secondary structure.'
              : needsBuffer
                ? 'Cambio brusco de lógica a expresión; valorar scar/linker o insulador.'
                : 'Junción estándar con riesgo bajo en contexto local.',
        });
      }

      const riskPoints = [];
      if ((constructBp / 1000) > transformLimit) riskPoints.push({ severity: 'error', title: 'Construct por encima de la ventana del host', detail: `El tamaño estimado ${(constructBp / 1000).toFixed(1)} kb supera la ventana práctica de ${transformLimit} kb para ${hostProfile.label}.` });
      if (originCount > 1) riskPoints.push({ severity: 'warning', title: 'Múltiples origins', detail: 'Más de un origin complica estabilidad e interpretación del backbone.' });
      if (markerCount > 1) riskPoints.push({ severity: 'warning', title: 'Múltiples marcadores', detail: 'Puede introducir presión selectiva redundante o ambigua.' });
      if (analytics.orphanCount > 0) riskPoints.push({ severity: 'warning', title: 'Partes huérfanas', detail: 'Hay elementos fuera de una TU clara; separa módulos o reordena antes del build.' });
      if (connections.length >= Math.max(3, parts.length / 3)) riskPoints.push({ severity: 'info', title: 'Lógica regulatoria densa', detail: 'La densidad de conexiones justifica validación por submódulos antes del ensamblaje final.' });

      const dominantMethod = fragmentCards.every(fragment => fragment.preferredMethod === 'Golden Gate')
        ? 'Golden Gate modular'
        : fragmentCards.every(fragment => fragment.preferredMethod === 'Gibson')
          ? 'Gibson ensamblando por fragmentos largos'
          : 'Estrategia híbrida: Golden Gate para submódulos y Gibson para cierre final';
      const feasibilityScore = Math.max(0, Math.min(100,
        92
        - Math.max(0, (constructBp / 1000 - transformLimit) * 6)
        - riskPoints.length * 8
        - fragmentCards.reduce((sum, fragment) => sum + fragment.risks.length * 4, 0)
      ));

      return {
        constructBp,
        dominantMethod,
        fragmentCards,
        junctions,
        riskPoints,
        feasibilityScore,
      };
    }

    _scoreDesignCandidate(label, designState, activeHost) {
      const analytics = this._computeCircuitAnalytics(designState);
      const assembly = this._computeAssemblyPlan(activeHost, analytics, designState);
      const hostFit = this._computeHostFitScore(activeHost, designState);
      const signalScore = Math.round((analytics.observability * 0.55) + (analytics.controllability * 0.45));
      const buildability = Math.round((analytics.plasmidReadiness * 0.3) + (assembly.feasibilityScore * 0.45) + (hostFit * 0.25));
      const safetyScore = Math.max(0, Math.min(100,
        100 - ((analytics.maxBsl - 1) * 18) - (analytics.burdenScore * 0.35) + (designState.parts.some(part => this._isSemanticType(part, 'insulator')) ? 8 : 0)
      ));
      const overall = Math.round((signalScore * 0.34) + (buildability * 0.38) + (safetyScore * 0.28));
      const reasons = [];
      if (buildability >= 75) reasons.push('ensamblaje favorable');
      if (signalScore >= 70) reasons.push('buena señal esperada');
      if (safetyScore >= 70) reasons.push('perfil operativo contenido');
      if (!reasons.length) reasons.push('requiere iteración antes de construir');
      return {
        label,
        analytics,
        assembly,
        hostFit,
        signalScore,
        buildability,
        safetyScore,
        overall,
        reasons,
      };
    }

    _applyComparisonCandidate(key) {
      if (!key) return;
      if (key === 'current') {
        this._fitView();
        this._render();
        return;
      }
      const savedMatch = String(key).match(/^saved:(.+)$/);
      if (savedMatch) {
        const entry = this.savedDesigns.find(candidate => candidate.id === savedMatch[1]);
        if (entry?.design) {
          this._replaceDesignState(entry.design, `diseño guardado ${entry.name}`);
        }
        return;
      }
      const match = String(key).match(/^variant:(\d+)$/);
      if (!match) return;
      this._applyVariantByIndex(Number(match[1]));
    }

    _recommendCatalogPicks(activeHost, analytics) {
      const data = window.SynBioData;
      if (!data?.getPartDecisionCatalog || !data?.scorePartDecision) return [];
      const catalog = data.getPartDecisionCatalog();
      const burden = analytics.burdenScore >= 70 ? 'low' : analytics.burdenScore >= 45 ? 'medium' : 'balanced';
      const biosafety = `bsl-${analytics.maxBsl}`;
      const baseQuery = {
        host: activeHost,
        biosafety,
        burden,
        risk: analytics.maxBsl >= 3 ? 'medium' : 'high',
        evidence: 'medium',
      };
      const specs = [
        { key: 'Promotor recomendado', predicate: part => part.type === 'Promoter', query: { ...baseQuery, function: 'constitutive-expression', dynamics: this.connections.length ? 'inducible' : 'stable' } },
        { key: 'RBS recomendado', predicate: part => part.type === 'RBS', query: { ...baseQuery, function: 'translation-tuning', strength: 'balanced' } },
        { key: 'Terminador recomendado', predicate: part => part.type === 'Terminator', query: { ...baseQuery, function: 'termination-insulation' } },
        { key: 'Origin recomendado', predicate: part => part.type === 'Origin', query: { ...baseQuery, function: 'copy-number-control', burden } },
        { key: 'Marcador recomendado', predicate: part => part.type === 'Resistance', query: { ...baseQuery } },
        { key: 'Reporter recomendado', predicate: part => part.type === 'CDS' && (part.functionTags || []).includes('reporting'), query: { ...baseQuery, function: 'reporting' } },
      ];
      return specs.map(spec => {
        const top = catalog
          .filter(spec.predicate)
          .map(part => ({ part, ...data.scorePartDecision(part, spec.query) }))
          .filter(entry => entry.matched)
          .sort((a, b) => b.score - a.score)[0];
        if (!top) return null;
        return {
          label: spec.key,
          score: top.score,
          reasons: top.reasons || [],
          part: top.part,
        };
      }).filter(Boolean);
    }

    _computeSimulationPreview(analytics) {
      const tuList = (this.transcriptionUnits?.tus || []).map((tu, index) => {
        const names = (tu.parts || []).map(part => part.name);
        const refs = names.map(name => this.parts.find(candidate => candidate.name === name)).filter(Boolean);
        const promoterCount = refs.filter(part => this._isSemanticType(part, 'promoter')).length;
        const rbsCount = refs.filter(part => this._isSemanticType(part, 'rbs')).length;
        const coding = refs.filter(part => this._matchesSemanticType(part, ['cds', 'enzyme', 'reporter', 'sgrna'])).length;
        const terminators = refs.filter(part => this._isSemanticType(part, 'terminator')).length;
        const repressorsIn = this.connections.filter(conn => {
          const target = refs.find(part => part.id === conn.to);
          return !!target && conn.type === 'repression';
        }).length;
        const activatorsIn = this.connections.filter(conn => {
          const target = refs.find(part => part.id === conn.to);
          return !!target && conn.type === 'activation';
        }).length;
        const outputScore = Math.max(0, Math.min(100, promoterCount * 28 + rbsCount * 18 + coding * 16 + activatorsIn * 8 - repressorsIn * 10 - Math.max(0, coding - terminators) * 4));
        const leakageScore = Math.max(0, Math.min(100, promoterCount * 20 - terminators * 10 + (refs.some(part => this._isSemanticType(part, 'operator')) ? -12 : 8)));
        const tunability = Math.max(0, Math.min(100, refs.filter(part => this._matchesSemanticType(part, ['operator', 'riboswitch', 'promoter', 'sgrna'])).length * 18 + this.connections.length * 4));
        const response = refs.some(part => this._matchesSemanticType(part, ['reporter', 'sgrna'])) ? 'medible rápido' : refs.some(part => this._isSemanticType(part, 'enzyme')) ? 'metabólico / más lento' : 'indeterminado';
        return {
          index: index + 1,
          name: tu.name || `TU ${index + 1}`,
          outputScore,
          leakageScore,
          tunability,
          response,
          parts: refs,
        };
      });

      const globalRisk = analytics.burdenScore >= 70 ? 'alto burden' : analytics.maxBsl >= 2 ? 'restricción de bioseguridad' : analytics.observability < 30 ? 'baja observabilidad' : 'sin flags mayores';
      const verdict = tuList.length
        ? tuList.every(tu => tu.outputScore >= 55 && tu.leakageScore <= 45)
          ? 'El circuito parece razonablemente expresable para un primer screening.'
          : 'Conviene ajustar promotores, terminadores o reporter antes de pasar a caracterización intensiva.'
        : 'No hay suficientes unidades transcripcionales para predecir comportamiento.';

      return {
        tuList,
        globalRisk,
        verdict,
      };
    }

    _computeExperimentPlan(activeHost, analytics) {
      const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
      const hasReporter = analytics.reporterCount > 0;
      const hasInducible = this.parts.some(part => {
        const text = `${part.name} ${part.properties?.registry || ''}`.toLowerCase();
        return this._isSemanticType(part, 'promoter') && /lac|tet|bad|lux|gal|induc|t7|pars|ara/.test(text);
      });
      const hasGrowthImpact = analytics.burdenScore >= 60 || this.parts.some(part => ['ccdB', 'toxin', 'kill_switch'].some(token => String(part.name || '').toLowerCase().includes(token)));
      const readout = hasReporter
        ? 'Fluorescencia / luminiscencia en cinética y endpoint'
        : this.parts.some(part => this._isSemanticType(part, 'enzyme'))
          ? 'Ensayo metabólico + OD600 + producto final'
          : 'qPCR / RT-qPCR o Western según la salida del circuito';
      const timeline = hasInducible
        ? ['T0: inoculación / transfección', 'T1: baseline sin inducción', 'T2: escalado de inductor en 4-6 niveles', 'T3-T6: muestreos temporales seriados', 'Endpoint: viabilidad + señal + control vacío']
        : ['T0: inoculación / transfección', 'T1: baseline de crecimiento', 'T2-T5: muestreos de señal constitutiva', 'Endpoint: señal normalizada por biomasa'];
      const controls = [
        'Vector vacío / backbone sin cassette',
        hasReporter ? 'Control positivo con reporter conocido' : 'Control positivo de expresión validada',
        hasInducible ? 'Control sin inductor' : 'Control de medio / vehículo',
        hasGrowthImpact ? 'Control de viabilidad y burden celular' : 'Control de crecimiento paralelo',
      ];
      const assay = {
        host: hostProfile.label,
        readout,
        replicates: activeHost === 'HEK293' || activeHost === 'CHO' ? '3 biológicas + 3 técnicas' : '4 biológicas + 2 técnicas',
        format: activeHost === 'HEK293' || activeHost === 'CHO' ? '24/48 wells o placas de citometría' : '96 wells para screening y 24 wells para confirmación',
        media: activeHost === 'S_cerevisiae' ? 'SC/Ura o YPD según vector' : activeHost === 'B_subtilis' ? 'LB o medio definido gram positivo' : activeHost === 'HEK293' || activeHost === 'CHO' ? 'DMEM/F12 o medio de mantenimiento específico' : 'LB/M9 según burden y objetivo experimental',
      };
      return { hasInducible, hasGrowthImpact, readout, timeline, controls, assay };
    }

    _computeContextualResources(activeHost, analytics) {
      const data = window.SynBioData || {};
      const toolbox = Array.isArray(data.toolbox) ? data.toolbox : [];
      const literature = Array.isArray(data.literature) ? data.literature : [];
      const keywords = new Set();
      if (this.parts.some(part => this._isSemanticType(part, 'reporter'))) keywords.add('report');
      if (this.parts.some(part => this._isSemanticType(part, 'sgrna'))) keywords.add('crispr');
      if (this.parts.some(part => this._isSemanticType(part, 'enzyme'))) keywords.add('metabolic');
      if (this.connections.length >= 2) keywords.add('circuit');
      if ((this.transcriptionUnits?.tus || []).length > 1) keywords.add('genetic');
      if (!keywords.size) keywords.add('synthetic');

      const tools = toolbox.flatMap(group => (group.tools || []).map(tool => ({ group: group.category, ...tool })))
        .map(tool => {
          const text = `${tool.group} ${tool.name} ${tool.desc}`.toLowerCase();
          let score = 0;
          if (/simul|ode|gillespie|growth|debug/.test(text)) score += analytics.tuCount ? 3 : 0;
          if (/plasmid|golden gate|gibson|primer|restriction/.test(text)) score += analytics.plasmidReadiness ? 3 : 1;
          if (/biosafety|scanner|classifier|kill switch|containment/.test(text)) score += analytics.maxBsl >= 2 ? 4 : 1;
          if (/report|designer|rbs|promoter|codon/.test(text)) score += analytics.codingCount ? 2 : 1;
          if (activeHost === 'HEK293' || activeHost === 'CHO') score += /protein|design|analy/.test(text) ? 1 : 0;
          return { ...tool, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 8);

      const papers = literature.flatMap(block => (block.papers || []).map(paper => ({ journal: block.journal, ...paper })))
        .map(paper => {
          const text = `${paper.title} ${paper.authors} ${paper.journal}`.toLowerCase();
          let score = 0;
          keywords.forEach(keyword => {
            if (text.includes(keyword)) score += 3;
          });
          if (analytics.reporterCount && /report|characterization|expression/.test(text)) score += 2;
          if (analytics.codingCount && /design|module|circuit/.test(text)) score += 2;
          return { ...paper, score };
        })
        .filter(paper => paper.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6);

      return { tools, papers };
    }

    _computeCircuitAnalytics(designState) {
      const parts = designState?.parts || this.parts;
      const connections = designState?.connections || this.connections;
      const transcriptionUnits = designState?.transcriptionUnits || this._detectTranscriptionUnitsForParts(parts);
      const typeCounts = {};
      const hosts = new Map();
      const evidence = new Map();
      const compatibilityTags = new Set();
      let maxBsl = 1;
      let reporterCount = 0;
      let codingCount = 0;
      let vectorCount = 0;
      let burdenRaw = 0;

      parts.forEach(part => {
        const semanticType = this._semanticType(part);
        typeCounts[semanticType] = (typeCounts[semanticType] || 0) + 1;
        const props = part.properties || {};
        maxBsl = Math.max(maxBsl, this._parseBiosafetyLevel(props.biosafetyLevel));
        if (semanticType === 'reporter') reporterCount += 1;
        if (['cds', 'enzyme', 'reporter', 'sgrna'].includes(semanticType)) codingCount += 1;
        if (['origin', 'selection_marker', 'insulator'].includes(semanticType)) vectorCount += 1;
        if (['cds', 'enzyme'].includes(semanticType)) burdenRaw += 18;
        if (semanticType === 'reporter') burdenRaw += 12;
        if (semanticType === 'promoter') burdenRaw += 5;
        if (semanticType === 'operator' || semanticType === 'riboswitch') burdenRaw += 4;
        (Array.isArray(props.hostCompatibility) ? props.hostCompatibility : []).forEach(host => {
          const key = String(host);
          hosts.set(key, (hosts.get(key) || 0) + 1);
        });
        if (props.evidenceLevel) {
          const key = String(props.evidenceLevel);
          evidence.set(key, (evidence.get(key) || 0) + 1);
        }
        (Array.isArray(props.compatibilityTags) ? props.compatibilityTags : []).forEach(tag => compatibilityTags.add(String(tag)));
      });

      const tuCount = (transcriptionUnits?.tus || []).length;
      const orphanCount = (transcriptionUnits?.orphans || []).length;
      const hasOrigin = !!typeCounts.origin;
      const hasMarker = !!typeCounts.selection_marker;
      const hasPromoter = !!typeCounts.promoter;
      const hasTerminator = !!typeCounts.terminator;
      const hostConsensus = Array.from(hosts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'No anotado';
      const evidenceTop = Array.from(evidence.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'mixed';
      const burdenScore = Math.max(0, Math.min(100, burdenRaw + connections.length * 5 + orphanCount * 8));
      const controllability = Math.max(0, Math.min(100, (typeCounts.promoter || 0) * 12 + (typeCounts.operator || 0) * 10 + connections.length * 8));
      const observability = Math.max(0, Math.min(100, reporterCount * 30 + (typeCounts.operator || 0) * 6 + (typeCounts.riboswitch || 0) * 10));
      const plasmidReadiness = [hasOrigin, hasMarker, hasPromoter, hasTerminator].filter(Boolean).length * 25;
      const assemblyStrategy = parts.length <= 6
        ? 'Golden Gate simple o Gibson de 2-3 fragmentos'
        : parts.length <= 12
          ? 'Golden Gate modular con subensambles por TU'
          : 'Ensamblaje jerárquico en dos rondas con validación intermedia';
      const fragmentCount = Math.max(1, Math.ceil(parts.length / 4));
      const tuFocusIds = (transcriptionUnits?.tus || []).map(tu => {
        const firstName = tu.parts?.[0]?.name;
        const part = parts.find(candidate => candidate.name === firstName);
        return { name: tu.name || firstName || 'TU', partId: part?.id || null, partCount: tu.parts?.length || 0 };
      });

      const recommendations = [];
      if (!hasPromoter) recommendations.push({ severity: 'error', title: 'Faltan promotores', detail: 'No hay ninguna unidad expresable. Añade al menos un promotor upstream.', actionType: 'promoter', actionLabel: 'Añadir promotor' });
      if (!hasTerminator) recommendations.push({ severity: 'warning', title: 'Faltan terminadores', detail: 'El circuito puede presentar readthrough y acoplamiento transcripcional.', actionType: 'terminator', actionLabel: 'Añadir terminador' });
      if (codingCount > 0 && !reporterCount) recommendations.push({ severity: 'info', title: 'Sin reporter de lectura', detail: 'Para caracterización experimental conviene incluir una salida medible.', actionType: 'reporter', actionLabel: 'Añadir reporter' });
      if (parts.length >= 4 && !hasOrigin) recommendations.push({ severity: 'warning', title: 'No hay backbone replicativo', detail: 'Si el objetivo es montaje plasmídico, falta un origin de replicación.', actionType: 'origin', actionLabel: 'Añadir origin' });
      if (hasOrigin && !hasMarker) recommendations.push({ severity: 'warning', title: 'Sin marcador de selección', detail: 'Un backbone con ori pero sin marcador complica selección clonal.', actionType: 'selection_marker', actionLabel: 'Añadir marcador' });
      if (orphanCount > 0) recommendations.push({ severity: 'warning', title: 'Partes huérfanas detectadas', detail: `Hay ${orphanCount} partes fuera de una TU clara; revisa orden 5'→3' o aplica autolayout.` });
      if (maxBsl >= 3) recommendations.push({ severity: 'warning', title: 'Perfil de bioseguridad elevado', detail: `Se detecta metadata de hasta BSL-${maxBsl}; conviene revisar contención, host y permisos.` });
      if (connections.length === 0 && parts.length >= 5) recommendations.push({ severity: 'info', title: 'Sin lógica regulatoria explícita', detail: 'El diseño parece lineal; añade activación o represión si esperas comportamiento dinámico.' });
      if (!typeCounts.origin && !typeCounts.selection_marker && parts.length <= 3) recommendations.push({ severity: 'info', title: 'Diseño modular temprano', detail: 'Aún parece un módulo parcial. Puedes completar un backbone o insertar un módulo rápido.', moduleId: 'plasmid_backbone', actionLabel: 'Insertar backbone' });

      return {
        typeCounts,
        tuCount,
        orphanCount,
        maxBsl,
        reporterCount,
        codingCount,
        vectorCount,
        burdenScore,
        controllability,
        observability,
        plasmidReadiness,
        hostConsensus,
        evidenceTop,
        compatibilityTags: Array.from(compatibilityTags),
        assemblyStrategy,
        fragmentCount,
        recommendations,
        tuFocusIds,
      };
    }

    _computeCanvasQualityReport(analytics, activeHost) {
      const assembly = this._computeAssemblyPlan(activeHost, analytics);
      const hostFit = this._computeHostFitScore(activeHost);
      const resolvedSequences = this.parts.map(part => this._resolveCanvasPartSequence(part));
      const resolvedCount = resolvedSequences.filter(item => item?.sequence).length;
      const sequenceCoverage = this.parts.length ? Math.round((resolvedCount / this.parts.length) * 100) : 0;
      const typeCounts = analytics.typeCounts || {};
      const hasPromoter = !!typeCounts.promoter;
      const hasTerminator = !!typeCounts.terminator;
      const hasOrigin = !!typeCounts.origin;
      const hasMarker = !!typeCounts.selection_marker;
      const hasInsulator = !!typeCounts.insulator;
      const hasReporter = analytics.reporterCount > 0;
      const clampScore = value => Math.max(0, Math.min(100, Math.round(value)));
      const gateSeverity = score => score >= 78 ? 'ready' : score >= 52 ? 'warning' : 'critical';
      const structureScore = clampScore(
        (hasPromoter ? 24 : 0)
        + (hasTerminator ? 22 : 0)
        + (analytics.tuCount ? 18 : 0)
        + (analytics.orphanCount ? Math.max(0, 18 - analytics.orphanCount * 8) : 18)
        + (this.connections.length ? 10 : 4)
        + (this.parts.length ? 8 : 0)
      );
      const sequenceScore = clampScore(sequenceCoverage - Math.max(0, analytics.fragmentCount - 1) * 4);
      const experimentScore = clampScore(analytics.observability * 0.38 + analytics.controllability * 0.24 + analytics.plasmidReadiness * 0.28 + (hasReporter ? 10 : 0));
      const safetyScore = clampScore(100 - analytics.burdenScore * 0.45 - (analytics.maxBsl - 1) * 16 + (hasInsulator ? 8 : 0) + (hasOrigin && hasMarker ? 6 : 0));
      const gates = [
        {
          id: 'structure',
          label: 'Arquitectura',
          score: structureScore,
          detail: `${analytics.tuCount} TU · ${analytics.orphanCount} huérfanas · ${this.connections.length} conexiones`,
        },
        {
          id: 'host',
          label: 'Host fit',
          score: hostFit,
          detail: HOST_PROFILES[activeHost]?.label || activeHost,
        },
        {
          id: 'assembly',
          label: 'Buildability',
          score: assembly.feasibilityScore,
          detail: `${(assembly.constructBp / 1000).toFixed(1)} kb · ${assembly.dominantMethod}`,
        },
        {
          id: 'sequence',
          label: 'Secuencias',
          score: sequenceScore,
          detail: `${resolvedCount}/${this.parts.length || 0} partes con secuencia resuelta`,
        },
        {
          id: 'experiment',
          label: 'Experimento',
          score: experimentScore,
          detail: `Observabilidad ${analytics.observability}/100 · control ${analytics.controllability}/100`,
        },
        {
          id: 'safety',
          label: 'Seguridad/burden',
          score: safetyScore,
          detail: `BSL-${analytics.maxBsl} · burden ${analytics.burdenScore}/100`,
        },
      ].map(gate => ({ ...gate, severity: gateSeverity(gate.score) }));

      const weaknesses = [];
      const actions = [];
      const addWeakness = (severity, title, detail, action, label) => {
        weaknesses.push({ severity, title, detail, action, label });
        if (action && !actions.some(item => item.action === action)) {
          actions.push({ action, label: label || title, severity });
        }
      };
      if (!this.parts.length) addWeakness('critical', 'Canvas vacío', 'Carga un preset o arrastra partes para activar el pipeline de diseño.', 'add-promoter', 'Añadir promotor');
      if (this.parts.length && !hasPromoter) addWeakness('critical', 'Falta promotor', 'Sin promotor no hay unidad expresable clara.', 'add-promoter', 'Añadir promotor');
      if (this.parts.length && !hasTerminator) addWeakness('warning', 'Falta terminación', 'Añade terminadores para reducir readthrough y acoplamiento entre módulos.', 'add-terminator', 'Añadir terminador');
      if (analytics.codingCount && !hasReporter) addWeakness('warning', 'Salida poco observable', 'Incluye un reporter o readout explícito antes de pasar a screening.', 'add-reporter', 'Añadir reporter');
      if (this.parts.length >= 4 && (!hasOrigin || !hasMarker)) addWeakness('warning', 'Backbone incompleto', 'El constructo necesita origin y marcador para selección clonal plasmídica.', 'insert-backbone', 'Insertar backbone');
      if (analytics.orphanCount) addWeakness('warning', 'Partes fuera de TU', 'Hay piezas fuera de una unidad transcripcional clara; conviene reordenar 5→3.', 'auto-layout', 'Auto-layout');
      if (sequenceCoverage < 70 && this.parts.length) addWeakness('warning', 'Secuencia incompleta', 'La validación de primers, digest y assembly queda parcial sin secuencias reales.', 'open-sequences', 'Abrir secuencias');
      if (assembly.riskPoints.length) addWeakness(assembly.riskPoints.some(risk => risk.severity === 'error') ? 'critical' : 'warning', 'Riesgos de ensamblaje', assembly.riskPoints.map(risk => risk.title).join(' · '), 'open-assembly', 'Abrir assembly');
      if (hostFit < 65 && this.parts.length) addWeakness('warning', 'Compatibilidad host baja', 'Revisa promotores, copy number y método de transformación para el host activo.', 'open-hosts', 'Abrir hosts');
      if (analytics.burdenScore >= 68) addWeakness('warning', 'Burden elevado', 'El diseño puede penalizar crecimiento o estabilidad; genera una variante low-burden.', 'apply-low-burden', 'Low-burden');
      if (analytics.maxBsl >= 2 || (!hasInsulator && this.parts.length >= 6)) addWeakness('warning', 'Contención mejorable', 'Añade aislamiento funcional o revisa una variante safer antes de build.', 'apply-safer', 'Variante safer');
      if (!this.connections.length && this.parts.length >= 5) addWeakness('info', 'Lógica regulatoria implícita', 'Añade conexiones de activación/represión si esperas comportamiento dinámico.', 'open-simulation', 'Abrir simulación');
      if (!weaknesses.length) {
        addWeakness('ready', 'Diseño balanceado', 'No hay puntos débiles mayores con las heurísticas locales actuales.', 'save-snapshot', 'Guardar snapshot');
      }
      if (!actions.some(item => item.action === 'open-design-review')) {
        actions.push({ action: 'open-design-review', label: 'Design Review', severity: 'info' });
      }
      if (!actions.some(item => item.action === 'save-snapshot') && this.parts.length) {
        actions.push({ action: 'save-snapshot', label: 'Guardar snapshot', severity: 'info' });
      }

      const overall = gates.length ? Math.round(gates.reduce((sum, gate) => sum + gate.score, 0) / gates.length) : 0;
      return {
        overall,
        severity: gateSeverity(overall),
        gates,
        weaknesses: weaknesses.slice(0, 10),
        actions: actions.slice(0, 8),
        assembly,
        hostFit,
        sequenceCoverage,
        resolvedCount,
      };
    }

    async _applyReviewQuickAction(action) {
      if (!action) return;
      if (action === 'add-promoter') this._addPartToBackbone('promoter');
      else if (action === 'add-terminator') this._addPartToBackbone('terminator');
      else if (action === 'add-reporter') this._addPartToBackbone('reporter');
      else if (action === 'add-insulator') this._addPartToBackbone('insulator');
      else if (action === 'insert-backbone') this._insertModule('plasmid_backbone');
      else if (action === 'auto-layout') this._autoLayout();
      else if (action === 'open-sequences') { this.workbenchTab = 'sequences'; this._updateWorkbench(); }
      else if (action === 'open-assembly') { this.workbenchTab = 'assembly'; this._updateWorkbench(); }
      else if (action === 'open-hosts') { this.workbenchTab = 'hosts'; this._updateWorkbench(); }
      else if (action === 'open-simulation') { this.workbenchTab = 'simulation'; this._updateWorkbench(); }
      else if (action === 'apply-low-burden') {
        const index = this.variantCache.findIndex(variant => variant.key === 'low_burden');
        if (index >= 0) this._applyVariantByIndex(index);
      } else if (action === 'apply-safer') {
        const index = this.variantCache.findIndex(variant => variant.key === 'safer');
        if (index >= 0) this._applyVariantByIndex(index);
      } else if (action === 'run-inventory-audit') {
        this.workbenchTab = 'assembly';
        this._updateWorkbench();
        await this._runInventoryAudit();
      } else if (action === 'open-design-review') this._openDesignReview();
      else if (action === 'save-snapshot') this._saveCurrentDesignSnapshot();
    }

    _updateWorkbench() {
      if (!this.workbench) return;
      const contentEl = this.workbench.querySelector('#ccWorkbenchContent');
      if (!contentEl) return;
      const analytics = this._computeCircuitAnalytics();
      const activeHost = this._resolveActiveHost(analytics);
      const chassisRibbon = this._renderActiveChassisRibbon(activeHost, analytics);
      this.variantCache = this._generateAutomaticVariants(activeHost, analytics);
      this.workbench.querySelectorAll('[data-workbench-tab]').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.workbenchTab === this.workbenchTab);
      });

      if (this.workbenchTab === 'megaboard') {
        contentEl.innerHTML = `${chassisRibbon}${this._renderBioCadMegaBoard(activeHost, analytics)}`;
        return;
      }

      if (this.workbenchTab === 'qa') {
        const report = this._computeCanvasQualityReport(analytics, activeHost);
        const gateHtml = report.gates.map(gate => `
          <div class="cc-qa-gate ${this._escapeHtml(gate.severity)}">
            <div class="cc-qa-gate-score">${gate.score}</div>
            <div>
              <div class="cc-wb-list-title">${this._escapeHtml(gate.label)}</div>
              <div class="cc-wb-list-meta">${this._escapeHtml(gate.detail)}</div>
            </div>
          </div>
        `).join('');
        const weaknessHtml = report.weaknesses.map(item => `
          <div class="cc-qa-weakness ${this._escapeHtml(item.severity)}">
            <div>
              <div class="cc-wb-rec-title">${this._escapeHtml(item.title)}</div>
              <div class="cc-wb-rec-detail">${this._escapeHtml(item.detail)}</div>
            </div>
            ${item.action ? `<button type="button" class="cc-wb-mini-btn" data-review-action="${this._escapeHtml(item.action)}">${this._escapeHtml(item.label || 'Resolver')}</button>` : ''}
          </div>
        `).join('');
        const actionsHtml = report.actions.map(item => `
          <button type="button" class="cc-qa-action ${this._escapeHtml(item.severity)}" data-review-action="${this._escapeHtml(item.action)}">${this._escapeHtml(item.label)}</button>
        `).join('');
        const handoff = [
          `Host activo: ${HOST_PROFILES[activeHost]?.label || activeHost}`,
          `Assembly: ${report.assembly.dominantMethod}`,
          `Secuencias resueltas: ${report.resolvedCount}/${this.parts.length || 0}`,
          `Feasibility: ${report.assembly.feasibilityScore}/100`,
          `Host fit: ${report.hostFit}/100`,
        ];

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel cc-qa-hero-panel">
              <div class="cc-wb-panel-title">Design QA Board</div>
              <div class="cc-qa-hero ${this._escapeHtml(report.severity)}">
                <div class="cc-qa-score-ring">${report.overall}</div>
                <div>
                  <div class="cc-qa-hero-title">${report.overall >= 78 ? 'Listo para revisión de build' : report.overall >= 52 ? 'Requiere una pasada de refinamiento' : 'Necesita correcciones antes de build'}</div>
                  <div class="cc-qa-hero-meta">Score compuesto de arquitectura, host, buildability, secuencias, experimento y seguridad.</div>
                </div>
              </div>
              <div class="cc-qa-action-row">${actionsHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Gates de calidad</div>
              <div class="cc-qa-gate-grid">${gateHtml}</div>
            </div>
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Puntos débiles priorizados</div>
              <div class="cc-wb-scroll cc-qa-stack">${weaknessHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Handoff operativo</div>
              <div class="cc-wb-checklist">
                ${handoff.map(item => `<div class="cc-wb-check">${this._escapeHtml(item)}</div>`).join('')}
                <div class="cc-wb-check">Siguiente revisión sugerida: ${report.severity === 'critical' ? 'estructura y secuencias' : report.severity === 'warning' ? 'assembly, host y controles' : 'Design Review y snapshot versionado'}.</div>
              </div>
              <div class="cc-assembly-actions cc-experiment-actions">
                <button type="button" class="cc-wb-mini-btn" data-review-action="run-inventory-audit">Auditar inventario</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Primer Designer">Primer Designer</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Protocol Generator">Protocol Generator</button>
              </div>
            </div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'inventory') {
        const partRows = this.parts.length ? this.parts.map(part => {
          const props = part.properties || {};
          const registry = props.registry || 'N/D';
          const host = Array.isArray(props.hostCompatibility) && props.hostCompatibility.length ? props.hostCompatibility.join(', ') : 'N/D';
          const bsl = `BSL-${this._parseBiosafetyLevel(props.biosafetyLevel)}`;
          return `
            <div class="cc-wb-list-row ${this.selectedPart?.id === part.id ? 'is-selected' : ''}">
              <div>
                <div class="cc-wb-list-title">${this._escapeHtml(part.name)}</div>
                <div class="cc-wb-list-meta">${this._escapeHtml(part.type)} · ${this._escapeHtml(registry)} · ${this._escapeHtml(host)} · ${bsl}</div>
              </div>
              <button type="button" class="cc-wb-mini-btn" data-focus-part-id="${part.id}">Enfocar</button>
            </div>
          `;
        }).join('') : '<div class="cc-wb-empty">Añade partes o carga un preset para construir un inventario utilizable.</div>';

        const connectionRows = this.connections.length ? this.connections.map(conn => {
          const from = this.parts.find(part => part.id === conn.from);
          const to = this.parts.find(part => part.id === conn.to);
          return `
            <div class="cc-wb-conn-row">
              <span>${this._escapeHtml(from?.name || 'N/D')}</span>
              <span class="cc-wb-conn-type">${this._escapeHtml(CONNECTION_TYPES[conn.type]?.label || conn.type)}</span>
              <span>${this._escapeHtml(to?.name || 'N/D')}</span>
            </div>
          `;
        }).join('') : '<div class="cc-wb-empty">No hay conexiones regulatorias definidas.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Inventario de partes</div>
              <div class="cc-wb-scroll">${partRows}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Interacciones regulatorias</div>
              <div class="cc-wb-scroll">${connectionRows}</div>
            </div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'build') {
        const tuRows = analytics.tuFocusIds.length ? analytics.tuFocusIds.map((tu, index) => `
          <div class="cc-wb-tu-card">
            <div>
              <div class="cc-wb-list-title">TU ${index + 1}: ${this._escapeHtml(tu.name)}</div>
              <div class="cc-wb-list-meta">${tu.partCount} partes · foco de ensamblaje y validación</div>
            </div>
            ${tu.partId ? `<button type="button" class="cc-wb-mini-btn" data-focus-part-id="${tu.partId}">Ir</button>` : ''}
          </div>
        `).join('') : '<div class="cc-wb-empty">Aún no se detectan unidades transcripcionales bien formadas.</div>';

        const experimentChecklist = [
          `Definir host objetivo: ${this._escapeHtml(analytics.hostConsensus)}`,
          `Planificar ${analytics.fragmentCount} fragmento(s) de ensamblaje con estrategia ${this._escapeHtml(analytics.assemblyStrategy)}`,
          analytics.reporterCount ? 'Preparar lectura experimental del reporter y controles negativos/positivos' : 'Añadir reporter o ensayo alternativo para cuantificación funcional',
          analytics.maxBsl >= 2 ? `Revisar requisitos de contención al menos BSL-${analytics.maxBsl}` : 'Circuito con perfil de contención bajo según metadata disponible',
          this.validationState.summary.errors ? 'Resolver primero los errores de validación biológica antes de montaje' : 'Validación estructural sin errores críticos activos',
        ];

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Plan de build</div>
              <div class="cc-wb-build-hero">
                <div class="cc-wb-build-main">${this._escapeHtml(analytics.assemblyStrategy)}</div>
                <div class="cc-wb-build-meta">${analytics.fragmentCount} fragmento(s) estimados · ${analytics.tuCount} TU · ${analytics.plasmidReadiness}/100 readiness plasmídica</div>
              </div>
              <div class="cc-wb-checklist">
                ${experimentChecklist.map(item => `<div class="cc-wb-check">${this._escapeHtml(item)}</div>`).join('')}
              </div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Unidades transcripcionales</div>
              <div class="cc-wb-scroll">${tuRows}</div>
            </div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'hosts') {
        const hostProfile = HOST_PROFILES[activeHost] || HOST_PROFILES.E_coli;
        const estBp = this._estimateConstructSizeBp();
        const estKb = (estBp / 1000).toFixed(1);
        const originCopy = this._estimateOriginCopy();
        const compatChecks = this._hostCompatibilityChecks(activeHost);
        const transformCards = Object.entries(hostProfile.transform || {}).map(([key, meta]) => {
          const ok = Number(estKb) <= meta.maxKb;
          const modeLabel = meta.label || (key === 'chemical' ? 'Transformacion quimica' : key === 'electro' ? 'Electroporacion' : key.replace(/_/g, ' '));
          return `
            <div class="cc-host-card ${ok ? 'ok' : 'warn'}">
              <div class="cc-host-card-title">${this._escapeHtml(modeLabel)}</div>
              <div class="cc-host-card-main">${this._escapeHtml(meta.method)}</div>
              <div class="cc-host-card-meta">Ventana práctica ≤ ${meta.maxKb} kb · construct actual ${estKb} kb</div>
              <div class="cc-host-card-note">${this._escapeHtml(meta.note)}</div>
            </div>
          `;
        }).join('');
        const compatRows = compatChecks.length ? compatChecks.map(item => `
          <div class="cc-host-compat-row ${item.status}">
            <div>
              <div class="cc-wb-list-title">${this._escapeHtml(item.name)} <span class="cc-host-inline">${this._escapeHtml(item.registry || 'promotor')}</span></div>
              <div class="cc-wb-list-meta">${this._escapeHtml(item.detail)}</div>
            </div>
            <span class="cc-host-status ${item.status}">${this._escapeHtml(item.status)}</span>
          </div>
        `).join('') : '<div class="cc-wb-empty">No hay promotores en el circuito todavía, así que no hay chequeo de host para transcripción.</div>';

        const hostCoverage = this._renderHostCoverageStrip(activeHost);

        contentEl.innerHTML = `
          ${chassisRibbon}
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Perfil de host</div>
              <label class="cc-wb-form-label">Host de trabajo
                <select class="cc-workbench-select" data-host-profile-select>
                  <option value="auto" ${this.selectedHostProfile === 'auto' ? 'selected' : ''}>Auto</option>
                  ${this._renderHostProfileOptions(activeHost)}
                </select>
              </label>
              ${hostCoverage}
              <div class="cc-host-hero">
                <div class="cc-host-hero-title">${this._escapeHtml(hostProfile.label)}</div>
                <div class="cc-host-hero-meta">Clase ${this._escapeHtml(hostProfile.hostClass)} · baseline BSL-${hostProfile.baselineBsl}</div>
                <div class="cc-host-hero-note">${this._escapeHtml(hostProfile.notes)}</div>
              </div>
              <div class="cc-wb-fact"><strong>Tamaño estimado:</strong> ${estKb} kb</div>
              <div class="cc-wb-fact"><strong>Origin actual:</strong> ${this._escapeHtml(originCopy ? `${originCopy.key} (${originCopy.range} copias)` : 'sin anotar')}</div>
              <div class="cc-wb-fact"><strong>Copy number:</strong> ${this._escapeHtml(originCopy ? originCopy.note : 'no disponible')}</div>
              <button type="button" class="cc-wb-mini-btn" data-load-chassis-template="auto">Crear BioCAD para este host</button>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Ventanas de transformación</div>
              <div class="cc-host-grid">${transformCards}</div>
            </div>
          </div>
          <div class="cc-wb-panel">
            <div class="cc-wb-panel-title">Compatibilidad promotor-host</div>
            <div class="cc-wb-scroll">${compatRows}</div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'catalog') {
        const bundles = window.SynBioData?.recommendPartBundles?.({
          host: activeHost,
          biosafety: `bsl-${analytics.maxBsl}`,
          burden: analytics.burdenScore >= 70 ? 'low' : analytics.burdenScore >= 45 ? 'medium' : 'balanced',
          strength: 'balanced',
          dynamics: this.connections.length ? 'inducible' : 'stable',
          risk: analytics.maxBsl >= 3 ? 'medium' : 'high',
          evidence: 'medium',
        }) || [];
        this.bundleCache = bundles;
        const targeted = this._recommendCatalogPicks(activeHost, analytics);

        const bundleHtml = bundles.length ? bundles.map((bundle, index) => `
          <div class="cc-bundle-card">
            <div class="cc-bundle-header">
              <div>
                <div class="cc-wb-list-title">${this._escapeHtml(bundle.title)}</div>
                <div class="cc-wb-list-meta">Score ${bundle.score}/99 · ${this._escapeHtml(bundle.rationale)}</div>
              </div>
              <button type="button" class="cc-wb-mini-btn" data-add-bundle-index="${index}">Insertar bundle</button>
            </div>
            <div class="cc-bundle-parts">
              ${bundle.parts.map(part => `<button type="button" class="cc-part-chip" data-add-catalog-part="${this._escapeHtml(part.name)}">${this._escapeHtml(part.name)}</button>`).join('')}
            </div>
          </div>
        `).join('') : '<div class="cc-wb-empty">No se han podido construir bundles con el host y restricciones actuales.</div>';

        const targetedHtml = targeted.length ? targeted.map(entry => `
          <div class="cc-wb-list-row">
            <div>
              <div class="cc-wb-list-title">${this._escapeHtml(entry.label)}: ${this._escapeHtml(entry.part.name)}</div>
              <div class="cc-wb-list-meta">Score ${entry.score}/99 · ${this._escapeHtml((entry.reasons || []).join(' · ') || 'compatible con el contexto')}</div>
            </div>
            <button type="button" class="cc-wb-mini-btn" data-add-catalog-part="${this._escapeHtml(entry.part.name)}">Insertar</button>
          </div>
        `).join('') : '<div class="cc-wb-empty">No hay picks directos calculados desde el catálogo.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Bundles recomendados</div>
              <div class="cc-wb-scroll">${bundleHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Picks dirigidos desde catálogo</div>
              <div class="cc-wb-scroll">${targetedHtml}</div>
            </div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'variants') {
        const variantHtml = this.variantCache.length ? this.variantCache.map((variant, index) => `
          <div class="cc-variant-card ${this._escapeHtml(variant.tone)}">
            <div class="cc-variant-head">
              <div>
                <div class="cc-wb-list-title">${this._escapeHtml(variant.label)}</div>
                <div class="cc-wb-list-meta">${this._escapeHtml(variant.description)}</div>
              </div>
              <button type="button" class="cc-wb-mini-btn" data-apply-variant-index="${index}">Aplicar</button>
            </div>
            <div class="cc-variant-metrics">
              <div class="cc-variant-pill ${variant.deltaBurden <= 0 ? 'good' : 'warn'}">Burden ${variant.deltaBurden >= 0 ? '+' : ''}${variant.deltaBurden}</div>
              <div class="cc-variant-pill ${variant.deltaSignal >= 0 ? 'good' : 'warn'}">Señal ${variant.deltaSignal >= 0 ? '+' : ''}${variant.deltaSignal}</div>
              <div class="cc-variant-pill">Host fit ${variant.hostFit}/100</div>
              <div class="cc-variant-pill">Plasmid ${variant.analytics.plasmidReadiness}/100</div>
            </div>
            <div class="cc-wb-checklist">
              ${variant.notes.map(note => `<div class="cc-wb-check">${this._escapeHtml(note)}</div>`).join('')}
            </div>
          </div>
        `).join('') : '<div class="cc-wb-empty">Necesitas un circuito base antes de generar variantes automáticas.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Generador automático de variantes</div>
              <div class="cc-wb-checklist">
                <div class="cc-wb-check">Se generan cuatro candidatos sobre el circuito actual: low-burden, high-expression, inducible y safer.</div>
                <div class="cc-wb-check">Cada variante reajusta promotores, RBS, backbone y aislamiento funcional según el host activo.</div>
                <div class="cc-wb-check">Aplicar una variante reemplaza el diseño actual pero queda cubierto por undo/redo.</div>
              </div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Resumen del diseño base</div>
              <div class="cc-wb-fact"><strong>Burden actual:</strong> ${analytics.burdenScore}/100</div>
              <div class="cc-wb-fact"><strong>Observabilidad:</strong> ${analytics.observability}/100</div>
              <div class="cc-wb-fact"><strong>Host activo:</strong> ${this._escapeHtml(HOST_PROFILES[activeHost]?.label || activeHost)}</div>
              <div class="cc-wb-fact"><strong>Readiness plasmídica:</strong> ${analytics.plasmidReadiness}/100</div>
            </div>
          </div>
          <div class="cc-wb-panel">
            <div class="cc-wb-panel-title">Candidatos generados</div>
            <div class="cc-wb-scroll cc-variant-stack">${variantHtml}</div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'assembly') {
        const assembly = this._computeAssemblyPlan(activeHost, analytics);
        const assemblyDiagnostics = this._computeAssemblyDiagnostics(activeHost, analytics, assembly);
        const auditState = this.inventoryAuditState;
        const auditSummary = auditState.summary;
        const fragmentHtml = assembly.fragmentCards.length ? assembly.fragmentCards.map(fragment => `
          <div class="cc-assembly-fragment">
            <div class="cc-assembly-fragment-head">
              <div>
                <div class="cc-wb-list-title">${this._escapeHtml(fragment.name)}</div>
                <div class="cc-wb-list-meta">${fragment.bp} bp · ${this._escapeHtml(fragment.preferredMethod)} · ${this._escapeHtml(fragment.overlaps)}</div>
              </div>
              <button type="button" class="cc-wb-mini-btn" data-export-assembly-fragment-index="${assembly.fragmentCards.indexOf(fragment)}">Exportar</button>
            </div>
            <div class="cc-wb-list-meta">${fragment.parts.map(part => this._escapeHtml(part.name)).join(' · ')}</div>
            <div class="cc-wb-checklist">
              ${(fragment.risks.length ? fragment.risks : ['Sin flags mayores para el fragmento con la heurística local.']).map(item => `<div class="cc-wb-check">${this._escapeHtml(item)}</div>`).join('')}
            </div>
          </div>
        `).join('') : '<div class="cc-wb-empty">No hay suficiente estructura para descomponer el construct en fragmentos.</div>';
        const junctionHtml = assembly.junctions.length ? assembly.junctions.map(junction => `
          <div class="cc-assembly-junction ${this._escapeHtml(junction.riskLevel)}">
            <div>
              <div class="cc-wb-list-title">${this._escapeHtml(junction.left.name)} → ${this._escapeHtml(junction.right.name)}</div>
              <div class="cc-wb-list-meta">${this._escapeHtml(junction.strategy)} · overlap/overhang ${this._escapeHtml(junction.overlap)}</div>
            </div>
            <div class="cc-wb-list-meta">${this._escapeHtml(junction.reason)}</div>
          </div>
        `).join('') : '<div class="cc-wb-empty">Aún no hay suficientes uniones para planificar solapes.</div>';
        const riskHtml = assembly.riskPoints.length ? assembly.riskPoints.map(risk => `
          <div class="cc-wb-rec ${risk.severity}">
            <div>
              <div class="cc-wb-rec-title">${this._escapeHtml(risk.title)}</div>
              <div class="cc-wb-rec-detail">${this._escapeHtml(risk.detail)}</div>
            </div>
          </div>
        `).join('') : '<div class="cc-wb-empty">Sin flags globales críticos para el construct actual.</div>';
        const validationHtml = assemblyDiagnostics.globalFindings.map(item => `
          <div class="cc-wb-check cc-assembly-check ${this._escapeHtml(item.severity)}">${this._escapeHtml(item.message)}</div>
        `).join('');
        const fragmentValidationHtml = assemblyDiagnostics.fragmentChecks.length ? assemblyDiagnostics.fragmentChecks.map(fragment => `
          <div class="cc-assembly-fragment">
            <div class="cc-assembly-fragment-head">
              <div>
                <div class="cc-wb-list-title">${this._escapeHtml(fragment.label)}</div>
                <div class="cc-wb-list-meta">${fragment.sequenceLength} bp · ${fragment.primers?.productSize || fragment.sequenceLength || 0} bp esperado por colony PCR</div>
              </div>
              <span class="cc-audit-status ${fragment.findings.some(item => item.severity === 'critical') ? 'critical' : fragment.findings.some(item => item.severity === 'warning') ? 'warning' : 'ready'}">${fragment.findings.some(item => item.severity === 'critical') ? 'revisar' : fragment.findings.some(item => item.severity === 'warning') ? 'parcial' : 'ok'}</span>
            </div>
            <div class="cc-wb-checklist">
              ${fragment.findings.map(item => `<div class="cc-wb-check cc-assembly-check ${this._escapeHtml(item.severity)}">${this._escapeHtml(item.message)}</div>`).join('')}
            </div>
          </div>
        `).join('') : '<div class="cc-wb-empty">Aún no hay secuencias suficientes para validar fragmentos.</div>';
        const qcAutoHtml = assemblyDiagnostics.fragmentChecks.length ? assemblyDiagnostics.fragmentChecks.map(fragment => {
          const primer = fragment.primers;
          return `
            <div class="cc-assembly-fragment">
              <div class="cc-assembly-fragment-head">
                <div>
                  <div class="cc-wb-list-title">QC ${this._escapeHtml(fragment.label)}</div>
                  <div class="cc-wb-list-meta">Amplicón esperado ${fragment.sequenceLength || 0} bp</div>
                </div>
              </div>
              <div class="cc-sequence-meta-grid compact">
                <div class="cc-sequence-stat"><span>${primer?.forward ? primer.forward.length : 'N/D'}</span><small>Fwd nt</small></div>
                <div class="cc-sequence-stat"><span>${primer?.reverse ? primer.reverse.length : 'N/D'}</span><small>Rev nt</small></div>
                <div class="cc-sequence-stat"><span>${primer?.tmDifference != null ? primer.tmDifference.toFixed(1) : 'N/D'}</span><small>ΔTm</small></div>
                <div class="cc-sequence-stat"><span>${fragment.internalSites?.length || 0}</span><small>sitios IIS</small></div>
              </div>
              <div class="cc-wb-checklist">
                <div class="cc-wb-check">Primer Fwd: ${this._escapeHtml(primer?.forward?.sequence || 'pendiente')}</div>
                <div class="cc-wb-check">Primer Rev: ${this._escapeHtml(primer?.reverse?.sequence || 'pendiente')}</div>
                <div class="cc-wb-check">Digestión sugerida: ${this._escapeHtml(assemblyDiagnostics.uniqueCutters.map(site => site.enzyme).join(', ') || 'sin cortadores únicos comunes')}</div>
              </div>
            </div>
          `;
        }).join('') : '<div class="cc-wb-empty">El QC molecular automático necesita al menos una plantilla de secuencia resuelta.</div>';
        const qcChecklist = [
          'Colony PCR por fragmento y por las junciones clasificadas como medium/high.',
          assembly.fragmentCards.length > 1 ? 'Digest de screening en clones positivos para confirmar tamaño modular antes del cierre final.' : 'Digest rápido del clon final para confirmar backbone e inserto.',
          'Secuenciación Sanger de promotores, CDS, elementos reguladores y todas las junciones críticas.',
          analytics.reporterCount > 0 ? 'Validación funcional con lectura de reporter en el host activo.' : 'Validación funcional con readout alternativo o RT-qPCR según la salida del circuito.',
        ];
        const auditHtml = auditState.status === 'loading'
          ? '<div class="cc-wb-empty">Consultando inventario LIMS real para enzimas, hosts, primers y reactivos del build…</div>'
          : auditState.status === 'error'
            ? `<div class="cc-wb-empty">${this._escapeHtml(auditState.error || 'No se pudo completar la auditoría de inventario.')}</div>`
            : auditState.status === 'ready'
              ? `
                <div class="cc-audit-summary">
                  <div class="cc-audit-chip ready">Listo ${auditSummary?.ready || 0}</div>
                  <div class="cc-audit-chip warning">Atención ${auditSummary?.warning || 0}</div>
                  <div class="cc-audit-chip critical">Crítico ${auditSummary?.critical || 0}</div>
                  <div class="cc-audit-chip missing">Faltante ${auditSummary?.missing || 0}</div>
                </div>
                <div class="cc-wb-list-meta">${this._escapeHtml(`Batches activos: ${auditSummary?.batches || 0} · alertas globales: ${auditSummary?.alerts || 0} · auditado ${new Date(auditState.generatedAt || Date.now()).toLocaleString()}`)}</div>
                <div class="cc-wb-scroll cc-audit-grid">
                  ${auditState.requirements.map(item => `
                    <div class="cc-audit-card ${this._escapeHtml(item.status)}">
                      <div class="cc-assembly-fragment-head">
                        <div>
                          <div class="cc-wb-list-title">${this._escapeHtml(item.label)}</div>
                          <div class="cc-wb-list-meta">${this._escapeHtml(item.rationale)}</div>
                        </div>
                        <span class="cc-audit-status ${this._escapeHtml(item.status)}">${this._escapeHtml(item.status)}</span>
                      </div>
                      ${item.top ? `
                        <div class="cc-wb-checklist">
                          <div class="cc-wb-check">Batch: ${this._escapeHtml(item.top.name || item.top.batchCode || 'N/D')}</div>
                          <div class="cc-wb-check">Stock: ${this._escapeHtml(`${item.top.quantityAvailable} ${item.top.quantityUnit || ''}`.trim() || 'N/D')}</div>
                          <div class="cc-wb-check">Ubicación: ${this._escapeHtml(item.top.storageLocation || 'sin ubicación')}</div>
                          <div class="cc-wb-check">Estado: ${this._escapeHtml(item.top.alert?.label || item.top.status || 'activo')}</div>
                        </div>
                      ` : '<div class="cc-wb-empty">No hay match suficiente en el inventario real para este requisito.</div>'}
                    </div>
                  `).join('')}
                </div>
              `
              : '<div class="cc-wb-empty">Lanza una auditoría para cruzar el build con el inventario experimental SQLite.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Planner de ensamblaje</div>
              <div class="cc-assembly-hero">
                <div class="cc-assembly-hero-title">${this._escapeHtml(assembly.dominantMethod)}</div>
                <div class="cc-assembly-hero-meta">${(assembly.constructBp / 1000).toFixed(1)} kb totales · feasibility ${assembly.feasibilityScore}/100</div>
              </div>
              <div class="cc-assembly-actions">
                <button type="button" class="cc-wb-mini-btn" data-export-assembly-protocol="all">Exportar protocolo</button>
                <button type="button" class="cc-wb-mini-btn" data-run-inventory-audit="1">Auditar inventario LIMS</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Protocol Generator">Protocol Generator</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Restriction Mapper">Restriction Mapper</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Parts Inventory">Parts Inventory</button>
              </div>
              ${this._renderAssemblyBuildVisual(assembly, assemblyDiagnostics)}
              <div class="cc-wb-checklist">
                <div class="cc-wb-check">Host objetivo: ${this._escapeHtml(HOST_PROFILES[activeHost]?.label || activeHost)}</div>
                <div class="cc-wb-check">${assembly.fragmentCards.length} fragmento(s) propuestos para ensamblaje y QC.</div>
                <div class="cc-wb-check">Usa Golden Gate para módulos compactos y Gibson cuando la junción requiere homología larga o repetidos.</div>
              </div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Puntos de riesgo del construct</div>
              <div class="cc-wb-scroll">${riskHtml}</div>
            </div>
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Fragmentación propuesta</div>
              <div class="cc-wb-scroll cc-assembly-stack">${fragmentHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Junciones y overlaps</div>
              <div class="cc-wb-scroll cc-assembly-stack">${junctionHtml}</div>
            </div>
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Audit de inventario LIMS</div>
              ${auditHtml}
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Validación assembly en tiempo de diseño</div>
              <div class="cc-wb-checklist">${validationHtml}</div>
              ${assemblyDiagnostics.overhangs.length ? `
                <div class="cc-sequence-meta-grid compact">
                  ${assemblyDiagnostics.overhangs.slice(0, 4).map(item => `<div class="cc-sequence-stat"><span>${this._escapeHtml(item.overhang)}</span><small>${item.tm.toFixed(1)}°C</small></div>`).join('')}
                </div>
              ` : ''}
              <div class="cc-wb-scroll cc-assembly-stack">${fragmentValidationHtml}</div>
            </div>
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">QC molecular automático desde el canvas</div>
              <div class="cc-wb-scroll cc-assembly-stack">${qcAutoHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">QC ladder inspirado en Benchling y SnapGene</div>
              ${this._renderAssemblyGelVisual(assemblyDiagnostics)}
              <div class="cc-wb-checklist">
                ${qcChecklist.map(item => `<div class="cc-wb-check">${this._escapeHtml(item)}</div>`).join('')}
              </div>
            </div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'sequences') {
        const context = this._buildCanvasSequenceContext();
        const matrix = this._buildSequenceMassMatrix(context, activeHost);
        const summary = matrix.summary;
        const constructDeep = this._analyzeSequenceDeep(context.fullSequence, activeHost, { windowSize: 180, targetTm: context.primerType === 'golden' ? 62 : 60 });
        const selectedPart = this.selectedPart || null;
        const selectedResolution = selectedPart ? this._resolveCanvasPartSequence(selectedPart) : null;
        const selectedSequence = this._sanitizeSequenceInput(selectedPart?.properties?.sequence || selectedResolution?.sequence || '');
        const selectedDeep = this._analyzeSequenceDeep(selectedSequence, activeHost, { part: selectedPart, windowSize: 80 });
        const statusLabel = summary.readiness >= 82 ? 'alto' : summary.readiness >= 58 ? 'medio' : summary.readiness > 0 ? 'crítico' : 'sin datos';
        const matrixRowsHtml = matrix.records.length ? matrix.records.map(record => {
          const deep = record.deep;
          const gc = deep.analysis?.gc != null ? deep.analysis.gc.toFixed(1) : 'N/D';
          const cai = deep.cai != null ? deep.cai.toFixed(2) : 'N/D';
          const typeIis = deep.typeIisSites.reduce((sum, site) => sum + site.count, 0);
          const sourceLabel = record.part.properties?.sequenceSource || record.resolution?.label || record.source;
          return `
            <div class="cc-seq-row ${this._escapeHtml(record.severity)}">
              <div class="cc-seq-row-main">
                <div class="cc-wb-list-title">${this._escapeHtml(record.part.name)}</div>
                <div class="cc-wb-list-meta">${this._escapeHtml(SBOL_GLYPHS[record.part.type]?.label || record.part.type)} · ${this._escapeHtml(sourceLabel)} · ${record.sequence.length || 0} bp</div>
                <div class="cc-seq-chip-row compact">${this._renderSequenceAlertChips(deep.alerts, 2)}</div>
              </div>
              <div class="cc-seq-row-metrics">
                <div><strong>${record.readiness}</strong><span>ready</span></div>
                <div><strong>${gc}</strong><span>GC%</span></div>
                <div><strong>${cai}</strong><span>CAI</span></div>
                <div><strong>${typeIis}</strong><span>IIS</span></div>
              </div>
              <div class="cc-seq-row-actions">
                <button type="button" class="cc-wb-mini-btn" data-focus-part-id="${record.part.id}">Foco</button>
                <button type="button" class="cc-wb-mini-btn" data-seq-load-part-id="${record.part.id}">Repo</button>
                <button type="button" class="cc-wb-mini-btn" data-seq-clear-part-id="${record.part.id}">Limpiar</button>
              </div>
            </div>
          `;
        }).join('') : '<div class="cc-wb-empty">No hay partes en el canvas para construir matriz de secuencias.</div>';
        const issueHtml = matrix.issues.length ? matrix.issues.slice(0, 12).map(issue => `
          <div class="cc-seq-issue ${this._escapeHtml(issue.severity)}">
            <div>
              <div class="cc-wb-list-title">${this._escapeHtml(issue.part?.name || 'Constructo')}</div>
              <div class="cc-wb-list-meta">${this._escapeHtml(issue.message)}</div>
            </div>
            ${issue.part?.id ? `<button type="button" class="cc-wb-mini-btn" data-focus-part-id="${issue.part.id}">Ir</button>` : ''}
          </div>
        `).join('') : '<div class="cc-wb-empty">Sin incidencias de secuencia relevantes.</div>';
        const fragmentSequencesHtml = context.fragments.length ? context.fragments.map((fragment) => {
          const fragmentDeep = this._analyzeSequenceDeep(fragment.sequence, activeHost, { windowSize: 120, targetTm: context.primerType === 'golden' ? 62 : 60 });
          return `
            <div class="cc-assembly-fragment">
              <div class="cc-assembly-fragment-head">
                <div>
                  <div class="cc-wb-list-title">${this._escapeHtml(fragment.label)}</div>
                  <div class="cc-wb-list-meta">${this._escapeHtml(fragment.partNames.join(' · '))}</div>
                </div>
                <span class="cc-audit-status ${fragment.unresolvedParts.length ? 'warning' : this._sequenceSeverityFromReadiness(fragmentDeep.readiness)}">${fragment.sequence.length} bp</span>
              </div>
              <div class="cc-sequence-meta-grid compact">
                <div class="cc-sequence-stat"><span>${fragment.resolvedParts}/${fragment.totalParts}</span><small>cobertura</small></div>
                <div class="cc-sequence-stat"><span>${fragmentDeep.analysis ? fragmentDeep.analysis.gc.toFixed(1) : 'N/D'}</span><small>GC%</small></div>
                <div class="cc-sequence-stat"><span>${fragmentDeep.cai != null ? fragmentDeep.cai.toFixed(2) : 'N/D'}</span><small>CAI</small></div>
                <div class="cc-sequence-stat"><span>${fragment.unresolvedParts.length || 0}</span><small>faltantes</small></div>
              </div>
              <div class="cc-seq-chip-row">${this._renderSequenceAlertChips(fragmentDeep.alerts, 4)}</div>
              <div class="cc-sequence-box">${fragment.sequence ? this._escapeHtml(this._formatSequenceBlocks(fragment.sequence)) : 'Sin secuencia resuelta para este fragmento.'}</div>
              ${fragment.unresolvedParts.length ? `<div class="cc-wb-list-meta">Pendientes: ${this._escapeHtml(fragment.unresolvedParts.join(', '))}</div>` : ''}
            </div>
          `;
        }).join('') : '<div class="cc-wb-empty">No hay fragmentos resueltos todavía.</div>';
        const codonHtml = constructDeep.topCodons.length ? constructDeep.topCodons.map(item => `
          <div class="cc-seq-codon"><strong>${this._escapeHtml(item.codon)}</strong><span>${this._escapeHtml(item.aa)} · ${item.count} · ${item.pct.toFixed(1)}%</span></div>
        `).join('') : '<div class="cc-wb-empty">Sin marco codificante suficiente para perfil de codones.</div>';
        const digestHtml = constructDeep.restrictionSites.length ? constructDeep.restrictionSites.slice(0, 10).map(site => `
          <div class="cc-seq-digest-row">
            <strong>${this._escapeHtml(site.enzyme)}</strong>
            <span>${this._escapeHtml(site.site)} · ${site.count} corte(s) · ${this._escapeHtml(site.positions.slice(0, 6).join(', '))}</span>
          </div>
        `).join('') : '<div class="cc-wb-empty">No se detectaron cortes comunes en la secuencia resuelta.</div>';
        const orfHtml = (constructDeep.analysis?.orfs || []).length ? constructDeep.analysis.orfs.slice(0, 6).map(orf => `
          <div class="cc-seq-digest-row">
            <strong>ORF ${orf.frame}</strong>
            <span>${orf.start}-${orf.end} · ${orf.length} bp · ${this._escapeHtml(String(orf.protein || '').slice(0, 42))}</span>
          </div>
        `).join('') : '<div class="cc-wb-empty">Sin ORFs largas detectadas con el umbral local.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel cc-seq-hero-panel">
              <div class="cc-wb-panel-title">Atlas masivo de secuencias</div>
              <div class="cc-seq-hero ${this._escapeHtml(this._sequenceSeverityFromReadiness(summary.readiness))}">
                <div class="cc-seq-score">${summary.readiness}</div>
                <div>
                  <div class="cc-seq-hero-title">Cobertura ${summary.resolvedParts}/${summary.totalParts} · estado ${this._escapeHtml(statusLabel)}</div>
                  <div class="cc-seq-hero-meta">${summary.totalBp} bp resueltos por parte · ${context.fullSequence.length || 0} bp concatenados · host CAI ${this._escapeHtml(constructDeep.organism)}</div>
                </div>
              </div>
              <div class="cc-sequence-meta-grid">
                <div class="cc-sequence-stat"><span>${context.fullSequence.length || 0}</span><small>constructo bp</small></div>
                <div class="cc-sequence-stat"><span>${constructDeep.analysis ? constructDeep.analysis.gc.toFixed(1) : 'N/D'}</span><small>GC%</small></div>
                <div class="cc-sequence-stat"><span>${summary.avgCai != null ? summary.avgCai.toFixed(2) : 'N/D'}</span><small>CAI medio</small></div>
                <div class="cc-sequence-stat"><span>${summary.typeIisCount}</span><small>Type IIS</small></div>
              </div>
              <div class="cc-seq-chip-row">${this._renderSequenceAlertChips(constructDeep.alerts, 5)}</div>
              <div class="cc-assembly-actions cc-seq-actions">
                <button type="button" class="cc-wb-mini-btn" data-export-sequence-fasta="construct">FASTA constructo</button>
                <button type="button" class="cc-wb-mini-btn" data-export-sequence-fasta="parts">FASTA partes</button>
                <button type="button" class="cc-wb-mini-btn" data-export-sequence-fasta="fragments">FASTA fragmentos</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Primer Designer">Primer Designer</button>
                <button type="button" class="cc-wb-mini-btn" data-open-workbench-tab="assembly">Assembly/QC</button>
              </div>
              ${this._renderSequenceAtlasVisual(context, matrix, constructDeep)}
              <div class="cc-sequence-box tall">${context.fullSequence ? this._escapeHtml(this._formatSequenceBlocks(context.fullSequence, 80, 10)) : 'Sin secuencia completa resuelta.'}</div>
              ${context.unresolvedParts.length ? `<div class="cc-wb-list-meta">Partes sin secuencia repo: ${this._escapeHtml(context.unresolvedParts.join(', '))}</div>` : ''}
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Parte seleccionada y lectura molecular</div>
              ${selectedPart ? `
                <div class="cc-wb-list-title">${this._escapeHtml(selectedPart.name)}</div>
                <div class="cc-wb-list-meta">${this._escapeHtml(selectedPart.type)} · ${this._escapeHtml(selectedResolution?.label || selectedPart.properties?.registry || 'sin match repo')}</div>
                <div class="cc-sequence-meta-grid compact">
                  <div class="cc-sequence-stat"><span>${selectedSequence.length || 0}</span><small>bp</small></div>
                  <div class="cc-sequence-stat"><span>${selectedDeep.analysis ? selectedDeep.analysis.gc.toFixed(1) : 'N/D'}</span><small>GC%</small></div>
                  <div class="cc-sequence-stat"><span>${selectedDeep.cai != null ? selectedDeep.cai.toFixed(2) : 'N/D'}</span><small>CAI</small></div>
                  <div class="cc-sequence-stat"><span>${this._escapeHtml(selectedPart.properties?.sequence ? 'manual' : selectedResolution?.source || 'n/d')}</span><small>fuente</small></div>
                </div>
                <div class="cc-seq-chip-row">${this._renderSequenceAlertChips(selectedDeep.alerts, 4)}</div>
                <div class="cc-seq-chip-row">${this._renderSequenceMotifChips(selectedDeep.motifs, 6)}</div>
                <div class="cc-seq-mini-lab">
                  <div><strong>ORFs:</strong> ${selectedDeep.analysis?.orfs?.length || 0} · <strong>repeats:</strong> ${selectedDeep.analysis?.repeats?.length || 0}</div>
                  <div><strong>Proteína:</strong> ${selectedDeep.proteinSummary ? `${selectedDeep.proteinSummary.length} aa · MW ${selectedDeep.proteinSummary.mw ? selectedDeep.proteinSummary.mw.toFixed(0) : 'N/D'} Da · pI ${selectedDeep.proteinSummary.pi ? selectedDeep.proteinSummary.pi.toFixed(2) : 'N/D'}` : 'N/D'}</div>
                  <div><strong>Primers QC:</strong> ${selectedDeep.primers?.forward?.sequence ? `${this._escapeHtml(selectedDeep.primers.forward.sequence)} / ${this._escapeHtml(selectedDeep.primers.reverse.sequence)}` : 'pendiente'}</div>
                </div>
                <div class="cc-sequence-box">${selectedSequence ? this._escapeHtml(this._formatSequenceBlocks(selectedSequence)) : 'La parte seleccionada no tiene secuencia resuelta todavía.'}</div>
              ` : '<div class="cc-wb-empty">Selecciona una parte para editar o inspeccionar su secuencia.</div>'}
            </div>
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Matriz masiva por parte</div>
              <div class="cc-wb-scroll cc-seq-matrix">${matrixRowsHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Flags priorizados de secuencia</div>
              <div class="cc-wb-scroll cc-seq-issues">${issueHtml}</div>
            </div>
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Codones, ORFs y proteína</div>
              <div class="cc-seq-codon-grid">${codonHtml}</div>
              <div class="cc-wb-scroll cc-seq-orf-list">${orfHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Digest y sitios de restricción</div>
              <div class="cc-wb-scroll cc-seq-digest-list">${digestHtml}</div>
            </div>
          </div>
          <div class="cc-wb-panel">
            <div class="cc-wb-panel-title">Visor por fragmento y preparación de assembly</div>
            <div class="cc-wb-scroll cc-assembly-stack">${fragmentSequencesHtml}</div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'simulation') {
        const sim = this._computeSimulationPreview(analytics);
        const runtimeState = this.runtimeSimulationState;
        const cards = sim.tuList.length ? sim.tuList.map(tu => `
          <div class="cc-sim-card">
            <div class="cc-sim-card-head">
              <div>
                <div class="cc-wb-list-title">${this._escapeHtml(tu.name)}</div>
                <div class="cc-wb-list-meta">Respuesta esperada: ${this._escapeHtml(tu.response)}</div>
              </div>
            </div>
            <div class="cc-sim-metrics">
              <div class="cc-sim-metric"><span>${tu.outputScore}/100</span><small>Salida</small></div>
              <div class="cc-sim-metric"><span>${tu.leakageScore}/100</span><small>Leakiness</small></div>
              <div class="cc-sim-metric"><span>${tu.tunability}/100</span><small>Tunability</small></div>
            </div>
            <div class="cc-wb-list-meta">${tu.parts.map(part => this._escapeHtml(part.name)).join(' · ')}</div>
          </div>
        `).join('') : '<div class="cc-wb-empty">No hay unidades transcripcionales suficientes para simular una prelectura funcional.</div>';
        const runtimeSummary = runtimeState.summary;
        const runtimeHtml = runtimeState.status === 'loading'
          ? `<div class="cc-sim-card"><div class="cc-wb-list-title">Ejecutando ${this._escapeHtml(String(runtimeState.kind || 'ode').toUpperCase())}</div><div class="cc-wb-list-meta">Worker/runtime en curso con parámetros derivados del circuito actual.</div></div>`
          : runtimeState.status === 'error'
            ? `<div class="cc-wb-empty">${this._escapeHtml(runtimeState.error || 'No se pudo ejecutar la simulación.')}</div>`
            : runtimeState.status === 'ready' && runtimeSummary
              ? `
                <div class="cc-sim-runtime-grid">
                  <div class="cc-sim-metric"><span>${runtimeSummary.peakProtein}</span><small>Peak protein nM</small></div>
                  <div class="cc-sim-metric"><span>${runtimeSummary.endpointFluorescence}</span><small>End fluorescence</small></div>
                  <div class="cc-sim-metric"><span>${runtimeSummary.halfTime ?? 'N/D'}</span><small>t1/2 min</small></div>
                  <div class="cc-sim-metric"><span>${runtimeSummary.noiseCv ?? 'N/D'}</span><small>Noise CV</small></div>
                </div>
                <div class="cc-wb-checklist">
                  <div class="cc-wb-check">Backend real: ${this._escapeHtml(runtimeSummary.backend)}</div>
                  <div class="cc-wb-check">Tiempo de ejecución: ${this._escapeHtml(`${runtimeSummary.elapsedMs.toFixed(0)} ms`)}</div>
                  <div class="cc-wb-check">${this._escapeHtml(runtimeSummary.message || 'Sin mensaje adicional.')}</div>
                  ${runtimeState.model ? `<div class="cc-wb-check">Modelo: k_txn ${runtimeState.model.k_txn} · k_tln ${runtimeState.model.k_tln} · d_mRNA ${runtimeState.model.d_mRNA} · d_protein ${runtimeState.model.d_protein}</div>` : ''}
                </div>
                <div class="cc-wb-scroll cc-audit-grid">
                  ${runtimeSummary.checkpoints.map(point => `
                    <div class="cc-audit-card ready">
                      <div class="cc-wb-list-title">t = ${this._escapeHtml(point.t.toFixed(1))} min</div>
                      <div class="cc-wb-list-meta">Protein ${this._escapeHtml(point.protein.toFixed(1))} nM · Fluorescence ${this._escapeHtml(point.fluorescence.toFixed(1))}</div>
                    </div>
                  `).join('')}
                </div>
              `
              : '<div class="cc-wb-empty">Lanza una ODE o SSA real sobre el worker/runtime para obtener una predicción ejecutada, no solo heurística.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Pre-screen funcional</div>
              <div class="cc-sim-hero">
                <div class="cc-sim-hero-title">${this._escapeHtml(sim.verdict)}</div>
                <div class="cc-sim-hero-meta">Flag dominante: ${this._escapeHtml(sim.globalRisk)}</div>
              </div>
              <div class="cc-wb-checklist">
                <div class="cc-wb-check">Salida global aproximada: ${analytics.observability >= 60 ? 'alta' : analytics.observability >= 35 ? 'media' : 'baja'}</div>
                <div class="cc-wb-check">Controlabilidad: ${analytics.controllability}/100</div>
                <div class="cc-wb-check">Burden estimado: ${analytics.burdenScore}/100</div>
              </div>
              <div class="cc-assembly-actions">
                <button type="button" class="cc-wb-mini-btn" data-run-runtime-simulation="ode">Ejecutar ODE real</button>
                <button type="button" class="cc-wb-mini-btn" data-run-runtime-simulation="ssa">Ejecutar SSA real</button>
              </div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Unidades transcripcionales</div>
              <div class="cc-wb-scroll">${cards}</div>
            </div>
          </div>
          <div class="cc-wb-panel">
            <div class="cc-wb-panel-title">Resultado del runtime</div>
            ${runtimeHtml}
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'experiment') {
        const plan = this._computeExperimentPlan(activeHost, analytics);
        const assembly = this._computeAssemblyPlan(activeHost, analytics);
        const packetState = this.experimentPacketState;
        const packetHtml = packetState.status === 'loading'
          ? '<div class="cc-sim-card"><div class="cc-wb-list-title">Generando packet experimental</div><div class="cc-wb-list-meta">Creando protocolo, checklist y tareas mínimas en Lab Notebook.</div></div>'
          : packetState.status === 'error'
            ? `<div class="cc-wb-empty">${this._escapeHtml(packetState.error || 'No se pudo crear el packet experimental.')}</div>`
            : packetState.status === 'ready' && packetState.summary
              ? `
                <div class="cc-exp-packet">
                  <div class="cc-exp-packet-head">
                    <div>
                      <div class="cc-wb-list-title">${this._escapeHtml(packetState.title)}</div>
                      <div class="cc-wb-list-meta">Protocol ID ${this._escapeHtml(packetState.protocolId)} · ${this._escapeHtml(new Date(packetState.createdAt).toLocaleString())}</div>
                    </div>
                    <button type="button" class="cc-wb-mini-btn" data-open-lab-notebook="1">Abrir protocolo</button>
                  </div>
                  <div class="cc-sim-runtime-grid">
                    <div class="cc-sim-metric"><span>${packetState.summary.fragmentCount}</span><small>fragmentos</small></div>
                    <div class="cc-sim-metric"><span>${packetState.summary.taskCount}</span><small>tareas</small></div>
                    <div class="cc-sim-metric"><span>${packetState.summary.controls}</span><small>controles</small></div>
                    <div class="cc-sim-metric"><span>${packetState.summary.constructKb}</span><small>kb</small></div>
                  </div>
                  <div class="cc-wb-checklist">
                    <div class="cc-wb-check">Host: ${this._escapeHtml(packetState.summary.host)}</div>
                    <div class="cc-wb-check">Readout: ${this._escapeHtml(packetState.summary.readout)}</div>
                    <div class="cc-wb-check">Assembly dominante: ${this._escapeHtml(packetState.summary.dominantMethod)}</div>
                    <div class="cc-wb-check">Timeline cargado: ${this._escapeHtml(String(packetState.summary.timelineSteps))} hitos</div>
                  </div>
                </div>
              `
              : '<div class="cc-wb-empty">Genera un packet experimental real para persistir protocolo, checklist y tareas mínimas en el Lab Notebook.</div>';
        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Diseño experimental</div>
              <div class="cc-exp-hero">
                <div class="cc-exp-hero-title">${this._escapeHtml(plan.assay.host)}</div>
                <div class="cc-exp-hero-meta">${this._escapeHtml(plan.assay.format)} · ${this._escapeHtml(plan.assay.replicates)}</div>
              </div>
              <div class="cc-wb-fact"><strong>Readout:</strong> ${this._escapeHtml(plan.readout)}</div>
              <div class="cc-wb-fact"><strong>Medio sugerido:</strong> ${this._escapeHtml(plan.assay.media)}</div>
              <div class="cc-wb-fact"><strong>Modo del circuito:</strong> ${plan.hasInducible ? 'inducible / dinámico' : 'constitutivo / estable'}</div>
              <div class="cc-assembly-actions cc-experiment-actions">
                <button type="button" class="cc-wb-mini-btn" data-create-experiment-packet="1">Crear packet en Lab Notebook</button>
                <button type="button" class="cc-wb-mini-btn" data-open-lab-notebook="1">Abrir Lab Notebook</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Protocol Generator">Protocol Generator</button>
                <button type="button" class="cc-wb-mini-btn" data-open-tool-panel="Primer Designer">Primer Designer</button>
              </div>
              ${this._renderExperimentRunbookBoard(plan, assembly, packetState)}
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Salida operativa</div>
              ${packetHtml}
            </div>
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Timeline sugerido</div>
              ${this._renderExperimentTimelineVisual(plan)}
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Controles y preflight</div>
              ${this._renderExperimentPlateVisual(plan, assembly)}
              <div class="cc-wb-checklist">
                ${plan.controls.map(item => `<div class="cc-wb-check">${this._escapeHtml(item)}</div>`).join('')}
                <div class="cc-wb-check">Assembly dominante: ${this._escapeHtml(assembly.dominantMethod)} con ${(assembly.constructBp / 1000).toFixed(1)} kb estimados.</div>
                <div class="cc-wb-check">Fragmentos previstos: ${this._escapeHtml(String(assembly.fragmentCards.length || 1))}.</div>
                <div class="cc-wb-check">Normalizar señal por biomasa o conteo celular para comparar variantes.</div>
                <div class="cc-wb-check">Registrar burden y viabilidad ${plan.hasGrowthImpact ? 'como variable crítica' : 'como control de rutina'}.</div>
                <div class="cc-wb-check">Conservar una condición de referencia para comparar futuras iteraciones del circuito.</div>
              </div>
            </div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'compare') {
        const savedCandidates = this.savedDesigns.map(entry => ({
          key: `saved:${entry.id}`,
          kind: 'saved',
          label: entry.name,
          design: entry.design,
          detail: `Guardado ${new Date(entry.savedAt).toLocaleString()} · ${entry.partCount} partes`,
          savedId: entry.id,
        }));
        const candidates = [
          {
            key: 'current',
            kind: 'current',
            label: 'Actual',
            design: this._cloneDesignState(),
            detail: 'Diseño activo en el canvas',
          },
          ...this.variantCache.map((variant, index) => ({
            key: `variant:${index}`,
            kind: 'variant',
            label: variant.label,
            design: variant.design,
            detail: variant.description,
          })),
          ...savedCandidates,
        ].map(candidate => ({
          ...candidate,
          scoreCard: this._scoreDesignCandidate(candidate.label, candidate.design, activeHost),
        })).sort((a, b) => b.scoreCard.overall - a.scoreCard.overall);

        const best = candidates[0] || null;
        const cardsHtml = candidates.length ? candidates.map(candidate => `
          <div class="cc-compare-card ${candidate.key === best?.key ? 'best' : ''}">
            <div class="cc-compare-card-head">
              <div>
                <div class="cc-wb-list-title">${this._escapeHtml(candidate.label)}</div>
                <div class="cc-wb-list-meta">${this._escapeHtml(candidate.detail)}</div>
              </div>
              <div class="cc-compare-card-actions">
                ${candidate.kind !== 'current' ? `<button type="button" class="cc-wb-mini-btn" data-load-comparison-candidate="${candidate.key}">Cargar</button>` : ''}
                ${candidate.kind === 'saved' ? `<button type="button" class="cc-wb-mini-btn" data-delete-saved-design-id="${candidate.savedId}">Eliminar</button>` : ''}
              </div>
            </div>
            <div class="cc-compare-grid">
              <div class="cc-compare-metric"><span>${candidate.scoreCard.overall}</span><small>overall</small></div>
              <div class="cc-compare-metric"><span>${candidate.scoreCard.signalScore}</span><small>señal</small></div>
              <div class="cc-compare-metric"><span>${candidate.scoreCard.buildability}</span><small>build</small></div>
              <div class="cc-compare-metric"><span>${candidate.scoreCard.safetyScore}</span><small>safety</small></div>
            </div>
            <div class="cc-wb-list-meta">${this._escapeHtml(candidate.scoreCard.reasons.join(' · '))}</div>
          </div>
        `).join('') : '<div class="cc-wb-empty">No hay suficientes diseños para comparar.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Recomendación de construcción</div>
              <div class="cc-compare-hero">
                <div class="cc-compare-hero-title">${this._escapeHtml(best?.label || 'Sin candidato')}</div>
                <div class="cc-compare-hero-meta">${best ? `Overall ${best.scoreCard.overall}/100 · buildability ${best.scoreCard.buildability}/100` : 'Añade un diseño base para activar la comparación.'}</div>
              </div>
              <div class="cc-wb-checklist">
                ${best ? best.scoreCard.reasons.map(item => `<div class="cc-wb-check">${this._escapeHtml(item)}</div>`).join('') : '<div class="cc-wb-check">Sin candidatos evaluables todavía.</div>'}
                ${best ? `<div class="cc-wb-check">Método dominante: ${this._escapeHtml(best.scoreCard.assembly.dominantMethod)}</div>` : ''}
                ${best ? `<div class="cc-wb-check">Host fit estimado: ${best.scoreCard.hostFit}/100</div>` : ''}
              </div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Criterio de scoring</div>
              <div class="cc-compare-actions">
                <button type="button" class="cc-wb-mini-btn" data-save-current-design="1">Guardar diseño actual</button>
                <button type="button" class="cc-wb-mini-btn" data-open-design-review="1">Abrir Design Review</button>
              </div>
              <div class="cc-wb-checklist">
                <div class="cc-wb-check">Signal score: observabilidad y controlabilidad esperadas.</div>
                <div class="cc-wb-check">Buildability: readiness plasmídica, feasibility de ensamblaje y ajuste a host.</div>
                <div class="cc-wb-check">Safety: burden, BSL y presencia de aislamiento funcional.</div>
              </div>
            </div>
          </div>
          <div class="cc-wb-panel">
            <div class="cc-wb-panel-title">Ranking de diseños</div>
            <div class="cc-wb-scroll cc-compare-stack">${cardsHtml}</div>
          </div>
        `;
        return;
      }

      if (this.workbenchTab === 'resources') {
        const resources = this._computeContextualResources(activeHost, analytics);
        const toolsHtml = resources.tools.length ? resources.tools.map(tool => `
          <div class="cc-resource-card">
            <div>
              <div class="cc-wb-list-title">${this._escapeHtml(tool.icon || '')} ${this._escapeHtml(tool.name)}</div>
              <div class="cc-wb-list-meta">${this._escapeHtml(tool.group)} · ${this._escapeHtml(tool.desc)}</div>
            </div>
            <div class="cc-resource-score">${tool.score}</div>
          </div>
        `).join('') : '<div class="cc-wb-empty">No hay herramientas contextuales suficientes para este circuito.</div>';
        const papersHtml = resources.papers.length ? resources.papers.map(paper => `
          <div class="cc-resource-card literature">
            <div>
              <div class="cc-wb-list-title">${this._escapeHtml(paper.title)}</div>
              <div class="cc-wb-list-meta">${this._escapeHtml(paper.journal)} · ${paper.year} · DOI ${this._escapeHtml(paper.doi)}</div>
              <div class="cc-wb-list-meta">${this._escapeHtml(paper.authors)}</div>
            </div>
            <div class="cc-resource-score">${paper.score}</div>
          </div>
        `).join('') : '<div class="cc-wb-empty">No se encontraron artículos suficientemente alineados con el circuito actual.</div>';

        contentEl.innerHTML = `
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Herramientas relacionadas</div>
              <div class="cc-wb-scroll">${toolsHtml}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Literatura contextual</div>
              <div class="cc-wb-scroll">${papersHtml}</div>
            </div>
          </div>
        `;
        return;
      }

      const metrics = [
        { label: 'Partes', value: this.parts.length, tone: 'blue' },
        { label: 'TUs', value: analytics.tuCount, tone: 'green' },
        { label: 'Conexiones', value: this.connections.length, tone: 'violet' },
        { label: 'Burden', value: `${analytics.burdenScore}/100`, tone: analytics.burdenScore >= 70 ? 'red' : 'amber' },
        { label: 'Observabilidad', value: `${analytics.observability}/100`, tone: analytics.observability >= 60 ? 'green' : 'amber' },
        { label: 'Plasmid readiness', value: `${analytics.plasmidReadiness}/100`, tone: analytics.plasmidReadiness >= 75 ? 'green' : 'amber' },
      ];
      const recommendations = analytics.recommendations.length ? analytics.recommendations.map(rec => `
        <div class="cc-wb-rec ${rec.severity}">
          <div>
            <div class="cc-wb-rec-title">${this._escapeHtml(rec.title)}</div>
            <div class="cc-wb-rec-detail">${this._escapeHtml(rec.detail)}</div>
          </div>
          ${rec.actionType ? `<button type="button" class="cc-wb-mini-btn" data-add-part="${rec.actionType}">${this._escapeHtml(rec.actionLabel || 'Añadir')}</button>` : ''}
          ${rec.moduleId ? `<button type="button" class="cc-wb-mini-btn" data-add-module="${rec.moduleId}">${this._escapeHtml(rec.actionLabel || 'Insertar')}</button>` : ''}
        </div>
      `).join('') : '<div class="cc-wb-empty">No hay recomendaciones urgentes. El diseño está razonablemente balanceado para la metadata disponible.</div>';

      contentEl.innerHTML = `
        <div class="cc-wb-grid">
          <div class="cc-wb-metrics">
            ${metrics.map(metric => `
              <div class="cc-wb-metric ${metric.tone}">
                <div class="cc-wb-metric-value">${this._escapeHtml(metric.value)}</div>
                <div class="cc-wb-metric-label">${this._escapeHtml(metric.label)}</div>
              </div>
            `).join('')}
          </div>
          <div class="cc-wb-grid two-up">
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Contexto del diseño</div>
              <div class="cc-wb-fact"><strong>Host sugerido:</strong> ${this._escapeHtml(analytics.hostConsensus)}</div>
              <div class="cc-wb-fact"><strong>BSL máximo:</strong> BSL-${analytics.maxBsl}</div>
              <div class="cc-wb-fact"><strong>Evidencia dominante:</strong> ${this._escapeHtml(analytics.evidenceTop)}</div>
              <div class="cc-wb-fact"><strong>Tags de compatibilidad:</strong> ${analytics.compatibilityTags.length ? analytics.compatibilityTags.map(tag => this._escapeHtml(tag)).join(', ') : 'sin anotar'}</div>
              <div class="cc-wb-fact"><strong>Parte seleccionada:</strong> ${this._escapeHtml(this.selectedPart?.name || 'ninguna')}</div>
            </div>
            <div class="cc-wb-panel">
              <div class="cc-wb-panel-title">Acciones sugeridas</div>
              <div class="cc-wb-scroll">${recommendations}</div>
            </div>
          </div>
        </div>
      `;
    }

    // ────────────────────────────────────────────────────────────
    // Code Generation / Import
    // ────────────────────────────────────────────────────────────
    _buildBioScriptCode() {
      if (this.parts.length === 0) {
        return '';
      }

      const sorted = [...this.parts].sort((a, b) => a.x - b.x);
      let code = '// Generado por SynBio Studio Circuit Canvas\n';
      code += 'circuit canvas_circuit {\n';
      const passport = this.activeChassisContext?.passport;
      const hostName = passport?.declaredToken || String(this.activeChassisContext?.name || this.selectedHostProfile || 'E_coli').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
      code += `    host: "${hostName}";\n\n`;
      if (passport) {
        const previousLevel = String(this.currentCode || '').match(/^\s*biosafety\s*:\s*BSL-([1-4])/m)?.[1];
        code += `    biosafety: BSL-${Math.max(Number(previousLevel || 1), passport.organism.bsl)}\n\n`;
      }

      for (const part of sorted) {
        const props = part.properties;
        const semanticType = this._semanticType(part);
        code += `    // trace: ${part.trace?.source || 'canvas'}${part.trace?.sourceLine ? `@L${part.trace.sourceLine}` : ''}\n`;
        switch (semanticType) {
          case 'promoter':
            code += `    promoter ${part.name};\n`;
            break;
          case 'rbs':
            code += `    rbs ${part.name};\n`;
            break;
          case 'cds':
            code += `    gene ${part.name}: Protein = ${props.product || part.name};\n`;
            break;
          case 'terminator':
            code += `    terminator ${part.name};\n`;
            break;
          case 'reporter':
            code += `    gene ${part.name}: Protein = ${props.registry || 'GFP'};\n`;
            break;
          case 'enhancer':
            code += `    enhancer ${part.name};\n`;
            break;
          case 'riboswitch':
            code += `    riboswitch ${part.name};\n`;
            break;
          case 'aptamer':
            code += `    aptamer ${part.name};\n`;
            break;
          case 'ribozyme':
            code += `    ribozyme ${part.name};\n`;
            break;
          case 'spacer':
            code += `    spacer ${part.name};\n`;
            break;
          case 'scar':
            code += `    scar ${part.name};\n`;
            break;
          case 'linker':
            code += `    linker ${part.name};\n`;
            break;
          case 'sgrna':
            code += `    sgrna ${part.name};\n`;
            break;
          case 'signal_peptide':
            code += `    signal_peptide ${part.name};\n`;
            break;
          case 'degron':
            code += `    degron ${part.name};\n`;
            break;
          case 'enzyme':
            code += `    gene ${part.name}: Protein = ${props.product || part.name};\n`;
            break;
          case 'operator':
            code += `    operator ${part.name};\n`;
            break;
          case 'origin':
            code += `    origin ${part.name};\n`;
            break;
          case 'selection_marker':
            code += `    marker ${part.name};\n`;
            break;
          case 'insulator':
            code += `    insulator ${part.name};\n`;
            break;
          default:
            code += `    // ${part.type}: ${part.name}\n`;
        }
      }

      // Connections
      if (this.connections.length > 0) {
        code += '\n    // Regulatory connections\n';
        for (const conn of this.connections) {
          const from = this.parts.find(p => p.id === conn.from);
          const to = this.parts.find(p => p.id === conn.to);
          if (from && to) {
            const op = conn.type === 'repression' ? '~>' : '->';
            code += `    ${from.name} ${op} ${to.name};\n`;
          }
        }
      }

      code += '}\n';
      return passport && window.HostSystemContext ? window.HostSystemContext.attach(code, passport, passport.declaredToken) : code;
    }

    buildBioScriptCode() {
      return this._buildBioScriptCode();
    }

    _generateCode() {
      const code = this._buildBioScriptCode();
      if (!code) {
        if (typeof window._synbioLog === 'function') window._synbioLog('No hay partes en el canvas', 'warn');
        return '';
      }

      // Send to editor
      if (window._synbioState?.editor) {
        const editor = window._synbioState.editor;
        const model = editor.getModel();
        if (model) {
          model.setValue(code);
        }
        document.getElementById('editorContainer').style.display = '';
        document.querySelector('.welcome-view')?.style.setProperty('display', 'none');
        if (typeof window._synbioLog === 'function') window._synbioLog('Código BioScript generado desde canvas ✓', 'success');
      }
      return code;
    }

    _importFromCode() {
      const editor = window._synbioState?.editor;
      if (!editor) return;

      const code = editor.getModel()?.getValue() || '';
      if (!code.trim()) return;

      this.syncFromCode(code, { source: 'editor-import' });
    }

    syncFromCode(code, options) {
      if (!code || typeof code !== 'string') {
        this.clear();
        return;
      }

      if (options?.trackUndo !== false) this._saveUndo();
      this.parts = [];
      this.connections = [];
      this.nextId = 1;
      this.selectedPartIds = new Set();

      // Use SBOLVisual advanced parser if available
      const SV = window.SBOLVisual;
      if (SV && SV.parseBioScript) {
        const design = SV.parseBioScript(code);
        if (design && design.circuits.length > 0) {
          let xPos = 40;
          for (const circ of design.circuits) {
            for (const part of circ.parts) {
              const type = SBOL_GLYPHS[part.type] ? part.type : 'cds';
              const glyph = SBOL_GLYPHS[type];
              const w = glyph ? glyph.width : 50;
              this._addPart(type, xPos, this.backboneY - 40, part.name, {
                source: options?.source || 'code-import',
                silent: true,
                skipUndo: true,
              });
              xPos += w + 15;
            }
            // Import regulation connections
            for (const conn of circ.connections) {
              const fromP = this.parts.find(p => p.name === conn.from);
              const toP = this.parts.find(p => p.name === conn.to);
              if (fromP && toP) {
                this.connections.push({
                  from: fromP.id,
                  to: toP.id,
                  type: conn.type === 'repression' ? 'repression' : 'activation',
                  label: conn.type === 'repression' ? CONNECTION_TYPES.repression.glyph : CONNECTION_TYPES.activation.glyph,
                });
              }
            }
            xPos += 40; // gap between circuits
          }
          this.selectedPart = null;
          this.selectedPartIds = new Set();
          this._fitView();
          this._refreshOperationalState();
          this._updateWorkbench();
          this._render();
          if (typeof window._synbioLog === 'function') window._synbioLog(`Importadas ${this.parts.length} partes (SBOL Visual 3.0 parser) ✓`, 'success');
          return;
        }
      }

      // Fallback: basic regex parsing
      let xPos = 40;
      const lines = code.split('\n');

      for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex];
        const trimmed = line.replace(/\/\/.*$/, '').trim();
        if (!trimmed) continue;

        let m;

        // All part types with name or registry
        m = trimmed.match(/^(promoter|enhancer|rbs|spacer|scar|linker|cds|gene|terminator|operator|reporter|origin|insulator|riboswitch|aptamer|ribozyme|sgrna|signal_peptide|degron|enzyme|selection_marker|marker)\s*[:=]?\s*(\w+)?/i);
        if (m) {
          const rawType = m[1].toLowerCase();
          const type = rawType === 'gene' ? 'cds' : rawType === 'marker' ? 'selection_marker' : rawType;
          const name = m[2] || type;
          const glyphType = SBOL_GLYPHS[type] ? type : 'cds';
          const glyph = SBOL_GLYPHS[glyphType];
          const w = glyph ? glyph.width : 50;
          this._addPart(glyphType, xPos, this.backboneY - 40, name, {
            source: options?.source || 'code-import',
            sourceLine: lineIndex + 1,
            silent: true,
            skipUndo: true,
          });
          xPos += w + 15;
          continue;
        }

        // Kill switch / safety patterns
        if (/kill_switch|safety_module/i.test(trimmed)) {
          this._addPart('operator', xPos, this.backboneY - 40, 'kill_switch', {
            source: options?.source || 'code-import',
            sourceLine: lineIndex + 1,
            silent: true,
            skipUndo: true,
          });
          xPos += 65;
          continue;
        }

        // Regulation: A -> B / A ~> B
        m = trimmed.match(/^(\w+)\s*(->|~>)\s*(\w+)/);
        if (m) {
          const fromP = this.parts.find(p => p.name === m[1]);
          const toP = this.parts.find(p => p.name === m[3]);
          if (fromP && toP) {
            this.connections.push({
              from: fromP.id,
              to: toP.id,
              type: m[2] === '~>' ? 'repression' : 'activation',
              label: m[2] === '~>' ? CONNECTION_TYPES.repression.glyph : CONNECTION_TYPES.activation.glyph,
            });
          }
        }
      }

      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this._fitView();
      this._refreshOperationalState();
      this._updateWorkbench();
      this._render();
      if (typeof window._synbioLog === 'function') window._synbioLog(`Importadas ${this.parts.length} partes desde código ✓`, 'success');
    }

    // ────────────────────────────────────────────────────────────
    // Export (PNG + SVG via SBOLVisual)
    // ────────────────────────────────────────────────────────────
    _exportImage() {
      const link = document.createElement('a');
      link.download = 'circuit-design.png';
      link.href = this.canvas.toDataURL('image/png');
      link.click();
      if (typeof window._synbioLog === 'function') window._synbioLog('Circuito exportado como PNG ✓', 'success');
    }

    _exportSVG() {
      const SV = window.SBOLVisual;
      if (!SV) return;
      // Build a design from current canvas parts
      const design = {
        circuits: [{
          name: 'canvas_circuit',
          type: 'circuit',
          parts: this.parts.map(p => ({ type: this._semanticType(p), name: p.name, registryId: p.properties?.registry || p.properties?.registryId || null, direction: 'forward' })),
          connections: this.connections.map(c => {
            const fromP = this.parts.find(pp => pp.id === c.from);
            const toP = this.parts.find(pp => pp.id === c.to);
            return { from: fromP?.name || '', to: toP?.name || '', type: c.type || 'activation' };
          }),
          meta: {},
        }],
      };
      const layout = SV.layoutDesign(design);
      if (layout) SV.exportSVG(layout, 'circuit-sbol-visual.svg');
    }

    _fitView() {
      if (this.parts.length === 0) { this.pan = { x: 40, y: 60 }; this.zoom = 1; return; }
      this._fitBounds(this._getSelectionBounds(this.parts), { padding: 56, bottomPadding: 76 });
    }

    _fitSelectionView(options = {}) {
      const selected = this._getSelectedParts();
      if (!selected.length) return this._fitView();
      this._fitBounds(this._getSelectionBounds(selected), {
        padding: options.padding ?? 64,
        bottomPadding: options.bottomPadding ?? 78,
        render: options.render,
      });
    }

    _fitBounds(bounds, options = {}) {
      if (!bounds) return;
      const padding = options.padding ?? 56;
      const bottomPadding = options.bottomPadding ?? padding;
      const minX = bounds.minX - padding;
      const minY = bounds.minY - padding;
      const maxX = bounds.maxX + padding;
      const maxY = bounds.maxY + bottomPadding;
      const dpr = window.devicePixelRatio || 1;
      const cw = this.canvas.width / dpr;
      const ch = this.canvas.height / dpr;
      const rangeX = Math.max(maxX - minX, 1);
      const rangeY = Math.max(maxY - minY, 1);
      if (!Number.isFinite(cw) || !Number.isFinite(ch) || cw < 80 || ch < 80) {
        this.zoom = 1;
        this.pan = { x: 40, y: 80 };
        if (options.render !== false) this._render();
        return;
      }
      const scaleX = cw / rangeX;
      const scaleY = ch / rangeY;
      this.zoom = Math.max(0.18, Math.min(scaleX, scaleY, 2.25) * 0.92);
      this.pan.x = (cw - rangeX * this.zoom) / 2 - minX * this.zoom;
      this.pan.y = (ch - rangeY * this.zoom) / 2 - minY * this.zoom;
      if (!Number.isFinite(this.zoom) || !Number.isFinite(this.pan.x) || !Number.isFinite(this.pan.y)) {
        this.zoom = 1;
        this.pan = { x: 40, y: 80 };
      }
      if (options.render !== false) this._render();
    }

    _refreshOperationalState() {
      const AL = window.AutoLayout;
      if (AL && AL.detectTranscriptionUnits) {
        this.transcriptionUnits = AL.detectTranscriptionUnits(this.parts.map(part => ({
          type: this._semanticType(part),
          name: part.name,
          _ref: part,
        })));
      } else {
        this.transcriptionUnits = { tus: [], orphans: [] };
      }

      const code = this._buildBioScriptCode();
      this.currentCode = code;
      const markers = [];
      if (window.BioDiagnostics && code && code.length > 10) {
        try {
          const bioMarkers = window.BioDiagnostics.runDiagnostics(code) || [];
          markers.push.apply(markers, bioMarkers);
        } catch (_) { }
      }

      const cards = [];
      if (this.transcriptionUnits.orphans.length > 0) {
        cards.push({ severity: 'warning', message: `Hay ${this.transcriptionUnits.orphans.length} partes fuera de unidades transcripcionales; el autolayout las deja como huérfanas.` });
      }
      if (this.parts.length > 0 && !this.parts.some(part => this._isSemanticType(part, 'promoter'))) {
        cards.push({ severity: 'warning', message: 'El diseño no contiene promotores; la expresión resultante es incompleta.' });
      }
      if (this.connections.some(conn => conn.type === 'regulation')) {
        cards.push({ severity: 'info', message: 'Hay conexiones regulatorias sin polaridad definida; conviene marcarlas como activación o represión.' });
      }
      markers.forEach(marker => {
        cards.push({
          severity: marker.severity === 'error' ? 'error' : 'warning',
          message: marker.message || marker.code || 'Regla biológica activada',
          marker: marker,
        });
      });

      const partMatches = {};
      this.parts.forEach(part => {
        const lowerName = String(part.name || '').toLowerCase();
        const lowerRegistry = String(part.properties?.registry || '').toLowerCase();
        cards.forEach(card => {
          const message = String(card.message || '').toLowerCase();
          if (!message) return;
          if ((lowerName && message.includes(lowerName)) || (lowerRegistry && message.includes(lowerRegistry))) {
            const prev = partMatches[part.id];
            if (card.severity === 'error' || !prev || prev === 'info') {
              partMatches[part.id] = card.severity;
            } else if (card.severity === 'warning' && prev !== 'error') {
              partMatches[part.id] = 'warning';
            }
          }
        });
      });

      const summary = {
        errors: cards.filter(card => card.severity === 'error').length,
        warnings: cards.filter(card => card.severity === 'warning').length,
        infos: cards.filter(card => card.severity === 'info').length,
      };

      this.validationState = { markers: markers, cards: cards, partMatches: partMatches, summary: summary };
    }

    _rulesForPart(part) {
      const cards = this.validationState.cards || [];
      const partId = part?.id;
      const lowerName = String(part?.name || '').toLowerCase();
      const lowerRegistry = String(part?.properties?.registry || '').toLowerCase();
      return cards.filter(card => {
        const message = String(card.message || '').toLowerCase();
        return (this.validationState.partMatches?.[partId] && (message.includes(lowerName) || (lowerRegistry && message.includes(lowerRegistry))))
          || (!message && this.validationState.partMatches?.[partId]);
      });
    }

    _escapeHtml(value) {
      return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    _emitChange() {
      this._refreshOperationalState();
      this._updateWorkbench();
      this._scheduleLiveSimulation();
      const selectionDetail = this._getSelectionDetail('change');
      // Notify app of circuit change
      window.dispatchEvent(new CustomEvent('circuit-canvas-change', {
        detail: {
          parts: this.parts,
          connections: this.connections,
          code: this.currentCode,
          validation: this.validationState,
          transcriptionUnits: this.transcriptionUnits,
          selection: selectionDetail.selectedPartIds,
          selectedPartIds: selectionDetail.selectedPartIds,
          selectedCount: selectionDetail.selectedCount,
          selectionMode: selectionDetail.selectionMode,
          wholeCircuit: selectionDetail.wholeCircuit,
          viewOptions: { ...this.viewOptions },
        }
      }));
    }

    _getSelectionDetail(reason = 'selection') {
      const selectedParts = this._getSelectedParts();
      const selectedPartIds = selectedParts.map(part => part.id);
      const wholeCircuit = this.parts.length > 0 && selectedPartIds.length === this.parts.length;
      const selectionMode = wholeCircuit
        ? 'circuit'
        : selectedPartIds.length > 1
          ? 'multi'
          : selectedPartIds.length === 1
            ? 'single'
            : 'none';
      return {
        reason,
        parts: this.parts,
        connections: this.connections,
        selectedParts,
        selectedPartIds,
        selection: selectedPartIds,
        selectedCount: selectedPartIds.length,
        totalParts: this.parts.length,
        selectionMode,
        wholeCircuit,
        activeChassisContext: this.activeChassisContext || null,
        viewOptions: { ...this.viewOptions },
      };
    }

    _emitSelectionChange(reason = 'selection') {
      window.dispatchEvent(new CustomEvent('circuit-canvas-selection-change', {
        detail: this._getSelectionDetail(reason),
      }));
    }

    _openNetworkForSelection() {
      const detail = this._getSelectionDetail('open-network');
      if (window.NetworkDiagram?.showForSelection) {
        window.NetworkDiagram.showForSelection(detail.selectedPartIds, detail);
      } else if (window.NetworkDiagram?.toggle) {
        window.NetworkDiagram.toggle();
      }
      this._emitSelectionChange('open-network');
    }

    _centerOnPart(part) {
      if (!part || !this.canvas) return;
      const pixelRatio = window.devicePixelRatio || 1;
      const viewportWidth = this.canvas.width / pixelRatio;
      const viewportHeight = this.canvas.height / pixelRatio;
      const centerX = part.x + part.width / 2;
      const centerY = part.y + part.height / 2;
      this.zoom = Math.max(0.7, Math.min(this.zoom || 1, 1.35));
      this.pan.x = viewportWidth / 2 - centerX * this.zoom;
      this.pan.y = viewportHeight / 2 - centerY * this.zoom;
    }

    // ────────────────────────────────────────────────────────────
    // Public API
    // ────────────────────────────────────────────────────────────
    getParts() { return this.parts; }
    getConnections() { return this.connections; }
    getLiveSimulationState() {
      const state = this.liveSimulationState;
      const point = state.currentPoint || {};
      return {
        status: state.status,
        kind: state.kind,
        backend: state.backend,
        error: state.error,
        playing: Boolean(state.playing),
        speed: state.speed,
        playhead: state.playhead,
        trajectoryLength: state.trajectory.length,
        model: state.model ? { ...state.model } : null,
        current: {
          t: Number(point.t || 0),
          mRNA_nM: Number(point.mRNA_nM ?? point.mRNA ?? 0),
          protein_nM: Number(point.protein_nM ?? point.protein ?? 0),
          fluorescence: Number(point.fluorescence || 0),
        },
        peaks: { ...state.peaks },
      };
    }
    runLiveSimulation() { return this._scheduleLiveSimulation({ immediate: true, force: true }); }
    pauseLiveSimulation() { this._stopLiveSimulationPlayback(); return this.getLiveSimulationState(); }
    resumeLiveSimulation() { this._startLiveSimulationPlayback(); return this.getLiveSimulationState(); }
    resetLiveSimulation() { this._resetLiveSimulationPlayback(); return this.getLiveSimulationState(); }
    focusPartByName(partName) {
      if (!partName) return null;
      const exactMatch = this.parts.find(part => part.name === partName);
      const looseMatch = exactMatch || this.parts.find(part => String(part.name || '').toLowerCase() === String(partName).toLowerCase());
      if (!looseMatch) return null;
      this.selectedPart = looseMatch;
      this.selectedPartIds = new Set([looseMatch.id]);
      this._centerOnPart(looseMatch);
      this._showProps(looseMatch);
      this._render();
      this._emitSelectionChange('focus-part');
      return looseMatch;
    }
    getSelectionDetail() { return this._getSelectionDetail('api'); }
    selectWholeCircuit() { this._selectAllParts({ reason: 'api-select-circuit' }); return this._getSelectionDetail('api-select-circuit'); }
    clear() {
      this._saveUndo();
      this.parts = [];
      this.connections = [];
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this.nextId = 1;
      this._refreshOperationalState();
      this._showPropsEmpty();
      this._updateInfo();
      this._scheduleLiveSimulation({ immediate: true, force: true });
      this._render();
    }

    loadCircuit(data, options = {}) {
      const snapshot = this._cloneDesignState(data || {});
      const isAtlas = String(data?.id || '').startsWith('atlas_')
        || String(data?.id || '').startsWith('chassis_')
        || snapshot.parts.some((part) => part?.trace?.source === 'translational-atlas' || part?.trace?.source === 'chassis-studio');
      const layout = options.layout || (isAtlas ? 'backbone' : 'preserve');

      this.parts = [];
      this.connections = [];
      this.nextId = 1;
      this.selectedPart = null;
      this.selectedPartIds = new Set();
      this.circuitTitle = data?.name || data?.id || '';

      const idMap = new Map();
      let cursorX = 40;
      snapshot.parts.forEach((definition) => {
        const type = SBOL_GLYPHS[definition.type] ? definition.type : 'cds';
        const glyph = SBOL_GLYPHS[type];
        const useBackbone = layout === 'backbone';
        const x = useBackbone
          ? cursorX
          : (Number.isFinite(definition.x) ? definition.x : cursorX);
        const y = useBackbone
          ? this.backboneY - glyph.height
          : (Number.isFinite(definition.y) ? definition.y : this.backboneY - glyph.height);
        const part = this._addPart(type, x, y, definition.name, {
          properties: definition.properties || {},
          source: definition.trace?.source || 'loaded',
          silent: true,
          skipUndo: true,
          snapToGrid: useBackbone ? false : undefined,
        });
        if (!part) return;
        if (definition.trace) {
          part.trace = { ...part.trace, ...definition.trace, sourceName: part.name };
        }
        if (definition.id != null) idMap.set(definition.id, part.id);
        if (definition.name) idMap.set(definition.name, part.id);
        cursorX = part.x + part.width + 16;
      });

      snapshot.connections.forEach((connection) => {
        const fromId = idMap.get(connection.from) ?? this.parts.find((part) => part.name === connection.from)?.id;
        const toId = idMap.get(connection.to) ?? this.parts.find((part) => part.name === connection.to)?.id;
        if (!fromId || !toId || fromId === toId) return;
        this.connections.push({
          id: connection.id,
          from: fromId,
          to: toId,
          type: connection.type || 'activation',
          label: CONNECTION_TYPES[connection.type]?.glyph || connection.label || '↔',
          source: connection.source,
        });
      });

      this._refreshOperationalState();
      if (options.skipWorkbench !== true) this._updateWorkbench();
      this._updateInfo();
      this._resize();
      if (this.parts.length) this._fitView();
      else this._render();
      if (options.skipSimulation !== true) this._scheduleLiveSimulation({ immediate: true, force: true });
      if (options.emitChange !== false) this._emitChange();
    }

    destroy() {
      if (this._liveSimulationDebounce) {
        clearTimeout(this._liveSimulationDebounce);
        this._liveSimulationDebounce = null;
      }
      this._stopLiveSimulationPlayback();
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      if (this._handleWindowResize) {
        window.removeEventListener('resize', this._handleWindowResize);
        this._handleWindowResize = null;
      }
      this.container.innerHTML = '';
    }
  }

  // Expose globally
  window.CircuitCanvas = CircuitCanvas;
})();
