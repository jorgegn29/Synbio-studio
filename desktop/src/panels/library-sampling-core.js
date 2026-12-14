/* Library sampling budget.
   A saturation or combinatorial library is not screened by building one
   colony per variant. Patrick, Firth and Blackburn (2003, Protein Eng.
   16:451-457) separate two questions that get mixed together: the expected
   fraction of variants a sample will have seen, and the probability that
   every variant is in the sample. For an equiprobable library those are
   not the same number.

   This module reads a library block and computes both from the sample size
   written in the file. It does not design primers, does not rewrite a
   sequence, does not estimate error-prone PCR or shuffling diversity, and
   does not write a reproducibility signature or an export.

   Sampling model, exact inside the model and heuristic as a model:
   each draw is independent and the pool is infinite. Degenerate bases are
   equiprobable. Acevedo-Rocha, Reetz and Nov (2015) measured primer bias;
   no correction from that paper is applied. Assembly bias is not inferred.
   Weights are the numbers in the file, normalised to sum to 1.

   The arithmetic that is exact under that model:
   a variant of probability p is still missing after L draws with
   probability (1-p)^L. The expected fraction of an equiprobable set of
   size V is 1-(1-1/V)^L. The probability that every equiprobable variant
   has appeared at least once is the classical occupancy count when V and L
   are inside the caps below, and otherwise the Poissonisation
   Pc = exp(-V e^(-L/V)) that Patrick, Firth and Blackburn refer to Feller
   (1968, vol. 1, ch. IV.2). The Poissonisation is not turned into an error.
   Unequal single-site probabilities use inclusion-exclusion on probability
   classes when that sum stays inside its cap.

   Codon letters: NC-IUB 1985. Amino-acid assignments: the standard genetic
   code, a count of codons, not a genomic frequency. Variant codes reviewed
   by Osawa, Jukes, Watanabe and Muto (1992) are not applied. Named mixtures
   keep the published primer ratios: Kille et al. 2013 (12:9:1) and Tang et
   al. 2012 (12:6:1:1). 0.95 is not a default target. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LibrarySamplingCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;

  const LIMITS = {
    exactOccupancyVariants: 64,
    exactOccupancyDraws: 5000,
    enumerateVariants: 4096,
    inclusionExclusionClass: 20,
    inclusionExclusionTerms: 20000,
    logVariantCap: 700,
  };

  const CITE = {
    patrick: 'Patrick WM, Firth AE, Blackburn JM. 2003. Protein Eng. 16:451-457. doi:10.1093/protein/gzg057: la cobertura esperada y la probabilidad de biblioteca completa son preguntas distintas.',
    feller: 'Feller W. 1968. An Introduction to Probability Theory and Its Applications, vol. 1, 3.ª ed. Wiley, cap. IV.2: poissonización Pc = exp(−V e^{−L/V}). Es una aproximación, no el recuento exacto de ocupación.',
    kille: 'Kille S, Acevedo-Rocha CG, Parra LP, Zhang ZG, Opperman DJ, Reetz MT, Acevedo JP. 2013. ACS Synth. Biol. 2:83-92. doi:10.1021/sb300037w: NDT, VHG y TGG en razón molar 12:9:1.',
    tang: 'Tang L, Gao H, Zhu X, Wang X, Zhou M, Jiang R. 2012. BioTechniques 52:149-158. doi:10.2144/000113820: NDT, VMA, ATG y TGG en razón 12:6:1:1. NDT codifica N, S, I, H, R, L, Y, C, F, D, G y V.',
    nciub: 'Nomenclature Committee of the International Union of Biochemistry (NC-IUB). 1985. Biochem. J. 229:281-286. doi:10.1042/bj2290281: letras de bases incompletas.',
    osawa: 'Osawa S, Jukes TH, Watanabe K, Muto A. 1992. Microbiol. Rev. 56:229-264. doi:10.1128/mr.56.1.229-264.1992: revisan códigos que se apartan del estándar. Este módulo no los aplica.',
    acevedo: 'Acevedo-Rocha CG, Reetz MT, Nov Y. 2015. Sci. Rep. 5:10654. doi:10.1038/srep10654: el cebador real se aparta del ideal equiprobable. Aquí no hay corrección.',
    standardCode: 'Las asignaciones son el código genético estándar. El número de codones por aminoácido es un conteo de esa tabla, no una frecuencia medida en un genoma.',
  };

  const AA_ORDER = 'ACDEFGHIKLMNPQRSTVWY*';

  const GENETIC_CODE = {
    TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L',
    TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S',
    TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*',
    TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W',
    CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L',
    CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P',
    CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q',
    CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R',
    ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M',
    ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T',
    AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K',
    AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R',
    GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V',
    GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A',
    GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E',
    GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G',
  };

  const IUPAC = {
    A: 'A', C: 'C', G: 'G', T: 'T',
    R: 'AG', Y: 'CT', M: 'AC', K: 'GT',
    S: 'GC', W: 'AT',
    H: 'ACT', B: 'CGT', V: 'ACG', D: 'AGT',
    N: 'ACGT',
  };

  const MIXTURES = {
    '22C': {
      id: '22C',
      label: '22c-trick (NDT:VHG:TGG = 12:9:1)',
      cite: CITE.kille,
      pools: [
        { codon: 'NDT', weight: 12 },
        { codon: 'VHG', weight: 9 },
        { codon: 'TGG', weight: 1 },
      ],
    },
    TANG: {
      id: 'TANG',
      label: 'small-intelligent (NDT:VMA:ATG:TGG = 12:6:1:1)',
      cite: CITE.tang,
      pools: [
        { codon: 'NDT', weight: 12 },
        { codon: 'VMA', weight: 6 },
        { codon: 'ATG', weight: 1 },
        { codon: 'TGG', weight: 1 },
      ],
    },
  };

  const SINGLE = {
    NNK: { cite: CITE.nciub + ' ' + CITE.standardCode },
    NNS: { cite: CITE.nciub + ' ' + CITE.standardCode },
    NNN: { cite: CITE.nciub + ' ' + CITE.standardCode },
    NDT: {
      cite: 'NDT es un solo codón degenerado, no la mezcla de cuatro cebadores. '
        + CITE.nciub
        + ' Tang et al. 2012, BioTechniques 52:149-158, doi:10.2144/000113820, listan sus aminoácidos: N, S, I, H, R, L, Y, C, F, D, G y V.',
    },
  };

  function fold(value) {
    return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
  }

  function schemeId(raw) {
    const key = fold(raw);
    const aliases = {
      nnk: 'NNK', nns: 'NNS', nnn: 'NNN', ndt: 'NDT',
      '22c': '22C', '22ctrick': '22C', trick22: '22C',
      tang: 'TANG', smallintelligent: 'TANG', silm: 'TANG',
    };
    return aliases[key] || null;
  }

  function metricId(raw) {
    const key = fold(raw);
    const aliases = {
      fraction: 'fraction', cobertura: 'fraction', expected: 'fraction', esperada: 'fraction',
      rarest: 'rarest', rara: 'rarest', minimo: 'rarest',
      complete: 'complete', completa: 'complete', total: 'complete',
    };
    return aliases[key] || null;
  }

  function outcomeId(raw) {
    const key = fold(raw);
    const aliases = {
      codon: 'codon', dna: 'codon', adn: 'codon',
      amino: 'amino', aa: 'amino', proteina: 'amino',
    };
    return aliases[key] || null;
  }

  function uncomment(text) {
    const src = String(text || '').replace(/\r/g, '');
    let out = '';
    let i = 0;
    let quote = null;
    while (i < src.length) {
      const ch = src[i];
      const next = src[i + 1];
      if (quote) {
        out += ch;
        if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '/') {
        while (i < src.length && src[i] !== '\n') {
          out += ' ';
          i += 1;
        }
        continue;
      }
      if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
          out += src[i] === '\n' ? '\n' : ' ';
          i += 1;
        }
        if (i < src.length) {
          out += '  ';
          i += 2;
        }
        continue;
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  function maskQuotes(src) {
    let out = '';
    let quote = null;
    for (let i = 0; i < src.length; i += 1) {
      const ch = src[i];
      if (quote) {
        out += ch === '\n' ? '\n' : ' ';
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        out += ' ';
        continue;
      }
      out += ch;
    }
    return out;
  }

  function expandCodon(token) {
    let raw = String(token || '').toUpperCase().replace(/U/g, 'T').trim();
    if (!/^[ACGTURYSWKMBDHVN]{3}$/.test(raw)) return null;
    const sets = [IUPAC[raw[0]], IUPAC[raw[1]], IUPAC[raw[2]]];
    const out = [];
    for (let a = 0; a < sets[0].length; a += 1) {
      for (let b = 0; b < sets[1].length; b += 1) {
        for (let c = 0; c < sets[2].length; c += 1) {
          out.push(sets[0][a] + sets[1][b] + sets[2][c]);
        }
      }
    }
    out.sort();
    return out;
  }

  function countsFromCodons(codons, probs) {
    const map = {};
    for (let i = 0; i < AA_ORDER.length; i += 1) map[AA_ORDER[i]] = 0;
    codons.forEach((codon) => {
      map[GENETIC_CODE[codon]] += 1;
    });
    const counts = {};
    for (let i = 0; i < AA_ORDER.length; i += 1) {
      const aa = AA_ORDER[i];
      if (map[aa]) counts[aa] = map[aa];
    }
    let stopP = 0;
    if (probs) {
      codons.forEach((codon) => {
        if (GENETIC_CODE[codon] === '*') stopP += probs.get(codon) || 0;
      });
    } else if (codons.length) {
      const stops = codons.filter((codon) => GENETIC_CODE[codon] === '*').length;
      stopP = stops / codons.length;
    }
    return { counts, stopP };
  }

  function uniformMap(codons) {
    const probs = new Map();
    const p = 1 / codons.length;
    codons.forEach((codon) => probs.set(codon, p));
    return probs;
  }

  function mixtureMap(pools) {
    const total = pools.reduce((sum, pool) => sum + pool.weight, 0);
    const probs = new Map();
    pools.forEach((pool) => {
      const codons = expandCodon(pool.codon);
      const slice = pool.weight / total / codons.length;
      codons.forEach((codon) => probs.set(codon, (probs.get(codon) || 0) + slice));
    });
    return probs;
  }

  function describeScheme(raw) {
    const id = schemeId(raw);
    if (!id) return null;
    if (MIXTURES[id]) {
      const mix = MIXTURES[id];
      const probs = mixtureMap(mix.pools);
      const codons = [...probs.keys()].sort();
      const counted = countsFromCodons(codons, probs);
      return {
        id,
        label: mix.label,
        codons,
        codonCount: codons.length,
        aminoAcidCounts: counted.counts,
        stopProbability: counted.stopP,
        citation: mix.cite,
      };
    }
    const codons = expandCodon(id);
    const counted = countsFromCodons(codons, null);
    return {
      id,
      label: id,
      codons,
      codonCount: codons.length,
      aminoAcidCounts: counted.counts,
      stopProbability: counted.stopP,
      citation: SINGLE[id].cite,
    };
  }

  function isUniform(probs) {
    if (!probs.length) return false;
    let min = probs[0];
    let max = probs[0];
    for (let i = 1; i < probs.length; i += 1) {
      if (probs[i] < min) min = probs[i];
      if (probs[i] > max) max = probs[i];
    }
    if (!(max > 0)) return false;
    return (max - min) <= 1e-12 * Math.max(max, 1);
  }

  function powCount(base, exp) {
    let logV = exp * Math.log(base);
    if (!(logV >= 0) || logV > LIMITS.logVariantCap) return { overflow: true };
    let exact = 1;
    let safe = true;
    for (let i = 0; i < exp; i += 1) {
      if (exact > Number.MAX_SAFE_INTEGER / base) safe = false;
      else exact *= base;
    }
    return { overflow: false, logV, variantCount: safe ? exact : null };
  }

  function productCount(levels) {
    let logV = 0;
    let exact = 1;
    let safe = true;
    for (let i = 0; i < levels.length; i += 1) {
      logV += Math.log(levels[i]);
      if (safe) {
        if (exact > Number.MAX_SAFE_INTEGER / levels[i]) safe = false;
        else exact *= levels[i];
      }
    }
    if (logV > LIMITS.logVariantCap) return { overflow: true };
    return { overflow: false, logV, variantCount: safe ? exact : null };
  }

  function expandProduct(siteProbs, positions, cap) {
    let count = 1;
    for (let i = 0; i < positions; i += 1) {
      count *= siteProbs.length;
      if (count > cap) return null;
    }
    const out = new Array(count);
    const idx = new Array(positions).fill(0);
    for (let n = 0; n < count; n += 1) {
      let p = 1;
      for (let s = 0; s < positions; s += 1) p *= siteProbs[idx[s]];
      out[n] = p;
      for (let s = positions - 1; s >= 0; s -= 1) {
        idx[s] += 1;
        if (idx[s] < siteProbs.length) break;
        idx[s] = 0;
      }
    }
    return out;
  }

  function classesOf(probs) {
    const buckets = [];
    for (let i = 0; i < probs.length; i += 1) {
      const p = probs[i];
      let found = null;
      for (let b = 0; b < buckets.length; b += 1) {
        const bucket = buckets[b];
        if (Math.abs(bucket.p - p) <= 1e-12 * Math.max(bucket.p, 1e-18)) {
          found = bucket;
          break;
        }
      }
      if (found) found.count += 1;
      else buckets.push({ p, count: 1 });
    }
    return buckets;
  }

  function ieTerms(classes) {
    let terms = 1;
    for (let i = 0; i < classes.length; i += 1) {
      if (classes[i].count > LIMITS.inclusionExclusionClass) return Infinity;
      terms *= classes[i].count + 1;
      if (terms > LIMITS.inclusionExclusionTerms) return terms;
    }
    return terms;
  }

  function binom(n, k) {
    if (k < 0 || k > n) return 0;
    if (k > n - k) k = n - k;
    let c = 1;
    for (let i = 1; i <= k; i += 1) c = (c * (n - k + i)) / i;
    return c;
  }

  function inclusionExclusion(classes, draws) {
    const total = classes.reduce((sum, item) => sum + item.count, 0);
    if (total <= 0) return 1;
    if (draws <= 0) return 0;
    const idx = classes.map(() => 0);
    let acc = 0;
    for (;;) {
      let removed = 0;
      let sign = 1;
      let coeff = 1;
      for (let i = 0; i < classes.length; i += 1) {
        const k = idx[i];
        removed += k * classes[i].p;
        coeff *= binom(classes[i].count, k);
        if (k % 2 === 1) sign = -sign;
      }
      const stay = 1 - removed;
      if (stay > 1e-15) acc += sign * coeff * Math.exp(draws * Math.log(stay));
      let j = 0;
      for (; j < classes.length; j += 1) {
        idx[j] += 1;
        if (idx[j] <= classes[j].count) break;
        idx[j] = 0;
      }
      if (j === classes.length) break;
    }
    return acc;
  }

  function inclusion(p, draws) {
    if (draws <= 0) return 0;
    if (p >= 1) return 1;
    if (!(p > 0)) return 0;
    return 1 - Math.exp(draws * Math.log1p(-p));
  }

  function meetsInclusion(p, draws, target) {
    if (draws <= 0) return false;
    if (p >= 1) return true;
    if (!(p > 0)) return false;
    return draws * Math.log1p(-p) <= Math.log(1 - target) + 1e-12;
  }

  function smallestInclusion(p, target) {
    if (p >= 1) return 1;
    if (!(p > 0) || !(target > 0 && target < 1)) return null;
    const logMiss = Math.log1p(-p);
    const logBudget = Math.log(1 - target);
    if (!(logMiss < 0) || !Number.isFinite(logBudget)) return null;
    const ratio = logBudget / logMiss;
    if (!Number.isFinite(ratio)) return null;
    if (ratio > Number.MAX_SAFE_INTEGER) return { aboveSafe: true, sci: ratio.toExponential(6) };
    let n = Math.max(1, Math.ceil(ratio - 1e-9));
    let guard = 0;
    while (n > 1 && meetsInclusion(p, n - 1, target)) n -= 1;
    while (!meetsInclusion(p, n, target)) {
      n += 1;
      guard += 1;
      if (guard > 5 || n > Number.MAX_SAFE_INTEGER) return { aboveSafe: true, sci: ratio.toExponential(6) };
    }
    return n;
  }

  function uniformFraction(logV, variantCount, draws) {
    if (draws <= 0) return 0;
    if (variantCount === 1 || logV === 0) return 1;
    return 1 - Math.exp(draws * Math.log1p(-Math.exp(-logV)));
  }

  function enumeratedFraction(probs, draws) {
    if (draws <= 0) return 0;
    let sum = 0;
    for (let i = 0; i < probs.length; i += 1) sum += inclusion(probs[i], draws);
    return sum / probs.length;
  }

  function occupancyComplete(variantCount, draws) {
    const V = variantCount;
    const L = draws;
    if (!Number.isSafeInteger(V) || V < 1) return null;
    if (!Number.isSafeInteger(L) || L < 0) return null;
    if (V > LIMITS.exactOccupancyVariants || L > LIMITS.exactOccupancyDraws) return null;
    if (L === 0) return 0;
    if (V === 1) return 1;
    let prev = new Float64Array(V + 1);
    prev[0] = 1;
    for (let n = 1; n <= L; n += 1) {
      const next = new Float64Array(V + 1);
      for (let k = 1; k <= V; k += 1) {
        next[k] = prev[k] * (k / V) + prev[k - 1] * ((V - k + 1) / V);
      }
      prev = next;
    }
    return prev[V];
  }

  function fellerComplete(logV, draws) {
    if (!(logV >= 0) || !(draws >= 0)) return null;
    if (draws === 0) return logV === 0 ? 1 : 0;
    if (logV === 0) return 1;
    const v = Math.exp(logV);
    if (Number.isFinite(v) && v <= 1e300) {
      const exponent = -v * Math.exp(-draws / v);
      if (exponent < -745) return 0;
      return Math.exp(exponent);
    }
    const inner = logV - draws * Math.exp(-logV);
    if (inner > 700) return 0;
    if (inner < -700) return 1;
    return Math.exp(-Math.exp(inner));
  }

  function fellerCompleteCount(variantCount, draws) {
    if (!(variantCount >= 1)) return null;
    return fellerComplete(Math.log(variantCount), draws);
  }

  function canUseInclusionExclusion(state) {
    return state.classes && ieTerms(state.classes) <= LIMITS.inclusionExclusionTerms;
  }

  function completeAt(state, draws) {
    if (state.equiprobable && state.variantCount != null
      && state.variantCount <= LIMITS.exactOccupancyVariants
      && draws <= LIMITS.exactOccupancyDraws) {
      return { value: occupancyComplete(state.variantCount, draws), method: 'exact-occupancy' };
    }
    if (!state.equiprobable && canUseInclusionExclusion(state)) {
      return { value: inclusionExclusion(state.classes, draws), method: 'inclusion-exclusion' };
    }
    if (state.equiprobable) {
      return { value: fellerComplete(state.logV, draws), method: 'feller' };
    }
    return { value: null, method: 'unavailable' };
  }

  function fractionAt(state, draws) {
    if (state.equiprobable) {
      return { value: uniformFraction(state.logV, state.variantCount, draws), method: 'exact-uniform' };
    }
    if (state.probs) return { value: enumeratedFraction(state.probs, draws), method: 'exact-enumerated' };
    return { value: null, method: 'unavailable' };
  }

  function fractionMeets(state, draws, target) {
    if (state.equiprobable) return meetsInclusion(state.rarestP, draws, target);
    if (!state.probs) return null;
    return enumeratedFraction(state.probs, draws) >= target - 1e-12;
  }

  function smallestEnumeratedFraction(state, target) {
    const upper = smallestInclusion(state.rarestP, target);
    if (upper == null) return null;
    if (typeof upper === 'object') return upper;
    let lo = 0;
    let hi = upper;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (fractionMeets(state, mid, target)) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  function smallestExactComplete(state, target) {
    if (!(state.variantCount >= 1)) return null;
    let hi = 1;
    while (hi <= LIMITS.exactOccupancyDraws) {
      const value = occupancyComplete(state.variantCount, hi);
      if (value >= target - 1e-12) break;
      if (hi === LIMITS.exactOccupancyDraws) return null;
      hi = Math.min(LIMITS.exactOccupancyDraws, hi * 2);
    }
    let lo = 0;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (occupancyComplete(state.variantCount, mid) >= target - 1e-12) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  function smallestExclusion(state, target) {
    const upper = smallestInclusion(state.rarestP, target);
    const cap = typeof upper === 'number' ? Math.max(upper * 5, 1) : 100000;
    let hi = 1;
    while (hi <= cap) {
      if (inclusionExclusion(state.classes, hi) >= target - 1e-12) break;
      if (hi === cap) return null;
      hi = Math.min(cap, hi * 2);
    }
    let lo = 0;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (inclusionExclusion(state.classes, mid) >= target - 1e-12) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  function smallestFeller(state, target) {
    const ratio = -Math.log(target) / Math.exp(state.logV);
    if (!(ratio > 0 && ratio < 1)) return null;
    const raw = -Math.exp(state.logV) * Math.log(ratio);
    if (!Number.isFinite(raw)) return { aboveSafe: true, sci: 'Infinity' };
    if (raw > Number.MAX_SAFE_INTEGER) return { aboveSafe: true, sci: raw.toExponential(6) };
    let n = Math.max(1, Math.ceil(raw - 1e-9));
    let guard = 0;
    while (fellerComplete(state.logV, n) < target - 1e-12) {
      n += 1;
      guard += 1;
      if (guard > 8) break;
    }
    while (n > 1 && fellerComplete(state.logV, n - 1) >= target - 1e-12) n -= 1;
    return n;
  }

  function requiredDraws(state) {
    if (state.target == null) return { n: null, aboveSafe: false, exact: true, method: null };
    if (state.metric === 'rarest' || (state.metric === 'fraction' && state.equiprobable)) {
      const n = smallestInclusion(state.rarestP, state.target);
      if (n && typeof n === 'object') return { n: null, aboveSafe: true, sci: n.sci, exact: true, method: 'exact-inclusion' };
      return { n, aboveSafe: false, exact: true, method: 'exact-inclusion' };
    }
    if (state.metric === 'fraction') {
      if (!state.probs) return { n: null, aboveSafe: false, exact: false, method: 'unavailable' };
      const n = smallestEnumeratedFraction(state, state.target);
      if (n && typeof n === 'object') return { n: null, aboveSafe: true, sci: n.sci, exact: true, method: 'exact-enumerated' };
      return { n, aboveSafe: false, exact: true, method: 'exact-enumerated' };
    }
    if (state.equiprobable && state.variantCount != null && state.variantCount <= LIMITS.exactOccupancyVariants) {
      const n = smallestExactComplete(state, state.target);
      return { n, aboveSafe: false, exact: n != null, method: n == null ? 'unavailable' : 'exact-occupancy' };
    }
    if (!state.equiprobable && canUseInclusionExclusion(state)) {
      const n = smallestExclusion(state, state.target);
      return { n, aboveSafe: false, exact: n != null, method: n == null ? 'unavailable' : 'inclusion-exclusion' };
    }
    if (state.equiprobable) {
      const n = smallestFeller(state, state.target);
      if (n && typeof n === 'object') return { n: null, aboveSafe: true, sci: n.sci, exact: false, method: 'feller' };
      return { n, aboveSafe: false, exact: false, method: 'feller' };
    }
    return { n: null, aboveSafe: false, exact: false, method: 'unavailable' };
  }

  function fmt(x) {
    if (!(typeof x === 'number' && Number.isFinite(x))) return 'n/a';
    if (Object.is(x, 0)) return '0';
    if (Object.is(x, 1)) return '1';
    return x.toPrecision(4);
  }

  function fmtV(state) {
    if (state.variantCount != null) return String(state.variantCount);
    return '10^' + (state.logV / Math.LN10).toFixed(2);
  }

  function stopFraction(state) {
    if (!(state.stopSiteP > 0)) return 0;
    return 1 - Math.exp(state.positions * Math.log1p(-state.stopSiteP));
  }

  function buildMessages(state, snapshot, required) {
    const messages = [];
    const line = state.line;
    const draws = state.draws;
    if (state.target != null && draws != null) {
      const active = snapshot.active;
      if (active.method === 'feller' && active.value != null && active.value < state.target - 1e-12) {
        messages.push({
          severity: 'warning',
          code: 'W-LIB-APPROX',
          line,
          message: 'W-LIB-APPROX: el target ' + fmt(state.target)
            + ' de biblioteca completa no se cierra como error. Hay ' + fmtV(state)
            + ' variantes, por encima de ' + LIMITS.exactOccupancyVariants
            + ', y no se hizo el recuento exacto de ocupación. La aproximación de Feller da '
            + fmt(active.value) + ', por debajo del target. ' + CITE.feller,
        });
      } else if (active.exact && active.value != null && active.meets === false) {
        const need = required.aboveSafe
          ? 'más de un entero seguro (' + required.sci + ')'
          : (required.n == null ? 'un tamaño que este módulo no acotó' : String(required.n));
        messages.push({
          severity: 'error',
          code: 'E-LIB-DEPTH',
          line,
          message: 'E-LIB-DEPTH: la métrica ' + state.metric + ' queda en ' + fmt(active.value)
            + ', por debajo del target ' + fmt(state.target) + '. La muestra usada es '
            + draws + ' (' + (state.drawSource === 'wells' ? 'pocillos útiles' : 'colonias declaradas')
            + '). Hacen falta ' + need
            + ' extracciones en el modelo de extracciones independientes. La aritmética es exacta dentro de ese modelo; el modelo es heurístico.',
        });
      }
      if (state.metric === 'fraction' && snapshot.fraction && snapshot.fraction.value != null
        && snapshot.fractionMeets === true && snapshot.rarestMeets === false) {
        const rareNeed = smallestInclusion(state.rarestP, state.target);
        const rareText = typeof rareNeed === 'number' ? String(rareNeed) : 'un tamaño por encima del entero seguro';
        messages.push({
          severity: 'warning',
          code: 'W-LIB-RARE',
          line,
          message: 'W-LIB-RARE: la cobertura esperada (' + fmt(snapshot.fraction.value)
            + ') alcanza el target ' + fmt(state.target)
            + ', pero la variante más rara (probabilidad ' + fmt(state.rarestP)
            + ') solo entra con probabilidad ' + fmt(snapshot.rarestInclusion)
            + '. Para esa variante harían falta ' + rareText
            + ' extracciones. No es un umbral biológico: es el target declarado comparado con el mínimo del bloque.',
        });
      }
    }
    if (state.declaredClones != null && state.screenBudget != null && state.screenBudget < state.declaredClones) {
      messages.push({
        severity: 'warning',
        code: 'W-LIB-PLATE',
        line,
        message: 'W-LIB-PLATE: hay ' + state.declaredClones + ' colonias declaradas y '
          + state.screenBudget + ' pocillos útiles (' + state.plates + '×' + state.wells
          + '−' + state.controls + '). La placa no recibe todas las colonias si cada una ocupa un pocillo. Es una cuenta, no un umbral biológico.',
      });
    }
    if (state.stopSiteP > 0) {
      messages.push({
        severity: 'info',
        code: 'I-LIB-STOP',
        line,
        message: 'I-LIB-STOP: la fracción de extracciones con al menos un codón de parada es '
          + fmt(stopFraction(state)) + ', igual a 1−(1−' + fmt(state.stopSiteP) + ')^'
          + state.positions + '. Es un conteo del código estándar en este esquema. No descarta la biblioteca. '
          + CITE.standardCode,
      });
    }
    messages.push({
      severity: 'info',
      code: 'I-LIB',
      line,
      message: infoMessage(state, snapshot, required),
    });
    return messages;
  }

  function infoMessage(state, snapshot, required) {
    const parts = ['I-LIB: ' + (state.name || 'biblioteca') + ', ' + state.label + ', ' + fmtV(state) + ' variantes'];
    parts.push(state.equiprobable ? 'equiprobables.' : 'con probabilidades distintas.');
    if (state.draws == null) {
      parts.push('No hay colonias ni pocillos, así que no hay cobertura de una muestra.');
    } else if (state.drawSource === 'wells') {
      parts.push('Con ' + state.draws + ' pocillos útiles (' + state.plates + '×' + state.wells
        + '−' + state.controls + ') como cota si cada pocillo ensaya una colonia.');
    } else {
      parts.push('Con ' + state.draws + ' colonias declaradas.');
    }
    if (snapshot.fraction && snapshot.fraction.value != null) {
      parts.push('Cobertura esperada ' + fmt(snapshot.fraction.value) + ' (' + snapshot.fraction.method + ').');
    } else if (state.draws != null) {
      parts.push('La cobertura esperada no se enumeró: hay más variantes desiguales que el límite de '
        + LIMITS.enumerateVariants + '.');
    }
    if (state.draws != null) {
      parts.push('La variante más rara (p=' + fmt(state.rarestP) + ') entra con probabilidad '
        + fmt(snapshot.rarestInclusion) + '.');
      if (snapshot.complete.method === 'unavailable') {
        parts.push('La probabilidad de biblioteca completa no se calcula para este conjunto desigual.');
      } else if (snapshot.complete.method === 'feller') {
        parts.push('Probabilidad de biblioteca completa ' + fmt(snapshot.complete.value)
          + ' por la aproximación de Feller, no por recuento exacto.');
      } else {
        parts.push('Probabilidad de biblioteca completa ' + fmt(snapshot.complete.value)
          + ' (' + snapshot.complete.method + ').');
      }
    }
    if (state.target != null && required.method && required.method !== 'unavailable') {
      if (required.aboveSafe) {
        parts.push('Para el target ' + fmt(state.target) + ' en la métrica ' + state.metric
          + ' harían falta del orden de ' + required.sci + ' extracciones.');
      } else if (required.n != null) {
        const exactness = required.exact ? 'entero exacto dentro del modelo' : 'entero de la aproximación de Feller, no del recuento exacto';
        parts.push('Para el target ' + fmt(state.target) + ' en la métrica ' + state.metric
          + ' hacen falta ' + required.n + ' extracciones (' + exactness + ').');
      }
    }
    if (state.aminoMin != null) {
      parts.push('En un sitio, el aminoácido con más codones de este esquema tiene ' + state.aminoMax
        + ' y el que tiene menos, entre los que codifican, tiene ' + state.aminoMin + '.');
    }
    parts.push(state.assumption);
    parts.push(CITE.patrick);
    if (state.cite) parts.push(state.cite);
    return parts.join(' ');
  }

  function assess(state) {
    const draws = state.draws == null ? 0 : state.draws;
    const hasDraws = state.draws != null;
    const fraction = hasDraws ? fractionAt(state, draws) : { value: null, method: null };
    const complete = hasDraws ? completeAt(state, draws) : { value: null, method: 'unavailable' };
    const rarestInclusion = hasDraws ? inclusion(state.rarestP, draws) : null;
    const fractionMeetsValue = (hasDraws && state.target != null) ? fractionMeets(state, draws, state.target) : null;
    const rarestMeets = (hasDraws && state.target != null) ? meetsInclusion(state.rarestP, draws, state.target) : null;
    let active;
    if (state.metric === 'rarest') {
      active = { value: rarestInclusion, exact: true, method: 'exact-inclusion', meets: rarestMeets };
    } else if (state.metric === 'complete') {
      const exact = complete.method === 'exact-occupancy' || complete.method === 'inclusion-exclusion';
      let meets = null;
      if (complete.value != null && state.target != null) meets = complete.value >= state.target - 1e-12;
      active = { value: complete.value, exact, method: complete.method, meets };
    } else {
      active = {
        value: fraction.value,
        exact: fraction.value != null,
        method: fraction.method,
        meets: fractionMeetsValue,
      };
    }
    const required = requiredDraws(state);
    const snapshot = {
      fraction,
      complete,
      rarestInclusion,
      fractionMeets: fractionMeetsValue,
      rarestMeets,
      active,
    };
    const library = {
      name: state.name,
      line: state.line,
      kind: state.kind,
      scheme: state.scheme,
      outcome: state.outcome,
      metric: state.metric,
      positions: state.positions,
      variantCount: state.variantCount,
      variantCountLog10: state.logV / Math.LN10,
      equiprobable: state.equiprobable,
      rarestProbability: state.rarestP,
      commonestProbability: state.commonestP,
      expectedFraction: fraction.value,
      fractionMethod: fraction.method,
      rarestInclusion,
      completeProbability: complete.value,
      completeMethod: hasDraws ? complete.method : null,
      clonesRequired: required.n,
      clonesRequiredExact: required.exact,
      clonesRequiredAboveSafe: required.aboveSafe,
      draws: state.draws,
      drawSource: state.drawSource,
      stopFraction: stopFraction(state),
      aminoAcidCounts: state.aminoAcidCounts,
      assumptions: state.assumption,
    };
    return { library, diagnostics: buildMessages(state, snapshot, required) };
  }

  function codingProbs(codonProbs) {
    const acc = new Map();
    codonProbs.forEach((p, codon) => {
      const aa = GENETIC_CODE[codon];
      if (aa === '*') return;
      acc.set(aa, (acc.get(aa) || 0) + p);
    });
    const list = [];
    for (let i = 0; i < AA_ORDER.length; i += 1) {
      const aa = AA_ORDER[i];
      if (aa !== '*' && acc.has(aa)) list.push(acc.get(aa));
    }
    return list;
  }

  function aminoSpread(counts) {
    let min = Infinity;
    let max = 0;
    Object.keys(counts).forEach((aa) => {
      if (aa === '*') return;
      if (counts[aa] < min) min = counts[aa];
      if (counts[aa] > max) max = counts[aa];
    });
    if (!Number.isFinite(min)) return { min: null, max: null };
    return { min, max };
  }

  function liftSite(siteProbs, positions, equiprobableSite) {
    if (equiprobableSite) {
      const pow = powCount(siteProbs.length, positions);
      if (pow.overflow) return { error: 'demasiadas variantes para la doble precisión de este módulo' };
      const p = Math.exp(-pow.logV);
      return {
        logV: pow.logV,
        variantCount: pow.variantCount,
        equiprobable: true,
        rarestP: p,
        commonestP: p,
        probs: null,
        classes: null,
      };
    }
    const pow = powCount(siteProbs.length, positions);
    if (pow.overflow) return { error: 'demasiadas variantes para la doble precisión de este módulo' };
    let probs = null;
    if (pow.variantCount != null && pow.variantCount <= LIMITS.enumerateVariants) {
      probs = expandProduct(siteProbs, positions, LIMITS.enumerateVariants);
    }
    const minP = Math.min.apply(null, siteProbs);
    const maxP = Math.max.apply(null, siteProbs);
    if (!(minP > 0)) return { error: 'una variante del esquema tiene probabilidad 0' };
    const lifted = {
      logV: pow.logV,
      variantCount: pow.variantCount,
      equiprobable: false,
      rarestP: Math.exp(positions * Math.log(minP)),
      commonestP: Math.exp(positions * Math.log(maxP)),
      probs,
      classes: probs ? classesOf(probs) : null,
    };
    if (isUniform(siteProbs)) {
      lifted.equiprobable = true;
      lifted.probs = null;
      lifted.classes = null;
      lifted.rarestP = Math.exp(-pow.logV);
      lifted.commonestP = lifted.rarestP;
    }
    return lifted;
  }

  function schemeSite(id, outcome) {
    const described = describeScheme(id);
    const codonProbs = MIXTURES[id] ? mixtureMap(MIXTURES[id].pools) : uniformMap(described.codons);
    const spread = aminoSpread(described.aminoAcidCounts);
    let siteProbs;
    if (outcome === 'amino') siteProbs = codingProbs(codonProbs);
    else siteProbs = described.codons.map((codon) => codonProbs.get(codon));
    return {
      described,
      siteProbs,
      stopSiteP: described.stopProbability,
      aminoMin: spread.min,
      aminoMax: spread.max,
      aminoAcidCounts: described.aminoAcidCounts,
      label: described.label + (outcome === 'amino' ? ', aminoácidos' : ', codones'),
      cite: described.citation,
      assumption: 'Es heurístico: cada base de una letra degenerada se toma equiprobable y cada extracción es independiente con reserva infinita. '
        + (outcome === 'amino'
          ? 'Un codón de parada sigue dentro de la extracción: su probabilidad no se reparte entre los aminoácidos. '
          : '')
        + CITE.acevedo + ' ' + CITE.osawa,
    };
  }

  function blankReport() {
    return { version: VERSION, libraries: [], diagnostics: [] };
  }

  function inputError(line, message) {
    return {
      severity: 'error',
      code: 'E-LIB-INPUT',
      line: line || 1,
      message: 'E-LIB-INPUT: ' + message,
    };
  }

  function finishOne(state) {
    const assessed = assess(state);
    return { version: VERSION, libraries: [assessed.library], diagnostics: assessed.diagnostics };
  }

  function finishMany(items) {
    const libraries = [];
    const diagnostics = [];
    items.forEach((item) => {
      if (item.errors) {
        item.errors.forEach((message, index) => {
          if (index < 8) diagnostics.push(inputError(item.line, message));
        });
        return;
      }
      const assessed = assess(item.state);
      libraries.push(assessed.library);
      assessed.diagnostics.forEach((marker) => diagnostics.push(marker));
    });
    return { version: VERSION, libraries, diagnostics };
  }

  function integerField(value, label) {
    if (typeof value === 'number' && Number.isSafeInteger(value)) return { value };
    if (typeof value === 'string' && /^\d+$/.test(value)) {
      const n = Number(value);
      if (Number.isSafeInteger(n)) return { value: n };
      return { error: label + ' no cabe en un entero seguro' };
    }
    return { error: label + ' tiene que ser un entero' };
  }

  function positiveWeight(value) {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n) || !(n > 0)) return { error: 'un peso tiene que ser un número mayor que 0' };
    return { value: n };
  }

  function normalize(input) {
    const src = input || {};
    const line = src.line || 1;
    const errors = [];
    const factors = Array.isArray(src.factors) ? src.factors : [];
    const variants = Array.isArray(src.variants) ? src.variants : [];
    const hasScheme = src.scheme != null && src.scheme !== '';
    const hasCodon = src.codon != null && src.codon !== '';
    const hasFactors = factors.length > 0;
    const hasVariants = variants.length > 0;
    const modes = [hasScheme || hasCodon, hasFactors, hasVariants].filter(Boolean).length;
    if (modes === 0) errors.push('falta un esquema, un codón, factores o variantes');
    if (modes > 1) errors.push('el bloque mezcla esquema, factores y variantes; hace falta uno solo');
    if (hasScheme && hasCodon) errors.push('scheme y codon a la vez: use uno');

    let metric = 'fraction';
    if (src.metric != null && src.metric !== '') {
      metric = metricId(src.metric);
      if (!metric) errors.push('métrica desconocida: ' + src.metric);
    }
    let outcome = null;
    if (src.outcome != null && src.outcome !== '') {
      outcome = outcomeId(src.outcome);
      if (!outcome) errors.push('outcome desconocido: ' + src.outcome);
    }
    if (outcome && (hasFactors || hasVariants)) errors.push('outcome solo aplica a un esquema de codones');

    let positions = null;
    if (src.positions != null && src.positions !== '') {
      const parsed = integerField(src.positions, 'positions');
      if (parsed.error) errors.push(parsed.error);
      else if (parsed.value < 1) errors.push('positions tiene que ser un entero mayor que 0');
      else positions = parsed.value;
    }
    if (positions != null && (hasFactors || hasVariants)) errors.push('positions solo aplica a un esquema de codones');

    let clones = null;
    if (src.clones != null && src.clones !== '') {
      const parsed = integerField(src.clones, 'clones');
      if (parsed.error) errors.push(parsed.error);
      else clones = parsed.value;
    }
    let target = null;
    if (src.target != null && src.target !== '') {
      const n = typeof src.target === 'number' ? src.target : Number(src.target);
      if (!Number.isFinite(n) || !(n > 0 && n < 1)) {
        errors.push('target tiene que estar entre 0 y 1, sin incluir los extremos: la probabilidad 1 no sale con un número finito de extracciones en este modelo');
      } else target = n;
    }

    let plates = null;
    let wells = null;
    let controls = null;
    const plateKeys = ['plates', 'wells', 'controls'];
    const plateSeen = plateKeys.some((key) => src[key] != null && src[key] !== '');
    if (plateSeen) {
      if (src.plates == null || src.plates === '' || src.wells == null || src.wells === '') {
        errors.push('plates y wells van juntos');
      } else {
        const p = integerField(src.plates, 'plates');
        const w = integerField(src.wells, 'wells');
        const c = (src.controls == null || src.controls === '') ? { value: 0 } : integerField(src.controls, 'controls');
        if (p.error) errors.push(p.error);
        if (w.error) errors.push(w.error);
        if (c.error) errors.push(c.error);
        if (!p.error && !w.error && !c.error) {
          const product = p.value * w.value;
          if (p.value < 1 || w.value < 1) errors.push('plates y wells tienen que ser mayores que 0');
          else if (!Number.isSafeInteger(product) || !Number.isSafeInteger(product - c.value)) {
            errors.push('el número de pocillos no cabe en un entero seguro');
          } else if (product - c.value < 0) errors.push('los controles superan los pocillos');
          else {
            plates = p.value;
            wells = w.value;
            controls = c.value;
          }
        }
      }
    }

    if (errors.length) return { errors, line };

    let screenBudget = null;
    if (plates != null) screenBudget = plates * wells - controls;
    let draws = null;
    let drawSource = null;
    if (clones != null) {
      draws = clones;
      drawSource = 'clones';
    } else if (screenBudget != null) {
      draws = screenBudget;
      drawSource = 'wells';
    }

    const base = {
      name: src.name || '',
      line,
      metric: metric || 'fraction',
      target,
      draws,
      drawSource,
      declaredClones: clones,
      plates,
      wells,
      controls,
      screenBudget,
    };

    if (hasFactors || hasVariants) {
      if (hasFactors) {
        const names = new Set();
        const levels = [];
        factors.forEach((factor) => {
          const parsed = integerField(factor.levels, 'factor ' + factor.name);
          if (parsed.error) errors.push(parsed.error);
          else if (parsed.value < 1) errors.push('el factor ' + factor.name + ' necesita al menos un nivel');
          else levels.push(parsed.value);
          if (names.has(factor.name)) errors.push('factor repetido: ' + factor.name);
          names.add(factor.name);
        });
        if (errors.length) return { errors, line };
        const prod = productCount(levels);
        if (prod.overflow) return { errors: ['el producto de factores no cabe en doble precisión'], line };
        const p = Math.exp(-prod.logV);
        const label = factors.map((factor) => factor.name + '=' + factor.levels).join(', ');
        return {
          state: Object.assign(base, {
            kind: 'factors',
            scheme: null,
            outcome: null,
            positions: 1,
            label: 'factores ' + label,
            cite: '',
            logV: prod.logV,
            variantCount: prod.variantCount,
            equiprobable: true,
            rarestP: p,
            commonestP: p,
            probs: null,
            classes: null,
            stopSiteP: 0,
            aminoMin: null,
            aminoMax: null,
            aminoAcidCounts: null,
            assumption: 'Es heurístico: cada nivel entra con la misma probabilidad y los factores son independientes. El sesgo de ensamblaje no se mide. Si existe, escríbalo con variant y un peso. Extracciones independientes con reserva infinita.',
          }),
        };
      }
      if (variants.length > LIMITS.enumerateVariants) {
        return {
          errors: ['hay más de ' + LIMITS.enumerateVariants + ' variantes con peso; este módulo no las enumera'],
          line,
        };
      }
      const names = new Set();
      const weights = [];
      variants.forEach((variant) => {
        const parsed = positiveWeight(variant.weight);
        if (parsed.error) errors.push(parsed.error);
        else weights.push(parsed.value);
        if (names.has(variant.name)) errors.push('variante repetida: ' + variant.name);
        names.add(variant.name);
      });
      if (errors.length) return { errors, line };
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const probs = weights.map((weight) => weight / total);
      const uniform = isUniform(probs);
      const prod = { logV: Math.log(probs.length), variantCount: probs.length <= Number.MAX_SAFE_INTEGER ? probs.length : null };
      return {
        state: Object.assign(base, {
          kind: 'weights',
          scheme: null,
          outcome: null,
          positions: 1,
          label: probs.length + ' variantes con peso',
          cite: '',
          logV: prod.logV,
          variantCount: prod.variantCount,
          equiprobable: uniform,
          rarestP: Math.min.apply(null, probs),
          commonestP: Math.max.apply(null, probs),
          probs: uniform ? null : probs,
          classes: uniform ? null : classesOf(probs),
          stopSiteP: 0,
          aminoMin: null,
          aminoMax: null,
          aminoAcidCounts: null,
          assumption: 'Los pesos los escribió el diseño y el módulo solo los normaliza para que sumen 1. Es heurístico leerlos como probabilidades de extracción si no salen de un recuento. Extracciones independientes con reserva infinita.',
        }),
      };
    }

    const id = hasScheme ? schemeId(src.scheme) : null;
    if (hasScheme && !id) return { errors: ['esquema desconocido: ' + src.scheme], line };
    let codon = null;
    if (hasCodon) {
      codon = String(src.codon).toUpperCase().replace(/U/g, 'T').trim();
      if (!expandCodon(codon)) return { errors: ['codón degenerado inválido: ' + src.codon], line };
    }
    const positionsUsed = positions == null ? 1 : positions;
    const outcomeUsed = outcome || 'codon';
    let site;
    if (id) {
      site = schemeSite(id, outcomeUsed);
    } else {
      const codons = expandCodon(codon);
      const codonProbs = uniformMap(codons);
      const counted = countsFromCodons(codons, null);
      const spread = aminoSpread(counted.counts);
      const siteProbs = outcomeUsed === 'amino'
        ? codingProbs(codonProbs)
        : codons.map((item) => codonProbs.get(item));
      site = {
        described: { id: codon, label: codon },
        siteProbs,
        stopSiteP: counted.stopP,
        aminoMin: spread.min,
        aminoMax: spread.max,
        aminoAcidCounts: counted.counts,
        label: codon + (outcomeUsed === 'amino' ? ', aminoácidos' : ', codones'),
        cite: CITE.nciub + ' ' + CITE.standardCode,
        assumption: 'Es heurístico: cada base de una letra degenerada se toma equiprobable y cada extracción es independiente con reserva infinita. '
          + (outcomeUsed === 'amino' ? 'Un codón de parada sigue dentro de la extracción: su probabilidad no se reparte entre los aminoácidos. ' : '')
          + CITE.acevedo + ' ' + CITE.osawa,
      };
    }
    if (!site.siteProbs.length) return { errors: ['el esquema no deja variantes en ese outcome'], line };
    const lifted = liftSite(site.siteProbs, positionsUsed, isUniform(site.siteProbs));
    if (lifted.error) return { errors: [lifted.error], line };
    return {
      state: Object.assign(base, lifted, {
        kind: id && MIXTURES[id] ? 'mixture' : 'codon',
        scheme: id || codon,
        outcome: outcomeUsed,
        positions: positionsUsed,
        label: site.label + (positionsUsed === 1 ? '' : ', ' + positionsUsed + ' posiciones'),
        cite: site.cite,
        stopSiteP: site.stopSiteP,
        aminoMin: site.aminoMin,
        aminoMax: site.aminoMax,
        aminoAcidCounts: site.aminoAcidCounts,
        assumption: site.assumption,
      }),
    };
  }

  function evaluate(input) {
    const normalized = normalize(input || {});
    if (normalized.errors) {
      return {
        version: VERSION,
        libraries: [],
        diagnostics: normalized.errors.slice(0, 8).map((message) => inputError(normalized.line, message)),
      };
    }
    return finishOne(normalized.state);
  }

  function collectBlocks(lines) {
    const blocks = [];
    for (let i = 0; i < lines.length; i += 1) {
      const head = lines[i].match(/^\s*library\b(?:\s+([A-Za-z_][\w-]*))?\s*(\{)?\s*$/);
      if (!head) continue;
      let open = i;
      if (!head[2]) {
        let j = i + 1;
        while (j < lines.length && lines[j].trim() === '') j += 1;
        if (j >= lines.length || lines[j].trim() !== '{') continue;
        open = j;
      }
      const body = [];
      let closed = false;
      let k = open + 1;
      for (; k < lines.length; k += 1) {
        if (lines[k].includes('}')) {
          const cut = lines[k].split('}')[0];
          if (cut.trim()) body.push({ n: k + 1, text: cut });
          closed = true;
          break;
        }
        body.push({ n: k + 1, text: lines[k] });
      }
      blocks.push({
        name: head[1] || '',
        line: i + 1,
        closed,
        body,
      });
      i = k;
    }
    return blocks;
  }

  function parseBlock(block) {
    if (!block.closed) return { errors: ['el bloque library no se cierra con }'], line: block.line };
    const raw = {
      name: block.name,
      line: block.line,
      factors: [],
      variants: [],
    };
    const errors = [];
    const known = {
      scheme: 1, codon: 1, positions: 1, clones: 1, target: 1, metric: 1, outcome: 1, plates: 1, wells: 1, controls: 1,
    };
    block.body.forEach((entry) => {
      const text = entry.text;
      if (text.trim() === '') return;
      let match = text.match(/^\s*factor\s+([A-Za-z_][\w.-]*)\s*:\s*(\S+)\s*$/i);
      if (match) {
        raw.factors.push({ name: match[1], levels: match[2], line: entry.n });
        return;
      }
      match = text.match(/^\s*variant\s+(\S+)\s*:\s*(\S+)\s*$/i);
      if (match) {
        raw.variants.push({ name: match[1], weight: match[2], line: entry.n });
        return;
      }
      match = text.match(/^\s*([A-Za-z_][\w]*)\s*:\s*(\S+)\s*$/);
      if (match) {
        const key = match[1].toLowerCase();
        if (!known[key]) errors.push('clave desconocida ' + match[1] + ' en la línea ' + entry.n);
        else if (raw[key] != null) errors.push('clave repetida ' + key + ' en la línea ' + entry.n);
        else raw[key] = match[2];
        return;
      }
      errors.push('no entiendo la línea ' + entry.n);
    });
    if (errors.length) return { errors, line: block.line };
    const normalized = normalize(raw);
    if (normalized.errors) return { errors: normalized.errors, line: block.line };
    return { state: normalized.state };
  }

  function evaluateSource(text) {
    if (text == null) return blankReport();
    const lines = maskQuotes(uncomment(text)).split('\n');
    const blocks = collectBlocks(lines);
    if (!blocks.length) return blankReport();
    return finishMany(blocks.map(parseBlock));
  }

  function drawsForUniformFraction(variantCount, target) {
    if (!Number.isSafeInteger(variantCount) || variantCount < 1) return null;
    if (!(target > 0 && target < 1)) return null;
    return smallestInclusion(1 / variantCount, target);
  }

  function drawsForInclusion(p, target) {
    const n = smallestInclusion(p, target);
    return typeof n === 'number' ? n : null;
  }

  return {
    VERSION,
    LIMITS,
    CITE,
    GENETIC_CODE,
    IUPAC,
    expandCodon,
    describeScheme,
    drawsForUniformFraction,
    drawsForInclusion,
    occupancyComplete,
    fellerComplete: fellerCompleteCount,
    evaluate,
    evaluateSource,
  };
});
