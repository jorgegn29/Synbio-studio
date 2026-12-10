/* Evolutionary generation budget.
   One number is how many generations a construct stays mostly functional.
   The other is how many generations the user's own protocol spends
   (preculture + passages/dilutions + scale-up). Production cultures often
   fall over on that same scale, around 70 generations. This module reports
   the two numbers as a compiler diagnostic and a minimal repair.

   Mutation offer reuses synth-providers.analyzeComplexity and the
   shared-stretch comparison in assembly-screening-core. Burden becomes a
   selection coefficient through the outline score, explorer-data.inferBurden,
   and multiscale-engine's burdenCoeff at the origin copy number. Protocol
   generations are read from the experiments-engine protocol_link shape.
   The result is a DBTL-EvoBudget trailer and part of the synbio.lock
   signature when a caller passes evoBudget.

   Functional fraction follows the deterministic mutation-selection
   recurrence dq/dg = (1-q)(μ + s q), q(0) = 0. The broken mutant has
   advantage s because it shed the load. Half-life is the first generation
   at which the functional fraction is at most 1/2. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EvoStabilityCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  /* Coupling.cellularToPopulation's default: growth-rate reduction per
     protein molecule. Not refitted here. */
  const BURDEN_COEFF = 0.001;
  const BASAL_MU = 0.8;
  /* Puts an outline score × copy number onto the protein scale that
     burdenCoeff expects. Not a measured molecule count. */
  const PROTEIN_SCALE = 0.015;
  /* Share of generations an inducible circuit is on during a seed train.
     Constitutive expression is on the whole way. */
  const INDUCIBLE_DUTY = 0.15;
  const REPEAT_MIN = 12;
  const HOMO_MIN = 6;
  const HAIRPIN_MIN = 10;
  const SPACER_BP = 2500;
  const MU_PER_WEIGHT = 8e-6;
  const MU_PER_BP = 1e-10;
  const DOMINANT_SHARE = 0.25;
  const DEFAULT_COPY = 15;
  const DEFAULT_PRECULTURE = 16;
  const DEFAULT_SCALEUP = 36;
  const CURVE_CAP = 240;
  const BURDEN_FACTOR = { low: 1, medium: 2, high: 4 };
  /* pUC 500 is the parts-catalog high-copy origin. ColE1 30, p15A 15,
     pSC101 5, F 1, and 2μ 60 match the diagnostics origin table.
     Wild-type pMB1 is the catalog's ~20, not the pUC boost. */
  const ORIGIN_COPIES = {
    puc: 500, puc19: 500, puc18: 500,
    cole1: 30,
    pmb1: 20,
    p15a: 15,
    pbbr1: 10,
    psc101: 5,
    f: 1, fori: 1,
    '2mu': 60, '2micron': 60,
    cenars: 1, cen: 1,
  };
  const COPY_LADDER = [500, 30, 20, 15, 10, 5, 1];
  const GENETIC_CODE = {
    TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L', CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L',
    ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M', GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V',
    TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S', CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P',
    ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T', GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A',
    TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*', CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q',
    AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K', GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E',
    TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W', CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R',
    AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R', GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G',
  };

  let multiscaleCache;
  let explorerCache;
  let outlineCache;
  let screenCache;
  let synthCache;

  function loadModule(file, globalName) {
    if (typeof require === 'function') {
      try { return require('./' + file); } catch (_) { /* classic browser script */ }
    }
    if (typeof globalThis !== 'undefined' && globalThis[globalName]) return globalThis[globalName];
    return null;
  }

  function host() {
    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.window) root.window = root;
    if (!root.document) {
      const node = () => ({ id: '', textContent: '', style: {}, appendChild() {}, setAttribute() {} });
      root.document = {
        getElementById() { return null; },
        createElement: node,
        querySelector() { return null; },
        head: { appendChild() {} },
        body: { appendChild() {} },
      };
    }
    return root;
  }

  function screening() {
    if (screenCache !== undefined) return screenCache;
    screenCache = loadModule('assembly-screening-core.js', 'AssemblyScreeningCore');
    return screenCache;
  }

  function synth() {
    if (synthCache !== undefined) return synthCache;
    synthCache = loadModule('synth-providers.js', 'SynthProviders');
    return synthCache;
  }

  function multiscale() {
    if (multiscaleCache !== undefined) return multiscaleCache;
    const root = host();
    if (root.MultiscaleEngine && root.MultiscaleEngine.Coupling) {
      multiscaleCache = root.MultiscaleEngine;
      return multiscaleCache;
    }
    try {
      if (typeof require === 'function') require('./multiscale-engine.js');
    } catch (_) { /* UI engine is optional */ }
    multiscaleCache = root.MultiscaleEngine || null;
    return multiscaleCache;
  }

  function explorer() {
    if (explorerCache !== undefined) return explorerCache;
    const root = host();
    if (root.SynBioData && typeof root.SynBioData.inferBurden === 'function') {
      explorerCache = root.SynBioData;
      return explorerCache;
    }
    try {
      if (typeof require === 'function') require('./explorer-data.js');
    } catch (_) { /* catalog is optional */ }
    explorerCache = root.SynBioData || null;
    return explorerCache;
  }

  function outline() {
    if (outlineCache !== undefined) return outlineCache;
    const root = host();
    if (root.BioOutline && typeof root.BioOutline.workbenchBurdenScore === 'function') {
      outlineCache = root.BioOutline;
      return outlineCache;
    }
    try {
      if (typeof require === 'function') require('./bio-outline-engine.js');
    } catch (_) { /* outline panel is optional */ }
    outlineCache = root.BioOutline || null;
    return outlineCache;
  }

  function text(value) {
    return String(value ?? '').trim();
  }

  function dna(value) {
    return text(value).toUpperCase().replace(/[^ACGT]/g, '');
  }

  function finite(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function complement(base) {
    return ({ A: 'T', T: 'A', G: 'C', C: 'G' })[base] || 'N';
  }

  function rc(sequence) {
    let out = '';
    for (let i = sequence.length - 1; i >= 0; i--) out += complement(sequence[i]);
    return out;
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

  function clone(value) {
    return JSON.parse(JSON.stringify(value === undefined ? null : value));
  }

  function snap(value) {
    return Math.round(value * 1e8) / 1e8;
  }

  function start0(part) {
    if (!Number.isInteger(part.start)) return null;
    if (part.start <= 0) return 0;
    return part.start - 1;
  }

  function originKey(name) {
    return text(name).toLowerCase().replace(/μ|µ/g, 'mu').replace(/[^a-z0-9]+/g, '');
  }

  function copyFromName(name) {
    const key = originKey(name);
    if (ORIGIN_COPIES[key] != null) return ORIGIN_COPIES[key];
    if (key === '2mu' || key === '2micron' || key === 'twomu') return 60;
    return null;
  }

  function copyNumberOf(input) {
    const direct = finite(input.copyNumber);
    if (direct != null && direct > 0) return direct;
    const named = copyFromName(input.origin || input.ori);
    if (named) return named;
    const parts = Array.isArray(input.parts) ? input.parts : [];
    for (const part of parts) {
      const role = text(part.role || part.type).toLowerCase();
      if (!/origin|ori/.test(role) && !/origin|ori/.test(text(part.name))) continue;
      const fromPart = finite(part.copyNumber || part.copies);
      if (fromPart != null && fromPart > 0) return fromPart;
      const fromName = copyFromName(part.name || part.id || part.origin);
      if (fromName) return fromName;
    }
    return DEFAULT_COPY;
  }

  function originForCopies(copies) {
    const named = [[500, 'pUC'], [30, 'ColE1'], [20, 'pMB1'], [15, 'p15A'], [10, 'pBBR1'], [5, 'pSC101'], [1, 'F']];
    const hit = named.find(([n]) => n === copies);
    return hit ? hit[1] : '';
  }

  function nextLowerCopy(copies) {
    return COPY_LADDER.find((n) => n < copies) || null;
  }

  function starsToScore(value) {
    const body = String(value || '');
    const stars = (body.match(/★/g) || []).length;
    if (stars) return stars;
    if (/fuerte|high|alto|verde\+|luz/i.test(body)) return 5;
    if (/medio|moderate|balanced/i.test(body)) return 3;
    if (/bajo|debil|débil|weak/i.test(body)) return 2;
    return 3;
  }

  /* Same branches as explorer-data.inferBurden. The live function is used
     when the catalog has been loaded. */
  function burdenLevel(part) {
    const len = Number(part.len || (part.sequence ? dna(part.sequence).length : 0));
    const view = { type: part.type || '', strength: part.strength, len };
    const live = explorer();
    if (live && typeof live.inferBurden === 'function') return live.inferBurden(view);
    const strength = starsToScore(view.strength);
    if (view.type === 'Origin' && strength >= 5) return 'high';
    if (view.type === 'CRISPR' || len >= 4000) return 'high';
    if (strength >= 4 || len >= 1000) return 'medium';
    return 'low';
  }

  function burdenFactor(parts) {
    let factor = 1;
    let level = 'low';
    const rank = { low: 1, medium: 2, high: 3 };
    for (const part of parts) {
      const got = burdenLevel(part);
      if ((rank[got] || 1) > (rank[level] || 1)) level = got;
      factor = Math.max(factor, BURDEN_FACTOR[got] || 1);
    }
    return { factor, level };
  }

  function outlineStats(input) {
    const parts = Array.isArray(input.parts) ? input.parts : [];
    const stats = { cds: 0, gene: 0, reporter: 0, totalTUs: 0, totalInteractions: 0, maxBSL: Number(input.bsl || input.biosafety || 0) || 0 };
    const tus = new Set();
    for (const part of parts) {
      const role = text(part.role || part.type || part.category).toLowerCase();
      if (role.includes('reporter')) stats.reporter += 1;
      else if (role.includes('gene')) stats.gene += 1;
      else if (role.includes('cds') || role === 'coding') stats.cds += 1;
      if (part.tu || part.unit) tus.add(part.tu || part.unit);
    }
    stats.totalTUs = tus.size;
    stats.totalInteractions = Array.isArray(input.interactions) ? input.interactions.length : 0;
    return stats;
  }

  function localOutlineScore(stats, sequenceLength) {
    const codingCount = (stats.cds || 0) + (stats.gene || 0) + (stats.reporter || 0);
    let score = codingCount * 10 + (stats.totalTUs || 0) * 8 + (stats.totalInteractions || 0) * 6;
    if ((sequenceLength || 0) > 4000) score += 8;
    if ((stats.maxBSL || 0) > 1) score += 6;
    return score;
  }

  function resolvedOutline(input, sequenceLength) {
    if (input.burden && finite(input.burden.score) != null) return { score: finite(input.burden.score), source: 'input' };
    if (finite(input.burdenScore) != null) return { score: finite(input.burdenScore), source: 'input' };
    if (typeof input.burden === 'number' && Number.isFinite(input.burden)) return { score: input.burden, source: 'input' };
    const stats = outlineStats(input);
    const live = outline();
    let score = live && typeof live.workbenchBurdenScore === 'function'
      ? live.workbenchBurdenScore(stats, sequenceLength)
      : localOutlineScore(stats, sequenceLength);
    if (input.burden && input.burden.tone === 'danger') score = Math.max(score, 40);
    else if (input.burden && input.burden.tone === 'warn') score = Math.max(score, 22);
    return { score, source: live && live.workbenchBurdenScore ? 'bio-outline' : 'outline-formula' };
  }

  function outlineScore(input, sequenceLength) {
    return resolvedOutline(input || {}, sequenceLength).score;
  }

  function dutyOf(input) {
    if (input.inducible === true || input.expression === 'inducible') return INDUCIBLE_DUTY;
    return 1;
  }

  function selectionOf(protein, coeff) {
    const engine = multiscale();
    const couple = engine && engine.Coupling && engine.Coupling.cellularToPopulation;
    if (typeof couple === 'function') {
      const fit = couple(protein, { basalMu: BASAL_MU, burdenCoeff: coeff });
      if (fit && finite(fit.muMax) != null && fit.muMax > 0) {
        return {
          s: Math.max(0, BASAL_MU / fit.muMax - 1),
          source: 'multiscale',
          metabolicBurden: fit.metabolicBurden,
          burdenCoeff: coeff,
        };
      }
    }
    return {
      s: Math.max(0, Math.exp(coeff * protein) - 1),
      source: 'burdenCoeff',
      metabolicBurden: 1 - Math.exp(-coeff * protein),
      burdenCoeff: coeff,
    };
  }

  function mutantFraction(g, s, mu) {
    if (!(mu > 0) || !(g > 0)) return 0;
    const advantage = s > 0 ? s : 0;
    const decay = Math.exp(-g * (advantage + mu));
    const q = mu * (1 - decay) / (advantage * decay + mu);
    if (!Number.isFinite(q)) return 1;
    return Math.min(1, Math.max(0, q));
  }

  function functionalAt(g, s, mu) {
    return snap(1 - mutantFraction(g, s, mu));
  }

  function halfLifeOf(s, mu) {
    if (!(mu > 0)) return null;
    const advantage = s > 0 ? s : 0;
    const closed = Math.log(advantage / mu + 2) / (advantage + mu);
    let n = Math.max(1, Math.min(1000000, Math.round(closed)));
    while (n < 1000000 && mutantFraction(n, advantage, mu) < 0.5) n += 1;
    while (n > 1 && mutantFraction(n - 1, advantage, mu) >= 0.5) n -= 1;
    return n;
  }

  function repeatWeight(length, spacer) {
    return (length / REPEAT_MIN) ** 2 * Math.exp(-Math.max(0, spacer) / SPACER_BP);
  }

  function homoWeight(length) {
    return 0.35 * (length - (HOMO_MIN - 1)) ** 2;
  }

  function hairpinWeight(length, loop) {
    return 0.2 * (length / HAIRPIN_MIN) * Math.exp(-Math.max(0, loop) / 40);
  }

  function ssrWeight(length, period) {
    return 0.45 * (length / REPEAT_MIN) / Math.max(2, period);
  }

  function resolveSequence(input) {
    if (input.sequence) return dna(input.sequence);
    const parts = (Array.isArray(input.parts) ? input.parts : []).map((part, index) => ({
      sequence: dna(part.sequence),
      start: start0(part),
      index,
    })).filter((part) => part.sequence);
    const placed = parts.filter((part) => part.start != null).sort((a, b) => a.start - b.start || a.index - b.index);
    if (placed.length && placed[0].start === 0) {
      let seq = '';
      let cursor = 0;
      for (const part of placed) {
        if (part.start !== cursor) return parts.sort((a, b) => a.index - b.index).map((item) => item.sequence).join('');
        seq += part.sequence;
        cursor += part.sequence.length;
      }
      return seq;
    }
    return parts.sort((a, b) => a.index - b.index).map((part) => part.sequence).join('');
  }

  function normalizeParts(input, sequence) {
    return (Array.isArray(input.parts) ? input.parts : []).map((part, index) => {
      const seq = dna(part.sequence);
      const start = start0(part);
      const item = {
        id: text(part.id || `part${index + 1}`),
        role: text(part.role || part.type || '').toLowerCase(),
        type: part.type || '',
        tu: text(part.tu || part.unit || ''),
        strength: part.strength,
        len: Number(part.len || seq.length || 0),
        sequence: seq,
        start,
        fixed: part.fixed === true,
        frame: Number.isInteger(part.frame) ? part.frame : 0,
        line: Number.isInteger(part.line) ? part.line : null,
        index,
      };
      if (!item.sequence && item.start != null && sequence && item.len > 0) {
        item.sequence = sequence.slice(item.start, item.start + item.len);
      }
      if (item.start == null && item.sequence && sequence) {
        const at = sequence.indexOf(item.sequence);
        if (at >= 0) item.start = at;
      }
      if (!item.len && item.sequence) item.len = item.sequence.length;
      return item;
    }).sort((a, b) => (a.start == null ? 1 : 0) - (b.start == null ? 1 : 0) || (a.start || 0) - (b.start || 0) || a.index - b.index);
  }

  function partAt(parts, index0) {
    const hits = parts.filter((part) => part.start != null && part.sequence && index0 >= part.start && index0 < part.start + part.sequence.length);
    hits.sort((a, b) => a.start - b.start || a.index - b.index);
    return hits[0] || null;
  }

  function fixedSpans(input, parts) {
    const spans = [];
    const list = Array.isArray(input.fixed) ? input.fixed : [];
    list.forEach((item) => {
      if (Array.isArray(item) && item.length >= 2) spans.push({ start: Number(item[0]), end: Number(item[1]) });
      else if (item && finite(item.start) != null && finite(item.end) != null) spans.push({ start: Number(item.start), end: Number(item.end) });
    });
    parts.forEach((part) => {
      if (!part.fixed || part.start == null || !part.sequence) return;
      spans.push({ start: part.start + 1, end: part.start + part.sequence.length });
    });
    return spans.filter((span) => Number.isFinite(span.start) && Number.isFinite(span.end) && span.end >= span.start);
  }

  function overlaps(start, end, spans) {
    return spans.some((span) => start <= span.end && end >= span.start);
  }

  function findDirectRepeats(sequence, parts) {
    const screen = screening();
    const stretch = screen && screen.sharedStretch;
    const n = sequence.length;
    if (typeof stretch !== 'function' || n < REPEAT_MIN * 2) return [];
    const index = new Map();
    for (let i = 0; i + REPEAT_MIN <= n; i++) {
      const mer = sequence.slice(i, i + REPEAT_MIN);
      let list = index.get(mer);
      if (!list) index.set(mer, list = []);
      if (list.length < 24) list.push(i);
    }
    const found = [];
    const seen = new Set();
    for (const positions of index.values()) {
      for (let a = 0; a < positions.length; a++) {
        for (let b = a + 1; b < positions.length && b <= a + 4; b++) {
          const s1 = positions[a];
          const s2 = positions[b];
          if (s2 < s1 + REPEAT_MIN) continue;
          let length = REPEAT_MIN;
          while (s1 + length < s2 && s2 + length < n && sequence[s1 + length] === sequence[s2 + length]) length += 1;
          if (s1 > 0 && sequence[s1 - 1] === sequence[s2 - 1] && s2 - 1 >= s1 + length) continue;
          const left = sequence.slice(s1, s1 + length);
          const right = sequence.slice(s2, s2 + length);
          const shared = stretch(left, right, REPEAT_MIN);
          if (!shared || shared.length < REPEAT_MIN) continue;
          const used = Math.min(length, shared.length);
          if (/^(.)\1+$/.test(sequence.slice(s1, s1 + used))) continue;
          const token = `${s1}:${s2}:${used}`;
          if (seen.has(token)) continue;
          seen.add(token);
          const spacer = s2 - (s1 + used);
          const partA = partAt(parts, s1);
          const partB = partAt(parts, s2);
          found.push({
            kind: 'direct-repeat',
            start: s1 + 1,
            end: s1 + used,
            other: s2 + 1,
            length: used,
            spacer,
            weight: repeatWeight(used, spacer),
            duplicated: !!(partA && partB && partA.sequence && partA.sequence === partB.sequence),
            ids: [partA && partA.id, partB && partB.id].filter(Boolean),
            tus: [partA && (partA.tu || partA.id), partB && (partB.tu || partB.id)].filter(Boolean),
            roles: [partA && partA.role, partB && partB.role],
            locusA: { start: s1, length: used },
            locusB: { start: s2, length: used },
            line: (partA && partA.line) || (partB && partB.line) || null,
          });
        }
      }
    }
    found.sort((a, b) => b.weight - a.weight || a.start - b.start || a.other - b.other);
    return found.slice(0, 16);
  }

  function findHomopolymers(sequence) {
    const found = [];
    const re = /([ACGT])\1{5,}/g;
    let match;
    while ((match = re.exec(sequence))) {
      found.push({
        kind: 'homopolymer',
        start: match.index + 1,
        end: match.index + match[0].length,
        length: match[0].length,
        base: match[1],
        weight: homoWeight(match[0].length),
        locus: { start: match.index, length: match[0].length },
      });
    }
    return found;
  }

  function findHairpins(sequence) {
    const screen = screening();
    const stretch = screen && screen.sharedStretch;
    const n = sequence.length;
    if (typeof stretch !== 'function' || n < HAIRPIN_MIN * 2 + 5) return [];
    const index = new Map();
    for (let i = 0; i + HAIRPIN_MIN <= n; i++) {
      const mer = sequence.slice(i, i + HAIRPIN_MIN);
      let list = index.get(mer);
      if (!list) index.set(mer, list = []);
      if (list.length < 16) list.push(i);
    }
    const found = [];
    const seen = new Set();
    for (let left = 0; left + HAIRPIN_MIN <= n; left++) {
      const hits = index.get(rc(sequence.slice(left, left + HAIRPIN_MIN)));
      if (!hits) continue;
      for (const right of hits) {
        if (right < left + HAIRPIN_MIN + 5) continue;
        let L = left;
        let R = right;
        let len = HAIRPIN_MIN;
        while (L > 0 && R + len < n && sequence[R + len] === complement(sequence[L - 1])) {
          L -= 1;
          len += 1;
        }
        while (R - (L + len) >= 7 && sequence[L + len] === complement(sequence[R - 1])) {
          R -= 1;
          len += 1;
        }
        const loop = R - (L + len);
        if (loop < 5 || len < HAIRPIN_MIN) continue;
        const token = `${L}:${R}:${len}`;
        if (seen.has(token)) continue;
        seen.add(token);
        const shared = stretch(sequence.slice(L, L + len), rc(sequence.slice(R, R + len)), HAIRPIN_MIN);
        if (!shared || shared.length < HAIRPIN_MIN) continue;
        const used = Math.min(len, shared.length);
        found.push({
          kind: 'hairpin',
          start: L + 1,
          end: L + used,
          length: used,
          loop,
          weight: hairpinWeight(used, loop),
        });
      }
    }
    found.sort((a, b) => b.weight - a.weight || a.start - b.start);
    const kept = [];
    found.forEach((hit) => {
      if (kept.some((item) => hit.start >= item.start && hit.end <= item.end)) return;
      kept.push(hit);
    });
    return kept.slice(0, 8);
  }

  function findSsr(sequence) {
    const found = [];
    const re = /([ACGT]{2,4})\1{3,}/g;
    let match;
    while ((match = re.exec(sequence))) {
      const motif = match[1];
      if (/^(.)\1+$/.test(motif)) continue;
      found.push({
        kind: 'ssr',
        start: match.index + 1,
        end: match.index + match[0].length,
        length: match[0].length,
        motif,
        weight: ssrWeight(match[0].length, motif.length),
      });
      if (found.length >= 8) break;
    }
    return found;
  }

  function offerPhrase(hot) {
    const terminators = hot.kind === 'direct-repeat'
      && hot.roles
      && hot.roles[0] === 'terminator'
      && hot.roles[1] === 'terminator'
      && hot.tus
      && hot.tus.length >= 2;
    if (terminators) {
      return `the ${hot.length} bp direct repeat between terminators of ${hot.tus[0]} and ${hot.tus[1]}`;
    }
    if (hot.kind === 'direct-repeat' && hot.duplicated && hot.ids && hot.ids.length >= 2) {
      return `the ${hot.length} bp duplicated part ${hot.ids[0]} and ${hot.ids[1]}`;
    }
    if (hot.kind === 'direct-repeat') {
      return `the ${hot.length} bp direct repeat at bp ${hot.start} and bp ${hot.other}`;
    }
    if (hot.kind === 'homopolymer') return `the ${hot.length} bp homopolymer of ${hot.base} at bp ${hot.start}`;
    if (hot.kind === 'hairpin') return `the ${hot.length} bp hairpin at bp ${hot.start}`;
    if (hot.kind === 'ssr') return `the ${hot.length} bp simple repeat ${hot.motif} at bp ${hot.start}`;
    return `the ${hot.length} bp hotspot at bp ${hot.start}`;
  }

  function stepText(step) {
    if (typeof step === 'string') return step;
    return [step.kind, step.phase, step.step, step.name, step.text].filter(Boolean).join(' ');
  }

  function dilutionOf(step) {
    if (step && typeof step === 'object') {
      const direct = finite(step.dilution ?? step.dilution_factor ?? step.fold);
      if (direct != null && direct > 1) return direct;
    }
    const body = stepText(step);
    const ratio = body.match(/1\s*[:/]\s*(\d+(?:[.,]\d+)?)/);
    if (ratio) return Number(ratio[1].replace(',', '.'));
    const word = body.match(/dilu\w*\s+(\d+(?:[.,]\d+)?)/i);
    if (word) return Number(word[1].replace(',', '.'));
    return null;
  }

  function classifyStep(step) {
    const body = stepText(step).toLowerCase();
    if (/checkpoint|replate|replaq|secuenc/.test(body) && (step && (step.at != null || step.generation != null) || /generaci[oó]n\s*\d+|\bat\s+\d+/.test(body))) {
      return 'checkpoint';
    }
    if (/scale-?up|escal|bioreactor|biorreactor|ferment|producci[oó]n|production/.test(body)) return 'scaleup';
    if (/precult|overnight|in[oó]cul|seed/.test(body)) return 'preculture';
    if (/passag|pasaje|dilu|subcult|repic/.test(body)) return 'passage';
    if (step && typeof step === 'object' && (step.dilution || step.dilution_factor || step.fold)) return 'passage';
    return null;
  }

  function checkpointAt(step) {
    if (step && finite(step.at) != null) return finite(step.at);
    if (step && finite(step.generation) != null) return finite(step.generation);
    const match = stepText(step).match(/(?:generaci[oó]n|generation|at)\s*(\d+(?:\.\d+)?)/i);
    return match ? Number(match[1]) : null;
  }

  function stepGenerations(step, bucket) {
    if (step && typeof step === 'object' && finite(step.generations) != null && bucket !== 'checkpoint') return finite(step.generations);
    if (step && typeof step === 'object' && finite(step.doubling_min) != null && step.doubling_min > 0 && finite(step.duration_min) != null) {
      return Number(step.duration_min) / Number(step.doubling_min);
    }
    const dilution = dilutionOf(step);
    if (dilution != null && dilution > 1) return Math.log2(dilution);
    if (bucket === 'preculture') return DEFAULT_PRECULTURE;
    if (bucket === 'passage') return Math.log2(100);
    if (bucket === 'scaleup') return DEFAULT_SCALEUP;
    return 0;
  }

  function protocolSource(input) {
    if (input.protocol_link) return input.protocol_link;
    if (input.experiment && input.experiment.protocol_link) return input.experiment.protocol_link;
    if (input.protocol) return input.protocol;
    return {};
  }

  function protocolGenerations(input) {
    const source = input || {};
    const link = protocolSource(source);
    const steps = Array.isArray(link.steps) ? link.steps : [];
    let preculture = finite(link.preculture_generations) || 0;
    let passages = finite(link.passage_generations) || 0;
    let scaleup = finite(link.scaleup_generations) || 0;
    const checkpoints = [];
    steps.forEach((step) => {
      const bucket = classifyStep(step);
      if (bucket === 'checkpoint') {
        const at = checkpointAt(step);
        if (at != null) checkpoints.push(at);
        return;
      }
      if (!bucket) return;
      const generations = stepGenerations(step, bucket);
      if (bucket === 'preculture') preculture += generations;
      else if (bucket === 'passage') passages += generations;
      else scaleup += generations;
    });
    let total = preculture + passages + scaleup;
    if (!(total > 0) && finite(link.generations) != null) total = finite(link.generations);
    const extra = [];
    if (Array.isArray(source.checkpoints)) extra.push(...source.checkpoints);
    if (Array.isArray(link.checkpoints)) extra.push(...link.checkpoints);
    extra.forEach((value) => { if (finite(value) != null) checkpoints.push(finite(value)); });
    const unique = [...new Set(checkpoints.map((value) => Number(value.toPrecision(8))))].sort((a, b) => a - b);
    return { preculture, passages, scaleup, total, checkpoints: unique };
  }

  function gaps(total, checkpoints) {
    const marks = [0, ...checkpoints.filter((mark) => mark > 0 && mark < total).sort((a, b) => a - b), total];
    const out = [];
    for (let i = 1; i < marks.length; i++) {
      out.push({ start: marks[i - 1], end: marks[i], length: marks[i] - marks[i - 1] });
    }
    return out;
  }

  function suggestCheckpoints(halfLife, total, existing) {
    if (!(halfLife > 0) || !(total > halfLife)) return [];
    const marks = (existing || []).slice();
    let guard = 0;
    while (guard < 64) {
      guard += 1;
      const bad = gaps(total, marks).find((gap) => gap.length > halfLife);
      if (!bad) break;
      marks.push(bad.start + halfLife);
    }
    const have = new Set(existing || []);
    return marks.filter((mark) => !have.has(mark)).sort((a, b) => a - b);
  }

  function exceeds(halfLife, protocol) {
    if (halfLife == null || !(protocol.total > 0)) return false;
    return gaps(protocol.total, protocol.checkpoints).some((gap) => gap.length > halfLife);
  }

  function applyEdits(sequence, edits) {
    const chars = sequence.split('');
    for (const edit of edits) {
      const index = edit.start - 1;
      if (chars[index] !== edit.from) return null;
      chars[index] = edit.to;
    }
    return chars.join('');
  }

  function otherBase(sequence, index) {
    const from = sequence[index];
    const prev = sequence[index - 1] || '';
    const next = sequence[index + 1] || '';
    const order = ['C', 'G', 'A', 'T'];
    return order.find((base) => base !== from && base !== prev && base !== next) || order.find((base) => base !== from);
  }

  function translate(sequence, frame) {
    let aa = '';
    const start = frame || 0;
    for (let i = start; i + 2 < sequence.length; i += 3) aa += GENETIC_CODE[sequence.slice(i, i + 3)] || 'X';
    return aa;
  }

  function synonyms(codon) {
    const aa = GENETIC_CODE[codon];
    if (!aa || aa === '*') return [];
    return Object.keys(GENETIC_CODE).filter((item) => GENETIC_CODE[item] === aa && item !== codon);
  }

  function longestHomo(sequence) {
    const runs = sequence.match(/([ACGT])\1{5,}/g) || [];
    return runs.reduce((max, run) => Math.max(max, run.length), 0);
  }

  function codingPartAt(parts, index0) {
    const part = partAt(parts, index0);
    if (!part) return null;
    if (!/cds|gene|reporter/.test(part.role)) return null;
    return part;
  }

  function synonymousEdits(sequence, run, part, spans) {
    const frame = part.frame || 0;
    const origin = part.start;
    const local = sequence.slice(origin, origin + part.sequence.length);
    const before = translate(local, frame);
    let best = null;
    for (let i = frame; i + 2 < local.length; i += 3) {
      const codonStart = origin + i;
      if (codonStart + 3 <= run.start || codonStart >= run.start + run.length) continue;
      const codon = sequence.slice(codonStart, codonStart + 3);
      synonyms(codon).forEach((alt) => {
        const edits = [];
        for (let k = 0; k < 3; k++) {
          if (codon[k] === alt[k]) continue;
          const pos = codonStart + k;
          if (overlaps(pos + 1, pos + 1, spans)) return;
          edits.push({ start: pos + 1, end: pos + 1, from: codon[k], to: alt[k], partId: part.id });
        }
        if (!edits.length) return;
        const next = applyEdits(sequence, edits);
        if (!next) return;
        const after = translate(next.slice(origin, origin + local.length), frame);
        if (after !== before) return;
        const runNow = longestHomo(next.slice(Math.max(0, run.start - 1), run.start + run.length + 1));
        if (runNow >= run.length) return;
        const score = runNow * 10 + edits.length;
        if (!best || score < best.score) best = { edits, score };
      });
    }
    return best ? best.edits : null;
  }

  function diversifyEdits(sequence, hot, parts, spans) {
    const loci = [hot.locusA, hot.locusB].filter(Boolean);
    const editable = loci.filter((locus) => {
      for (let offset = 10; offset < locus.length; offset += 11) {
        const pos = locus.start + offset + 1;
        if (!overlaps(pos, pos, spans)) return true;
      }
      return false;
    });
    const locus = editable[editable.length - 1];
    if (!locus) return null;
    const edits = [];
    for (let offset = 10; offset < locus.length; offset += 11) {
      const index = locus.start + offset;
      const pos = index + 1;
      if (overlaps(pos, pos, spans)) continue;
      const part = codingPartAt(parts, index);
      if (part) {
        const codonOrigin = part.start + part.frame + Math.floor((index - (part.start + part.frame)) / 3) * 3;
        if (codonOrigin >= part.start && codonOrigin + 3 <= part.start + part.sequence.length) {
          const codon = sequence.slice(codonOrigin, codonOrigin + 3);
          const alt = synonyms(codon).find((item) => item[index - codonOrigin] !== codon[index - codonOrigin]);
          if (!alt) continue;
          const from = sequence[index];
          const to = alt[index - codonOrigin];
          if (from === to) continue;
          edits.push({ start: pos, end: pos, from, to, partId: part.id });
          continue;
        }
      }
      const from = sequence[index];
      const to = otherBase(sequence, index);
      if (!to || to === from) continue;
      const owner = partAt(parts, index);
      edits.push({ start: pos, end: pos, from, to, partId: owner ? owner.id : null });
    }
    return edits.length ? edits : null;
  }

  function homopolymerEdits(sequence, hot, parts, spans) {
    const run = { start: hot.start - 1, length: hot.length };
    const part = codingPartAt(parts, run.start) || codingPartAt(parts, run.start + run.length - 1);
    if (part) return synonymousEdits(sequence, run, part, spans);
    const index = run.start + Math.floor(run.length / 2);
    const pos = index + 1;
    if (overlaps(pos, pos, spans)) return null;
    const from = sequence[index];
    const to = otherBase(sequence, index);
    if (!to || to === from) return null;
    const owner = partAt(parts, index);
    return [{ start: pos, end: pos, from, to, partId: owner ? owner.id : null }];
  }

  function curveOf(halfLife, protocol, s, mu) {
    const horizon = Math.min(CURVE_CAP, Math.max(40, halfLife == null ? 40 : Math.min(halfLife + 2, CURVE_CAP), Math.ceil(protocol.total || 0)));
    const points = [];
    for (let g = 0; g <= horizon; g++) {
      const origin = protocol.checkpoints.filter((mark) => mark > 0 && mark <= g).reduce((max, mark) => Math.max(max, mark), 0);
      points.push({ generation: g, functional: functionalAt(g - origin, s, mu) });
    }
    return points;
  }

  function analyze(input) {
    const source = input || {};
    const line = Number.isInteger(source.line) ? source.line : null;
    const sequence = resolveSequence(source);
    const parts = normalizeParts(source, sequence);
    const protocol = protocolGenerations(source);
    const complexityEngine = synth();
    const complexity = sequence && complexityEngine && typeof complexityEngine.analyzeComplexity === 'function'
      ? complexityEngine.analyzeComplexity(sequence)
      : null;
    if (!sequence) {
      return {
        ok: true,
        sequence: '',
        halfLife: null,
        hotspots: [],
        protocol,
        diagnostics: [{ code: 'W-EVO', severity: 'warning', message: 'W-EVO: no construct sequence to score', line }],
        summary: 'Presupuesto de generaciones / estabilidad evolutiva: no hay secuencia.',
        curve: [],
        copyNumber: copyNumberOf(source),
        selection: null,
        burden: null,
        mutation: null,
        complexity: null,
      };
    }
    const hotspots = [
      ...findDirectRepeats(sequence, parts),
      ...findHomopolymers(sequence),
      ...findHairpins(sequence),
      ...findSsr(sequence),
    ];
    const weight = hotspots.reduce((sum, hot) => sum + hot.weight, 0);
    hotspots.forEach((hot) => { hot.share = weight > 0 ? hot.weight / weight : 0; });
    hotspots.sort((a, b) => b.share - a.share || b.weight - a.weight || a.start - b.start || a.kind.localeCompare(b.kind));
    const background = sequence.length * MU_PER_BP;
    const mu = background + weight * MU_PER_WEIGHT;
    const outlined = resolvedOutline(source, sequence.length);
    const score = outlined.score;
    const factor = burdenFactor(parts);
    const copies = copyNumberOf(source);
    const duty = dutyOf(source);
    const protein = Math.max(0, score) * factor.factor * copies * duty * PROTEIN_SCALE;
    const coeff = finite(source.burdenCoeff) != null && source.burdenCoeff > 0 ? source.burdenCoeff : BURDEN_COEFF;
    const selection = selectionOf(protein, coeff);
    selection.protein = protein;
    selection.duty = duty;
    const halfLife = halfLifeOf(selection.s, mu);
    const diagnostics = [];
    hotspots.filter((hot) => hot.share >= DOMINANT_SHARE).forEach((hot) => {
      const pct = Math.round(hot.share * 100);
      diagnostics.push({
        code: 'W-EVO',
        severity: 'warning',
        message: `W-EVO: ${offerPhrase(hot)} concentrates ${pct}% of the mutation offer`,
        line: hot.line || line,
        share: hot.share,
      });
    });
    if (exceeds(halfLife, protocol)) {
      diagnostics.push({
        code: 'E-EVO',
        severity: 'error',
        message: `E-EVO: your flow consumes ~${Math.round(protocol.total)} generations; population falls to 50% functional in ~${halfLife}`,
        line,
      });
    }
    const flow = protocol.total > 0 ? `; el flujo consume ~${Math.round(protocol.total)}` : '';
    const summary = `Presupuesto de generaciones / estabilidad evolutiva: vida media funcional ~${halfLife} generaciones${flow}.`;
    diagnostics.push({ code: 'EVO', severity: 'info', message: summary, line });
    const rank = { error: 0, warning: 1, info: 2 };
    diagnostics.sort((a, b) => rank[a.severity] - rank[b.severity] || a.message.localeCompare(b.message));
    const publicHotspots = hotspots.map((hot) => ({
      kind: hot.kind,
      start: hot.start,
      end: hot.end,
      other: hot.other || null,
      length: hot.length,
      spacer: hot.spacer == null ? null : hot.spacer,
      weight: snap(hot.weight),
      share: snap(hot.share),
      base: hot.base || null,
      motif: hot.motif || null,
      loop: hot.loop == null ? null : hot.loop,
      duplicated: hot.duplicated === true,
      ids: hot.ids || [],
      tus: hot.tus || [],
      roles: (hot.roles || []).filter(Boolean),
    }));
    return {
      ok: !diagnostics.some((item) => item.severity === 'error'),
      sequence,
      halfLife,
      hotspots: publicHotspots,
      protocol,
      diagnostics,
      summary,
      curve: curveOf(halfLife, protocol, selection.s, mu),
      copyNumber: copies,
      selection,
      burden: { score, factor: factor.factor, level: factor.level, source: outlined.source },
      mutation: { mu: snap(mu), background: snap(background), weight: snap(weight) },
      complexity: complexity ? { score: complexity.score, homoRuns: complexity.homoRuns, feasible: complexity.feasible } : null,
      _private: { hotspots, parts, spans: fixedSpans(source, parts) },
    };
  }

  function candidateGain(input, baseline, candidate) {
    const next = apply(input, candidate);
    const report = analyze(next);
    if (report.halfLife == null || baseline.halfLife == null) return null;
    return { gain: report.halfLife - baseline.halfLife, report };
  }

  function bestRepair(input, baseline) {
    if (baseline.halfLife == null || !baseline.sequence) return null;
    const seeded = clone(input || {});
    if (!dna(seeded.sequence)) seeded.sequence = baseline.sequence;
    const locks = (input && input.locks) || {};
    const spans = baseline._private.spans;
    const parts = baseline._private.parts;
    const sequence = baseline.sequence;
    const candidates = [];
    const repeat = baseline._private.hotspots.find((hot) => hot.kind === 'direct-repeat');
    if (repeat) {
      const edits = diversifyEdits(sequence, repeat, parts, spans);
      if (edits) candidates.push({ kind: 'diversify-repeat', edits });
    }
    const homo = baseline._private.hotspots.find((hot) => hot.kind === 'homopolymer');
    if (homo) {
      const edits = homopolymerEdits(sequence, homo, parts, spans);
      if (edits) {
        const coding = !!codingPartAt(parts, homo.locus.start) || !!codingPartAt(parts, homo.locus.start + homo.locus.length - 1);
        candidates.push({ kind: coding ? 'synonymous-homopolymer' : 'break-homopolymer', edits });
      }
    }
    if (!locks.copy) {
      const lower = nextLowerCopy(baseline.copyNumber);
      if (lower) candidates.push({ kind: 'lower-copy', edits: [], copyNumber: lower, origin: originForCopies(lower) });
    }
    if (!locks.expression && dutyOf(input || {}) === 1) {
      candidates.push({ kind: 'inducible', edits: [], inducible: true });
    }
    let best = null;
    candidates.forEach((candidate) => {
      if ((candidate.edits || []).some((edit) => overlaps(edit.start, edit.end, spans))) return;
      const scored = candidateGain(seeded, baseline, candidate);
      if (!scored || !(scored.gain > 0)) return;
      const size = (candidate.edits || []).length;
      const order = { 'diversify-repeat': 0, 'synonymous-homopolymer': 1, 'break-homopolymer': 2, 'lower-copy': 3, inducible: 4 };
      const better = !best
        || scored.gain > best.gain
        || (scored.gain === best.gain && size < best.size)
        || (scored.gain === best.gain && size === best.size && (order[candidate.kind] || 9) < best.order);
      if (better) best = { ...candidate, gain: scored.gain, size, order: order[candidate.kind] || 9 };
    });
    if (!best) return null;
    return {
      kind: best.kind,
      gain: best.gain,
      edits: best.edits || [],
      copyNumber: best.copyNumber,
      origin: best.origin || undefined,
      inducible: best.inducible || undefined,
    };
  }

  function publicReport(report, repair, checkpointPlan) {
    const out = {
      ok: report.ok,
      sequence: report.sequence,
      halfLife: report.halfLife,
      hotspots: report.hotspots,
      protocol: report.protocol,
      diagnostics: report.diagnostics,
      summary: report.summary,
      curve: report.curve,
      copyNumber: report.copyNumber,
      selection: report.selection,
      burden: report.burden,
      mutation: report.mutation,
      complexity: report.complexity,
      repair,
      checkpointPlan,
    };
    out.versionToken = versionToken(out);
    return out;
  }

  function evaluate(input) {
    const report = analyze(input || {});
    const repair = report.halfLife == null ? null : bestRepair(input || {}, report);
    const checkpointPlan = report.halfLife == null ? [] : suggestCheckpoints(report.halfLife, report.protocol.total, report.protocol.checkpoints);
    return publicReport(report, repair, checkpointPlan);
  }

  function apply(input, diff) {
    const next = clone(input || {});
    if (!diff) return next;
    if (finite(diff.copyNumber) != null) {
      next.copyNumber = diff.copyNumber;
      if (diff.origin) next.origin = diff.origin;
    }
    if (diff.inducible) next.inducible = true;
    if (Array.isArray(diff.checkpoints) && diff.checkpoints.length) {
      const have = Array.isArray(next.checkpoints) ? next.checkpoints : [];
      next.checkpoints = [...have, ...diff.checkpoints];
    }
    if (Array.isArray(diff.edits) && diff.edits.length) {
      const current = dna(next.sequence);
      const updated = applyEdits(current, diff.edits);
      if (updated) {
        next.sequence = updated;
        if (Array.isArray(next.parts)) {
          next.parts = next.parts.map((part) => {
            const start = start0(part);
            const seq = dna(part.sequence);
            if (start == null || !seq) return part;
            return { ...part, sequence: updated.slice(start, start + seq.length) };
          });
        }
      }
    }
    return next;
  }

  function versionToken(report) {
    if (!report || typeof report === 'string') return text(report) || `evo-budget@${VERSION}:00000000`;
    const hotspots = (report.hotspots || []).map((hot) => ({
      kind: hot.kind,
      start: hot.start,
      length: hot.length,
      share: Number((hot.share || 0).toPrecision(6)),
    })).sort((a, b) => a.start - b.start || a.length - b.length || String(a.kind).localeCompare(String(b.kind)));
    const checkpoints = ((report.protocol && report.protocol.checkpoints) || []).slice().sort((a, b) => a - b);
    const body = canonicalize({
      v: VERSION,
      halfLife: report.halfLife,
      total: report.protocol ? Number((report.protocol.total || 0).toPrecision(8)) : 0,
      checkpoints,
      hotspots,
      copy: report.copyNumber,
      s: report.selection && Number.isFinite(report.selection.s) ? Number(report.selection.s.toPrecision(8)) : null,
      mu: report.mutation && Number.isFinite(report.mutation.mu) ? Number(report.mutation.mu.toPrecision(8)) : null,
    });
    return `evo-budget@${VERSION}:${fnv32(body)}`;
  }

  function parseEvo(source) {
    const lines = String(source || '').split(/\r?\n/);
    let open = false;
    let lineNo = null;
    const input = { parts: [], fixed: [], checkpoints: [], protocol_link: { steps: [] } };
    lines.forEach((raw, index) => {
      if (!open) {
        if (/^\s*evo\s*\{/i.test(raw)) {
          open = true;
          lineNo = index + 1;
        }
        return;
      }
      if (/^\s*\}/.test(raw)) {
        open = false;
        return;
      }
      const body = raw.replace(/\/\/.*$/, '').trim();
      if (!body) return;
      let match;
      if ((match = body.match(/^sequence\s*:\s*"?([ACGT]+)"?$/i))) input.sequence = match[1];
      else if ((match = body.match(/^copy\s*:\s*(\d+(?:\.\d+)?)/i))) input.copyNumber = Number(match[1]);
      else if ((match = body.match(/^origin\s*:\s*(\S+)/i))) input.origin = match[1];
      else if ((match = body.match(/^burden\s*:\s*(\d+(?:\.\d+)?)/i))) input.burden = { score: Number(match[1]) };
      else if ((match = body.match(/^inducible\s*:\s*(true|false)/i))) input.inducible = match[1].toLowerCase() === 'true';
      else if ((match = body.match(/^part\s+(\S+)\s+(\S+)\s+(\S+)\s+(\d+)\s+([ACGT]+)/i))) {
        input.parts.push({
          id: match[1],
          role: match[2],
          tu: match[3],
          start: Number(match[4]),
          sequence: match[5],
          line: index + 1,
        });
      } else if ((match = body.match(/^fixed\s*:\s*(\d+)\s*-\s*(\d+)/i))) {
        input.fixed.push({ start: Number(match[1]), end: Number(match[2]) });
      } else if ((match = body.match(/^preculture\s*:\s*(\d+(?:\.\d+)?)/i))) {
        input.protocol_link.steps.push({ step: 'preculture', generations: Number(match[1]) });
      } else if ((match = body.match(/^passage\s*:\s*(\d+(?:\.\d+)?)/i))) {
        input.protocol_link.steps.push({ step: 'passage dilution', dilution: Number(match[1]) });
      } else if ((match = body.match(/^scaleup\s*:\s*(\d+(?:\.\d+)?)/i))) {
        input.protocol_link.steps.push({ step: 'scale-up', generations: Number(match[1]) });
      } else if ((match = body.match(/^checkpoint\s*:\s*(\d+(?:\.\d+)?)/i))) {
        input.checkpoints.push(Number(match[1]));
      } else if ((match = body.match(/^generations\s*:\s*(\d+(?:\.\d+)?)/i))) {
        input.protocol_link.generations = Number(match[1]);
      }
    });
    if (lineNo == null) return null;
    input.line = lineNo;
    return input;
  }

  function evaluateSource(source) {
    const parsed = parseEvo(source);
    if (!parsed) return null;
    return evaluate(parsed);
  }

  return {
    VERSION,
    BURDEN_COEFF,
    outlineScore,
    protocolGenerations,
    functionalAt,
    halfLifeOf,
    evaluate,
    apply,
    versionToken,
    parseEvo,
    evaluateSource,
  };
});
