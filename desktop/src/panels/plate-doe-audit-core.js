/* Plate spatial-confounding and power audit.
   Reads an existing DOE plate (exp.doe + exp.plate.wells) the way a
   compiler reads source. It reports aliasing with row, column, border
   ring, quadrant, pipetting/reading order, and plate. It estimates the
   minimum detectable fold from a measured CV and the replicate count.
   It proposes a minimum set of well swaps that breaks each complete
   alias without moving a blocked well, a reserved border well, or a
   well out of a full multichannel column.
   This is not a plate generator. PLAID, COMPD, SAPL, and MPLACE design
   a layout from scratch. This module audits the layout that is already
   on the plate and returns a diff. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlateDOEAuditCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  /* 1e-9 is floating-point slack around an algebraic identity (alias = 1),
     not a biological cutoff. Anything short of a complete alias stays in
     the matrix and does not become a diagnostic. */
  const COMPLETE = 1 - 1e-9;
  /* Two-sided 5% and 80% power are the conventional Neyman–Pearson
     defaults used in sample-size texts (Cohen, 1988; van Belle,
     Statistical Rules of Thumb). They are not biological constants.
     Callers override them with alpha and power. */
  const DEFAULT_ALPHA = 0.05;
  const DEFAULT_POWER = 0.8;
  const MAX_REPLICATES = 10000;

  const AXES = [
    { id: 'row', phrase: 'la fila', effect: 'del gradiente de fila' },
    { id: 'column', phrase: 'la columna', effect: 'del gradiente de columna' },
    { id: 'ring', phrase: 'el anillo de borde', effect: 'del efecto borde' },
    { id: 'quadrant', phrase: 'el cuadrante', effect: 'del efecto de cuadrante' },
    { id: 'order', phrase: 'el orden de pipeteo/lectura', effect: 'del orden de pipeteo/lectura' },
    { id: 'plate', phrase: 'la placa', effect: 'del efecto de placa' },
  ];

  function loadModule(file, globalName) {
    if (typeof require === 'function') {
      try { return require('./' + file); } catch (_) { /* classic browser script */ }
    }
    if (typeof globalThis !== 'undefined' && globalThis[globalName]) return globalThis[globalName];
    return null;
  }

  function loadOpentrons() {
    const live = typeof globalThis !== 'undefined' ? globalThis.OpentronsEngine : null;
    if (live && live.PIPETTES) return live;
    if (typeof require !== 'function') return null;
    try {
      const host = typeof globalThis !== 'undefined' ? globalThis : {};
      if (typeof host.window === 'undefined') host.window = host;
      if (typeof host.document === 'undefined') {
        const node = () => ({ id: '', textContent: '', style: {}, appendChild() {}, setAttribute() {} });
        host.document = {
          getElementById() { return null; },
          createElement: node,
          querySelector() { return null; },
          head: { appendChild() {} },
          body: { appendChild() {} },
        };
      }
      require('./opentrons-engine.js');
      return host.OpentronsEngine || null;
    } catch (_) {
      return null;
    }
  }

  function text(value) {
    return String(value ?? '').trim();
  }

  function finite(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function fnv32(value) {
    let hash = 0x811c9dc5;
    const body = String(value);
    for (let i = 0; i < body.length; i++) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function canonicalize(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
  }

  function diagnostic(code, severity, message, line) {
    return { code, severity, message, line: Number.isInteger(line) ? line : null };
  }

  /* Lanczos log-gamma (g = 7). Public-domain coefficients as published
     with the Lanczos approximation. Used only to invert the t distribution. */
  function logGamma(z) {
    const p = [
      0.99999999999980993,
      676.5203681218851,
      -1259.1392167224028,
      771.32342877765313,
      -176.61502916214059,
      12.507343278686905,
      -0.13857109526572012,
      9.9843695780195716e-6,
      1.5056327351493116e-7,
    ];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    let x = p[0];
    const shifted = z - 1;
    for (let i = 1; i < p.length; i++) x += p[i] / (shifted + i);
    const t = shifted + p.length - 1.5;
    return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(x);
  }

  /* Continued fraction for the incomplete beta (Numerical Recipes betacf). */
  function betacf(a, b, x) {
    const maxIt = 200;
    const eps = 3e-14;
    const fpmin = 1e-30;
    const qab = a + b;
    const qap = a + 1;
    const qam = a - 1;
    let c = 1;
    let d = 1 - qab * x / qap;
    if (Math.abs(d) < fpmin) d = fpmin;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= maxIt; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < fpmin) d = fpmin;
      c = 1 + aa / c;
      if (Math.abs(c) < fpmin) c = fpmin;
      d = 1 / d;
      h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < fpmin) d = fpmin;
      c = 1 + aa / c;
      if (Math.abs(c) < fpmin) c = fpmin;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < eps) break;
    }
    return h;
  }

  function regularizedIncompleteBeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return bt * betacf(a, b, x) / a;
    return 1 - bt * betacf(b, a, 1 - x) / b;
  }

  /* P(T ≤ t) for Student's t. For t > 0 this is
     1 − ½ I_x(ν/2, ½), x = ν / (ν + t²). */
  function studentTCdf(t, df) {
    if (t === 0) return 0.5;
    const x = df / (df + t * t);
    const tail = 0.5 * regularizedIncompleteBeta(df / 2, 0.5, x);
    return t > 0 ? 1 - tail : tail;
  }

  function studentTQuantile(p, df) {
    const prob = Number(p);
    const nu = Number(df);
    if (!(prob > 0 && prob < 1) || !(nu > 0)) return null;
    if (prob === 0.5) return 0;
    const upper = prob > 0.5 ? prob : 1 - prob;
    let lo = 0;
    let hi = 1;
    while (studentTCdf(hi, nu) < upper) {
      hi *= 2;
      if (hi > 1e8) return null;
    }
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (studentTCdf(mid, nu) < upper) lo = mid;
      else hi = mid;
    }
    const mag = (lo + hi) / 2;
    return prob > 0.5 ? mag : -mag;
  }

  /* Lognormal two-sample minimum detectable fold.
     If the well noise is a coefficient of variation CV, the natural-log
     standard deviation is σ = sqrt(ln(1 + CV²)). That is the exact
     lognormal identity CV = sqrt(exp(σ²) − 1), not an approximation.
     For two independent groups of n replicates, equal variance on the
     log scale, and degrees of freedom ν = 2(n − 1):
       ln(f) = (t_{1−α/2, ν} + t_{1−β, ν}) · σ · sqrt(2 / n)
     The sum of central t quantiles is the Lehr / van Belle approximation
     to the non-central t sample-size equation. f is the fold change
     μ_treated / μ_reference. */
  function minimumDetectableFold(cv, n, alpha, power) {
    const dispersion = Number(cv);
    const reps = Number(n);
    const level = alpha == null ? DEFAULT_ALPHA : Number(alpha);
    const targetPower = power == null ? DEFAULT_POWER : Number(power);
    if (!(dispersion >= 0) || !Number.isInteger(reps) || reps < 2) return null;
    if (!(level > 0 && level < 1) || !(targetPower > 0 && targetPower < 1)) return null;
    const sigma = Math.sqrt(Math.log(1 + dispersion * dispersion));
    const df = 2 * (reps - 1);
    const tAlpha = studentTQuantile(1 - level / 2, df);
    const tBeta = studentTQuantile(targetPower, df);
    if (tAlpha == null || tBeta == null) return null;
    const delta = (tAlpha + tBeta) * sigma * Math.sqrt(2 / reps);
    return {
      fold: Math.exp(delta),
      sigma,
      df,
      tAlpha,
      tBeta,
      alpha: level,
      power: targetPower,
    };
  }

  function requiredReplicates(cv, targetFold, alpha, power) {
    const need = Math.abs(Math.log(Number(targetFold)));
    if (!(need >= 0)) return null;
    for (let n = 2; n <= MAX_REPLICATES; n++) {
      const detected = minimumDetectableFold(cv, n, alpha, power);
      if (detected && Math.log(detected.fold) <= need + 1e-12) return n;
    }
    return null;
  }

  function formatCv(cv) {
    const pct = Math.round(cv * 1000) / 10;
    return `${pct}%`;
  }

  function formatFold(fold) {
    const rounded = Math.round(Number(fold) * 100) / 100;
    let body = rounded.toFixed(2);
    if (body.endsWith('0')) body = rounded.toFixed(1);
    if (body.endsWith('.0')) body = String(Math.round(rounded));
    return `${body}×`;
  }

  function parseFold(metric) {
    const source = text(metric);
    if (!source) return null;
    const patterns = [
      /(\d+(?:[.,]\d+)?)\s*[×x]/,
      /(\d+(?:[.,]\d+)?)\s*[- ]?\s*fold/i,
      /fold\s*(?:change|of)?\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i,
      /(?:≥|>=|>)\s*(\d+(?:[.,]\d+)?)\s*(?:veces|times)/i,
    ];
    for (const pattern of patterns) {
      const match = source.match(pattern);
      if (!match) continue;
      const value = Number(match[1].replace(',', '.'));
      if (value > 0) return value;
    }
    return null;
  }

  function parseWellId(id) {
    const raw = text(id);
    if (!raw) return null;
    let plate = '1';
    let body = raw;
    const prefixed = raw.match(/^(?:[Pp])?(\d+)\s*[:\-]\s*([A-Pa-p]\d+)$/);
    if (prefixed) {
      plate = String(Number(prefixed[1]));
      body = prefixed[2];
    }
    const match = body.match(/^([A-Pa-p])(\d+)$/);
    if (!match) return null;
    return { plate, row: match[1].toUpperCase(), col: Number(match[2]), key: `${plate}:${match[1].toUpperCase()}${Number(match[2])}` };
  }

  function geometryFor(format) {
    const count = Number(format) === 384 ? 384 : 96;
    return {
      format: count,
      rows: count === 384 ? 16 : 8,
      cols: count === 384 ? 24 : 12,
      letters: 'ABCDEFGHIJKLMNOP'.slice(0, count === 384 ? 16 : 8),
    };
  }

  function ringOf(rowIndex, colIndex, rows, cols) {
    return Math.min(rowIndex, colIndex, rows - 1 - rowIndex, cols - 1 - colIndex);
  }

  function quadrantOf(rowIndex, colIndex, rows, cols) {
    const vertical = rowIndex < rows / 2 ? 'N' : 'S';
    const horizontal = colIndex < cols / 2 ? 'W' : 'E';
    return vertical + horizontal;
  }

  function wellSortKey(id) {
    const parsed = parseWellId(id);
    if (!parsed) return String(id);
    return `${parsed.plate.padStart(4, '0')}:${parsed.row}:${String(parsed.col).padStart(3, '0')}`;
  }

  function parseCondition(value) {
    const source = text(value);
    if (!source || !source.includes('=')) return {};
    const chunks = source.includes('|') || source.includes(';') ? source.split(/[|;]/) : source.split(',');
    const out = {};
    chunks.forEach((chunk) => {
      const eq = chunk.indexOf('=');
      if (eq <= 0) return;
      const key = chunk.slice(0, eq).trim();
      const val = chunk.slice(eq + 1).trim();
      if (key) out[key] = val;
    });
    return out;
  }

  function signatureOf(conditions) {
    const keys = Object.keys(conditions).sort();
    if (!keys.length) return '';
    return keys.map((key) => `${key}=${conditions[key]}`).join('|');
  }

  function controlRole(well, controls) {
    if (!well) return '';
    if (well.control === true && !text(well.role) && !text(well.kind)) return 'control';
    const role = text(well.role || well.kind).toLowerCase();
    if (['positive', 'negative', 'blank', 'control', 'pos', 'neg'].includes(role)) return role === 'pos' ? 'positive' : role === 'neg' ? 'negative' : role;
    const label = text(well.sample || well.condition || well.label).toLowerCase();
    const named = [
      ['positive', controls.positive],
      ['negative', controls.negative],
      ['blank', controls.blank],
    ];
    for (const [name, value] of named) {
      if (text(value) && label === text(value).toLowerCase()) return name;
    }
    return '';
  }

  function runsById(doe) {
    const map = new Map();
    (doe && doe.runs || []).forEach((run) => {
      if (run && run.run_id) map.set(String(run.run_id), run);
    });
    return map;
  }

  function conditionsOf(well, runs) {
    if (well && well.conditions && typeof well.conditions === 'object' && !Array.isArray(well.conditions)) {
      const out = {};
      Object.keys(well.conditions).forEach((key) => {
        const name = text(key);
        if (name) out[name] = text(well.conditions[key]);
      });
      if (Object.keys(out).length) return out;
    }
    const parsed = parseCondition(well && well.condition);
    if (Object.keys(parsed).length) return parsed;
    const sample = text(well && well.sample);
    const runMatch = sample.match(/\b(R\d+)\b/i);
    const run = runMatch ? runs.get(runMatch[1].toUpperCase()) || runs.get(runMatch[1]) : null;
    if (!run && well && well.run_id) {
      const named = runs.get(String(well.run_id));
      if (named && named.conditions) return Object.fromEntries(Object.entries(named.conditions).map(([key, value]) => [text(key), text(value)]));
    }
    if (run && run.conditions) return Object.fromEntries(Object.entries(run.conditions).map(([key, value]) => [text(key), text(value)]));
    return {};
  }

  function resolveConstraints(input, geometry) {
    const plate = input && input.plate || {};
    const doe = input && input.doe || {};
    const manifest = input && input.manifest || null;
    const blocked = new Set();
    const addBlocked = (id) => {
      const parsed = parseWellId(id);
      if (parsed) blocked.add(parsed.key);
    };
    (input && input.blockedWells || plate.blocked || doe.blocked || []).forEach(addBlocked);
    if (manifest && Array.isArray(manifest.blockedWells)) manifest.blockedWells.forEach(addBlocked);
    Object.entries(plate.wells || {}).forEach(([id, well]) => {
      if (well && (well.blocked === true || well.status === 'blocked')) addBlocked(id);
    });
    (input && input.samples || []).forEach((sample) => {
      if (sample && sample.status === 'blocked' && sample.well) addBlocked(sample.well);
    });

    const reserveBorder = input && input.reserveBorder === true
      || plate.reserveBorder === true
      || plate.edgeReserved === true
      || doe.reserve_border === true
      || doe.reserveBorder === true
      || !!(manifest && (manifest.reserveBorder === true || manifest.edgeReserved === true || manifest.reservedEdge === true));

    let declaredFormats = [];
    const bench = loadModule('bench-capability-core.js', 'BenchCapabilityCore');
    if (bench && manifest && typeof bench.normalizeManifest === 'function') {
      const normalized = bench.normalizeManifest(manifest);
      declaredFormats = [...new Set(normalized.instruments.flatMap((item) => item.plateFormats))].sort((a, b) => a - b);
    }

    let channels = 1;
    let pipetteId = '';
    const requested = input && input.pipette;
    if (requested && typeof requested === 'object' && finite(requested.channels) > 0) {
      channels = finite(requested.channels);
      pipetteId = text(requested.id || requested.name);
    } else {
      pipetteId = text(requested || input && input.pipetteId || doe.pipette);
    }
    const engine = loadOpentrons();
    const table = engine && engine.PIPETTES;
    if (table) {
      if (pipetteId && table[pipetteId] && finite(table[pipetteId].channels) > 0 && !(requested && typeof requested === 'object' && finite(requested.channels) > 0)) {
        channels = finite(table[pipetteId].channels);
      } else if (!pipetteId && manifest && Array.isArray(manifest.instruments)) {
        for (const instrument of manifest.instruments) {
          const id = text(instrument && (instrument.id || instrument.name));
          if (id && table[id] && finite(table[id].channels) > 0) {
            pipetteId = id;
            channels = finite(table[id].channels);
            break;
          }
        }
      }
    }

    const lockedColumns = new Set();
    (input && input.multichannelColumns || plate.multichannelColumns || (manifest && manifest.multichannelColumns) || []).forEach((col) => {
      const n = finite(col);
      if (n) lockedColumns.add(n);
    });

    return {
      blocked,
      reserveBorder,
      declaredFormats,
      channels,
      pipetteId,
      lockedColumns,
      rows: geometry.rows,
      cols: geometry.cols,
    };
  }

  function buildEntries(input) {
    const doe = input && input.doe || {};
    const plate = input && input.plate || {};
    const geometry = geometryFor(plate.format);
    const controls = Object.assign({ positive: '', negative: '', blank: '' }, doe.controls || {});
    const runs = runsById(doe);
    const constraints = resolveConstraints(input, geometry);
    const entries = [];
    Object.entries(plate.wells || {}).forEach(([id, well]) => {
      if (!well) return;
      const parsed = parseWellId(id);
      if (!parsed) return;
      const rowIndex = geometry.letters.indexOf(parsed.row);
      if (rowIndex < 0 || parsed.col < 1 || parsed.col > geometry.cols) return;
      const colIndex = parsed.col - 1;
      const conditions = conditionsOf(well, runs);
      const role = controlRole(well, controls);
      entries.push({
        id: parsed.key,
        sourceId: id,
        plate: parsed.plate,
        row: parsed.row,
        col: parsed.col,
        rowIndex,
        colIndex,
        ring: ringOf(rowIndex, colIndex, geometry.rows, geometry.cols),
        quadrant: quadrantOf(rowIndex, colIndex, geometry.rows, geometry.cols),
        readIndex: rowIndex * geometry.cols + colIndex,
        pipetteIndex: colIndex * geometry.rows + rowIndex,
        conditions,
        signature: signatureOf(conditions),
        role,
        blocked: constraints.blocked.has(parsed.key),
      });
    });
    entries.sort((a, b) => wellSortKey(a.id).localeCompare(wellSortKey(b.id)));
    return { entries, geometry, constraints, doe, controls };
  }

  function entropy(counts) {
    const total = counts.reduce((sum, n) => sum + n, 0);
    if (total <= 0) return 0;
    let h = 0;
    counts.forEach((n) => {
      if (n <= 0) return;
      const p = n / total;
      h -= p * Math.log(p);
    });
    return h;
  }

  /* Uncertainty coefficient U(factor | axis) = (H(factor) − H(factor|axis)) / H(factor).
     U = 1 means the factor level is a function of the axis: the two effects
     are not separable. U = 0 means the axis carries no information about
     the factor. A constant axis (one plate, one ring) therefore scores 0. */
  function uncertainty(pairs) {
    const yCounts = new Map();
    const groups = new Map();
    pairs.forEach((pair) => {
      yCounts.set(pair.y, (yCounts.get(pair.y) || 0) + 1);
      if (!groups.has(pair.x)) groups.set(pair.x, new Map());
      const group = groups.get(pair.x);
      group.set(pair.y, (group.get(pair.y) || 0) + 1);
    });
    const hY = entropy([...yCounts.values()]);
    if (hY === 0) return 0;
    const total = pairs.length;
    let conditional = 0;
    groups.forEach((group) => {
      const counts = [...group.values()];
      const n = counts.reduce((sum, value) => sum + value, 0);
      conditional += (n / total) * entropy(counts);
    });
    const score = (hY - conditional) / hY;
    if (score < 0) return 0;
    if (score > 1) return 1;
    return score;
  }

  function rSquared(xs, ys) {
    const n = xs.length;
    if (n < 3) return 0;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      sx += xs[i];
      sy += ys[i];
    }
    const mx = sx / n;
    const my = sy / n;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx;
      const dy = ys[i] - my;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    if (sxx === 0 || syy === 0) return 0;
    const r = sxy / Math.sqrt(sxx * syy);
    return Math.min(1, r * r);
  }

  function orderAlias(entries, levelOf) {
    const levels = new Set(entries.map(levelOf));
    if (levels.size < 2) return 0;
    const codes = new Map([...levels].sort().map((level, index) => [level, index]));
    let score = 0;
    ['readIndex', 'pipetteIndex'].forEach((field) => {
      const ordered = entries.slice().sort((a, b) => a[field] - b[field] || wellSortKey(a.id).localeCompare(wellSortKey(b.id)));
      const y = ordered.map((entry) => codes.get(levelOf(entry)));
      const x = ordered.map((_, index) => index);
      score = Math.max(score, rSquared(x, y));
      /* Contiguous visit blocks, one per factor level. A block of one well
         is the well itself and would alias every factor with order, so the
         block measure is used only when every block holds at least two wells. */
      const blocks = levels.size;
      if (ordered.length >= blocks * 2) {
        const pairs = ordered.map((entry, index) => ({
          y: levelOf(entry),
          x: Math.min(blocks - 1, Math.floor(index * blocks / ordered.length)),
        }));
        const sizes = new Map();
        pairs.forEach((pair) => sizes.set(pair.x, (sizes.get(pair.x) || 0) + 1));
        if ([...sizes.values()].every((size) => size >= 2)) score = Math.max(score, uncertainty(pairs));
      }
    });
    return score;
  }

  function factorEntries(entries) {
    return entries.filter((entry) => entry.signature && !entry.role);
  }

  function measureAliases(entries) {
    const used = factorEntries(entries);
    const factors = new Set();
    used.forEach((entry) => Object.keys(entry.conditions).forEach((name) => factors.add(name)));
    const names = [...factors].sort((a, b) => a.localeCompare(b));
    const rows = [];
    names.forEach((factor) => {
      const subset = used.filter((entry) => entry.conditions[factor] !== undefined && entry.conditions[factor] !== '');
      const levels = new Set(subset.map((entry) => entry.conditions[factor]));
      AXES.forEach((axis) => {
        let alias = 0;
        if (levels.size >= 2 && subset.length >= 2) {
          if (axis.id === 'order') alias = orderAlias(subset, (entry) => entry.conditions[factor]);
          else {
            const field = axis.id === 'row' ? 'row'
              : axis.id === 'column' ? 'col'
                : axis.id === 'ring' ? 'ring'
                  : axis.id === 'quadrant' ? 'quadrant'
                    : 'plate';
            alias = uncertainty(subset.map((entry) => ({
              y: entry.conditions[factor],
              x: field === 'plate' ? entry.plate : String(entry[field]),
            })));
          }
        }
        rows.push({
          factor,
          axis: axis.id,
          phrase: axis.phrase,
          effect: axis.effect,
          alias,
          separable: alias < COMPLETE,
        });
      });
    });
    return rows;
  }

  function completeAliases(aliases) {
    return aliases.filter((row) => row.alias >= COMPLETE);
  }

  function percent(alias) {
    if (alias >= COMPLETE) return 100;
    return Math.round(alias * 1000) / 10;
  }

  function aliasDiagnostics(aliases, line) {
    return completeAliases(aliases).map((row) => diagnostic(
      'E-DOE',
      'error',
      `E-DOE: el factor ${row.factor} está 100% aliado con ${row.phrase} → efecto no separable ${row.effect}`,
      line,
    ));
  }

  function adjacentPairs(entries) {
    const groups = new Map();
    factorEntries(entries).forEach((entry) => {
      if (!groups.has(entry.signature)) groups.set(entry.signature, []);
      groups.get(entry.signature).push(entry);
    });
    const pairs = [];
    groups.forEach((group) => {
      if (group.length < 2) return;
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const left = group[i];
          const right = group[j];
          if (left.plate !== right.plate) continue;
          const distance = Math.abs(left.rowIndex - right.rowIndex) + Math.abs(left.colIndex - right.colIndex);
          if (distance === 1) pairs.push([left.id, right.id].sort((a, b) => wellSortKey(a).localeCompare(wellSortKey(b))));
        }
      }
    });
    pairs.sort((a, b) => wellSortKey(a[0]).localeCompare(wellSortKey(b[0])) || wellSortKey(a[1]).localeCompare(wellSortKey(b[1])));
    return pairs;
  }

  function replicateDiagnostic(entries, line) {
    const pairs = adjacentPairs(entries);
    if (!pairs.length) return null;
    const shown = pairs.slice(0, 8).map((pair) => `${pair[0].replace(/^\d+:/, '')}–${pair[1].replace(/^\d+:/, '')}`);
    const suffix = pairs.length > shown.length ? ` (${pairs.length} pares, incluidos ${shown.join(', ')})` : ` (${shown.join(', ')})`;
    return diagnostic('W-DOE', 'warning', `W-DOE: réplicas contiguas${suffix}`, line);
  }

  function controlDiagnostic(entries, line) {
    const controls = entries.filter((entry) => entry.role);
    if (!controls.length) return null;
    const onBorder = controls.filter((entry) => entry.ring === 0);
    if (!onBorder.length) return null;
    return diagnostic('W-DOE', 'warning', `W-DOE: ${onBorder.length}/${controls.length} pocillos de control en el borde`, line);
  }

  function formatDiagnostic(geometry, constraints, line) {
    if (!constraints.declaredFormats.length) return null;
    if (constraints.declaredFormats.includes(geometry.format)) return null;
    return diagnostic(
      'E-DOE',
      'error',
      `E-DOE: la placa es de ${geometry.format} pocillos y el banco declara ${constraints.declaredFormats.join(', ')}`,
      line,
    );
  }

  function cvFromBlank(values) {
    const units = loadModule('absolute-units-core.js', 'AbsoluteUnitsCore');
    if (!units || typeof units.fitCalibrant !== 'function') return null;
    const fit = units.fitCalibrant({ blank: values, points: [], channel: 'fluorescence' });
    if (!fit || !(fit.blankN >= 2) || !(fit.blankMean > 0) || !(fit.blankSd >= 0)) return null;
    return { cv: fit.blankSd / fit.blankMean, source: 'blankStats' };
  }

  function cvFromPrediction(fit, raw, assay) {
    const units = loadModule('absolute-units-core.js', 'AbsoluteUnitsCore');
    if (!units || typeof units.convertValue !== 'function' || !fit || raw == null) return null;
    const converted = units.convertValue(raw, fit, assay || {});
    if (!converted || !(converted.se > 0) || !(Math.abs(converted.absolute) > 0)) return null;
    return { cv: converted.se / Math.abs(converted.absolute), source: 'predictionSe' };
  }

  /* A bare number above 1 is read as a percent (7.4 → 7.4%). A coefficient
     of variation is either a fraction in [0, 1] or a percent sign. 150% is
     written 150% or 1.5, so a unitless 7.4 is not taken as 740%. */
  function normalizeCv(value) {
    const n = finite(value);
    if (n === null || n < 0) return null;
    if (n > 1) return n / 100;
    return n;
  }

  function measureCv(input) {
    const noise = input && input.noise && typeof input.noise === 'object' ? input.noise : {};
    const explicit = normalizeCv(noise.cv != null ? noise.cv : input && input.cv);
    if (explicit !== null) return { cv: explicit, source: finite(noise.cv != null ? noise.cv : input.cv) > 1 ? 'cv-percent' : 'cv' };

    const blank = noise.blank || (input && input.blank) || (input && input.calibration && input.calibration.blank);
    if (blank != null) {
      const measured = cvFromBlank(blank);
      if (measured) return measured;
    }
    if (noise.readings != null) {
      const measured = cvFromBlank(noise.readings);
      if (measured) return Object.assign({}, measured, { source: 'blankStats' });
    }

    const fit = noise.fit || (input && input.fit) || (input && input.calibration);
    if (fit && finite(fit.blankMean) > 0 && finite(fit.blankSd) !== null && finite(fit.blankSd) >= 0 && finite(fit.blankN) >= 2) {
      return { cv: fit.blankSd / fit.blankMean, source: 'blankStats' };
    }
    const raw = noise.raw != null ? noise.raw : input && input.raw;
    if (fit && raw != null) {
      const measured = cvFromPrediction(fit, raw, noise.assay || (input && input.assay));
      if (measured) return measured;
    }
    const se = finite(noise.predictionSe != null ? noise.predictionSe : input && input.predictionSe);
    const absolute = finite(noise.absolute != null ? noise.absolute : input && input.absolute);
    if (se !== null && se > 0 && absolute !== null && Math.abs(absolute) > 0) {
      return { cv: se / Math.abs(absolute), source: 'predictionSe' };
    }
    return null;
  }

  function replicateCount(doe, entries) {
    const groups = new Map();
    factorEntries(entries).forEach((entry) => {
      groups.set(entry.signature, (groups.get(entry.signature) || 0) + 1);
    });
    if (groups.size) return Math.min(...groups.values());
    const declared = finite(doe && doe.replicates);
    if (declared !== null && declared >= 1) return Math.round(declared);
    return null;
  }

  function assessPower(input, doe, entries, line) {
    const metric = text(input && input.hypothesis && input.hypothesis.success_metric || input && input.success || doe && doe.success_metric);
    const target = parseFold(metric);
    const measured = measureCv(input || {});
    const alpha = finite(input && input.alpha);
    const power = finite(input && input.power);
    const level = alpha !== null && alpha > 0 && alpha < 1 ? alpha : DEFAULT_ALPHA;
    const targetPower = power !== null && power > 0 && power < 1 ? power : DEFAULT_POWER;
    if (!measured && !target && !metric) return { power: null, diagnostics: [] };
    if (!measured) {
      return {
        power: { measured: false, target, metric },
        diagnostics: [diagnostic('W-DOE', 'warning', 'W-DOE: no hay calibración medida; no se calcula el efecto mínimo detectable', line)],
      };
    }
    if (!target) {
      const message = metric
        ? 'W-DOE: la métrica de éxito no declara un fold numérico; no se compara la potencia'
        : 'W-DOE: no hay success_metric con un fold numérico; no se compara la potencia';
      if (!metric) return { power: { measured: true, cv: measured.cv, source: measured.source, target: null }, diagnostics: [] };
      return {
        power: { measured: true, cv: measured.cv, source: measured.source, target: null, metric },
        diagnostics: [diagnostic('W-DOE', 'warning', message, line)],
      };
    }
    const n = replicateCount(doe, entries);
    if (n === null) {
      return {
        power: { measured: true, cv: measured.cv, source: measured.source, target, n: null },
        diagnostics: [diagnostic('W-DOE', 'warning', 'W-DOE: no hay número de réplicas; no se calcula el efecto mínimo detectable', line)],
      };
    }
    if (n < 2) {
      return {
        power: { measured: true, cv: measured.cv, source: measured.source, target, n, sufficient: false, requiredN: 2 },
        diagnostics: [diagnostic('E-DOE', 'error', `E-DOE: con CV ${formatCv(measured.cv)} y n=${n} no hay contraste de dos grupos (hacen falta al menos 2 réplicas por condición); tu criterio pide ${formatFold(target)} → n=2`, line)],
      };
    }
    const detected = minimumDetectableFold(measured.cv, n, level, targetPower);
    if (!detected) {
      return {
        power: { measured: true, cv: measured.cv, source: measured.source, target, n },
        diagnostics: [diagnostic('W-DOE', 'warning', 'W-DOE: no se pudo evaluar la fórmula de potencia para este CV y n', line)],
      };
    }
    const requiredN = requiredReplicates(measured.cv, target, level, targetPower);
    const sufficient = Math.log(detected.fold) <= Math.abs(Math.log(target)) + 1e-12;
    const needed = requiredN == null ? `n>${MAX_REPLICATES}` : `n=${requiredN}`;
    const sentence = `con CV ${formatCv(measured.cv)} y n=${n} detectas ${formatFold(detected.fold)}, tu criterio pide ${formatFold(target)} → ${needed}`;
    const row = {
      measured: true,
      source: measured.source,
      cv: measured.cv,
      n,
      alpha: detected.alpha,
      power: detected.power,
      sigma: detected.sigma,
      fold: detected.fold,
      target,
      requiredN,
      sufficient,
    };
    if (!sufficient) {
      return { power: row, diagnostics: [diagnostic('E-DOE', 'error', `E-DOE: ${sentence}`, line)] };
    }
    return { power: row, diagnostics: [diagnostic('DOE', 'info', `DOE: ${sentence}`, line)] };
  }

  function columnLocked(entries, col, constraints) {
    if (constraints.lockedColumns.has(col)) return true;
    if (!(constraints.channels >= constraints.rows)) return false;
    const column = entries.filter((entry) => entry.col === col);
    if (column.length !== constraints.rows) return false;
    if (column.some((entry) => entry.blocked)) return false;
    const signatures = new Set(column.map((entry) => entry.signature || entry.role || ''));
    return signatures.size === 1;
  }

  function swapAllowed(left, right, entries, constraints) {
    if (!left || !right || left.id === right.id) return false;
    if (left.blocked || right.blocked) return false;
    if (left.plate !== right.plate) return false;
    if (constraints.reserveBorder && (left.ring === 0) !== (right.ring === 0)) return false;
    if (left.col !== right.col && (columnLocked(entries, left.col, constraints) || columnLocked(entries, right.col, constraints))) return false;
    return true;
  }

  function exchange(entries, i, j) {
    const fields = ['conditions', 'signature', 'role'];
    fields.forEach((field) => {
      const tmp = entries[i][field];
      entries[i][field] = entries[j][field];
      entries[j][field] = tmp;
    });
  }

  function cloneEntries(entries) {
    return entries.map((entry) => ({
      ...entry,
      conditions: Object.assign({}, entry.conditions),
    }));
  }

  /* Greedy repair. A single swap that clears every complete alias is the
     minimum. Otherwise each step keeps a swap that removes the most
     complete aliases and does not increase their count. Ties are broken
     by a Fisher–Yates shuffle of the lexicographic pair list, drawn from
     mulberry32(seed). The seed is doe.randomization_seed. The set is
     reproducible and small; it is not a claim that a shorter overlapping
     sequence cannot exist when no one-swap solution exists. */
function couldBreak(left, right, broken) {
  return broken.some((row) => {
    const a = left.conditions[row.factor];
    const b = right.conditions[row.factor];
    if (a === undefined || b === undefined || a === b) return false;
    if (row.axis === 'row') return left.row !== right.row;
    if (row.axis === 'column') return left.col !== right.col;
    if (row.axis === 'ring') return left.ring !== right.ring;
    if (row.axis === 'quadrant') return left.quadrant !== right.quadrant;
    if (row.axis === 'plate') return left.plate !== right.plate;
    return left.readIndex !== right.readIndex || left.pipetteIndex !== right.pipetteIndex;
  });
}

function repairEntries(entries, seed, constraints) {
  const prng = loadModule('seeded-prng.js', 'SeededPrng');
  const rng = prng.mulberry32(prng.toUint32(seed == null ? 0 : seed));
  const working = cloneEntries(entries);
  const swaps = [];
  const limit = Math.max(1, working.length);
  for (let step = 0; step < limit; step++) {
    const broken = completeAliases(measureAliases(working));
    const before = broken.length;
    if (before === 0) break;
    const candidates = [];
    for (let i = 0; i < working.length; i++) {
      for (let j = i + 1; j < working.length; j++) {
        if (working[i].signature === working[j].signature && working[i].role === working[j].role) continue;
        if (!couldBreak(working[i], working[j], broken)) continue;
        candidates.push([i, j]);
      }
    }
      candidates.sort((a, b) => wellSortKey(working[a[0]].id).localeCompare(wellSortKey(working[b[0]].id))
        || wellSortKey(working[a[1]].id).localeCompare(wellSortKey(working[b[1]].id)));
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = candidates[i];
        candidates[i] = candidates[j];
        candidates[j] = tmp;
      }
      let best = null;
      let bestScore = 0;
      candidates.forEach((pair) => {
        if (!swapAllowed(working[pair[0]], working[pair[1]], working, constraints)) return;
        exchange(working, pair[0], pair[1]);
        const after = completeAliases(measureAliases(working)).length;
        exchange(working, pair[0], pair[1]);
        const score = before - after;
        if (score > bestScore) {
          bestScore = score;
          best = pair;
        }
      });
      if (!best) break;
      const left = working[best[0]];
      const right = working[best[1]];
      const labelIds = [left.id, right.id].sort((a, b) => wellSortKey(a).localeCompare(wellSortKey(b)));
      exchange(working, best[0], best[1]);
      swaps.push({
        a: labelIds[0] === left.id ? left.sourceId : right.sourceId,
        b: labelIds[0] === left.id ? right.sourceId : left.sourceId,
        label: `${labelIds[0].replace(/^\d+:/, '')}↔${labelIds[1].replace(/^\d+:/, '')}`,
      });
    }
    return { entries: working, swaps };
  }

function remainingAliasDiagnostics(before, after, constraints, line) {
    const still = completeAliases(after).filter((row) => completeAliases(before).some((item) => item.factor === row.factor && item.axis === row.axis));
    if (!still.length) return [];
    const limits = [];
    if (constraints.reserveBorder) limits.push('el borde reservado');
    if (constraints.channels > 1 || constraints.lockedColumns.size) limits.push('las columnas de multicanal');
    limits.push('los pocillos bloqueados');
    return still.map((row) => diagnostic(
      'W-DOE',
      'warning',
      `W-DOE: el alias de ${row.factor} con ${row.phrase} permanece; no hay un intercambio que lo rompa sin violar ${limits.join(', ')}`,
      line,
    ));
  }

  function lookupKey(wells, id) {
    if (wells && Object.prototype.hasOwnProperty.call(wells, id)) return id;
    const parsed = parseWellId(id);
    if (!parsed || !wells) return null;
    return Object.keys(wells).find((key) => {
      const other = parseWellId(key);
      return other && other.plate === parsed.plate && other.row === parsed.row && other.col === parsed.col;
    }) || null;
  }

  function applySwaps(wells, swaps) {
    const next = Object.assign({}, wells || {});
    (swaps || []).forEach((swap) => {
      const leftKey = lookupKey(next, swap.a);
      const rightKey = lookupKey(next, swap.b);
      if (!leftKey || !rightKey) return;
      const left = next[leftKey];
      const right = next[rightKey];
      next[leftKey] = right;
      next[rightKey] = left;
    });
    return next;
  }

  function roundAlias(value) {
    return Math.round(value * 1e6) / 1e6;
  }

  function versionToken(audit) {
    if (typeof audit === 'string') return text(audit);
    const source = audit || {};
    const aliases = (source.aliases || []).map((row) => ({
      factor: row.factor,
      axis: row.axis,
      alias: roundAlias(row.alias),
    })).sort((a, b) => a.factor.localeCompare(b.factor) || a.axis.localeCompare(b.axis));
    const swaps = (source.swaps || []).map((swap) => swap.label || `${swap.a}↔${swap.b}`).slice().sort();
    const power = source.power && source.power.measured ? {
      cv: source.power.cv == null ? null : roundAlias(source.power.cv),
      n: source.power.n,
      fold: source.power.fold == null ? null : roundAlias(source.power.fold),
      target: source.power.target,
      requiredN: source.power.requiredN,
    } : null;
    const body = canonicalize({ v: VERSION, aliases, swaps, power });
    return `plate-audit@${VERSION}:${fnv32(body)}`;
  }

  function audit(input) {
    const source = input || {};
    const model = buildEntries(source);
    const line = Number.isInteger(source.line) ? source.line : null;
    const aliases = measureAliases(model.entries);
    const diagnostics = [];
    const formatIssue = formatDiagnostic(model.geometry, model.constraints, line);
    if (formatIssue) diagnostics.push(formatIssue);
    diagnostics.push(...aliasDiagnostics(aliases, line));
    const controls = controlDiagnostic(model.entries, line);
    if (controls) diagnostics.push(controls);
    const replicates = replicateDiagnostic(model.entries, line);
    if (replicates) diagnostics.push(replicates);
    const powerReport = assessPower(source, model.doe, model.entries, line);
    diagnostics.push(...powerReport.diagnostics);

    const seed = finite(model.doe.randomization_seed);
    const usedSeed = seed === null ? 0 : seed;
    if (seed === null && completeAliases(aliases).length) {
      diagnostics.push(diagnostic('W-DOE', 'warning', 'W-DOE: no hay semilla de randomización; la reparación usa la semilla 0', line));
    }
    const repaired = repairEntries(model.entries, usedSeed, model.constraints);
    diagnostics.push(...remainingAliasDiagnostics(aliases, measureAliases(repaired.entries), model.constraints, line));

    diagnostics.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));
    const errors = diagnostics.filter((item) => item.severity === 'error').length;
    const summary = errors
      ? `Auditoría de placa: ${completeAliases(aliases).length} alias completo${completeAliases(aliases).length === 1 ? '' : 's'}.`
      : 'Auditoría de placa: ningún factor está completamente aliado con un eje espacial.';
    const result = {
      ok: errors === 0,
      aliases: aliases.map((row) => ({
        factor: row.factor,
        axis: row.axis,
        phrase: row.phrase,
        alias: row.alias,
        percent: percent(row.alias),
        separable: row.separable,
      })),
      diagnostics,
      power: powerReport.power,
      swaps: repaired.swaps,
      seed: usedSeed,
      summary,
      constraints: {
        reserveBorder: model.constraints.reserveBorder,
        channels: model.constraints.channels,
        pipette: model.constraints.pipetteId,
        blocked: [...model.constraints.blocked].sort(),
        formats: model.constraints.declaredFormats.slice(),
      },
    };
    result.versionToken = versionToken(result);
    return result;
  }

  function parseDoe(source) {
    const lines = String(source || '').split(/\r?\n/);
    let mode = null;
    let line = null;
    const wells = {};
    const blocked = [];
    const doe = { factors: [], controls: { positive: '', negative: '', blank: '' }, runs: [] };
    let format = 96;
    let success = '';
    let cv = null;
    let blank = null;
    let reserveBorder = false;
    let pipette = '';
    const rememberFactor = (name, level) => {
      let factor = doe.factors.find((item) => item.name === name);
      if (!factor) {
        factor = { name, levels: [] };
        doe.factors.push(factor);
      }
      if (!factor.levels.includes(level)) factor.levels.push(level);
    };
    lines.forEach((raw, index) => {
      if (/^\s*doe\s*\{/i.test(raw) && !mode) {
        mode = 'doe';
        line = index + 1;
        return;
      }
      if (mode && raw.includes('}')) {
        mode = null;
        return;
      }
      if (mode !== 'doe') return;
      const well = raw.match(/^\s*well\s+((?:[Pp]?\d+\s*[:\-]\s*)?[A-Pa-p]\d+)\s*:\s*(.+)$/i);
      if (well) {
        const conditions = parseCondition(well[2]);
        Object.entries(conditions).forEach(([name, level]) => rememberFactor(name, level));
        const id = well[1].replace(/\s+/g, '').toUpperCase();
        wells[id] = Object.assign({}, wells[id], { conditions, condition: signatureOf(conditions) });
        return;
      }
      const control = raw.match(/^\s*control\s+((?:[Pp]?\d+\s*[:\-]\s*)?[A-Pa-p]\d+)\s*:\s*(\S+)/i);
      if (control) {
        const id = control[1].replace(/\s+/g, '').toUpperCase();
        wells[id] = Object.assign({}, wells[id], { role: control[2].toLowerCase(), control: true });
        return;
      }
      const blockedLine = raw.match(/^\s*blocked\s*:\s*(.+)$/i);
      if (blockedLine) {
        blockedLine[1].split(/[\s,]+/).filter(Boolean).forEach((id) => blocked.push(id));
        return;
      }
      const formatLine = raw.match(/^\s*format\s*:\s*(\d+)/i);
      if (formatLine) format = Number(formatLine[1]);
      const seedLine = raw.match(/^\s*seed\s*:\s*(-?\d+(?:\.\d+)?)/i);
      if (seedLine) doe.randomization_seed = Number(seedLine[1]);
      const reps = raw.match(/^\s*replicates\s*:\s*(\d+)/i);
      if (reps) doe.replicates = Number(reps[1]);
      const successLine = raw.match(/^\s*success\s*:\s*(.+)$/i);
      if (successLine) success = successLine[1].trim();
      const cvLine = raw.match(/^\s*cv\s*:\s*(\d+(?:[.,]\d+)?)\s*(%)?/i);
      if (cvLine) cv = cvLine[2] ? Number(cvLine[1].replace(',', '.')) / 100 : Number(cvLine[1].replace(',', '.'));
      const blankLine = raw.match(/^\s*blank\s*:\s*(.+)$/i);
      if (blankLine) blank = blankLine[1].split(/[\s,;]+/).map(Number).filter(Number.isFinite);
      const border = raw.match(/^\s*reserve_border\s*:\s*(true|false|si|sí|no)/i);
      if (border) reserveBorder = /^(true|si|sí)$/i.test(border[1]);
      const pipetteLine = raw.match(/^\s*pipette\s*:\s*(\S+)/i);
      if (pipetteLine) pipette = pipetteLine[1];
      const positive = raw.match(/^\s*positive\s*:\s*(.+)$/i);
      if (positive) doe.controls.positive = positive[1].trim();
      const negative = raw.match(/^\s*negative\s*:\s*(.+)$/i);
      if (negative) doe.controls.negative = negative[1].trim();
    });
    if (line == null) return null;
    return {
      doe,
      plate: { format, wells, blocked, reserveBorder },
      hypothesis: success ? { success_metric: success } : { success_metric: '' },
      noise: cv != null || blank ? { cv: cv == null ? undefined : cv, blank: blank || undefined } : null,
      reserveBorder,
      pipette,
      line,
    };
  }

  function evaluateSource(source) {
    const parsed = parseDoe(source);
    if (!parsed) return null;
    return audit(parsed);
  }

  return {
    VERSION,
    AXES,
    DEFAULT_ALPHA,
    DEFAULT_POWER,
    studentTQuantile,
    minimumDetectableFold,
    requiredReplicates,
    parseFold,
    formatCv,
    formatFold,
    audit,
    repair(input) {
      const report = audit(input);
      return { swaps: report.swaps, seed: report.seed, versionToken: report.versionToken, aliases: report.aliases };
    },
    applySwaps,
    versionToken,
    evaluateSource,
    parseDoe,
  };
});
