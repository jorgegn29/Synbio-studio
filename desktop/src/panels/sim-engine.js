/* ============================================================================
   SynBio Studio — Simulation Engine (sim-engine.js)
   
   REAL mathematical simulation of genetic circuits:
   - Parses BioScript from the editor to auto-detect genetic parts
   - Builds kinetic model (transcription → translation → degradation)
   - Gillespie SSA (stochastic) with exact τ-leaping
   - RK4 ODE solver (deterministic)
   - Real-time canvas plotting with sparklines
   - Digital twin with computed molecular concentrations
   
   Parameters from: BioNumbers (BNID), iGEM characterization data,
   Uri Alon "Introduction to Systems Biology" (2019)
   ============================================================================ */

const SimEngine = (function () {
  'use strict';
  const VERSION = 1;
  let _reporterAnchor = null;

  /* ═══════════════════════════════════════════════════════════════════════════
     §1 — KINETIC PARAMETERS DATABASE (real values from literature)
     ═══════════════════════════════════════════════════════════════════════════ */
  // Units: nM (concentrations), min⁻¹ (rates), molecules (counts)
  const PARAMS = {
    // Promoter strengths (relative transcription initiation rates, min⁻¹)
    // Source: iGEM Anderson promoter characterization, Bba_J23100 series
    promoterStrength: {
      'BBa_J23100': 1.0,    // Reference: strongest Anderson promoter
      'BBa_J23101': 0.70,
      'BBa_J23102': 0.86,
      'BBa_J23106': 0.47,
      'BBa_J23107': 0.36,
      'BBa_J23118': 0.56,
      'BBa_R0010':  0.80,   // Plac (fully induced with IPTG)
      'BBa_R0040':  0.75,   // Ptet (fully induced with aTc)
      'BBa_R0011':  0.72,   // Hybrid lac
      'pT7':        2.50,   // T7 — very strong (BL21-DE3)
      'pBAD':       0.65,   // araBAD (induced)
      'pTrc':       0.90,   // Trc hybrid
      '_default':   0.50,
    },

    // RBS translation initiation rates (relative, dimensionless)
    // Source: Salis Lab RBS Calculator v2.1 characterization
    rbsStrength: {
      'BBa_B0034': 1.0,     // Reference
      'BBa_B0032': 0.30,
      'BBa_B0031': 0.07,
      'BBa_B0030': 1.20,
      '_default':  0.50,
    },

    // Terminator read-through rates (1 - efficiency)
    // Source: iGEM Registry characterization data
    terminatorLeakage: {
      'BBa_B0010': 0.03,    // 97% efficient
      'BBa_B0012': 0.15,    // 85% efficient
      'BBa_B0015': 0.004,   // 99.6% efficient (double terminator)
      'BBa_B1002': 0.05,
      'BBa_B1006': 0.10,
      '_default':  0.05,
    },

    // Protein maturation half-lives (min)
    // Source: Balleza et al. 2009, Shaner et al. 2005
    maturationHalfLife: {
      'BBa_E0040':    30,   // GFP — ~30 min
      'sfGFP':        5.5,  // sfGFP — fast folder
      'BBa_E1010':    15,   // mRFP1
      'BBa_K592009':  15,   // mCherry
      'BBa_E0020':    25,   // eCFP
      'BBa_E0030':    20,   // eYFP
      '_default':     10,
    },

    // ─── Fundamental E. coli kinetic constants ───────────────────────────
    // Source: BioNumbers BNID, Uri Alon 2019

    // mRNA synthesis rate (transcripts/min per promoter at full activity)
    // BNID 100060: ~1-10 transcripts/min for a typical gene
    k_txn_base: 4.8,            // transcripts/min (middle estimate)

    // Translation rate (proteins/mRNA/min)
    // BNID 100059: ~15-20 aa/sec → ~900 aa/min, typical protein ~300aa → ~3 proteins/mRNA/min
    k_tln_base: 2.5,            // proteins/mRNA/min

    // mRNA degradation rate (min⁻¹)
    // BNID 104324: E. coli mRNA half-life ~3-8 min → k = ln(2)/5 ≈ 0.14
    gamma_mRNA: 0.139,          // min⁻¹ (t½ = 5 min)

    // Protein degradation rate (min⁻¹)
    // BNID 109890: Most E. coli proteins t½ > 10h in exponential phase
    // For tagged proteins (ssrA): t½ ~ 15-60 min
    gamma_protein: 0.0035,      // min⁻¹ (t½ = 198 min ≈ 3.3h, native)
    gamma_protein_tagged: 0.023,// min⁻¹ (t½ = 30 min, ssrA-tagged)

    // Cell growth dilution rate
    // E. coli doubling time ~30 min (LB, 37°C) → µ = ln(2)/30 ≈ 0.023
    mu_growth: 0.023,           // min⁻¹

    // Cell volume for molecule ↔ concentration conversion
    // BNID 100004: E. coli ~ 1 fL = 1e-15 L
    cellVolume_fL: 1.0,

    // Avogadro for nM conversion: 1 molecule in 1fL ≈ 1.66 nM
    moleculeToNM: 1.66,

    // Reporter fluorescence calibration (RFU per nM)
    fluorescencePerNM: {
      'BBa_E0040': 45.2,    // GFP
      'sfGFP':     62.8,    // sfGFP (brighter)
      'BBa_E1010': 28.5,    // mRFP1
      'BBa_K592009': 33.1,  // mCherry
      'BBa_E0020': 22.0,    // eCFP
      'BBa_E0030': 38.4,    // eYFP
      '_default':  40.0,
    },
  };

  const WATCH_TARGET_METADATA = {
    LacI: {
      label: 'LacI',
      aliases: ['laci'],
      type: 'repressor',
      halfLifeMin: 100,
      color: '#f59e0b',
      unit: 'nM',
    },
    TetR: {
      label: 'TetR',
      aliases: ['tetr'],
      type: 'repressor',
      halfLifeMin: 60,
      color: '#ef4444',
      unit: 'nM',
    },
    GFP: {
      label: 'GFP fluorescence',
      aliases: ['gfp', 'sfgfp', 'bba_e0040'],
      type: 'reporter',
      halfLifeMin: 198,
      color: '#3fb950',
      unit: 'RFU',
    },
    OD600: {
      label: 'OD600',
      aliases: ['od600'],
      type: 'growth',
      color: '#60a5fa',
      unit: 'AU',
    },
  };

  const PROMOTER_SIGNAL_LIBRARY = [
    {
      canonical: 'pLac',
      aliases: ['plac', 'bbar0010', 'placuv5', 'bbar0011'],
      regulator: 'LacI',
      regulation: 'repression',
      inducer: 'IPTG',
      promoterVerb: 'derepresses',
      downstreamVerb: 'represses',
    },
    {
      canonical: 'pTet',
      aliases: ['ptet', 'bbar0040'],
      regulator: 'TetR',
      regulation: 'repression',
      inducer: 'aTc',
      promoterVerb: 'derepresses',
      downstreamVerb: 'represses',
    },
    {
      canonical: 'pBAD',
      aliases: ['pbad', 'bbai0500'],
      regulator: 'AraC',
      regulation: 'activation',
      inducer: 'Arabinose',
      promoterVerb: 'activates',
      downstreamVerb: 'activates',
    },
    {
      canonical: 'pLux',
      aliases: ['plux'],
      regulator: 'LuxR',
      regulation: 'activation',
      inducer: 'AHL',
      promoterVerb: 'activates',
      downstreamVerb: 'activates',
    },
    {
      canonical: 'pR_lambda',
      aliases: ['prlambda', 'pr_lambda', 'prl'],
      regulator: 'CI',
      regulation: 'repression',
      inducer: null,
      promoterVerb: 'represses',
      downstreamVerb: 'represses',
    },
  ];

  const PROTEIN_ALIAS_LIBRARY = {
    laci: 'LacI',
    laci1: 'LacI',
    tetr: 'TetR',
    tetr1: 'TetR',
    arac: 'AraC',
    luxr: 'LuxR',
    luxi: 'LuxI',
    arsr: 'ArsR',
    merr: 'MerR',
    ci: 'CI',
    cl: 'CI',
    lambdaCI: 'CI',
    gfpmut3b: 'GFP',
    gfp: 'GFP',
    sfgfp: 'GFP',
    bbae0040: 'GFP',
  };

  function _normalizeBioName(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function _cleanPartToken(value) {
    return String(value || '').replace(/[;{},]/g, '').trim();
  }

  function _canonicalProteinName(value) {
    const clean = _cleanPartToken(value);
    const normalized = _normalizeBioName(clean);
    return PROTEIN_ALIAS_LIBRARY[normalized] || clean;
  }

  function _getPromoterSignalMeta(promoter) {
    const normalized = _normalizeBioName(promoter);
    return PROMOTER_SIGNAL_LIBRARY.find(meta => meta.aliases.includes(normalized)) || null;
  }

  function _looksLikePromoter(token) {
    const normalized = _normalizeBioName(token);
    return !!_getPromoterSignalMeta(token)
      || /^p[a-z0-9]/.test(normalized)
      || /^bba(r|j)/.test(normalized);
  }

  function _looksLikeRbs(token) {
    const normalized = _normalizeBioName(token);
    return /^rbs/.test(normalized) || /^bbab003/.test(normalized) || /^bcd/.test(normalized);
  }

  function _looksLikeTerminator(token) {
    const normalized = _normalizeBioName(token);
    return /^term/.test(normalized) || /^terminator/.test(normalized) || /^bbab001/.test(normalized);
  }

  function _appendCircuitPart(circuit, type, name) {
    if (!circuit || !name) return;
    const clean = _cleanPartToken(name);
    if (!clean) return;

    if (type === 'promoter' && !circuit.promoters.includes(clean)) circuit.promoters.push(clean);
    if (type === 'rbs' && !circuit.rbs.includes(clean)) circuit.rbs.push(clean);
    if (type === 'cds' && !circuit.genes.includes(clean)) circuit.genes.push(clean);
    if (type === 'terminator' && !circuit.terminators.includes(clean)) circuit.terminators.push(clean);

    circuit.allParts.push({ type, name: clean });
  }

  function _parseInducerConditions(code) {
    const declaredSignals = new Map();
    const source = String(code || '');
    const presentPattern = /when\s+inducer\("([^"]+)"\)\s*(>=|>|<=|<|==)\s*([0-9.]+)\s*([A-Za-zµμ\/_-]+)?/gi;
    const absentPattern = /absence_of\("([^"]+)"\)/gi;
    let match = null;

    while ((match = presentPattern.exec(source))) {
      const signal = _cleanPartToken(match[1]);
      declaredSignals.set(_normalizeBioName(signal), {
        signal,
        mode: 'present',
        comparator: match[2],
        threshold: Number.parseFloat(match[3]) || 0,
        unit: match[4] || '',
        declared: true,
      });
    }

    while ((match = absentPattern.exec(source))) {
      const signal = _cleanPartToken(match[1]);
      if (!declaredSignals.has(_normalizeBioName(signal))) {
        declaredSignals.set(_normalizeBioName(signal), {
          signal,
          mode: 'absent',
          comparator: 'absence_of',
          threshold: 0,
          unit: '',
          declared: true,
        });
      }
    }

    return declaredSignals;
  }

  function _parseTranscriptionUnits(code, circuit) {
    const units = [];
    const lines = String(code || '').split('\n');

    for (let index = 0; index < lines.length; index++) {
      const trimmed = lines[index].replace(/\/\/.*$/, '').trim();
      if (!trimmed || !trimmed.includes('->')) continue;

      const tokens = trimmed.split('->').map(_cleanPartToken).filter(Boolean);
      if (!tokens.length) continue;

      let promoter = null;
      let rbs = null;
      let terminator = null;
      const genes = [];

      for (const token of tokens) {
        if (!promoter && _looksLikePromoter(token)) {
          promoter = token;
          continue;
        }
        if (!rbs && _looksLikeRbs(token)) {
          rbs = token;
          continue;
        }
        if (!terminator && _looksLikeTerminator(token)) {
          terminator = token;
          continue;
        }
        genes.push(token);
      }

      if (promoter && genes.length) {
        units.push({
          id: `tu_${units.length + 1}`,
          promoter,
          rbs,
          genes,
          terminator,
          rawLine: trimmed,
          lineNumber: index + 1,
        });
      }
    }

    if (units.length) return units;

    if (circuit?.allParts?.length) {
      let current = null;
      circuit.allParts.forEach(part => {
        if (part.type === 'promoter') {
          if (current?.promoter && current.genes.length) units.push(current);
          current = {
            id: `tu_${units.length + 1}`,
            promoter: part.name,
            rbs: null,
            genes: [],
            terminator: null,
            rawLine: part.name,
            lineNumber: null,
          };
          return;
        }
        if (!current) return;
        if (part.type === 'rbs' && !current.rbs) current.rbs = part.name;
        if (part.type === 'cds') current.genes.push(part.name);
        if (part.type === 'terminator' && !current.terminator) current.terminator = part.name;
      });
      if (current?.promoter && current.genes.length) units.push(current);
    }

    if (!units.length && circuit?.promoters?.[0] && circuit?.genes?.[0]) {
      units.push({
        id: 'tu_1',
        promoter: circuit.promoters[0],
        rbs: circuit.rbs[0] || null,
        genes: [circuit.genes[0]],
        terminator: circuit.terminators[0] || null,
        rawLine: `${circuit.promoters[0]} -> ${circuit.genes[0]}`,
        lineNumber: null,
      });
    }

    return units;
  }

  function _buildExecutionBranches(network, unitId, visited = new Set()) {
    if (visited.has(unitId)) {
      const unit = network.unitIndex.get(unitId);
      return [[{
        kind: 'feedback',
        label: `${unit?.promoter || unitId} feedback loop`,
        note: 'Loop detected in the regulatory cascade.',
        statusKey: 'feedback',
      }]];
    }

    const unit = network.unitIndex.get(unitId);
    if (!unit) return [];

    const nextVisited = new Set(visited);
    nextVisited.add(unitId);

    const primaryGene = unit.producedProteins[0] || unit.genes[0] || 'Protein';
    const base = [
      {
        kind: 'promoter',
        label: unit.promoter,
        promoter: unit.promoter,
        promoterMeta: unit.promoterMeta,
        note: unit.promoterMeta
          ? `${unit.promoterMeta.regulator || 'RNAP'} controls ${unit.promoter}.`
          : 'Promoter initiates transcription of the downstream unit.',
      },
      {
        kind: 'transcription',
        label: `${primaryGene} transcription`,
        gene: primaryGene,
        note: `Transcriptional unit ${unit.promoter} produces ${primaryGene} mRNA.`,
      },
      {
        kind: 'mrna',
        label: `${primaryGene} mRNA`,
        gene: primaryGene,
        note: 'mRNA accumulates before translation.',
      },
      {
        kind: 'protein',
        label: primaryGene,
        protein: primaryGene,
        note: `${primaryGene} protein can regulate downstream promoters.`,
      },
    ];

    if (!unit.downstreamEdges.length) return [base];

    const branches = [];
    unit.downstreamEdges.forEach(edge => {
      const downstreamBranches = _buildExecutionBranches(network, edge.targetUnitId, nextVisited);
      if (!downstreamBranches.length) {
        branches.push(base.concat([{ kind: 'promoter', label: edge.targetPromoter, promoter: edge.targetPromoter, note: 'Downstream regulated promoter.' }]));
        return;
      }

      downstreamBranches.forEach(branch => {
        const bridgedBase = base.map((step, index) => {
          if (index !== base.length - 1) return step;
          return {
            ...step,
            edgeVerb: edge.verb,
            note: `${step.label} ${edge.verb} ${edge.targetPromoter}.`,
          };
        });
        branches.push(bridgedBase.concat(branch));
      });
    });

    return branches;
  }

  function _buildCallStackNetwork(code, circuit) {
    const declaredSignals = _parseInducerConditions(code);
    const units = _parseTranscriptionUnits(code, circuit).map(unit => {
      const promoterMeta = _getPromoterSignalMeta(unit.promoter);
      const inducerState = promoterMeta?.inducer
        ? declaredSignals.get(_normalizeBioName(promoterMeta.inducer)) || {
            signal: promoterMeta.inducer,
            mode: 'inferred',
            comparator: null,
            threshold: null,
            unit: '',
            declared: false,
          }
        : null;
      const producedProteins = unit.genes.map(_canonicalProteinName);
      return {
        ...unit,
        promoterMeta,
        inducerState,
        producedProteins,
        downstreamEdges: [],
      };
    });

    const unitIndex = new Map(units.map(unit => [unit.id, unit]));
    units.forEach(unit => {
      unit.producedProteins.forEach(protein => {
        units.forEach(candidate => {
          if (candidate.id === unit.id || !candidate.promoterMeta?.regulator) return;
          if (_normalizeBioName(candidate.promoterMeta.regulator) !== _normalizeBioName(protein)) return;
          unit.downstreamEdges.push({
            protein,
            targetUnitId: candidate.id,
            targetPromoter: candidate.promoter,
            verb: candidate.promoterMeta.downstreamVerb || (candidate.promoterMeta.regulation === 'activation' ? 'activates' : 'represses'),
          });
        });
      });
    });

    const traces = [];
    units.forEach(unit => {
      const prelude = [];
      if (unit.inducerState?.signal) {
        prelude.push({
          kind: 'signal',
          label: unit.inducerState.signal,
          signal: unit.inducerState.signal,
          edgeVerb: 'binds to',
          note: unit.inducerState.declared
            ? `${unit.inducerState.signal} is declared in the BioScript conditions.`
            : `${unit.inducerState.signal} is inferred from promoter biology.`,
        });
      }
      if (unit.promoterMeta?.regulator) {
        prelude.push({
          kind: 'regulator',
          label: unit.promoterMeta.regulator,
          protein: unit.promoterMeta.regulator,
          edgeVerb: unit.promoterMeta.promoterVerb || 'controls',
          note: `${unit.promoterMeta.regulator} ${unit.promoterMeta.regulation === 'activation' ? 'activates' : 'represses'} ${unit.promoter}.`,
        });
      }

      const branches = _buildExecutionBranches({ units, unitIndex }, unit.id);
      branches.forEach((branch, index) => {
        const steps = prelude.concat(branch).map((step, stepIndex, allSteps) => ({
          ...step,
          edgeVerb: step.edgeVerb || (stepIndex < allSteps.length - 1 ? 'drives' : null),
        }));
        traces.push({
          id: `${unit.id}_trace_${index + 1}`,
          title: `${unit.promoter} cascade`,
          sourceUnitId: unit.id,
          labels: steps.map(step => step.label),
          path: steps.map((step, stepIndex) => stepIndex < steps.length - 1
            ? `${step.label} ${step.edgeVerb || 'drives'}`
            : step.label).join(' -> '),
          steps,
        });
      });
    });

    return {
      declaredSignals,
      units,
      unitIndex,
      traces,
    };
  }

  function _getProteinSignalValue(name, snapshot, concentrations, model) {
    const normalized = _normalizeBioName(name);
    if (normalized === 'laci') return snapshot?.values?.LacI?.displayValue ?? null;
    if (normalized === 'tetr') return snapshot?.values?.TetR?.displayValue ?? null;
    if (normalized === _normalizeBioName(model?.gene)) return concentrations?.protein_nM ?? null;
    return null;
  }

  function _evaluateCallStack(network, liveWatchSnapshot, concentrations, model) {
    if (!network?.traces?.length) return { traces: [], summary: 'No causal cascade detected.' };

    const traces = network.traces.map(trace => {
      let currentPromoterState = 'unknown';
      const evaluatedSteps = trace.steps.map(step => {
        let status = 'predicted';
        let statusKey = 'predicted';
        let detail = step.note || '';

        if (step.kind === 'signal') {
          const declared = network.declaredSignals.get(_normalizeBioName(step.signal));
          status = declared?.mode === 'absent' ? 'absent' : (declared?.declared ? 'active' : 'inferred');
          statusKey = status;
          detail = declared?.declared
            ? `${declared.signal} condition detected in BioScript.`
            : `${step.signal} inferred from promoter-response metadata.`;
        } else if (step.kind === 'regulator') {
          const proteinValue = _getProteinSignalValue(step.protein, liveWatchSnapshot, concentrations, model);
          if (proteinValue != null) {
            status = proteinValue >= 50 ? 'high' : 'low';
            statusKey = proteinValue >= 50 ? 'active' : 'low';
            detail = `${step.protein} = ${proteinValue.toFixed(1)} nM in current snapshot.`;
          } else {
            status = 'inferred';
            statusKey = 'inferred';
          }
        } else if (step.kind === 'promoter') {
          const meta = step.promoterMeta || _getPromoterSignalMeta(step.promoter);
          const regulatorValue = meta?.regulator ? _getProteinSignalValue(meta.regulator, liveWatchSnapshot, concentrations, model) : null;
          const signalState = meta?.inducer ? network.declaredSignals.get(_normalizeBioName(meta.inducer)) : null;

          if (!meta) {
            currentPromoterState = 'constitutive';
          } else if (meta.regulation === 'repression') {
            currentPromoterState = signalState?.mode === 'present'
              ? 'derepressed'
              : (regulatorValue != null && regulatorValue >= 50 ? 'repressed' : 'open');
          } else {
            currentPromoterState = signalState?.mode === 'present' || (regulatorValue != null && regulatorValue >= 50)
              ? 'active'
              : 'primed';
          }

          status = currentPromoterState;
          statusKey = currentPromoterState === 'repressed' ? 'repressed' : (currentPromoterState === 'active' || currentPromoterState === 'derepressed' || currentPromoterState === 'open' ? 'active' : 'inferred');
          detail = `${step.promoter} is ${currentPromoterState} at the current debug point.`;
        } else if (step.kind === 'transcription') {
          status = currentPromoterState === 'repressed' ? 'suppressed' : 'flowing';
          statusKey = currentPromoterState === 'repressed' ? 'repressed' : 'active';
          detail = currentPromoterState === 'repressed'
            ? 'Transcription is limited by upstream regulation.'
            : 'Transcription is causally enabled by the upstream promoter state.';
        } else if (step.kind === 'mrna') {
          status = concentrations?.mRNA_nM >= 10 ? 'accumulating' : 'predicted';
          statusKey = concentrations?.mRNA_nM >= 10 ? 'active' : 'predicted';
          detail = concentrations?.mRNA_nM != null
            ? `mRNA pool = ${concentrations.mRNA_nM.toFixed(2)} nM.`
            : detail;
        } else if (step.kind === 'protein') {
          const proteinValue = _getProteinSignalValue(step.protein, liveWatchSnapshot, concentrations, model);
          if (proteinValue != null) {
            status = proteinValue >= 50 ? 'active' : 'building';
            statusKey = proteinValue >= 50 ? 'active' : 'low';
            detail = `${step.protein} = ${proteinValue.toFixed(1)} nM.`;
          }
        } else if (step.kind === 'feedback') {
          status = 'feedback';
          statusKey = 'feedback';
        }

        return {
          ...step,
          status,
          statusKey: step.statusKey || statusKey,
          detail,
        };
      });

      const activeSteps = evaluatedSteps.filter(step => step.statusKey === 'active').length;
      return {
        ...trace,
        steps: evaluatedSteps,
        activityScore: activeSteps,
        summary: evaluatedSteps.map((step, index) => index < evaluatedSteps.length - 1
          ? `${step.label} ${step.edgeVerb || 'drives'}`
          : step.label).join(' -> '),
      };
    }).sort((left, right) => right.activityScore - left.activityScore);

    return {
      traces,
      summary: `${traces.length} causal trace${traces.length === 1 ? '' : 's'} detected.`,
    };
  }

  const _twinWatchSubscribers = new Set();

  /* ═══════════════════════════════════════════════════════════════════════════
     §2 — BIOSCRIPT PARSER: Extract genetic parts from editor code
     ═══════════════════════════════════════════════════════════════════════════ */
  function parseCircuit(code) {
    if (!code || typeof code !== 'string') return null;

    const circuit = {
      name: 'Unknown',
      promoters: [],
      rbs: [],
      genes: [],       // CDS
      terminators: [],
      organism: 'E_coli',
      biosafety: 'BSL-1',
      allParts: [],     // ordered list of all parts
    };

    // Extract circuit name
    const nameMatch = code.match(/circuit\s+(\w+)/i);
    if (nameMatch) circuit.name = nameMatch[1];

    // Extract organism
    const orgMatch = code.match(/organism\s*:\s*(\S+)/i);
    if (orgMatch) circuit.organism = orgMatch[1];

    // Extract biosafety
    const bslMatch = code.match(/biosafety\s*:\s*(BSL-\d)/i);
    if (bslMatch) circuit.biosafety = bslMatch[1];

    // Extract parts by type
    const lines = code.split('\n');
    for (const line of lines) {
      const trimmed = line.replace(/\/\/.*$/, '').trim();
      if (!trimmed) continue;

      // promoter: BBa_J23100
      let m = trimmed.match(/^promoter\s*:\s*(\S+)/i);
      if (m) { _appendCircuitPart(circuit, 'promoter', m[1]); continue; }

      // rbs: BBa_B0034
      m = trimmed.match(/^rbs\s*:\s*(\S+)/i);
      if (m) { _appendCircuitPart(circuit, 'rbs', m[1]); continue; }

      // gene: BBa_E0040   or   cds: ...   or   reporter: ...
      m = trimmed.match(/^(?:gene|cds|reporter|coding)\s*:\s*(\S+)/i);
      if (m) { _appendCircuitPart(circuit, 'cds', m[1]); continue; }

      // terminator: BBa_B0015
      m = trimmed.match(/^terminator\s*:\s*(\S+)/i);
      if (m) { _appendCircuitPart(circuit, 'terminator', m[1]); continue; }

      if (trimmed.includes('->')) {
        trimmed.split('->').map(_cleanPartToken).filter(Boolean).forEach(token => {
          if (_looksLikePromoter(token)) _appendCircuitPart(circuit, 'promoter', token);
          else if (_looksLikeRbs(token)) _appendCircuitPart(circuit, 'rbs', token);
          else if (_looksLikeTerminator(token)) _appendCircuitPart(circuit, 'terminator', token);
          else _appendCircuitPart(circuit, 'cds', token);
        });
      }
    }

    // If nothing parsed, return null
    if (circuit.allParts.length === 0) return null;
    return circuit;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §3 — MODEL BUILDER: Circuit → Kinetic parameters
     ═══════════════════════════════════════════════════════════════════════════ */
  function buildModel(circuit) {
    if (!circuit) return null;

    const P = PARAMS;
    const prom = circuit.promoters[0] || '_default';
    const rbs  = circuit.rbs[0] || '_default';
    const term = circuit.terminators[0] || '_default';
    const gene = circuit.genes[0] || '_default';

    // Transcription rate: base × promoter strength
    const alpha_prom = P.promoterStrength[prom] || P.promoterStrength['_default'];
    const k_txn = P.k_txn_base * alpha_prom;

    // Translation rate: base × RBS strength
    const alpha_rbs = P.rbsStrength[rbs] || P.rbsStrength['_default'];
    const k_tln = P.k_tln_base * alpha_rbs;

    // Terminator efficiency affects read-through (leakage adds noise)
    const leakage = P.terminatorLeakage[term] || P.terminatorLeakage['_default'];

    // mRNA degradation (includes dilution)
    const d_mRNA = P.gamma_mRNA + P.mu_growth;

    // Protein degradation (includes dilution)
    const d_protein = P.gamma_protein + P.mu_growth;

    // Maturation time for fluorescent reporters
    const t_mat = P.maturationHalfLife[gene] || P.maturationHalfLife['_default'];
    const k_mat = Math.log(2) / t_mat;  // maturation rate

    // Steady-state analytical solutions (for reference)
    // mRNA_ss = k_txn / d_mRNA
    // protein_ss = (k_txn * k_tln) / (d_mRNA * d_protein)
    const mRNA_ss = k_txn / d_mRNA;
    const protein_ss = (k_txn * k_tln) / (d_mRNA * d_protein);
    const protein_ss_nM = protein_ss * P.moleculeToNM;

    // Fluorescence. A reporter anchor replaces the heuristic RFU-per-nM scale
    // with a value derived from an absolute calibration (MEFL per nM).
    const anchorApplies = (geneName) => _reporterAnchor
      && (!_reporterAnchor.gene || String(_reporterAnchor.gene).toLowerCase() === String(geneName || '').toLowerCase());
    const flPerNM = anchorApplies(gene)
      ? _reporterAnchor.fluorescencePerNM
      : (P.fluorescencePerNM[gene] || P.fluorescencePerNM['_default']);
    const expressionShares = Math.max(1, circuit.genes.length || 1);

    const watchTargets = Object.entries(WATCH_TARGET_METADATA).map(([id, meta]) => {
      if (id === 'OD600') {
        return {
          id,
          label: meta.label,
          type: meta.type,
          unit: meta.unit,
          color: meta.color,
          present: true,
        };
      }

      const matchedGene = circuit.genes.find(g => {
        const lower = String(g).toLowerCase();
        return meta.aliases.some(alias => lower.includes(alias));
      });
      const present = !!matchedGene;
      const geneName = matchedGene || id;
      const proteinHalfLife = meta.halfLifeMin || 198;
      const dProteinSpecific = Math.log(2) / proteinHalfLife + P.mu_growth;
      const kMatSpecific = meta.type === 'reporter'
        ? Math.log(2) / (P.maturationHalfLife[matchedGene] || P.maturationHalfLife[geneName] || P.maturationHalfLife._default)
        : 0;
      const expressionShare = present ? 1 / expressionShares : 0;
      return {
        id,
        label: meta.label,
        geneName,
        type: meta.type,
        unit: meta.type === 'reporter' && anchorApplies(geneName) ? _reporterAnchor.unit : meta.unit,
        color: meta.color,
        present,
        expressionShare,
        k_txn: k_txn * expressionShare,
        k_tln: k_tln * expressionShare,
        d_mRNA,
        d_protein: dProteinSpecific,
        k_mat: kMatSpecific,
        flPerNM: meta.type === 'reporter'
          ? (anchorApplies(geneName) ? _reporterAnchor.fluorescencePerNM : (P.fluorescencePerNM[matchedGene] || P.fluorescencePerNM[geneName] || flPerNM))
          : 0,
      };
    });

    return {
      // Rates
      k_txn,        // mRNA production (molecules/min)
      k_tln,        // protein production per mRNA (molecules/mRNA/min)
      d_mRNA,       // mRNA degradation + dilution (min⁻¹)
      d_protein,    // protein degradation + dilution (min⁻¹)
      k_mat,        // fluorescent protein maturation (min⁻¹)
      leakage,      // terminator read-through
      mu: P.mu_growth,

      // Reporter info
      gene,
      flPerNM,
      fluorescenceUnit: anchorApplies(gene) ? _reporterAnchor.unit : 'RFU',

      // Steady state
      mRNA_ss,
      protein_ss,
      protein_ss_nM,

      // Conversion
      molToNM: P.moleculeToNM,

      // Circuit info
      circuit,
      watchTargets,
    };
  }

  function _solveWatchTrajectory(target, tMax, dt, muGrowth) {
    const steps = Math.ceil(tMax / dt);
    const data = [];

    if (target.type === 'growth') {
      const od0 = 0.05;
      const carryingCapacity = 6.0;
      const muPerHour = muGrowth * 60;
      for (let i = 0; i <= steps; i++) {
        const t = i * dt;
        const hours = t / 60;
        const od600 = carryingCapacity / (1 + ((carryingCapacity - od0) / od0) * Math.exp(-muPerHour * hours));
        data.push({ t, value: od600, displayValue: od600, unit: target.unit });
      }
      return data;
    }

    let state = [0, 0, 0];
    for (let i = 0; i <= steps; i++) {
      const t = i * dt;
      const totalProtein = state[1] + state[2];
      const proteinNM = totalProtein * PARAMS.moleculeToNM;
      const matureNM = state[2] * PARAMS.moleculeToNM;
      const value = target.type === 'reporter' ? matureNM * target.flPerNM : proteinNM;
      data.push({
        t,
        value,
        displayValue: target.type === 'reporter' ? matureNM : proteinNM,
        protein_nM: proteinNM,
        mature_nM: matureNM,
        molecules: totalProtein,
        unit: target.unit,
      });

      const dydt = current => {
        const [mRNA, proteinImmature, proteinMature] = current;
        const dm = target.k_txn - target.d_mRNA * mRNA;
        const dpImm = target.k_tln * mRNA - (target.d_protein + target.k_mat) * proteinImmature;
        const dpMat = target.k_mat * proteinImmature - target.d_protein * proteinMature;
        return [dm, dpImm, dpMat];
      };
      const k1 = dydt(state);
      const y1 = state.map((v, index) => v + 0.5 * dt * k1[index]);
      const k2 = dydt(y1);
      const y2 = state.map((v, index) => v + 0.5 * dt * k2[index]);
      const k3 = dydt(y2);
      const y3 = state.map((v, index) => v + dt * k3[index]);
      const k4 = dydt(y3);
      state = state.map((v, index) => Math.max(0, v + (dt / 6) * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index])));
    }

    return data;
  }

  function buildWatchSeries(model, tMax, dt) {
    const series = {};
    for (const target of model.watchTargets || []) {
      series[target.id] = _solveWatchTrajectory(target, tMax, dt, model.mu);
    }
    return series;
  }

  function getLiveWatchSnapshot(model, watchSeries, index, simTimeMinutes) {
    const snapshot = {
      tMinutes: simTimeMinutes,
      tHours: simTimeMinutes / 60,
      values: {},
    };

    for (const target of model.watchTargets || []) {
      const series = watchSeries?.[target.id] || [];
      const point = series[Math.min(index, Math.max(0, series.length - 1))] || null;
      snapshot.values[target.id] = {
        id: target.id,
        label: target.label,
        type: target.type,
        present: target.present,
        color: target.color,
        unit: target.unit,
        rawValue: point ? point.value : 0,
        displayValue: point ? point.displayValue : 0,
        protein_nM: point ? (point.protein_nM || 0) : 0,
        mature_nM: point ? (point.mature_nM || 0) : 0,
        molecules: point ? (point.molecules || 0) : 0,
      };
    }

    return snapshot;
  }

  function _emitTwinWatch(snapshot) {
    _twinWatchSubscribers.forEach(listener => {
      try { listener(snapshot); } catch (_) {}
    });
  }

  function subscribeTwinWatch(listener) {
    if (typeof listener !== 'function') return () => {};
    _twinWatchSubscribers.add(listener);
    if (_twinState.liveWatchSnapshot) listener(_twinState.liveWatchSnapshot);
    return () => _twinWatchSubscribers.delete(listener);
  }

  const DEBUG_REACTION_SCHEMAS = {
    ode: [
      { id: 'transcription', name: 'Transcription', reactants: {}, products: { mRNA: 1 }, description: 'RNA polymerase synthesizes a new mRNA transcript from the promoter.' },
      { id: 'mRNA_decay', name: 'mRNA degradation', reactants: { mRNA: 1 }, products: {}, description: 'mRNA is removed by RNases and dilution during growth.' },
      { id: 'translation', name: 'Translation', reactants: { mRNA: 1 }, products: { mRNA: 1, protein_immature: 1 }, description: 'A ribosome uses an mRNA molecule to produce a new immature protein.' },
      { id: 'maturation', name: 'Protein maturation', reactants: { protein_immature: 1 }, products: { protein_mature: 1 }, description: 'The reporter folds into a mature fluorescent protein.' },
      { id: 'protein_decay', name: 'Immature protein degradation', reactants: { protein_immature: 1 }, products: {}, description: 'Immature protein is lost by degradation or dilution.' },
      { id: 'mature_decay', name: 'Mature protein degradation', reactants: { protein_mature: 1 }, products: {}, description: 'Mature fluorescent protein is lost by degradation or dilution.' },
    ],
    ssa: [
      { id: 'transcription', name: 'Transcription', reactants: {}, products: { mRNA: 1 }, description: 'A transcription event produces one mRNA molecule.' },
      { id: 'mRNA_decay', name: 'mRNA degradation', reactants: { mRNA: 1 }, products: {}, description: 'A single mRNA molecule is degraded.' },
      { id: 'translation', name: 'Translation', reactants: { mRNA: 1 }, products: { mRNA: 1, protein: 1 }, description: 'One translation event produces a protein while keeping the mRNA.' },
      { id: 'protein_decay', name: 'Protein degradation', reactants: { protein: 1 }, products: {}, description: 'A single protein molecule is removed.' },
    ],
  };

  function _cloneSpeciesMap(species) {
    return Object.fromEntries(Object.entries(species || {}).map(([key, value]) => [key, value]));
  }

  function _buildOdeReactionSnapshot(model, point) {
    const immatureProtein = Math.max(0, (point.protein || 0) - (point.proteinMature || 0));
    const matureProtein = Math.max(0, point.proteinMature || 0);
    const rates = {
      transcription: model.k_txn,
      mRNA_decay: model.d_mRNA * Math.max(0, point.mRNA || 0),
      translation: model.k_tln * Math.max(0, point.mRNA || 0),
      maturation: model.k_mat * immatureProtein,
      protein_decay: model.d_protein * immatureProtein,
      mature_decay: model.d_protein * matureProtein,
    };

    return DEBUG_REACTION_SCHEMAS.ode.map(schema => ({
      ...schema,
      reactants: _cloneSpeciesMap(schema.reactants),
      products: _cloneSpeciesMap(schema.products),
      rate: rates[schema.id] || 0,
    })).sort((left, right) => right.rate - left.rate);
  }

  function _buildSsaReactionSnapshot(model, point, lastEvent) {
    const rates = {
      transcription: model.k_txn,
      mRNA_decay: model.d_mRNA * Math.max(0, point.mRNA || 0),
      translation: model.k_tln * Math.max(0, point.mRNA || 0),
      protein_decay: model.d_protein * Math.max(0, point.protein || 0),
    };

    return DEBUG_REACTION_SCHEMAS.ssa.map(schema => ({
      ...schema,
      reactants: _cloneSpeciesMap(schema.reactants),
      products: _cloneSpeciesMap(schema.products),
      rate: rates[schema.id] || 0,
      fired: !!lastEvent && lastEvent.reactionId === schema.id,
      eventTime: lastEvent && lastEvent.reactionId === schema.id ? lastEvent.t : null,
    })).sort((left, right) => right.rate - left.rate);
  }

  function _normalizeDebugPoint(mode, model, point) {
    const mRNA = Math.max(0, point.mRNA || 0);
    const totalProtein = Math.max(0, point.protein || 0);
    const matureProtein = mode === 'ode' ? Math.max(0, point.proteinMature || 0) : null;
    const immatureProtein = mode === 'ode' ? Math.max(0, totalProtein - matureProtein) : null;

    return {
      mRNA,
      totalProtein,
      matureProtein,
      immatureProtein,
      mRNA_nM: point.mRNA_nM != null ? point.mRNA_nM : mRNA * model.molToNM,
      protein_nM: point.protein_nM != null ? point.protein_nM : totalProtein * model.molToNM,
      mature_nM: point.mature_nM != null ? point.mature_nM : (matureProtein != null ? matureProtein * model.molToNM : null),
      fluorescence: point.fluorescence != null ? point.fluorescence : totalProtein * model.molToNM * model.flPerNM,
    };
  }

  function _getTimelineProteinNM(model, point) {
    if (!point) return 0;
    if (Number.isFinite(point.protein_nM)) return Math.max(0, point.protein_nM);
    return Math.max(0, Number(point.protein || 0) * model.molToNM);
  }

  function _findProteinTargetCrossing(model, timeline, targetProteinNM) {
    if (!Array.isArray(timeline) || !Number.isFinite(targetProteinNM) || targetProteinNM <= 0) return null;
    const hit = timeline.find(point => _getTimelineProteinNM(model, point) >= targetProteinNM);
    return hit ? Number(hit.t || 0) : null;
  }

  function _classifyDebugBottleneck(session, concentrations, reactions, callStack, targetProteinNM, finalProteinNM) {
    const model = session.model;
    const rateById = Object.fromEntries((reactions || []).map(reaction => [reaction.id, Number(reaction.rate || 0)]));
    const repressedStep = (callStack?.traces || [])
      .flatMap(trace => trace.steps || [])
      .find(step => step.statusKey === 'repressed');
    const proteinLossRate = (rateById.protein_decay || 0) + (rateById.mature_decay || 0);
    const translationRate = rateById.translation || 0;
    const transcriptionRate = rateById.transcription || 0;
    const mRNADecayRate = rateById.mRNA_decay || 0;
    const maturationRate = rateById.maturation || 0;
    const proteinNM = Number(concentrations.protein_nM || 0);
    const matureNM = Number(concentrations.mature_nM || 0);
    const mRNANM = Number(concentrations.mRNA_nM || 0);
    const isBelowTarget = proteinNM < targetProteinNM;

    if (repressedStep && isBelowTarget) {
      return {
        key: 'regulation',
        label: 'Regulacion upstream',
        parameterKey: 'k_txn',
        statement: `${repressedStep.label} mantiene reprimida la cascada y limita la transcripcion antes de que la proteina pueda subir.`,
        evidence: repressedStep.detail || 'El call stack contiene un promotor reprimido en el punto actual.',
      };
    }

    if (isBelowTarget && session.mode === 'ode' && proteinNM > 0 && matureNM / Math.max(proteinNM, 1e-9) < 0.35 && maturationRate < translationRate * 0.55) {
      return {
        key: 'maturation',
        label: 'Maduracion de proteina',
        parameterKey: 'k_mat',
        statement: 'La proteina total se produce, pero la fraccion madura queda retrasada; el reporter no refleja todavia la salida esperada.',
        evidence: `Proteina madura ${(matureNM).toFixed(1)} nM frente a total ${proteinNM.toFixed(1)} nM; maduracion ${maturationRate.toFixed(3)} min^-1.`,
      };
    }

    if (isBelowTarget && (mRNANM < 5 || transcriptionRate <= mRNADecayRate * 1.15) && finalProteinNM < targetProteinNM) {
      return {
        key: 'transcription',
        label: 'Transcripcion insuficiente',
        parameterKey: 'k_txn',
        statement: 'La proteina no sube porque entra poco mRNA al sistema o el mRNA se elimina casi al mismo ritmo que se produce.',
        evidence: `mRNA ${mRNANM.toFixed(2)} nM; transcripcion ${transcriptionRate.toFixed(3)} vs degradacion mRNA ${mRNADecayRate.toFixed(3)} min^-1.`,
      };
    }

    if (isBelowTarget && mRNANM >= 5 && translationRate <= proteinLossRate * 1.2 && finalProteinNM < targetProteinNM) {
      return {
        key: 'translation',
        label: 'Traduccion / RBS',
        parameterKey: 'k_tln',
        statement: 'El mRNA esta presente, pero no se convierte en proteina con suficiente velocidad para alcanzar el target.',
        evidence: `Traduccion ${translationRate.toFixed(3)} frente a perdida de proteina ${proteinLossRate.toFixed(3)} min^-1.`,
      };
    }

    if (isBelowTarget && proteinLossRate >= translationRate * 0.8 && finalProteinNM < targetProteinNM) {
      return {
        key: 'protein-loss',
        label: 'Degradacion / dilucion',
        parameterKey: 'd_protein',
        statement: 'La salida se frena porque la proteina se pierde por degradacion o dilucion casi tan rapido como se genera.',
        evidence: `Perdida ${proteinLossRate.toFixed(3)} frente a produccion ${translationRate.toFixed(3)} min^-1.`,
      };
    }

    if (isBelowTarget && model.protein_ss_nM < targetProteinNM) {
      return {
        key: 'capacity',
        label: 'Capacidad del diseño',
        parameterKey: 'k_txn',
        statement: 'Incluso en estado estacionario, el modelo predice una meseta por debajo del target; el fallo es de capacidad, no solo de tiempo.',
        evidence: `Estado estacionario esperado ${model.protein_ss_nM.toFixed(1)} nM frente a target ${targetProteinNM.toFixed(1)} nM.`,
      };
    }

    if (isBelowTarget) {
      return {
        key: 'response-delay',
        label: 'Respuesta lenta',
        parameterKey: 'k_txn',
        statement: 'El circuito apunta al target, pero el punto actual esta antes del cruce; el fallo visible es latencia de respuesta.',
        evidence: `Proteina actual ${proteinNM.toFixed(1)} nM; final previsto ${finalProteinNM.toFixed(1)} nM.`,
      };
    }

    return {
      key: 'target-met',
      label: 'Target alcanzado',
      parameterKey: 'k_txn',
      statement: 'La proteina esta por encima del target en el punto actual; el debugger debe usarse ahora para vigilar dominancia de reacciones y robustez.',
      evidence: `Proteina actual ${proteinNM.toFixed(1)} nM frente a target ${targetProteinNM.toFixed(1)} nM.`,
    };
  }

  function _debugParameterEvidence(model, parameterKey) {
    const catalog = {
      k_txn: {
        label: 'Promoter / k_txn',
        value: model.k_txn,
        unit: 'min^-1',
        statement: 'Controla cuantas transcripciones entran al circuito; si es bajo, todo el resto de la cascada queda sin sustrato.',
      },
      k_tln: {
        label: 'RBS / k_tln',
        value: model.k_tln,
        unit: 'proteinas/mRNA/min',
        statement: 'Controla cuanta proteina sale por cada mRNA; explica fallos donde hay mRNA pero la proteina no despega.',
      },
      d_mRNA: {
        label: 'mRNA decay',
        value: model.d_mRNA,
        unit: 'min^-1',
        statement: 'Reduce el pool de mRNA disponible para traduccion y puede borrar la senal antes de que produzca proteina.',
      },
      d_protein: {
        label: 'Protein decay / dilution',
        value: model.d_protein,
        unit: 'min^-1',
        statement: 'Marca la perdida de proteina por degradacion y crecimiento; si compite con produccion, el target cae.',
      },
      k_mat: {
        label: 'Maturation / k_mat',
        value: model.k_mat,
        unit: 'min^-1',
        statement: 'Explica reporters que producen proteina pero tardan en mostrar fluorescencia madura.',
      },
    };
    return catalog[parameterKey] || catalog.k_txn;
  }

  function _buildDebugFailureDiagnosis(session, concentrations, reactions, callStack) {
    const model = session.model;
    const targetProteinNM = Math.max(1, Number(session.targetProteinNM || 500));
    const currentProteinNM = Number(concentrations.protein_nM || 0);
    const finalPoint = session.timeline[session.timeline.length - 1] || null;
    const finalProteinNM = _getTimelineProteinNM(model, finalPoint);
    const targetCrossingMin = _findProteinTargetCrossing(model, session.timeline, targetProteinNM);
    const reachedNow = currentProteinNM >= targetProteinNM;
    const reachedByEnd = targetCrossingMin != null;
    const bottleneck = _classifyDebugBottleneck(session, concentrations, reactions, callStack, targetProteinNM, finalProteinNM);
    const parameter = _debugParameterEvidence(model, bottleneck.parameterKey);
    const dominantReaction = reactions?.[0] || null;
    const sensitivity = sensitivityAnalysis(model).sort((left, right) => right.sensitivity - left.sensitivity);
    const topSensitivity = sensitivity.find(item => item.param === parameter.label) || sensitivity[0] || null;
    const status = reachedNow ? 'pass' : (reachedByEnd ? 'warning' : 'fail');
    const headline = reachedNow
      ? `La proteina ya supera el target: ${currentProteinNM.toFixed(1)} / ${targetProteinNM.toFixed(1)} nM.`
      : reachedByEnd
        ? `La proteina no sube todavia porque la respuesta es lenta; cruza el target a ${targetCrossingMin.toFixed(1)} min.`
        : `La proteina no llega al target: ${bottleneck.statement}`;
    const dominantStatement = dominantReaction
      ? `${dominantReaction.name} domina ahora con ${Number(dominantReaction.rate || 0).toFixed(3)} min^-1; ${dominantReaction.description}`
      : 'No hay reaccion dominante detectable en este punto.';

    const nextActions = [];
    if (bottleneck.key === 'regulation') {
      nextActions.push('Revisa en el modelo la condicion de inductor/regulador que mantiene el promotor cerrado.');
      nextActions.push('Compara una variante in silico con el promotor desreprimido antes de cambiar arquitectura.');
    } else if (bottleneck.key === 'transcription' || bottleneck.key === 'capacity') {
      nextActions.push('Prueba una escala de promotor mayor en simulacion y mira si el steady-state supera el target.');
      nextActions.push('Ejecuta sensibilidad para confirmar si k_txn sigue explicando la mayor parte del fallo.');
    } else if (bottleneck.key === 'translation') {
      nextActions.push('Evalua una RBS mas fuerte o una variante con mayor k_tln en la cabina de decision.');
      nextActions.push('Comprueba que el mRNA no es el limite antes de atribuir todo el fallo a traduccion.');
    } else if (bottleneck.key === 'maturation') {
      nextActions.push('Distingue proteina total y proteina madura; el fallo puede ser lectura tardia del reporter.');
      nextActions.push('Simula un reporter de maduracion rapida para ver si cambia el tiempo a target.');
    } else if (bottleneck.key === 'protein-loss') {
      nextActions.push('Reduce en el modelo la degradacion/dilucion efectiva o aumenta produccion y compara el margen a target.');
      nextActions.push('Mira si la reaccion de perdida sigue dominando al avanzar el breakpoint.');
    } else if (bottleneck.key === 'response-delay') {
      nextActions.push('Mueve el breakpoint cerca del tiempo de cruce y verifica si el fallo era solo latencia.');
      nextActions.push('Usa steady-state para separar respuesta lenta de meseta insuficiente.');
    } else {
      nextActions.push('El target esta cubierto; revisa robustez, ruido SSA y sensibilidad antes de declarar el diseño estable.');
    }

    return {
      status,
      headline,
      target: {
        currentProteinNM,
        targetProteinNM,
        finalProteinNM,
        steadyProteinNM: model.protein_ss_nM,
        reachedNow,
        reachedByEnd,
        targetCrossingMin,
      },
      bottleneck,
      dominant: dominantReaction ? {
        id: dominantReaction.id,
        name: dominantReaction.name,
        rate: Number(dominantReaction.rate || 0),
        statement: dominantStatement,
      } : null,
      parameter: {
        ...parameter,
        sensitivity: topSensitivity ? topSensitivity.sensitivity : null,
        rangeLowNM: topSensitivity ? topSensitivity.ssLow : null,
        rangeHighNM: topSensitivity ? topSensitivity.ssHigh : null,
      },
      nextActions,
    };
  }

  function _buildDebugSnapshot(session, reason) {
    const idx = Math.min(session.cursor, session.timeline.length - 1);
    const point = session.timeline[idx];
    const lastEvent = session.mode === 'ssa' ? (session.events[idx - 1] || null) : null;
    const concentrations = _normalizeDebugPoint(session.mode, session.model, point);
    const liveWatchSnapshot = getLiveWatchSnapshot(session.model, buildWatchSeries(session.model, session.tMax, session.timeStep), idx, point.t);
    const reactions = session.mode === 'ssa'
      ? _buildSsaReactionSnapshot(session.model, point, lastEvent)
      : _buildOdeReactionSnapshot(session.model, point);
    const callStack = _evaluateCallStack(session.callStackNetwork, liveWatchSnapshot, concentrations, session.model);
    const failureDiagnosis = _buildDebugFailureDiagnosis(session, concentrations, reactions, callStack);

    return {
      reason,
      mode: session.mode,
      cursor: idx,
      totalSteps: session.timeline.length,
      tMinutes: point.t,
      tHours: point.t / 60,
      breakpointTime: session.breakpointTime,
      concentrations,
      reactions,
      callStack,
      failureDiagnosis,
      dominantReaction: reactions[0] || null,
      lastEvent,
      point,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §4 — ODE SOLVER (Runge-Kutta 4th Order)
     Real deterministic simulation of gene expression kinetics
     
     System of ODEs:
       d[mRNA]/dt    = k_txn - d_mRNA × [mRNA]
       d[protein]/dt = k_tln × [mRNA] - d_protein × [protein]
       d[mature]/dt  = k_mat × [protein] - (d_protein + k_mat) × [mature]  (for fluorescent reporters)
     ═══════════════════════════════════════════════════════════════════════════ */
  function solveODE(model, tMax, dt) {
    if (!model) return [];

    const { k_txn, k_tln, d_mRNA, d_protein, k_mat, molToNM, mu } = model;

    // State vector: [mRNA, protein_immature, protein_mature]
    let y = [0, 0, 0];
    const results = [];
    const nSteps = Math.ceil(tMax / dt);

    function dydt(t, state) {
      const [m, p_imm, p_mat] = state;
      const dm   = k_txn - d_mRNA * m;
      const dp_i = k_tln * m - (d_protein + k_mat) * p_imm;
      const dp_m = k_mat * p_imm - d_protein * p_mat;
      return [dm, dp_i, dp_m];
    }

    // RK4 integration
    for (let i = 0; i <= nSteps; i++) {
      const t = i * dt;
      const totalProtein = y[1] + y[2];

      results.push({
        t,
        mRNA:          Math.max(0, y[0]),
        protein:       Math.max(0, totalProtein),
        proteinMature: Math.max(0, y[2]),
        mRNA_nM:       Math.max(0, y[0] * molToNM),
        protein_nM:    Math.max(0, totalProtein * molToNM),
        mature_nM:     Math.max(0, y[2] * molToNM),
        growth:        mu * 60,  // convert to h⁻¹
        fluorescence:  Math.max(0, y[2] * molToNM * model.flPerNM),
      });

      // RK4 step
      const k1 = dydt(t, y);
      const y1 = y.map((v, j) => v + 0.5 * dt * k1[j]);
      const k2 = dydt(t + 0.5 * dt, y1);
      const y2 = y.map((v, j) => v + 0.5 * dt * k2[j]);
      const k3 = dydt(t + 0.5 * dt, y2);
      const y3 = y.map((v, j) => v + dt * k3[j]);
      const k4 = dydt(t + dt, y3);

      y = y.map((v, j) => v + (dt / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
      // Clamp to non-negative
      y = y.map(v => Math.max(0, v));
    }

    return results;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §5 — GILLESPIE SSA (Stochastic Simulation Algorithm)
     Real exact stochastic simulation using the direct method.
     
     Reactions:
       R1: ∅ → mRNA          (rate = k_txn)
       R2: mRNA → ∅          (rate = d_mRNA × mRNA)
       R3: mRNA → mRNA + P   (rate = k_tln × mRNA)
       R4: P → ∅             (rate = d_protein × protein)
     ═══════════════════════════════════════════════════════════════════════════ */
  function gillespieSSA(model, tMax, maxEvents) {
    if (!model) return [];

    const { k_txn, k_tln, d_mRNA, d_protein, molToNM } = model;
    maxEvents = maxEvents || 50000;

    let mRNA = 0;
    let protein = 0;
    let t = 0;
    const trajectory = [{ t: 0, mRNA: 0, protein: 0, mRNA_nM: 0, protein_nM: 0 }];
    let events = 0;

    while (t < tMax && events < maxEvents) {
      // Propensities
      const a1 = k_txn;                    // mRNA production
      const a2 = d_mRNA * mRNA;            // mRNA degradation
      const a3 = k_tln * mRNA;             // translation
      const a4 = d_protein * protein;      // protein degradation
      const a0 = a1 + a2 + a3 + a4;

      if (a0 === 0) break;

      // Time to next reaction (exponential distribution)
      const r1 = Math.random();
      const tau = -Math.log(r1) / a0;
      t += tau;
      if (t > tMax) break;

      // Choose reaction (direct method)
      const r2 = Math.random() * a0;
      if (r2 < a1) {
        mRNA++;                             // R1: transcription
      } else if (r2 < a1 + a2) {
        mRNA = Math.max(0, mRNA - 1);      // R2: mRNA decay
      } else if (r2 < a1 + a2 + a3) {
        protein++;                          // R3: translation
      } else {
        protein = Math.max(0, protein - 1); // R4: protein decay
      }

      events++;

      // Sample trajectory at regular intervals
      if (events % 10 === 0 || t >= tMax) {
        trajectory.push({
          t,
          mRNA,
          protein,
          mRNA_nM: mRNA * molToNM,
          protein_nM: protein * molToNM,
          fluorescence: protein * molToNM * model.flPerNM,
        });
      }
    }

    return trajectory;
  }

  function gillespieSSADebug(model, tMax, maxEvents) {
    if (!model) return { trajectory: [], events: [] };

    const { k_txn, k_tln, d_mRNA, d_protein, molToNM } = model;
    const eventLimit = maxEvents || 15000;
    let mRNA = 0;
    let protein = 0;
    let t = 0;

    const trajectory = [{
      t: 0,
      mRNA: 0,
      protein: 0,
      mRNA_nM: 0,
      protein_nM: 0,
      fluorescence: 0,
    }];
    const events = [];

    while (t < tMax && events.length < eventLimit) {
      const propensities = [
        { id: 'transcription', name: 'Transcription', value: k_txn },
        { id: 'mRNA_decay', name: 'mRNA degradation', value: d_mRNA * mRNA },
        { id: 'translation', name: 'Translation', value: k_tln * mRNA },
        { id: 'protein_decay', name: 'Protein degradation', value: d_protein * protein },
      ];

      const a0 = propensities.reduce((total, item) => total + item.value, 0);
      if (a0 <= 0) break;

      const tau = -Math.log(Math.random()) / a0;
      t += tau;
      if (t > tMax) break;

      const threshold = Math.random() * a0;
      let accumulator = 0;
      let fired = propensities[propensities.length - 1];
      for (const candidate of propensities) {
        accumulator += candidate.value;
        if (threshold <= accumulator) {
          fired = candidate;
          break;
        }
      }

      if (fired.id === 'transcription') mRNA += 1;
      else if (fired.id === 'mRNA_decay') mRNA = Math.max(0, mRNA - 1);
      else if (fired.id === 'translation') protein += 1;
      else protein = Math.max(0, protein - 1);

      const schema = DEBUG_REACTION_SCHEMAS.ssa.find(item => item.id === fired.id) || { reactants: {}, products: {} };
      const event = {
        index: events.length + 1,
        t,
        reactionId: fired.id,
        reactionName: fired.name,
        reactants: _cloneSpeciesMap(schema.reactants),
        products: _cloneSpeciesMap(schema.products),
        rate: fired.value,
        mRNA,
        protein,
        mRNA_nM: mRNA * molToNM,
        protein_nM: protein * molToNM,
        fluorescence: protein * molToNM * model.flPerNM,
      };

      events.push(event);
      trajectory.push({
        t,
        mRNA,
        protein,
        mRNA_nM: event.mRNA_nM,
        protein_nM: event.protein_nM,
        fluorescence: event.fluorescence,
      });
    }

    return { trajectory, events };
  }

  function createDebugSession(code, opts = {}) {
    const debugCode = code || getEditorCode() || `circuit DemoCircuit {
    promoter: BBa_J23100
    rbs: BBa_B0034
    gene: BBa_E0040
    terminator: BBa_B0015
    organism: E_coli
    biosafety: BSL-1
}`;

    const circuit = parseCircuit(debugCode);
    if (!circuit) return null;

    const model = buildModel(circuit);
    if (!model) return null;

    const mode = String(opts.mode || 'ode').toLowerCase() === 'ssa' ? 'ssa' : 'ode';
    const tMax = Math.max(5, Number(opts.tMax) || 360);
    const timeStep = Math.max(0.25, Number(opts.timeStep) || 5);
    const breakpointTime = Math.max(0, Math.min(tMax, Number(opts.breakpointTime) || 120));
    const targetProteinNM = Math.max(1, Number(opts.targetProteinNM) || 500);
    const trace = mode === 'ssa'
      ? gillespieSSADebug(model, tMax, Number(opts.maxEvents) || 10000)
      : { trajectory: solveODE(model, tMax, timeStep), events: [] };

    const session = {
      mode,
      circuit,
      model,
      callStackNetwork: _buildCallStackNetwork(debugCode, circuit),
      steadyStateAnalysis: analyzeSteadyStates(model),
      code: debugCode,
      timeline: trace.trajectory,
      events: trace.events,
      cursor: 0,
      reactionCursor: 0,
      timeStep,
      tMax,
      breakpointTime,
      targetProteinNM,
      selectedReaction: null,
      snapshot: null,
    };

    session.snapshot = _buildDebugSnapshot(session, 'init');
    return session;
  }

  function runDebugToTime(session, targetTime) {
    if (!session || !session.timeline.length) return null;
    const clampedTarget = Math.max(0, Math.min(session.tMax, targetTime != null ? Number(targetTime) : session.breakpointTime));
    session.breakpointTime = clampedTarget;
    while (session.cursor < session.timeline.length - 1 && session.timeline[session.cursor + 1].t <= clampedTarget) {
      session.cursor += 1;
    }
    session.reactionCursor = 0;
    session.snapshot = _buildDebugSnapshot(session, 'breakpoint');
    return session.snapshot;
  }

  function debugStepForward(session) {
    if (!session || !session.timeline.length) return null;
    session.cursor = Math.min(session.cursor + 1, session.timeline.length - 1);
    session.reactionCursor = 0;
    session.snapshot = _buildDebugSnapshot(session, 'step-forward');
    return session.snapshot;
  }

  function debugStepIntoReaction(session) {
    if (!session || !session.timeline.length) return null;
    const snapshot = _buildDebugSnapshot(session, 'step-into');
    if (!snapshot.reactions.length) return { snapshot, reaction: null };

    let reaction = null;
    if (session.mode === 'ssa' && snapshot.lastEvent) {
      reaction = snapshot.reactions.find(item => item.id === snapshot.lastEvent.reactionId) || snapshot.reactions[0];
    } else {
      const index = Math.min(session.reactionCursor, snapshot.reactions.length - 1);
      reaction = snapshot.reactions[index];
      session.reactionCursor = (session.reactionCursor + 1) % snapshot.reactions.length;
    }

    session.selectedReaction = reaction;
    session.snapshot = snapshot;
    return { snapshot, reaction };
  }

  function resetDebugSession(session) {
    if (!session || !session.timeline.length) return null;
    session.cursor = 0;
    session.reactionCursor = 0;
    session.selectedReaction = null;
    session.snapshot = _buildDebugSnapshot(session, 'reset');
    return session.snapshot;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §6 — SENSITIVITY ANALYSIS
     How much does the output change when each parameter varies ±20%?
     ═══════════════════════════════════════════════════════════════════════════ */
  function sensitivityAnalysis(model) {
    if (!model) return [];
    const base = model.protein_ss;
    const params = [
      { name: 'Promoter (k_txn)',  key: 'k_txn' },
      { name: 'RBS (k_tln)',       key: 'k_tln' },
      { name: 'mRNA decay',        key: 'd_mRNA' },
      { name: 'Protein decay',     key: 'd_protein' },
    ];

    return params.map(p => {
      // +20%
      const mHigh = { ...model, [p.key]: model[p.key] * 1.2 };
      const ssHigh = (mHigh.k_txn * mHigh.k_tln) / (mHigh.d_mRNA * mHigh.d_protein);
      // -20%
      const mLow = { ...model, [p.key]: model[p.key] * 0.8 };
      const ssLow = (mLow.k_txn * mLow.k_tln) / (mLow.d_mRNA * mLow.d_protein);

      const sensitivity = (ssHigh - ssLow) / (0.4 * base);  // normalized
      return {
        param: p.name,
        sensitivity: Math.abs(sensitivity),
        direction: sensitivity > 0 ? '↑' : '↓',
        ssLow:  ssLow * model.molToNM,
        ssHigh: ssHigh * model.molToNM,
      };
    });
  }

  function _quantile(sortedValues, q) {
    if (!sortedValues.length) return null;
    if (sortedValues.length === 1) return sortedValues[0];
    const index = Math.max(0, Math.min(sortedValues.length - 1, (sortedValues.length - 1) * q));
    const left = Math.floor(index);
    const right = Math.ceil(index);
    if (left === right) return sortedValues[left];
    const weight = index - left;
    return sortedValues[left] + (sortedValues[right] - sortedValues[left]) * weight;
  }

  function _summarizeNumericSeries(values) {
    const finite = (values || []).filter(value => Number.isFinite(value));
    if (!finite.length) {
      return {
        count: 0,
        mean: null,
        std: null,
        cv: null,
        min: null,
        max: null,
        p05: null,
        p50: null,
        p95: null,
      };
    }

    const sorted = finite.slice().sort((left, right) => left - right);
    const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
    const variance = sorted.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / sorted.length;
    const std = Math.sqrt(Math.max(0, variance));
    return {
      count: sorted.length,
      mean,
      std,
      cv: Math.abs(mean) > 1e-9 ? std / Math.abs(mean) : null,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      p05: _quantile(sorted, 0.05),
      p50: _quantile(sorted, 0.50),
      p95: _quantile(sorted, 0.95),
    };
  }

  function _sampleTrajectoryAtTime(trajectory, timeMinutes) {
    if (!trajectory?.length) return null;
    let closest = trajectory[0];
    let bestDistance = Math.abs((closest.t || 0) - timeMinutes);
    for (let index = 1; index < trajectory.length; index++) {
      const point = trajectory[index];
      const distance = Math.abs((point.t || 0) - timeMinutes);
      if (distance < bestDistance) {
        closest = point;
        bestDistance = distance;
      }
    }
    return closest;
  }

  function _timeToThreshold(trajectory, signalKey, threshold) {
    if (!trajectory?.length || !Number.isFinite(threshold)) return null;
    for (const point of trajectory) {
      if (Number(point?.[signalKey] || 0) >= threshold) {
        return Number(point.t || 0);
      }
    }
    return null;
  }

  function _scoreAgainstExperimentalData(trajectory, dataPoints, signalKey) {
    if (!trajectory?.length || !Array.isArray(dataPoints) || !dataPoints.length) return null;

    const aligned = dataPoints
      .map(point => {
        const sample = _sampleTrajectoryAtTime(trajectory, point.t);
        if (!sample) return null;
        const observed = Number(point.value);
        const predicted = Number(sample[signalKey] || 0);
        const residual = predicted - observed;
        return {
          t: point.t,
          observed,
          predicted,
          residual,
          absResidual: Math.abs(residual),
        };
      })
      .filter(Boolean);

    if (!aligned.length) return null;

    const mse = aligned.reduce((sum, point) => sum + point.residual * point.residual, 0) / aligned.length;
    const mae = aligned.reduce((sum, point) => sum + point.absResidual, 0) / aligned.length;
    const observedMean = aligned.reduce((sum, point) => sum + point.observed, 0) / aligned.length;
    const relativeRmse = Math.abs(observedMean) > 1e-9 ? Math.sqrt(mse) / Math.abs(observedMean) : null;
    const meanBias = aligned.reduce((sum, point) => sum + point.residual, 0) / aligned.length;

    return {
      points: aligned,
      rmse: Math.sqrt(mse),
      mae,
      relativeRmse,
      meanBias,
      observedMean,
    };
  }

  function _evaluateDecisionSpec(metrics, spec) {
    const checks = [];
    const finalSignal = Number(metrics.base?.finalSignal);
    const threshold = Number(metrics.base?.targetThreshold);
    const responseTime = metrics.base?.timeToThreshold;
    const robustnessPassRate = Number(metrics.robustness?.passRate || 0);
    const cv = metrics.uncertainty?.finalSignal?.cv;
    const relativeRmse = metrics.fit?.relativeRmse;

    if (Number.isFinite(spec.targetMin) || Number.isFinite(spec.targetMax)) {
      const pass = (!Number.isFinite(spec.targetMin) || finalSignal >= spec.targetMin)
        && (!Number.isFinite(spec.targetMax) || finalSignal <= spec.targetMax);
      checks.push({
        id: 'output-spec',
        label: 'Salida en especificación',
        pass,
        detail: `${finalSignal.toFixed(1)} nM frente a rango ${Number.isFinite(spec.targetMin) ? spec.targetMin.toFixed(1) : '0'}-${Number.isFinite(spec.targetMax) ? spec.targetMax.toFixed(1) : 'inf'} nM`,
        severity: 'hard',
      });
    }

    if (Number.isFinite(threshold) && Number.isFinite(spec.responseMaxMinutes)) {
      const pass = Number.isFinite(responseTime) && responseTime <= spec.responseMaxMinutes;
      checks.push({
        id: 'response-time',
        label: 'Tiempo de respuesta',
        pass,
        detail: Number.isFinite(responseTime)
          ? `${responseTime.toFixed(1)} min hasta ${threshold.toFixed(1)} nM`
          : `No alcanza ${threshold.toFixed(1)} nM en la ventana simulada`,
        severity: 'hard',
      });
    }

    if (Number.isFinite(spec.minRobustness)) {
      const pass = robustnessPassRate >= spec.minRobustness;
      checks.push({
        id: 'robustness',
        label: 'Robustez paramétrica',
        pass,
        detail: `${(robustnessPassRate * 100).toFixed(1)}% de escenarios dentro de criterio`,
        severity: 'hard',
      });
    }

    if (Number.isFinite(spec.maxCv) && Number.isFinite(cv)) {
      const pass = cv <= spec.maxCv;
      checks.push({
        id: 'uncertainty',
        label: 'Incertidumbre estocástica',
        pass,
        detail: `CV final ${(cv * 100).toFixed(1)}%`,
        severity: 'hard',
      });
    }

    if (Number.isFinite(spec.fitTolerance) && Number.isFinite(relativeRmse)) {
      const pass = relativeRmse <= spec.fitTolerance;
      checks.push({
        id: 'fit',
        label: 'Ajuste experimental',
        pass,
        detail: `RMSE relativo ${(relativeRmse * 100).toFixed(1)}%`,
        severity: 'soft',
      });
    }

    const hardFails = checks.filter(check => check.severity === 'hard' && !check.pass);
    const softFails = checks.filter(check => check.severity === 'soft' && !check.pass);
    const passed = checks.filter(check => check.pass).length;
    const status = hardFails.length
      ? 'no-go'
      : softFails.length
        ? 'conditional'
        : 'go';

    return {
      status,
      checks,
      passed,
      total: checks.length,
      rationale: hardFails.length
        ? 'El diseño no cumple criterios críticos de decisión.'
        : softFails.length
          ? 'El diseño cumple criterios críticos, pero requiere cierre de evidencia antes de avanzar.'
          : 'El diseño cumple los criterios operativos definidos para avanzar.',
    };
  }

  function _buildRobustnessScenarios(model, spec) {
    const variation = Number.isFinite(spec.paramVariation) ? spec.paramVariation : 0.2;
    const params = [
      { key: 'k_txn', label: 'Promoter / k_txn' },
      { key: 'k_tln', label: 'RBS / k_tln' },
      { key: 'd_mRNA', label: 'mRNA decay' },
      { key: 'd_protein', label: 'Protein decay' },
    ];
    const scenarios = [{ name: 'Base', model, stressedParams: [] }];

    params.forEach(param => {
      scenarios.push({
        name: `${param.label} +${Math.round(variation * 100)}%`,
        model: { ...model, [param.key]: model[param.key] * (1 + variation) },
        stressedParams: [param.key],
      });
      scenarios.push({
        name: `${param.label} -${Math.round(variation * 100)}%`,
        model: { ...model, [param.key]: model[param.key] * Math.max(0.01, 1 - variation) },
        stressedParams: [param.key],
      });
    });

    scenarios.push({
      name: 'Stress favorable',
      model: {
        ...model,
        k_txn: model.k_txn * (1 + variation),
        k_tln: model.k_tln * (1 + variation),
        d_mRNA: model.d_mRNA * Math.max(0.01, 1 - variation),
        d_protein: model.d_protein * Math.max(0.01, 1 - variation),
      },
      stressedParams: ['k_txn', 'k_tln', 'd_mRNA', 'd_protein'],
    });
    scenarios.push({
      name: 'Stress adverso',
      model: {
        ...model,
        k_txn: model.k_txn * Math.max(0.01, 1 - variation),
        k_tln: model.k_tln * Math.max(0.01, 1 - variation),
        d_mRNA: model.d_mRNA * (1 + variation),
        d_protein: model.d_protein * (1 + variation),
      },
      stressedParams: ['k_txn', 'k_tln', 'd_mRNA', 'd_protein'],
    });

    return scenarios;
  }

  function _evaluateScenarioPass(finalSignal, responseTime, spec) {
    const inOutputRange = (!Number.isFinite(spec.targetMin) || finalSignal >= spec.targetMin)
      && (!Number.isFinite(spec.targetMax) || finalSignal <= spec.targetMax);
    const inResponseTime = !Number.isFinite(spec.responseMaxMinutes)
      || (Number.isFinite(responseTime) && responseTime <= spec.responseMaxMinutes);
    return inOutputRange && inResponseTime;
  }

  function _buildOperationalWindow(model, spec) {
    const minScale = Number.isFinite(spec.windowMinScale) ? spec.windowMinScale : 0.5;
    const maxScale = Number.isFinite(spec.windowMaxScale) ? spec.windowMaxScale : 1.5;
    const step = Number.isFinite(spec.windowStep) && spec.windowStep > 0 ? spec.windowStep : 0.1;
    const points = [];

    for (let promoterScale = minScale; promoterScale <= maxScale + 1e-9; promoterScale += step) {
      for (let rbsScale = minScale; rbsScale <= maxScale + 1e-9; rbsScale += step) {
        const scenarioModel = {
          ...model,
          k_txn: model.k_txn * promoterScale,
          k_tln: model.k_tln * rbsScale,
        };
        const trajectory = solveODE(scenarioModel, spec.tMax, spec.dt);
        const last = trajectory[trajectory.length - 1] || {};
        const finalSignal = Number(last[spec.signalKey] || 0);
        const responseTime = _timeToThreshold(trajectory, spec.signalKey, spec.targetThreshold);
        const pass = _evaluateScenarioPass(finalSignal, responseTime, spec);
        points.push({ promoterScale, rbsScale, finalSignal, responseTime, pass });
      }
    }

    const passing = points.filter(point => point.pass);
    const promoterValues = passing.map(point => point.promoterScale);
    const rbsValues = passing.map(point => point.rbsScale);
    return {
      totalPoints: points.length,
      passingPoints: passing.length,
      coverage: points.length ? passing.length / points.length : 0,
      promoterRange: promoterValues.length ? [Math.min(...promoterValues), Math.max(...promoterValues)] : null,
      rbsRange: rbsValues.length ? [Math.min(...rbsValues), Math.max(...rbsValues)] : null,
      bestPoint: passing.sort((left, right) => Math.abs(left.promoterScale - 1) + Math.abs(left.rbsScale - 1) - (Math.abs(right.promoterScale - 1) + Math.abs(right.rbsScale - 1)))[0] || null,
      points,
    };
  }

  function analyzeDecisionCabin(model, options = {}) {
    if (!model) return null;

    const spec = {
      tMax: Number.isFinite(options.tMax) ? options.tMax : 360,
      dt: Number.isFinite(options.dt) ? options.dt : 0.5,
      ssaReplicas: Number.isFinite(options.ssaReplicas) ? Math.max(6, Math.round(options.ssaReplicas)) : 24,
      maxEvents: Number.isFinite(options.maxEvents) ? Math.round(options.maxEvents) : 25000,
      signalKey: options.signalKey || 'protein_nM',
      targetMin: Number.isFinite(options.targetMin) ? options.targetMin : 200,
      targetMax: Number.isFinite(options.targetMax) ? options.targetMax : 1200,
      responseMaxMinutes: Number.isFinite(options.responseMaxMinutes) ? options.responseMaxMinutes : 180,
      minRobustness: Number.isFinite(options.minRobustness) ? options.minRobustness : 0.7,
      maxCv: Number.isFinite(options.maxCv) ? options.maxCv : 0.35,
      fitTolerance: Number.isFinite(options.fitTolerance) ? options.fitTolerance : 0.2,
      paramVariation: Number.isFinite(options.paramVariation) ? options.paramVariation : 0.2,
      windowMinScale: Number.isFinite(options.windowMinScale) ? options.windowMinScale : 0.5,
      windowMaxScale: Number.isFinite(options.windowMaxScale) ? options.windowMaxScale : 1.5,
      windowStep: Number.isFinite(options.windowStep) ? options.windowStep : 0.1,
      dataPoints: Array.isArray(options.dataPoints) ? options.dataPoints : [],
    };
    spec.targetThreshold = Number.isFinite(options.targetThreshold)
      ? options.targetThreshold
      : Number.isFinite(spec.targetMin)
        ? spec.targetMin
        : null;

    const baseTrajectory = solveODE(model, spec.tMax, spec.dt);
    const baseLast = baseTrajectory[baseTrajectory.length - 1] || {};
    const baseFinalSignal = Number(baseLast[spec.signalKey] || 0);
    const baseTimeToThreshold = _timeToThreshold(baseTrajectory, spec.signalKey, spec.targetThreshold);
    const steadyState = analyzeSteadyStates(model);
    const sensitivity = sensitivityAnalysis(model).sort((left, right) => right.sensitivity - left.sensitivity);

    const uncertaintyReplicas = [];
    for (let replica = 0; replica < spec.ssaReplicas; replica++) {
      const trajectory = gillespieSSA(model, spec.tMax, spec.maxEvents);
      const last = trajectory[trajectory.length - 1] || {};
      uncertaintyReplicas.push({
        trajectory,
        finalSignal: Number(last[spec.signalKey] || 0),
        timeToThreshold: _timeToThreshold(trajectory, spec.signalKey, spec.targetThreshold),
      });
    }

    const uncertainty = {
      finalSignal: _summarizeNumericSeries(uncertaintyReplicas.map(replica => replica.finalSignal)),
      responseTime: _summarizeNumericSeries(uncertaintyReplicas.map(replica => replica.timeToThreshold)),
      passRate: uncertaintyReplicas.length
        ? uncertaintyReplicas.filter(replica => _evaluateScenarioPass(replica.finalSignal, replica.timeToThreshold, spec)).length / uncertaintyReplicas.length
        : 0,
      replicas: uncertaintyReplicas.length,
    };

    const robustnessScenarios = _buildRobustnessScenarios(model, spec).map(scenario => {
      const trajectory = solveODE(scenario.model, spec.tMax, spec.dt);
      const last = trajectory[trajectory.length - 1] || {};
      const finalSignal = Number(last[spec.signalKey] || 0);
      const responseTime = _timeToThreshold(trajectory, spec.signalKey, spec.targetThreshold);
      const pass = _evaluateScenarioPass(finalSignal, responseTime, spec);
      return {
        ...scenario,
        trajectory,
        finalSignal,
        responseTime,
        pass,
      };
    });

    const fragility = new Map();
    robustnessScenarios.filter(scenario => !scenario.pass).forEach(scenario => {
      scenario.stressedParams.forEach(param => {
        fragility.set(param, (fragility.get(param) || 0) + 1);
      });
    });

    const robustness = {
      scenarios: robustnessScenarios,
      passRate: robustnessScenarios.length
        ? robustnessScenarios.filter(scenario => scenario.pass).length / robustnessScenarios.length
        : 0,
      worstCase: robustnessScenarios.reduce((worst, scenario) => {
        if (!worst || scenario.finalSignal < worst.finalSignal) return scenario;
        return worst;
      }, null),
      fragileParams: [...fragility.entries()]
        .sort((left, right) => right[1] - left[1])
        .map(([key, failures]) => ({ key, failures })),
    };

    const windowAnalysis = _buildOperationalWindow(model, spec);
    const fit = _scoreAgainstExperimentalData(baseTrajectory, spec.dataPoints, spec.signalKey);

    const decision = _evaluateDecisionSpec({
      base: {
        finalSignal: baseFinalSignal,
        targetThreshold: spec.targetThreshold,
        timeToThreshold: baseTimeToThreshold,
      },
      uncertainty,
      robustness,
      fit,
    }, spec);

    const assumptions = [
      'Modelo local de expresion genetica de tres estados: transcripcion, traduccion y maduracion/degradacion.',
      'Robustez evaluada con perturbacion paramétrica estructurada alrededor de k_txn, k_tln, d_mRNA y d_protein.',
      'Incertidumbre estimada por replicas SSA del modelo actual, sin propagar incertidumbre de medicion experimental.',
    ];
    const limitations = [
      'No se modelan recursos celulares compartidos, contexto genómico ni acoplamiento metabólico explícito en esta cabina.',
      'La ventana operativa barre solo escalado de promotor y RBS; no explora cambios de arquitectura ni circuitos multicapa.',
      spec.dataPoints.length ? 'El ajuste experimental usa alineación temporal por vecino más cercano, no optimización continua de parámetros.' : 'No se aportaron datos experimentales, por lo que el ajuste queda sin evaluar.',
    ];

    return {
      spec,
      base: {
        trajectory: baseTrajectory,
        finalSignal: baseFinalSignal,
        timeToThreshold: baseTimeToThreshold,
        steadyState,
      },
      sensitivity,
      uncertainty,
      robustness,
      window: windowAnalysis,
      fit,
      decision,
      assumptions,
      limitations,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §6b — STEADY-STATE AND LOCAL STABILITY ANALYSIS
     ═══════════════════════════════════════════════════════════════════════════ */
  function _evaluateOdeVectorField(model, state) {
    const [mRNA, proteinImmature, proteinMature] = state;
    return [
      model.k_txn - model.d_mRNA * mRNA,
      model.k_tln * mRNA - (model.d_protein + model.k_mat) * proteinImmature,
      model.k_mat * proteinImmature - model.d_protein * proteinMature,
    ];
  }

  function _evaluateReducedPhaseField(model, state) {
    const [mRNA, totalProtein] = state;
    return [
      model.k_txn - model.d_mRNA * mRNA,
      model.k_tln * mRNA - model.d_protein * totalProtein,
    ];
  }

  function _vectorNorm(values) {
    return Math.sqrt((values || []).reduce((sum, value) => sum + value * value, 0));
  }

  function _solveLinearSystem(A, b) {
    const n = Array.isArray(A) ? A.length : 0;
    if (!n || !Array.isArray(b) || b.length !== n) return null;

    const M = new Array(n);
    for (let row = 0; row < n; row++) {
      M[row] = new Float64Array(n + 1);
      for (let col = 0; col < n; col++) {
        M[row][col] = Number(A[row]?.[col] || 0);
      }
      M[row][n] = Number(b[row] || 0);
    }

    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let pivotValue = Math.abs(M[col][col]);
      for (let row = col + 1; row < n; row++) {
        const candidate = Math.abs(M[row][col]);
        if (candidate > pivotValue) {
          pivotValue = candidate;
          pivotRow = row;
        }
      }

      if (pivotValue < 1e-14) return null;
      if (pivotRow !== col) {
        const tmp = M[col];
        M[col] = M[pivotRow];
        M[pivotRow] = tmp;
      }

      for (let row = col + 1; row < n; row++) {
        const factor = M[row][col] / M[col][col];
        for (let j = col; j <= n; j++) {
          M[row][j] -= factor * M[col][j];
        }
      }
    }

    const x = new Array(n).fill(0);
    for (let row = n - 1; row >= 0; row--) {
      let acc = M[row][n];
      for (let col = row + 1; col < n; col++) {
        acc -= M[row][col] * x[col];
      }
      if (Math.abs(M[row][row]) < 1e-14) return null;
      x[row] = acc / M[row][row];
    }

    return x;
  }

  function _computeJacobian(vectorField, state) {
    const base = vectorField(state);
    const n = state.length;
    const J = Array.from({ length: n }, () => new Array(n).fill(0));

    for (let col = 0; col < n; col++) {
      const h = 1e-7 * Math.max(1, Math.abs(state[col] || 0));
      const shifted = state.slice();
      shifted[col] += h;
      const fp = vectorField(shifted);
      for (let row = 0; row < n; row++) {
        J[row][col] = (fp[row] - base[row]) / h;
      }
    }

    return J;
  }

  function _integrateVectorField(vectorField, initialState, tMax = 180, dt = 1) {
    let state = initialState.slice();
    const steps = Math.max(1, Math.ceil(tMax / dt));

    for (let step = 0; step < steps; step++) {
      const k1 = vectorField(state);
      const y1 = state.map((value, index) => value + 0.5 * dt * k1[index]);
      const k2 = vectorField(y1);
      const y2 = state.map((value, index) => value + 0.5 * dt * k2[index]);
      const k3 = vectorField(y2);
      const y3 = state.map((value, index) => value + dt * k3[index]);
      const k4 = vectorField(y3);
      state = state.map((value, index) => Math.max(0, value + (dt / 6) * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index])));
    }

    return state;
  }

  function _findSteadyState(vectorField, initialGuess, maxIter = 80, tol = 1e-8) {
    let state = initialGuess.slice();

    for (let iter = 0; iter < maxIter; iter++) {
      const f = vectorField(state);
      const residualNorm = _vectorNorm(f);
      if (residualNorm < tol) {
        return { state, converged: true, iterations: iter, residualNorm };
      }

      const J = _computeJacobian(vectorField, state);
      const delta = _solveLinearSystem(J, f.map(value => -value));
      if (!delta) {
        return { state, converged: false, iterations: iter, residualNorm };
      }

      state = state.map((value, index) => Math.max(0, value + delta[index]));
      if (_vectorNorm(delta) < tol) {
        const nextResidual = _vectorNorm(vectorField(state));
        return { state, converged: nextResidual < tol * 10, iterations: iter + 1, residualNorm: nextResidual };
      }
    }

    return { state, converged: false, iterations: maxIter, residualNorm: _vectorNorm(vectorField(state)) };
  }

  function _statesEquivalent(left, right) {
    if (!left || !right || left.length !== right.length) return false;
    const scale = Math.max(1, ...left.map(value => Math.abs(value)), ...right.map(value => Math.abs(value)));
    let distance = 0;
    for (let i = 0; i < left.length; i++) {
      const delta = left[i] - right[i];
      distance += delta * delta;
    }
    return Math.sqrt(distance) <= 1e-5 * scale;
  }

  function _matrixTrace(A) {
    return A.reduce((sum, row, index) => sum + (row[index] || 0), 0);
  }

  function _matrixMultiply(A, B) {
    const n = A.length;
    const product = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        let acc = 0;
        for (let k = 0; k < n; k++) {
          acc += (A[row][k] || 0) * (B[k][col] || 0);
        }
        product[row][col] = acc;
      }
    }
    return product;
  }

  function _matrixDeterminant(A) {
    const n = A.length;
    if (n === 1) return A[0][0] || 0;
    if (n === 2) return (A[0][0] || 0) * (A[1][1] || 0) - (A[0][1] || 0) * (A[1][0] || 0);
    if (n === 3) {
      const a = A[0][0] || 0;
      const b = A[0][1] || 0;
      const c = A[0][2] || 0;
      const d = A[1][0] || 0;
      const e = A[1][1] || 0;
      const f = A[1][2] || 0;
      const g = A[2][0] || 0;
      const h = A[2][1] || 0;
      const i = A[2][2] || 0;
      return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    }
    return 0;
  }

  function _solveQuadraticEigenvalues(trace, determinant) {
    const disc = trace * trace - 4 * determinant;
    if (disc >= 0) {
      const root = Math.sqrt(disc);
      return [
        { re: (trace + root) / 2, im: 0 },
        { re: (trace - root) / 2, im: 0 },
      ];
    }

    const imag = Math.sqrt(Math.abs(disc)) / 2;
    return [
      { re: trace / 2, im: imag },
      { re: trace / 2, im: -imag },
    ];
  }

  function _solveCubicEigenvalues(a, b, c) {
    const p = b - (a * a) / 3;
    const q = (2 * a * a * a) / 27 - (a * b) / 3 + c;
    const discriminant = (q * q) / 4 + (p * p * p) / 27;

    if (Math.abs(discriminant) < 1e-12) {
      if (Math.abs(q) < 1e-12) {
        const root = -a / 3;
        return [
          { re: root, im: 0 },
          { re: root, im: 0 },
          { re: root, im: 0 },
        ];
      }
      const u = Math.cbrt(-q / 2);
      return [
        { re: 2 * u - a / 3, im: 0 },
        { re: -u - a / 3, im: 0 },
        { re: -u - a / 3, im: 0 },
      ];
    }

    if (discriminant > 0) {
      const sqrtD = Math.sqrt(discriminant);
      const u = Math.cbrt(-q / 2 + sqrtD);
      const v = Math.cbrt(-q / 2 - sqrtD);
      const realRoot = u + v - a / 3;
      const realPart = -(u + v) / 2 - a / 3;
      const imaginaryPart = (Math.sqrt(3) / 2) * (u - v);
      return [
        { re: realRoot, im: 0 },
        { re: realPart, im: imaginaryPart },
        { re: realPart, im: -imaginaryPart },
      ];
    }

    const r = Math.sqrt(-(p * p * p) / 27);
    const phi = Math.acos(Math.max(-1, Math.min(1, -q / (2 * r))));
    const radius = 2 * Math.sqrt(-p / 3);
    return [0, 1, 2].map(index => ({
      re: radius * Math.cos((phi + 2 * Math.PI * index) / 3) - a / 3,
      im: 0,
    }));
  }

  function _computeEigenvalues(matrix) {
    const n = matrix.length;
    if (n === 1) return [{ re: matrix[0][0] || 0, im: 0 }];
    if (n === 2) {
      return _solveQuadraticEigenvalues(_matrixTrace(matrix), _matrixDeterminant(matrix));
    }
    if (n === 3) {
      const trace = _matrixTrace(matrix);
      const squareTrace = _matrixTrace(_matrixMultiply(matrix, matrix));
      const secondCoefficient = 0.5 * (trace * trace - squareTrace);
      const determinant = _matrixDeterminant(matrix);
      return _solveCubicEigenvalues(-trace, secondCoefficient, -determinant);
    }
    return matrix.map((row, index) => ({ re: row[index] || 0, im: 0 }));
  }

  function _classifyEquilibrium(eigenvalues) {
    const tol = 1e-7;
    const realParts = eigenvalues.map(value => value.re);
    const hasPositive = realParts.some(value => value > tol);
    const hasNegative = realParts.some(value => value < -tol);
    const allNegative = realParts.every(value => value < -tol);
    const allPositive = realParts.every(value => value > tol);
    const marginal = realParts.some(value => Math.abs(value) <= tol);

    if (allNegative) {
      return { key: 'stable', label: 'Estable', stable: true };
    }
    if (hasPositive && hasNegative) {
      return { key: 'saddle', label: 'Silla', stable: false };
    }
    if (allPositive || hasPositive) {
      return { key: 'unstable', label: 'Inestable', stable: false };
    }
    if (marginal) {
      return { key: 'marginal', label: 'Marginal', stable: false };
    }
    return { key: 'unstable', label: 'Inestable', stable: false };
  }

  function _solveContinuousLyapunov(A) {
    const n = A.length;
    const size = n * n;
    const system = Array.from({ length: size }, () => new Array(size).fill(0));
    const rhs = new Array(size).fill(0);

    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const eq = row * n + col;
        rhs[eq] = row === col ? -1 : 0;
        for (let k = 0; k < n; k++) {
          system[eq][k * n + col] += A[k][row] || 0;
          system[eq][row * n + k] += A[k][col] || 0;
        }
      }
    }

    const solution = _solveLinearSystem(system, rhs);
    if (!solution) return null;

    const P = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        P[row][col] = solution[row * n + col];
      }
    }

    for (let row = 0; row < n; row++) {
      for (let col = row + 1; col < n; col++) {
        const sym = 0.5 * (P[row][col] + P[col][row]);
        P[row][col] = sym;
        P[col][row] = sym;
      }
    }

    return P;
  }

  function _isPositiveDefinite(matrix) {
    const n = matrix.length;
    const L = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = matrix[i][j];
        for (let k = 0; k < j; k++) {
          sum -= L[i][k] * L[j][k];
        }
        if (i === j) {
          if (sum <= 1e-10) return false;
          L[i][j] = Math.sqrt(sum);
        } else {
          if (Math.abs(L[j][j]) < 1e-12) return false;
          L[i][j] = sum / L[j][j];
        }
      }
    }
    return true;
  }

  function _buildLyapunovCertificate(jacobian, classification) {
    if (!classification?.stable) return null;
    const P = _solveContinuousLyapunov(jacobian);
    if (!P) return null;
    const certified = _isPositiveDefinite(P);
    return {
      certified,
      matrix: P,
      trace: _matrixTrace(P),
      determinant: _matrixDeterminant(P),
      statement: certified
        ? 'Existe V(x) = delta^T P delta local con dV/dt < 0 alrededor del equilibrio.'
        : 'No se pudo certificar una funcion cuadratica de Lyapunov positiva definida.',
    };
  }

  function _getAnalyticalSteadyState(model) {
    const mRNA = model.d_mRNA > 0 ? model.k_txn / model.d_mRNA : 0;
    const proteinImmature = (model.d_protein + model.k_mat) > 0 ? (model.k_tln * mRNA) / (model.d_protein + model.k_mat) : 0;
    const proteinMature = model.d_protein > 0 ? (model.k_mat * proteinImmature) / model.d_protein : 0;
    return [mRNA, proteinImmature, proteinMature];
  }

  function _buildSteadyStateSeeds(model) {
    const exact = _getAnalyticalSteadyState(model);
    const scales = [0, 0.25, 0.5, 1, 2];
    const seeds = [];

    for (const sm of scales) {
      for (const si of scales) {
        for (const sp of scales) {
          seeds.push([
            exact[0] * sm,
            exact[1] * si,
            exact[2] * sp,
          ]);
        }
      }
    }

    seeds.push([0, 0, 0]);
    seeds.push(exact.slice());
    seeds.push([exact[0], 0, 0]);
    seeds.push([0, exact[1], exact[2]]);
    seeds.push(exact.map(value => value * 4));

    return seeds;
  }

  function _buildEquilibriumSummary(state, model) {
    const totalProtein = state[1] + state[2];
    return {
      mRNA: state[0],
      proteinImmature: state[1],
      proteinMature: state[2],
      totalProtein,
      mRNA_nM: state[0] * model.molToNM,
      protein_nM: totalProtein * model.molToNM,
      mature_nM: state[2] * model.molToNM,
      fluorescence: state[2] * model.molToNM * model.flPerNM,
    };
  }

  function _buildPhasePortrait(model, equilibria) {
    const exact = _getAnalyticalSteadyState(model);
    const xMax = Math.max(6, exact[0] * 2.4);
    const yMax = Math.max(20, (exact[1] + exact[2]) * 2.4);
    const field = state => _evaluateReducedPhaseField(model, state);
    const vectors = [];
    const trajectories = [];
    const arrowGrid = 13;

    for (let gx = 0; gx < arrowGrid; gx++) {
      for (let gy = 0; gy < arrowGrid; gy++) {
        const x = (gx / (arrowGrid - 1)) * xMax;
        const y = (gy / (arrowGrid - 1)) * yMax;
        const [dx, dy] = field([x, y]);
        const magnitude = Math.sqrt(dx * dx + dy * dy) || 1;
        vectors.push({
          x,
          y,
          dx: dx / magnitude,
          dy: dy / magnitude,
          magnitude,
        });
      }
    }

    const seeds = [
      [0, 0],
      [xMax, 0],
      [0, yMax],
      [xMax, yMax],
      [xMax * 0.2, yMax * 0.85],
      [xMax * 0.5, yMax * 0.15],
      [xMax * 0.85, yMax * 0.5],
    ];

    for (const seed of seeds) {
      let state = seed.slice();
      const path = [state.slice()];
      for (let step = 0; step < 80; step++) {
        state = _integrateVectorField(field, state, 2, 0.25);
        state[0] = Math.max(0, Math.min(xMax, state[0]));
        state[1] = Math.max(0, Math.min(yMax, state[1]));
        path.push(state.slice());
      }
      trajectories.push(path);
    }

    const transcriptionNullcline = [
      [exact[0], 0],
      [exact[0], yMax],
    ];
    const proteinNullcline = [];
    const slope = model.d_protein > 0 ? model.k_tln / model.d_protein : 0;
    for (let i = 0; i <= 60; i++) {
      const x = (i / 60) * xMax;
      proteinNullcline.push([x, Math.min(yMax, slope * x)]);
    }

    return {
      axes: {
        xLabel: 'mRNA (moleculas)',
        yLabel: 'Proteina total (moleculas)',
        xMax,
        yMax,
      },
      vectors,
      trajectories,
      nullclines: {
        transcription: transcriptionNullcline,
        translation: proteinNullcline,
      },
      fixedPoints: equilibria.map(item => ({
        x: item.summary.mRNA,
        y: item.summary.totalProtein,
        classification: item.classification.key,
      })),
      summary: 'Phase portrait exacto del sistema reducido (mRNA, proteina total) derivado del ODE completo.',
    };
  }

  function analyzeSteadyStates(model) {
    if (!model) return null;

    const vectorField = state => _evaluateOdeVectorField(model, state);
    const equilibria = [];
    const seeds = _buildSteadyStateSeeds(model);

    seeds.forEach(seed => {
      let candidate = _findSteadyState(vectorField, seed);
      if (!candidate.converged) {
        const relaxedSeed = _integrateVectorField(vectorField, seed, 240, 1);
        candidate = _findSteadyState(vectorField, relaxedSeed);
      }
      if (!candidate.converged) return;
      if (equilibria.some(item => _statesEquivalent(item.state, candidate.state))) return;

      const jacobian = _computeJacobian(vectorField, candidate.state);
      const eigenvalues = _computeEigenvalues(jacobian);
      const classification = _classifyEquilibrium(eigenvalues);
      const lyapunov = _buildLyapunovCertificate(jacobian, classification);

      equilibria.push({
        state: candidate.state,
        summary: _buildEquilibriumSummary(candidate.state, model),
        residualNorm: candidate.residualNorm,
        iterations: candidate.iterations,
        jacobian,
        eigenvalues,
        classification,
        lyapunov,
      });
    });

    if (!equilibria.length) {
      const fallback = _getAnalyticalSteadyState(model);
      const jacobian = _computeJacobian(vectorField, fallback);
      const eigenvalues = _computeEigenvalues(jacobian);
      const classification = _classifyEquilibrium(eigenvalues);
      equilibria.push({
        state: fallback,
        summary: _buildEquilibriumSummary(fallback, model),
        residualNorm: _vectorNorm(vectorField(fallback)),
        iterations: 0,
        jacobian,
        eigenvalues,
        classification,
        lyapunov: _buildLyapunovCertificate(jacobian, classification),
      });
    }

    equilibria.sort((left, right) => left.summary.totalProtein - right.summary.totalProtein);
    const phasePortrait = _buildPhasePortrait(model, equilibria);
    const stableCount = equilibria.filter(item => item.classification.key === 'stable').length;
    const unstableCount = equilibria.filter(item => item.classification.key === 'unstable').length;
    const saddleCount = equilibria.filter(item => item.classification.key === 'saddle').length;

    return {
      equilibria,
      phasePortrait,
      summary: {
        dimension: 3,
        reducedDimension: 2,
        equilibriumCount: equilibria.length,
        stableCount,
        unstableCount,
        saddleCount,
        modelType: 'ODE determinista del SimEngine',
      },
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §7 — SIMULATION DASHBOARD CONTROLLER
     Manages the real-time Digital Twin animation and canvas plotting
     ═══════════════════════════════════════════════════════════════════════════ */
  let _twinState = {
    running: false,
    paused: false,
    animFrame: null,
    odeData: null,
    ssaData: null,
    watchSeries: null,
    liveWatchSnapshot: null,
    model: null,
    timeIndex: 0,
    startTime: 0,
    timeScale: 60,       // 1 real second = 60 sim minutes (1h)
    canvasHistory: { mRNA: [], protein: [], growth: [] },
    maxHistory: 200,
  };

  function resetTwin() {
    _twinState.running = false;
    _twinState.paused = false;
    _twinState.timeIndex = 0;
    _twinState.canvasHistory = { mRNA: [], protein: [], growth: [] };
    _twinState.watchSeries = null;
    _twinState.liveWatchSnapshot = null;
    if (_twinState.animFrame) {
      cancelAnimationFrame(_twinState.animFrame);
      _twinState.animFrame = null;
    }
    _emitTwinWatch(null);
  }

  function getEditorCode() {
    // Try to get code from Monaco editor
    if (window._synbioState && window._synbioState.editor) {
      const model = window._synbioState.editor.getModel();
      if (model) return model.getValue();
    }
    // Fallback: try global state
    return null;
  }

  /** Main entry: parse code → build model → run ODE → animate */
  function startDigitalTwin(code) {
    resetTwin();

    if (!code) code = getEditorCode();
    if (!code) {
      // Use demo circuit
      code = `circuit DemoCircuit {
    promoter: BBa_J23100
    rbs: BBa_B0034
    gene: BBa_E0040
    terminator: BBa_B0015
    organism: E_coli
    biosafety: BSL-1
}`;
    }

    const circuit = parseCircuit(code);
    if (!circuit) return null;

    const model = buildModel(circuit);
    if (!model) return null;

    // Run ODE for 360 minutes (6 hours)
    const odeData = solveODE(model, 360, 0.5);

    // Run Gillespie SSA for comparison
    const ssaData = gillespieSSA(model, 360, 30000);
    const watchSeries = buildWatchSeries(model, 360, 0.5);

    _twinState.model = model;
    _twinState.odeData = odeData;
    _twinState.ssaData = ssaData;
    _twinState.watchSeries = watchSeries;
    _twinState.running = true;
    _twinState.paused = false;
    _twinState.startTime = performance.now();
    _twinState.timeIndex = 0;

    // Start animation loop
    animateTwin();

    return { circuit, model, odeData, ssaData };
  }

  function pauseTwin() {
    _twinState.paused = !_twinState.paused;
    if (!_twinState.paused && _twinState.running) {
      _twinState.startTime = performance.now() - (_twinState.timeIndex / _twinState.odeData.length) * 6000;
      animateTwin();
    }
  }

  function stopTwin() {
    resetTwin();
    updateUI(0, 0, 0, 0, 0);
  }

  /** Animation frame loop */
  function animateTwin() {
    if (!_twinState.running || _twinState.paused) return;

    const data = _twinState.odeData;
    if (!data || data.length === 0) return;

    const elapsed = (performance.now() - _twinState.startTime) / 1000; // seconds
    const simTime = elapsed * _twinState.timeScale; // sim minutes
    
    // Find current index in ODE data
    let idx = data.findIndex(d => d.t >= simTime);
    if (idx < 0) idx = data.length - 1;
    _twinState.timeIndex = idx;

    const point = data[idx];
    const model = _twinState.model;
    const maxProtein = model.protein_ss_nM * 1.2;

    // Update history for timeline
    const hist = _twinState.canvasHistory;
    hist.mRNA.push(point.mRNA_nM);
    hist.protein.push(point.protein_nM);
    hist.growth.push(point.growth);
    if (hist.mRNA.length > _twinState.maxHistory) {
      hist.mRNA.shift();
      hist.protein.shift();
      hist.growth.shift();
    }

    // Update UI elements
    updateUI(
      point.mRNA_nM,
      point.protein_nM,
      point.growth,
      point.fluorescence,
      point.t
    );

    _twinState.liveWatchSnapshot = getLiveWatchSnapshot(model, _twinState.watchSeries, idx, point.t);
    _emitTwinWatch(_twinState.liveWatchSnapshot);

    // Draw canvas
    drawTimeline(hist, model);

    // Continue if not at end
    if (idx < data.length - 1) {
      _twinState.animFrame = requestAnimationFrame(animateTwin);
    } else {
      _twinState.running = false;
      _emitTwinWatch(_twinState.liveWatchSnapshot);
    }
  }

  /** Update DOM meters and molecule visuals */
  function updateUI(mRNA_nM, protein_nM, growth_h, fluorescence, simTime) {
    const $ = s => document.querySelector(s);

    // Meters
    const maxMrna = 50;     // ~max mRNA nM
    const maxProt = 5000;   // ~max protein nM
    const maxGrowth = 2;    // max h⁻¹
    const fluorUnit = _reporterAnchor ? (_reporterAnchor.unit || 'MEFL') : 'RFU';
    const maxFluor = _reporterAnchor ? Math.max(1, fluorescence * 1.25) : 200000;

    const setMeter = (fillId, valId, val, max, unit) => {
      const fill = $(fillId);
      const txt  = $(valId);
      if (fill) fill.style.width = Math.min(100, (val / max) * 100) + '%';
      if (txt) txt.textContent = val < 1000 ? val.toFixed(1) + ' ' + unit : (val / 1000).toFixed(1) + 'k ' + unit;
    };

    setMeter('#simMeterMrna', '#simMeterMrnaVal', mRNA_nM, maxMrna, 'nM');
    setMeter('#simMeterProtein', '#simMeterProteinVal', protein_nM, maxProt, 'nM');
    setMeter('#simMeterGrowth', '#simMeterGrowthVal', growth_h, maxGrowth, 'h⁻¹');
    setMeter('#simMeterFluor', '#simMeterFluorVal', fluorescence, maxFluor, fluorUnit);

    // Cell molecules animation
    const intensity = Math.min(1, protein_nM / maxProt);
    const mrnaIntensity = Math.min(1, mRNA_nM / maxMrna);

    const setActive = (id, active) => {
      const el = $(id);
      if (el) el.classList.toggle('active', active);
    };

    setActive('#simMolMrna', mrnaIntensity > 0.1);
    setActive('#simMolProtein', intensity > 0.1);
    setActive('#simMolMetab', intensity > 0.05);
    setActive('#simRibosome', mrnaIntensity > 0.1);

    // Cell membrane glow
    const membrane = $('#simCellMembrane');
    if (membrane) membrane.classList.toggle('active', intensity > 0.1);

    // Molecule sizes based on concentration
    const mrna = $('#simMolMrna');
    if (mrna) {
      const s = 6 + mrnaIntensity * 10;
      mrna.style.width = s + 'px';
      mrna.style.height = s + 'px';
    }
    const prot = $('#simMolProtein');
    if (prot) {
      const s = 8 + intensity * 14;
      prot.style.width = s + 'px';
      prot.style.height = s + 'px';
      // Fluorescence glow for reporters
      if (fluorescence > 100) {
        prot.style.boxShadow = `0 0 ${Math.min(20, fluorescence / 5000)}px #3fb950`;
      }
    }

    // Timeline info
    const info = $('#simTimelineInfo');
    if (info) {
      const hr = (simTime / 60).toFixed(1);
      const st = _twinState.running ? (_twinState.paused ? 'Pausado' : 'Simulando') : 'Completado';
      info.textContent = `t = ${hr} h (${simTime.toFixed(0)} min) | ${st} | Prot: ${protein_nM.toFixed(1)} nM`;
    }

    // Status dot
    const dot = $('#simCircuitDot');
    if (dot) {
      dot.classList.toggle('active', !_twinState.running && protein_nM > 0);
      dot.classList.toggle('running', _twinState.running && !_twinState.paused);
    }

    // Live badge
    const badge = $('#simTwinLive');
    if (badge) badge.classList.toggle('active', _twinState.running);
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §8 — CANVAS TIMELINE RENDERER
     Real sparkline graph of mRNA, Protein, Growth over time
     ═══════════════════════════════════════════════════════════════════════════ */
  function drawTimeline(history, model) {
    const canvas = document.getElementById('simTimelineCanvas');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const pad = { top: 8, bottom: 16, left: 4, right: 4 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // Clear
    ctx.clearRect(0, 0, W, H);

    // Background grid
    ctx.strokeStyle = '#21262d';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 5; i++) {
      const y = pad.top + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
    }

    const drawLine = (data, color, maxVal) => {
      if (data.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = pad.left + (i / (data.length - 1)) * plotW;
        const y = pad.top + plotH - (Math.min(data[i], maxVal) / maxVal) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Glow effect
      ctx.strokeStyle = color + '40';
      ctx.lineWidth = 3;
      ctx.stroke();
    };

    // Draw lines: mRNA (green), Protein (blue), Growth (yellow)
    const maxMrna = Math.max(20, ...history.mRNA) * 1.2;
    const maxProt = Math.max(100, ...history.protein) * 1.2;
    const maxGrow = 2;

    drawLine(history.mRNA, '#3fb950', maxMrna);
    drawLine(history.protein, '#58a6ff', maxProt);
    drawLine(history.growth, '#d29922', maxGrow);

    // Axis labels
    ctx.fillStyle = '#484f58';
    ctx.font = '8px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(maxMrna.toFixed(0) + ' nM', pad.left + 2, pad.top + 8);
    ctx.textAlign = 'right';
    ctx.fillText('0', W - pad.right - 2, H - pad.bottom + 10);

    // Current values at right edge
    if (history.mRNA.length > 0) {
      const last = history.mRNA.length - 1;
      ctx.textAlign = 'right';
      ctx.font = '7px monospace';
      ctx.fillStyle = '#3fb950';
      ctx.fillText(history.mRNA[last].toFixed(1), W - pad.right - 2, pad.top + 10);
      ctx.fillStyle = '#58a6ff';
      ctx.fillText(history.protein[last].toFixed(0), W - pad.right - 2, pad.top + 20);
    }
  }

  /** Update the circuit parts visualization from parsed circuit */
  function renderCircuitParts(circuit) {
    const container = document.getElementById('simCircuitParts');
    const diagram = document.getElementById('simCircuitDiagram');
    if (!container || !circuit) return;

    // Parts flow
    let html = '';
    circuit.allParts.forEach((part, i) => {
      if (i > 0) html += '<span class="sim-part-arrow">→</span>';
      const cls = part.type || 'other';
      const icons = { promoter: '▶', rbs: '●', cds: '█', terminator: '⊣' };
      html += `<div class="sim-part-chip ${cls}" title="${part.name}">${icons[cls] || '?'} ${part.name}</div>`;
    });
    container.innerHTML = html;

    // Update diagram
    if (diagram) {
      diagram.innerHTML = `
        <div style="display:flex;align-items:center;gap:2px;padding:4px 0;overflow-x:auto;">
          ${circuit.allParts.map((p, i) => {
            const colors = { promoter: '#3fb950', rbs: '#58a6ff', cds: '#d29922', terminator: '#f85149' };
            const c = colors[p.type] || '#8b949e';
            const shapes = {
              promoter: `<svg width="28" height="20"><polygon points="4,16 4,4 24,10" fill="${c}" opacity="0.8"/></svg>`,
              rbs: `<svg width="20" height="20"><circle cx="10" cy="10" r="6" fill="${c}" opacity="0.8"/></svg>`,
              cds: `<svg width="36" height="20"><rect x="2" y="3" width="28" height="14" rx="3" fill="${c}" opacity="0.8"/><polygon points="30,3 36,10 30,17" fill="${c}" opacity="0.8"/></svg>`,
              terminator: `<svg width="20" height="20"><line x1="10" y1="4" x2="10" y2="16" stroke="${c}" stroke-width="2.5"/><line x1="4" y1="4" x2="16" y2="4" stroke="${c}" stroke-width="2.5"/></svg>`,
            };
            return `<div style="display:flex;flex-direction:column;align-items:center;gap:1px;" title="${p.name}">
              ${shapes[p.type] || `<div style="width:16px;height:16px;background:${c};border-radius:3px;"></div>`}
              <span style="font-size:7px;color:${c};max-width:50px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p.name.replace('BBa_','')}</span>
            </div>`;
          }).join('<span style="color:#30363d;font-size:10px;margin:0 1px;">→</span>')}
        </div>
        <div style="font-size:9px;color:#8b949e;margin-top:4px;">
          Circuito: <span style="color:#e6edf3;font-weight:600;">${circuit.name}</span>
          &nbsp;|&nbsp; ${circuit.organism} &nbsp;|&nbsp; ${circuit.biosafety}
        </div>
      `;
    }
  }

  function applyReporterAnchor(anchor) {
    if (!anchor || !(Number(anchor.fluorescencePerNM) > 0)) {
      throw new Error('Reporter anchor needs a positive fluorescencePerNM.');
    }
    _reporterAnchor = {
      fluorescencePerNM: Number(anchor.fluorescencePerNM),
      unit: anchor.unit || 'MEFL',
      gene: anchor.gene || null,
      source: anchor.source || 'absolute-calibration',
    };
    return { ..._reporterAnchor };
  }

  function clearReporterAnchor() {
    _reporterAnchor = null;
  }

  function getReporterAnchor() {
    return _reporterAnchor ? { ..._reporterAnchor } : null;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §9 — PUBLIC API
     ═══════════════════════════════════════════════════════════════════════════ */
  return {
    VERSION,
    // Core
    parseCircuit,
    buildModel,
    solveODE,
    gillespieSSA,
    createDebugSession,
    runDebugToTime,
    debugStepForward,
    debugStepIntoReaction,
    resetDebugSession,
    sensitivityAnalysis,
    analyzeDecisionCabin,
    analyzeSteadyStates,
    PARAMS,
    applyReporterAnchor,
    clearReporterAnchor,
    getReporterAnchor,

    // Digital Twin
    startDigitalTwin,
    pauseTwin,
    stopTwin,
    resetTwin,
    renderCircuitParts,
    subscribeTwinWatch,
    getLiveWatchSnapshot,

    // State access
    get state() { return _twinState; },
    get isRunning() { return _twinState.running; },
  };
})();
if (typeof window !== 'undefined') window.SimEngine = SimEngine;
if (typeof module === 'object' && module.exports) module.exports = SimEngine;
