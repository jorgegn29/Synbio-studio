/* ══════════════════════════════════════════════════════════════════════════════
 *  BioOutline Engine — Biological Structure Outline Panel
 *  SynBio Studio · Professional-grade genetic circuit structure viewer
 *
 *  Replaces the generic code-outline with a biology-aware structural view:
 *    — Categorized parts: Promoters, RBS, CDS/Genes, Terminators, Operators
 *    — Regulatory interactions: repression, activation, induction arrows
 *    — Hierarchical circuit/device/pathway nesting
 *    — SBOL Visual 3.0 icons inline
 *    — Click-to-navigate (jump to definition line)
 *    — Live auto-update on code changes
 *    — Interaction network summary (who regulates whom)
 *    — Sequence stats per part (length, GC%)
 *    — PARTS_DB enrichment from IntelliSense engine
 *
 *  Data sources:
 *    — AST parser: BioScript block/inline parsing
 *    — PARTS_DB: enriched metadata (regulatedBy, regulates, strength, organism)
 *    — BioDiagnostics.parseBlocks: block-level extraction
 * ══════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ──────────────────────────────────────────────────────────────────────────
     §1 — PART CATEGORY DEFINITIONS (SBOL Visual 3.0 inspired)
     Each category has: icon (SVG path), color, label, SBOL glyph description
  ────────────────────────────────────────────────────────────────────────── */
  const CATEGORIES = {
    promoter: {
      icon: '→',
      svgIcon: `<svg viewBox="0 0 20 14" width="14" height="10"><path d="M2 12V5h12" stroke="#3fb950" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M11 2l3 3-3 3" stroke="#3fb950" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
      color: '#3fb950',
      label: 'Promoters',
      sbol: 'Promoter (SO:0000167)',
      sortOrder: 0,
    },
    rbs: {
      icon: '◌',
      svgIcon: `<svg viewBox="0 0 16 14" width="12" height="10"><path d="M2 12a6 6 0 0 1 12 0" stroke="#58a6ff" stroke-width="2" fill="none"/></svg>`,
      color: '#58a6ff',
      label: 'RBS',
      sbol: 'Ribosome Entry Site (SO:0000139)',
      sortOrder: 1,
    },
    cds: {
      icon: '▷',
      svgIcon: `<svg viewBox="0 0 22 14" width="14" height="10"><path d="M2 2h12l4 5-4 5H2z" stroke="#d29922" stroke-width="1.5" fill="rgba(210,153,34,0.15)"/></svg>`,
      color: '#d29922',
      label: 'CDS / Genes',
      sbol: 'CDS (SO:0000316)',
      sortOrder: 2,
    },
    gene: {
      icon: '▷',
      svgIcon: `<svg viewBox="0 0 22 14" width="14" height="10"><path d="M2 2h12l4 5-4 5H2z" stroke="#d29922" stroke-width="1.5" fill="rgba(210,153,34,0.15)"/></svg>`,
      color: '#d29922',
      label: 'CDS / Genes',
      sbol: 'CDS (SO:0000316)',
      sortOrder: 2,
    },
    terminator: {
      icon: '⊤',
      svgIcon: `<svg viewBox="0 0 16 14" width="12" height="10"><path d="M8 12V4M3 4h10" stroke="#f85149" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`,
      color: '#f85149',
      label: 'Terminators',
      sbol: 'Terminator (SO:0000141)',
      sortOrder: 3,
    },
    operator: {
      icon: '□',
      svgIcon: `<svg viewBox="0 0 14 14" width="10" height="10"><rect x="2" y="2" width="10" height="10" stroke="#bc8cff" stroke-width="1.5" fill="rgba(188,140,255,0.15)" rx="1"/></svg>`,
      color: '#bc8cff',
      label: 'Operators',
      sbol: 'Operator (SO:0000057)',
      sortOrder: 4,
    },
    reporter: {
      icon: '☆',
      svgIcon: `<svg viewBox="0 0 22 14" width="14" height="10"><path d="M2 2h12l4 5-4 5H2z" stroke="#3fb950" stroke-width="1.5" fill="rgba(63,185,80,0.15)"/></svg>`,
      color: '#3fb950',
      label: 'Reporters',
      sbol: 'Reporter (derived from CDS)',
      sortOrder: 5,
    },
    protein: {
      icon: '⬡',
      svgIcon: `<svg viewBox="0 0 16 16" width="12" height="12"><circle cx="8" cy="8" r="5" stroke="#fb923c" stroke-width="1.5" fill="rgba(251,146,60,0.15)"/></svg>`,
      color: '#fb923c',
      label: 'Proteins / TFs',
      sbol: 'Macromolecule (SBO:0000245)',
      sortOrder: 6,
    },
    origin: {
      icon: '◎',
      svgIcon: `<svg viewBox="0 0 16 16" width="12" height="12"><circle cx="8" cy="8" r="5" stroke="#8b949e" stroke-width="1.5" fill="none"/><circle cx="8" cy="8" r="2" fill="#8b949e"/></svg>`,
      color: '#8b949e',
      label: 'Origins of Replication',
      sbol: 'Origin of Replication (SO:0000296)',
      sortOrder: 7,
    },
    biosafety: {
      icon: '⛨',
      svgIcon: `<svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 2L3 5v4c0 3.3 2.3 6.4 5 7.2 2.7-.8 5-3.9 5-7.2V5L8 2z" stroke="#f87171" stroke-width="1.5" fill="rgba(248,113,113,0.12)"/></svg>`,
      color: '#f87171',
      label: 'Biosafety',
      sbol: 'Engineered Region (SO:0000804)',
      sortOrder: 8,
    },
    sequence: {
      icon: '═',
      svgIcon: `<svg viewBox="0 0 18 8" width="14" height="6"><line x1="1" y1="4" x2="17" y2="4" stroke="#636e7b" stroke-width="2" stroke-linecap="round"/></svg>`,
      color: '#636e7b',
      label: 'Sequences',
      sbol: 'DNA (SO:0000352)',
      sortOrder: 9,
    },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §2 — CONTAINER TYPES (circuit, device, pathway, plasmid)
     These are higher-level constructs that contain parts.
  ────────────────────────────────────────────────────────────────────────── */
  const CONTAINER_DEFS = {
    circuit: {
      icon: `<svg viewBox="0 0 16 16" width="12" height="12"><path d="M2 4h4l2 4-2 4H2l2-4L2 4z" stroke="#22d3ee" stroke-width="1.5" fill="rgba(34,211,238,0.12)"/><path d="M8 8h6" stroke="#22d3ee" stroke-width="1.5"/></svg>`,
      color: '#22d3ee',
      label: 'Genetic Circuit',
    },
    device: {
      icon: `<svg viewBox="0 0 16 16" width="12" height="12"><rect x="2" y="3" width="12" height="10" rx="2" stroke="#34d399" stroke-width="1.5" fill="rgba(52,211,153,0.12)"/><line x1="5" y1="6" x2="11" y2="6" stroke="#34d399" stroke-width="1"/><line x1="5" y1="9" x2="9" y2="9" stroke="#34d399" stroke-width="1"/></svg>`,
      color: '#34d399',
      label: 'Device',
    },
    pathway: {
      icon: `<svg viewBox="0 0 16 16" width="12" height="12"><path d="M2 8c2-4 4-4 6 0s4 4 6 0" stroke="#a855f7" stroke-width="1.5" fill="none"/></svg>`,
      color: '#a855f7',
      label: 'Metabolic Pathway',
    },
    plasmid: {
      icon: `<svg viewBox="0 0 16 16" width="12" height="12"><circle cx="8" cy="8" r="5" stroke="#38bdf8" stroke-width="1.5" fill="rgba(56,189,248,0.1)"/><path d="M8 3v2M13 8h-2M8 13v-2M3 8h2" stroke="#38bdf8" stroke-width="1"/></svg>`,
      color: '#38bdf8',
      label: 'Plasmid',
    },
    struct: {
      icon: `<svg viewBox="0 0 16 16" width="12" height="12"><rect x="3" y="3" width="10" height="10" rx="1" stroke="#8b949e" stroke-width="1.5" fill="rgba(139,148,158,0.1)"/></svg>`,
      color: '#8b949e',
      label: 'Struct',
    },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §3 — INTERACTION TYPES
     Regulatory relationships extracted from code and PARTS_DB.
  ────────────────────────────────────────────────────────────────────────── */
  const INTERACTION_TYPES = {
    repression:  { icon: '⊣', color: '#f85149', label: 'Repression',  arrow: '—⊣' },
    activation:  { icon: '→', color: '#3fb950', label: 'Activation',  arrow: '—→' },
    induction:   { icon: '⇢', color: '#58a6ff', label: 'Induction',   arrow: '⇢' },
    inhibition:  { icon: '⊣', color: '#f97583', label: 'Inhibition',  arrow: '—⊣' },
    production:  { icon: '⟶', color: '#d29922', label: 'Production',  arrow: '⟶' },
    degradation: { icon: '✕', color: '#f85149', label: 'Degradation', arrow: '—✕' },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §4 — DEEP BIOSCRIPT PARSER
     Parses BioScript code into a rich hierarchical structure of containers
     and parts, extracting:
       - Block containers (circuit, device, pathway, plasmid)
       - Inline parts (promoter, rbs, terminator, gene, etc.)
       - Sequence properties per part
       - Regulatory declarations (repress, activate, regulate)
       - Organism context
       - Copy number, biosafety level
  ────────────────────────────────────────────────────────────────────────── */
  function parseBioStructure(code) {
    const lines = code.split('\n');
    const containers = [];     // Top-level structures (circuits, devices, etc.)
    const allParts = [];       // Flat list of all parts
    const interactions = [];   // Regulatory interactions
    const stack = [];          // Nesting stack

    // Current context
    let currentOrganism = null;
    let currentBiosafety = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('//')) continue;

      // ─── Block-level containers ───
      const containerMatch = trimmed.match(/^(circuit|device|pathway|plasmid|struct)\s+(\w+)\s*\{/);
      if (containerMatch) {
        const container = {
          kind: 'container',
          type: containerMatch[1],
          name: containerMatch[2],
          line: i + 1,    // 1-based for Monaco
          endLine: i + 1,
          parts: [],
          children: [],   // nested containers
          organism: null,
          biosafety: null,
          copyNumber: null,
          depth: stack.length,
        };
        stack.push(container);
        continue;
      }

      // ─── Gene block ───
      const geneMatch = trimmed.match(/^gene\s+(\w+)\s*\{/);
      if (geneMatch) {
        const gene = {
          kind: 'part',
          type: 'gene',
          category: 'cds',
          name: geneMatch[1],
          line: i + 1,
          endLine: i + 1,
          properties: {},
          depth: stack.length,
        };
        stack.push({ _isGene: true, gene, startLine: i + 1 });
        continue;
      }

      // ─── Protein block ───
      const proteinMatch = trimmed.match(/^protein\s+(\w+)\s*\{/);
      if (proteinMatch) {
        const prot = {
          kind: 'part',
          type: 'protein',
          category: 'protein',
          name: proteinMatch[1],
          line: i + 1,
          endLine: i + 1,
          properties: {},
          depth: stack.length,
        };
        stack.push({ _isProtein: true, protein: prot, startLine: i + 1 });
        continue;
      }

      // ─── Closing brace ───
      if (trimmed === '}' || trimmed.startsWith('}')) {
        const item = stack.pop();
        if (!item) continue;

        if (item._isGene) {
          item.gene.endLine = i + 1;
          // Enrich from PARTS_DB
          enrichPart(item.gene);
          allParts.push(item.gene);
          if (stack.length > 0) {
            const parent = stack[stack.length - 1];
            if (parent.parts) parent.parts.push(item.gene);
          }
        } else if (item._isProtein) {
          item.protein.endLine = i + 1;
          enrichPart(item.protein);
          allParts.push(item.protein);
          if (stack.length > 0) {
            const parent = stack[stack.length - 1];
            if (parent.parts) parent.parts.push(item.protein);
          }
        } else {
          // Container
          item.endLine = i + 1;
          item.organism = item.organism || currentOrganism;
          item.biosafety = item.biosafety || currentBiosafety;
          if (stack.length > 0) {
            stack[stack.length - 1].children.push(item);
          } else {
            containers.push(item);
          }
        }
        continue;
      }

      // ─── Inside gene/protein block: extract properties ───
      const topStack = stack.length > 0 ? stack[stack.length - 1] : null;
      if (topStack && (topStack._isGene || topStack._isProtein)) {
        const propMatch = trimmed.match(/^(\w+)\s*:\s*(.+)/);
        if (propMatch) {
          const key = propMatch[1].toLowerCase();
          const val = propMatch[2].replace(/[;"']$/g, '').replace(/^["']|["']$/g, '').trim();
          const part = topStack._isGene ? topStack.gene : topStack.protein;
          part.properties[key] = val;

          if (key === 'sequence') {
            const dna = val.replace(/[^ATCG]/gi, '');
            if (dna.length > 0) {
              part.properties._seqLen = dna.length;
              let gc = 0;
              for (const c of dna.toUpperCase()) { if (c === 'G' || c === 'C') gc++; }
              part.properties._gc = (gc / dna.length * 100).toFixed(1);
            }
          }
        }
        continue;
      }

      // ─── Inside container: inline parts ───
      const parent = stack.length > 0 ? stack[stack.length - 1] : null;

      // Promoters
      const promMatch = trimmed.match(/^promoter\s*:\s*["']?(\w[\w.\-]*)["']?/i);
      if (promMatch) {
        const part = makePart('promoter', 'promoter', promMatch[1], i + 1, stack.length);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // RBS
      const rbsMatch = trimmed.match(/^rbs\s*:\s*["']?(\w[\w.\-]*)["']?/i);
      if (rbsMatch) {
        const part = makePart('rbs', 'rbs', rbsMatch[1], i + 1, stack.length);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // Terminator
      const termMatch = trimmed.match(/^terminator\s*:\s*["']?(\w[\w.\-]*)["']?/i);
      if (termMatch) {
        const part = makePart('terminator', 'terminator', termMatch[1], i + 1, stack.length);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // Operator
      const opMatch = trimmed.match(/^operator\s*:\s*["']?(\w[\w.\-]*)["']?/i);
      if (opMatch) {
        const part = makePart('operator', 'operator', opMatch[1], i + 1, stack.length);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // Reporter
      const repMatch = trimmed.match(/^reporter\s*:\s*["']?(\w[\w.\-]*)["']?/i);
      if (repMatch) {
        const part = makePart('reporter', 'reporter', repMatch[1], i + 1, stack.length);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // Origin of replication
      const oriMatch = trimmed.match(/^origin(?:_of_replication)?\s*:\s*["']?(\w[\w.\-]*)["']?/i);
      if (oriMatch) {
        const part = makePart('origin', 'origin', oriMatch[1], i + 1, stack.length);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // Gene (inline, not block)
      const geneInline = trimmed.match(/^gene\s*:\s*["']?(\w[\w.\-]*)["']?/i);
      if (geneInline) {
        const part = makePart('gene', 'cds', geneInline[1], i + 1, stack.length);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // Biosafety
      const bsMatch = trimmed.match(/^biosafety\s*:\s*(?:BSL-?)?(\d)/i);
      if (bsMatch) {
        const level = parseInt(bsMatch[1]);
        if (parent) parent.biosafety = level;
        currentBiosafety = level;
        continue;
      }

      // Organism
      const orgMatch = trimmed.match(/^organism\s*:\s*["']?(\w[\w.\s_-]*)["']?/i);
      if (orgMatch) {
        const org = orgMatch[1].trim();
        if (parent) parent.organism = org;
        currentOrganism = org;
        continue;
      }

      // Copy number
      const cnMatch = trimmed.match(/^copy_number\s*:\s*(\d+)/i);
      if (cnMatch) {
        if (parent) parent.copyNumber = parseInt(cnMatch[1]);
        continue;
      }

      // Sequence declaration (standalone DNA)
      const seqMatch = trimmed.match(/^sequence\s+(\w+)\s*(?:=|:)\s*["']([ATCG]{4,})["']/i);
      if (seqMatch) {
        const part = makePart('sequence', 'sequence', seqMatch[1], i + 1, stack.length);
        const dna = seqMatch[2].toUpperCase();
        part.properties.sequence = dna;
        part.properties._seqLen = dna.length;
        let gc = 0;
        for (const c of dna) { if (c === 'G' || c === 'C') gc++; }
        part.properties._gc = (gc / dna.length * 100).toFixed(1);
        allParts.push(part);
        if (parent && parent.parts) parent.parts.push(part);
        continue;
      }

      // ─── Regulatory interactions ───
      // repress(TetR, pTet)  |  activate(LuxR, pLux)  |  regulate(X, Y)
      const regMatch = trimmed.match(/^(repress|activate|inhibit|induce|regulate)\s*\(\s*(\w+)\s*,\s*(\w+)\s*\)/i);
      if (regMatch) {
        const typeMap = {
          repress: 'repression', activate: 'activation',
          inhibit: 'inhibition', induce: 'induction',
          regulate: 'activation',
        };
        interactions.push({
          type: typeMap[regMatch[1].toLowerCase()] || 'activation',
          source: regMatch[2],
          target: regMatch[3],
          line: i + 1,
        });
        continue;
      }

      // Arrow-style interactions: TetR -> pTet, LacI -| pLac
      const arrowMatch = trimmed.match(/^(\w+)\s*(->|→|⟶)\s*(\w+)/);
      if (arrowMatch) {
        interactions.push({
          type: 'activation',
          source: arrowMatch[1],
          target: arrowMatch[3],
          line: i + 1,
        });
        continue;
      }
      const repressArrow = trimmed.match(/^(\w+)\s*(-\||⊣|--\|)\s*(\w+)/);
      if (repressArrow) {
        interactions.push({
          type: 'repression',
          source: repressArrow[1],
          target: repressArrow[3],
          line: i + 1,
        });
        continue;
      }
    }

    // Close any unclosed stacks
    while (stack.length > 0) {
      const item = stack.pop();
      if (item._isGene) {
        enrichPart(item.gene);
        allParts.push(item.gene);
      } else if (item._isProtein) {
        enrichPart(item.protein);
        allParts.push(item.protein);
      } else if (item.kind === 'container') {
        containers.push(item);
      }
    }

    // ─── Infer interactions from PARTS_DB ───
    inferInteractions(allParts, interactions);

    if (containers.length === 0 && allParts.length === 0) {
      const fallback = parseLooseBioStructure(code);
      if (fallback) return fallback;
    }

    return { containers, allParts, interactions };
  }

  function parseLooseBioStructure(code) {
    if (!looksLikeLooseBioFormat(code)) return null;

    const lines = code.split('\n');
    const containers = [];
    const allParts = [];
    const interactions = [];
    const seen = new Set();
    const originSource = extractOriginSequenceSource(lines);
    const originSequence = originSource.sequence;
    const fallbackName = extractLooseStructureName(lines);
    const orgMatch = code.match(/^\s*organism\s*:\s*["']?(.+?)["']?\s*$/im);
    const bslMatch = code.match(/^\s*(?:biosafety|bsl)\s*:\s*(?:BSL-?)?(\d)\s*$/im);

    const addPart = (part, container) => {
      if (!part) return;
      const key = `${part.category || part.type}:${part.name}:${part.line}:${part.properties?._start || 0}:${part.properties?._end || 0}`;
      if (seen.has(key)) return;
      seen.add(key);
      part.inferred = true;
      allParts.push(part);
      if (container) {
        container.parts.push(part);
        container.endLine = Math.max(container.endLine || container.line, part.endLine || part.line);
      }
    };

    const fastaRecords = parseFastaRecords(lines);
    for (const record of fastaRecords) {
      const headerOrg = record.header.match(/organism\s*(?::|=)\s*([^;|]+)/i);
      const headerBsl = record.header.match(/(?:biosafety|bsl)\s*(?::|=)\s*(?:BSL-?)?(\d)/i);
      const container = makeSyntheticContainer(record.name, record.startLine, inferContainerType(record.header));
      container.endLine = record.endLine;
      if (headerOrg) container.organism = headerOrg[1].trim();
      if (headerBsl) container.biosafety = parseInt(headerBsl[1], 10);
      addPart(makeImportedSequencePart(record.sequence, record.name, record.startLine, 1), container);
      const headerParts = parseHeaderAnnotationParts(record.header, record.startLine, 1);
      for (const part of headerParts) addPart(part, container);
      if (guessImportedAlphabet(record.sequence) === 'dna' && headerParts.length === 0) {
        for (const part of inferSequenceArchitecture(record.sequence, record, record.name)) addPart(part, container);
      }
      if (container.parts.length > 0) containers.push(container);
    }

    const featureParts = parseLooseFeatureParts(lines, originSequence);
    if (featureParts.length > 0 || (originSequence && fastaRecords.length === 0)) {
      const container = makeSyntheticContainer(fallbackName, featureParts[0]?.line || 1, inferContainerType(code));
      if (orgMatch) container.organism = orgMatch[1].trim();
      if (bslMatch) container.biosafety = parseInt(bslMatch[1], 10);
      if (originSequence && featureParts.length === 0) {
        addPart(makeImportedSequencePart(originSequence, `${fallbackName}_sequence`, 1, 1), container);
        if (guessImportedAlphabet(originSequence) === 'dna') {
          for (const part of inferSequenceArchitecture(originSequence, originSource, fallbackName)) addPart(part, container);
        }
      }
      for (const part of featureParts) addPart(part, container);
      if (container.parts.length > 0) containers.push(container);
    }

    inferInteractions(allParts, interactions);
    return (containers.length > 0 || allParts.length > 0) ? { containers, allParts, interactions } : null;
  }

  function looksLikeLooseBioFormat(code) {
    return /^>\S+/m.test(code)
      || /^\s*LOCUS\s+/im.test(code)
      || /^\s*FEATURES\b/im.test(code)
      || /^\s*ORIGIN\b/im.test(code)
      || /^\S+\t\S+\t(?:promoter|rbs|ribosome_binding_site|cds|gene|terminator|operator|reporter|rep_origin|origin_of_replication|protein|misc_feature|regulatory)\t\d+\t\d+/im.test(code)
      || /^\s*(?:promoter|rbs|ribosome_binding_site|cds|gene|terminator|operator|reporter|rep_origin|origin_of_replication|protein|misc_feature|regulatory)\b.*\d+\s*\.\.\s*\d+/im.test(code);
  }

  function extractLooseStructureName(lines) {
    for (const line of lines) {
      const locus = line.match(/^\s*LOCUS\s+(\S+)/i);
      if (locus) return locus[1];
      const fasta = line.match(/^>(\S+)/);
      if (fasta) return fasta[1];
    }
    return 'Imported_sequence';
  }

  function parseFastaRecords(lines) {
    const records = [];
    let current = null;

    function flush() {
      if (!current) return;
      const segments = [];
      let offset = 0;
      for (const segment of current.sequenceLines) {
        const text = segment.text.replace(/[^A-Za-z*]/g, '').toUpperCase();
        if (!text) continue;
        const start = offset + 1;
        offset += text.length;
        segments.push({ line: segment.line, start, end: offset });
      }
      const sequence = current.sequenceLines.map(segment => segment.text).join('').replace(/[^A-Za-z*]/g, '').toUpperCase();
      if (sequence.length >= 12) {
        const name = (current.header.split(/\s+/)[0] || 'sequence').replace(/[^A-Za-z0-9_.:-]/g, '_') || 'sequence';
        records.push({
          name,
          header: current.header,
          sequence,
          startLine: current.startLine,
          sequenceStartLine: segments[0]?.line || current.startLine,
          endLine: current.endLine || current.startLine,
          segments,
        });
      }
      current = null;
    }

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (/^>\S+/.test(trimmed)) {
        flush();
        current = { header: trimmed.substring(1).trim(), startLine: i + 1, endLine: i + 1, sequenceLines: [] };
        continue;
      }
      if (!current) continue;
      if (!trimmed || /^;|^#/.test(trimmed)) { current.endLine = i + 1; continue; }
      if (/^[A-Za-z*.\-\s]+$/.test(trimmed)) {
        current.sequenceLines.push({ line: i + 1, text: trimmed });
        current.endLine = i + 1;
        continue;
      }
      flush();
    }

    flush();
    return records;
  }

  function parseHeaderAnnotationParts(header, line, depth) {
    const defs = [
      { type: 'promoter', category: 'promoter', re: /(?:^|[;|,\s])(?:promoter|prom)\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
      { type: 'rbs', category: 'rbs', re: /(?:^|[;|,\s])(?:rbs|ribosome_binding_site)\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
      { type: 'gene', category: 'cds', re: /(?:^|[;|,\s])(?:gene|cds|orf)\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
      { type: 'terminator', category: 'terminator', re: /(?:^|[;|,\s])terminator\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
      { type: 'operator', category: 'operator', re: /(?:^|[;|,\s])operator\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
      { type: 'reporter', category: 'reporter', re: /(?:^|[;|,\s])reporter\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
      { type: 'origin', category: 'origin', re: /(?:^|[;|,\s])(?:origin|ori)\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
      { type: 'protein', category: 'protein', re: /(?:^|[;|,\s])protein\s*(?::|=)\s*([A-Za-z][\w.-]*)/ig },
    ];
    const parts = [];
    for (const def of defs) {
      let match;
      while ((match = def.re.exec(header))) {
        parts.push(makePart(def.type, def.category, match[1], line, depth));
      }
    }
    return parts;
  }

  function inferSequenceArchitecture(sequence, sourceInfo, baseName) {
    const dna = String(sequence || '').replace(/[^ACGTUN]/gi, '').toUpperCase().replace(/U/g, 'T');
    if (dna.length < 90) return [];

    const orfs = selectPrimaryORFs(dna);
    if (orfs.length === 0) return [];

    const parts = [];
    const used = [];
    const clusters = clusterORFs(orfs);
    let promoterIndex = 1;
    let rbsIndex = 1;
    let cdsIndex = 1;
    let termIndex = 1;

    const pushRangePart = (type, category, name, start, end, meta = {}) => {
      const safeStart = Math.max(1, Math.min(start, end));
      const safeEnd = Math.min(dna.length, Math.max(start, end));
      if (safeEnd < safeStart) return;
      if (used.some(range => !(safeEnd < range.start || safeStart > range.end) && range.type === type)) return;
      used.push({ type, start: safeStart, end: safeEnd });
      const part = makePart(type, category, sanitizeImportedName(name), mapSequencePosToSourceLine(safeStart, sourceInfo), 1);
      part.endLine = mapSequencePosToSourceLine(safeEnd, sourceInfo);
      part.properties._start = safeStart;
      part.properties._end = safeEnd;
      part.properties._predicted = true;
      if (meta.confidence) part.properties._confidence = meta.confidence;
      if (meta.reason) part.properties._inference = meta.reason;
      applySequenceStats(part, dna.slice(safeStart - 1, safeEnd), safeEnd - safeStart + 1);
      parts.push(part);
    };

    for (let i = 0; i < clusters.length; i++) {
      const cluster = clusters[i];
      const nextCluster = clusters[i + 1] || null;
      const promoter = findPromoterForCluster(dna, cluster, nextCluster, true);
      if (promoter) {
        pushRangePart('promoter', 'promoter', promoter.name || `promoter_pred_${promoterIndex}`, promoter.start, promoter.end, { confidence: promoter.confidence, reason: promoter.reason });
        promoterIndex++;
      }

      for (const orf of cluster.orfs) {
        const rbs = findRbsForOrf(dna, orf);
        if (rbs) pushRangePart('rbs', 'rbs', `RBS_${rbsIndex++}`, rbs.start, rbs.end, { confidence: rbs.confidence, reason: rbs.reason });
        pushRangePart('gene', 'cds', `${sanitizeImportedName(baseName || 'orf')}_orf${cdsIndex++}`, orf.start, orf.end, { confidence: 'high', reason: 'orf' });
      }

      const terminator = findTerminatorForCluster(dna, cluster, nextCluster, i === clusters.length - 1);
      if (terminator) pushRangePart('terminator', 'terminator', `terminator_pred_${termIndex++}`, terminator.start, terminator.end, { confidence: terminator.confidence, reason: terminator.reason });
    }

    return parts.sort((a, b) => (a.properties._start || 0) - (b.properties._start || 0));
  }

  function selectPrimaryORFs(sequence) {
    const ra = window.RealAlgorithms;
    const minLength = sequence.length >= 5000 ? 180 : sequence.length >= 2000 ? 150 : 90;
    const raw = (ra && typeof ra.findORFs === 'function') ? ra.findORFs(sequence, minLength) : localFindORFs(sequence, minLength);
    const accepted = [];
    for (const orf of raw) {
      if (!orf || !orf.start || !orf.end || orf.length < minLength) continue;
      const overlaps = accepted.some(existing => overlapFraction(existing, orf) > 0.45);
      if (overlaps) continue;
      accepted.push({ start: orf.start, end: orf.end, length: orf.length, frame: orf.frame || 1 });
      if (accepted.length >= 24) break;
    }
    return accepted.sort((a, b) => a.start - b.start);
  }

  function localFindORFs(sequence, minLength) {
    const out = [];
    const stopCodons = new Set(['TAA', 'TAG', 'TGA']);
    for (let frame = 0; frame < 3; frame++) {
      let start = -1;
      for (let i = frame; i + 2 < sequence.length; i += 3) {
        const codon = sequence.substring(i, i + 3);
        if (codon === 'ATG' && start === -1) { start = i; continue; }
        if (stopCodons.has(codon) && start !== -1) {
          const length = i + 3 - start;
          if (length >= minLength) out.push({ start: start + 1, end: i + 3, length, frame: frame + 1 });
          start = -1;
        }
      }
    }
    return out.sort((a, b) => b.length - a.length);
  }

  function overlapFraction(a, b) {
    const overlap = Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start) + 1);
    return overlap / Math.max(1, Math.min(a.length, b.length));
  }

  function clusterORFs(orfs) {
    const clusters = [];
    let current = null;
    for (const orf of orfs) {
      if (!current || orf.start - current.end > 160) {
        current = { start: orf.start, end: orf.end, orfs: [orf] };
        clusters.push(current);
      } else {
        current.orfs.push(orf);
        current.end = Math.max(current.end, orf.end);
      }
    }
    return clusters;
  }

  function findPromoterForCluster(sequence, cluster, nextCluster, allowFallback) {
    const from = Math.max(1, cluster.start - 160);
    const to = Math.max(from, cluster.start - 12);
    const window = sequence.slice(from - 1, to);
    let best = null;

    const t7 = 'TAATACGACTCACTATAG';
    let idx = window.indexOf(t7);
    while (idx !== -1) {
      const hit = { start: from + idx, end: from + idx + t7.length - 1, confidence: 'high', reason: 't7-consensus', name: 'T7_promoter' };
      if (!best || hit.start > best.start) best = hit;
      idx = window.indexOf(t7, idx + 1);
    }

    for (let i = 0; i <= window.length - 12; i++) {
      if (motifMismatches(window.slice(i, i + 6), 'TTGACA') > 1) continue;
      for (let spacer = 15; spacer <= 19; spacer++) {
        const j = i + 6 + spacer;
        if (j + 6 > window.length) continue;
        if (motifMismatches(window.slice(j, j + 6), 'TATAAT') <= 1) {
          const hit = { start: from + i, end: from + j + 5, confidence: 'medium', reason: 'sigma70-like' };
          if (!best || hit.end > best.end) best = hit;
        }
      }
    }

    if (best) return best;
    if (!allowFallback) return null;
    const fallbackStart = Math.max(1, cluster.start - 70);
    const fallbackEnd = Math.max(fallbackStart + 20, cluster.start - 28);
    return { start: fallbackStart, end: Math.min(sequence.length, fallbackEnd), confidence: 'low', reason: 'upstream-cluster-fallback' };
  }

  function motifMismatches(actual, consensus) {
    let mismatches = 0;
    for (let i = 0; i < Math.min(actual.length, consensus.length); i++) if (actual[i] !== consensus[i]) mismatches++;
    return mismatches + Math.abs(actual.length - consensus.length);
  }

  function findRbsForOrf(sequence, orf) {
    const from = Math.max(1, orf.start - 20);
    const to = Math.max(from, orf.start - 4);
    const window = sequence.slice(from - 1, to);
    const motifs = ['AGGAGG', 'GGAGG', 'AGGA', 'GAGG'];
    let best = null;
    for (const motif of motifs) {
      const idx = window.lastIndexOf(motif);
      if (idx !== -1) {
        const hit = { start: from + idx, end: from + idx + motif.length - 1, confidence: motif.length >= 5 ? 'high' : 'medium', reason: 'shine-dalgarno' };
        if (!best || hit.start > best.start) best = hit;
      }
    }
    return best;
  }

  function findTerminatorForCluster(sequence, cluster, nextCluster, isLastCluster) {
    const from = Math.min(sequence.length, cluster.end + 6);
    const hardEnd = nextCluster ? Math.max(from, nextCluster.start - 8) : sequence.length;
    const to = Math.min(sequence.length, from + 140, hardEnd);
    if (to - from < 8) {
      if (isLastCluster && sequence.length - cluster.end <= 80) {
        return { start: Math.max(cluster.end + 1, sequence.length - 30), end: sequence.length, confidence: 'low', reason: 'terminal-tail' };
      }
      return null;
    }

    for (let pos = from; pos <= to - 4; pos++) {
      const tail = sequence.slice(pos - 1, Math.min(sequence.length, pos + 7));
      const tRun = tail.match(/^T{5,8}/);
      if (!tRun) continue;
      const upstream = sequence.slice(Math.max(0, pos - 30), Math.max(0, pos - 4));
      if (gcFraction(upstream) < 0.45) continue;
      if (invertedRepeatScore(upstream) < 4) continue;
      return { start: Math.max(from, pos - Math.min(24, upstream.length)), end: pos + tRun[0].length - 1, confidence: 'medium', reason: 'rho-independent-like' };
    }

    if (isLastCluster && sequence.length - cluster.end <= 80) {
      return { start: Math.max(cluster.end + 1, sequence.length - 30), end: sequence.length, confidence: 'low', reason: 'terminal-tail' };
    }
    return null;
  }

  function gcFraction(sequence) {
    const clean = String(sequence || '').replace(/[^ACGT]/gi, '').toUpperCase();
    if (!clean) return 0;
    let gc = 0;
    for (const ch of clean) if (ch === 'G' || ch === 'C') gc++;
    return gc / clean.length;
  }

  function invertedRepeatScore(sequence) {
    const clean = String(sequence || '').replace(/[^ACGT]/gi, '').toUpperCase();
    let best = 0;
    for (let stem = 4; stem <= 7; stem++) {
      if (clean.length < stem * 2) continue;
      for (let i = 0; i + stem * 2 <= clean.length; i++) {
        const left = clean.slice(i, i + stem);
        const right = clean.slice(i + stem, i + stem * 2);
        let score = 0;
        for (let j = 0; j < stem; j++) if (isComplement(left[j], right[stem - 1 - j])) score++;
        if (score > best) best = score;
      }
    }
    return best;
  }

  function isComplement(a, b) {
    return (a === 'A' && b === 'T') || (a === 'T' && b === 'A') || (a === 'C' && b === 'G') || (a === 'G' && b === 'C');
  }

  function parseLooseFeatureParts(lines, originSequence) {
    const parts = [];
    const seen = new Set();
    let inFeatures = false;
    let currentFeature = null;

    const addFeature = (rawType, nameHint, line, start, end, hintText) => {
      const normalized = normalizeLooseFeatureType(rawType, `${nameHint || ''} ${hintText || ''}`);
      if (!normalized) return;
      const part = makePart(normalized.type, normalized.category, sanitizeImportedName(nameHint || `${normalized.type}_${start}_${end}`), line, 1);
      part.properties._start = start;
      part.properties._end = end;
      applySequenceStats(part, extractSequenceRange(originSequence, start, end), Math.max(1, Math.abs((end || start) - start) + 1));
      const key = `${part.category}:${part.name}:${line}:${start}:${end}`;
      if (seen.has(key)) return;
      seen.add(key);
      parts.push(part);
    };

    const flushFeature = () => {
      if (!currentFeature) return;
      const name = currentFeature.qualifiers.gene
        || currentFeature.qualifiers.label
        || currentFeature.qualifiers.name
        || currentFeature.qualifiers.locus_tag
        || currentFeature.qualifiers.product
        || currentFeature.qualifiers.note
        || inferLooseFeatureName(currentFeature.rawText, currentFeature.rawType, currentFeature.start, currentFeature.end);
      addFeature(currentFeature.rawType, name, currentFeature.line, currentFeature.start, currentFeature.end, currentFeature.rawText);
      currentFeature = null;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (/^FEATURES\b/i.test(trimmed)) {
        inFeatures = true;
        continue;
      }

      if (inFeatures) {
        if (/^ORIGIN\b/i.test(trimmed) || trimmed === '//') {
          flushFeature();
          inFeatures = false;
          continue;
        }

        if (/^\/[\w-]+/.test(trimmed) && currentFeature) {
          const q = trimmed.match(/^\/([\w-]+)=?(.*)$/);
          if (q) currentFeature.qualifiers[q[1].toLowerCase()] = q[2].replace(/^"|"$/g, '').trim();
          continue;
        }

        const featureMatch = line.match(/^\s{0,21}([A-Za-z_][\w.-]*)\s+(.+)$/);
        if (featureMatch) {
          const normalized = normalizeLooseFeatureType(featureMatch[1], featureMatch[2]);
          const loc = parseLooseLocation(featureMatch[2]);
          if (normalized && loc) {
            flushFeature();
            currentFeature = { rawType: featureMatch[1], rawText: featureMatch[2], line: i + 1, start: loc.start, end: loc.end, qualifiers: {} };
            continue;
          }
        }
      }

      const cols = line.split('\t');
      if (cols.length >= 5 && /^\d+$/.test(cols[3]) && /^\d+$/.test(cols[4])) {
        const normalized = normalizeLooseFeatureType(cols[2], cols[8] || '');
        if (normalized) {
          const attrs = parseLooseAttributes(cols[8] || '');
          addFeature(cols[2], attrs.name || attrs.Name || attrs.ID || attrs.gene || attrs.product, i + 1, parseInt(cols[3], 10), parseInt(cols[4], 10), cols[8] || '');
          continue;
        }
      }

      const simpleType = trimmed.match(/^(promoter|rbs|ribosome_binding_site|cds|gene|terminator|operator|reporter|protein|rep_origin|origin_of_replication|misc_feature|regulatory)\b/i);
      const simpleLoc = simpleType ? parseLooseLocation(trimmed) : null;
      if (simpleType && simpleLoc) {
        addFeature(simpleType[1], inferLooseFeatureName(trimmed, simpleType[1], simpleLoc.start, simpleLoc.end), i + 1, simpleLoc.start, simpleLoc.end, trimmed);
      }
    }

    flushFeature();
    return parts;
  }

  function normalizeLooseFeatureType(rawType, hintText = '') {
    const text = `${rawType} ${hintText}`.toLowerCase();
    if (/promoter/.test(text)) return { type: 'promoter', category: 'promoter' };
    if (/ribosome_binding_site|(^|\W)rbs(\W|$)|shine/.test(text)) return { type: 'rbs', category: 'rbs' };
    if (/terminator/.test(text)) return { type: 'terminator', category: 'terminator' };
    if (/operator|protein_bind|binding_site/.test(text)) return { type: 'operator', category: 'operator' };
    if (/reporter/.test(text)) return { type: 'reporter', category: 'reporter' };
    if (/rep_origin|origin_of_replication|(^|\W)ori(\W|$)/.test(text)) return { type: 'origin', category: 'origin' };
    if (/protein/.test(text) && !/protein_bind/.test(text)) return { type: 'protein', category: 'protein' };
    if (/cds|\bgene\b|orf/.test(text)) return { type: 'gene', category: 'cds' };
    if (/sequence|dna/.test(text)) return { type: 'sequence', category: 'sequence' };
    return null;
  }

  function parseLooseLocation(text) {
    const range = text.match(/(?:complement\()?<?(\d+)\s*\.\.\s*>?(\d+)/i);
    if (range) return { start: parseInt(range[1], 10), end: parseInt(range[2], 10) };
    const nums = text.match(/\d+/g);
    if (nums && nums.length >= 2) return { start: parseInt(nums[0], 10), end: parseInt(nums[nums.length - 1], 10) };
    return null;
  }

  function parseLooseAttributes(attrText) {
    const attrs = {};
    for (const chunk of attrText.split(';')) {
      const parts = chunk.split('=');
      if (parts.length >= 2) attrs[parts[0].trim()] = parts.slice(1).join('=').trim();
    }
    return attrs;
  }

  function inferLooseFeatureName(text, rawType, start, end) {
    const clean = text
      .replace(new RegExp(`^${rawType}\\b`, 'i'), '')
      .replace(/(?:complement\()?<?\d+\s*\.\.\s*>?\d+\)?/ig, '')
      .replace(/[=:]/g, ' ')
      .replace(/\/[\w-]+=.+$/g, '')
      .trim();
    if (clean) {
      const token = clean.split(/[\s;,]+/).find(Boolean);
      if (token) return token;
    }
    return `${normalizeLooseFeatureType(rawType, text)?.type || 'feature'}_${start}_${end}`;
  }

  function sanitizeImportedName(name) {
    return String(name || 'feature').replace(/^"|"$/g, '').trim().replace(/\s+/g, '_') || 'feature';
  }

  function mapSequencePosToSourceLine(position, sourceInfo) {
    if (!sourceInfo) return 1;
    const segments = sourceInfo.segments || [];
    if (segments.length > 0) {
      for (const segment of segments) if (position <= segment.end) return segment.line;
      return segments[segments.length - 1].line;
    }
    const startLine = sourceInfo.sequenceStartLine || sourceInfo.startLine || 1;
    const endLine = sourceInfo.endLine || startLine;
    const span = Math.max(0, endLine - startLine);
    const length = (sourceInfo.sequence || '').length || position || 1;
    return startLine + Math.min(span, Math.floor(((Math.max(1, position) - 1) / length) * (span + 1)));
  }

  function extractOriginSequenceSource(lines) {
    let inOrigin = false;
    let seq = '';
    const segments = [];
    let startLine = 1;
    let endLine = 1;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (/^ORIGIN\b/i.test(trimmed)) { inOrigin = true; startLine = i + 1; continue; }
      if (!inOrigin) continue;
      if (trimmed === '//') break;
      const chunk = trimmed.replace(/^\d+\s*/, '').replace(/[^A-Za-z]/g, '');
      if (!chunk) continue;
      const segStart = seq.length + 1;
      seq += chunk;
      segments.push({ line: i + 1, start: segStart, end: seq.length });
      endLine = i + 1;
    }
    return { sequence: seq.toUpperCase(), segments, startLine, sequenceStartLine: segments[0]?.line || startLine, endLine };
  }

  function extractSequenceRange(sequence, start, end) {
    const clean = String(sequence || '').replace(/[^A-Za-z*]/g, '').toUpperCase();
    if (!clean || !start || !end) return '';
    const lo = Math.max(1, Math.min(start, end));
    const hi = Math.max(start, end);
    return clean.slice(lo - 1, hi);
  }

  function inferContainerType(text) {
    return /plasmid|vector|backbone|puc\d+|pbr\d+|psb1/i.test(text) ? 'plasmid' : 'struct';
  }

  function makeSyntheticContainer(name, line, type = 'struct') {
    return {
      kind: 'container',
      type,
      name: sanitizeImportedName(name || 'Imported_sequence'),
      line,
      endLine: line,
      parts: [],
      children: [],
      organism: null,
      biosafety: null,
      copyNumber: null,
      depth: 0,
      inferred: true,
    };
  }

  function makeImportedSequencePart(sequence, name, line, depth) {
    const alphabet = guessImportedAlphabet(sequence);
    const category = alphabet === 'protein' ? 'protein' : 'sequence';
    const type = alphabet === 'protein' ? 'protein' : 'sequence';
    const part = makePart(type, category, sanitizeImportedName(name), line, depth);
    applySequenceStats(part, sequence);
    part.properties._imported = true;
    part.properties._alphabet = alphabet;
    return part;
  }

  function guessImportedAlphabet(sequence) {
    const clean = String(sequence || '').replace(/[^A-Za-z]/g, '').toUpperCase();
    if (!clean) return 'dna';
    const dnaLike = (clean.match(/[ACGTUN]/g) || []).length / clean.length;
    return dnaLike >= 0.9 ? 'dna' : 'protein';
  }

  function applySequenceStats(part, sequence, fallbackLen) {
    const clean = String(sequence || '').replace(/[^A-Za-z*]/g, '').toUpperCase();
    if (!clean) {
      if (fallbackLen) part.properties._seqLen = fallbackLen;
      return;
    }
    part.properties._seqLen = fallbackLen || clean.length;
    const dna = clean.replace(/[^ACGTUN]/g, '');
    if (dna.length >= Math.max(8, Math.floor(clean.length * 0.8))) {
      let gc = 0;
      for (const ch of dna) { if (ch === 'G' || ch === 'C') gc++; }
      part.properties._gc = (gc / dna.length * 100).toFixed(1);
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §5 — HELPER: Create a part object
  ────────────────────────────────────────────────────────────────────────── */
  function makePart(type, category, name, line, depth) {
    const part = {
      kind: 'part',
      type,
      category,
      name,
      line,
      endLine: line,
      properties: {},
      depth,
    };
    enrichPart(part);
    return part;
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §6 — ENRICH PART from IntelliSense PARTS_DB
     Looks up part name in PARTS_DB to add metadata.
  ────────────────────────────────────────────────────────────────────────── */
  function enrichPart(part) {
    const db = window.BioIntelliSense && window.BioIntelliSense.PARTS_DB;
    if (!db) return;

    const entry = db[part.name];
    if (!entry) return;

    part.dbInfo = {
      fullName: entry.name || part.name,
      description: entry.description || '',
      organism: entry.organism || '',
      strength: entry.strength || '',
      category: entry.category || '',
      regulatedBy: entry.regulatedBy || [],
      regulates: entry.regulates || [],
      inducer: entry.inducer || '',
      sequence: entry.sequence || '',
      igem_id: entry.igem_id || '',
      pubmed: entry.pubmed || [],
    };

    // Compute seq stats if not already present
    if (entry.sequence && !part.properties._seqLen) {
      const dna = entry.sequence.replace(/[^ATCG]/gi, '');
      if (dna.length > 0) {
        part.properties._seqLen = dna.length;
        let gc = 0;
        for (const c of dna.toUpperCase()) { if (c === 'G' || c === 'C') gc++; }
        part.properties._gc = (gc / dna.length * 100).toFixed(1);
      }
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §7 — INFER INTERACTIONS from PARTS_DB data
     If TetR.regulates includes pTet, add a repression edge.
  ────────────────────────────────────────────────────────────────────────── */
  function inferInteractions(parts, interactions) {
    const existingPairs = new Set(interactions.map(i => `${i.source}→${i.target}`));
    const db = window.BioIntelliSense && window.BioIntelliSense.PARTS_DB;
    if (!db) return;

    // Map part names that appear in the code
    const codePartNames = new Set(parts.map(p => p.name));

    for (const part of parts) {
      const entry = db[part.name];
      if (!entry) continue;

      // regulates = this part regulates target (repressor → promoter)
      if (entry.regulates) {
        for (const target of entry.regulates) {
          if (codePartNames.has(target)) {
            const key = `${part.name}→${target}`;
            if (!existingPairs.has(key)) {
              const iType = (entry.category === 'Repressor' || entry.category === 'Kill switch')
                ? 'repression' : 'activation';
              interactions.push({ type: iType, source: part.name, target, line: 0, inferred: true });
              existingPairs.add(key);
            }
          }
        }
      }

      // regulatedBy = this part is regulated by source
      if (entry.regulatedBy) {
        for (const source of entry.regulatedBy) {
          if (codePartNames.has(source)) {
            const key = `${source}→${part.name}`;
            if (!existingPairs.has(key)) {
              const srcEntry = db[source];
              const iType = (srcEntry && (srcEntry.category === 'Repressor' || srcEntry.category === 'Kill switch'))
                ? 'repression' : 'activation';
              interactions.push({ type: iType, source, target: part.name, line: 0, inferred: true });
              existingPairs.add(key);
            }
          }
        }
      }
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §8 — OUTLINE PANEL RENDERER — Structural Intelligence Workbench
     Professional biological structure analysis surface.
     ════════════════════════════════════════════════════════════════════════ */
  let _sidebarContainer = null;
  let _editor = null;
  let _monacoRef = null;
  let _contentListener = null;
  let _modelListener = null;
  let _lastCode = null;
  let _debounce = null;
  let _collapsedSections = {};
  let _filterText = '';
  let _groupMode = 'structure';
  let _editingLine = null;
  let _editingDraft = '';
  // ── New professional state ──
  let _activeTab = 'workbench';   // workbench | structure | cassettes | regulation | analytics
  let _userPickedTab = false;     // true once user clicks a tab — prevents auto-override
  let _sortMode = 'line';         // line | name | gc | length | category
  let _layoutMode = 'detailed';   // compact | detailed | card
  let _catFilter = new Set();     // active category filters (empty = all)
  let _expandedParts = new Set(); // part names whose detail panel is open
  let _lastStructure = null;      // cached parsed structure
  let _workbenchContainer = null;
  let _workbenchSelection = 'overview';
  let _workbenchCenterTab = 'structure';
  let _workbenchInspectorTab = 'dossier';
  let _workbenchAssemblyForm = {};
  let _workbenchPcrForm = {};
  let _workbenchValidationForm = {};
  let _workbenchActionNotice = null;
  let _workbenchNoticeTimer = null;

  function renderOutline(container, editor, monacoNS) {
    _sidebarContainer = container;
    _editor = editor;
    _monacoRef = monacoNS;
    injectStyles();
    _lastCode = null;
    updateOutline();
  }

  function mountWorkbench(container, options = {}) {
    _workbenchContainer = container;
    if (options.editor) _editor = options.editor;
    if (options.monaco) _monacoRef = options.monaco;
    injectStyles();
    _lastCode = null;
    updateOutline();
  }

  function unmountWorkbench() {
    _workbenchContainer = null;
  }

  function updateOutline() {
    if (!_sidebarContainer && !_workbenchContainer) return;
    if (!_editor) {
      // No editor yet → still render so the panel is never empty. Respect user's tab choice.
      _lastCode = '__no_editor__';
      _lastStructure = { containers: [], allParts: [], interactions: [] };
      if (_sidebarContainer) {
        _sidebarContainer.innerHTML = _renderWorkbench(_lastStructure);
        _bindEvents(_sidebarContainer, 'sidebar');
      }
      if (_workbenchContainer) {
        _workbenchContainer.innerHTML = _renderFullWorkbench(_lastStructure);
        _bindEvents(_workbenchContainer, 'workbench');
      }
      return;
    }
    const model = _editor.getModel();
    if (!model) {
      _lastCode = '__no_model__';
      _lastStructure = { containers: [], allParts: [], interactions: [] };
      if (_sidebarContainer) {
        _sidebarContainer.innerHTML = _renderWorkbench(_lastStructure);
        _bindEvents(_sidebarContainer, 'sidebar');
      }
      if (_workbenchContainer) {
        _workbenchContainer.innerHTML = _renderFullWorkbench(_lastStructure);
        _bindEvents(_workbenchContainer, 'workbench');
      }
      return;
    }
    const code = model.getValue();
    if (code === _lastCode) return;
    _lastCode = code;
    _lastStructure = parseBioStructure(code);
    if (_sidebarContainer) {
      _sidebarContainer.innerHTML = _renderWorkbench(_lastStructure);
      _bindEvents(_sidebarContainer, 'sidebar');
    }
    if (_workbenchContainer) {
      _workbenchContainer.innerHTML = _renderFullWorkbench(_lastStructure);
      _bindEvents(_workbenchContainer, 'workbench');
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §9 — PROFESSIONAL WORKBENCH HTML
  ────────────────────────────────────────────────────────────────────────── */
  function _renderWorkbench(structure) {
    const { containers, allParts, interactions } = structure;
    const flatContainers = flattenContainers(containers);
    const tus = buildTranscriptionUnits(structure, flatContainers);
    const regMap = buildRegulatoryMap(structure, tus);
    const stats = _computeStats(allParts, containers, interactions, tus);
    const isEmpty = (allParts.length === 0 && containers.length === 0);

    // When the design is empty, default to Workbench (only if the user hasn't picked another tab).
    if (isEmpty && !_userPickedTab) _activeTab = 'workbench';

    return `
      ${isEmpty ? _renderEmptyHero() : _renderHeroDashboard(stats)}
      ${isEmpty ? '' : _renderCommandBar()}
      ${isEmpty ? '' : _renderCategoryRibbon(stats)}
      ${_renderTabBar()}
      <div class="bo-tab-content">
        ${_activeTab === 'structure' ? (isEmpty ? _renderEmptyState() : _renderStructureTab(structure, flatContainers, tus)) : ''}
        ${_activeTab === 'cassettes' ? (isEmpty ? _renderEmptyState() : _renderCassettesTab(tus, structure)) : ''}
        ${_activeTab === 'regulation' ? (isEmpty ? _renderEmptyState() : _renderRegulationTab(interactions, regMap, structure)) : ''}
        ${_activeTab === 'analytics' ? (isEmpty ? _renderEmptyState() : _renderAnalyticsTab(stats, structure, tus)) : ''}
        ${_activeTab === 'workbench' ? '<div id="boWorkbenchHost" class="bo-workbench-host"></div>' : ''}
      </div>
      ${isEmpty ? '' : _renderStatusBar(stats)}`;
  }

  /* Compact hero shown in empty/no-structure state so the Workbench has room. */
  function _renderEmptyHero() {
    return `
    <div class="bo-hero bo-hero-compact">
      <div class="bo-hero-inner">
        <div class="bo-hero-title">
          <svg viewBox="0 0 20 20" width="14" height="14"><path d="M4 3c0 4 6 5 6 7s-6 3-6 7" stroke="#22d3ee" stroke-width="1.5" fill="none"/><path d="M16 3c0 4-6 5-6 7s6 3 6 7" stroke="#a855f7" stroke-width="1.5" fill="none"/></svg>
          <span>Structural Intelligence · Sequence Workbench</span>
        </div>
      </div>
    </div>`;
  }

  /* ── Hero Dashboard ── */
  function _renderHeroDashboard(stats) {
    const complexityClass = stats.complexity <= 3 ? 'bo-cx-low' : stats.complexity <= 7 ? 'bo-cx-med' : 'bo-cx-high';
    const complexityLabel = stats.complexity <= 3 ? 'Simple' : stats.complexity <= 7 ? 'Moderado' : 'Complejo';
    return `
    <div class="bo-hero">
      <div class="bo-hero-inner">
        <div class="bo-hero-title">
          <svg viewBox="0 0 20 20" width="14" height="14"><path d="M4 3c0 4 6 5 6 7s-6 3-6 7" stroke="#22d3ee" stroke-width="1.5" fill="none"/><path d="M16 3c0 4-6 5-6 7s6 3 6 7" stroke="#a855f7" stroke-width="1.5" fill="none"/></svg>
          <span>Structural Intelligence</span>
        </div>
        <div class="bo-hero-grid">
          <div class="bo-metric" title="Partes biológicas detectadas">
            <span class="bo-metric-val">${stats.totalParts}</span>
            <span class="bo-metric-lbl">Partes</span>
          </div>
          <div class="bo-metric" title="Contenedores (circuits, devices, pathways, plasmids)">
            <span class="bo-metric-val">${stats.totalContainers}</span>
            <span class="bo-metric-lbl">Contenedores</span>
          </div>
          <div class="bo-metric" title="Interacciones regulatorias">
            <span class="bo-metric-val">${stats.totalInteractions}</span>
            <span class="bo-metric-lbl">Interacciones</span>
          </div>
          <div class="bo-metric" title="Unidades transcripcionales">
            <span class="bo-metric-val">${stats.totalTUs}</span>
            <span class="bo-metric-lbl">TUs</span>
          </div>
          <div class="bo-metric" title="Operones detectados">
            <span class="bo-metric-val">${stats.operonCount}</span>
            <span class="bo-metric-lbl">Operones</span>
          </div>
          <div class="bo-metric ${complexityClass}" title="Índice de complejidad del circuito (0-10)">
            <span class="bo-metric-val">${stats.complexity}</span>
            <span class="bo-metric-lbl">${complexityLabel}</span>
          </div>
        </div>
        <div class="bo-hero-sub">
          ${stats.avgGC ? `<span class="bo-hsub-pill" title="GC% promedio">GC ${stats.avgGC}%</span>` : ''}
          ${stats.totalBp > 0 ? `<span class="bo-hsub-pill" title="Longitud total de secuencia">${_formatBp(stats.totalBp)}</span>` : ''}
          ${stats.organisms.length > 0 ? `<span class="bo-hsub-pill bo-hsub-org" title="Organismos">${escHtml(stats.organisms.join(', '))}</span>` : ''}
          ${stats.maxBSL > 0 ? `<span class="bo-hsub-pill bo-hsub-bsl" title="Nivel de bioseguridad máximo">BSL-${stats.maxBSL}</span>` : ''}
        </div>
      </div>
    </div>`;
  }

  /* ── Command Bar ── */
  function _renderCommandBar(options = {}) {
    const mode = options.mode || 'sidebar';
    return `
    <div class="bo-cmdbar">
      <div class="bo-cmd-search">
        <svg viewBox="0 0 16 16" width="12" height="12" class="bo-cmd-icon"><circle cx="6.5" cy="6.5" r="4.5" stroke="#484f58" stroke-width="1.5" fill="none"/><line x1="10" y1="10" x2="14" y2="14" stroke="#484f58" stroke-width="1.5" stroke-linecap="round"/></svg>
        <input type="text" class="bo-cmd-input" id="boFilterInput"
               placeholder="Buscar partes, cassettes, plasmids, reguladores…" value="${escHtml(_filterText)}">
        ${_filterText ? '<button class="bo-cmd-clear" id="boClearFilter" title="Limpiar filtro">✕</button>' : ''}
      </div>
      <div class="bo-cmd-actions">
        <div class="bo-cmd-group">
          <span class="bo-cmd-label">Ordenar</span>
          ${_renderSortBtn('line', 'Línea')}
          ${_renderSortBtn('name', 'Nombre')}
          ${_renderSortBtn('gc', 'GC%')}
          ${_renderSortBtn('length', 'Longitud')}
        </div>
        <div class="bo-cmd-group">
          <span class="bo-cmd-label">Vista</span>
          ${_renderLayoutBtn('compact', '≡')}
          ${_renderLayoutBtn('detailed', '☰')}
          ${_renderLayoutBtn('card', '▦')}
        </div>
        <div class="bo-cmd-group">
          <button class="bo-cmd-btn" data-outline-view="text" title="Vista de texto">TXT</button>
          <button class="bo-cmd-btn" data-outline-view="canvas" title="Vista de canvas SBOL">CVS</button>
          <button class="bo-cmd-btn" data-outline-view="plasmid" title="Mapa plasmídico">MAP</button>
          <button class="bo-cmd-btn" id="boExportOutline" title="Exportar outline a JSON">⤓</button>
          <button class="bo-cmd-btn" id="boCopyOutline" title="Copiar nombres al portapapeles">⎘</button>
        </div>
        ${mode === 'workbench' ? `<div class="bo-cmd-group">
          <span class="bo-cmd-label">Operar</span>
          <button class="bo-cmd-btn" data-bo-op="insert-selection" title="Insertar scaffold contextual">Scaffold</button>
          <button class="bo-cmd-btn" data-bo-op="insert-regulation" title="Insertar regla de regulación">Regla</button>
          <button class="bo-cmd-btn" data-bo-op="open-parts-library" title="Abrir Parts Library contextual">Partes</button>
          <button class="bo-cmd-btn" data-bo-op="open-protocol" title="Abrir Protocol Generator">Protocolo</button>
          <button class="bo-cmd-btn" data-bo-op="open-biosafety" title="Abrir Biosecurity Scanner">Scanner</button>
        </div>` : ''}
      </div>
      ${mode === 'workbench' && _workbenchActionNotice ? `<div class="bo-cmd-feedback bo-cmd-feedback-${escAttr(_workbenchActionNotice.tone || 'info')}">${escHtml(_workbenchActionNotice.message || '')}</div>` : ''}
    </div>`;
  }

  function _renderSortBtn(mode, label) {
    return `<button class="bo-cmd-pill${_sortMode === mode ? ' bo-cmd-pill-on' : ''}" data-sort-mode="${mode}">${label}</button>`;
  }
  function _renderLayoutBtn(mode, icon) {
    return `<button class="bo-cmd-pill${_layoutMode === mode ? ' bo-cmd-pill-on' : ''}" data-layout-mode="${mode}" title="${mode}">${icon}</button>`;
  }

  /* ── Category Ribbon ── */
  function _renderCategoryRibbon(stats) {
    let html = '<div class="bo-ribbon">';
    for (const [cat, def] of Object.entries(CATEGORIES)) {
      const count = stats.catCounts[cat] || 0;
      if (count === 0) continue;
      const active = _catFilter.size === 0 || _catFilter.has(cat);
      html += `<button class="bo-ribbon-chip${active ? ' bo-ribbon-on' : ''}" data-cat-toggle="${cat}" style="--cat-color:${def.color}" title="${def.sbol}">
        ${def.svgIcon}<span class="bo-ribbon-lbl">${def.label}</span><span class="bo-ribbon-cnt">${count}</span>
      </button>`;
    }
    html += `<button class="bo-ribbon-reset" id="boResetCatFilter" title="Mostrar todas las categorías">Todas</button>`;
    html += '</div>';
    return html;
  }

  /* ── Tab Bar ── */
  function _renderTabBar() {
    const tabs = [
      { id: 'structure', label: 'Estructura', icon: '⬡' },
      { id: 'cassettes', label: 'Cassettes', icon: '⊞' },
      { id: 'regulation', label: 'Regulación', icon: '⇄' },
      { id: 'analytics', label: 'Analytics', icon: '◈' },
      { id: 'workbench', label: 'Workbench', icon: '⚗' },
    ];
    return `<div class="bo-tabs">${tabs.map(t =>
      `<button class="bo-tab${_activeTab === t.id ? ' bo-tab-active' : ''}" data-tab="${t.id}"><span class="bo-tab-icon">${t.icon}</span>${t.label}</button>`
    ).join('')}</div>`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     FULL WORKBENCH SURFACE
  ═══════════════════════════════════════════════════════════════════════ */
  function _renderFullWorkbench(structure) {
    const { containers, allParts, interactions } = structure;
    const flatContainers = flattenContainers(containers);
    const tus = buildTranscriptionUnits(structure, flatContainers);
    const regMap = buildRegulatoryMap(structure, tus);
    const stats = _computeStats(allParts, containers, interactions, tus);
    const selection = _resolveWorkbenchSelection(structure, flatContainers, tus, regMap);
    const sequenceInfo = _getSelectionSequenceInfo(selection, structure);
    const hotspots = _buildWorkbenchHotspots(structure, flatContainers, tus, regMap);
    const checklist = _buildWorkbenchChecklist(stats);
    const gaps = _buildWorkbenchGaps(stats, structure, tus, regMap);
    const ctx = { structure, flatContainers, tus, regMap, stats, selection, seqInfo: sequenceInfo };
    const isEmpty = allParts.length === 0 && containers.length === 0;

    return `
      <div class="bo-full-shell">
        <div class="bo-full-hero">
          <div class="bo-full-hero-copy">
            <span class="bo-full-kicker">Biological Outline Workbench</span>
            <h2 class="bo-full-title">Entorno estructural del diseño activo</h2>
            <p class="bo-full-desc">Convierte el outline en una mesa de trabajo real: estructura, unidades transcripcionales, regulación, dossier y secuencia cruzada en una sola superficie.</p>
          </div>
          <div class="bo-full-hero-metrics">
            ${_renderWorkbenchHeroMetric(stats.totalParts, 'partes')}
            ${_renderWorkbenchHeroMetric(stats.totalTUs, 'TUs')}
            ${_renderWorkbenchHeroMetric(stats.totalInteractions, 'interacciones')}
            ${_renderWorkbenchHeroMetric(stats.maxBSL ? `BSL-${stats.maxBSL}` : 'N/D', 'bioseguridad')}
          </div>
        </div>
        ${_renderCommandBar({ mode: 'workbench', selection, stats })}
        ${_renderCategoryRibbon(stats)}
        <div class="bo-full-grid">
          <aside class="bo-full-rail">
            ${_renderWorkbenchNavigator(structure, flatContainers, tus, regMap, selection, hotspots)}
          </aside>
          <main class="bo-full-main">
            ${_renderWorkbenchSelectionDossier(selection, structure, flatContainers, tus, regMap, stats, hotspots, gaps)}
            ${_renderWorkbenchOperationsDeck(ctx, checklist)}
            <div class="bo-full-center-tabs">
              ${_renderWorkbenchCenterTab('structure', 'Estructura')}
              ${_renderWorkbenchCenterTab('cassettes', 'Cassettes')}
              ${_renderWorkbenchCenterTab('regulation', 'Regulación')}
              ${_renderWorkbenchCenterTab('verification', 'Verificación')}
              ${_renderWorkbenchCenterTab('analytics', 'Analytics')}
            </div>
            <div class="bo-full-center-body">
              ${isEmpty && _workbenchCenterTab !== 'verification' ? _renderEmptyState() : ''}
              ${!isEmpty && _workbenchCenterTab === 'structure' ? _renderStructureTab(structure, flatContainers, tus) : ''}
              ${!isEmpty && _workbenchCenterTab === 'cassettes' ? _renderCassettesTab(tus, structure) : ''}
              ${!isEmpty && _workbenchCenterTab === 'regulation' ? _renderRegulationTab(interactions, regMap, structure) : ''}
              ${_workbenchCenterTab === 'verification' ? _renderWorkbenchVerificationTab(ctx) : ''}
              ${!isEmpty && _workbenchCenterTab === 'analytics' ? _renderAnalyticsTab(stats, structure, tus) : ''}
            </div>
          </main>
          <aside class="bo-full-side">
            ${_renderWorkbenchInspector(selection, structure, stats, hotspots, checklist, gaps)}
          </aside>
        </div>
        ${_renderStatusBar(stats)}
      </div>`;
  }

  function _renderWorkbenchHeroMetric(value, label) {
    return `<div class="bo-full-hero-card"><span class="bo-full-hero-value">${escHtml(String(value))}</span><span class="bo-full-hero-label">${escHtml(label)}</span></div>`;
  }

  function _renderWorkbenchCenterTab(tabId, label) {
    return `<button class="bo-full-tab${_workbenchCenterTab === tabId ? ' bo-full-tab-active' : ''}" data-bo-center-tab="${tabId}">${escHtml(label)}</button>`;
  }

  function _renderWorkbenchNavigator(structure, flatContainers, tus, regMap, selection, hotspots) {
    const visibleContainers = _filterText ? flatContainers.filter(containerMatchesFilter) : flatContainers;
    const visibleTus = _filterText ? tus.filter(_tuMatchesFilter) : tus;
    const visibleRegs = _filterText ? regMap.filter(_regNodeMatchesFilter) : regMap;
    const visibleParts = _filterText ? _sortParts(structure.allParts.filter(matchesFilter)) : _sortParts(structure.allParts).slice(0, 28);

    return [
      _renderWorkbenchRailSection('Mission control', _renderWorkbenchNavButton({ key: 'overview', icon: '◎', label: 'Resumen vivo', detail: `${structure.allParts.length} partes · ${tus.length} TUs` }, selection.key)),
      _renderWorkbenchRailSection('Hotspots', hotspots.map(item => _renderWorkbenchNavButton(item, selection.key)).join('')),
      _renderWorkbenchRailSection('Contenedores', visibleContainers.map(container => _renderWorkbenchNavButton({
        key: _containerSelectionKey(container),
        icon: (CONTAINER_DEFS[container.type] || CONTAINER_DEFS.struct).label.slice(0, 1),
        label: container.name,
        detail: `${container.type} · ${countPartsInContainer(container)} partes`,
      }, selection.key)).join('')),
      _renderWorkbenchRailSection('Cassettes', visibleTus.map(unit => _renderWorkbenchNavButton({
        key: _tuSelectionKey(unit),
        icon: unit.isOperon ? '⊞' : '▹',
        label: unit.name,
        detail: `${unit.parts.length} partes · ${unit.scopeName}`,
      }, selection.key)).join('')),
      _renderWorkbenchRailSection('Reguladores', visibleRegs.slice(0, 20).map(node => _renderWorkbenchNavButton({
        key: _regSelectionKey(node),
        icon: '⇄',
        label: node.name,
        detail: `${node.incoming.length} in · ${node.outgoing.length} out`,
      }, selection.key)).join('')),
      _renderWorkbenchRailSection('Partes clave', visibleParts.map(part => _renderWorkbenchNavButton({
        key: _partSelectionKey(part),
        icon: (CATEGORIES[part.category || part.type] || CATEGORIES.sequence).icon,
        label: part.name,
        detail: `${part.category || part.type} · L${part.line}`,
      }, selection.key)).join('')),
    ].join('');
  }

  function _renderWorkbenchRailSection(title, body) {
    return `<section class="bo-full-rail-section"><div class="bo-full-rail-title">${escHtml(title)}</div>${body || '<div class="bo-full-empty-note">Sin elementos visibles.</div>'}</section>`;
  }

  function _renderWorkbenchNavButton(entry, activeKey) {
    const active = entry.key === activeKey ? ' bo-full-nav-active' : '';
    return `<button class="bo-full-nav-btn${active}" data-bo-select="${escAttr(entry.key)}" title="${escAttr(entry.label)}">
      <span class="bo-full-nav-icon">${entry.icon || '•'}</span>
      <span class="bo-full-nav-main">
        <span class="bo-full-nav-label">${highlightFilter(escHtml(entry.label))}</span>
        ${entry.detail ? `<span class="bo-full-nav-meta">${escHtml(entry.detail)}</span>` : ''}
      </span>
    </button>`;
  }

  function _renderWorkbenchSelectionDossier(selection, structure, flatContainers, tus, regMap, stats, hotspots, gaps) {
    switch (selection.kind) {
      case 'container':
        return _renderWorkbenchContainerDossier(selection.item, structure, flatContainers, tus);
      case 'part':
        return _renderWorkbenchPartDossier(selection.item, structure, flatContainers, tus);
      case 'tu':
        return _renderWorkbenchTUDossier(selection.item, structure);
      case 'regulator':
        return _renderWorkbenchRegulatorDossier(selection.item);
      default:
        return _renderWorkbenchOverviewDossier(structure, stats, hotspots, gaps, tus, regMap);
    }
  }

  function _renderWorkbenchOverviewDossier(structure, stats, hotspots, gaps, tus, regMap) {
    const sequenceInfo = _getSelectionSequenceInfo({ kind: 'overview' }, structure);
    return `
      <section class="bo-full-section">
        <div class="bo-full-section-top">
          <div>
            <span class="bo-full-section-kicker">Mission control</span>
            <h3 class="bo-full-section-title">Estado operativo del outline</h3>
            <p class="bo-full-section-desc">El documento activo se traduce a cassettes, jerarquía y regulación con datos listos para navegación cruzada.</p>
          </div>
          ${_renderWorkbenchActionStrip(_editor?.getPosition?.()?.lineNumber || 1, '', sequenceInfo)}
        </div>
        <div class="bo-full-stat-grid">
          ${_renderWorkbenchMetricCard(stats.totalContainers, 'Contenedores', 'circuit / device / pathway / plasmid')}
          ${_renderWorkbenchMetricCard(stats.operonCount, 'Operones', 'multi-CDS detectados')}
          ${_renderWorkbenchMetricCard(stats.avgGC ? `${stats.avgGC}%` : 'N/D', 'GC medio', 'sobre secuencias disponibles')}
          ${_renderWorkbenchMetricCard(stats.totalBp ? _formatBp(stats.totalBp) : 'N/D', 'Secuencia', 'material estructural trazable')}
        </div>
        <div class="bo-full-two-col">
          <div class="bo-full-card">
            <div class="bo-full-card-title">Gaps priorizados</div>
            <div class="bo-full-gap-list">
              ${gaps.length ? gaps.map(item => `<div class="bo-full-gap bo-full-gap-${item.tone}"><strong>${escHtml(item.title)}</strong><span>${escHtml(item.detail)}</span></div>`).join('') : '<div class="bo-full-empty-note">Sin gaps críticos. El outline ya ofrece una estructura defendible.</div>'}
            </div>
          </div>
          <div class="bo-full-card">
            <div class="bo-full-card-title">Hotspots activos</div>
            <div class="bo-full-mini-list">
              ${hotspots.length ? hotspots.map(item => `<button class="bo-full-mini-row" data-bo-select="${escAttr(item.key)}"><span class="bo-full-mini-main">${escHtml(item.label)}</span><span class="bo-full-mini-detail">${escHtml(item.detail)}</span></button>`).join('') : '<div class="bo-full-empty-note">Sin hotspots todavía.</div>'}
            </div>
          </div>
        </div>
        <div class="bo-full-two-col">
          <div class="bo-full-card">
            <div class="bo-full-card-title">Cassettes en foco</div>
            <div class="bo-full-mini-list">
              ${tus.length ? tus.slice(0, 6).map(unit => `<button class="bo-full-mini-row" data-bo-select="${escAttr(_tuSelectionKey(unit))}"><span class="bo-full-mini-main">${escHtml(unit.name)}</span><span class="bo-full-mini-detail">${unit.parts.length} partes · ${escHtml(unit.scopeName)}</span></button>`).join('') : '<div class="bo-full-empty-note">Todavía no se detectan TUs.</div>'}
            </div>
          </div>
          <div class="bo-full-card">
            <div class="bo-full-card-title">Nodos regulatorios</div>
            <div class="bo-full-mini-list">
              ${regMap.length ? regMap.slice(0, 6).map(node => `<button class="bo-full-mini-row" data-bo-select="${escAttr(_regSelectionKey(node))}"><span class="bo-full-mini-main">${escHtml(node.name)}</span><span class="bo-full-mini-detail">${node.incoming.length} entradas · ${node.outgoing.length} salidas</span></button>`).join('') : '<div class="bo-full-empty-note">Sin red regulatoria explícita.</div>'}
            </div>
          </div>
        </div>
      </section>`;
  }

  function _renderWorkbenchContainerDossier(container, structure, flatContainers, tus) {
    const parts = _collectContainerParts(container);
    const sequenceInfo = _getSelectionSequenceInfo({ kind: 'container', item: container }, structure);
    const tuCount = tus.filter(unit => unit.scopeName === container.name).length;
    const counts = groupPartsByCategory(parts);
    return `
      <section class="bo-full-section">
        <div class="bo-full-section-top">
          <div>
            <span class="bo-full-section-kicker">Contenedor</span>
            <h3 class="bo-full-section-title">${escHtml(container.name)}</h3>
            <p class="bo-full-section-desc">${escHtml((CONTAINER_DEFS[container.type] || CONTAINER_DEFS.struct).label)} · jerarquía ${container.depth || 0} · L${container.line}-L${container.endLine || container.line}</p>
          </div>
          ${_renderWorkbenchActionStrip(container.line, container.name, sequenceInfo)}
        </div>
        <div class="bo-full-stat-grid">
          ${_renderWorkbenchMetricCard(container.type, 'Tipo', 'superficie estructural')}
          ${_renderWorkbenchMetricCard(parts.length, 'Partes', 'incluyendo hijas')}
          ${_renderWorkbenchMetricCard(container.children.length, 'Subniveles', 'contenedores anidados')}
          ${_renderWorkbenchMetricCard(tuCount, 'TUs', 'dentro del contenedor')}
          ${_renderWorkbenchMetricCard(container.organism || 'N/D', 'Organismo', 'contexto declarado')}
          ${_renderWorkbenchMetricCard(container.biosafety ? `BSL-${container.biosafety}` : 'N/D', 'Bioseguridad', container.copyNumber ? `copy ${container.copyNumber}` : 'sin copy number')}
        </div>
        <div class="bo-full-two-col">
          <div class="bo-full-card">
            <div class="bo-full-card-title">Distribución interna</div>
            ${_renderPartDistributionBar(parts)}
            <div class="bo-full-chip-row">${counts.map(([cat, items]) => `<span class="bo-full-chip">${escHtml((CATEGORIES[cat] || CATEGORIES.sequence).label)} · ${items.length}</span>`).join('')}</div>
          </div>
          <div class="bo-full-card">
            <div class="bo-full-card-title">Partes contenidas</div>
            <div class="bo-full-mini-list">
              ${parts.length ? _sortParts(parts).slice(0, 12).map(part => `<button class="bo-full-mini-row" data-bo-select="${escAttr(_partSelectionKey(part))}"><span class="bo-full-mini-main">${escHtml(part.name)}</span><span class="bo-full-mini-detail">${escHtml(part.category || part.type)} · L${part.line}</span></button>`).join('') : '<div class="bo-full-empty-note">Sin partes registradas.</div>'}
            </div>
          </div>
        </div>
        ${sequenceInfo.sequence ? `<div class="bo-full-card"><div class="bo-full-card-title">Secuencia agregada</div><div class="bo-pd-seq"><code>${escHtml(sequenceInfo.sequence.slice(0, 180))}${sequenceInfo.sequence.length > 180 ? '…' : ''}</code></div></div>` : ''}
      </section>`;
  }

  function _renderWorkbenchPartDossier(part, structure, flatContainers, tus) {
    const sequenceInfo = _getSelectionSequenceInfo({ kind: 'part', item: part }, structure);
    const unit = _findUnitForPart(part, tus);
    const container = _findContainerForPart(part, flatContainers);
    const incoming = structure.interactions.filter(item => item.target === part.name);
    const outgoing = structure.interactions.filter(item => item.source === part.name);
    const description = part.dbInfo?.description || 'Sin ficha extendida en PARTS_DB para esta parte.';
    const pubmed = part.dbInfo?.pubmed?.length ? part.dbInfo.pubmed.join(', ') : 'sin referencias';
    return `
      <section class="bo-full-section">
        <div class="bo-full-section-top">
          <div>
            <span class="bo-full-section-kicker">Parte biológica</span>
            <h3 class="bo-full-section-title">${escHtml(part.name)}</h3>
            <p class="bo-full-section-desc">${escHtml(part.category || part.type)} · L${part.line}${unit ? ` · ${escHtml(unit.name)}` : ''}${container ? ` · ${escHtml(container.name)}` : ''}</p>
          </div>
          ${_renderWorkbenchActionStrip(part.line, part.name, sequenceInfo)}
        </div>
        <div class="bo-full-stat-grid">
          ${_renderWorkbenchMetricCard(part.category || part.type, 'Categoría', 'glyph estructural')}
          ${_renderWorkbenchMetricCard(sequenceInfo.sequence ? _formatBp(sequenceInfo.sequence.length) : 'N/D', 'Secuencia', sequenceInfo.source)}
          ${_renderWorkbenchMetricCard(part.properties._gc ? `${part.properties._gc}%` : 'N/D', 'GC%', 'si existe secuencia')}
          ${_renderWorkbenchMetricCard(part.dbInfo?.strength || 'N/D', 'Strength', part.dbInfo?.inducer || 'sin inductor')}
          ${_renderWorkbenchMetricCard(unit?.name || 'N/D', 'Cassette', unit ? `${unit.parts.length} partes` : 'sin TU asociada')}
          ${_renderWorkbenchMetricCard(part.dbInfo?.organism || container?.organism || 'N/D', 'Organismo', part.dbInfo?.igem_id || 'sin iGEM id')}
        </div>
        <div class="bo-full-two-col">
          <div class="bo-full-card">
            <div class="bo-full-card-title">Ficha biológica</div>
            <div class="bo-pd-desc">${escHtml(description)}</div>
            <div class="bo-pd-row"><span class="bo-pd-k">PubMed</span><span class="bo-pd-v">${escHtml(pubmed)}</span></div>
            <div class="bo-pd-row"><span class="bo-pd-k">Inductor</span><span class="bo-pd-v">${escHtml(part.dbInfo?.inducer || 'N/D')}</span></div>
            <div class="bo-pd-row"><span class="bo-pd-k">Alias</span><span class="bo-pd-v">${escHtml(part.dbInfo?.fullName || part.name)}</span></div>
          </div>
          <div class="bo-full-card">
            <div class="bo-full-card-title">Contexto regulatorio</div>
            <div class="bo-pd-row"><span class="bo-pd-k">Entradas</span><span class="bo-pd-v">${incoming.length ? incoming.map(item => `<span class="bo-pd-tag bo-pd-tag-in">${escHtml(item.source)}</span>`).join('') : '<span class="bo-full-empty-note">Sin reguladores declarados.</span>'}</span></div>
            <div class="bo-pd-row"><span class="bo-pd-k">Salidas</span><span class="bo-pd-v">${outgoing.length ? outgoing.map(item => `<span class="bo-pd-tag bo-pd-tag-out">${escHtml(item.target)}</span>`).join('') : '<span class="bo-full-empty-note">No regula targets aún.</span>'}</span></div>
          </div>
        </div>
        ${sequenceInfo.sequence ? `<div class="bo-full-card"><div class="bo-full-card-title">Secuencia asociada</div><div class="bo-pd-seq"><code>${escHtml(sequenceInfo.sequence.slice(0, 180))}${sequenceInfo.sequence.length > 180 ? '…' : ''}</code></div></div>` : ''}
      </section>`;
  }

  function _renderWorkbenchTUDossier(unit, structure) {
    const sequenceInfo = _getSelectionSequenceInfo({ kind: 'tu', item: unit }, structure);
    return `
      <section class="bo-full-section">
        <div class="bo-full-section-top">
          <div>
            <span class="bo-full-section-kicker">Unidad transcripcional</span>
            <h3 class="bo-full-section-title">${escHtml(unit.name)}</h3>
            <p class="bo-full-section-desc">${escHtml(unit.scopeName)} · ${unit.isOperon ? 'operón' : 'cassette simple'} · L${unit.line}-L${unit.endLine}</p>
          </div>
          ${_renderWorkbenchActionStrip(unit.line, unit.anchorName, sequenceInfo)}
        </div>
        <div class="bo-full-stat-grid">
          ${_renderWorkbenchMetricCard(unit.parts.length, 'Partes', 'pipeline del cassette')}
          ${_renderWorkbenchMetricCard(unit.codingParts.length, 'CDS', unit.isOperon ? 'multi-cistrónico' : 'cassette simple')}
          ${_renderWorkbenchMetricCard(unit.regulators.length, 'Inputs', 'regulación entrante')}
          ${_renderWorkbenchMetricCard(unit.targets.length, 'Outputs', 'regulación saliente')}
          ${_renderWorkbenchMetricCard(sequenceInfo.sequence ? _formatBp(sequenceInfo.sequence.length) : 'N/D', 'Secuencia', sequenceInfo.source)}
          ${_renderWorkbenchMetricCard(unit.scopeType, 'Scope', unit.scopeName)}
        </div>
        <div class="bo-full-card">
          <div class="bo-full-card-title">Pipeline del cassette</div>
          ${_renderTUCard(unit, unit.isOperon)}
        </div>
        <div class="bo-full-two-col">
          <div class="bo-full-card">
            <div class="bo-full-card-title">Entradas regulatorias</div>
            <div class="bo-full-chip-row">${unit.regulators.length ? unit.regulators.map(name => `<span class="bo-full-chip">${escHtml(name)}</span>`).join('') : '<span class="bo-full-empty-note">Sin inputs explícitos.</span>'}</div>
          </div>
          <div class="bo-full-card">
            <div class="bo-full-card-title">Targets downstream</div>
            <div class="bo-full-chip-row">${unit.targets.length ? unit.targets.map(name => `<span class="bo-full-chip">${escHtml(name)}</span>`).join('') : '<span class="bo-full-empty-note">Sin outputs explícitos.</span>'}</div>
          </div>
        </div>
      </section>`;
  }

  function _renderWorkbenchRegulatorDossier(node) {
    return `
      <section class="bo-full-section">
        <div class="bo-full-section-top">
          <div>
            <span class="bo-full-section-kicker">Nodo regulatorio</span>
            <h3 class="bo-full-section-title">${escHtml(node.name)}</h3>
            <p class="bo-full-section-desc">${escHtml(node.scopeName || 'Global')} · ${node.unitName ? escHtml(node.unitName) : 'sin cassette asociado'}</p>
          </div>
          ${_renderWorkbenchActionStrip(node.line || 1, node.name, _getSelectionSequenceInfo({ kind: 'regulator', item: node }, _lastStructure || { containers: [], allParts: [], interactions: [] }))}
        </div>
        <div class="bo-full-stat-grid">
          ${_renderWorkbenchMetricCard(node.incoming.length, 'Inputs', 'regulación entrante')}
          ${_renderWorkbenchMetricCard(node.outgoing.length, 'Outputs', 'regulación saliente')}
          ${_renderWorkbenchMetricCard(node.line || 'N/D', 'Línea', 'ancla en el documento')}
          ${_renderWorkbenchMetricCard(node.scopeType || 'global', 'Scope', node.scopeName || 'Global')}
        </div>
        <div class="bo-full-two-col">
          <div class="bo-full-card">
            <div class="bo-full-card-title">Entradas</div>
            <div class="bo-full-mini-list">${node.incoming.length ? node.incoming.map(item => `<div class="bo-full-mini-row"><span class="bo-full-mini-main">${escHtml(item.source)}</span><span class="bo-full-mini-detail">${escHtml((INTERACTION_TYPES[item.type] || INTERACTION_TYPES.activation).label)}</span></div>`).join('') : '<div class="bo-full-empty-note">Sin entradas registradas.</div>'}</div>
          </div>
          <div class="bo-full-card">
            <div class="bo-full-card-title">Salidas</div>
            <div class="bo-full-mini-list">${node.outgoing.length ? node.outgoing.map(item => `<div class="bo-full-mini-row"><span class="bo-full-mini-main">${escHtml(item.target)}</span><span class="bo-full-mini-detail">${escHtml((INTERACTION_TYPES[item.type] || INTERACTION_TYPES.activation).label)}</span></div>`).join('') : '<div class="bo-full-empty-note">Sin salidas registradas.</div>'}</div>
          </div>
        </div>
      </section>`;
  }

  function _renderWorkbenchInspector(selection, structure, stats, hotspots, checklist, gaps) {
    const sequenceInfo = _getSelectionSequenceInfo(selection, structure);
    return `
      <div class="bo-full-side-tabs">
        <button class="bo-full-side-tab${_workbenchInspectorTab === 'dossier' ? ' bo-full-side-tab-active' : ''}" data-bo-inspector-tab="dossier">Inspector</button>
        <button class="bo-full-side-tab${_workbenchInspectorTab === 'sequence' ? ' bo-full-side-tab-active' : ''}" data-bo-inspector-tab="sequence">Sequence Lab</button>
      </div>
      ${_workbenchInspectorTab === 'sequence' ? _renderWorkbenchSequenceInspector(sequenceInfo) : `
        <section class="bo-full-card">
          <div class="bo-full-card-title">Checklist estructural</div>
          <div class="bo-full-checklist">${checklist.map(item => `<div class="bo-full-check bo-full-check-${item.state}"><span class="bo-full-check-state">${item.state === 'done' ? 'OK' : item.state === 'warn' ? '!' : '·'}</span><div><strong>${escHtml(item.label)}</strong><span>${escHtml(item.detail)}</span></div></div>`).join('')}</div>
        </section>
        <section class="bo-full-card">
          <div class="bo-full-card-title">Hotspots</div>
          <div class="bo-full-mini-list">${hotspots.length ? hotspots.map(item => `<button class="bo-full-mini-row" data-bo-select="${escAttr(item.key)}"><span class="bo-full-mini-main">${escHtml(item.label)}</span><span class="bo-full-mini-detail">${escHtml(item.detail)}</span></button>`).join('') : '<div class="bo-full-empty-note">Sin hotspots calculables.</div>'}</div>
        </section>
        <section class="bo-full-card">
          <div class="bo-full-card-title">Acciones rápidas</div>
          ${_renderWorkbenchActionStrip(selection.line || 1, selection.targetName || '', sequenceInfo)}
          <div class="bo-full-gap-list bo-full-gap-list-tight">${gaps.slice(0, 3).map(item => `<div class="bo-full-gap bo-full-gap-${item.tone}"><strong>${escHtml(item.title)}</strong><span>${escHtml(item.detail)}</span></div>`).join('')}</div>
          <div class="bo-full-card-foot">${escHtml(`${stats.totalParts} partes · ${stats.totalInteractions} interacciones · ${stats.totalTUs} TUs`)}</div>
        </section>`}
    `;
  }

  function _renderWorkbenchSequenceInspector(sequenceInfo) {
    const preview = sequenceInfo.sequence ? `${sequenceInfo.sequence.slice(0, 140)}${sequenceInfo.sequence.length > 140 ? '…' : ''}` : '';
    return `
      <section class="bo-full-card">
        <div class="bo-full-card-title">Sequence Lab conectado</div>
        <div class="bo-full-seq-meta">
          <span>${escHtml(sequenceInfo.label || 'Selección activa')}</span>
          <span>${sequenceInfo.sequence ? _formatBp(sequenceInfo.sequence.length) : 'sin secuencia'}</span>
          <span>${escHtml(sequenceInfo.source || 'sin fuente')}</span>
        </div>
        ${sequenceInfo.sequence ? `<div class="bo-pd-seq"><code>${escHtml(preview)}</code></div>` : '<div class="bo-full-empty-note">La selección no aporta secuencia explícita. El laboratorio puede seguir tirando del editor activo manualmente.</div>'}
      </section>
      <div id="boWorkbenchSequenceHost" class="bo-workbench-sequence-host"></div>`;
  }

  function _renderWorkbenchActionStrip(line, targetName, sequenceInfo) {
    return `<div class="bo-full-action-strip">
      ${line ? `<button class="bo-full-action" data-open-view="text" data-line="${line}">Editor</button>` : ''}
      ${targetName ? `<button class="bo-full-action" data-open-view="canvas" data-line="${line || 1}" data-target-name="${escAttr(targetName)}">Canvas</button>` : ''}
      ${targetName ? `<button class="bo-full-action" data-open-view="plasmid" data-line="${line || 1}" data-target-name="${escAttr(targetName)}">Plasmid</button>` : ''}
      ${targetName ? `<button class="bo-full-action" data-bo-copy-text="${escAttr(targetName)}">Copiar nombre</button>` : ''}
      ${sequenceInfo?.sequence ? '<button class="bo-full-action" data-bo-copy-selected-sequence="1">Copiar secuencia</button>' : ''}
      <button class="bo-full-action" data-bo-inspector-tab="sequence">Sequence Lab</button>
    </div>`;
  }

  function _renderWorkbenchOperationsDeck(ctx, checklist) {
    const { selection, structure, stats, seqInfo: sequenceInfo } = ctx;
    const focus = _selectionDisplayName(selection);
    const completedChecklist = checklist.filter(item => item.state === 'done').length;
    const plan = _buildWorkbenchProfessionalPlan(ctx);
    return `
      <section class="bo-full-ops">
        <div class="bo-full-op-head">
          <div>
            <span class="bo-full-section-kicker">Workbench tools</span>
            <h4 class="bo-full-op-title">Herramientas operativas para ${escHtml(focus)}</h4>
            <p class="bo-full-op-desc">Outline ya no se limita a listar bloques: desde aquí puedes insertar BioScript, lanzar tools del Studio y sacar entregables sobre la selección activa.</p>
          </div>
          <div class="bo-full-op-meta">
            <span class="bo-full-op-pill">${escHtml(selection.kind || 'overview')}</span>
            <span class="bo-full-op-pill">${completedChecklist}/${checklist.length} checks</span>
            ${stats.maxBSL ? `<span class="bo-full-op-pill">BSL-${stats.maxBSL}</span>` : ''}
            ${sequenceInfo.sequence ? `<span class="bo-full-op-pill">${_formatBp(sequenceInfo.sequence.length)}</span>` : ''}
          </div>
        </div>
        <div class="bo-full-op-suite">
          ${_renderWorkbenchSuiteCard('Readiness', `${plan.readiness.score}/100`, plan.readiness.detail, 'copy-checklist', 'Checklist', plan.readiness.tone)}
          ${_renderWorkbenchSuiteCard('Assembly lane', plan.assembly.label, plan.assembly.detail, 'open-assembly', 'Abrir tool', plan.assembly.tone)}
          ${_renderWorkbenchSuiteCard('Workflow next', plan.workflow.label, plan.workflow.detail, 'open-workflow-hub', 'Workflow guiado', plan.workflow.tone)}
          ${_renderWorkbenchSuiteCard('Evidence lane', plan.evidence.label, plan.evidence.detail, 'open-evidence', 'Evidence', plan.evidence.tone)}
          ${_renderWorkbenchSuiteCard('Simulation lane', plan.simulation.label, plan.simulation.detail, 'open-simulation-lane', 'Simular', plan.simulation.tone)}
        </div>
        ${_renderWorkbenchOperationalForms(ctx, plan)}
        <div class="bo-full-op-grid">
          <div class="bo-full-op-card">
            <div class="bo-full-op-card-title">Editar BioScript</div>
            ${_renderWorkbenchOpButton('insert-selection', 'Scaffold contextual', selection.kind === 'overview' ? 'Genera un circuito base listo para editar.' : 'Inserta la selección actual con sintaxis compatible con Outline.', 'primary')}
            ${_renderWorkbenchOpButton('insert-cassette', 'Cassette base', 'Promoter + RBS + gene + terminator preparados para extender.', 'primary')}
            ${_renderWorkbenchOpButton('insert-regulation', 'Regla regulatoria', 'Crea un repress()/activate() anclado a la selección.', 'primary')}
            ${sequenceInfo.sequence ? _renderWorkbenchOpButton('insert-sequence', 'Declarar sequence', 'Inserta la secuencia asociada en el BioScript activo.', 'primary') : _renderWorkbenchOpButton('insert-biosafety', 'Añadir biosafety', 'Inserta o refuerza biosafety: BSL-n en el diseño.', 'primary')}
          </div>
          <div class="bo-full-op-card">
            <div class="bo-full-op-card-title">Cloning y verificación</div>
            ${_renderWorkbenchOpButton('open-assembly', `Abrir ${plan.assembly.label}`, plan.assembly.detail, 'tool')}
            ${_renderWorkbenchOpButton('open-plasmid-map', 'Plasmid map', 'Abre el mapa plasmídico centrado en la selección.', 'tool')}
            ${_renderWorkbenchOpButton('open-restriction-map', 'Restriction Mapper', 'Verifica sitios y estrategia de corte del diseño activo.', 'tool')}
            ${_renderWorkbenchOpButton('open-sequence-analysis', 'GC / sequence analysis', 'Abre el análisis rápido de secuencia y composición.', 'tool')}
            ${_renderWorkbenchOpButton('open-primers', 'Primer Designer', 'Diseña primers sobre la región o secuencia actual.', 'tool')}
            ${_renderWorkbenchOpButton('copy-assembly-brief', 'Copiar assembly brief', 'Memo con método recomendado, riesgos y motivos de secuencia.', 'copy')}
          </div>
          <div class="bo-full-op-card">
            <div class="bo-full-op-card-title">Evidencia y diseño dirigido</div>
            ${_renderWorkbenchOpButton('open-parts-library', 'Parts Library', 'Busca partes compatibles con el foco biológico actual.', 'tool')}
            ${_renderWorkbenchOpButton('open-workbench', 'Genetic Circuit Workbench', 'Empuja la selección al entorno de diseño avanzado.', 'tool')}
            ${_renderWorkbenchOpButton('open-evidence', `Evidence Cockpit · ${plan.evidence.label}`, plan.evidence.detail, 'tool')}
            ${_renderWorkbenchOpButton('open-atlas', 'Translational Atlas', 'Empuja el target actual al análisis translacional.', 'tool')}
            ${_renderWorkbenchOpButton('open-copilot', 'Scientific Copilot', 'Pide hipótesis, análisis estructural y preguntas siguientes.', 'tool')}
          </div>
          <div class="bo-full-op-card">
            <div class="bo-full-op-card-title">Simulación y riesgo</div>
            ${_renderWorkbenchOpButton('open-simulation-lane', `Abrir ${plan.simulation.label}`, plan.simulation.detail, 'tool')}
            ${_renderWorkbenchOpButton('open-fba', 'FBA / pathway model', 'Lanza modelado de flujo cuando el diseño lo pide.', 'tool')}
            ${_renderWorkbenchOpButton('open-growth', 'Growth Predictor', 'Evalúa burden y restricciones de crecimiento.', 'tool')}
            ${_renderWorkbenchOpButton('open-stats', 'Statistics Dashboard', 'Cruza la hipótesis con analítica y estadística.', 'tool')}
            ${_renderWorkbenchOpButton('open-risk', 'Risk Assessment Dashboard', 'Sube un nivel la revisión cuantitativa del diseño.', 'tool')}
            ${_renderWorkbenchOpButton('open-biosafety', 'Biosecurity Scanner', 'Evalúa el BioScript activo con contexto de bioseguridad.', 'tool')}
          </div>
          <div class="bo-full-op-card">
            <div class="bo-full-op-card-title">Workflow y entregables</div>
            ${_renderWorkbenchOpButton('open-workflow-hub', `Workflow · ${plan.workflow.label}`, plan.workflow.detail, 'tool')}
            ${_renderWorkbenchOpButton('open-protocol', 'Protocol Generator', 'Lleva el diseño activo a una preparación wet-lab.', 'tool')}
            ${_renderWorkbenchOpButton('open-optimizer', 'Design Optimizer', 'Abre optimización computacional cuando el diseño lo requiere.', 'tool')}
            ${_renderWorkbenchOpButton('copy-dossier', 'Copiar memo', 'Resume selección, secuencia, BSL y piezas clave.', 'copy')}
            ${_renderWorkbenchOpButton('copy-checklist', 'Copiar checklist', 'Checklist estructural lista para compartir o ejecutar.', 'copy')}
            ${_renderWorkbenchOpButton('copy-outline', 'Copiar inventario', 'Lista rápida de partes detectadas en el documento.', 'copy')}
            ${_renderWorkbenchOpButton('export-outline', 'Exportar JSON', 'Vuelca la estructura completa del outline a disco.', 'copy')}
          </div>
        </div>
      </section>`;
  }

  function _renderWorkbenchOpButton(action, label, detail, tone = 'neutral') {
    return `<button class="bo-full-op-btn bo-full-op-btn-${tone}" data-bo-op="${escAttr(action)}">
      <span class="bo-full-op-label">${escHtml(label)}</span>
      <span class="bo-full-op-detail">${escHtml(detail)}</span>
    </button>`;
  }

  function _renderWorkbenchSuiteCard(label, value, detail, action, actionLabel, tone = 'neutral') {
    return `<div class="bo-full-suite-card bo-full-suite-card-${tone}">
      <div class="bo-full-suite-label">${escHtml(label)}</div>
      <div class="bo-full-suite-value">${escHtml(value)}</div>
      <div class="bo-full-suite-detail">${escHtml(detail)}</div>
      <button class="bo-full-suite-btn" data-bo-op="${escAttr(action)}">${escHtml(actionLabel)}</button>
    </div>`;
  }

  function _renderWorkbenchMetricCard(value, label, detail) {
    return `<div class="bo-full-stat-card"><span class="bo-full-stat-value">${escHtml(String(value))}</span><span class="bo-full-stat-label">${escHtml(label)}</span>${detail ? `<span class="bo-full-stat-detail">${escHtml(detail)}</span>` : ''}</div>`;
  }

  function _renderWorkbenchOperationalForms(ctx, plan) {
    const assembly = _getWorkbenchAssemblyFormState(ctx);
    const pcr = _getWorkbenchPcrFormState(ctx);
    const validation = _getWorkbenchValidationFormState(ctx);
    return `
      <div class="bo-full-form-grid">
        <section class="bo-full-form-card">
          <div class="bo-full-form-head">
            <span class="bo-full-op-card-title">Assembly planning</span>
            <strong>${escHtml(plan.assembly.label)}</strong>
            <p>${escHtml(plan.assembly.detail)}</p>
          </div>
          <div class="bo-full-form-fields">
            ${_renderWorkbenchFormControl('assembly', 'constructName', 'Constructo', assembly.constructName, null, { placeholder: 'pSynBioConstruct' })}
            ${_renderWorkbenchFormControl('assembly', 'assemblyMethod', 'Método', assembly.assemblyMethod, [
              { value: 'Golden Gate', label: 'Golden Gate' },
              { value: 'Gibson', label: 'Gibson' },
              { value: 'Restriction-Ligation', label: 'Restriction / ligation' },
            ], { note: 'Se usa tanto para el draft en editor como para el workflow .bio.' })}
            ${_renderWorkbenchFormControl('assembly', 'backbone', 'Backbone', assembly.backbone, null, { placeholder: 'p15A' })}
            ${_renderWorkbenchFormControl('assembly', 'marker', 'Selección', assembly.marker, null, { placeholder: 'AmpR' })}
            ${_renderWorkbenchFormControl('assembly', 'insertGoal', 'Objetivo de inserto', assembly.insertGoal, null, { placeholder: 'reporter cassette' })}
            ${_renderWorkbenchFormControl('assembly', 'overhangLeft', 'Overhang 5\'', assembly.overhangLeft, null, { placeholder: 'AATG', note: 'Usa 4 nt si vas por Golden Gate.' })}
            ${_renderWorkbenchFormControl('assembly', 'overhangRight', 'Overhang 3\'', assembly.overhangRight, null, { placeholder: 'GCTT' })}
          </div>
          <div class="bo-full-form-actions">
            ${_renderWorkbenchOpButton('generate-assembly-workflow', 'Generar workflow .bio', 'Crea un draft de construcción de plásmido con estos parámetros.', 'primary')}
            ${_renderWorkbenchOpButton('insert-assembly-template', 'Insertar bloque de ensamblaje', 'Inserta un scaffold operativo en el editor activo.', 'primary')}
            ${_renderWorkbenchOpButton('open-assembly', 'Abrir toolchain de ensamblaje', 'Lanza el planner recomendado para esta construcción.', 'tool')}
          </div>
        </section>
        <section class="bo-full-form-card">
          <div class="bo-full-form-head">
            <span class="bo-full-op-card-title">PCR planning</span>
            <strong>${escHtml(pcr.targetRegion || _selectionDisplayName(ctx.selection))}</strong>
            <p>Configura región, tamaño esperado, Tm y QC antes de lanzar primers o protocolo.</p>
          </div>
          <div class="bo-full-form-fields">
            ${_renderWorkbenchFormControl('pcr', 'targetRegion', 'Región objetivo', pcr.targetRegion, null, { placeholder: 'cassette_1' })}
            ${_renderWorkbenchFormControl('pcr', 'ampliconBp', 'Amplicón esperado (bp)', pcr.ampliconBp, null, { type: 'number', placeholder: '850' })}
            ${_renderWorkbenchFormControl('pcr', 'primerMode', 'Estrategia de primers', pcr.primerMode, [
              { value: 'flanking', label: 'Flanking' },
              { value: 'junction', label: 'Junction / assembly junction' },
              { value: 'tiling', label: 'Tiling / walking' },
            ])}
            ${_renderWorkbenchFormControl('pcr', 'polymerase', 'Polimerasa', pcr.polymerase, [
              { value: 'Phusion', label: 'Phusion' },
              { value: 'Q5', label: 'Q5' },
              { value: 'Taq', label: 'Taq' },
            ])}
            ${_renderWorkbenchFormControl('pcr', 'tmTarget', 'Tm objetivo (°C)', pcr.tmTarget, null, { type: 'number', placeholder: '60' })}
            ${_renderWorkbenchFormControl('pcr', 'annealWindow', 'Ventana de annealing', pcr.annealWindow, null, { placeholder: '20-24 nt' })}
            ${_renderWorkbenchFormControl('pcr', 'qcGate', 'QC gate', pcr.qcGate, null, { placeholder: 'single-band + Sanger' })}
          </div>
          <div class="bo-full-form-actions">
            ${_renderWorkbenchOpButton('copy-pcr-brief', 'Copiar plan PCR', 'Saca el brief listo para banco, Slack o cuaderno.', 'copy')}
            ${_renderWorkbenchOpButton('insert-pcr-template', 'Insertar bloque PCR', 'Inserta una plantilla de PCR y QC en el editor activo.', 'primary')}
            ${_renderWorkbenchOpButton('open-primers', 'Abrir Primer Designer', 'Pasa la región actual al diseñador de primers.', 'tool')}
          </div>
        </section>
        <section class="bo-full-form-card">
          <div class="bo-full-form-head">
            <span class="bo-full-op-card-title">Validation gate</span>
            <strong>${escHtml(validation.validationFocus)}</strong>
            <p>Define criterio de aceptación, readout y réplicas para cerrar la validación del constructo.</p>
          </div>
          <div class="bo-full-form-fields">
            ${_renderWorkbenchFormControl('validation', 'circuitName', 'Diseño / circuito', validation.circuitName, null, { placeholder: 'ValidationReference' })}
            ${_renderWorkbenchFormControl('validation', 'host', 'Host', validation.host, null, { placeholder: 'E_coli' })}
            ${_renderWorkbenchFormControl('validation', 'validationFocus', 'Foco', validation.validationFocus, [
              { value: 'estabilidad', label: 'Estabilidad' },
              { value: 'dinamica', label: 'Dinámica regulatoria' },
              { value: 'burden', label: 'Burden / growth' },
              { value: 'bioseguridad', label: 'Bioseguridad' },
            ])}
            ${_renderWorkbenchFormControl('validation', 'assayReadout', 'Readout', validation.assayReadout, [
              { value: 'fluorescencia', label: 'Fluorescencia' },
              { value: 'qPCR', label: 'qPCR' },
              { value: 'growth', label: 'Growth / burden' },
              { value: 'secuenciacion', label: 'Secuenciación' },
            ])}
            ${_renderWorkbenchFormControl('validation', 'replicateCount', 'Réplicas', validation.replicateCount, null, { type: 'number', placeholder: '3' })}
            ${_renderWorkbenchFormControl('validation', 'acceptanceGate', 'Criterio de aceptación', validation.acceptanceGate, null, { placeholder: 'respuesta >3x y burden controlado' })}
          </div>
          <div class="bo-full-form-actions">
            ${_renderWorkbenchOpButton('generate-validation-workflow', 'Generar workflow de validación', 'Crea un .bio orientado a validación con estos criterios.', 'primary')}
            ${_renderWorkbenchOpButton('insert-validation-template', 'Insertar checklist de validación', 'Inserta una plantilla accionable en el BioScript activo.', 'primary')}
            ${_renderWorkbenchOpButton('open-protocol', 'Abrir Protocol Generator', 'Prepara protocolo wet-lab desde este gate.', 'tool')}
          </div>
        </section>
      </div>`;
  }

  function _renderWorkbenchFormControl(scope, field, label, value, options = null, config = {}) {
    const attrs = `data-bo-form-scope="${escAttr(scope)}" data-bo-form-field="${escAttr(field)}"`;
    const note = config.note ? `<span class="bo-full-form-note">${escHtml(config.note)}</span>` : '';
    const control = Array.isArray(options)
      ? `<select class="bo-full-form-control" ${attrs}>${options.map(option => `<option value="${escAttr(option.value)}"${String(option.value) === String(value) ? ' selected' : ''}>${escHtml(option.label)}</option>`).join('')}</select>`
      : `<input class="bo-full-form-control" type="${escAttr(config.type || 'text')}" value="${escAttr(value || '')}" placeholder="${escAttr(config.placeholder || '')}" ${attrs}>`;
    return `<label class="bo-full-form-field"><span class="bo-full-form-label">${escHtml(label)}</span>${control}${note}</label>`;
  }

  function _renderWorkbenchVerificationTab(ctx) {
    const plan = _buildWorkbenchProfessionalPlan(ctx);
    const seq = _scanWorkbenchSequence(ctx.seqInfo.sequence || '');
    const assembly = _getWorkbenchAssemblyFormState(ctx);
    const pcr = _getWorkbenchPcrFormState(ctx);
    const validation = _getWorkbenchValidationFormState(ctx);
    const overhangGate = _evaluateWorkbenchOverhangs(assembly);
    const burden = _estimateWorkbenchBurden(ctx);
    const cassetteRows = _buildWorkbenchCassetteAcceptance(ctx);
    const restrictionRows = [
      { label: 'BsaI / BpiI', value: seq.bsaI, tone: seq.bsaI ? 'warn' : 'ok', detail: seq.bsaI ? 'Hay sitios Type IIS visibles; revisa el montaje antes de cerrar Golden Gate.' : 'Sin sitios Type IIS visibles en la secuencia activa.' },
      { label: 'BsmBI / Esp3I', value: seq.bsmBI, tone: seq.bsmBI ? 'warn' : 'ok', detail: seq.bsmBI ? 'La secuencia requiere higiene de BsmBI/Esp3I.' : 'Limpio para Type IIS adicional visible.' },
      { label: 'EcoRI / BamHI / XhoI', value: seq.ecoRI + seq.bamHI + seq.xhoI, tone: (seq.ecoRI + seq.bamHI + seq.xhoI) ? 'warn' : 'ok', detail: (seq.ecoRI + seq.bamHI + seq.xhoI) ? `EcoRI ${seq.ecoRI} · BamHI ${seq.bamHI} · XhoI ${seq.xhoI}` : 'No aparecen sitios clásicos de restricción en la región activa.' },
    ];
    const stages = [
      { title: 'Assembly setup', detail: `${assembly.assemblyMethod} · backbone ${assembly.backbone} · marcador ${assembly.marker}` },
      { title: 'PCR / junction QC', detail: `${pcr.primerMode} · ${pcr.ampliconBp || 'TBD'} bp · Tm ${pcr.tmTarget || '60'} °C · ${pcr.qcGate}` },
      { title: 'Construct validation', detail: `${validation.validationFocus} · ${validation.assayReadout} · ${validation.replicateCount || '2'} réplicas · ${validation.acceptanceGate}` },
    ];
    return `
      <section class="bo-full-verify-shell">
        <section class="bo-full-section">
          <div class="bo-full-section-top">
            <div>
              <span class="bo-full-section-kicker">Construct verification board</span>
              <h3 class="bo-full-section-title">Cloning history y criterios de aceptación</h3>
              <p class="bo-full-section-desc">Esta vista cruza ensamblaje, PCR, burden, sitios de restricción y aceptación por cassette para que el Outline no sea una pared de texto sino una mesa de decisión.</p>
            </div>
            <div class="bo-full-action-strip">
              <button class="bo-full-action" data-bo-op="copy-assembly-brief">Assembly brief</button>
              <button class="bo-full-action" data-bo-op="copy-pcr-brief">PCR brief</button>
              <button class="bo-full-action" data-bo-op="open-restriction-map">Restriction map</button>
              <button class="bo-full-action" data-bo-op="open-protocol">Protocol</button>
            </div>
          </div>
          <div class="bo-full-stat-grid">
            ${_renderWorkbenchMetricCard(`${plan.readiness.score}/100`, 'Readiness', plan.readiness.detail)}
            ${_renderWorkbenchMetricCard(plan.assembly.label, 'Assembly lane', plan.assembly.detail)}
            ${_renderWorkbenchMetricCard(overhangGate.label, 'Overhang gate', overhangGate.detail)}
            ${_renderWorkbenchMetricCard(burden.label, 'Burden', burden.detail)}
          </div>
        </section>
        <div class="bo-full-two-col">
          <section class="bo-full-card">
            <div class="bo-full-card-title">Restriction hygiene</div>
            <div class="bo-full-gap-list">${restrictionRows.map(item => `<div class="bo-full-gap bo-full-gap-${item.tone}"><strong>${escHtml(item.label)} · ${escHtml(String(item.value))}</strong><span>${escHtml(item.detail)}</span></div>`).join('')}</div>
            <div class="bo-full-card-foot">${escHtml(seq.length ? `${_formatBp(seq.length)} · GC ${seq.gc.toFixed(1)}%` : 'Sin secuencia explícita para escanear motivos.')}</div>
          </section>
          <section class="bo-full-card">
            <div class="bo-full-card-title">Gates operativos</div>
            <div class="bo-full-gap-list">
              <div class="bo-full-gap bo-full-gap-${overhangGate.tone}"><strong>${escHtml(overhangGate.label)}</strong><span>${escHtml(overhangGate.detail)}</span></div>
              <div class="bo-full-gap bo-full-gap-${burden.tone}"><strong>${escHtml(burden.label)}</strong><span>${escHtml(burden.detail)}</span></div>
              <div class="bo-full-gap bo-full-gap-${validation.acceptanceGate ? 'ok' : 'warn'}"><strong>Acceptance gate</strong><span>${escHtml(validation.acceptanceGate || 'Define un criterio de aceptación antes de cerrar el constructo.')}</span></div>
              <div class="bo-full-gap bo-full-gap-${pcr.qcGate ? 'ok' : 'warn'}"><strong>PCR QC</strong><span>${escHtml(`${pcr.primerMode} · ${pcr.ampliconBp || 'TBD'} bp · ${pcr.qcGate || 'sin QC definido'}`)}</span></div>
            </div>
          </section>
        </div>
        <div class="bo-full-two-col">
          <section class="bo-full-card">
            <div class="bo-full-card-title">Cloning history / execution board</div>
            <div class="bo-full-verify-stage-list">${stages.map(stage => `<div class="bo-full-verify-stage"><strong>${escHtml(stage.title)}</strong><span>${escHtml(stage.detail)}</span></div>`).join('')}</div>
          </section>
          <section class="bo-full-card">
            <div class="bo-full-card-title">Validation checkpoint</div>
            <div class="bo-full-verify-stage-list">
              <div class="bo-full-verify-stage"><strong>Readout</strong><span>${escHtml(validation.assayReadout)}</span></div>
              <div class="bo-full-verify-stage"><strong>Host</strong><span>${escHtml(validation.host)}</span></div>
              <div class="bo-full-verify-stage"><strong>Réplicas</strong><span>${escHtml(validation.replicateCount || '2')}</span></div>
              <div class="bo-full-verify-stage"><strong>Workflow next</strong><span>${escHtml(plan.workflow.label)}</span></div>
            </div>
          </section>
        </div>
        <section class="bo-full-card">
          <div class="bo-full-card-title">Aceptación por cassette</div>
          <div class="bo-full-verify-cassette-list">${cassetteRows.map(row => `<button class="bo-full-verify-cassette bo-full-verify-cassette-${row.tone}" data-bo-select="${escAttr(row.key)}"><div class="bo-full-verify-row-top"><strong>${escHtml(row.name)}</strong><span>${escHtml(row.verdict)}</span></div><span>${escHtml(row.detail)}</span><div class="bo-full-chip-row">${row.criteria.map(item => `<span class="bo-full-chip">${escHtml(item)}</span>`).join('')}</div></button>`).join('')}</div>
        </section>
      </section>`;
  }

  function _getWorkbenchFormStore(scope) {
    if (scope === 'assembly') return _workbenchAssemblyForm;
    if (scope === 'pcr') return _workbenchPcrForm;
    if (scope === 'validation') return _workbenchValidationForm;
    return null;
  }

  function _hydrateWorkbenchForm(target, defaults, sourceKey) {
    if (target.__sourceKey !== sourceKey) {
      Object.keys(target).forEach(key => delete target[key]);
      Object.assign(target, defaults, { __sourceKey: sourceKey });
      return target;
    }
    Object.keys(defaults).forEach(key => {
      if (target[key] === undefined) target[key] = defaults[key];
    });
    return target;
  }

  function _selectionSequenceLength(ctx) {
    if (ctx.seqInfo.sequence) return ctx.seqInfo.sequence.length;
    return _selectionParts(ctx).reduce((sum, part) => sum + (part.properties?._seqLen || 0), 0);
  }

  function _getWorkbenchAssemblyFormState(ctx) {
    const plan = _recommendAssemblyLane(ctx);
    const selectionName = _sanitizeBioToken(_selectionDisplayName(ctx.selection), 'OutlineConstruct');
    const defaultMethod = plan.key === 'goldengate' ? 'Golden Gate' : plan.key === 'gibson' ? 'Gibson' : 'Restriction-Ligation';
    const backbone = ctx.selection.item?.type === 'plasmid' ? ctx.selection.item.name : 'p15A';
    return _hydrateWorkbenchForm(_workbenchAssemblyForm, {
      constructName: selectionName,
      assemblyMethod: defaultMethod,
      backbone,
      marker: 'AmpR',
      insertGoal: _selectionDisplayName(ctx.selection),
      overhangLeft: plan.key === 'goldengate' ? 'AATG' : '',
      overhangRight: plan.key === 'goldengate' ? 'GCTT' : '',
    }, ctx.selection.key || 'overview');
  }

  function _getWorkbenchPcrFormState(ctx) {
    const sequenceLength = _selectionSequenceLength(ctx);
    return _hydrateWorkbenchForm(_workbenchPcrForm, {
      targetRegion: _selectionDisplayName(ctx.selection),
      ampliconBp: sequenceLength ? String(sequenceLength) : '',
      primerMode: sequenceLength > 1200 ? 'tiling' : 'flanking',
      polymerase: sequenceLength > 1200 ? 'Q5' : 'Phusion',
      tmTarget: '60',
      annealWindow: '20-24 nt',
      qcGate: 'single-band + Sanger',
    }, ctx.selection.key || 'overview');
  }

  function _getWorkbenchValidationFormState(ctx) {
    const codingCount = (ctx.stats.catCounts.cds || 0) + (ctx.stats.catCounts.gene || 0) + (ctx.stats.catCounts.reporter || 0);
    return _hydrateWorkbenchForm(_workbenchValidationForm, {
      circuitName: _sanitizeBioToken(_selectionDisplayName(ctx.selection), 'ValidationReference'),
      host: ctx.stats.organisms[0] || 'E_coli',
      validationFocus: ctx.stats.totalInteractions > 0 ? 'dinamica' : codingCount > 1 ? 'burden' : 'estabilidad',
      assayReadout: (ctx.stats.catCounts.reporter || 0) > 0 ? 'fluorescencia' : 'qPCR',
      replicateCount: ctx.stats.totalTUs > 1 ? '3' : '2',
      acceptanceGate: ctx.stats.totalInteractions > 0 ? 'respuesta >3x y burden controlado' : 'clon correcto + growth aceptable',
    }, ctx.selection.key || 'overview');
  }

  function _normalizeOverhang(value) {
    return String(value || '').trim().toUpperCase().replace(/[^ACGT]/g, '');
  }

  function _evaluateWorkbenchOverhangs(form) {
    const left = _normalizeOverhang(form.overhangLeft);
    const right = _normalizeOverhang(form.overhangRight);
    const isGoldenGate = /golden/i.test(form.assemblyMethod || '');
    if (!left && !right) {
      return {
        tone: isGoldenGate ? 'warn' : 'ok',
        label: isGoldenGate ? 'Overhangs pendientes' : 'Overhangs opcionales',
        detail: isGoldenGate ? 'Golden Gate necesita overhangs definidos y distintos para cerrar el cassette.' : 'Para Gibson o ligación clásica los overhangs no son obligatorios.',
      };
    }
    if (!/^[ACGT]{4}$/.test(left) || !/^[ACGT]{4}$/.test(right)) {
      return {
        tone: 'danger',
        label: 'Overhangs inválidos',
        detail: 'Cada overhang debe tener exactamente 4 nt usando sólo A/C/G/T.',
      };
    }
    if (left === right) {
      return {
        tone: 'danger',
        label: 'Overhangs colisionan',
        detail: 'Los overhangs izquierdo y derecho no deberían ser idénticos si quieres direccionar ensamblaje.',
      };
    }
    return {
      tone: 'ok',
      label: `${left} -> ${right}`,
      detail: isGoldenGate ? 'Par de overhangs coherente para Golden Gate.' : 'Overhangs definidos para junction-PCR o ensamblaje dirigido.',
    };
  }

  function workbenchBurdenScore(stats, sequenceLength) {
    const codingCount = (stats.cds || 0) + (stats.gene || 0) + (stats.reporter || 0);
    let score = codingCount * 10 + (stats.totalTUs || 0) * 8 + (stats.totalInteractions || 0) * 6;
    if ((sequenceLength || 0) > 4000) score += 8;
    if ((stats.maxBSL || 0) > 1) score += 6;
    return score;
  }

  function _estimateWorkbenchBurden(ctx) {
    const codingCount = (ctx.stats.catCounts.cds || 0) + (ctx.stats.catCounts.gene || 0) + (ctx.stats.catCounts.reporter || 0);
    const score = workbenchBurdenScore({
      cds: ctx.stats.catCounts.cds,
      gene: ctx.stats.catCounts.gene,
      reporter: ctx.stats.catCounts.reporter,
      totalTUs: ctx.stats.totalTUs,
      totalInteractions: ctx.stats.totalInteractions,
      maxBSL: ctx.stats.maxBSL,
    }, _selectionSequenceLength(ctx));
    if (score >= 40) {
      return {
        tone: 'danger',
        label: 'Burden alto',
        detail: `${codingCount} CDS/reporter, ${ctx.stats.totalTUs} TUs y ${ctx.stats.totalInteractions} interacciones. Conviene growth check y control de copy number.`,
      };
    }
    if (score >= 22) {
      return {
        tone: 'warn',
        label: 'Burden moderado',
        detail: 'El diseño ya merece revisar crecimiento, expresión y trade-offs antes de escalarlo.',
      };
    }
    return {
      tone: 'ok',
      label: 'Burden contenido',
      detail: 'No aparecen señales fuertes de carga excesiva en la selección activa.',
    };
  }

  function _buildWorkbenchCassetteAcceptance(ctx) {
    if (!ctx.tus.length) {
      const hasParts = ctx.stats.totalParts > 0;
      return [{
        key: ctx.selection.key || 'overview',
        name: _selectionDisplayName(ctx.selection),
        verdict: hasParts ? 'Cassette incompleto' : 'Sin cassette',
        detail: hasParts ? 'Hay piezas detectadas pero todavía no cierran una TU con promoter, CDS y terminator.' : 'Necesitas una estructura mínima para evaluar aceptación por cassette.',
        criteria: hasParts ? ['Añadir promoter', 'Añadir terminator', 'Delimitar TU'] : ['Crear circuito', 'Definir partes', 'Activar validación'],
        tone: hasParts ? 'warn' : 'danger',
      }];
    }

    return ctx.tus.map(tu => {
      const hasPromoter = tu.parts.some(part => part.category === 'promoter');
      const hasCoding = tu.codingParts.length > 0;
      const hasTerminator = tu.parts.some(part => part.category === 'terminator');
      const sequenceBp = tu.parts.reduce((sum, part) => sum + (part.properties?._seqLen || 0), 0);
      const hasSequence = sequenceBp > 0 || tu.parts.some(part => _partSequence(part));
      const hasRegulation = tu.regulators.length > 0 || tu.targets.length > 0;
      const score = [hasPromoter, hasCoding, hasTerminator, hasSequence, hasRegulation].filter(Boolean).length;
      const tone = score >= 4 && hasPromoter && hasCoding && hasTerminator ? 'ok' : score >= 3 ? 'warn' : 'danger';
      return {
        key: _tuSelectionKey(tu),
        name: tu.name,
        verdict: tone === 'ok' ? 'Aceptación provisional' : tone === 'warn' ? 'Revisión requerida' : 'Bloqueado',
        detail: tone === 'ok' ? 'El cassette ya tiene estructura suficiente para pasar a validación dirigida.' : tone === 'warn' ? 'Cierra los huecos antes de lanzar ensamblaje o validación final.' : 'Faltan elementos básicos para aceptar el cassette.',
        criteria: [
          hasPromoter ? 'Promoter' : 'Promoter pendiente',
          hasCoding ? `${tu.codingParts.length} CDS/reporter` : 'Sin CDS',
          hasTerminator ? 'Terminator' : 'Terminator pendiente',
          hasSequence ? `${sequenceBp || 'seq'} bp` : 'Sin secuencia',
          hasRegulation ? `Regulación ${tu.regulators.length + tu.targets.length}` : 'Sin regulación',
        ],
        tone,
      };
    });
  }

  function _resolveWorkbenchSelection(structure, flatContainers, tus, regMap) {
    const inventory = [{ key: 'overview', kind: 'overview', item: null, line: _editor?.getPosition?.()?.lineNumber || 1, targetName: '', label: 'Resumen vivo' }];
    flatContainers.forEach(container => inventory.push({ key: _containerSelectionKey(container), kind: 'container', item: container, line: container.line, targetName: container.name, label: container.name }));
    tus.forEach(unit => inventory.push({ key: _tuSelectionKey(unit), kind: 'tu', item: unit, line: unit.line, targetName: unit.anchorName, label: unit.name }));
    regMap.forEach(node => inventory.push({ key: _regSelectionKey(node), kind: 'regulator', item: node, line: node.line || 1, targetName: node.name, label: node.name }));
    structure.allParts.forEach(part => inventory.push({ key: _partSelectionKey(part), kind: 'part', item: part, line: part.line, targetName: part.name, label: part.name }));
    const current = inventory.find(entry => entry.key === _workbenchSelection) || inventory[0];
    _workbenchSelection = current.key;
    return current;
  }

  function _buildWorkbenchChecklist(stats) {
    const codingCount = (stats.catCounts.cds || 0) + (stats.catCounts.gene || 0) + (stats.catCounts.reporter || 0);
    return [
      { label: 'Promoters definidos', state: stats.catCounts.promoter > 0 ? 'done' : 'todo', detail: stats.catCounts.promoter > 0 ? `${stats.catCounts.promoter} detectados` : 'Añade al menos un promoter' },
      { label: 'CDS / genes', state: codingCount > 0 ? 'done' : 'todo', detail: codingCount > 0 ? `${codingCount} bloques codificantes` : 'Falta capa codificante' },
      { label: 'Terminación', state: stats.catCounts.terminator > 0 ? 'done' : 'todo', detail: stats.catCounts.terminator > 0 ? `${stats.catCounts.terminator} terminators` : 'Sin terminators explícitos' },
      { label: 'Unidades transcripcionales', state: stats.totalTUs > 0 ? 'done' : 'todo', detail: stats.totalTUs > 0 ? `${stats.totalTUs} cassettes reconocidos` : 'Delimita TUs en el diseño' },
      { label: 'Regulación', state: stats.totalInteractions > 0 ? 'done' : 'todo', detail: stats.totalInteractions > 0 ? `${stats.totalInteractions} interacciones activas` : 'No hay flechas ni repress()/activate()' },
      { label: 'Bioseguridad', state: stats.maxBSL > 0 ? (stats.maxBSL > 2 ? 'warn' : 'done') : 'todo', detail: stats.maxBSL > 0 ? `máximo BSL-${stats.maxBSL}` : 'Declara biosafety: BSL-n' },
    ];
  }

  function _buildWorkbenchGaps(stats, structure, tus, regMap) {
    const codingCount = (stats.catCounts.cds || 0) + (stats.catCounts.gene || 0) + (stats.catCounts.reporter || 0);
    const gaps = [];
    if (!stats.totalContainers && stats.totalParts > 0) gaps.push({ title: 'Falta contexto jerárquico', detail: 'Agrupa las partes en circuit{}, device{} o plasmid{} para pasar de lista a arquitectura.', tone: 'warn' });
    if (!stats.catCounts.promoter) gaps.push({ title: 'Sin capa promotora', detail: 'No se detectó ningún promoter. El outline no puede cerrar cassettes sin arranque transcripcional.', tone: 'danger' });
    if (!codingCount) gaps.push({ title: 'Sin bloque codificante', detail: 'El diseño no expone CDS/gene/reporter suficientes para un flujo funcional.', tone: 'danger' });
    if (!stats.catCounts.terminator) gaps.push({ title: 'Terminación incompleta', detail: 'Añade terminators para cerrar unidades y reducir ambigüedad estructural.', tone: 'warn' });
    if (!stats.totalInteractions) gaps.push({ title: 'Regulación ausente', detail: 'Declara repress(), activate() o flechas para que el outline pase de estructura a red.', tone: 'warn' });
    if (!stats.maxBSL) gaps.push({ title: 'Bioseguridad no declarada', detail: 'Añade biosafety: BSL-n para completar el dossier operativo.', tone: 'warn' });
    if (!tus.length && stats.totalParts > 0) gaps.push({ title: 'Sin TUs calculables', detail: 'Promoter y terminator aún no delimitan unidades transcripcionales claras.', tone: 'warn' });
    if (!gaps.length) gaps.push({ title: 'Diseño estructuralmente consistente', detail: 'No hay huecos principales en outline, TUs, regulación y contexto.', tone: 'ok' });
    return gaps;
  }

  function _buildWorkbenchHotspots(structure, flatContainers, tus, regMap) {
    const hotspots = [];
    const seqParts = structure.allParts.filter(part => (_partSequence(part).length || part.properties._seqLen));
    if (seqParts.length > 0) {
      const longest = [...seqParts].sort((a, b) => (_partSequence(b).length || b.properties._seqLen || 0) - (_partSequence(a).length || a.properties._seqLen || 0))[0];
      hotspots.push({ key: _partSelectionKey(longest), icon: 'DNA', label: 'Secuencia más larga', detail: `${longest.name} · ${_formatBp(_partSequence(longest).length || longest.properties._seqLen || 0)}` });
      const gcRich = [...seqParts].filter(part => part.properties._gc).sort((a, b) => parseFloat(b.properties._gc) - parseFloat(a.properties._gc))[0];
      if (gcRich) hotspots.push({ key: _partSelectionKey(gcRich), icon: 'GC', label: 'GC más alto', detail: `${gcRich.name} · ${gcRich.properties._gc}%` });
    }
    if (flatContainers.length > 0) {
      const widest = [...flatContainers].sort((a, b) => countPartsInContainer(b) - countPartsInContainer(a))[0];
      hotspots.push({ key: _containerSelectionKey(widest), icon: 'BOX', label: 'Contenedor dominante', detail: `${widest.name} · ${countPartsInContainer(widest)} partes` });
    }
    if (tus.length > 0) {
      const prime = [...tus].sort((a, b) => b.parts.length - a.parts.length)[0];
      hotspots.push({ key: _tuSelectionKey(prime), icon: prime.isOperon ? 'OP' : 'TU', label: prime.isOperon ? 'Operón principal' : 'Cassette principal', detail: `${prime.name} · ${prime.parts.length} partes` });
    }
    if (regMap.length > 0) {
      const hub = [...regMap].sort((a, b) => (b.incoming.length + b.outgoing.length) - (a.incoming.length + a.outgoing.length))[0];
      hotspots.push({ key: _regSelectionKey(hub), icon: 'HUB', label: 'Hub regulatorio', detail: `${hub.name} · ${hub.incoming.length + hub.outgoing.length} conexiones` });
    }
    return hotspots.slice(0, 6);
  }

  function _tuMatchesFilter(unit) {
    if (!_filterText) return true;
    const needle = _filterText.toLowerCase();
    return [unit.name, unit.scopeName, unit.scopeType, ...(unit.parts || []).map(part => part.name), ...(unit.regulators || []), ...(unit.targets || [])].join(' ').toLowerCase().includes(needle);
  }

  function _regNodeMatchesFilter(node) {
    if (!_filterText) return true;
    const needle = _filterText.toLowerCase();
    return [node.name, node.scopeName, node.scopeType, node.unitName, ...node.incoming.map(item => item.source), ...node.outgoing.map(item => item.target)].join(' ').toLowerCase().includes(needle);
  }

  function _containerSelectionKey(container) { return `container:${container.type}:${container.name}:${container.line}`; }
  function _partSelectionKey(part) { return `part:${part.name}:${part.line}`; }
  function _tuSelectionKey(unit) { return `tu:${unit.id}`; }
  function _regSelectionKey(node) { return `reg:${node.name}:${node.line || 0}:${node.scopeName || 'global'}`; }

  function _collectContainerParts(container) {
    let parts = [...(container.parts || [])];
    for (const child of container.children || []) parts = parts.concat(_collectContainerParts(child));
    return parts;
  }

  function _findContainerForPart(part, flatContainers) {
    return flatContainers.find(container => _collectContainerParts(container).some(candidate => candidate.name === part.name && candidate.line === part.line)) || null;
  }

  function _findUnitForPart(part, tus) {
    return tus.find(unit => unit.parts.some(candidate => candidate.name === part.name && candidate.line === part.line)) || null;
  }

  function _partSequence(part) {
    const raw = part?.properties?.sequence || part?.dbInfo?.sequence || '';
    const cleaned = String(raw || '').replace(/[^A-Za-z*]/g, '').toUpperCase();
    return cleaned.length >= 6 ? cleaned : '';
  }

  function _aggregateSequenceFromParts(parts) {
    return parts.map(_partSequence).filter(Boolean).join('');
  }

  function _extractEditorSequence(code) {
    const source = String(code || '');
    const declared = source.match(/sequence(?:\s+\w+)?\s*(?:=|:)\s*["']([A-Za-z*]{8,})["']/i);
    if (declared) return declared[1].replace(/[^A-Za-z*]/g, '').toUpperCase();
    const compact = source.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (compact.length < 30) return '';
    const dnaRatio = (compact.match(/[ACGTU]/g) || []).length / compact.length;
    return dnaRatio >= 0.9 ? compact.replace(/U/g, 'T') : compact;
  }

  function _getSelectionSequenceInfo(selection, structure) {
    const fallback = _extractEditorSequence(_editor?.getModel?.()?.getValue?.() || '');
    const defaultInfo = {
      label: selection?.label || 'Documento activo',
      source: fallback ? 'documento activo' : 'sin secuencia explícita',
      sequence: fallback,
    };
    if (!selection || selection.kind === 'overview') return defaultInfo;
    if (selection.kind === 'part') {
      const own = _partSequence(selection.item);
      return { label: selection.item.name, source: own ? 'parte seleccionada' : defaultInfo.source, sequence: own || defaultInfo.sequence };
    }
    if (selection.kind === 'container') {
      const seq = _aggregateSequenceFromParts(_collectContainerParts(selection.item));
      return { label: selection.item.name, source: seq ? 'contenedor agregado' : defaultInfo.source, sequence: seq || defaultInfo.sequence };
    }
    if (selection.kind === 'tu') {
      const seq = _aggregateSequenceFromParts(selection.item.parts || []);
      return { label: selection.item.name, source: seq ? 'cassette agregado' : defaultInfo.source, sequence: seq || defaultInfo.sequence };
    }
    if (selection.kind === 'regulator') {
      const seq = _aggregateSequenceFromParts((structure.allParts || []).filter(part => part.name === selection.item.name));
      return { label: selection.item.name, source: seq ? 'nodo regulatorio' : defaultInfo.source, sequence: seq || defaultInfo.sequence };
    }
    return defaultInfo;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     TAB: STRUCTURE
  ═══════════════════════════════════════════════════════════════════════ */
  function _renderStructureTab(structure, flatContainers, tus) {
    const { containers, allParts } = structure;
    let html = '';

    if (_groupMode === 'type') {
      html += _renderGlobalTypeView(structure);
    } else if (_groupMode === 'container') {
      html += _renderContainerTypeView(flatContainers);
    } else {
      // Default: hierarchical
      if (containers.length > 0) {
        for (const c of containers) {
          if (!containerMatchesFilter(c)) continue;
          html += _renderContainerCard(c, 0);
        }
      }
      const orphans = getOrphanParts(structure);
      if (orphans.length > 0) {
        const grouped = groupPartsByCategory(orphans);
        for (const [cat, parts] of grouped) {
          html += _renderCategorySection(cat, parts, 0);
        }
      }
    }

    // Mode switcher
    html = `
      <div class="bo-struct-modes">
        ${_renderGroupBtn('structure', 'Jerárquica')}
        ${_renderGroupBtn('type', 'Por tipo')}
        ${_renderGroupBtn('container', 'Por contenedor')}
      </div>` + html;

    if (!html.includes('bo-card') && !html.includes('bo-section') && allParts.length === 0) {
      html += _renderGroupEmpty('No se detectó estructura biológica en el código actual.');
    }
    return html;
  }

  function _renderGroupBtn(mode, label) {
    return `<button class="bo-struct-pill${_groupMode === mode ? ' bo-struct-pill-on' : ''}" data-group-mode="${mode}">${label}</button>`;
  }

  function _renderContainerCard(container, depth) {
    const cDef = CONTAINER_DEFS[container.type] || CONTAINER_DEFS.struct;
    const key = `${container.type}_${container.name}_${container.line}`;
    const isCollapsed = _collapsedSections[key] || false;
    const partCount = countPartsInContainer(container);
    const childCount = countChildContainers(container);

    let meta = '';
    if (container.organism) meta += `<span class="bo-meta bo-meta-org">${escHtml(container.organism)}</span>`;
    if (container.biosafety) meta += `<span class="bo-meta bo-meta-bsl">BSL-${container.biosafety}</span>`;
    if (container.copyNumber) meta += `<span class="bo-meta bo-meta-cn">CN ${container.copyNumber}</span>`;

    // Part distribution mini-bar
    const distBar = _renderPartDistributionBar(container.parts);

    let inner = '';
    for (const child of container.children) inner += _renderContainerCard(child, depth + 1);
    if (container.parts.length > 0) {
      const grouped = groupPartsByCategory(container.parts);
      for (const [cat, parts] of grouped) inner += _renderCategorySection(cat, parts, depth + 1);
    }

    return `
    <div class="bo-card" style="margin-left:${depth * 10}px">
      <div class="bo-card-head" data-section="${escAttr(key)}" data-line="${container.line}">
        <span class="bo-chev">${isCollapsed ? '▸' : '▾'}</span>
        <span class="bo-card-icon">${cDef.icon}</span>
        <div class="bo-card-title-group">
          <span class="bo-card-name" style="color:${cDef.color}">${highlightFilter(escHtml(container.name))}</span>
          <span class="bo-card-type">${container.type}</span>
          ${meta}
        </div>
        <div class="bo-card-badges">
          <span class="bo-badge">${partCount} <small>partes</small></span>
          ${childCount > 0 ? `<span class="bo-badge">${childCount} <small>sub</small></span>` : ''}
        </div>
        <div class="bo-card-acts">
          ${_renderQuickActions(container.line, container.name)}
        </div>
        <span class="bo-ln">L${container.line}</span>
      </div>
      ${_renderInlineEditor(container.line)}
      ${distBar}
      <div class="bo-card-body" ${isCollapsed ? 'style="display:none"' : ''}>${inner}</div>
    </div>`;
  }

  function _renderGlobalTypeView(structure) {
    const grouped = groupPartsByCategory(structure.allParts);
    if (grouped.length === 0) return _renderGroupEmpty('No hay partes que agrupar por tipo.');
    let html = '';
    for (const [cat, parts] of grouped) html += _renderCategorySection(cat, parts, 0);
    return html || _renderGroupEmpty('No hay partes visibles.');
  }

  function _renderContainerTypeView(flatContainers) {
    const eligible = flatContainers.filter(c => /plasmid|pathway|circuit|device/.test(c.type));
    const groups = new Map();
    for (const c of eligible) {
      if (!containerMatchesFilter(c)) continue;
      if (!groups.has(c.type)) groups.set(c.type, []);
      groups.get(c.type).push(c);
    }
    if (groups.size === 0) return _renderGroupEmpty('No hay contenedores visibles.');

    let html = '';
    for (const [type, entries] of groups.entries()) {
      const def = CONTAINER_DEFS[type] || CONTAINER_DEFS.struct;
      const key = `grp_${type}`;
      const collapsed = _collapsedSections[key] || false;
      html += `<div class="bo-section">
        <div class="bo-section-head" data-section="${escAttr(key)}">
          <span class="bo-chev">${collapsed ? '▸' : '▾'}</span>
          <span class="bo-sec-icon">${def.icon}</span>
          <span class="bo-sec-label" style="color:${def.color}">${def.label}</span>
          <span class="bo-sec-count">${entries.length}</span>
        </div>
        <div class="bo-section-body" ${collapsed ? 'style="display:none"' : ''}>`;
      for (const c of entries) html += _renderContainerSummaryCard(c);
      html += '</div></div>';
    }
    return html;
  }

  function _renderContainerSummaryCard(container) {
    const def = CONTAINER_DEFS[container.type] || CONTAINER_DEFS.struct;
    const partCount = countPartsInContainer(container);
    return `
    <div class="bo-summary-card" data-line="${container.line}" data-target-name="${escAttr(container.name)}">
      <span class="bo-card-icon" style="color:${def.color}">${def.icon}</span>
      <span class="bo-card-name">${highlightFilter(escHtml(container.name))}</span>
      <span class="bo-chip-sm">${container.type}</span>
      <span class="bo-stat-sm">${partCount} partes</span>
      <div class="bo-card-acts">${_renderQuickActions(container.line, container.name)}</div>
    </div>`;
  }

  /* ── Category Section (collapsible, with individual part cards) ── */
  function _renderCategorySection(cat, parts, depth) {
    const def = CATEGORIES[cat] || CATEGORIES.sequence;
    const key = `cat_${cat}_${depth}`;
    const isCollapsed = _collapsedSections[key] || false;

    let filtered = _filterText ? parts.filter(matchesFilter) : parts;
    if (_catFilter.size > 0 && !_catFilter.has(cat)) return '';
    filtered = _sortParts(filtered);
    if (filtered.length === 0 && _filterText) return '';

    let rows = '';
    for (const part of filtered) rows += _renderPartCard(part);

    return `
    <div class="bo-cat-section" style="margin-left:${depth * 10}px">
      <div class="bo-cat-head" data-section="${escAttr(key)}">
        <span class="bo-chev">${isCollapsed ? '▸' : '▾'}</span>
        <span class="bo-cat-ic">${def.svgIcon}</span>
        <span class="bo-cat-lbl" style="color:${def.color}">${def.label}</span>
        <span class="bo-cat-cnt">${filtered.length}</span>
      </div>
      <div class="bo-cat-body" ${isCollapsed ? 'style="display:none"' : ''}>${rows}</div>
    </div>`;
  }

  /* ── Part Card ── */
  function _renderPartCard(part) {
    const def = CATEGORIES[part.category || part.type] || CATEGORIES.sequence;
    const isExpanded = _expandedParts.has(`${part.name}:${part.line}`);
    const tooltip = part.dbInfo ? escAttr(part.dbInfo.fullName + (part.dbInfo.description ? ': ' + part.dbInfo.description.substring(0, 140) : '')) : '';

    // Chips
    let chips = '';
    if (part.dbInfo) {
      if (part.dbInfo.strength) chips += `<span class="bo-chip bo-chip-str" title="Strength">${truncate(part.dbInfo.strength, 14)}</span>`;
      if (part.dbInfo.category && part.dbInfo.category !== part.type) chips += `<span class="bo-chip bo-chip-cat">${escHtml(part.dbInfo.category)}</span>`;
      if (part.dbInfo.igem_id) chips += `<span class="bo-chip bo-chip-igem">${part.dbInfo.igem_id}</span>`;
      if (part.dbInfo.inducer) chips += `<span class="bo-chip bo-chip-ind">⬡ ${truncate(part.dbInfo.inducer, 12)}</span>`;
    }

    let seqLine = '';
    if (part.properties._seqLen) seqLine += `<span class="bo-stat-sm">${part.properties._seqLen} bp</span>`;
    if (part.properties._gc) {
      const gcVal = parseFloat(part.properties._gc);
      const gcClass = gcVal < 30 ? 'bo-gc-low' : gcVal > 65 ? 'bo-gc-high' : 'bo-gc-mid';
      seqLine += `<span class="bo-stat-sm ${gcClass}">GC ${part.properties._gc}%</span>`;
    }

    let regIcons = '';
    if (part.dbInfo) {
      if (part.dbInfo.regulatedBy.length > 0) regIcons += `<span class="bo-reg-ico bo-reg-by" title="Regulado por: ${part.dbInfo.regulatedBy.join(', ')}">⊣ ${part.dbInfo.regulatedBy.length}</span>`;
      if (part.dbInfo.regulates.length > 0) regIcons += `<span class="bo-reg-ico bo-reg-out" title="Regula: ${part.dbInfo.regulates.join(', ')}">→ ${part.dbInfo.regulates.length}</span>`;
    }

    // Detail panel (expanded)
    let detail = '';
    if (isExpanded) {
      detail = '<div class="bo-part-detail">';
      if (part.dbInfo?.description) detail += `<div class="bo-pd-desc">${escHtml(part.dbInfo.description)}</div>`;
      if (part.dbInfo?.organism) detail += `<div class="bo-pd-row"><span class="bo-pd-k">Organismo</span><span class="bo-pd-v">${escHtml(part.dbInfo.organism)}</span></div>`;
      if (part.dbInfo?.regulatedBy.length > 0) detail += `<div class="bo-pd-row"><span class="bo-pd-k">Regulado por</span><span class="bo-pd-v">${part.dbInfo.regulatedBy.map(r => `<span class="bo-pd-tag bo-pd-tag-in">${escHtml(r)}</span>`).join('')}</span></div>`;
      if (part.dbInfo?.regulates.length > 0) detail += `<div class="bo-pd-row"><span class="bo-pd-k">Regula</span><span class="bo-pd-v">${part.dbInfo.regulates.map(r => `<span class="bo-pd-tag bo-pd-tag-out">${escHtml(r)}</span>`).join('')}</span></div>`;
      if (part.dbInfo?.sequence) {
        const seq = part.dbInfo.sequence.substring(0, 60);
        detail += `<div class="bo-pd-seq"><code>${escHtml(seq)}${part.dbInfo.sequence.length > 60 ? '…' : ''}</code></div>`;
      }
      if (part.dbInfo?.pubmed?.length > 0) detail += `<div class="bo-pd-row"><span class="bo-pd-k">PubMed</span><span class="bo-pd-v">${part.dbInfo.pubmed.join(', ')}</span></div>`;
      detail += `<div class="bo-pd-actions">
        <button class="bo-pd-btn" data-copy-name="${escAttr(part.name)}" title="Copiar nombre">Copiar nombre</button>
        ${part.dbInfo?.sequence ? `<button class="bo-pd-btn" data-copy-seq="${escAttr(part.name)}" title="Copiar secuencia">Copiar seq</button>` : ''}
        <button class="bo-pd-btn" data-open-view="canvas" data-line="${part.line}" data-target-name="${escAttr(part.name)}">Canvas</button>
        <button class="bo-pd-btn" data-open-view="plasmid" data-line="${part.line}" data-target-name="${escAttr(part.name)}">Plasmid</button>
      </div>`;
      detail += '</div>';
    }

    if (_layoutMode === 'compact') {
      return `<div class="bo-prow bo-prow-compact" data-line="${part.line}" title="${tooltip}">
        <span class="bo-p-ico" style="color:${def.color}">${def.svgIcon}</span>
        <span class="bo-p-name">${highlightFilter(escHtml(part.name))}</span>
        ${regIcons}${seqLine}
        <span class="bo-ln">L${part.line}</span>
      </div>`;
    }

    if (_layoutMode === 'card') {
      return `<div class="bo-pcard" data-line="${part.line}" title="${tooltip}">
        <div class="bo-pcard-head">
          <span class="bo-p-ico" style="color:${def.color}">${def.svgIcon}</span>
          <span class="bo-p-name">${highlightFilter(escHtml(part.name))}</span>
          <button class="bo-expand-btn" data-toggle-detail="${part.name}:${part.line}" title="Expandir detalle">${isExpanded ? '▾' : '▸'}</button>
        </div>
        <div class="bo-pcard-meta">${chips}${seqLine}${regIcons}</div>
        <div class="bo-pcard-acts">${_renderQuickActions(part.line, part.name)}</div>
        ${detail}
      </div>${_renderInlineEditor(part.line)}`;
    }

    // Default: detailed
    return `<div class="bo-prow" data-line="${part.line}" title="${tooltip}">
      <span class="bo-p-ico" style="color:${def.color}">${def.svgIcon}</span>
      <span class="bo-p-name">${highlightFilter(escHtml(part.name))}</span>
      ${regIcons}
      <div class="bo-p-chips">${chips}${seqLine}</div>
      <div class="bo-card-acts">
        ${_renderQuickActions(part.line, part.name)}
        <button class="bo-expand-btn" data-toggle-detail="${part.name}:${part.line}" title="Detalle">${isExpanded ? '▾' : '▸'}</button>
      </div>
      <span class="bo-ln">L${part.line}</span>
    </div>
    ${detail}
    ${_renderInlineEditor(part.line)}`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     TAB: CASSETTES
  ═══════════════════════════════════════════════════════════════════════ */
  function _renderCassettesTab(tus, structure) {
    if (tus.length === 0) return _renderGroupEmpty('No se detectaron cassettes. Declara promoters y terminators para delimitar unidades transcripcionales.');

    const operons = tus.filter(u => u.isOperon);
    const simple = tus.filter(u => !u.isOperon);

    let html = `<div class="bo-tu-summary">
      <span class="bo-tu-pill"><b>${tus.length}</b> TUs totales</span>
      <span class="bo-tu-pill bo-tu-pill-op"><b>${operons.length}</b> Operones</span>
      <span class="bo-tu-pill"><b>${simple.length}</b> Simples</span>
    </div>`;

    if (operons.length > 0) {
      html += `<div class="bo-tu-group-label">Operones (≥2 CDS)</div>`;
      for (const u of operons) html += _renderTUCard(u, true);
    }
    if (simple.length > 0) {
      html += `<div class="bo-tu-group-label">Cassettes simples</div>`;
      for (const u of simple) html += _renderTUCard(u, false);
    }
    return html;
  }

  function _renderTUCard(unit, isOperon) {
    // Part pipeline visualization
    const pipeline = unit.parts.map(p => {
      const def = CATEGORIES[p.category || p.type] || CATEGORIES.sequence;
      return `<span class="bo-tu-pipe-part" style="--pipe-color:${def.color}" data-line="${p.line}" data-target-name="${escAttr(p.name)}" title="${escAttr(p.name)} (${p.category || p.type})">${def.svgIcon}</span>`;
    }).join('<span class="bo-tu-pipe-arrow">→</span>');

    return `
    <div class="bo-tu-card${isOperon ? ' bo-tu-operon' : ''}" data-line="${unit.line}" data-target-name="${escAttr(unit.anchorName)}">
      <div class="bo-tu-head">
        <span class="bo-tu-icon">${isOperon ? '⊞' : '▹'}</span>
        <span class="bo-tu-name">${highlightFilter(escHtml(unit.name))}</span>
        <span class="bo-chip-sm">${isOperon ? 'Operón' : 'Cassette'}</span>
        <span class="bo-chip-sm">${escHtml(unit.scopeName)}</span>
        <span class="bo-stat-sm">${unit.parts.length} partes</span>
        <span class="bo-stat-sm">${unit.codingParts.length} CDS</span>
        <div class="bo-card-acts">${_renderQuickActions(unit.line, unit.anchorName)}</div>
      </div>
      <div class="bo-tu-reg">
        ${unit.regulators.length > 0 ? `<span class="bo-reg-pill bo-reg-in">⊣ Regulado por ${escHtml(unit.regulators.join(', '))}</span>` : ''}
        ${unit.targets.length > 0 ? `<span class="bo-reg-pill bo-reg-out-pill">→ Regula ${escHtml(unit.targets.join(', '))}</span>` : ''}
      </div>
      <div class="bo-tu-pipeline">${pipeline}</div>
    </div>`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     TAB: REGULATION
  ═══════════════════════════════════════════════════════════════════════ */
  function _renderRegulationTab(interactions, regMap, structure) {
    if (interactions.length === 0 && regMap.length === 0) {
      return _renderGroupEmpty('No se detectaron interacciones regulatorias. Usa repress(), activate(), o flechas (TetR -> pTet) para definir regulación.');
    }

    let html = '';

    // Interaction type breakdown
    const typeCounts = {};
    for (const ix of interactions) { typeCounts[ix.type] = (typeCounts[ix.type] || 0) + 1; }
    html += `<div class="bo-ix-summary">`;
    for (const [t, c] of Object.entries(typeCounts)) {
      const def = INTERACTION_TYPES[t] || INTERACTION_TYPES.activation;
      html += `<span class="bo-ix-badge" style="color:${def.color}">${def.icon} ${def.label} <b>${c}</b></span>`;
    }
    const inferredCount = interactions.filter(i => i.inferred).length;
    if (inferredCount > 0) html += `<span class="bo-ix-badge bo-ix-inferred-badge">⚡ Inferidas <b>${inferredCount}</b></span>`;
    html += '</div>';

    // Interaction list
    const ixKey = '__interactions';
    const ixCollapsed = _collapsedSections[ixKey] || false;
    html += `<div class="bo-section">
      <div class="bo-section-head" data-section="${ixKey}">
        <span class="bo-chev">${ixCollapsed ? '▸' : '▾'}</span>
        <span class="bo-sec-icon" style="color:#58a6ff">⇄</span>
        <span class="bo-sec-label">Interacciones directas</span>
        <span class="bo-sec-count">${interactions.length}</span>
      </div>
      <div class="bo-section-body" ${ixCollapsed ? 'style="display:none"' : ''}>`;
    for (const ix of interactions) {
      const iDef = INTERACTION_TYPES[ix.type] || INTERACTION_TYPES.activation;
      html += `<div class="bo-ix-row" ${ix.line > 0 ? `data-line="${ix.line}"` : ''}>
        <span class="bo-ix-arrow" style="color:${iDef.color}">${iDef.arrow}</span>
        <span class="bo-ix-src">${escHtml(ix.source)}</span>
        <span class="bo-ix-type-icon" style="color:${iDef.color}">${iDef.icon} ${iDef.label}</span>
        <span class="bo-ix-tgt">${escHtml(ix.target)}</span>
        ${ix.inferred ? '<span class="bo-ix-inf" title="Inferida desde PARTS_DB">⚡</span>' : ''}
      </div>`;
    }
    html += '</div></div>';

    // Regulatory map
    if (regMap.length > 0) {
      const rmKey = '__reg_map';
      const rmCollapsed = _collapsedSections[rmKey] || false;
      html += `<div class="bo-section">
        <div class="bo-section-head" data-section="${rmKey}">
          <span class="bo-chev">${rmCollapsed ? '▸' : '▾'}</span>
          <span class="bo-sec-icon" style="color:#c084fc">⊶</span>
          <span class="bo-sec-label">Mapa regulatorio</span>
          <span class="bo-sec-count">${regMap.length}</span>
        </div>
        <div class="bo-section-body" ${rmCollapsed ? 'style="display:none"' : ''}>`;
      for (const node of regMap) html += _renderRegNode(node);
      html += '</div></div>';
    }

    return html;
  }

  function _renderRegNode(node) {
    const inCount = node.incoming.length;
    const outCount = node.outgoing.length;
    const connectivity = inCount + outCount;
    const connClass = connectivity >= 4 ? 'bo-conn-high' : connectivity >= 2 ? 'bo-conn-mid' : 'bo-conn-low';

    return `<div class="bo-reg-card ${connClass}" data-line="${node.line || 0}" data-target-name="${escAttr(node.name)}">
      <div class="bo-reg-head">
        <span class="bo-p-name">${highlightFilter(escHtml(node.name))}</span>
        <span class="bo-chip-sm">${escHtml(node.scopeName || 'global')}</span>
        ${node.unitName ? `<span class="bo-chip-sm bo-chip-tu">${escHtml(node.unitName)}</span>` : ''}
        <span class="bo-conn-badge" title="Conectividad: ${connectivity}">${connectivity}</span>
        <div class="bo-card-acts">${_renderQuickActions(node.line, node.name)}</div>
      </div>
      <div class="bo-reg-flows">
        ${inCount > 0 ? `<div class="bo-reg-flow bo-reg-flow-in"><span class="bo-flow-label">← Entrada (${inCount})</span>${node.incoming.map(r => {
          const iDef = INTERACTION_TYPES[r.type] || INTERACTION_TYPES.activation;
          return `<span class="bo-flow-tag" style="color:${iDef.color}">${iDef.icon} ${escHtml(r.source)}</span>`;
        }).join('')}</div>` : ''}
        ${outCount > 0 ? `<div class="bo-reg-flow bo-reg-flow-out"><span class="bo-flow-label">→ Salida (${outCount})</span>${node.outgoing.map(r => {
          const iDef = INTERACTION_TYPES[r.type] || INTERACTION_TYPES.activation;
          return `<span class="bo-flow-tag" style="color:${iDef.color}">${iDef.icon} ${escHtml(r.target)}</span>`;
        }).join('')}</div>` : ''}
      </div>
    </div>`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     TAB: ANALYTICS
  ═══════════════════════════════════════════════════════════════════════ */
  function _renderAnalyticsTab(stats, structure, tus) {
    let html = '';

    // Part distribution chart (horizontal bars)
    html += `<div class="bo-analytics-section">
      <div class="bo-an-title">Distribución de partes por categoría</div>
      <div class="bo-an-bars">`;
    const maxCount = Math.max(...Object.values(stats.catCounts), 1);
    for (const [cat, def] of Object.entries(CATEGORIES)) {
      const count = stats.catCounts[cat] || 0;
      if (count === 0) continue;
      const pct = Math.round(count / maxCount * 100);
      html += `<div class="bo-bar-row">
        <span class="bo-bar-label">${def.svgIcon} ${def.label}</span>
        <div class="bo-bar-track"><div class="bo-bar-fill" style="width:${pct}%;background:${def.color}"></div></div>
        <span class="bo-bar-val">${count}</span>
      </div>`;
    }
    html += '</div></div>';

    // GC% distribution
    const gcParts = structure.allParts.filter(p => p.properties._gc);
    if (gcParts.length > 0) {
      html += `<div class="bo-analytics-section">
        <div class="bo-an-title">Composición GC% por parte</div>
        <div class="bo-gc-grid">`;
      for (const p of _sortParts(gcParts)) {
        const gc = parseFloat(p.properties._gc);
        const gcClass = gc < 30 ? 'bo-gc-low' : gc > 65 ? 'bo-gc-high' : 'bo-gc-mid';
        html += `<div class="bo-gc-item ${gcClass}" data-line="${p.line}" title="${escAttr(p.name)}: GC ${p.properties._gc}%, ${p.properties._seqLen || '?'} bp">
          <span class="bo-gc-name">${truncate(p.name, 12)}</span>
          <div class="bo-gc-bar"><div class="bo-gc-fill" style="width:${gc}%"></div></div>
          <span class="bo-gc-val">${p.properties._gc}%</span>
        </div>`;
      }
      html += '</div></div>';
    }

    // Sequence length ranking
    const seqParts = structure.allParts.filter(p => p.properties._seqLen);
    if (seqParts.length > 0) {
      const sorted = [...seqParts].sort((a, b) => (b.properties._seqLen || 0) - (a.properties._seqLen || 0));
      const maxLen = sorted[0].properties._seqLen || 1;
      html += `<div class="bo-analytics-section">
        <div class="bo-an-title">Secuencias por longitud</div>
        <div class="bo-an-bars">`;
      for (const p of sorted.slice(0, 15)) {
        const pct = Math.round((p.properties._seqLen || 0) / maxLen * 100);
        const def = CATEGORIES[p.category || p.type] || CATEGORIES.sequence;
        html += `<div class="bo-bar-row" data-line="${p.line}">
          <span class="bo-bar-label">${def.svgIcon} ${truncate(p.name, 15)}</span>
          <div class="bo-bar-track"><div class="bo-bar-fill" style="width:${pct}%;background:${def.color}"></div></div>
          <span class="bo-bar-val">${p.properties._seqLen} bp</span>
        </div>`;
      }
      html += '</div></div>';
    }

    // Regulation network metrics
    if (stats.totalInteractions > 0) {
      const typeCounts = {};
      for (const ix of structure.interactions) typeCounts[ix.type] = (typeCounts[ix.type] || 0) + 1;
      html += `<div class="bo-analytics-section">
        <div class="bo-an-title">Red regulatoria</div>
        <div class="bo-an-net-grid">
          <div class="bo-an-net-item"><span class="bo-an-net-val">${stats.totalInteractions}</span><span class="bo-an-net-lbl">Interacciones</span></div>
          <div class="bo-an-net-item"><span class="bo-an-net-val">${new Set(structure.interactions.map(i => i.source)).size}</span><span class="bo-an-net-lbl">Reguladores</span></div>
          <div class="bo-an-net-item"><span class="bo-an-net-val">${new Set(structure.interactions.map(i => i.target)).size}</span><span class="bo-an-net-lbl">Targets</span></div>
          <div class="bo-an-net-item"><span class="bo-an-net-val">${structure.interactions.filter(i => i.inferred).length}</span><span class="bo-an-net-lbl">Inferidas</span></div>
        </div>
        <div class="bo-an-bars">`;
      for (const [t, c] of Object.entries(typeCounts)) {
        const iDef = INTERACTION_TYPES[t] || INTERACTION_TYPES.activation;
        const pct = Math.round(c / stats.totalInteractions * 100);
        html += `<div class="bo-bar-row">
          <span class="bo-bar-label" style="color:${iDef.color}">${iDef.icon} ${iDef.label}</span>
          <div class="bo-bar-track"><div class="bo-bar-fill" style="width:${pct}%;background:${iDef.color}"></div></div>
          <span class="bo-bar-val">${c} (${pct}%)</span>
        </div>`;
      }
      html += '</div></div>';
    }

    // TU / operon metrics
    if (tus.length > 0) {
      const avgParts = (tus.reduce((s, u) => s + u.parts.length, 0) / tus.length).toFixed(1);
      const avgCDS = (tus.reduce((s, u) => s + u.codingParts.length, 0) / tus.length).toFixed(1);
      html += `<div class="bo-analytics-section">
        <div class="bo-an-title">Métricas de unidades transcripcionales</div>
        <div class="bo-an-net-grid">
          <div class="bo-an-net-item"><span class="bo-an-net-val">${tus.length}</span><span class="bo-an-net-lbl">TUs totales</span></div>
          <div class="bo-an-net-item"><span class="bo-an-net-val">${stats.operonCount}</span><span class="bo-an-net-lbl">Operones</span></div>
          <div class="bo-an-net-item"><span class="bo-an-net-val">${avgParts}</span><span class="bo-an-net-lbl">Partes/TU</span></div>
          <div class="bo-an-net-item"><span class="bo-an-net-val">${avgCDS}</span><span class="bo-an-net-lbl">CDS/TU</span></div>
        </div>
      </div>`;
    }

    return html;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     SHARED RENDERING HELPERS
  ═══════════════════════════════════════════════════════════════════════ */
  function _renderStatusBar(stats) {
    return `<div class="bo-status">
      <span>Engine v3.0 — ${stats.totalParts} partes · ${stats.totalContainers} contenedores · ${stats.totalInteractions} ix</span>
      <span>${stats.totalBp > 0 ? _formatBp(stats.totalBp) + ' total' : ''}</span>
    </div>`;
  }

  function _renderPartDistributionBar(parts) {
    if (parts.length === 0) return '';
    const counts = {};
    for (const p of parts) { const c = p.category || p.type; counts[c] = (counts[c] || 0) + 1; }
    const total = parts.length;
    let bar = '<div class="bo-dist-bar">';
    for (const [cat, count] of Object.entries(counts)) {
      const def = CATEGORIES[cat];
      if (!def) continue;
      const pct = Math.round(count / total * 100);
      bar += `<div class="bo-dist-seg" style="width:${pct}%;background:${def.color}" title="${def.label}: ${count} (${pct}%)"></div>`;
    }
    bar += '</div>';
    return bar;
  }

  function _renderQuickActions(line, targetName) {
    return `
      <button class="bo-act" data-open-view="text" data-line="${line}" title="Ir a línea">
        <svg viewBox="0 0 12 12" width="10" height="10"><path d="M2 6h8M7 3l3 3-3 3" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg>
      </button>
      <button class="bo-act" data-open-view="canvas" data-line="${line}" data-target-name="${escAttr(targetName || '')}" title="Canvas SBOL">
        <svg viewBox="0 0 12 12" width="10" height="10"><rect x="1" y="1" width="10" height="10" rx="1" stroke="currentColor" stroke-width="1.2" fill="none"/><path d="M4 4l4 4M8 4l-4 4" stroke="currentColor" stroke-width="1" stroke-linecap="round"/></svg>
      </button>
      <button class="bo-act" data-open-view="plasmid" data-line="${line}" data-target-name="${escAttr(targetName || '')}" title="Mapa plasmídico">
        <svg viewBox="0 0 12 12" width="10" height="10"><circle cx="6" cy="6" r="4" stroke="currentColor" stroke-width="1.2" fill="none"/><circle cx="6" cy="2" r="1" fill="currentColor"/></svg>
      </button>
      <button class="bo-act" data-edit-line="${line}" title="Editar inline">
        <svg viewBox="0 0 12 12" width="10" height="10"><path d="M2 10l1-4 5-5 3 3-5 5-4 1z" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linejoin="round"/></svg>
      </button>`;
  }

  function _renderInlineEditor(line) {
    if (_editingLine !== line) return '';
    const currentDraft = _editingDraft || getEditorLine(line);
    return `<div class="bo-inedit">
      <input class="bo-inedit-input" id="boInlineEditInput" data-edit-input-line="${line}" value="${escAttr(currentDraft)}">
      <button class="bo-inedit-btn bo-inedit-save" data-save-edit="${line}">Guardar</button>
      <button class="bo-inedit-btn" data-cancel-edit="${line}">Cancelar</button>
    </div>`;
  }

  function _renderEmptyState(mode = 'no-structure') {
    const states = {
      'no-editor': { title: 'Structural Intelligence listo', desc: 'Abre un archivo BioScript, FASTA, GenBank o un diseño genético anotado para extraer partes, contenedores, interacciones regulatorias y contexto experimental.' },
      'no-model': { title: 'Sin archivo activo', desc: 'Selecciona un diseño biológico en el editor para mapear promoters, RBS, CDS, terminators, plasmids, features anotadas e interacciones.' },
      'no-structure': { title: 'Sin estructura biológica', desc: 'El archivo activo no contiene entidades reconocibles. Añade bloques circuit{}, device{}, plasmid{}, o usa FASTA/GenBank/GFF con anotaciones como promoter, CDS, terminator, rep_origin, repress() y activate().' },
    };
    const s = states[mode] || states['no-structure'];
    return `<div class="bo-empty">
      <div class="bo-empty-helix">
        <svg viewBox="0 0 48 48" width="44" height="44">
          <path d="M8 6c0 9 16 11 16 18s-16 11-16 18" stroke="rgba(34,211,238,0.35)" stroke-width="2" fill="none" stroke-linecap="round"/>
          <path d="M40 6c0 9-16 11-16 18s16 11 16 18" stroke="rgba(168,85,247,0.35)" stroke-width="2" fill="none" stroke-linecap="round"/>
          <circle cx="14" cy="14" r="2" fill="rgba(63,185,80,0.4)"/><circle cx="34" cy="14" r="2" fill="rgba(248,113,113,0.4)"/>
          <circle cx="24" cy="24" r="2.5" fill="rgba(88,166,255,0.5)"/>
          <circle cx="14" cy="34" r="2" fill="rgba(210,153,34,0.4)"/><circle cx="34" cy="34" r="2" fill="rgba(188,140,255,0.4)"/>
        </svg>
      </div>
      <div class="bo-empty-title">${escHtml(s.title)}</div>
      <div class="bo-empty-desc">${escHtml(s.desc)}</div>
      <div class="bo-empty-chips">
        <span>circuit { }</span><span>promoter: pTet</span><span>gene GFP { }</span>
        <span>terminator: T1</span><span>repress(TetR, pTet)</span><span>pathway { }</span>
      </div>
    </div>`;
  }
  function _renderGroupEmpty(msg) { return `<div class="bo-group-empty">${escHtml(msg)}</div>`; }

  /* ──────────────────────────────────────────────────────────────────────────
     §10 — HELPER UTILITIES
  ────────────────────────────────────────────────────────────────────────── */
  function flattenContainers(containers) {
    const flat = [];
    for (const c of containers) {
      flat.push(c);
      if (c.children && c.children.length > 0) flat.push(...flattenContainers(c.children));
    }
    return flat;
  }

  function countPartsInContainer(container) {
    let count = container.parts.length;
    for (const child of container.children) count += countPartsInContainer(child);
    return count;
  }

  function countChildContainers(container) {
    return container.children.length + container.children.reduce((sum, child) => sum + countChildContainers(child), 0);
  }

  function getOrphanParts(structure) {
    const containedPartLines = new Set();
    function collect(c) { for (const p of c.parts) containedPartLines.add(p.line); for (const ch of c.children) collect(ch); }
    structure.containers.forEach(collect);
    return structure.allParts.filter(p => !containedPartLines.has(p.line));
  }

  function matchesFilter(part) {
    if (!_filterText) return true;
    const needle = _filterText.toLowerCase();
    return [part.name, part.type, part.category, part.dbInfo?.description, part.dbInfo?.fullName, part.dbInfo?.organism].filter(Boolean).join(' ').toLowerCase().includes(needle);
  }

  function containerMatchesFilter(container) {
    if (!_filterText) return true;
    const needle = _filterText.toLowerCase();
    if (`${container.name} ${container.type}`.toLowerCase().includes(needle)) return true;
    if (container.parts.some(matchesFilter)) return true;
    return container.children.some(containerMatchesFilter);
  }

  function buildTranscriptionUnits(structure, flatContainers) {
    const scopes = flatContainers.map(c => ({ scopeId: `${c.type}:${c.name}:${c.line}`, scopeName: c.name, scopeType: c.type, parts: [...c.parts].sort((a, b) => a.line - b.line) }));
    const orphans = getOrphanParts(structure).sort((a, b) => a.line - b.line);
    if (orphans.length > 0) scopes.push({ scopeId: '__global__', scopeName: 'Global', scopeType: 'global', parts: orphans });

    const codingCats = new Set(['cds', 'gene', 'reporter', 'protein']);
    const units = [];
    let idx = 1;

    for (const scope of scopes) {
      if (scope.parts.length === 0) continue;
      let current = null;
      const startUnit = (part, implicit) => ({ id: `${scope.scopeId}:tu:${idx++}`, name: implicit ? `${scope.scopeName} cassette ${idx - 1}` : `${part.name} cassette`, line: part.line, endLine: part.endLine || part.line, parts: [], scopeName: scope.scopeName, scopeType: scope.scopeType, anchorName: part.name, implicit });

      for (const part of scope.parts) {
        const isProm = part.category === 'promoter';
        const isTerm = part.category === 'terminator';
        if (!current && !isProm) current = startUnit(part, true);
        if (isProm) {
          if (current && current.parts.length > 0) { finalizeTranscriptionUnit(current, structure.interactions, codingCats); units.push(current); }
          current = startUnit(part, false);
        }
        current.parts.push(part);
        current.endLine = part.endLine || part.line;
        if (isTerm && current.parts.length > 0) { finalizeTranscriptionUnit(current, structure.interactions, codingCats); units.push(current); current = null; }
      }
      if (current && current.parts.length > 0) { finalizeTranscriptionUnit(current, structure.interactions, codingCats); units.push(current); }
    }
    return units.filter(u => u.parts.some(matchesFilter) || !_filterText);
  }

  function finalizeTranscriptionUnit(unit, interactions, codingCats) {
    unit.codingParts = unit.parts.filter(p => codingCats.has(p.category) || codingCats.has(p.type));
    unit.isOperon = unit.codingParts.length > 1;
    const names = new Set(unit.parts.map(p => p.name));
    unit.regulators = [...new Set(interactions.filter(r => names.has(r.target)).map(r => r.source))];
    unit.targets = [...new Set(interactions.filter(r => names.has(r.source)).map(r => r.target))];
  }

  function buildRegulatoryMap(structure, tus) {
    const partIdx = new Map();
    for (const p of structure.allParts) partIdx.set(p.name, p);
    const unitIdx = new Map();
    for (const u of tus) { for (const p of u.parts) { if (!unitIdx.has(p.name)) unitIdx.set(p.name, u); } }
    const involved = new Set();
    for (const ix of structure.interactions) { involved.add(ix.source); involved.add(ix.target); }
    const nodes = [];
    for (const name of involved) {
      const part = partIdx.get(name);
      const unit = unitIdx.get(name);
      const incoming = structure.interactions.filter(r => r.target === name);
      const outgoing = structure.interactions.filter(r => r.source === name);
      const text = `${name} ${incoming.map(r => r.source).join(' ')} ${outgoing.map(r => r.target).join(' ')}`.toLowerCase();
      if (_filterText && !text.includes(_filterText.toLowerCase())) continue;
      nodes.push({ name, line: part?.line || incoming[0]?.line || outgoing[0]?.line || 0, scopeName: unit?.scopeName || 'Global', scopeType: unit?.scopeType || 'global', unitName: unit?.name || '', incoming, outgoing });
    }
    return nodes.sort((a, b) => (a.line || 999999) - (b.line || 999999) || a.name.localeCompare(b.name));
  }

  function groupPartsByCategory(parts) {
    const groups = new Map();
    for (const p of parts) { const c = p.category || p.type; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(p); }
    return [...groups.entries()].sort((a, b) => ((CATEGORIES[a[0]] || {}).sortOrder || 99) - ((CATEGORIES[b[0]] || {}).sortOrder || 99));
  }

  function _sortParts(parts) {
    const arr = [...parts];
    switch (_sortMode) {
      case 'name': return arr.sort((a, b) => a.name.localeCompare(b.name));
      case 'gc': return arr.sort((a, b) => (parseFloat(b.properties._gc) || 0) - (parseFloat(a.properties._gc) || 0));
      case 'length': return arr.sort((a, b) => (b.properties._seqLen || 0) - (a.properties._seqLen || 0));
      default: return arr.sort((a, b) => a.line - b.line);
    }
  }

  function _computeStats(allParts, containers, interactions, tus) {
    const catCounts = {};
    let totalBp = 0; let gcSum = 0; let gcCount = 0;
    for (const p of allParts) {
      const cat = p.category || p.type;
      catCounts[cat] = (catCounts[cat] || 0) + 1;
      if (p.properties._seqLen) totalBp += p.properties._seqLen;
      if (p.properties._gc) { gcSum += parseFloat(p.properties._gc); gcCount++; }
    }
    const organisms = new Set();
    let maxBSL = 0;
    const flat = flattenContainers(containers);
    for (const c of flat) {
      if (c.organism) organisms.add(c.organism);
      if (c.biosafety && c.biosafety > maxBSL) maxBSL = c.biosafety;
    }
    const operonCount = tus.filter(u => u.isOperon).length;
    // Complexity: 0-10 scale based on parts, interactions, containers, operons
    const raw = Math.log2(1 + allParts.length) + Math.log2(1 + interactions.length) * 1.5 + Math.log2(1 + flat.length) + operonCount * 0.5;
    const complexity = Math.min(10, Math.round(raw));
    return {
      totalParts: allParts.length, totalContainers: flat.length,
      totalInteractions: interactions.length, totalTUs: tus.length,
      operonCount, catCounts, totalBp,
      avgGC: gcCount > 0 ? (gcSum / gcCount).toFixed(1) : null,
      organisms: [...organisms], maxBSL, complexity,
    };
  }

  function _formatBp(bp) { return bp >= 1000 ? (bp / 1000).toFixed(1) + ' kb' : bp + ' bp'; }

  function _selectionDisplayName(selection) {
    return selection?.label || selection?.targetName || 'diseño activo';
  }

  function _sanitizeBioToken(value, fallback = 'module') {
    const raw = String(value || '').trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const token = raw || fallback;
    return /^[A-Za-z_]/.test(token) ? token : `${fallback}_${token}`;
  }

  function _lineIndent(line) {
    const text = getEditorLine(line || 1);
    const match = text.match(/^\s*/);
    return match ? match[0] : '';
  }

  function _indentBlock(text, indent = '') {
    return String(text || '').split('\n').map(line => line ? `${indent}${line}` : line).join('\n');
  }

  function _getWorkbenchContext() {
    const structure = _lastStructure || { containers: [], allParts: [], interactions: [] };
    const flatContainers = flattenContainers(structure.containers || []);
    const tus = buildTranscriptionUnits(structure, flatContainers);
    const regMap = buildRegulatoryMap(structure, tus);
    const stats = _computeStats(structure.allParts || [], structure.containers || [], structure.interactions || [], tus);
    const selection = _resolveWorkbenchSelection(structure, flatContainers, tus, regMap);
    const seqInfo = _getSelectionSequenceInfo(selection, structure);
    return { structure, flatContainers, tus, regMap, stats, selection, seqInfo };
  }

  function _selectionParts(ctx) {
    switch (ctx.selection.kind) {
      case 'part':
        return ctx.selection.item ? [ctx.selection.item] : [];
      case 'tu':
        return ctx.selection.item?.parts || [];
      case 'container':
        return _collectContainerParts(ctx.selection.item || {});
      case 'regulator':
        return (ctx.structure.allParts || []).filter(part => part.name === ctx.selection.item?.name);
      default:
        return ctx.structure.allParts || [];
    }
  }

  function _partToSnippet(part, sequenceOverride = '') {
    const sequence = sequenceOverride || _partSequence(part);
    if (part.type === 'sequence') {
      return `sequence ${_sanitizeBioToken(part.name, 'sequence').toLowerCase()} = "${sequence || 'ATGCATGC'}"`;
    }
    if (part.type === 'protein') {
      const lines = [`protein ${_sanitizeBioToken(part.name, 'protein')} {`];
      if (sequence) lines.push(`  sequence: "${sequence}"`);
      else lines.push('  function: "regulator"');
      lines.push('}');
      return lines.join('\n');
    }
    if ((part.type === 'gene' || part.category === 'cds') && sequence) {
      return [`gene ${_sanitizeBioToken(part.name, 'gene')} {`, `  sequence: "${sequence}"`, '}'].join('\n');
    }
    const keyword = ['promoter', 'rbs', 'terminator', 'operator', 'reporter', 'origin'].includes(part.type) ? part.type : 'gene';
    return `${keyword}: ${part.name}`;
  }

  function _buildStarterCircuit(ctx) {
    const seed = _sanitizeBioToken(_selectionDisplayName(ctx.selection), 'outline').toLowerCase();
    const host = ctx.stats.organisms[0] || 'E. coli';
    const bsl = ctx.stats.maxBSL || 1;
    return [
      `circuit ${seed}_design {`,
      `  organism: "${host}"`,
      `  biosafety: BSL-${bsl}`,
      '',
      `  promoter: p_${seed}`,
      `  rbs: rbs_${seed}`,
      `  gene: ${seed}_payload`,
      `  terminator: t_${seed}`,
      '}',
    ].join('\n');
  }

  function _buildContainerScaffold(container, ctx) {
    const allContainerParts = _collectContainerParts(container);
    const parts = _sortParts(allContainerParts).slice(0, 12);
    const seed = _sanitizeBioToken(container.name, container.type || 'module').toLowerCase();
    const lines = [
      `${container.type || 'device'} ${seed}_module {`,
      `  organism: "${container.organism || ctx.stats.organisms[0] || 'E. coli'}"`,
      `  biosafety: BSL-${container.biosafety || ctx.stats.maxBSL || 1}`,
      '',
    ];
    if (parts.length) {
      parts.forEach(part => lines.push(_indentBlock(_partToSnippet(part), '  ')));
      const hidden = allContainerParts.length - parts.length;
      if (hidden > 0) lines.push(`  // Outline truncado: ${hidden} partes adicionales en el diseño original`);
    } else {
      lines.push('  promoter: p_input');
      lines.push('  rbs: rbs_input');
      lines.push(`  gene: ${seed}_payload`);
      lines.push('  terminator: t_output');
    }
    lines.push('}');
    return lines.join('\n');
  }

  function _buildTUScaffold(unit, ctx) {
    const seed = _sanitizeBioToken(unit.name, 'cassette').toLowerCase();
    const lines = [
      `device ${seed}_cassette {`,
      `  biosafety: BSL-${ctx.stats.maxBSL || 1}`,
      '',
    ];
    if ((unit.parts || []).length) {
      unit.parts.forEach(part => lines.push(_indentBlock(_partToSnippet(part), '  ')));
    } else {
      lines.push(`  promoter: p_${seed}`);
      lines.push(`  rbs: rbs_${seed}`);
      lines.push(`  gene: ${seed}_payload`);
      lines.push(`  terminator: t_${seed}`);
    }
    lines.push('}');
    return lines.join('\n');
  }

  function _buildSelectionScaffold(ctx) {
    switch (ctx.selection.kind) {
      case 'part':
        return _partToSnippet(ctx.selection.item, ctx.seqInfo.sequence);
      case 'tu':
        return _buildTUScaffold(ctx.selection.item, ctx);
      case 'container':
        return _buildContainerScaffold(ctx.selection.item, ctx);
      case 'regulator':
        return _buildRegulationScaffold(ctx);
      default:
        return _buildStarterCircuit(ctx);
    }
  }

  function _buildCassetteScaffold(ctx) {
    const seed = _sanitizeBioToken(_selectionDisplayName(ctx.selection), 'cassette').toLowerCase();
    return [
      `promoter: p_${seed}`,
      `rbs: rbs_${seed}`,
      `gene: ${seed}_payload`,
      `terminator: t_${seed}`,
    ].join('\n');
  }

  function _buildRegulationScaffold(ctx) {
    const selection = ctx.selection;
    if (selection.kind === 'regulator' && selection.item) {
      const verb = selection.item.outgoing.some(item => item.type === 'repression') ? 'repress' : 'activate';
      const target = selection.item.outgoing[0]?.target || 'target_promoter';
      return `${verb}(${selection.item.name}, ${target})`;
    }
    if (selection.kind === 'part' && selection.item) {
      const kind = selection.item.category || selection.item.type;
      if (kind === 'promoter' || kind === 'operator') {
        return `repress(regulator_${_sanitizeBioToken(selection.item.name, 'x').toLowerCase()}, ${selection.item.name})`;
      }
      return `activate(${selection.item.name}, target_promoter)`;
    }
    if (selection.kind === 'tu' && selection.item?.anchorName) {
      return `activate(regulator_${_sanitizeBioToken(selection.item.name, 'cassette').toLowerCase()}, ${selection.item.anchorName})`;
    }
    return 'repress(regulator_x, target_promoter)';
  }

  function _buildSequenceScaffold(ctx) {
    const sequence = ctx.seqInfo.sequence || '';
    if (!sequence) return '';
    const token = _sanitizeBioToken(`${_selectionDisplayName(ctx.selection)}_seq`, 'sequence').toLowerCase();
    return `sequence ${token} = "${sequence}"`;
  }

  function _buildBiosafetyScaffold(ctx) {
    return `biosafety: BSL-${ctx.stats.maxBSL || 1}`;
  }

  function _getWorkbenchInsertAnchor(ctx, action) {
    const model = _editor?.getModel?.();
    const lastLine = model?.getLineCount?.() || 1;
    if ((action === 'insert-cassette' || action === 'insert-biosafety') && ctx.selection.kind === 'container' && ctx.selection.item) {
      return {
        mode: 'before-line',
        line: ctx.selection.item.endLine || lastLine,
        indent: `${_lineIndent(ctx.selection.item.line || ctx.selection.line || 1)}  `,
      };
    }
    if (ctx.selection.kind === 'part' || ctx.selection.kind === 'regulator') {
      return {
        mode: 'after-line',
        line: ctx.selection.line || lastLine,
        indent: _lineIndent(ctx.selection.line || 1),
      };
    }
    return { mode: 'append', line: lastLine, indent: '' };
  }

  function _insertTextIntoEditor(text, anchor = {}) {
    const model = _editor?.getModel?.();
    if (!model || !_monacoRef || !text) return false;
    const lastLine = model.getLineCount();
    const body = anchor.indent ? _indentBlock(String(text || ''), anchor.indent) : String(text || '');
    let range = null;
    let payload = body.endsWith('\n') ? body : `${body}\n`;

    if (anchor.mode === 'before-line') {
      const line = Math.max(1, Math.min(anchor.line || lastLine, lastLine));
      range = new _monacoRef.Range(line, 1, line, 1);
    } else if (anchor.mode === 'after-line') {
      const line = Math.max(1, Math.min(anchor.line || lastLine, lastLine));
      const col = model.getLineMaxColumn(line);
      range = new _monacoRef.Range(line, col, line, col);
      payload = `${col > 1 ? '\n' : ''}${payload}`;
    } else {
      const line = lastLine;
      const col = model.getLineMaxColumn(line);
      range = new _monacoRef.Range(line, col, line, col);
      payload = `${line > 1 || col > 1 ? '\n\n' : ''}${payload}`;
    }

    _editor.executeEdits('bio-outline-workbench-op', [{ range, text: payload, forceMoveMarkers: true }]);
    return true;
  }

  function _setWorkbenchActionNotice(message, tone = 'info') {
    _workbenchActionNotice = { message, tone };
    if (_workbenchNoticeTimer) clearTimeout(_workbenchNoticeTimer);
    requestOutlineRerender();
    _workbenchNoticeTimer = setTimeout(() => {
      _workbenchActionNotice = null;
      requestOutlineRerender();
    }, 2400);
  }

  function _copyWorkbenchText(text, successMessage) {
    if (!text) {
      _setWorkbenchActionNotice('No hay contenido disponible para copiar.', 'warn');
      return;
    }
    _writeTextToClipboard(text)
      .then(() => _setWorkbenchActionNotice(successMessage, 'success'))
      .catch(() => _setWorkbenchActionNotice('No se pudo copiar al portapapeles.', 'danger'));
  }

  function _writeTextToClipboard(text) {
    const payload = String(text || '');
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(payload).catch(() => _legacyCopyText(payload));
    }
    return _legacyCopyText(payload);
  }

  function _legacyCopyText(text) {
    return new Promise((resolve, reject) => {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand?.('copy');
      document.body.removeChild(textarea);
      if (copied) resolve();
      else reject(new Error('legacy copy failed'));
    });
  }

  function _buildWorkbenchSelectionMemo(ctx) {
    const lines = [
      'BIOLOGICAL OUTLINE MEMO',
      `Selection: ${_selectionDisplayName(ctx.selection)}`,
      `Type: ${ctx.selection.kind || 'overview'}`,
      `Line: L${ctx.selection.line || 1}`,
      `Parts: ${ctx.stats.totalParts}`,
      `TUs: ${ctx.stats.totalTUs}`,
      `Interactions: ${ctx.stats.totalInteractions}`,
      `Biosecurity: ${ctx.stats.maxBSL ? `BSL-${ctx.stats.maxBSL}` : 'pending'}`,
    ];
    if (ctx.stats.organisms.length) lines.push(`Organism: ${ctx.stats.organisms.join(', ')}`);
    if (ctx.seqInfo.sequence) lines.push(`Sequence: ${ctx.seqInfo.sequence.length} bp (${ctx.seqInfo.source || 'outline'})`);
    const keyParts = _selectionParts(ctx).slice(0, 8);
    if (keyParts.length) {
      lines.push('');
      lines.push('Key parts:');
      keyParts.forEach(part => lines.push(`- ${part.name} [${part.category || part.type}]`));
    }
    lines.push('');
    lines.push('Priority checklist:');
    _buildWorkbenchChecklist(ctx.stats).slice(0, 4).forEach(item => lines.push(`- ${item.label}: ${item.detail}`));
    return lines.join('\n');
  }

  function _buildWorkbenchChecklistText(ctx) {
    return _buildWorkbenchChecklist(ctx.stats)
      .map(item => `- ${item.label}: ${item.detail}`)
      .join('\n');
  }

  function _countSequenceMotif(sequence, motif) {
    const clean = String(sequence || '').toUpperCase();
    const needle = String(motif || '').toUpperCase();
    if (!clean || !needle) return 0;
    let count = 0;
    let idx = 0;
    while ((idx = clean.indexOf(needle, idx)) !== -1) {
      count++;
      idx += 1;
    }
    return count;
  }

  function _scanWorkbenchSequence(sequence) {
    const clean = String(sequence || '').replace(/[^A-Za-z]/g, '').toUpperCase().replace(/U/g, 'T');
    if (!clean) return { sequence: '', length: 0, gc: 0, bsaI: 0, bsmBI: 0, ecoRI: 0, bamHI: 0, xhoI: 0 };
    let gcCount = 0;
    for (const ch of clean) if (ch === 'G' || ch === 'C') gcCount++;
    return {
      sequence: clean,
      length: clean.length,
      gc: clean.length ? gcCount / clean.length * 100 : 0,
      bsaI: _countSequenceMotif(clean, 'GGTCTC') + _countSequenceMotif(clean, 'GAGACC'),
      bsmBI: _countSequenceMotif(clean, 'CGTCTC') + _countSequenceMotif(clean, 'GAGACG'),
      ecoRI: _countSequenceMotif(clean, 'GAATTC'),
      bamHI: _countSequenceMotif(clean, 'GGATCC'),
      xhoI: _countSequenceMotif(clean, 'CTCGAG'),
    };
  }

  function _computeWorkbenchReadiness(ctx) {
    const checks = _buildWorkbenchChecklist(ctx.stats);
    const done = checks.filter(item => item.state === 'done').length;
    const warn = checks.filter(item => item.state === 'warn').length;
    let score = Math.round((done / Math.max(checks.length, 1)) * 72);
    if (ctx.seqInfo.sequence) score += 8;
    if (ctx.stats.totalContainers > 0) score += 6;
    if (ctx.stats.totalInteractions > 0) score += 6;
    if (ctx.stats.totalTUs > 0) score += 4;
    if (ctx.stats.maxBSL > 0) score += 4;
    score -= warn * 4;
    const finalScore = Math.max(18, Math.min(99, score));
    return {
      score: finalScore,
      tone: finalScore >= 80 ? 'success' : finalScore >= 60 ? 'tool' : 'copy',
      detail: `${done}/${checks.length} checks completos · ${warn ? `${warn} señales de riesgo` : 'sin alertas mayores'}`,
    };
  }

  function _recommendWorkbenchWorkflow(ctx) {
    const query = _selectionDisplayName(ctx.selection).toLowerCase();
    const containerType = ctx.selection.item?.type || '';
    const partType = ctx.selection.item?.category || ctx.selection.item?.type || '';
    if (/crispr|cas9|grna|guide/.test(query)) return { id: 'crispri', label: 'CRISPRi', detail: 'La selección apunta a control programable o edición dirigida.', tone: 'tool' };
    if (containerType === 'pathway') return { id: 'metabolic-engineering', label: 'Metabolic engineering', detail: 'Hay rasgos de pathway; conviene pasar a un flujo de balance y rendimiento.', tone: 'tool' };
    if (containerType === 'plasmid') return { id: 'plasmid-construction', label: 'Plasmid construction', detail: 'La selección encaja con ensamblaje, backbone y validación plasmídica.', tone: 'tool' };
    if (['cds', 'gene', 'reporter', 'protein'].includes(partType) && ctx.seqInfo.sequence) return { id: 'optimize-cds', label: 'Optimize CDS', detail: 'Hay una CDS o proteína con secuencia trazable, útil para optimización y validación.', tone: 'tool' };
    if (ctx.selection.kind === 'regulator' || ctx.stats.totalInteractions > 0 || ctx.stats.totalTUs > 1) return { id: 'validate-circuit', label: 'Validate circuit', detail: 'La regulación y los cassettes justifican un workflow formal de validación.', tone: 'tool' };
    return { id: 'plasmid-construction', label: 'Plasmid construction', detail: 'Ruta por defecto para pasar de outline a diseño y ensamblaje ejecutable.', tone: 'tool' };
  }

  function _recommendEvidenceLane(ctx) {
    const partType = ctx.selection.item?.category || ctx.selection.item?.type || '';
    if (ctx.selection.kind === 'regulator') return { mode: 'target-validation', label: 'Target validation', detail: 'La selección regula otros nodos; conviene revisar evidencia funcional y causal.', tone: 'tool' };
    if (partType === 'protein') return { mode: 'protein-evidence', label: 'Protein evidence', detail: 'Hay una proteína o TF en foco; revisar literatura, estructura y función es lo correcto.', tone: 'tool' };
    if (ctx.selection.item?.type === 'pathway') return { mode: 'research-map', label: 'Research map', detail: 'Un pathway pide mapa de evidencia amplio antes de entrar a optimización.', tone: 'tool' };
    if (['cds', 'gene', 'reporter'].includes(partType) || ctx.stats.totalInteractions > 0) return { mode: 'target-validation', label: 'Target validation', detail: 'El diseño ya tiene un target claro y merece evaluación de evidencia dirigida.', tone: 'tool' };
    return { mode: 'research-map', label: 'Research map', detail: 'Usa Evidence Cockpit para abrir el espacio de literatura, hipótesis y partes.', tone: 'tool' };
  }

  function _recommendSimulationLane(ctx) {
    if (ctx.selection.item?.type === 'pathway') return { action: 'open-fba', label: 'FBA / flux balance', detail: 'La selección parece metabólica; el siguiente paso útil es balance de flujo.', tone: 'tool' };
    if (ctx.selection.kind === 'regulator' || ctx.stats.totalInteractions > 0) return { action: 'open-simulation', label: 'Gillespie SSA', detail: 'La red regulatoria justifica simulación estocástica y ruido celular.', tone: 'tool' };
    if (ctx.stats.totalParts >= 4 || ctx.stats.totalTUs > 0) return { action: 'open-growth', label: 'Growth Predictor', detail: 'El diseño ya puede imponer burden; conviene revisar crecimiento y carga.', tone: 'tool' };
    return { action: 'open-stats', label: 'Statistics Dashboard', detail: 'Si aún no hay red fuerte, entra por analítica y lectura de métricas.', tone: 'tool' };
  }

  function _recommendAssemblyLane(ctx) {
    const partCount = Math.max(_selectionParts(ctx).length, ctx.selection.kind === 'overview' ? ctx.stats.totalParts : 0);
    const seq = _scanWorkbenchSequence(ctx.seqInfo.sequence || '');
    const hasTypeIIS = (seq.bsaI + seq.bsmBI) > 0;
    if ((partCount >= 4 && partCount <= 12 && !hasTypeIIS) || _inferProtocolType(ctx) === 'goldengate') {
      return { key: 'goldengate', label: 'Golden Gate Planner', detail: hasTypeIIS ? 'Golden Gate sería rápido, pero hay sitios Type IIS que revisar.' : `${partCount || ctx.stats.totalParts} módulos y sin sitios Type IIS obvios: buena candidata para Golden Gate.`, tone: hasTypeIIS ? 'copy' : 'tool' };
    }
    if (seq.length >= 1800 || partCount >= 6 || ctx.selection.kind === 'container') {
      return { key: 'gibson', label: 'Gibson Assembly', detail: `${seq.length ? _formatBp(seq.length) : `${partCount} bloques`} empuja a ensamblaje por homología y validación más robusta.`, tone: 'tool' };
    }
    return { key: 'restriction', label: 'Restriction Mapper', detail: 'Diseño compacto: conviene arrancar por mapa de restricción, sitios y verificación rápida.', tone: 'tool' };
  }

  function _buildWorkbenchProfessionalPlan(ctx) {
    const workflow = _recommendWorkbenchWorkflow(ctx);
    const evidence = _recommendEvidenceLane(ctx);
    const simulation = _recommendSimulationLane(ctx);
    const assembly = _recommendAssemblyLane(ctx);
    const readiness = _computeWorkbenchReadiness(ctx);
    return { workflow, evidence, simulation, assembly, readiness, sequence: _scanWorkbenchSequence(ctx.seqInfo.sequence || '') };
  }

  function _buildWorkbenchAssemblyBrief(ctx) {
    const plan = _buildWorkbenchProfessionalPlan(ctx);
    const seq = plan.sequence;
    const assembly = _getWorkbenchAssemblyFormState(ctx);
    const validation = _getWorkbenchValidationFormState(ctx);
    const motifs = [];
    if (seq.bsaI) motifs.push(`BsaI/BpiI: ${seq.bsaI}`);
    if (seq.bsmBI) motifs.push(`BsmBI/Esp3I: ${seq.bsmBI}`);
    if (seq.ecoRI) motifs.push(`EcoRI: ${seq.ecoRI}`);
    if (seq.bamHI) motifs.push(`BamHI: ${seq.bamHI}`);
    if (seq.xhoI) motifs.push(`XhoI: ${seq.xhoI}`);
    if (!motifs.length) motifs.push('Sin motivos de restricción principales en la secuencia visible');

    return [
      'ASSEMBLY BRIEF',
      `Selection: ${_selectionDisplayName(ctx.selection)}`,
      `Assembly lane: ${plan.assembly.label}`,
      `Construct: ${assembly.constructName}`,
      `Method: ${assembly.assemblyMethod}`,
      `Backbone: ${assembly.backbone} · Marker: ${assembly.marker}`,
      `Insert goal: ${assembly.insertGoal}`,
      assembly.overhangLeft || assembly.overhangRight ? `Overhangs: ${assembly.overhangLeft || '--'} -> ${assembly.overhangRight || '--'}` : 'Overhangs: no definidos',
      `Workflow next: ${plan.workflow.label}`,
      `Evidence lane: ${plan.evidence.label}`,
      `Simulation lane: ${plan.simulation.label}`,
      `Readiness: ${plan.readiness.score}/100`,
      `Acceptance gate: ${validation.acceptanceGate}`,
      `Sequence: ${seq.length ? `${seq.length} bp · GC ${seq.gc.toFixed(1)}%` : 'sin secuencia explícita'}`,
      '',
      'Motif scan:',
      ...motifs.map(item => `- ${item}`),
      '',
      'Rationale:',
      `- ${plan.assembly.detail}`,
      `- ${plan.workflow.detail}`,
      `- ${plan.evidence.detail}`,
      `- ${plan.simulation.detail}`,
    ].join('\n');
  }

  function _buildWorkbenchPcrBrief(ctx) {
    const pcr = _getWorkbenchPcrFormState(ctx);
    const validation = _getWorkbenchValidationFormState(ctx);
    return [
      'PCR BRIEF',
      `Target region: ${pcr.targetRegion}`,
      `Expected amplicon: ${pcr.ampliconBp || 'TBD'} bp`,
      `Primer strategy: ${pcr.primerMode}`,
      `Polymerase: ${pcr.polymerase}`,
      `Target Tm: ${pcr.tmTarget || '60'} C`,
      `Annealing window: ${pcr.annealWindow}`,
      `QC gate: ${pcr.qcGate}`,
      `Validation gate: ${validation.acceptanceGate}`,
      '',
      'Suggested execution order:',
      '- Design primers against the selected region or junction',
      '- Confirm expected band size on gel',
      '- Sequence positive clone before functional assay',
    ].join('\n');
  }

  function _buildWorkbenchAssemblySnippet(ctx) {
    const assembly = _getWorkbenchAssemblyFormState(ctx);
    const validation = _getWorkbenchValidationFormState(ctx);
    return [
      `// Assembly workspace · ${assembly.assemblyMethod}`,
      `// Insert goal: ${assembly.insertGoal}`,
      `// Overhangs: ${assembly.overhangLeft || '--'} -> ${assembly.overhangRight || '--'}`,
      `plasmid ${_sanitizeBioToken(assembly.constructName, 'OutlineConstruct')} {`,
      `  origin: ${_sanitizeBioToken(assembly.backbone, 'p15A')}`,
      `  selection: ${_sanitizeBioToken(assembly.marker, 'AmpR')}`,
      `  insert: "${assembly.insertGoal || _selectionDisplayName(ctx.selection)}"`,
      '',
      '  promoter: BBa_J23106',
      '  rbs: BBa_B0034',
      '  gene: BBa_E0040',
      '  terminator: BBa_B0015',
      '}',
      '',
      `// Validation gate: ${validation.acceptanceGate}`,
    ].join('\n');
  }

  function _buildWorkbenchPcrSnippet(ctx) {
    const pcr = _getWorkbenchPcrFormState(ctx);
    const sequenceLine = ctx.seqInfo.sequence && ctx.seqInfo.sequence.length <= 240
      ? `sequence ${_sanitizeBioToken(`${pcr.targetRegion}_amplicon`, 'amplicon').toLowerCase()} = "${ctx.seqInfo.sequence}"`
      : '';
    return [
      `// PCR plan for ${pcr.targetRegion}`,
      `// Expected amplicon: ${pcr.ampliconBp || 'TBD'} bp`,
      `// Strategy: ${pcr.primerMode} | Polymerase: ${pcr.polymerase}`,
      `// Target Tm: ${pcr.tmTarget || '60'} C | Annealing window: ${pcr.annealWindow}`,
      `// QC gate: ${pcr.qcGate}`,
      sequenceLine,
    ].filter(Boolean).join('\n');
  }

  function _buildWorkbenchValidationSnippet(ctx) {
    const validation = _getWorkbenchValidationFormState(ctx);
    return [
      `// Validation gate for ${validation.circuitName}`,
      `// Focus: ${validation.validationFocus} | Readout: ${validation.assayReadout}`,
      `// Host: ${validation.host} | Replicates: ${validation.replicateCount || '2'}`,
      `// Acceptance: ${validation.acceptanceGate}`,
      '// 1. Confirm construct by restriction profile or junction PCR',
      '// 2. Sequence positive clones before biological assay',
      '// 3. Measure readout and compare against controls',
      '// 4. Review burden / growth before escalation',
    ].join('\n');
  }

  function _inferWorkbenchHost(ctx) {
    const host = String(ctx.stats.organisms[0] || '').toLowerCase();
    if (/cerevisiae|yeast/.test(host)) return 'yeast';
    if (/subtilis|bsub/.test(host)) return 'bsub';
    return 'ecoli';
  }

  function _inferProtocolType(ctx) {
    return ctx.stats.totalParts >= 6 || ctx.stats.totalTUs >= 2 ? 'goldengate' : 'gibson';
  }

  function _buildWorkbenchToolContext(ctx) {
    const query = _selectionDisplayName(ctx.selection);
    const source = _editor?.getModel?.()?.getValue?.() || _buildSelectionScaffold(ctx);
    const recommendedPartNames = _selectionParts(ctx).map(part => part.name).filter(Boolean).slice(0, 8);
    return {
      query,
      source,
      host: ctx.stats.organisms[0] || '',
      hostToken: _inferWorkbenchHost(ctx),
      biosafetyLabel: ctx.stats.maxBSL ? `bsl-${ctx.stats.maxBSL}` : 'pending',
      recommendedPartNames,
      summary: `${query} · ${ctx.stats.totalParts} partes · ${ctx.stats.totalInteractions} interacciones · ${ctx.stats.totalTUs} TUs`,
    };
  }

  function _openWorkbenchTool(action, ctx) {
    const info = _buildWorkbenchToolContext(ctx);
    const plan = _buildWorkbenchProfessionalPlan(ctx);
    if (action === 'open-parts-library') {
      const opened = window._synbioAPI?.queryPartsLibrary?.({
        searchText: info.query,
        host: info.host,
        biosafety: info.biosafetyLabel,
      });
      _setWorkbenchActionNotice(opened ? `Parts Library abierta para ${info.query}.` : 'Parts Library no disponible en esta sesión.', opened ? 'success' : 'warn');
      return;
    }

    if (action === 'open-evidence') {
      const opened = window._synbioAPI?.openEvidenceCockpit?.(info.query, plan.evidence.mode);
      _setWorkbenchActionNotice(opened ? `Evidence Cockpit abierto en modo ${plan.evidence.label}.` : 'Evidence Cockpit no disponible en esta sesión.', opened ? 'success' : 'warn');
      return;
    }

    if (action === 'open-atlas') {
      const opened = window._synbioAPI?.openTranslationalAtlas?.(info.query, '');
      _setWorkbenchActionNotice(opened ? `Translational Atlas abierto para ${info.query}.` : 'Atlas translacional no disponible en esta sesión.', opened ? 'success' : 'warn');
      return;
    }

    if (action === 'open-workflow-hub') {
      const opened = window._synbioAPI?.openWorkflowHub?.(plan.workflow.id);
      _setWorkbenchActionNotice(opened ? `Workflow guiado abierto: ${plan.workflow.label}.` : 'Hub de workflows no disponible en esta sesión.', opened ? 'success' : 'warn');
      return;
    }

    const panels = window.ToolPanels;
    const pythonApi = window.PythonAPIEngine;
    if (!panels?.open && !pythonApi) {
      _setWorkbenchActionNotice('ToolPanels no disponibles en esta sesión.', 'warn');
      return;
    }

    if (action === 'open-assembly') {
      if (plan.assembly.key === 'goldengate' && panels?.open) panels.open('Golden Gate Planner');
      else if (plan.assembly.key === 'gibson' && panels?.open) panels.open('Gibson Assembly');
      else if (panels?.open) panels.open('Restriction Mapper');
      _setWorkbenchActionNotice(`${plan.assembly.label} abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-restriction-map') {
      if (panels?.open) panels.open('Restriction Mapper');
      _setWorkbenchActionNotice(`Restriction Mapper abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-sequence-analysis') {
      if (panels?.open) panels.open('GC Content Analyzer');
      _setWorkbenchActionNotice(`Sequence analysis abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-risk') {
      if (panels?.open) panels.open('Risk Assessment Dashboard');
      _setWorkbenchActionNotice(`Risk Assessment Dashboard abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-growth') {
      if (panels?.open) panels.open('Growth Predictor');
      _setWorkbenchActionNotice(`Growth Predictor abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-stats') {
      if (panels?.open) panels.open('Statistics Dashboard');
      _setWorkbenchActionNotice(`Statistics Dashboard abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-optimizer') {
      if (panels?.open) panels.open('Design Optimizer');
      _setWorkbenchActionNotice(`Design Optimizer abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-simulation') {
      if (pythonApi?.openTab) pythonApi.openTab('ssa');
      else if (panels?.open) panels.open('Gillespie SSA');
      _setWorkbenchActionNotice(`Simulación estocástica abierta para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-fba') {
      if (pythonApi?.openTab) pythonApi.openTab('fba');
      else if (panels?.open) panels.open('FBA (Flux Balance)');
      _setWorkbenchActionNotice(`FBA abierta para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-workbench') {
      panels.open('Genetic Circuit Workbench', {
        context: {
          targetName: info.query,
          searchText: info.query,
          organismName: info.host || info.hostToken,
          biosafetyLabel: info.biosafetyLabel,
          intent: 'outline-operations',
          recommendedPartNames: info.recommendedPartNames,
        },
      });
      _setWorkbenchActionNotice(`Genetic Circuit Workbench abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-primers') {
      panels.open('Primer Designer', {
        context: {
          targetName: info.query,
          searchText: info.query,
          sequence: ctx.seqInfo.sequence || '',
        },
      });
      _setWorkbenchActionNotice(`Primer Designer abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-protocol') {
      panels.open('Protocol Generator', {
        context: {
          bioscriptSource: info.source,
          designName: info.query,
          recommendedAssembly: _inferProtocolType(ctx) === 'goldengate' ? 'Golden Gate' : 'Gibson Assembly',
          organism: info.hostToken,
          summary: info.summary,
          defaultType: _inferProtocolType(ctx),
        },
      });
      _setWorkbenchActionNotice(`Protocol Generator abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-biosafety') {
      panels.open('Biosecurity Scanner', { context: { source: info.source, targetName: info.query } });
      _setWorkbenchActionNotice(`Biosecurity Scanner abierto para ${info.query}.`, 'success');
      return;
    }

    if (action === 'open-copilot') {
      panels.open('Scientific Copilot', {
        context: {
          targetName: info.query,
          searchText: info.query,
          prompt: `Analiza estructura, regulación, secuencia y riesgos para ${info.query}`,
        },
      });
      _setWorkbenchActionNotice(`Scientific Copilot abierto para ${info.query}.`, 'success');
    }
  }

  async function _runWorkbenchOperation(action) {
    const ctx = _getWorkbenchContext();
    const plan = _buildWorkbenchProfessionalPlan(ctx);
    const createTemplate = window._synbioAPI?.createWorkflowTemplate;

    if (action === 'generate-assembly-workflow') {
      if (!createTemplate) {
        _setWorkbenchActionNotice('La creación de workflows no está disponible en esta sesión.', 'warn');
        return;
      }
      const assembly = _getWorkbenchAssemblyFormState(ctx);
      const created = await createTemplate('plasmid-construction', {
        plasmidName: assembly.constructName,
        backbone: assembly.backbone,
        marker: assembly.marker,
        assemblyMethod: assembly.assemblyMethod,
        insertGoal: assembly.insertGoal,
      });
      _setWorkbenchActionNotice(created ? `Workflow de ensamblaje generado para ${assembly.constructName}.` : 'No se pudo generar el workflow de ensamblaje.', created ? 'success' : 'warn');
      return;
    }

    if (action === 'generate-validation-workflow') {
      if (!createTemplate) {
        _setWorkbenchActionNotice('La creación de workflows no está disponible en esta sesión.', 'warn');
        return;
      }
      const validation = _getWorkbenchValidationFormState(ctx);
      const created = await createTemplate('validate-circuit', {
        circuitName: validation.circuitName,
        host: validation.host,
        validationFocus: validation.validationFocus,
        assayReadout: validation.assayReadout,
      });
      _setWorkbenchActionNotice(created ? `Workflow de validación generado para ${validation.circuitName}.` : 'No se pudo generar el workflow de validación.', created ? 'success' : 'warn');
      return;
    }

    if (action === 'export-outline') {
      _exportOutlineJSON();
      _setWorkbenchActionNotice('Outline exportado a JSON.', 'success');
      return;
    }

    if (action === 'copy-dossier') {
      _copyWorkbenchText(_buildWorkbenchSelectionMemo(ctx), `Memo de ${_selectionDisplayName(ctx.selection)} copiado.`);
      return;
    }

    if (action === 'copy-checklist') {
      _copyWorkbenchText(_buildWorkbenchChecklistText(ctx), 'Checklist estructural copiada.');
      return;
    }

    if (action === 'copy-outline') {
      _copyWorkbenchText((ctx.structure.allParts || []).map(part => part.name).join('\n'), 'Inventario de partes copiado.');
      return;
    }

    if (action === 'copy-assembly-brief') {
      _copyWorkbenchText(_buildWorkbenchAssemblyBrief(ctx), `Assembly brief de ${_selectionDisplayName(ctx.selection)} copiado.`);
      return;
    }

    if (action === 'copy-pcr-brief') {
      _copyWorkbenchText(_buildWorkbenchPcrBrief(ctx), `PCR brief de ${_selectionDisplayName(ctx.selection)} copiado.`);
      return;
    }

    if (action === 'open-plasmid-map') {
      openPlasmidView(ctx.selection.targetName || _selectionDisplayName(ctx.selection));
      _setWorkbenchActionNotice(`Mapa plasmídico abierto para ${_selectionDisplayName(ctx.selection)}.`, 'success');
      return;
    }

    if (action === 'open-simulation-lane') {
      _openWorkbenchTool(plan.simulation.action, ctx);
      return;
    }

    if (action === 'open-parts-library' || action === 'open-workbench' || action === 'open-primers' || action === 'open-protocol' || action === 'open-biosafety' || action === 'open-copilot' || action === 'open-evidence' || action === 'open-atlas' || action === 'open-workflow-hub' || action === 'open-assembly' || action === 'open-restriction-map' || action === 'open-sequence-analysis' || action === 'open-risk' || action === 'open-growth' || action === 'open-stats' || action === 'open-optimizer' || action === 'open-simulation' || action === 'open-fba') {
      _openWorkbenchTool(action, ctx);
      return;
    }

    if (!_editor?.getModel?.() || !_monacoRef) {
      _setWorkbenchActionNotice('No hay un BioScript activo para insertar cambios.', 'warn');
      return;
    }

    let snippet = '';
    if (action === 'insert-selection') snippet = _buildSelectionScaffold(ctx);
    if (action === 'insert-cassette') snippet = _buildCassetteScaffold(ctx);
    if (action === 'insert-regulation') snippet = _buildRegulationScaffold(ctx);
    if (action === 'insert-biosafety') snippet = _buildBiosafetyScaffold(ctx);
    if (action === 'insert-assembly-template') snippet = _buildWorkbenchAssemblySnippet(ctx);
    if (action === 'insert-pcr-template') snippet = _buildWorkbenchPcrSnippet(ctx);
    if (action === 'insert-validation-template') snippet = _buildWorkbenchValidationSnippet(ctx);
    if (action === 'insert-sequence') {
      if ((ctx.seqInfo.sequence || '').length > 1200) {
        _copyWorkbenchText(ctx.seqInfo.sequence, `Secuencia larga de ${_selectionDisplayName(ctx.selection)} copiada en vez de insertarse.`);
        return;
      }
      snippet = _buildSequenceScaffold(ctx);
    }

    if (!snippet) {
      _setWorkbenchActionNotice('No hay scaffold compatible para esta acción.', 'warn');
      return;
    }

    const inserted = _insertTextIntoEditor(snippet, _getWorkbenchInsertAnchor(ctx, action));
    if (!inserted) {
      _setWorkbenchActionNotice('No se pudo insertar el scaffold en el editor.', 'danger');
      return;
    }

    _setWorkbenchActionNotice(`Acción completada: ${action.replace(/-/g, ' ')}.`, 'success');
    requestOutlineRerender();
  }

  function getEditorLine(line) { return _editor?.getModel()?.getLineContent?.(line) || ''; }

  function requestOutlineRerender(options = {}) {
    _lastCode = null;
    updateOutline();

    const selector = options.restoreFocusSelector;
    const root = options.restoreFocusRoot;
    if (!root || !selector) return;

    const nextInput = root.querySelector(selector);
    if (!nextInput || typeof nextInput.focus !== 'function') return;

    nextInput.focus({ preventScroll: true });
    if (typeof nextInput.setSelectionRange === 'function') {
      const length = String(nextInput.value || '').length;
      const start = Math.max(0, Math.min(options.selectionStart ?? length, length));
      const end = Math.max(0, Math.min(options.selectionEnd ?? start, length));
      nextInput.setSelectionRange(start, end);
    }
  }

  function applyLineEdit(line, text) {
    const model = _editor?.getModel?.();
    if (!model || !line) return;
    const safeText = String(text || '').replace(/[\r\n]+/g, ' ');
    const currentLine = model.getLineContent(line);
    const range = new _monacoRef.Range(line, 1, line, currentLine.length + 1);
    _editor.executeEdits('bio-outline-inline-edit', [{ range, text: safeText, forceMoveMarkers: true }]);
    _editingLine = null;
    _editingDraft = '';
    requestOutlineRerender();
  }

  function openTextView(line) {
    if (!_editor || !line) return;
    _editor.revealLineInCenter(line);
    _editor.setPosition({ lineNumber: line, column: 1 });
    _editor.focus();
  }

  function openCanvasView(targetName) {
    const state = window._synbioState;
    const welcome = document.getElementById('welcomeScreen');
    const editorContainer = document.getElementById('editorContainer');
    const toolPanel = document.getElementById('toolPanelContainer');
    const canvasContainer = document.getElementById('circuitCanvasContainer');
    if (welcome) welcome.style.display = 'none';
    if (editorContainer) editorContainer.style.display = 'none';
    if (toolPanel) toolPanel.style.display = 'none';
    if (canvasContainer) canvasContainer.style.display = '';
    if (state) state.mainView = 'canvas';
    if (!window._circuitCanvasInstance && window.CircuitCanvas) window._circuitCanvasInstance = new window.CircuitCanvas('circuitCanvasContainer');
    const code = _editor?.getModel?.()?.getValue?.() || '';
    if (window._circuitCanvasInstance?.syncFromCode) window._circuitCanvasInstance.syncFromCode(code, { source: 'bio-outline', trackUndo: false });
    if (targetName && typeof window._circuitCanvasInstance?.focusPartByName === 'function') window._circuitCanvasInstance.focusPartByName(targetName);
    window.dispatchEvent(new Event('resize'));
  }

  function openPlasmidView(targetName) {
    const PM = window.PlasmidMap;
    if (!PM) return;
    PM.show();
    if (targetName && typeof PM.focusFeatureByName === 'function') PM.focusFeatureByName(targetName);
  }

  function openOutlineView(view, line, targetName) {
    if (view === 'canvas') { openCanvasView(targetName); return; }
    if (view === 'plasmid') { openPlasmidView(targetName); return; }
    openTextView(line);
  }

  function _exportOutlineJSON() {
    if (!_lastStructure) return;
    const blob = new Blob([JSON.stringify(_lastStructure, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'bio-outline-structure.json'; a.click();
    URL.revokeObjectURL(url);
  }

  function _copyPartNames() {
    if (!_lastStructure) return;
    const names = _lastStructure.allParts.map(p => p.name).join('\n');
    navigator.clipboard.writeText(names).catch(() => {});
  }

  function _mountEmbeddedSequenceWorkbench(host, mode = 'sidebar') {
    if (!host) return;
    if (mode === 'sidebar' && _workbenchContainer) return;
    if (window.BioSequenceWorkbench && typeof window.BioSequenceWorkbench.mount === 'function') {
      try {
        const structure = _lastStructure || { containers: [], allParts: [], interactions: [] };
        const flatContainers = flattenContainers(structure.containers || []);
        const tus = buildTranscriptionUnits(structure, flatContainers);
        const regMap = buildRegulatoryMap(structure, tus);
        const selection = _resolveWorkbenchSelection(structure, flatContainers, tus, regMap);
        const seed = _getSelectionSequenceInfo(selection, structure);
        window.BioSequenceWorkbench.mount(host, { editor: _editor, monaco: _monacoRef, initialSequence: seed.sequence || '' });
        if (seed.sequence && typeof window.BioSequenceWorkbench.setSequence === 'function') {
          window.BioSequenceWorkbench.setSequence(seed.sequence);
        }
        return;
      } catch (err) {
        console.error('[BioOutline] Embedded Sequence Workbench mount failed:', err);
      }
    }
    host.innerHTML = `<div style="padding:14px;color:#d29922;font-size:11px;font-family:monospace;line-height:1.6">Sequence Workbench no disponible en esta sesión.</div>`;
  }

  function escHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function truncate(s, max) { return s.length > max ? s.substring(0, max - 1) + '…' : s; }
  function highlightFilter(text) {
    if (!_filterText) return text;
    const esc = _filterText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text.replace(new RegExp(`(${esc})`, 'gi'), '<mark class="bo-hl">$1</mark>');
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §11 — EVENT BINDING
  ────────────────────────────────────────────────────────────────────────── */
  function _bindEvents(root = _sidebarContainer, mode = 'sidebar') {
    const sc = root;
    if (!sc) return;

    // ── Mount Sequence Workbench (active tab) ──
    const wbHost = sc.querySelector('#boWorkbenchHost');
    if (wbHost) {
      _mountEmbeddedSequenceWorkbench(wbHost, mode);
    }

    const seqHost = sc.querySelector('#boWorkbenchSequenceHost');
    if (seqHost) {
      _mountEmbeddedSequenceWorkbench(seqHost, 'workbench');
    }

    // ── Click-to-navigate (rows with data-line) ──
    sc.querySelectorAll('[data-line]').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.classList.contains('bo-chev')) return;
        if (e.target.closest('.bo-card-acts') || e.target.closest('.bo-inedit') || e.target.closest('.bo-pcard-acts')) return;
        if (e.target.closest('[data-toggle-detail]')) return;
        const line = parseInt(el.dataset.line);
        if (!line || !_editor) return;
        openTextView(line);
      });
    });

    // ── Section collapse/expand ──
    sc.querySelectorAll('.bo-section-head, .bo-cat-head, .bo-card-head').forEach(header => {
      header.addEventListener('click', (e) => {
        const section = header.dataset.section;
        if (!section) return;
        _collapsedSections[section] = !_collapsedSections[section];
        const body = header.parentElement.querySelector('.bo-card-body, .bo-section-body, .bo-cat-body');
        if (body) body.style.display = _collapsedSections[section] ? 'none' : '';
        const chev = header.querySelector('.bo-chev');
        if (chev) chev.textContent = _collapsedSections[section] ? '▸' : '▾';
      });
    });

    // ── Filter input ──
    const filterInput = sc.querySelector('#boFilterInput');
    if (filterInput) {
      filterInput.addEventListener('input', () => {
        _filterText = filterInput.value;
        requestOutlineRerender({
          restoreFocusRoot: sc,
          restoreFocusSelector: '#boFilterInput',
          selectionStart: filterInput.selectionStart,
          selectionEnd: filterInput.selectionEnd,
        });
      });
    }
    const clearBtn = sc.querySelector('#boClearFilter');
    if (clearBtn) clearBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      _filterText = '';
      requestOutlineRerender({ restoreFocusRoot: sc, restoreFocusSelector: '#boFilterInput', selectionStart: 0, selectionEnd: 0 });
    });

    // ── Tabs ──
    sc.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); _activeTab = btn.dataset.tab || 'structure'; _userPickedTab = true; requestOutlineRerender(); });
    });

    // ── Full workbench navigation ──
    sc.querySelectorAll('[data-bo-select]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        _workbenchSelection = btn.dataset.boSelect || 'overview';
        requestOutlineRerender();
      });
    });
    sc.querySelectorAll('[data-bo-center-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        _workbenchCenterTab = btn.dataset.boCenterTab || 'structure';
        requestOutlineRerender();
      });
    });
    sc.querySelectorAll('[data-bo-inspector-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        _workbenchInspectorTab = btn.dataset.boInspectorTab || 'dossier';
        requestOutlineRerender();
      });
    });
    sc.querySelectorAll('[data-bo-copy-text]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        _copyWorkbenchText(btn.dataset.boCopyText || '', 'Texto copiado al portapapeles.');
      });
    });
    sc.querySelectorAll('[data-bo-copy-selected-sequence]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const structure = _lastStructure || { containers: [], allParts: [], interactions: [] };
        const flatContainers = flattenContainers(structure.containers || []);
        const tus = buildTranscriptionUnits(structure, flatContainers);
        const regMap = buildRegulatoryMap(structure, tus);
        const selection = _resolveWorkbenchSelection(structure, flatContainers, tus, regMap);
        const seqInfo = _getSelectionSequenceInfo(selection, structure);
        _copyWorkbenchText(seqInfo.sequence || '', `Secuencia de ${_selectionDisplayName(selection)} copiada.`);
      });
    });
    sc.querySelectorAll('[data-bo-op]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void _runWorkbenchOperation(btn.dataset.boOp || '');
      });
    });
    sc.querySelectorAll('[data-bo-form-scope][data-bo-form-field]').forEach(control => {
      const update = () => {
        const store = _getWorkbenchFormStore(control.dataset.boFormScope || '');
        if (!store) return;
        store[control.dataset.boFormField || 'value'] = control.value;
      };
      control.addEventListener('input', (e) => {
        e.stopPropagation();
        update();
      });
      control.addEventListener('change', (e) => {
        e.stopPropagation();
        update();
        if (_workbenchCenterTab === 'verification') requestOutlineRerender();
      });
      control.addEventListener('blur', () => {
        update();
        if (_workbenchCenterTab === 'verification') requestOutlineRerender();
      });
      control.addEventListener('click', (e) => e.stopPropagation());
    });

    // ── Group mode ──
    sc.querySelectorAll('[data-group-mode]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); _groupMode = btn.dataset.groupMode || 'structure'; requestOutlineRerender(); });
    });

    // ── Sort mode ──
    sc.querySelectorAll('[data-sort-mode]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); _sortMode = btn.dataset.sortMode || 'line'; requestOutlineRerender(); });
    });

    // ── Layout mode ──
    sc.querySelectorAll('[data-layout-mode]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); _layoutMode = btn.dataset.layoutMode || 'detailed'; requestOutlineRerender(); });
    });

    // ── Category toggle ──
    sc.querySelectorAll('[data-cat-toggle]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const cat = btn.dataset.catToggle;
        if (_catFilter.has(cat)) _catFilter.delete(cat);
        else _catFilter.add(cat);
        requestOutlineRerender();
      });
    });
    const resetCat = sc.querySelector('#boResetCatFilter');
    if (resetCat) resetCat.addEventListener('click', () => { _catFilter.clear(); requestOutlineRerender(); });

    // ── View switching ──
    sc.querySelectorAll('[data-outline-view]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); openOutlineView(btn.dataset.outlineView, _editor?.getPosition?.()?.lineNumber || 1, ''); });
    });
    sc.querySelectorAll('[data-open-view]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openOutlineView(btn.dataset.openView, parseInt(btn.dataset.line || '0', 10), btn.dataset.targetName || ''); });
    });

    // ── Detail expansion ──
    sc.querySelectorAll('[data-toggle-detail]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const key = btn.dataset.toggleDetail;
        if (_expandedParts.has(key)) _expandedParts.delete(key);
        else _expandedParts.add(key);
        requestOutlineRerender();
      });
    });

    // ── Inline edit ──
    sc.querySelectorAll('[data-edit-line]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const l = parseInt(btn.dataset.editLine || '0', 10); if (!l) return; _editingLine = l; _editingDraft = getEditorLine(l); requestOutlineRerender(); });
    });
    sc.querySelectorAll('[data-cancel-edit]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); _editingLine = null; _editingDraft = ''; requestOutlineRerender(); });
    });
    sc.querySelectorAll('[data-save-edit]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const l = parseInt(btn.dataset.saveEdit || '0', 10); const input = sc.querySelector(`#boInlineEditInput[data-edit-input-line="${l}"]`); applyLineEdit(l, input?.value || _editingDraft); });
    });
    const inlineInput = sc.querySelector('#boInlineEditInput');
    if (inlineInput) {
      inlineInput.focus();
      inlineInput.selectionStart = inlineInput.selectionEnd = inlineInput.value.length;
      inlineInput.addEventListener('input', () => { _editingDraft = inlineInput.value; });
      inlineInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); applyLineEdit(parseInt(inlineInput.dataset.editInputLine || '0', 10), inlineInput.value); }
        if (e.key === 'Escape') { e.preventDefault(); _editingLine = null; _editingDraft = ''; requestOutlineRerender(); }
      });
    }

    // ── Copy / Export actions ──
    const exportBtn = sc.querySelector('#boExportOutline');
    if (exportBtn) exportBtn.addEventListener('click', (e) => { e.preventDefault(); _exportOutlineJSON(); });
    const copyBtn = sc.querySelector('#boCopyOutline');
    if (copyBtn) copyBtn.addEventListener('click', (e) => { e.preventDefault(); _copyPartNames(); });

    // ── Copy name / seq from detail panel ──
    sc.querySelectorAll('[data-copy-name]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); navigator.clipboard.writeText(btn.dataset.copyName).catch(() => {}); });
    });
    sc.querySelectorAll('[data-copy-seq]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const name = btn.dataset.copySeq;
        const db = window.BioIntelliSense?.PARTS_DB;
        const seq = db?.[name]?.sequence || '';
        if (seq) navigator.clipboard.writeText(seq).catch(() => {});
      });
    });
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §12 — INJECT STYLES
  ────────────────────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('bio-outline-styles')) return;
    const style = document.createElement('style');
    style.id = 'bio-outline-styles';
    style.textContent = `
/* ═══ BioOutline — Structural Intelligence Workbench ═══ */

/* ── Hero Dashboard ── */
.bo-hero {
  background: linear-gradient(135deg, rgba(13,17,23,0.97) 0%, rgba(22,27,34,0.97) 100%);
  border-bottom: 1px solid #21262d;
  position: relative; overflow: hidden;
}
.bo-hero::before {
  content: ''; position: absolute; inset: 0;
  background: linear-gradient(135deg, rgba(34,211,238,0.04) 0%, rgba(168,85,247,0.04) 100%);
  pointer-events: none;
}
.bo-hero-inner { position: relative; padding: 10px 10px 8px; }
.bo-hero-title {
  display: flex; align-items: center; gap: 6px;
  font-size: 10px; font-weight: 800; letter-spacing: 0.8px;
  text-transform: uppercase; color: #8b949e; margin-bottom: 8px;
}
.bo-hero-grid {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
}
.bo-metric {
  background: rgba(13,17,23,0.6); border: 1px solid #21262d;
  border-radius: 6px; padding: 5px 6px; text-align: center;
  transition: border-color 0.15s;
}
.bo-metric:hover { border-color: #30363d; }
.bo-metric-val {
  display: block; font-size: 16px; font-weight: 800;
  font-family: 'Cascadia Code', 'JetBrains Mono', monospace;
  color: #e6edf3; line-height: 1.2;
}
.bo-metric-lbl { font-size: 8px; color: #484f58; text-transform: uppercase; letter-spacing: 0.3px; }
.bo-cx-low .bo-metric-val { color: #3fb950; }
.bo-cx-med .bo-metric-val { color: #d29922; }
.bo-cx-high .bo-metric-val { color: #f85149; }
.bo-hero-sub {
  display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px;
}
.bo-hsub-pill {
  font-size: 9px; color: #8b949e; background: rgba(33,38,45,0.6);
  border: 1px solid #21262d; border-radius: 999px; padding: 1px 8px;
  font-family: 'Cascadia Code', monospace;
}
.bo-hsub-org { color: #3fb950; border-color: rgba(63,185,80,0.15); font-style: italic; }
.bo-hsub-bsl { color: #f85149; border-color: rgba(248,81,73,0.15); font-weight: 700; }

/* ── Command Bar ── */
.bo-cmdbar { border-bottom: 1px solid #21262d; padding: 6px 8px; }
.bo-cmd-search {
  display: flex; align-items: center; gap: 6px;
  background: #0d1117; border: 1px solid #21262d; border-radius: 6px;
  padding: 4px 8px; margin-bottom: 6px; transition: border-color 0.15s;
}
.bo-cmd-search:focus-within { border-color: #58a6ff; }
.bo-cmd-icon { flex-shrink: 0; opacity: 0.5; }
.bo-cmd-input {
  flex: 1; background: none; border: none; color: #e6edf3;
  font-size: 11px; font-family: 'Cascadia Code', monospace;
  outline: none;
}
.bo-cmd-input::placeholder { color: #30363d; }
.bo-cmd-clear {
  background: none; border: none; color: #484f58; cursor: pointer;
  font-size: 10px; padding: 0 2px;
}
.bo-cmd-clear:hover { color: #f85149; }
.bo-cmd-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.bo-cmd-group { display: flex; gap: 3px; align-items: center; }
.bo-cmd-label {
  font-size: 8px; color: #484f58; text-transform: uppercase;
  letter-spacing: 0.3px; margin-right: 2px;
}
.bo-cmd-pill {
  background: #0d1117; border: 1px solid #21262d; color: #6e7681;
  border-radius: 4px; padding: 2px 6px; font-size: 9px; cursor: pointer;
  transition: all 0.12s;
}
.bo-cmd-pill:hover { color: #c9d1d9; border-color: #30363d; }
.bo-cmd-pill-on { color: #58a6ff; border-color: rgba(88,166,255,0.3); background: rgba(88,166,255,0.06); }
.bo-cmd-btn {
  background: #0d1117; border: 1px solid #21262d; color: #6e7681;
  border-radius: 4px; padding: 2px 6px; font-size: 9px; cursor: pointer;
}
.bo-cmd-btn:hover { color: #e6edf3; border-color: #484f58; }
.bo-cmd-feedback {
  margin-top: 8px; border: 1px solid #21262d; border-radius: 10px;
  padding: 8px 10px; font-size: 11px; font-weight: 700;
}
.bo-cmd-feedback-info { color: #79c0ff; background: rgba(31,111,235,0.12); border-color: rgba(31,111,235,0.3); }
.bo-cmd-feedback-success { color: #3fb950; background: rgba(63,185,80,0.12); border-color: rgba(63,185,80,0.3); }
.bo-cmd-feedback-warn { color: #d29922; background: rgba(210,153,34,0.12); border-color: rgba(210,153,34,0.3); }
.bo-cmd-feedback-danger { color: #f85149; background: rgba(248,81,73,0.12); border-color: rgba(248,81,73,0.32); }

/* ── Category Ribbon ── */
.bo-ribbon {
  display: flex; gap: 4px; padding: 5px 8px; overflow-x: auto;
  border-bottom: 1px solid #21262d; scrollbar-width: thin;
}
.bo-ribbon::-webkit-scrollbar { height: 3px; }
.bo-ribbon::-webkit-scrollbar-thumb { background: #21262d; border-radius: 3px; }
.bo-ribbon-chip {
  display: flex; align-items: center; gap: 3px;
  background: rgba(13,17,23,0.6); border: 1px solid #21262d;
  border-radius: 999px; padding: 2px 8px; font-size: 9px;
  color: #484f58; cursor: pointer; white-space: nowrap;
  transition: all 0.15s;
}
.bo-ribbon-chip:hover { border-color: var(--cat-color); color: var(--cat-color); }
.bo-ribbon-on { border-color: var(--cat-color); color: var(--cat-color); background: color-mix(in srgb, var(--cat-color) 6%, transparent); }
.bo-ribbon-lbl { font-weight: 600; }
.bo-ribbon-cnt { font-weight: 800; font-family: 'Cascadia Code', monospace; font-size: 8px; }
.bo-ribbon-reset {
  background: none; border: 1px solid #21262d; color: #484f58;
  border-radius: 999px; padding: 2px 8px; font-size: 9px; cursor: pointer;
}
.bo-ribbon-reset:hover { color: #8b949e; border-color: #30363d; }

/* ── Tab Bar ── */
.bo-tabs {
  display: flex; border-bottom: 2px solid #21262d;
}
.bo-tab {
  flex: 1; background: none; border: none; color: #484f58;
  padding: 7px 4px; font-size: 10px; font-weight: 600;
  cursor: pointer; text-align: center; position: relative;
  transition: color 0.15s;
}
.bo-tab:hover { color: #8b949e; }
.bo-tab-active { color: #e6edf3; }
.bo-tab-active::after {
  content: ''; position: absolute; bottom: -2px; left: 16%; right: 16%;
  height: 2px; background: #58a6ff; border-radius: 2px;
}
.bo-tab-icon { margin-right: 3px; }
.bo-tab-content { overflow-y: auto; }

/* ── Structure Tab Modes ── */
.bo-struct-modes {
  display: flex; gap: 4px; padding: 6px 8px;
  border-bottom: 1px solid rgba(33,38,45,0.5);
}
.bo-struct-pill {
  background: #0d1117; border: 1px solid #21262d; color: #6e7681;
  border-radius: 999px; padding: 2px 8px; font-size: 9px; cursor: pointer;
}
.bo-struct-pill:hover { color: #c9d1d9; border-color: #30363d; }
.bo-struct-pill-on { color: #58a6ff; border-color: rgba(88,166,255,0.3); background: rgba(88,166,255,0.06); }

/* ── Container Cards ── */
.bo-card {
  border-bottom: 1px solid rgba(33,38,45,0.5);
}
.bo-card-head {
  display: flex; align-items: center; gap: 5px;
  padding: 6px 8px; cursor: pointer; user-select: none;
  transition: background 0.1s;
}
.bo-card-head:hover { background: rgba(88,166,255,0.04); }
.bo-chev {
  font-size: 9px; color: #484f58; width: 10px; text-align: center;
  flex-shrink: 0; cursor: pointer;
}
.bo-card-icon { flex-shrink: 0; display: flex; align-items: center; }
.bo-card-title-group { display: flex; align-items: center; gap: 4px; flex: 1; min-width: 0; }
.bo-card-name {
  font-size: 11px; font-weight: 700;
  font-family: 'Cascadia Code', 'JetBrains Mono', monospace;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.bo-card-type {
  font-size: 7px; color: #484f58; text-transform: uppercase;
  font-weight: 700; letter-spacing: 0.3px;
}
.bo-meta {
  font-size: 7px; padding: 0 4px; border-radius: 3px;
}
.bo-meta-org { color: #3fb950; background: rgba(63,185,80,0.08); font-style: italic; }
.bo-meta-bsl { color: #f85149; background: rgba(248,81,73,0.08); font-weight: 700; }
.bo-meta-cn { color: #58a6ff; background: rgba(88,166,255,0.08); }
.bo-card-badges { display: flex; gap: 4px; align-items: center; }
.bo-badge {
  font-size: 9px; color: #8b949e;
  font-family: 'Cascadia Code', monospace; white-space: nowrap;
}
.bo-badge small { font-size: 7px; color: #484f58; margin-left: 1px; }
.bo-card-acts { display: flex; gap: 2px; align-items: center; margin-left: auto; }
.bo-act {
  background: none; border: 1px solid transparent; color: #484f58;
  border-radius: 3px; padding: 2px; cursor: pointer; display: flex;
  align-items: center; justify-content: center; transition: all 0.12s;
}
.bo-act:hover { color: #e6edf3; border-color: #30363d; background: rgba(88,166,255,0.06); }
.bo-ln {
  font-size: 7px; color: #21262d; font-family: 'Cascadia Code', monospace;
  margin-left: 2px; flex-shrink: 0;
}
.bo-card-body { }

/* ── Part Distribution Bar ── */
.bo-dist-bar {
  display: flex; height: 2px; margin: 0 8px;
}
.bo-dist-seg { min-width: 2px; opacity: 0.6; }

/* ── Category Section ── */
.bo-cat-section { }
.bo-cat-head {
  display: flex; align-items: center; gap: 4px;
  padding: 3px 8px; cursor: pointer; user-select: none;
  font-size: 10px; transition: background 0.1s;
}
.bo-cat-head:hover { background: rgba(88,166,255,0.04); }
.bo-cat-ic { flex-shrink: 0; display: flex; align-items: center; }
.bo-cat-lbl { font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; font-size: 8px; }
.bo-cat-cnt {
  font-size: 8px; color: #484f58; background: #161b22;
  padding: 0 5px; border-radius: 8px; font-weight: 600;
}
.bo-cat-body { }

/* ── Part Row (detailed) ── */
.bo-prow {
  display: flex; align-items: center; gap: 4px;
  padding: 4px 8px 4px 18px; cursor: pointer;
  border-left: 2px solid transparent;
  transition: all 0.12s;
}
.bo-prow:hover { background: rgba(88,166,255,0.05); border-left-color: #58a6ff; }
.bo-prow-compact { padding: 2px 8px 2px 18px; }
.bo-p-ico { flex-shrink: 0; display: flex; align-items: center; }
.bo-p-name {
  font-size: 11px; font-weight: 600; color: #e6edf3;
  font-family: 'Cascadia Code', 'JetBrains Mono', monospace;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bo-p-chips { display: flex; gap: 3px; flex-wrap: wrap; align-items: center; }
.bo-expand-btn {
  background: none; border: 1px solid transparent;
  color: #484f58; cursor: pointer; font-size: 9px;
  padding: 1px 4px; border-radius: 3px;
}
.bo-expand-btn:hover { color: #58a6ff; border-color: rgba(88,166,255,0.2); }
.bo-reg-ico { font-size: 9px; font-weight: 700; margin: 0 1px; }
.bo-reg-by { color: #f85149; }
.bo-reg-out { color: #3fb950; }

/* ── Part Card (card layout) ── */
.bo-pcard {
  border-left: 2px solid transparent;
  border-bottom: 1px solid rgba(33,38,45,0.4);
  padding: 6px 8px 6px 14px; cursor: pointer;
  transition: all 0.12s;
}
.bo-pcard:hover { background: rgba(88,166,255,0.04); border-left-color: #58a6ff; }
.bo-pcard-head { display: flex; align-items: center; gap: 4px; }
.bo-pcard-meta { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 3px; }
.bo-pcard-acts { display: flex; gap: 2px; margin-top: 4px; }

/* ── Part Detail Panel ── */
.bo-part-detail {
  background: rgba(13,17,23,0.7); border: 1px solid #21262d;
  border-radius: 6px; margin: 4px 0 4px 18px; padding: 8px 10px;
}
.bo-pd-desc { font-size: 10px; color: #8b949e; line-height: 1.5; margin-bottom: 6px; }
.bo-pd-row { display: flex; align-items: flex-start; gap: 6px; margin-bottom: 4px; }
.bo-pd-k { font-size: 8px; color: #484f58; text-transform: uppercase; letter-spacing: 0.3px; min-width: 70px; flex-shrink: 0; padding-top: 2px; }
.bo-pd-v { font-size: 10px; color: #c9d1d9; display: flex; gap: 4px; flex-wrap: wrap; }
.bo-pd-tag {
  font-size: 8px; border-radius: 999px; padding: 1px 6px;
  font-family: 'Cascadia Code', monospace;
}
.bo-pd-tag-in { color: #fda4af; background: rgba(248,113,113,0.1); border: 1px solid rgba(248,113,113,0.15); }
.bo-pd-tag-out { color: #86efac; background: rgba(34,197,94,0.1); border: 1px solid rgba(34,197,94,0.15); }
.bo-pd-seq {
  margin-top: 4px; padding: 4px 6px; background: #0d1117;
  border: 1px solid #21262d; border-radius: 4px; overflow: hidden;
}
.bo-pd-seq code { font-size: 9px; color: #58a6ff; font-family: 'Cascadia Code', monospace; word-break: break-all; }
.bo-pd-actions { display: flex; gap: 4px; margin-top: 6px; }
.bo-pd-btn {
  background: #161b22; border: 1px solid #21262d; color: #8b949e;
  border-radius: 4px; padding: 2px 8px; font-size: 9px; cursor: pointer;
}
.bo-pd-btn:hover { color: #e6edf3; border-color: #58a6ff; }

/* ── Chips / Badges ── */
.bo-chip {
  font-size: 8px; padding: 0 4px; border-radius: 3px;
  white-space: nowrap; line-height: 14px;
}
.bo-chip-str { color: #d29922; background: rgba(210,153,34,0.1); border: 1px solid rgba(210,153,34,0.12); }
.bo-chip-cat { color: #8b949e; background: rgba(139,148,158,0.08); border: 1px solid rgba(139,148,158,0.1); }
.bo-chip-igem { color: #58a6ff; background: rgba(88,166,255,0.06); border: 1px solid rgba(88,166,255,0.1); font-family: 'Cascadia Code', monospace; font-size: 7px; }
.bo-chip-ind { color: #bc8cff; background: rgba(188,140,255,0.06); border: 1px solid rgba(188,140,255,0.1); }
.bo-chip-sm {
  font-size: 7px; color: #6e7681; background: rgba(33,38,45,0.6);
  border: 1px solid #21262d; border-radius: 3px;
  padding: 0 4px; white-space: nowrap;
}
.bo-chip-tu { color: #fb923c; border-color: rgba(251,146,60,0.2); }
.bo-stat-sm {
  font-size: 8px; color: #484f58;
  font-family: 'Cascadia Code', monospace; white-space: nowrap;
}
.bo-gc-low { color: #58a6ff !important; }
.bo-gc-mid { color: #3fb950 !important; }
.bo-gc-high { color: #f85149 !important; }

/* ── Sections (generic) ── */
.bo-section { margin: 0; }
.bo-section-head {
  display: flex; align-items: center; gap: 4px;
  padding: 5px 8px; cursor: pointer; user-select: none;
  font-size: 11px; color: #e6edf3;
  border-bottom: 1px solid rgba(48,54,61,0.3);
  transition: background 0.1s;
}
.bo-section-head:hover { background: rgba(88,166,255,0.04); }
.bo-sec-icon { flex-shrink: 0; display: flex; align-items: center; }
.bo-sec-label { font-weight: 600; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bo-sec-count {
  font-size: 8px; color: #484f58; background: #161b22;
  padding: 0 5px; border-radius: 8px; font-weight: 600;
}
.bo-summary-card {
  display: flex; align-items: center; gap: 6px; padding: 5px 8px 5px 16px;
  border-left: 2px solid transparent; cursor: pointer;
}
.bo-summary-card:hover { background: rgba(88,166,255,0.04); border-left-color: #58a6ff; }

/* ── TU / Cassette Cards ── */
.bo-tu-summary {
  display: flex; gap: 6px; padding: 6px 8px;
  border-bottom: 1px solid rgba(33,38,45,0.5);
}
.bo-tu-pill {
  font-size: 9px; color: #8b949e; background: rgba(33,38,45,0.5);
  border: 1px solid #21262d; border-radius: 999px; padding: 2px 8px;
}
.bo-tu-pill b { font-weight: 800; color: #e6edf3; margin-right: 2px; }
.bo-tu-pill-op { color: #22c55e; border-color: rgba(34,197,94,0.2); }
.bo-tu-group-label {
  font-size: 9px; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.5px; color: #484f58; padding: 8px 8px 3px;
}
.bo-tu-card {
  border-left: 2px solid rgba(251,146,60,0.3);
  padding: 8px 10px 8px 14px;
  border-bottom: 1px solid rgba(33,38,45,0.5); cursor: pointer;
  transition: background 0.12s;
}
.bo-tu-card:hover { background: rgba(251,146,60,0.04); }
.bo-tu-operon { border-left-color: rgba(34,197,94,0.4); }
.bo-tu-operon:hover { background: rgba(34,197,94,0.04); }
.bo-tu-head { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.bo-tu-icon { font-size: 11px; color: #fb923c; }
.bo-tu-name {
  font-size: 11px; font-weight: 700; color: #e6edf3;
  font-family: 'Cascadia Code', monospace;
}
.bo-tu-reg { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
.bo-reg-pill {
  border-radius: 999px; padding: 1px 8px; font-size: 8px;
  border: 1px solid transparent;
}
.bo-reg-in { color: #fda4af; background: rgba(248,113,113,0.08); border-color: rgba(248,113,113,0.12); }
.bo-reg-out-pill { color: #86efac; background: rgba(34,197,94,0.08); border-color: rgba(34,197,94,0.12); }
.bo-tu-pipeline {
  display: flex; align-items: center; gap: 0; margin-top: 6px;
  flex-wrap: wrap;
}
.bo-tu-pipe-part {
  display: flex; align-items: center; justify-content: center;
  width: 22px; height: 18px; border: 1px solid var(--pipe-color, #30363d);
  border-radius: 3px; cursor: pointer; transition: all 0.12s;
  background: color-mix(in srgb, var(--pipe-color) 6%, transparent);
}
.bo-tu-pipe-part:hover { background: color-mix(in srgb, var(--pipe-color) 15%, transparent); transform: scale(1.15); }
.bo-tu-pipe-arrow { color: #30363d; font-size: 8px; margin: 0 1px; }

/* ── Interaction / Regulation Tab ── */
.bo-ix-summary {
  display: flex; gap: 6px; flex-wrap: wrap; padding: 6px 8px;
  border-bottom: 1px solid rgba(33,38,45,0.5);
}
.bo-ix-badge {
  font-size: 9px; display: flex; gap: 3px; align-items: center;
}
.bo-ix-badge b { font-weight: 800; }
.bo-ix-inferred-badge { color: #d29922; }
.bo-ix-row {
  display: flex; align-items: center; gap: 4px;
  padding: 3px 8px 3px 16px; font-size: 10px;
  cursor: pointer; transition: background 0.1s;
}
.bo-ix-row:hover { background: rgba(88,166,255,0.05); }
.bo-ix-arrow { font-size: 11px; font-weight: 800; width: 18px; text-align: center; flex-shrink: 0; }
.bo-ix-src, .bo-ix-tgt {
  font-weight: 600; font-family: 'Cascadia Code', monospace; font-size: 10px; color: #e6edf3;
}
.bo-ix-type-icon { font-size: 9px; flex-shrink: 0; }
.bo-ix-inf { font-size: 9px; color: #d29922; cursor: help; }

/* ── Regulation Cards ── */
.bo-reg-card {
  padding: 6px 10px 6px 14px; cursor: pointer;
  border-left: 2px solid transparent;
  border-bottom: 1px solid rgba(33,38,45,0.4);
  transition: all 0.12s;
}
.bo-reg-card:hover { background: rgba(192,132,252,0.04); }
.bo-conn-low { border-left-color: rgba(139,148,158,0.2); }
.bo-conn-mid { border-left-color: rgba(88,166,255,0.3); }
.bo-conn-high { border-left-color: rgba(248,81,73,0.4); }
.bo-reg-head { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.bo-conn-badge {
  font-size: 8px; font-weight: 800; color: #c9d1d9;
  background: rgba(88,166,255,0.1); border: 1px solid rgba(88,166,255,0.15);
  border-radius: 999px; padding: 0 5px; min-width: 14px; text-align: center;
  font-family: 'Cascadia Code', monospace;
}
.bo-reg-flows { margin-top: 4px; display: flex; flex-direction: column; gap: 3px; }
.bo-reg-flow { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; }
.bo-flow-label { font-size: 8px; color: #484f58; min-width: 60px; }
.bo-reg-flow-in .bo-flow-label { color: #f85149; }
.bo-reg-flow-out .bo-flow-label { color: #3fb950; }
.bo-flow-tag {
  font-size: 8px; font-family: 'Cascadia Code', monospace;
  border-radius: 999px; padding: 0 6px;
  background: rgba(33,38,45,0.5); border: 1px solid #21262d;
}

/* ── Analytics Tab ── */
.bo-analytics-section {
  padding: 8px; border-bottom: 1px solid rgba(33,38,45,0.5);
}
.bo-an-title {
  font-size: 9px; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.5px; color: #6e7681; margin-bottom: 6px;
}
.bo-an-bars { display: flex; flex-direction: column; gap: 3px; }
.bo-bar-row {
  display: flex; align-items: center; gap: 6px; cursor: pointer;
}
.bo-bar-row:hover { opacity: 0.9; }
.bo-bar-label {
  font-size: 9px; color: #8b949e; min-width: 80px;
  display: flex; align-items: center; gap: 3px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bo-bar-track {
  flex: 1; height: 6px; background: #161b22;
  border-radius: 3px; overflow: hidden;
}
.bo-bar-fill {
  height: 100%; border-radius: 3px; opacity: 0.7;
  transition: width 0.3s ease;
}
.bo-bar-val {
  font-size: 8px; color: #484f58; min-width: 40px;
  text-align: right; font-family: 'Cascadia Code', monospace;
}
.bo-gc-grid { display: flex; flex-direction: column; gap: 3px; }
.bo-gc-item {
  display: flex; align-items: center; gap: 6px; cursor: pointer;
}
.bo-gc-item:hover { opacity: 0.85; }
.bo-gc-name {
  font-size: 9px; min-width: 80px; font-family: 'Cascadia Code', monospace;
  color: #8b949e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bo-gc-bar {
  flex: 1; height: 5px; background: #161b22;
  border-radius: 3px; overflow: hidden;
}
.bo-gc-fill {
  height: 100%; border-radius: 3px;
  background: currentColor; opacity: 0.5;
}
.bo-gc-val {
  font-size: 8px; font-family: 'Cascadia Code', monospace;
  min-width: 36px; text-align: right;
}
.bo-an-net-grid {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 8px;
}
.bo-an-net-item {
  text-align: center; background: rgba(13,17,23,0.5);
  border: 1px solid #21262d; border-radius: 6px; padding: 4px;
}
.bo-an-net-val {
  display: block; font-size: 14px; font-weight: 800;
  font-family: 'Cascadia Code', monospace; color: #e6edf3;
}
.bo-an-net-lbl { font-size: 7px; color: #484f58; text-transform: uppercase; letter-spacing: 0.2px; }

/* ── Inline Editor ── */
.bo-inedit {
  display: flex; gap: 4px; padding: 5px 8px 6px 18px;
  background: rgba(13,17,23,0.9); border-bottom: 1px solid rgba(33,38,45,0.6);
}
.bo-inedit-input {
  flex: 1; background: #0d1117; border: 1px solid #30363d; color: #e6edf3;
  border-radius: 4px; padding: 4px 6px; font-size: 10px; font-family: 'Cascadia Code', monospace;
  outline: none;
}
.bo-inedit-input:focus { border-color: #58a6ff; }
.bo-inedit-btn {
  background: #161b22; border: 1px solid #21262d; color: #8b949e;
  border-radius: 4px; padding: 3px 8px; font-size: 9px; cursor: pointer;
}
.bo-inedit-save { border-color: rgba(63,185,80,0.2); color: #3fb950; }
.bo-inedit-btn:hover { border-color: #58a6ff; color: #e6edf3; }

/* ── Status Bar ── */
.bo-status {
  display: flex; justify-content: space-between; align-items: center;
  padding: 3px 8px; border-top: 1px solid #21262d;
  font-size: 8px; color: #30363d;
  font-family: 'Cascadia Code', monospace;
}

/* ── Full Workbench Surface ── */
.bo-full-panel-body { padding: 0 !important; overflow: hidden !important; }
.bo-full-panel-root { height: 100%; min-height: 100%; display: flex; }
.bo-full-panel-root > .bo-full-shell { flex: 1; min-height: 0; }
.bo-full-shell {
  display: flex; flex-direction: column; height: 100%; min-height: 0;
  background: #0b0f14;
}
.bo-full-shell .bo-cmdbar { padding: 10px 14px 0; border-bottom: none; }
.bo-full-shell .bo-ribbon { padding: 8px 14px 12px; border-bottom: 1px solid #21262d; }
.bo-full-hero {
  display: flex; justify-content: space-between; gap: 18px;
  padding: 16px; border-bottom: 1px solid #21262d;
  background: linear-gradient(135deg, rgba(13,17,23,0.98) 0%, rgba(19,25,33,0.98) 55%, rgba(24,17,40,0.96) 100%);
}
.bo-full-hero-copy { max-width: 820px; }
.bo-full-kicker {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 800; letter-spacing: 0.8px;
  text-transform: uppercase; color: #8b949e;
}
.bo-full-title { margin: 6px 0 8px; font-size: 24px; color: #f0f6fc; line-height: 1.15; }
.bo-full-desc { margin: 0; font-size: 13px; line-height: 1.6; color: #8b949e; }
.bo-full-hero-metrics {
  display: grid; grid-template-columns: repeat(2, minmax(120px, 1fr)); gap: 8px;
  min-width: 280px;
}
.bo-full-hero-card {
  border: 1px solid #21262d; border-radius: 12px; padding: 12px;
  background: rgba(13,17,23,0.72); text-align: center;
}
.bo-full-hero-value {
  display: block; font-size: 22px; font-weight: 800; color: #f0f6fc;
  font-family: 'Cascadia Code', 'JetBrains Mono', monospace;
}
.bo-full-hero-label {
  display: block; margin-top: 4px; font-size: 10px; color: #8b949e;
  text-transform: uppercase; letter-spacing: 0.4px;
}
.bo-full-grid {
  flex: 1; min-height: 0; display: grid;
  grid-template-columns: 280px minmax(0, 1fr) 360px;
}
.bo-full-rail,
.bo-full-main,
.bo-full-side { min-height: 0; overflow: auto; }
.bo-full-rail {
  padding: 14px 12px; border-right: 1px solid #21262d; background: #0d1117;
}
.bo-full-main {
  padding: 14px; display: flex; flex-direction: column; gap: 12px;
}
.bo-full-side {
  padding: 14px; border-left: 1px solid #21262d; background: #0d1117;
  display: flex; flex-direction: column; gap: 12px;
}
.bo-full-rail-section { display: grid; gap: 6px; margin-bottom: 14px; }
.bo-full-rail-title {
  font-size: 10px; color: #6e7681; text-transform: uppercase;
  letter-spacing: 0.6px; font-weight: 800;
}
.bo-full-nav-btn {
  width: 100%; display: flex; align-items: flex-start; gap: 10px;
  padding: 10px; border: 1px solid #21262d; border-radius: 10px;
  background: #11161d; color: #d4d4d4; cursor: pointer; text-align: left;
  transition: border-color 0.12s, background 0.12s, transform 0.12s;
}
.bo-full-nav-btn:hover { border-color: #30363d; background: #141b22; transform: translateX(1px); }
.bo-full-nav-active { border-color: rgba(88,166,255,0.35); background: rgba(88,166,255,0.08); }
.bo-full-nav-icon {
  min-width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center;
  border-radius: 8px; background: rgba(255,255,255,0.04); color: #79c0ff;
  font-size: 11px; font-weight: 800; font-family: 'Cascadia Code', monospace;
}
.bo-full-nav-main { display: grid; gap: 2px; min-width: 0; }
.bo-full-nav-label {
  font-size: 12px; font-weight: 700; color: #f0f6fc;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bo-full-nav-meta { font-size: 11px; color: #8b949e; line-height: 1.4; }
.bo-full-section {
  border: 1px solid #21262d; border-radius: 12px; background: #11161d;
  padding: 14px; display: grid; gap: 12px;
}
.bo-full-section-top {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
.bo-full-section-kicker {
  display: inline-flex; font-size: 10px; color: #8b949e; text-transform: uppercase;
  letter-spacing: 0.7px; font-weight: 800;
}
.bo-full-section-title { margin: 5px 0 0; font-size: 21px; color: #f0f6fc; }
.bo-full-section-desc { margin: 6px 0 0; font-size: 12px; line-height: 1.6; color: #8b949e; }
.bo-full-action-strip { display: flex; gap: 6px; flex-wrap: wrap; }
.bo-full-action {
  border: 1px solid #30363d; border-radius: 999px; background: #0d1117;
  color: #c9d1d9; padding: 7px 12px; font-size: 11px; font-weight: 700; cursor: pointer;
}
.bo-full-action:hover { border-color: #58a6ff; color: #f0f6fc; }
.bo-full-ops {
  border: 1px solid #21262d; border-radius: 12px; background: #0d1117;
  padding: 14px; display: grid; gap: 12px;
}
.bo-full-op-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
.bo-full-op-title { margin: 4px 0 0; font-size: 18px; color: #f0f6fc; }
.bo-full-op-desc { margin: 6px 0 0; font-size: 12px; line-height: 1.6; color: #8b949e; max-width: 840px; }
.bo-full-op-meta { display: flex; gap: 6px; flex-wrap: wrap; }
.bo-full-op-pill {
  border: 1px solid #30363d; border-radius: 999px; padding: 4px 8px;
  background: #11161d; color: #c9d1d9; font-size: 10px; font-weight: 700;
}
.bo-full-op-suite {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px;
}
.bo-full-form-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px;
}
.bo-full-form-card {
  border: 1px solid #21262d; border-radius: 12px; background: #11161d;
  padding: 12px; display: grid; gap: 12px;
}
.bo-full-form-head { display: grid; gap: 4px; }
.bo-full-form-head strong { font-size: 15px; color: #f0f6fc; line-height: 1.2; }
.bo-full-form-head p { margin: 0; font-size: 11px; line-height: 1.5; color: #8b949e; }
.bo-full-form-fields {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
}
.bo-full-form-field { display: grid; gap: 6px; min-width: 0; }
.bo-full-form-label {
  font-size: 10px; color: #8b949e; text-transform: uppercase;
  letter-spacing: 0.5px; font-weight: 800;
}
.bo-full-form-control {
  width: 100%; border: 1px solid #30363d; border-radius: 10px; background: #0d1117;
  color: #f0f6fc; padding: 9px 10px; font-size: 12px; outline: none;
}
.bo-full-form-control:focus { border-color: #58a6ff; box-shadow: 0 0 0 1px rgba(88,166,255,0.18); }
.bo-full-form-note { font-size: 10px; color: #6e7681; line-height: 1.45; }
.bo-full-form-actions {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px;
}
.bo-full-suite-card {
  border: 1px solid #21262d; border-radius: 12px; background: #11161d;
  padding: 12px; display: grid; gap: 8px;
}
.bo-full-suite-card-success { border-color: rgba(63,185,80,0.28); background: rgba(63,185,80,0.06); }
.bo-full-suite-card-tool { border-color: rgba(34,211,238,0.24); background: rgba(34,211,238,0.05); }
.bo-full-suite-card-copy { border-color: rgba(210,153,34,0.24); background: rgba(210,153,34,0.06); }
.bo-full-suite-label {
  font-size: 10px; color: #8b949e; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 800;
}
.bo-full-suite-value {
  font-size: 17px; font-weight: 800; color: #f0f6fc; line-height: 1.2;
  font-family: 'Cascadia Code', 'JetBrains Mono', monospace;
}
.bo-full-suite-detail { font-size: 11px; color: #8b949e; line-height: 1.45; min-height: 48px; }
.bo-full-suite-btn {
  justify-self: start; border: 1px solid #30363d; border-radius: 999px; background: #0d1117;
  color: #c9d1d9; padding: 6px 10px; font-size: 11px; font-weight: 800; cursor: pointer;
}
.bo-full-suite-btn:hover { border-color: #58a6ff; color: #f0f6fc; }
.bo-full-op-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px;
}
.bo-full-op-card {
  border: 1px solid #21262d; border-radius: 12px; background: #11161d;
  padding: 12px; display: grid; gap: 10px;
}
.bo-full-op-card-title {
  font-size: 10px; color: #8b949e; text-transform: uppercase;
  letter-spacing: 0.6px; font-weight: 800;
}
.bo-full-op-btn {
  width: 100%; display: grid; gap: 3px; text-align: left;
  border: 1px solid #30363d; border-radius: 10px; background: #0d1117;
  color: #f0f6fc; padding: 10px; cursor: pointer;
  transition: border-color 0.12s, background 0.12s, transform 0.12s;
}
.bo-full-op-btn:hover { border-color: #58a6ff; background: rgba(88,166,255,0.06); transform: translateY(-1px); }
.bo-full-op-btn-primary { border-color: rgba(88,166,255,0.26); background: rgba(88,166,255,0.08); }
.bo-full-op-btn-tool { border-color: rgba(34,211,238,0.2); }
.bo-full-op-btn-copy { border-color: rgba(210,153,34,0.22); }
.bo-full-op-label { font-size: 12px; font-weight: 800; color: #f0f6fc; }
.bo-full-op-detail { font-size: 11px; color: #8b949e; line-height: 1.45; }
.bo-full-stat-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px;
}
.bo-full-stat-card {
  border: 1px solid #21262d; border-radius: 10px; padding: 10px; background: #0d1117;
  display: grid; gap: 4px;
}
.bo-full-stat-value {
  font-size: 16px; font-weight: 800; color: #f0f6fc; line-height: 1.2;
  font-family: 'Cascadia Code', 'JetBrains Mono', monospace;
}
.bo-full-stat-label {
  font-size: 10px; color: #8b949e; text-transform: uppercase; letter-spacing: 0.4px; font-weight: 800;
}
.bo-full-stat-detail { font-size: 10px; color: #6e7681; line-height: 1.45; }
.bo-full-two-col {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;
}
.bo-full-card {
  border: 1px solid #21262d; border-radius: 12px; background: #0d1117; padding: 12px;
  display: grid; gap: 10px;
}
.bo-full-card-title {
  font-size: 10px; color: #8b949e; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 800;
}
.bo-full-card-foot { font-size: 10px; color: #6e7681; }
.bo-full-chip-row { display: flex; gap: 6px; flex-wrap: wrap; }
.bo-full-chip {
  border: 1px solid #30363d; border-radius: 999px; padding: 3px 8px;
  background: rgba(88,166,255,0.08); color: #c9d1d9; font-size: 10px; font-weight: 700;
}
.bo-full-gap-list { display: grid; gap: 8px; }
.bo-full-gap-list-tight { margin-top: 4px; }
.bo-full-gap {
  border: 1px solid #21262d; border-radius: 10px; padding: 10px;
  display: grid; gap: 4px; background: #11161d;
}
.bo-full-gap strong { font-size: 12px; color: #f0f6fc; }
.bo-full-gap span { font-size: 11px; color: #8b949e; line-height: 1.5; }
.bo-full-gap-ok { border-color: rgba(63,185,80,0.24); background: rgba(63,185,80,0.05); }
.bo-full-gap-warn { border-color: rgba(210,153,34,0.26); background: rgba(210,153,34,0.06); }
.bo-full-gap-danger { border-color: rgba(248,81,73,0.28); background: rgba(248,81,73,0.07); }
.bo-full-center-tabs,
.bo-full-side-tabs { display: flex; gap: 6px; }
.bo-full-tab,
.bo-full-side-tab {
  border: 1px solid #21262d; border-radius: 999px; background: #0d1117;
  color: #8b949e; padding: 7px 12px; font-size: 11px; font-weight: 800; cursor: pointer;
}
.bo-full-tab:hover,
.bo-full-side-tab:hover { border-color: #30363d; color: #e6edf3; }
.bo-full-tab-active,
.bo-full-side-tab-active {
  border-color: rgba(88,166,255,0.35); background: rgba(88,166,255,0.08); color: #79c0ff;
}
.bo-full-center-body {
  min-height: 0; border: 1px solid #21262d; border-radius: 12px; background: #11161d; overflow: auto;
}
.bo-full-verify-shell { padding: 14px; display: grid; gap: 12px; }
.bo-full-verify-stage-list { display: grid; gap: 8px; }
.bo-full-verify-stage {
  border: 1px solid #21262d; border-radius: 10px; padding: 10px; background: #11161d;
  display: grid; gap: 4px;
}
.bo-full-verify-stage strong { font-size: 12px; color: #f0f6fc; }
.bo-full-verify-stage span { font-size: 11px; line-height: 1.45; color: #8b949e; }
.bo-full-verify-cassette-list { display: grid; gap: 10px; }
.bo-full-verify-cassette {
  width: 100%; border: 1px solid #21262d; border-radius: 12px; background: #0d1117;
  color: #f0f6fc; padding: 12px; display: grid; gap: 8px; text-align: left; cursor: pointer;
  transition: border-color 0.12s, background 0.12s, transform 0.12s;
}
.bo-full-verify-cassette:hover { border-color: #58a6ff; background: rgba(88,166,255,0.06); transform: translateY(-1px); }
.bo-full-verify-cassette-ok { border-color: rgba(63,185,80,0.26); background: rgba(63,185,80,0.05); }
.bo-full-verify-cassette-warn { border-color: rgba(210,153,34,0.24); background: rgba(210,153,34,0.06); }
.bo-full-verify-cassette-danger { border-color: rgba(248,81,73,0.26); background: rgba(248,81,73,0.07); }
.bo-full-verify-row-top {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}
.bo-full-verify-row-top strong { font-size: 13px; color: #f0f6fc; }
.bo-full-verify-row-top span { font-size: 11px; font-weight: 800; color: #c9d1d9; }
.bo-full-mini-list { display: grid; gap: 6px; }
.bo-full-mini-row {
  width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px;
  border: 1px solid #21262d; border-radius: 10px; background: #11161d; color: #d4d4d4;
  padding: 9px 10px; cursor: pointer; text-align: left;
}
.bo-full-mini-row:hover { border-color: #30363d; background: #141b22; }
.bo-full-mini-main { font-size: 12px; font-weight: 700; color: #f0f6fc; }
.bo-full-mini-detail { font-size: 11px; color: #8b949e; }
.bo-full-empty-note { font-size: 11px; color: #6e7681; line-height: 1.5; }
.bo-full-seq-meta { display: flex; gap: 8px; flex-wrap: wrap; font-size: 11px; color: #8b949e; }
.bo-workbench-sequence-host {
  min-height: 380px; border: 1px solid #21262d; border-radius: 12px; background: #11161d; overflow: auto;
}
.bo-workbench-sequence-host .bswb-root { padding: 10px; }
.bo-full-checklist { display: grid; gap: 8px; }
.bo-full-check {
  display: flex; align-items: flex-start; gap: 10px; border: 1px solid #21262d;
  border-radius: 10px; padding: 10px; background: #11161d;
}
.bo-full-check-state {
  width: 20px; height: 20px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center;
  font-size: 10px; font-weight: 800; flex-shrink: 0;
}
.bo-full-check strong { display: block; font-size: 12px; color: #f0f6fc; }
.bo-full-check span:last-child { display: block; font-size: 11px; color: #8b949e; line-height: 1.45; }
.bo-full-check-done .bo-full-check-state { background: rgba(63,185,80,0.16); color: #3fb950; }
.bo-full-check-warn .bo-full-check-state { background: rgba(210,153,34,0.16); color: #d29922; }
.bo-full-check-todo .bo-full-check-state { background: rgba(110,118,129,0.16); color: #8b949e; }
@media (max-width: 1480px) {
  .bo-full-grid { grid-template-columns: 240px minmax(0, 1fr) 320px; }
}
@media (max-width: 1200px) {
  .bo-full-grid { grid-template-columns: 1fr; }
  .bo-full-rail,
  .bo-full-side { border: none; border-top: 1px solid #21262d; }
  .bo-full-two-col { grid-template-columns: 1fr; }
  .bo-full-form-fields { grid-template-columns: 1fr; }
  .bo-full-hero { flex-direction: column; }
  .bo-full-hero-metrics { grid-template-columns: repeat(4, minmax(0, 1fr)); min-width: 0; }
}
@media (max-width: 760px) {
  .bo-full-main,
  .bo-full-rail,
  .bo-full-side { padding: 10px; }
  .bo-full-title { font-size: 18px; }
  .bo-full-hero-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bo-full-stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

/* ── Empty / Group Empty ── */
.bo-empty {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; padding: 32px 16px; text-align: center;
}
.bo-empty-helix { margin-bottom: 12px; opacity: 0.7; }
.bo-empty-title { font-size: 12px; font-weight: 700; color: #8b949e; margin-bottom: 4px; }
.bo-empty-desc { font-size: 10px; color: #484f58; line-height: 1.5; max-width: 260px; }
.bo-empty-chips {
  display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; margin-top: 10px;
}
.bo-empty-chips span {
  border: 1px solid #21262d; border-radius: 4px; padding: 2px 6px;
  font-size: 9px; color: #6e7681; background: rgba(13,17,23,0.5);
  font-family: 'Cascadia Code', monospace;
}
.bo-group-empty { padding: 12px; color: #484f58; font-size: 10px; line-height: 1.5; }
.bo-hl { background: rgba(210,153,34,0.3); color: #fff; border-radius: 2px; padding: 0 1px; }
    `;
    document.head.appendChild(style);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §13 — PUBLIC API
  ────────────────────────────────────────────────────────────────────────── */
  function init(editor, monacoNS) {
    _editor = editor;
    _monacoRef = monacoNS;

    injectStyles();

    if (_contentListener) _contentListener.dispose();
    if (_modelListener) _modelListener.dispose();

    if (!_editor) {
      updateOutline();
      return;
    }

    // Listen for content changes
    _contentListener = editor.onDidChangeModelContent(() => {
      if (_debounce) clearTimeout(_debounce);
      _debounce = setTimeout(() => {
        _lastCode = null;
        updateOutline();
      }, 400);
    });

    // Listen for model changes (file switch)
    _modelListener = editor.onDidChangeModel(() => {
      _lastCode = null;
      _filterText = '';
      updateOutline();
    });

    updateOutline();
  }

  function setSidebarContainer(container) {
    _sidebarContainer = container;
    if (_editor) {
      renderOutline(container, _editor, _monacoRef);
    } else if (_sidebarContainer) {
      // Render the panel (and Workbench) even when no editor is bound yet.
      _lastCode = null;
      updateOutline();
    }
  }

  function dispose() {
    if (_contentListener) _contentListener.dispose();
    if (_modelListener) _modelListener.dispose();
    _contentListener = null;
    _modelListener = null;
    _editor = null;
    _sidebarContainer = null;
    _workbenchContainer = null;
  }

  function forceRefresh() {
    _lastCode = null;
    updateOutline();
  }

  /* ─── Expose API ─── */
  window.BioOutline = {
    init,
    setSidebarContainer,
    mountWorkbench,
    unmountWorkbench,
    renderOutline,
    updateOutline,
    forceRefresh,
    dispose,
    injectStyles,
    parseBioStructure,
    workbenchBurdenScore,
    CATEGORIES,
    CONTAINER_DEFS,
    INTERACTION_TYPES,
  };

})();
