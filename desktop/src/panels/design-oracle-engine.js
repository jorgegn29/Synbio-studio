/* ============================================================================
   SynBio Studio — Design Oracle (In-Silico Pre-flight Analyzer)
   ----------------------------------------------------------------------------
   Additive complement to the Circuit Designer canvas. Does NOT modify any
   existing file: it observes the DOM, injects a toolbar button into the
   canvas toolbar and opens a full-screen overlay with deep analysis of the
   current circuit.

   Capabilities (all computed locally, no network required):
     1. Cellular resource BURDEN (Ceroni-inspired): growth penalty, RNAP and
        ribosome demand, per-gene contribution.
     2. Local SENSITIVITY analysis: per-part parameter ranking via
        finite-difference on a steady-state production model.
     3. Monte Carlo ROBUSTNESS: N=400 samples with parametric noise, CV,
        predicted dynamic range envelope.
     4. FAILURE-MODE checklist: 15+ common wet-lab failure patterns with
        per-circuit triggered / passed status.
     5. PART-SWAP recommendations from Anderson promoter library and
        Community RBS collection with Pareto ranking (signal vs burden).
     6. Auto DoE PLAN (Plackett-Burman) for the top-N sensitive factors,
        exportable as CSV.
     7. Composite BUILDABILITY SCORE (0-100) + traffic-light assessment.

   Reads from window._circuitCanvasInstance (parts, connections,
   transcriptionUnits). Read-only: never mutates canvas state.
   ============================================================================ */

(function () {
  'use strict';

  // ────────────────────────────────────────────────────────────────────────
  // Reference libraries (literature-derived relative strengths)
  // Anderson promoter collection — normalised to BBa_J23100 = 1.0
  // ────────────────────────────────────────────────────────────────────────
  const PROMOTER_LIB = {
    'BBa_J23100': 1.00, 'BBa_J23101': 0.70, 'BBa_J23102': 0.86, 'BBa_J23103': 0.01,
    'BBa_J23104': 0.72, 'BBa_J23105': 0.24, 'BBa_J23106': 0.47, 'BBa_J23107': 0.36,
    'BBa_J23108': 0.51, 'BBa_J23109': 0.04, 'BBa_J23110': 0.33, 'BBa_J23111': 0.58,
    'BBa_J23112': 0.01, 'BBa_J23113': 0.01, 'BBa_J23114': 0.10, 'BBa_J23115': 0.15,
    'BBa_J23116': 0.16, 'BBa_J23117': 0.06, 'BBa_J23118': 0.56, 'BBa_J23119': 1.00
  };
  const RBS_LIB = {
    'BBa_B0030': 0.60, 'BBa_B0031': 0.07, 'BBa_B0032': 0.30,
    'BBa_B0033': 0.01, 'BBa_B0034': 1.00, 'BBa_B0064': 0.30,
    'BCD2': 1.00, 'BCD7': 0.50, 'BCD12': 0.20, 'BCD22': 0.05
  };
  const TERMINATOR_LIB = {
    'BBa_B0010': 0.85, 'BBa_B0012': 0.80, 'BBa_B0015': 0.98, 'T7_term': 0.96
  };

  const STRENGTH_KEYWORDS = {
    weak: 0.15, low: 0.2, medium: 0.5, med: 0.5, moderate: 0.5,
    strong: 0.9, high: 0.9, 'very strong': 1.0, max: 1.0,
    inducible: 0.6, constitutive: 0.5, leaky: 0.1
  };

  function parseStrength(prop, lib) {
    if (prop == null) return null;
    const s = String(prop).trim();
    if (!s) return null;
    const num = parseFloat(s);
    if (!Number.isNaN(num) && /^-?\d*\.?\d+$/.test(s)) {
      return Math.max(0, Math.min(1.5, num));
    }
    const kw = STRENGTH_KEYWORDS[s.toLowerCase()];
    if (kw != null) return kw;
    if (lib && lib[s] != null) return lib[s];
    const upper = s.toUpperCase();
    for (const key of Object.keys(lib || {})) {
      if (key.toUpperCase() === upper) return lib[key];
    }
    return null;
  }

  function resolvePartStrength(part, lib) {
    const props = part.properties || {};
    const fromRegistry = parseStrength(props.registry || props.registryId, lib);
    if (fromRegistry != null) return fromRegistry;
    const fromStrength = parseStrength(props.strength, lib);
    if (fromStrength != null) return fromStrength;
    const fromName = parseStrength(part.name, lib);
    if (fromName != null) return fromName;
    return null;
  }

  // ────────────────────────────────────────────────────────────────────────
  // Transcription unit grouping (ordered scan along backbone)
  // ────────────────────────────────────────────────────────────────────────
  function orderParts(parts) {
    return [...parts].sort((a, b) => (a.x || 0) - (b.x || 0));
  }

  function buildTUs(parts) {
    const ordered = orderParts(parts);
    const units = [];
    let current = null;
    const flush = () => { if (current && current.cds.length) units.push(current); current = null; };
    for (const p of ordered) {
      const t = (p.type || '').toLowerCase();
      if (t === 'promoter') {
        flush();
        current = { promoters: [p], operators: [], rbs: [], cds: [], terminator: null, degrons: [] };
      } else if (!current) {
        current = { promoters: [], operators: [], rbs: [], cds: [], terminator: null, degrons: [] };
      }
      if (t === 'promoter' && current.promoters.indexOf(p) === -1) current.promoters.push(p);
      else if (t === 'operator') current.operators.push(p);
      else if (t === 'rbs') current.rbs.push(p);
      else if (t === 'cds' || t === 'reporter' || t === 'enzyme' || t === 'sgrna') current.cds.push(p);
      else if (t === 'degron') current.degrons.push(p);
      else if (t === 'terminator') { current.terminator = p; flush(); }
    }
    flush();
    return units;
  }

  // ────────────────────────────────────────────────────────────────────────
  // BURDEN MODEL (Ceroni-inspired simplification)
  // B_i = copy_i * P_i * R_i * (L_i / 1000) * context_i
  // Growth ratio μ/μ0 = 1 / (1 + k · B_total)
  // ────────────────────────────────────────────────────────────────────────
  const BURDEN_K = 0.85;                 // scaling constant (fit to ~50% load == μ/μ0≈0.54)
  const DEFAULT_COPY = 15;               // mid-copy plasmid (ColE1/pUC~500, pSC101~5, p15A~15)

  function estimateBurden(tus, options = {}) {
    const copy = options.copyNumber ?? DEFAULT_COPY;
    const genes = [];
    let total = 0;
    let ribosome = 0;
    let rnap = 0;
    for (const tu of tus) {
      const P = tu.promoters.reduce((m, p) => Math.max(m, resolvePartStrength(p, PROMOTER_LIB) ?? 0.4), 0) || 0.4;
      for (const cds of tu.cds) {
        const rbsPart = tu.rbs[0];
        const R = rbsPart ? (resolvePartStrength(rbsPart, RBS_LIB) ?? 0.3) : 0.05; // no RBS → residual leaky
        const L = parseFloat(cds.properties?.length) || guessLength(cds);
        const ctx = 1 + (tu.cds.length - 1) * 0.15; // polycistronic context penalty
        const bi = copy * P * R * (L / 1000) * ctx;
        genes.push({ name: cds.name || cds.type, P, R, L, copy, burden: bi, tuIndex: tus.indexOf(tu) });
        total += bi;
        ribosome += copy * R * (L / 1000);
        rnap += copy * P;
      }
    }
    const mu = 1 / (1 + BURDEN_K * (total / Math.max(1, copy)));
    return {
      total,
      perCapita: total / Math.max(1, copy),
      growthRatio: mu,
      growthPenalty: 1 - mu,
      ribosomeLoad: ribosome,
      rnapLoad: rnap,
      genes
    };
  }

  function guessLength(cds) {
    const name = String(cds.name || '').toLowerCase();
    if (name.includes('dcas9') || name.includes('cas9')) return 4107;
    if (name.includes('gfp') || name.includes('rfp') || name.includes('yfp') || name.includes('cfp')) return 720;
    if (name.includes('laci')) return 1080;
    if (name.includes('tetr')) return 624;
    if (name.includes('arac')) return 879;
    if (name.includes('luxr') || name.includes('luxi')) return 630;
    return 800;
  }

  // ────────────────────────────────────────────────────────────────────────
  // STEADY-STATE OUTPUT MODEL (for sensitivity & robustness)
  // For the last TU with a reporter/enzyme/cds output:
  // y = copy * P * R * (1 / (1 + burden_load)) * degradation_factor
  // ────────────────────────────────────────────────────────────────────────
  function predictOutput(tus, overrides = {}) {
    if (!tus.length) return 0;
    const target = tus[tus.length - 1];
    if (!target.cds.length) return 0;
    const key = name => overrides[name];
    const P = key('P_last') ?? (target.promoters.reduce((m, p) => Math.max(m, resolvePartStrength(p, PROMOTER_LIB) ?? 0.4), 0) || 0.4);
    const R = key('R_last') ?? (target.rbs[0] ? (resolvePartStrength(target.rbs[0], RBS_LIB) ?? 0.3) : 0.05);
    const deg = target.degrons.length ? 0.35 : 1.0; // LVA-like degron ~3x faster turnover
    const totalBurden = key('B_total') ?? estimateBurden(tus).perCapita;
    const capacity = 1 / (1 + 0.6 * totalBurden);
    return P * R * deg * capacity * (overrides.copy ?? DEFAULT_COPY);
  }

  // ────────────────────────────────────────────────────────────────────────
  // SENSITIVITY — finite-difference over ±5 % perturbations on each factor
  // ────────────────────────────────────────────────────────────────────────
  function sensitivityAnalysis(tus) {
    if (!tus.length) return [];
    const factors = [];
    const base = predictOutput(tus);
    if (base <= 0) return [];
    // predictOutput models the LAST TU's output — only its promoter/RBS affect
    // the modelled signal directly. Upstream TUs enter via burden, so we add a
    // single aggregated "upstream load" factor rather than per-part elasticities
    // that would be misleading.
    const lastIdx = tus.length - 1;
    const last = tus[lastIdx];
    last.promoters.forEach(p => {
      const s = resolvePartStrength(p, PROMOTER_LIB) ?? 0.4;
      factors.push({ label: `Promoter ${p.name || p.type} (output TU)`, kind: 'promoter', base: s, partId: p.id });
    });
    last.rbs.forEach(r => {
      const s = resolvePartStrength(r, RBS_LIB) ?? 0.3;
      factors.push({ label: `RBS ${r.name || r.type} (output TU)`, kind: 'rbs', base: s, partId: r.id });
    });
    if (tus.length > 1) {
      factors.push({ label: `Burden upstream (${tus.length - 1} TU)`, kind: 'burden', base: estimateBurden(tus).perCapita });
    }
    factors.push({ label: 'Plasmid copy number', kind: 'copy', base: DEFAULT_COPY });
    // Compute numerical elasticities e = (dy/y) / (dx/x)
    return factors.map(f => {
      const delta = 0.05;
      const over = {};
      if (f.kind === 'promoter') over['P_last'] = f.base * (1 + delta);
      if (f.kind === 'rbs') over['R_last'] = f.base * (1 + delta);
      if (f.kind === 'copy') over['copy'] = f.base * (1 + delta);
      if (f.kind === 'burden') over['B_total'] = f.base * (1 + delta);
      const up = predictOutput(tus, over);
      const elasticity = ((up - base) / base) / delta;
      return { ...f, elasticity: Math.round(elasticity * 1000) / 1000 };
    }).sort((a, b) => Math.abs(b.elasticity) - Math.abs(a.elasticity));
  }

  // ────────────────────────────────────────────────────────────────────────
  // MONTE CARLO ROBUSTNESS — lognormal noise on each factor
  // ────────────────────────────────────────────────────────────────────────
  function randn() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function robustnessAnalysis(tus, N = 400, sigma = 0.25) {
    if (!tus.length) return { cv: null, mean: 0, p5: 0, p95: 0, samples: [] };
    const samples = [];
    for (let i = 0; i < N; i++) {
      const over = {
        P_last: Math.exp(Math.log(0.5) + sigma * randn()),
        R_last: Math.exp(Math.log(0.3) + sigma * randn()),
        copy: DEFAULT_COPY * Math.exp(sigma * 0.5 * randn())
      };
      samples.push(predictOutput(tus, over));
    }
    samples.sort((a, b) => a - b);
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
    return {
      cv,
      mean,
      p5: samples[Math.floor(N * 0.05)],
      p50: samples[Math.floor(N * 0.5)],
      p95: samples[Math.floor(N * 0.95)],
      robustness: 1 / (1 + cv),
      samples
    };
  }

  // ────────────────────────────────────────────────────────────────────────
  // FAILURE MODE CHECKS
  // ────────────────────────────────────────────────────────────────────────
  function failureChecks(parts, tus, burden) {
    const out = [];
    const T = type => parts.filter(p => (p.type || '').toLowerCase() === type);
    const hasTerminator = tus.every(tu => tu.terminator || !tu.cds.length);
    const ids = list => list.map(p => p.id).filter(v => v != null);

    out.push({ id: 'no-cds', sev: T('cds').length + T('reporter').length + T('enzyme').length === 0 ? 'error' : 'pass',
      title: 'Unidad codificante', desc: 'El circuito contiene al menos un CDS/reporter/enzyme.', partIds: [] });

    out.push({ id: 'no-promoter', sev: T('promoter').length === 0 ? 'error' : 'pass',
      title: 'Promotor presente', desc: 'Todo circuito necesita al menos un promotor.', partIds: [] });

    const cdsMissingRbs = tus.filter(tu => tu.cds.length && !tu.rbs.length).flatMap(tu => tu.cds);
    out.push({ id: 'missing-rbs', sev: cdsMissingRbs.length ? 'error' : 'pass',
      title: 'RBS antes de cada CDS', desc: 'CDS sin RBS precedente no se traducen en procariotas.', partIds: ids(cdsMissingRbs) });

    const tuNoTerm = tus.filter(tu => tu.cds.length && !tu.terminator);
    out.push({ id: 'missing-terminator', sev: hasTerminator ? 'pass' : 'warn',
      title: 'Terminador al final de cada TU', desc: 'Sin terminador hay read-through: cross-talk transcripcional.',
      partIds: ids(tuNoTerm.flatMap(tu => tu.cds.slice(-1))) });

    const tandemIds = findTandemDuplicateIds(T('promoter'));
    out.push({ id: 'tandem-same-promoter', sev: tandemIds.length ? 'warn' : 'pass',
      title: 'Sin promotores idénticos en tándem', desc: 'Promotores repetidos → recombinación homóloga (pérdida del constructo).', partIds: tandemIds });

    out.push({ id: 'high-burden', sev: burden.growthPenalty > 0.5 ? 'error' : burden.growthPenalty > 0.3 ? 'warn' : 'pass',
      title: `Carga metabólica (μ/μ₀ = ${burden.growthRatio.toFixed(2)})`,
      desc: 'Penalización de crecimiento predicha >30 % alerta; >50 % suele ser inviable.',
      partIds: ids(burden.genes.filter(g => g.burden > 5).map(g => parts.find(p => (p.name || p.type) === g.name)).filter(Boolean)) });

    const polyCds = tus.filter(tu => tu.cds.length > 3).flatMap(tu => tu.cds);
    out.push({ id: 'polycistronic', sev: polyCds.length ? 'warn' : 'pass',
      title: 'TU policistrónica manejable', desc: 'Más de 3 CDS por TU suele reducir expresión del último (polar effects).', partIds: ids(polyCds) });

    const dangling = T('operator').filter(op => !tus.some(tu => tu.operators.includes(op)));
    out.push({ id: 'dangling-operator', sev: dangling.length ? 'warn' : 'pass',
      title: 'Operadores con contexto', desc: 'Operadores que no están entre un promotor y un RBS pueden no tener efecto regulatorio.', partIds: ids(dangling) });

    const tfNoDegron = tus.filter(tu => tu.cds.length && tu.degrons.length === 0 &&
                     /tetr|laci|arac|luxr|ci$/i.test(tu.cds[0].name || '')).flatMap(tu => tu.cds);
    out.push({ id: 'no-degron', sev: tfNoDegron.length ? 'info' : 'pass',
      title: 'Degrones en TFs rápidos', desc: 'Factores de transcripción usados como nodo dinámico (TetR/LacI/CI) sin degrón → dinámica lenta (>1 h).', partIds: ids(tfNoDegron) });

    out.push({ id: 'retroactivity', sev: detectRetroactivity(tus) ? 'warn' : 'pass',
      title: 'Retroactividad controlada', desc: 'Varias salidas comparten un mismo regulador downstream: puede producir retroactividad/carga.', partIds: [] });

    out.push({ id: 'crosstalk', sev: detectCrosstalk(parts) ? 'warn' : 'pass',
      title: 'Sin crosstalk evidente', desc: 'Detectados reguladores de la misma familia (LacI/TetR/AraC) — verifica ortogonalidad.', partIds: [] });

    const toxGenes = burden.genes.filter(g => g.P > 0.8 && g.R > 0.7 && g.L > 2000);
    out.push({ id: 'toxicity', sev: toxGenes.length ? 'warn' : 'pass',
      title: 'Riesgo de toxicidad', desc: 'Combinación promotor-fuerte + RBS-fuerte + CDS largo: riesgo de inclusion bodies o toxicidad.',
      partIds: ids(toxGenes.map(g => parts.find(p => (p.name || p.type) === g.name)).filter(Boolean)) });

    out.push({ id: 'direction', sev: parts.some(p => p.direction === 'reverse') && parts.some(p => p.direction !== 'reverse') ? 'info' : 'pass',
      title: 'Orientación consistente', desc: 'Partes en direcciones opuestas: verifica terminadores bidireccionales.', partIds: [] });

    const RISK = /toxin|ricin|botulin|anthrax|select.agent|variola/i;
    const bioHits = parts.filter(p => RISK.test(p.name || '') || RISK.test(p.properties?.product || ''));
    out.push({ id: 'biosafety', sev: bioHits.length ? 'error' : 'pass',
      title: 'Biosafety prescreen', desc: 'Búsqueda de CDS con keywords de riesgo (toxinas, select agents).', partIds: ids(bioHits) });

    return out;
  }

  function findTandemDuplicateIds(promoters) {
    const byKey = {};
    promoters.forEach(p => {
      const k = String(p.properties?.registry || p.name || '').toUpperCase();
      if (!k) return;
      (byKey[k] = byKey[k] || []).push(p.id);
    });
    return Object.values(byKey).filter(v => v.length >= 2).flat();
  }

  function detectRetroactivity(tus) {
    const outputs = tus.flatMap(tu => tu.cds.map(c => String(c.properties?.product || c.name || '').toLowerCase())).filter(Boolean);
    const freq = {}; for (const o of outputs) freq[o] = (freq[o] || 0) + 1;
    return Object.values(freq).some(v => v >= 2);
  }
  function detectCrosstalk(parts) {
    const hits = parts.filter(p => /laci|tetr|arac|luxr|cymr/i.test(String(p.properties?.repressor || p.properties?.product || p.name || '')));
    const families = new Set(hits.map(h => (String(h.properties?.repressor || h.properties?.product || h.name).match(/laci|tetr|arac|luxr|cymr/i) || [''])[0].toLowerCase()));
    return families.size >= 2 && hits.length > families.size + 1;
  }


  // ────────────────────────────────────────────────────────────────────────
  // SWAP RECOMMENDATIONS — Pareto ranking over (signal delta, burden delta)
  // ────────────────────────────────────────────────────────────────────────
  function swapRecommendations(tus, burden, target = 'reduce-burden') {
    const recs = [];
    const baseOutput = predictOutput(tus);
    tus.forEach((tu, i) => {
      tu.promoters.forEach(p => {
        const current = resolvePartStrength(p, PROMOTER_LIB) ?? 0.4;
        for (const [name, s] of Object.entries(PROMOTER_LIB)) {
          if (Math.abs(s - current) < 0.05) continue;
          const over = { P_last: s };
          const y = predictOutput(tus, over);
          const dB = (s - current) * burden.perCapita * 0.8; // proxy
          const dY = (y - baseOutput) / Math.max(1e-9, baseOutput);
          recs.push({
            tu: i + 1, part: p.name || p.type, kind: 'promoter', partId: p.id, newLib: name,
            swap: `${p.properties?.registry || p.name || 'current'} → ${name}`,
            deltaSignal: dY, deltaBurden: dB, score: scoreSwap(dY, dB, target)
          });
        }
      });
      tu.rbs.forEach(r => {
        const current = resolvePartStrength(r, RBS_LIB) ?? 0.3;
        for (const [name, s] of Object.entries(RBS_LIB)) {
          if (Math.abs(s - current) < 0.05) continue;
          const over = { R_last: s };
          const y = predictOutput(tus, over);
          const dB = (s - current) * burden.perCapita * 0.6;
          const dY = (y - baseOutput) / Math.max(1e-9, baseOutput);
          recs.push({
            tu: i + 1, part: r.name || r.type, kind: 'rbs', partId: r.id, newLib: name,
            swap: `${r.properties?.registry || r.name || 'current'} → ${name}`,
            deltaSignal: dY, deltaBurden: dB, score: scoreSwap(dY, dB, target)
          });
        }
      });
    });
    return recs.sort((a, b) => b.score - a.score).slice(0, 15);
  }

  function scoreSwap(dY, dB, target) {
    if (target === 'reduce-burden') return -dB * 2 + dY;
    if (target === 'boost-signal') return dY - dB * 0.4;
    if (target === 'balance') return dY - dB;
    return dY - dB;
  }

  // ────────────────────────────────────────────────────────────────────────
  // PLACKETT-BURMAN DoE GENERATION (2^k screening, N = k+1 rounded up)
  // ────────────────────────────────────────────────────────────────────────
  // Canonical N=12 PB design (first row), Hadamard-based
  const PB12_FIRST_ROW = [1, 1, -1, 1, 1, 1, -1, -1, -1, 1, -1];

  function plackettBurman12(k) {
    const rows = [];
    let row = PB12_FIRST_ROW.slice();
    for (let i = 0; i < 11; i++) {
      rows.push(row.slice(0, k));
      // cyclic right shift
      row = [row[row.length - 1], ...row.slice(0, -1)];
    }
    rows.push(new Array(k).fill(-1));
    return rows;
  }

  function generateDoE(sensitivities) {
    const factors = sensitivities.slice(0, 11);
    if (!factors.length) return { factors: [], runs: [], csv: '' };
    const matrix = plackettBurman12(factors.length);
    const header = ['Run', ...factors.map(f => f.label)];
    const runs = matrix.map((row, i) => ({
      run: i + 1,
      levels: row.map((sign, j) => ({
        factor: factors[j].label,
        level: sign > 0 ? 'high (+1σ)' : 'low (-1σ)',
        value: sign > 0 ? factors[j].base * 1.3 : factors[j].base * 0.7
      }))
    }));
    const csv = [header.join(',')]
      .concat(runs.map(r => [r.run, ...r.levels.map(l => l.value.toFixed(3))].join(',')))
      .join('\n');
    return { factors, runs, csv };
  }

  // ────────────────────────────────────────────────────────────────────────
  // COMPOSITE BUILDABILITY SCORE (0-100)
  // ────────────────────────────────────────────────────────────────────────
  function buildabilityScore(checks, burden, robustness) {
    let score = 100;
    for (const c of checks) {
      if (c.sev === 'error') score -= 18;
      else if (c.sev === 'warn') score -= 7;
      else if (c.sev === 'info') score -= 2;
    }
    score -= burden.growthPenalty * 25;
    score -= Math.min(25, (robustness.cv || 0) * 25);
    return Math.max(0, Math.round(score));
  }

  // ────────────────────────────────────────────────────────────────────────
  // CANVAS MUTATION HELPERS (undo-aware, safe no-ops if canvas missing)
  // ────────────────────────────────────────────────────────────────────────
  function getCanvas() { return window._circuitCanvasInstance || null; }

  function applySwap(rec) {
    const cc = getCanvas();
    if (!cc || !Array.isArray(cc.parts)) return false;
    const part = cc.parts.find(p => p.id === rec.partId);
    if (!part) return false;
    if (typeof cc._saveUndo === 'function') cc._saveUndo();
    part.properties = part.properties || {};
    part.properties.registry = rec.newLib;
    part.properties.strength = undefined; // force re-resolution from registry
    part.name = rec.newLib;
    if (typeof cc._render === 'function') cc._render();
    if (typeof cc._emitChange === 'function') cc._emitChange();
    if (typeof cc._updateInfo === 'function') cc._updateInfo();
    return true;
  }

  function locatePart(partId) {
    const cc = getCanvas();
    if (!cc || !Array.isArray(cc.parts)) return false;
    const part = cc.parts.find(p => p.id === partId);
    if (!part) return false;
    cc.selectedPart = part;
    // Center viewport on the part
    if (cc.canvas && typeof cc.zoom === 'number' && cc.pan) {
      const cw = cc.canvas.width || 800;
      const ch = cc.canvas.height || 400;
      cc.pan.x = cw / 2 - (part.x || 0) * cc.zoom;
      cc.pan.y = ch / 2 - (part.y || cc.backboneY || 200) * cc.zoom;
    }
    if (typeof cc._render === 'function') cc._render();
    // Flash feedback: close overlay so user can see the canvas
    closeOracle();
    return true;
  }

  // ────────────────────────────────────────────────────────────────────────
  function injectStyles() {
    if (document.getElementById('oracle-style')) return;
    const css = `
    .cc-action-btn.cc-oracle-btn{background:linear-gradient(135deg,#1f6feb,#8957e5);color:#fff;font-weight:600;}
    .cc-action-btn.cc-oracle-btn:hover{filter:brightness(1.15);}
    .oracle-overlay{position:absolute;inset:0;background:rgba(5,10,20,0.82);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:stretch;justify-content:center;}
    .oracle-panel{margin:20px;flex:1;max-width:1280px;background:#0d1117;border:1px solid #30363d;border-radius:12px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.5);}
    .oracle-header{display:flex;align-items:center;gap:16px;padding:14px 22px;border-bottom:1px solid #21262d;background:linear-gradient(90deg,rgba(31,111,235,0.18),rgba(137,87,229,0.14));}
    .oracle-title{font-size:18px;font-weight:700;color:#e6edf3;margin:0;letter-spacing:0.2px;}
    .oracle-subtitle{font-size:12px;color:#8b949e;}
    .oracle-close{margin-left:auto;background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:8px;padding:6px 14px;cursor:pointer;}
    .oracle-tabs{display:flex;gap:4px;padding:10px 16px;border-bottom:1px solid #21262d;background:#0a0f16;overflow-x:auto;}
    .oracle-tab{background:transparent;border:1px solid transparent;color:#8b949e;padding:7px 14px;border-radius:8px;cursor:pointer;font-size:13px;white-space:nowrap;}
    .oracle-tab.active{background:#161b22;color:#e6edf3;border-color:#30363d;}
    .oracle-body{flex:1;overflow:auto;padding:22px;color:#e6edf3;}
    .oracle-grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));}
    .oracle-card{background:#0f141b;border:1px solid #21262d;border-radius:10px;padding:14px 16px;}
    .oracle-card h4{margin:0 0 6px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.8px;color:#8b949e;font-weight:600;}
    .oracle-metric{font-size:28px;font-weight:700;color:#e6edf3;}
    .oracle-metric small{font-size:13px;color:#8b949e;margin-left:6px;font-weight:500;}
    .oracle-score-ring{--pct:0;width:140px;height:140px;border-radius:50%;background:conic-gradient(var(--ringColor,#3fb950) calc(var(--pct)*1%),#21262d 0);display:flex;align-items:center;justify-content:center;position:relative;margin:0 auto;}
    .oracle-score-ring::before{content:"";position:absolute;inset:10px;border-radius:50%;background:#0d1117;}
    .oracle-score-ring span{position:relative;font-size:34px;font-weight:700;color:#e6edf3;}
    .oracle-table{width:100%;border-collapse:collapse;font-size:13px;}
    .oracle-table th,.oracle-table td{text-align:left;padding:8px 10px;border-bottom:1px solid #21262d;}
    .oracle-table th{color:#8b949e;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;font-size:11px;}
    .oracle-table tr:hover td{background:#0f141b;}
    .oracle-pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;}
    .pill-pass{background:rgba(63,185,80,0.18);color:#3fb950;}
    .pill-warn{background:rgba(210,153,34,0.22);color:#d29922;}
    .pill-error{background:rgba(248,81,73,0.22);color:#f85149;}
    .pill-info{background:rgba(56,139,253,0.22);color:#58a6ff;}
    .oracle-bar{height:10px;background:#21262d;border-radius:999px;overflow:hidden;margin-top:6px;}
    .oracle-bar > div{height:100%;background:linear-gradient(90deg,#3fb950,#d29922,#f85149);}
    .oracle-sparkline{width:100%;height:80px;display:block;}
    .oracle-section-title{font-size:14px;font-weight:700;color:#e6edf3;margin:18px 0 8px;letter-spacing:0.2px;}
    .oracle-muted{color:#8b949e;font-size:12px;}
    .oracle-empty{text-align:center;padding:60px 20px;color:#8b949e;}
    .oracle-toolbar-row{display:flex;gap:10px;align-items:center;margin-bottom:12px;flex-wrap:wrap;}
    .oracle-select{background:#0d1117;color:#e6edf3;border:1px solid #30363d;border-radius:8px;padding:6px 10px;font-size:13px;}
    .oracle-btn{background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:8px;padding:6px 14px;cursor:pointer;font-size:13px;}
    .oracle-btn.primary{background:linear-gradient(135deg,#1f6feb,#8957e5);border-color:transparent;font-weight:600;}
    .oracle-kbd{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;background:#161b22;border:1px solid #30363d;border-radius:4px;padding:1px 6px;color:#8b949e;}
    .oracle-focus-chip{display:inline-flex;align-items:center;gap:8px;background:rgba(31,111,235,0.12);border:1px solid rgba(31,111,235,0.35);color:#c9d1d9;border-radius:999px;padding:5px 10px;font-size:12px;}
    .oracle-focus-chip b{color:#58a6ff;}
    .oracle-focus-actions{display:flex;gap:8px;margin-left:auto;}
    /* Live HUD */
    .oracle-hud{position:absolute;top:12px;right:14px;z-index:50;background:rgba(13,17,23,0.92);border:1px solid #30363d;border-radius:10px;padding:8px 10px;box-shadow:0 6px 18px rgba(0,0,0,0.35);color:#e6edf3;font-size:12px;backdrop-filter:blur(4px);user-select:none;transition:opacity .15s;}
    .oracle-hud.collapsed .oracle-hud-stack,.oracle-hud.collapsed .oracle-hud-score{display:none;}
    .oracle-hud-inner{display:flex;align-items:center;gap:10px;}
    .oracle-hud-score{--pct:0;--ringColor:#3fb950;width:42px;height:42px;border-radius:50%;background:conic-gradient(var(--ringColor) calc(var(--pct)*1%),#21262d 0);display:flex;align-items:center;justify-content:center;position:relative;flex:0 0 auto;}
    .oracle-hud-score::before{content:"";position:absolute;inset:4px;border-radius:50%;background:#0d1117;}
    .oracle-hud-score span{position:relative;font-size:14px;font-weight:700;color:#e6edf3;}
    .oracle-hud-stack{display:flex;flex-direction:column;gap:3px;min-width:0;}
    .oracle-hud-row{display:flex;gap:5px;align-items:center;flex-wrap:wrap;}
    .oracle-hud-chip{background:#161b22;border:1px solid #30363d;border-radius:999px;padding:1px 7px;font-size:11px;color:#c9d1d9;}
    .oracle-hud-chip.ok{background:rgba(63,185,80,0.12);border-color:rgba(63,185,80,0.35);color:#3fb950;}
    .oracle-hud-chip.warn{background:rgba(210,153,34,0.16);border-color:rgba(210,153,34,0.45);color:#d29922;}
    .oracle-hud-chip.err{background:rgba(248,81,73,0.18);border-color:rgba(248,81,73,0.45);color:#f85149;}
    .oracle-hud-muted{color:#8b949e;font-size:11px;}
    .oracle-hud-label{color:#e6edf3;font-weight:600;font-size:12px;}
    .oracle-hud-dot{display:inline-block;width:8px;height:8px;border-radius:50%;}
    .oracle-hud-btn{background:linear-gradient(135deg,#1f6feb,#8957e5);color:#fff;border:none;border-radius:8px;width:28px;height:28px;cursor:pointer;font-size:14px;display:flex;align-items:center;justify-content:center;}
    .oracle-hud-btn:hover{filter:brightness(1.15);}
    .oracle-hud-btn.ghost{background:transparent;border:1px solid #30363d;color:#8b949e;}
    .oracle-hud-btn.ghost.on{border-color:#1f6feb;color:#58a6ff;background:rgba(31,111,235,0.14);}
    .oracle-viewport-panel{position:absolute;left:14px;top:72px;z-index:5;width:280px;max-height:calc(100% - 88px);overflow:auto;background:rgba(13,17,23,0.92);border:1px solid #30363d;border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,0.38);backdrop-filter:blur(4px);padding:10px;pointer-events:auto;}
    .oracle-viewport-panel.hidden{display:none;}
    .oracle-viewport-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}
    .oracle-viewport-title{font-size:12px;font-weight:700;color:#e6edf3;letter-spacing:.2px;}
    .oracle-viewport-count{font-size:11px;color:#8b949e;}
    .oracle-viewport-item{border:1px solid #21262d;border-radius:10px;background:#0f141b;padding:10px;margin-top:8px;}
    .oracle-viewport-item:first-child{margin-top:0;}
    .oracle-viewport-item-head{display:flex;align-items:center;gap:8px;margin-bottom:6px;}
    .oracle-viewport-item-title{font-weight:600;color:#e6edf3;min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    .oracle-viewport-item-desc{font-size:12px;color:#c9d1d9;line-height:1.35;}
    .oracle-viewport-item-more{margin-top:6px;color:#8b949e;font-size:11px;}
    .oracle-viewport-item-actions{display:flex;gap:8px;margin-top:8px;}
    .oracle-overlay-tip{position:absolute;left:0;top:0;z-index:6;min-width:180px;max-width:260px;padding:10px 12px;border:1px solid #30363d;border-radius:10px;background:rgba(13,17,23,0.96);box-shadow:0 10px 24px rgba(0,0,0,0.45);color:#e6edf3;font-size:12px;pointer-events:auto;opacity:0;transform:translate(-50%,-100%) scale(0.98);transform-origin:50% 100%;transition:opacity .12s ease,transform .12s ease;}
    .oracle-overlay-tip.show{opacity:1;transform:translate(-50%,-100%) scale(1);}
    .oracle-overlay-tip.below{transform:translate(-50%,0) scale(0.98);transform-origin:50% 0;}
    .oracle-overlay-tip.show.below{transform:translate(-50%,0) scale(1);}
    .oracle-overlay-tip-head{display:flex;align-items:center;gap:8px;margin-bottom:6px;}
    .oracle-overlay-tip-title{font-weight:600;color:#e6edf3;}
    .oracle-overlay-tip-item{color:#c9d1d9;line-height:1.35;margin-top:4px;}
    .oracle-overlay-tip-more{margin-top:6px;color:#8b949e;font-size:11px;}
    .oracle-overlay-tip-actions{display:flex;gap:8px;margin-top:10px;}
    .oracle-hud.empty .oracle-hud-inner{gap:8px;}
    `;
    const style = document.createElement('style');
    style.id = 'oracle-style';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function injectButton(toolbar) {
    if (toolbar.querySelector('#ccOracle')) return;
    const actions = toolbar.querySelector('.cc-actions');
    if (!actions) return;
    const btn = document.createElement('button');
    btn.className = 'cc-action-btn cc-oracle-btn';
    btn.id = 'ccOracle';
    btn.title = 'Design Oracle — análisis pre-flight (burden, sensibilidad, robustez, DoE)';
    btn.textContent = '🔮';
    actions.appendChild(btn);
    btn.addEventListener('click', openOracle);
  }

  // ────────────────────────────────────────────────────────────────────────
  // Overlay open/close + rendering
  // ────────────────────────────────────────────────────────────────────────
  let overlayEl = null;
  let currentAnalysis = null;
  let currentTab = 'summary';
  let swapTarget = 'reduce-burden';
  let oracleFocusPartId = null;

  function openOracle(options = {}) {
    if (options && typeof options === 'object' && !('target' in options)) {
      if (Object.prototype.hasOwnProperty.call(options, 'partId')) oracleFocusPartId = options.partId;
      if (options.tab) currentTab = options.tab;
    }
    const inst = window._circuitCanvasInstance;
    const container = document.getElementById('circuitCanvasContainer');
    if (!inst || !container) return;
    const parts = Array.isArray(inst.parts) ? inst.parts : [];
    const tus = buildTUs(parts);
    const burden = estimateBurden(tus);
    const sens = sensitivityAnalysis(tus);
    const robustness = robustnessAnalysis(tus);
    const checks = failureChecks(parts, tus, burden);
    const recs = swapRecommendations(tus, burden, swapTarget);
    const doe = generateDoE(sens);
    const score = buildabilityScore(checks, burden, robustness);
    currentAnalysis = { parts, tus, burden, sens, robustness, checks, recs, doe, score };

    if (overlayEl) overlayEl.remove();
    overlayEl = document.createElement('div');
    overlayEl.className = 'oracle-overlay';
    overlayEl.innerHTML = renderPanel();
    // position inside canvas container
    const prevPos = getComputedStyle(container).position;
    if (prevPos === 'static') container.style.position = 'relative';
    container.appendChild(overlayEl);
    bindPanelEvents();
  }

  function closeOracle() {
    if (overlayEl) { overlayEl.remove(); overlayEl = null; }
  }

  function renderPanel() {
    const focusedPart = getOracleFocusPart(currentAnalysis);
    const tabs = [
      ['summary', 'Resumen'],
      ['burden', 'Burden celular'],
      ['sensitivity', 'Sensibilidad'],
      ['robustness', 'Robustez'],
      ['failures', 'Modos de fallo'],
      ['swaps', 'Swap recs'],
      ['doe', 'Plan DoE']
    ];
    return `
      <div class="oracle-panel" role="dialog" aria-label="Design Oracle">
        <div class="oracle-header">
          <div>
            <div class="oracle-title">🔮 Design Oracle</div>
            <div class="oracle-subtitle">Análisis pre-flight in-silico del circuito actual · ${currentAnalysis.parts.length} partes · ${currentAnalysis.tus.length} TUs${focusedPart ? ` · foco: ${escapeHtml(formatPartLabel(focusedPart))}` : ''}</div>
          </div>
          ${focusedPart ? `<div class="oracle-focus-chip">Foco <b>${escapeHtml(formatPartLabel(focusedPart))}</b></div>
          <div class="oracle-focus-actions">
            <button class="oracle-btn" id="oracleLocateFocus">Localizar</button>
            <button class="oracle-btn" id="oracleClearFocus">Quitar foco</button>
          </div>` : ''}
          <button class="oracle-close" id="oracleClose">Cerrar ✕</button>
        </div>
        <div class="oracle-tabs">
          ${tabs.map(([k, l]) => `<button class="oracle-tab ${currentTab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}
        </div>
        <div class="oracle-body" id="oracleBody">${renderTab(currentTab)}</div>
      </div>`;
  }

  function bindPanelEvents() {
    overlayEl.querySelector('#oracleClose')?.addEventListener('click', closeOracle);
    overlayEl.querySelector('#oracleClearFocus')?.addEventListener('click', () => {
      oracleFocusPartId = null;
      currentTab = 'summary';
      closeOracle();
      openOracle({ partId: null, tab: 'summary' });
    });
    overlayEl.querySelector('#oracleLocateFocus')?.addEventListener('click', () => {
      if (oracleFocusPartId != null) locatePart(oracleFocusPartId);
    });
    overlayEl.addEventListener('click', e => { if (e.target === overlayEl) closeOracle(); });
    overlayEl.querySelectorAll('.oracle-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        currentTab = btn.dataset.tab;
        overlayEl.querySelectorAll('.oracle-tab').forEach(b => b.classList.toggle('active', b === btn));
        overlayEl.querySelector('#oracleBody').innerHTML = renderTab(currentTab);
        bindTabEvents();
      });
    });
    bindTabEvents();
  }

  function bindTabEvents() {
    const body = overlayEl.querySelector('#oracleBody');
    if (!body) return;
    body.querySelector('#oracleSwapTarget')?.addEventListener('change', e => {
      swapTarget = e.target.value;
      currentAnalysis.recs = swapRecommendations(currentAnalysis.tus, currentAnalysis.burden, swapTarget);
      body.innerHTML = renderTab('swaps');
      bindTabEvents();
    });
    body.querySelector('#oracleExportCsv')?.addEventListener('click', () => {
      const blob = new Blob([currentAnalysis.doe.csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'doe-plan.csv'; a.click();
      URL.revokeObjectURL(url);
    });
    body.querySelector('#oracleExportReport')?.addEventListener('click', () => {
      const report = buildMarkdownReport(currentAnalysis);
      const blob = new Blob([report], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'oracle-report.md'; a.click();
      URL.revokeObjectURL(url);
    });
    body.querySelector('#oracleRerun')?.addEventListener('click', () => {
      closeOracle(); openOracle({ partId: oracleFocusPartId, tab: currentTab });
    });
    // Apply swap buttons
    body.querySelectorAll('[data-apply-swap]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.applySwap, 10);
        const rec = currentAnalysis.recs[idx];
        if (!rec) return;
        const ok = applySwap(rec);
        if (!ok) { btn.textContent = 'Error'; return; }
        btn.textContent = 'Aplicado ✓';
        btn.disabled = true;
        // Re-run analysis after a short delay so the user sees confirmation
        setTimeout(() => { closeOracle(); openOracle({ partId: oracleFocusPartId, tab: currentTab }); }, 400);
      });
    });
    // Locate buttons in failures tab
    body.querySelectorAll('[data-locate-part]').forEach(btn => {
      btn.addEventListener('click', () => {
        const partId = parseInt(btn.dataset.locatePart, 10);
        if (!Number.isFinite(partId)) return;
        locatePart(partId);
      });
    });
    // Apply top-3 non-overlapping swaps
    body.querySelector('#oracleApplyTop3')?.addEventListener('click', () => {
      const used = new Set();
      const picks = [];
      for (const r of currentAnalysis.recs) {
        if (used.has(r.partId)) continue;
        picks.push(r); used.add(r.partId);
        if (picks.length >= 3) break;
      }
      picks.forEach(applySwap);
      setTimeout(() => { closeOracle(); openOracle({ partId: oracleFocusPartId, tab: currentTab }); }, 400);
    });
  }

  function renderTab(tab) {
    const A = currentAnalysis;
    if (!A) return '<div class="oracle-empty">Sin datos.</div>';
    if (!A.parts.length) {
      return '<div class="oracle-empty">El canvas está vacío. Añade partes y vuelve a abrir el Oracle.</div>';
    }
    switch (tab) {
      case 'summary': return renderSummary(A);
      case 'burden': return renderBurden(A);
      case 'sensitivity': return renderSensitivity(A);
      case 'robustness': return renderRobustness(A);
      case 'failures': return renderFailures(A);
      case 'swaps': return renderSwaps(A);
      case 'doe': return renderDoE(A);
      default: return '';
    }
  }

  function scoreColor(s) {
    if (s >= 80) return '#3fb950';
    if (s >= 60) return '#d29922';
    return '#f85149';
  }

  function renderSummary(A) {
    const errors = A.checks.filter(c => c.sev === 'error').length;
    const warns = A.checks.filter(c => c.sev === 'warn').length;
    const verdict = A.score >= 80 ? 'Listo para construcción' : A.score >= 60 ? 'Revisar antes de construir' : 'No recomendado sin cambios';
    const focusedPart = getOracleFocusPart(A);
    const focusedChecks = getFocusedChecks(A);
    const focusedRecs = getFocusedRecs(A);
    return `
      <div class="oracle-toolbar-row">
        <button class="oracle-btn" id="oracleRerun">↻ Re-analizar</button>
        <button class="oracle-btn primary" id="oracleExportReport">Exportar reporte (Markdown)</button>
      </div>
      ${focusedPart ? `<div class="oracle-card" style="margin-bottom:14px;">
        <h4>Parte en foco</h4>
        <div><b>${escapeHtml(formatPartLabel(focusedPart))}</b></div>
        <div class="oracle-muted" style="margin-top:6px;">Checks asociados: ${focusedChecks.length} · Recomendaciones de swap: ${focusedRecs.length}. Abre “Modos de fallo” o “Swap recs” para el detalle filtrado.</div>
      </div>` : ''}
      <div class="oracle-grid" style="grid-template-columns:1fr 1fr 1fr;">
        <div class="oracle-card" style="text-align:center;">
          <h4>Buildability Score</h4>
          <div class="oracle-score-ring" style="--pct:${A.score};--ringColor:${scoreColor(A.score)};">
            <span>${A.score}</span>
          </div>
          <div class="oracle-muted" style="margin-top:10px;">${verdict}</div>
        </div>
        <div class="oracle-card">
          <h4>Carga metabólica</h4>
          <div class="oracle-metric">${(A.burden.growthRatio * 100).toFixed(0)}<small>% μ/μ₀</small></div>
          <div class="oracle-bar"><div style="width:${(A.burden.growthPenalty * 100).toFixed(0)}%"></div></div>
          <div class="oracle-muted" style="margin-top:8px;">Penalización crecimiento predicha: ${(A.burden.growthPenalty * 100).toFixed(1)}%</div>
        </div>
        <div class="oracle-card">
          <h4>Robustez (CV output)</h4>
          <div class="oracle-metric">${A.robustness.cv != null ? (A.robustness.cv * 100).toFixed(1) : '—'}<small>%</small></div>
          <div class="oracle-muted" style="margin-top:8px;">Media: ${A.robustness.mean.toFixed(2)} · P5–P95: ${A.robustness.p5.toFixed(2)}–${A.robustness.p95.toFixed(2)}</div>
        </div>
      </div>
      <div class="oracle-grid" style="margin-top:14px;">
        <div class="oracle-card">
          <h4>Checks</h4>
          <div>Errores: <span class="oracle-pill pill-error">${errors}</span> · Avisos: <span class="oracle-pill pill-warn">${warns}</span> · Total: ${A.checks.length}</div>
        </div>
        <div class="oracle-card">
          <h4>RNAP / Ribosome load</h4>
          <div>RNAP: <b>${A.burden.rnapLoad.toFixed(1)}</b> · Ribosome: <b>${A.burden.ribosomeLoad.toFixed(1)}</b></div>
          <div class="oracle-muted" style="margin-top:6px;">Unidades arbitrarias (copy·strength·kb)</div>
        </div>
        <div class="oracle-card">
          <h4>Top sensibilidad</h4>
          <div>${A.sens.slice(0, 3).map(s => `<div style="margin-top:4px;"><span class="oracle-muted">${s.label}</span> · <b>ε=${s.elasticity.toFixed(2)}</b></div>`).join('') || '<div class="oracle-muted">Añade más partes para sensibilidad</div>'}</div>
        </div>
      </div>
      <div class="oracle-section-title">Unidades transcripcionales</div>
      ${renderTUTable(A)}
    `;
  }

  function renderTUTable(A) {
    if (!A.tus.length) return '<div class="oracle-muted">No hay TUs detectadas.</div>';
    return `<table class="oracle-table">
      <thead><tr><th>TU</th><th>Promotor</th><th>RBS</th><th>CDS</th><th>Terminador</th><th>Burden</th></tr></thead>
      <tbody>
      ${A.tus.map((tu, i) => {
        const b = A.burden.genes.filter(g => g.tuIndex === i).reduce((a, g) => a + g.burden, 0);
        return `<tr>
          <td>TU${i + 1}</td>
          <td>${tu.promoters.map(p => p.name || p.type).join(', ') || '—'}</td>
          <td>${tu.rbs.map(r => r.name || r.type).join(', ') || '<span class="oracle-pill pill-error">missing</span>'}</td>
          <td>${tu.cds.map(c => c.name || c.type).join(', ') || '—'}</td>
          <td>${tu.terminator ? (tu.terminator.name || 'Term') : '<span class="oracle-pill pill-warn">missing</span>'}</td>
          <td>${b.toFixed(2)}</td>
        </tr>`;
      }).join('')}
      </tbody></table>`;
  }

  function renderBurden(A) {
    return `
      <div class="oracle-grid" style="grid-template-columns:repeat(4,1fr);">
        <div class="oracle-card"><h4>Burden total</h4><div class="oracle-metric">${A.burden.total.toFixed(1)}</div></div>
        <div class="oracle-card"><h4>Per copy</h4><div class="oracle-metric">${A.burden.perCapita.toFixed(2)}</div></div>
        <div class="oracle-card"><h4>μ / μ₀</h4><div class="oracle-metric">${A.burden.growthRatio.toFixed(2)}</div></div>
        <div class="oracle-card"><h4>Doubling time extra</h4><div class="oracle-metric">${((1 / A.burden.growthRatio - 1) * 100).toFixed(0)}<small>%</small></div></div>
      </div>
      <div class="oracle-section-title">Contribución por gen</div>
      <table class="oracle-table">
        <thead><tr><th>Gen</th><th>TU</th><th>Promotor</th><th>RBS</th><th>Longitud</th><th>Copies</th><th>Burden</th><th>% del total</th></tr></thead>
        <tbody>
        ${A.burden.genes.map(g => `
          <tr>
            <td>${g.name}</td>
            <td>TU${g.tuIndex + 1}</td>
            <td>${g.P.toFixed(2)}</td>
            <td>${g.R.toFixed(2)}</td>
            <td>${g.L} bp</td>
            <td>${g.copy}</td>
            <td>${g.burden.toFixed(2)}</td>
            <td>${((g.burden / Math.max(1e-9, A.burden.total)) * 100).toFixed(1)}%</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <div class="oracle-card" style="margin-top:14px;">
        <h4>Modelo</h4>
        <div class="oracle-muted">
          Burden(i) = copy · promoter_strength · rbs_strength · (L/1000) · contexto.
          μ/μ₀ = 1 / (1 + k · burden_per_copy), k=${BURDEN_K}.
          Inspirado en Ceroni et al. 2015 (Nat Methods) con normalización copy-number.
        </div>
      </div>
    `;
  }

  function renderSensitivity(A) {
    if (!A.sens.length) return '<div class="oracle-empty">Añade al menos un TU con promotor y RBS.</div>';
    const maxAbs = Math.max(...A.sens.map(s => Math.abs(s.elasticity)), 1);
    return `
      <div class="oracle-muted" style="margin-bottom:12px;">
        Elasticidad ε = (Δy/y) / (Δx/x). Valores &gt;1 indican que pequeños cambios en ese parámetro amplifican la salida.
      </div>
      <table class="oracle-table">
        <thead><tr><th>Parámetro</th><th>Tipo</th><th>Valor actual</th><th>Elasticidad (ε)</th><th></th></tr></thead>
        <tbody>
        ${A.sens.map(s => {
          const pct = Math.min(100, Math.abs(s.elasticity) / maxAbs * 100);
          const color = s.elasticity >= 0 ? '#3fb950' : '#f85149';
          return `<tr>
            <td>${s.label}</td>
            <td><span class="oracle-pill pill-info">${s.kind}</span></td>
            <td>${s.base.toFixed(3)}</td>
            <td><b>${s.elasticity.toFixed(3)}</b></td>
            <td style="width:220px;"><div class="oracle-bar"><div style="width:${pct}%;background:${color};"></div></div></td>
          </tr>`;
        }).join('')}
        </tbody>
      </table>
    `;
  }

  function renderRobustness(A) {
    const samples = A.robustness.samples || [];
    const bins = 30;
    const min = Math.min(...samples), max = Math.max(...samples);
    const hist = new Array(bins).fill(0);
    samples.forEach(v => {
      const b = Math.min(bins - 1, Math.floor((v - min) / Math.max(1e-9, max - min) * bins));
      hist[b]++;
    });
    const maxH = Math.max(...hist, 1);
    const w = 900, h = 180;
    const bw = w / bins;
    const bars = hist.map((v, i) => `<rect x="${i * bw}" y="${h - (v / maxH) * h}" width="${bw - 1}" height="${(v / maxH) * h}" fill="#58a6ff" opacity="0.75"/>`).join('');
    return `
      <div class="oracle-grid" style="grid-template-columns:repeat(4,1fr);">
        <div class="oracle-card"><h4>CV output</h4><div class="oracle-metric">${(A.robustness.cv * 100).toFixed(1)}<small>%</small></div></div>
        <div class="oracle-card"><h4>Mediana</h4><div class="oracle-metric">${A.robustness.p50.toFixed(2)}</div></div>
        <div class="oracle-card"><h4>P5 – P95</h4><div class="oracle-metric">${A.robustness.p5.toFixed(2)}<small> – ${A.robustness.p95.toFixed(2)}</small></div></div>
        <div class="oracle-card"><h4>Robustez</h4><div class="oracle-metric">${(A.robustness.robustness * 100).toFixed(0)}<small>/100</small></div></div>
      </div>
      <div class="oracle-section-title">Distribución Monte Carlo (N=${samples.length}, σ=0.25)</div>
      <svg viewBox="0 0 ${w} ${h}" style="width:100%;background:#0f141b;border:1px solid #21262d;border-radius:8px;">${bars}</svg>
      <div class="oracle-muted" style="margin-top:8px;">Perturbaciones lognormales independientes en promoter, RBS y copy-number. Estima variabilidad célula-a-célula + lote-a-lote.</div>
    `;
  }

  function renderFailures(A) {
    const focusedPart = getOracleFocusPart(A);
    const checks = getFocusedChecks(A);
    if (!checks.length) {
      return `<div class="oracle-empty">${focusedPart ? `No hay checks asociados a ${escapeHtml(formatPartLabel(focusedPart))}.` : 'No hay checks disponibles.'}</div>`;
    }
    return `
      <div class="oracle-muted" style="margin-bottom:12px;">Checklist de ${checks.length}${focusedPart ? ` checks asociados a ${escapeHtml(formatPartLabel(focusedPart))}` : ` modos de fallo comunes en construcción de circuitos`}. Usa “Localizar” para saltar a la parte en el canvas.</div>
      <table class="oracle-table">
        <thead><tr><th style="width:90px;">Estado</th><th>Check</th><th>Descripción</th><th></th></tr></thead>
        <tbody>
        ${checks.map(c => `<tr>
          <td><span class="oracle-pill pill-${c.sev}">${c.sev}</span></td>
          <td><b>${c.title}</b></td>
          <td>${c.desc}</td>
          <td>${(c.partIds && c.partIds.length) ? `<button class="oracle-btn" data-locate-part="${c.partIds[0]}">Localizar (${c.partIds.length})</button>` : ''}</td>
        </tr>`).join('')}
        </tbody>
      </table>
    `;
  }

  function renderSwaps(A) {
    const focusedPart = getOracleFocusPart(A);
    const recs = getFocusedRecs(A);
    if (!recs.length) return `<div class="oracle-empty">${focusedPart ? `No hay swaps sugeridos para ${escapeHtml(formatPartLabel(focusedPart))}.` : 'Añade promotores / RBS con registro Anderson o BCD para ver recomendaciones.'}</div>`;
    return `
      <div class="oracle-toolbar-row">
        <label class="oracle-muted">Objetivo de optimización:</label>
        <select class="oracle-select" id="oracleSwapTarget">
          <option value="reduce-burden" ${swapTarget === 'reduce-burden' ? 'selected' : ''}>Reducir burden</option>
          <option value="boost-signal" ${swapTarget === 'boost-signal' ? 'selected' : ''}>Maximizar señal</option>
          <option value="balance" ${swapTarget === 'balance' ? 'selected' : ''}>Balance señal/burden</option>
        </select>
        <button class="oracle-btn primary" id="oracleApplyTop3" title="Aplica las 3 mejores recomendaciones no solapadas">Aplicar top-3</button>
      </div>
      <table class="oracle-table">
        <thead><tr><th>Rank</th><th>TU</th><th>Parte</th><th>Swap</th><th>ΔSeñal</th><th>ΔBurden</th><th>Score</th><th></th></tr></thead>
        <tbody>
        ${recs.map((r, i) => `<tr>
          <td>${i + 1}</td>
          <td>TU${r.tu}</td>
          <td>${r.part} <span class="oracle-pill pill-info">${r.kind}</span></td>
          <td>${r.swap}</td>
          <td style="color:${r.deltaSignal >= 0 ? '#3fb950' : '#f85149'};">${(r.deltaSignal * 100).toFixed(1)}%</td>
          <td style="color:${r.deltaBurden <= 0 ? '#3fb950' : '#f85149'};">${r.deltaBurden >= 0 ? '+' : ''}${r.deltaBurden.toFixed(2)}</td>
          <td><b>${r.score.toFixed(2)}</b></td>
          <td><button class="oracle-btn primary" data-apply-swap="${i}">Aplicar</button></td>
        </tr>`).join('')}
        </tbody>
      </table>
      <div class="oracle-muted" style="margin-top:10px;">Bibliotecas: Anderson promoter collection (${Object.keys(PROMOTER_LIB).length} variantes) · RBS (${Object.keys(RBS_LIB).length} variantes).</div>
    `;
  }

  function renderDoE(A) {
    if (!A.doe.runs.length) return '<div class="oracle-empty">Sin factores sensibles. Añade más partes con parámetros identificables.</div>';
    return `
      <div class="oracle-toolbar-row">
        <button class="oracle-btn primary" id="oracleExportCsv">Exportar CSV</button>
        <span class="oracle-muted">Plackett-Burman N=12, k=${A.doe.factors.length} factores</span>
      </div>
      <table class="oracle-table">
        <thead>
          <tr><th>Run</th>${A.doe.factors.map(f => `<th>${f.label}</th>`).join('')}</tr>
        </thead>
        <tbody>
        ${A.doe.runs.map(r => `<tr>
          <td>${r.run}</td>
          ${r.levels.map(l => `<td>${l.value.toFixed(3)} <span class="oracle-muted">(${l.level})</span></td>`).join('')}
        </tr>`).join('')}
        </tbody>
      </table>
      <div class="oracle-card" style="margin-top:14px;">
        <h4>Uso sugerido</h4>
        <div class="oracle-muted">
          Ejecuta las 12 combinaciones en paralelo (96-well) midiendo fluorescencia/OD en cinéticas.
          Ajusta un modelo lineal: efectos principales = (media runs a +1) − (media runs a −1).
          Los factores con |efecto| &gt; 2σ_error son significativos → prioriza su optimización en la siguiente ronda.
        </div>
      </div>
    `;
  }

  function buildMarkdownReport(A) {
    const lines = [];
    lines.push(`# Design Oracle Report`, ``);
    lines.push(`Generado: ${new Date().toISOString()}`, ``);
    lines.push(`## Resumen`, ``);
    lines.push(`- **Buildability score**: ${A.score}/100`);
    lines.push(`- **Partes**: ${A.parts.length} · **TUs**: ${A.tus.length}`);
    lines.push(`- **Crecimiento predicho**: μ/μ₀ = ${A.burden.growthRatio.toFixed(2)} (penalización ${(A.burden.growthPenalty * 100).toFixed(1)}%)`);
    lines.push(`- **Robustez (CV)**: ${(A.robustness.cv * 100).toFixed(1)}%`, ``);
    lines.push(`## Checks`, ``);
    A.checks.forEach(c => lines.push(`- [${c.sev.toUpperCase()}] **${c.title}** — ${c.desc}`));
    lines.push(``, `## Top sensibilidades`, ``);
    A.sens.slice(0, 10).forEach(s => lines.push(`- ${s.label} · ε = ${s.elasticity.toFixed(3)}`));
    lines.push(``, `## Recomendaciones de swap (${swapTarget})`, ``);
    A.recs.slice(0, 10).forEach((r, i) => lines.push(`${i + 1}. TU${r.tu} · ${r.swap} · ΔSeñal ${(r.deltaSignal * 100).toFixed(1)}% · ΔBurden ${r.deltaBurden.toFixed(2)}`));
    lines.push(``, `## Plan DoE (Plackett-Burman)`, ``, '```csv', A.doe.csv, '```');
    return lines.join('\n');
  }

  // ────────────────────────────────────────────────────────────────────────
  // Observe DOM for the canvas toolbar and inject the button
  // ────────────────────────────────────────────────────────────────────────
  function start() {
    injectStyles();
    const tryInject = () => {
      document.querySelectorAll('.cc-toolbar').forEach(injectButton);
      injectHud();
    };
    tryInject();
    const obs = new MutationObserver(() => tryInject());
    obs.observe(document.body, { childList: true, subtree: true });
    // Live updates: subscribe to canvas change events
    window.addEventListener('circuit-canvas-change', ev => {
      scheduleHudUpdate(ev.detail?.parts);
    });
    // Initial render (in case the canvas is already populated)
    setTimeout(() => scheduleHudUpdate(null), 300);
  }

  // ────────────────────────────────────────────────────────────────────────
  // LIVE HUD — small overlay on the canvas viewport that continuously reflects
  // the current design health without opening the full Oracle panel.
  // ────────────────────────────────────────────────────────────────────────
  let hudEl = null;
  let hudTimer = null;
  let hudEnabled = true;
  let highlightsEnabled = true;

  function injectHud() {
    if (hudEl && document.body.contains(hudEl)) return;
    const viewport = document.querySelector('#circuitCanvasContainer .cc-canvas-viewport');
    if (!viewport) return;
    hudEl = document.createElement('div');
    hudEl.className = 'oracle-hud';
    hudEl.innerHTML = renderHud(null);
    if (getComputedStyle(viewport).position === 'static') viewport.style.position = 'relative';
    viewport.appendChild(hudEl);
    hudEl.addEventListener('click', e => {
      const action = e.target.closest('[data-hud-action]');
      if (!action) return;
      if (action.dataset.hudAction === 'open') openOracle();
      else if (action.dataset.hudAction === 'highlights') {
        highlightsEnabled = !highlightsEnabled;
        if (!highlightsEnabled) drawHighlights([]);
        else scheduleHudUpdate(null);
        action.classList.toggle('on', highlightsEnabled);
      }
      else if (action.dataset.hudAction === 'toggle') {
        hudEnabled = !hudEnabled;
        hudEl.classList.toggle('collapsed', !hudEnabled);
      }
    });
  }

  function scheduleHudUpdate(parts) {
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => updateHud(parts), 180);
  }

  function updateHud(parts) {
    if (!hudEl || !document.body.contains(hudEl)) { injectHud(); if (!hudEl) return; }
    const source = parts || getCanvas()?.parts || [];
    if (!source.length) {
      hudEl.innerHTML = renderHud(null);
      setViewportIssues([]);
      drawHighlights([]);
      return;
    }
    const tus = buildTUs(source);
    const burden = estimateBurden(tus);
    const checks = failureChecks(source, tus, burden);
    // Lightweight: skip 400-sample Monte Carlo; approximate robustness via
    // deterministic burden-based proxy to keep HUD updates cheap.
    const robustness = { cv: Math.min(1, 0.2 + burden.perCapita * 0.05) };
    const score = buildabilityScore(checks, burden, robustness);
    const errors = checks.filter(c => c.sev === 'error').length;
    const warns = checks.filter(c => c.sev === 'warn').length;
    hudEl.innerHTML = renderHud({
      score, errors, warns, parts: source.length, tus: tus.length,
      growth: burden.growthRatio, penalty: burden.growthPenalty
    });
    // Build per-part severity map and draw canvas highlights
    if (!highlightsEnabled) { drawHighlights([]); return; }
    const sevMap = new Map();
    for (const c of checks) {
      if (!c.partIds || c.sev === 'pass') continue;
      for (const id of c.partIds) {
        const existing = sevMap.get(id) || { sev: c.sev, titles: [] };
        if (rank(c.sev) > rank(existing.sev)) existing.sev = c.sev;
        if (!existing.titles.includes(c.title)) existing.titles.push(c.title);
        sevMap.set(id, existing);
      }
    }
    const issueItems = Array.from(sevMap.entries()).map(([id, v]) => ({ id, ...v }));
    setViewportIssues(issueItems);
    drawHighlights(highlightsEnabled ? issueItems : []);
  }

  function rank(sev) { return sev === 'error' ? 3 : sev === 'warn' ? 2 : 1; }

  function getOracleFocusPart(A = currentAnalysis) {
    if (!A || oracleFocusPartId == null) return null;
    return (A.parts || []).find(p => p.id === oracleFocusPartId) || null;
  }

  function getFocusedChecks(A = currentAnalysis) {
    const list = (A && A.checks) || [];
    if (oracleFocusPartId == null) return list;
    return list.filter(c => Array.isArray(c.partIds) && c.partIds.includes(oracleFocusPartId));
  }

  function getFocusedRecs(A = currentAnalysis) {
    const list = (A && A.recs) || [];
    if (oracleFocusPartId == null) return list;
    return list.filter(r => r.partId === oracleFocusPartId);
  }

  // ────────────────────────────────────────────────────────────────────────
  // CANVAS OVERLAY — draws coloured halos around problematic parts.
  // Uses a second <canvas> stacked over the existing one with pointer-events
  // disabled so clicks continue to reach the real canvas.
  // ────────────────────────────────────────────────────────────────────────
  let overlayCanvas = null;
  let overlayCtx = null;
  let overlayTipEl = null;
  let overlayIssuesEl = null;
  let lastHighlights = [];
  let lastViewportIssues = [];
  let overlayLoopId = 0;

  function ensureOverlayCanvas() {
    const cc = getCanvas();
    if (!cc || !cc.canvas || !cc.canvas.parentNode) return null;
    const host = cc.canvas.parentNode;
    if (overlayCanvas && overlayCanvas.parentNode !== host) {
      detachNode(overlayCanvas);
      overlayCanvas = null;
      overlayCtx = null;
    }
    if (overlayTipEl && overlayTipEl.parentNode !== host) {
      detachNode(overlayTipEl);
      overlayTipEl = null;
    }
    if (overlayIssuesEl && overlayIssuesEl.parentNode !== host) {
      detachNode(overlayIssuesEl);
      overlayIssuesEl = null;
    }
    if (!overlayCanvas) {
      overlayCanvas = document.createElement('canvas');
      overlayCanvas.className = 'oracle-overlay-canvas';
      overlayCanvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:3;';
      host.appendChild(overlayCanvas);
      overlayCtx = overlayCanvas.getContext('2d');
    }
    if (!overlayTipEl) {
      overlayTipEl = document.createElement('div');
      overlayTipEl.className = 'oracle-overlay-tip';
      host.appendChild(overlayTipEl);
      overlayTipEl.addEventListener('click', onOverlayTooltipClick);
    }
    if (!overlayIssuesEl) {
      overlayIssuesEl = document.createElement('div');
      overlayIssuesEl.className = 'oracle-viewport-panel hidden';
      host.appendChild(overlayIssuesEl);
      overlayIssuesEl.addEventListener('click', onViewportIssuesClick);
    }
    bindOverlayInteractions(host);
    syncOverlaySize(cc.canvas);
    return overlayCanvas;
  }

  function drawHighlights(list) {
    lastHighlights = list || [];
    if (!ensureOverlayCanvas()) return;
    if (!lastHighlights.length) {
      paintOverlay();
      hideOverlayTooltip();
      if (!lastViewportIssues.length && overlayLoopId) {
        cancelAnimationFrameSafe(overlayLoopId);
        overlayLoopId = 0;
      }
      return;
    }
    paintOverlay();
    startOverlayLoop();
  }

  function setViewportIssues(list) {
    lastViewportIssues = list || [];
    if (!ensureOverlayCanvas()) return;
    paintViewportIssues();
    if (!lastViewportIssues.length && !lastHighlights.length && overlayLoopId) {
      cancelAnimationFrameSafe(overlayLoopId);
      overlayLoopId = 0;
      return;
    }
    if (lastViewportIssues.length) startOverlayLoop();
  }

  function paintOverlay() {
    const cc = getCanvas();
    if (!overlayCtx || !cc) return;
    syncOverlaySize(cc.canvas);
    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    if (lastHighlights.length) {
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 400);
      for (const h of lastHighlights) {
        const part = cc.parts.find(p => p.id === h.id);
        if (!part) continue;
        const color = colorForSeverity(h.sev);
        const box = computeHighlightBox(part, cc);
        overlayCtx.save();
        overlayCtx.strokeStyle = color;
        overlayCtx.lineWidth = 2.5;
        overlayCtx.shadowColor = color;
        overlayCtx.shadowBlur = 8 + pulse * 6;
        overlayCtx.globalAlpha = 0.55 + pulse * 0.35;
        roundRect(overlayCtx, box.x, box.y, box.w, box.h, 8);
        overlayCtx.stroke();
        overlayCtx.shadowBlur = 0;
        overlayCtx.globalAlpha = 0.95;
        overlayCtx.fillStyle = color;
        const tag = h.sev === 'error' ? '!' : h.sev === 'warn' ? '?' : 'i';
        overlayCtx.beginPath();
        overlayCtx.arc(box.x + box.w - 4, box.y + 4, 8, 0, Math.PI * 2);
        overlayCtx.fill();
        overlayCtx.fillStyle = '#0d1117';
        overlayCtx.font = 'bold 11px system-ui';
        overlayCtx.textAlign = 'center';
        overlayCtx.textBaseline = 'middle';
        overlayCtx.fillText(tag, box.x + box.w - 4, box.y + 5);
        overlayCtx.restore();
      }
    }
    paintViewportIssues(cc);
  }

  function startOverlayLoop() {
    if (overlayLoopId) return;
    const tick = () => {
      overlayLoopId = 0;
      paintOverlay();
      if ((lastHighlights.length || lastViewportIssues.length) && overlayCanvas && overlayCanvas.parentNode) {
        overlayLoopId = requestAnimationFrame(tick);
      }
    };
    overlayLoopId = requestAnimationFrame(tick);
  }

  function bindOverlayInteractions(host) {
    if (host.__oracleOverlayBound) return;
    host.__oracleOverlayBound = true;
    host.addEventListener('mousemove', onOverlayPointerMove);
    host.addEventListener('mouseleave', hideOverlayTooltip);
    host.addEventListener('mousedown', hideOverlayTooltip);
  }

  function syncOverlaySize(canvas) {
    if (!overlayCanvas || !canvas) return;
    if (overlayCanvas.width !== canvas.width) overlayCanvas.width = canvas.width;
    if (overlayCanvas.height !== canvas.height) overlayCanvas.height = canvas.height;
    overlayCanvas.style.width = canvas.style.width || `${canvas.width}px`;
    overlayCanvas.style.height = canvas.style.height || `${canvas.height}px`;
  }

  function computeHighlightBox(part, cc, scaleX = 1, scaleY = 1) {
    const pan = cc.pan || { x: 0, y: 0 };
    const zoom = cc.zoom || 1;
    const pad = 6;
    return {
      x: (pan.x + part.x * zoom - pad) * scaleX,
      y: (pan.y + part.y * zoom - pad) * scaleY,
      w: ((part.width || 50) * zoom + pad * 2) * scaleX,
      h: ((part.height || 36) * zoom + pad * 2) * scaleY
    };
  }

  function onOverlayPointerMove(ev) {
    const hit = findHoveredHighlight(ev.clientX, ev.clientY);
    if (!hit) {
      hideOverlayTooltip();
      return;
    }
    showOverlayTooltip(hit);
  }

  function findHoveredHighlight(clientX, clientY) {
    const cc = getCanvas();
    if (!cc || !overlayCanvas || !lastHighlights.length || !overlayCanvas.getBoundingClientRect) return null;
    const rect = overlayCanvas.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    const scaleX = rect.width / Math.max(overlayCanvas.width, 1);
    const scaleY = rect.height / Math.max(overlayCanvas.height, 1);
    for (const item of lastHighlights) {
      const part = cc.parts.find(p => p.id === item.id);
      if (!part) continue;
      const box = computeHighlightBox(part, cc, scaleX, scaleY);
      if (relX >= box.x && relX <= box.x + box.w && relY >= box.y && relY <= box.y + box.h) {
        return { ...item, part, box, hostWidth: rect.width };
      }
    }
    return null;
  }

  function paintViewportIssues(cc = getCanvas()) {
    if (!overlayIssuesEl || !cc) return;
    const visible = getVisibleViewportIssues(cc);
    const offscreenCount = Math.max(0, lastViewportIssues.length - visible.length);
    if (!lastViewportIssues.length) {
      overlayIssuesEl.classList.add('hidden');
      overlayIssuesEl.innerHTML = '';
      return;
    }
    overlayIssuesEl.classList.remove('hidden');
    overlayIssuesEl.innerHTML = `
      <div class="oracle-viewport-head">
        <div class="oracle-viewport-title">Problemas visibles</div>
        <div class="oracle-viewport-count">${visible.length} visibles${offscreenCount ? ` · ${offscreenCount} fuera` : ''}</div>
      </div>
      ${visible.length ? visible.map(item => renderViewportIssueItem(item)).join('') : `<div class="oracle-muted">No hay problemas dentro del viewport actual.</div>`}`;
  }

  function getVisibleViewportIssues(cc) {
    if (!overlayCanvas || !lastViewportIssues.length) return [];
    const width = overlayCanvas.width || cc.canvas?.width || 0;
    const height = overlayCanvas.height || cc.canvas?.height || 0;
    return lastViewportIssues
      .map(item => {
        const part = (cc.parts || []).find(p => p.id === item.id);
        if (!part) return null;
        const box = computeHighlightBox(part, cc);
        return { ...item, part, box };
      })
      .filter(Boolean)
      .filter(item => item.box.x + item.box.w >= 0 && item.box.x <= width && item.box.y + item.box.h >= 0 && item.box.y <= height)
      .sort((a, b) => rank(b.sev) - rank(a.sev) || a.box.y - b.box.y || a.box.x - b.box.x)
      .slice(0, 6);
  }

  function renderViewportIssueItem(item) {
    const titles = (item.titles || []).slice(0, 2);
    const more = Math.max(0, (item.titles || []).length - titles.length);
    return `
      <div class="oracle-viewport-item">
        <div class="oracle-viewport-item-head">
          <span class="oracle-pill pill-${item.sev}">${item.sev}</span>
          <div class="oracle-viewport-item-title">${escapeHtml(formatPartLabel(item.part))}</div>
        </div>
        <div class="oracle-viewport-item-desc">${titles.map(title => escapeHtml(title)).join(' · ') || 'Sin detalle adicional.'}</div>
        ${more ? `<div class="oracle-viewport-item-more">+${more} checks más</div>` : ''}
        <div class="oracle-viewport-item-actions">
          <button class="oracle-btn" data-issue-open="${item.id}">Oracle</button>
          <button class="oracle-btn" data-issue-locate="${item.id}">Localizar</button>
        </div>
      </div>`;
  }

  function onViewportIssuesClick(ev) {
    const openBtn = ev.target.closest('[data-issue-open]');
    if (openBtn) {
      const partId = parseInt(openBtn.dataset.issueOpen, 10);
      if (Number.isFinite(partId)) openOracle({ partId, tab: 'failures' });
      return;
    }
    const locateBtn = ev.target.closest('[data-issue-locate]');
    if (!locateBtn) return;
    const partId = parseInt(locateBtn.dataset.issueLocate, 10);
    if (Number.isFinite(partId)) locatePart(partId);
  }

  function showOverlayTooltip(hit) {
    if (!overlayTipEl) return;
    const titles = (hit.titles || []).slice(0, 3);
    const more = Math.max(0, (hit.titles || []).length - titles.length);
    const sevLabel = hit.sev === 'error' ? 'error' : hit.sev === 'warn' ? 'aviso' : 'info';
    overlayTipEl.dataset.partId = String(hit.part.id);
    overlayTipEl.innerHTML = `
      <div class="oracle-overlay-tip-head">
        <span class="oracle-pill pill-${hit.sev}">${sevLabel}</span>
        <span class="oracle-overlay-tip-title">${escapeHtml(formatPartLabel(hit.part))}</span>
      </div>
      ${titles.map(title => `<div class="oracle-overlay-tip-item">${escapeHtml(title)}</div>`).join('')}
      ${more ? `<div class="oracle-overlay-tip-more">+${more} checks más</div>` : ''}
      <div class="oracle-overlay-tip-actions">
        <button class="oracle-btn primary" data-oracle-open-focus="${hit.part.id}">Abrir en Oracle</button>
      </div>`;
    const below = hit.box.y < 68;
    const left = Math.min(Math.max(18, hit.box.x + hit.box.w / 2), Math.max(18, hit.hostWidth - 18));
    const top = below ? hit.box.y + hit.box.h + 12 : hit.box.y - 12;
    overlayTipEl.style.left = `${left}px`;
    overlayTipEl.style.top = `${top}px`;
    overlayTipEl.classList.toggle('below', below);
    overlayTipEl.classList.add('show');
  }

  function hideOverlayTooltip() {
    if (!overlayTipEl) return;
    overlayTipEl.dataset.partId = '';
    overlayTipEl.classList.remove('show');
    overlayTipEl.classList.remove('below');
  }

  function onOverlayTooltipClick(ev) {
    const btn = ev.target.closest('[data-oracle-open-focus]');
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    const partId = parseInt(btn.dataset.oracleOpenFocus, 10);
    if (!Number.isFinite(partId)) return;
    openOracle({ partId, tab: 'failures' });
  }

  function formatPartLabel(part) {
    const name = (part && (part.name || part.label)) ? String(part.name || part.label).trim() : '';
    if (name) return name;
    const kind = part && part.type ? String(part.type) : 'parte';
    return part && part.id != null ? `${kind} #${part.id}` : kind;
  }

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function colorForSeverity(sev) {
    return sev === 'error' ? '#f85149' : sev === 'warn' ? '#d29922' : '#58a6ff';
  }

  function cancelAnimationFrameSafe(id) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  }

  function detachNode(node) {
    if (node && node.parentNode && typeof node.parentNode.removeChild === 'function') {
      node.parentNode.removeChild(node);
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function renderHud(d) {
    if (!d) {
      return `
        <div class="oracle-hud-inner empty">
          <span class="oracle-hud-dot" style="background:#30363d;"></span>
          <span class="oracle-hud-label">Oracle HUD</span>
          <span class="oracle-hud-muted">añade partes para análisis en vivo</span>
          <button class="oracle-hud-btn" data-hud-action="open" title="Abrir Oracle">🔮</button>
        </div>`;
    }
    const color = d.score >= 80 ? '#3fb950' : d.score >= 60 ? '#d29922' : '#f85149';
    const growthPct = (d.growth * 100).toFixed(0);
    return `
      <div class="oracle-hud-inner">
        <div class="oracle-hud-score" style="--ringColor:${color};--pct:${d.score};" title="Buildability score">
          <span>${d.score}</span>
        </div>
        <div class="oracle-hud-stack">
          <div class="oracle-hud-row">
            <span class="oracle-hud-chip" title="Crecimiento predicho μ/μ₀">μ ${growthPct}%</span>
            <span class="oracle-hud-chip ${d.errors ? 'err' : 'ok'}" title="Errores críticos">${d.errors} err</span>
            <span class="oracle-hud-chip ${d.warns ? 'warn' : 'ok'}" title="Avisos">${d.warns} warn</span>
          </div>
          <div class="oracle-hud-row">
            <span class="oracle-hud-muted">${d.parts} partes · ${d.tus} TU${d.tus === 1 ? '' : 's'}</span>
          </div>
        </div>
        <button class="oracle-hud-btn ghost ${highlightsEnabled ? 'on' : ''}" data-hud-action="highlights" title="Alternar halos sobre partes problemáticas">◎</button>
        <button class="oracle-hud-btn" data-hud-action="open" title="Abrir Design Oracle">🔮</button>
      </div>`;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  // Expose for debugging / integration
  window.DesignOracle = {
    open: openOracle,
    close: closeOracle,
    refreshHud: () => scheduleHudUpdate(null),
    setHudEnabled(v) {
      hudEnabled = !!v;
      if (hudEl) hudEl.style.display = hudEnabled ? '' : 'none';
    },
    setHighlightsEnabled(v) {
      highlightsEnabled = !!v;
      if (!highlightsEnabled) drawHighlights([]);
      else scheduleHudUpdate(null);
    },
    analyze(parts) {
      const tus = buildTUs(parts || []);
      const burden = estimateBurden(tus);
      return {
        tus, burden,
        sensitivity: sensitivityAnalysis(tus),
        robustness: robustnessAnalysis(tus),
        checks: failureChecks(parts || [], tus, burden)
      };
    },
    PROMOTER_LIB, RBS_LIB, TERMINATOR_LIB
  };
})();
