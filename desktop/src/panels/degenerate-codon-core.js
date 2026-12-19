/* Degenerate-codon and site-saturation audit.
   A saturation library fails on the bench when a written codon is not a
   triplet, a letter is outside the IUPAC DNA/RNA alphabet, two terms of
   a mixture write the same triplet, a stop codon truncates clones, one
   amino acid is coded far more often than another, the colony budget
   cannot reach the rarest functional variant, or the protein space is
   larger than a plate screen. Rule 15 scores rare-codon pauses. Rule 21
   scores a `library` block. Rule 31 scores a fusion frame. Rule 32
   scores a PCR primer pair. This module audits codons written inside a
   mutagenesis, saturation, or degenerate block. It does not rewrite them.

   Codons are read only inside a mutagenesis, saturation, or degenerate
   block, named or not:
   - `site:`, `codon:`, `codons:`, `position:`, `pos:`, `sites:`
   Optional fields: `colonies:`, `screen:`, `budget:`, `selection:`.
   A gene, cds line, promoter, a `library` block, or a file-level
   `sequence name = "..."` is not a saturation assay. A line
   `mutagenesis: name` with no block is not one either. Comments are
   blanked first. The opening brace may sit on the next line, with a
   blank line or a // or slash-star comment between the header and the
   brace, and a site may sit on the brace line. The literal is read as
   written. A value may be quoted or bare. A site may be a single IUPAC
   codon (`site: "NNK"`, `site: Y145 NNK`, `codon: NDT`) or a mixture
   separated by `+` (`site: "NDT + VHG + TGG"`). `codons:` and `sites:`
   may list several sites separated by commas. A field whose value is
   empty or only separators (`"+"`, `","`, spaces) does not open the
   rule.

   Primary measurements, not thresholds this file invented:
   - Patrick WM, Firth AE, Blackburn JM. 2003. Protein Engineering
     16(6):451-457. doi:10.1093/protein/gzg057. Expected coverage and
     sample size in combinatorial mutagenesis libraries. For a variant
     of probability p the smallest sample with inclusion probability
     0.95 is the N_95 used here. The paper does not print 0.95 as a
     laboratory cutoff; 0.95 is the declared coverage target of this
     rule.
   - Bosley AD, Ostermeier M. 2005. Biomolecular Engineering
     22(1-3):57-61. doi:10.1016/j.bioeng.2004.11.002. Codon redundancy
     raises the screening effort needed to cover rare amino acids.
   - Reetz MT, Kahakeaw D, Lohmer R. 2008. ChemBioChem 9(11):1797-1804.
     doi:10.1002/cbic.200800298. The reduced alphabet NDT: 12 codons,
     12 amino acids, 0 stops, ratio 1:1.
   - Kille S, Acevedo-Rocha CG, Parra LP, Zhang ZG, Opperman DJ,
     Reetz MT, Acevedo JP. 2013. ACS Synthetic Biology 2(2):83-92.
     doi:10.1021/sb300037w. The 22c-trick, NDT + VHG + TGG: 22 codons
     for the 20 amino acids, 0 stops, maximum ratio 2:1.
   - Amino-acid assignments are the standard genetic code. TAA, TAG and
     TGA are stops. U is read as T. The count is a count of expanded
     triplets, not a genomic frequency.

   Heuristics this file declares, because the papers do not print the
   integer:
   - An amino-acid redundancy ratio maxCount / minCount >= 3 is
     W-DEGEN-BIAS. NDT (1:1) and the 22c-trick (2:1) do not warn. NNK
     and NNS are 3:1 and do warn. 3 is not printed as a cutoff by
     Kille 2013 or Bosley & Ostermeier 2005.
   - A combinatorial protein product ∏ uniqueAA_i > 100000 (1e5)
     without a declared high-throughput selection (`growth`, `facs`,
     `phage`, `yeast_display`, `high_throughput`) is W-DEGEN-EXPLOSION.
     1e5 is not a plate size from those papers.
   - The coverage target used for N_95 is 0.95 (95%).

   Scientific honesty: this rule assumes equimolar synthesis of the
   IUPAC bases at each position. It does not model phosphoramidite
   bias of the synthesizer, nor transformation efficiency. It does not
   predict thermal stability or function of the resulting variants.
   No network. No sequence is rewritten. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioDegenerateCodon = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const IUPAC_ALPHABET = 'ACGTURYSWKMBDHVN';
  const BIAS_RATIO = 3;
  const EXPLOSION = 1e5;
  const COVER_P = 0.95;
  const HIGH_THROUGHPUT = {
    growth: true,
    facs: true,
    phage: true,
    yeast_display: true,
    high_throughput: true,
  };

  const CODON = {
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
    A: 'A', C: 'C', G: 'G', T: 'T', U: 'T',
    R: 'AG', Y: 'CT', M: 'AC', K: 'GT',
    S: 'GC', W: 'AT',
    H: 'ACT', B: 'CGT', V: 'ACG', D: 'AGT',
    N: 'ACGT',
  };

  const PATRICK = 'Patrick WM, Firth AE, Blackburn JM. 2003. Protein Eng. 16(6):451-457. doi:10.1093/protein/gzg057: cobertura esperada y tamaño de muestra en bibliotecas de mutagénesis combinatoria. N_95 es el menor entero L con 1−(1−p)^L ≥ 0,95 para la variante funcional menos frecuente.';
  const BOSLEY = 'Bosley AD, Ostermeier M. 2005. Biomol. Eng. 22(1-3):57-61. doi:10.1016/j.bioeng.2004.11.002: la redundancia de codones eleva el esfuerzo de cribado de los aminoácidos raros.';
  const REETZ = 'Reetz MT, Kahakeaw D, Lohmer R. 2008. ChemBioChem 9(11):1797-1804. doi:10.1002/cbic.200800298: el alfabeto reducido NDT (12 codones, 12 aminoácidos, 0 paradas, ratio 1:1).';
  const KILLE = 'Kille S, Acevedo-Rocha CG, Parra LP, Zhang ZG, Opperman DJ, Reetz MT, Acevedo JP. 2013. ACS Synth. Biol. 2(2):83-92. doi:10.1021/sb300037w: el 22c-trick NDT + VHG + TGG (22 codones, 20 aminoácidos, 0 paradas, ratio máximo 2:1).';
  const HEURISTIC = 'Es heurístico: ratio de redundancia aminoácida maxCount/minCount ≥ 3 (NDT 1:1 y el 22c-trick 2:1 no avisan; NNK/NNS 3:1 sí); explosión combinatoria si ∏ uniqueAA_i > 1e5 sin selección de alto rendimiento declarada (growth, facs, phage, yeast_display o high_throughput); objetivo de cobertura 0,95 (95%) para N_95. Esos enteros no los imprimen Patrick 2003, Bosley & Ostermeier 2005, Reetz 2008 ni Kille 2013 como umbral único.';
  const LIMIT = 'Asume síntesis equimolar de las bases IUPAC en cada posición. No modela sesgos de fosforamiditas del sintetizador ni la eficiencia de transformación. No predice estabilidad térmica ni función de las variantes resultantes.';

  const CITE = {
    patrick: PATRICK,
    bosley: BOSLEY,
    reetz: REETZ,
    kille: KILLE,
    heuristic: HEURISTIC,
    limit: LIMIT,
  };

  const SITE_KEYS = {
    site: true,
    codon: true,
    codons: true,
    position: true,
    pos: true,
    sites: true,
  };

  const LIST_KEYS = {
    codons: true,
    sites: true,
  };

  const FIELD_KEYS = {
    site: true,
    codon: true,
    codons: true,
    position: true,
    pos: true,
    sites: true,
    colonies: true,
    screen: true,
    budget: true,
    selection: true,
  };

  function emptyReport() {
    return { assays: [], diagnostics: [] };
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

  function cleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function lineOf(source, index) {
    let line = 1;
    const stop = Math.min(index, source.length);
    for (let i = 0; i < stop; i += 1) if (source[i] === '\n') line += 1;
    return line;
  }

  function blockEnd(source, braceAt) {
    let depth = 0;
    for (let i = braceAt; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
    }
    return source.length;
  }

  function declaredContent(raw) {
    return String(raw || '').replace(/[+\s,;]+/g, '');
  }

  function isPositionLabel(token) {
    return /^[A-Za-z*]?\d+$/.test(String(token || ''));
  }

  function compactCodon(raw) {
    return String(raw || '').replace(/\s+/g, '').toUpperCase();
  }

  function badChars(seq) {
    const compact = compactCodon(seq);
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact[i];
      if (IUPAC_ALPHABET.indexOf(ch) < 0 && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return bad;
  }

  function expandCodon(raw) {
    const compact = compactCodon(raw).replace(/U/g, 'T');
    if (compact.length !== 3) return [];
    if (badChars(raw).length) return [];
    const pools = [];
    for (let i = 0; i < 3; i += 1) {
      const bases = IUPAC[compact.charAt(i)];
      if (!bases) return [];
      pools.push(bases);
    }
    const out = [];
    for (let a = 0; a < pools[0].length; a += 1) {
      for (let b = 0; b < pools[1].length; b += 1) {
        for (let c = 0; c < pools[2].length; c += 1) {
          out.push(pools[0].charAt(a) + pools[1].charAt(b) + pools[2].charAt(c));
        }
      }
    }
    return out;
  }

  function translate(codon) {
    return CODON[codon] || '';
  }

  function formatPercent(numer, denom) {
    if (!(denom > 0)) return '0';
    const pct = (numer * 100) / denom;
    const rounded = Math.round(pct * 100) / 100;
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded));
    return rounded.toFixed(2).replace('.', ',');
  }

  function formatRatio(ratio) {
    if (!Number.isFinite(ratio)) return '';
    const rounded = Math.round(ratio * 100) / 100;
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded)) + ':1';
    return rounded.toFixed(2).replace('.', ',') + ':1';
  }

  function formatCount(value) {
    if (!Number.isFinite(value)) return '';
    if (Math.abs(value) >= 1e5) {
      const exp = value.toExponential(1).replace('.', ',');
      return String(value) + ' (' + exp + ')';
    }
    return String(value);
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
    if (ratio > Number.MAX_SAFE_INTEGER) return null;
    let n = Math.max(1, Math.ceil(ratio - 1e-9));
    let guard = 0;
    while (n > 1 && meetsInclusion(p, n - 1, target)) n -= 1;
    while (!meetsInclusion(p, n, target)) {
      n += 1;
      guard += 1;
      if (guard > 5 || n > Number.MAX_SAFE_INTEGER) return null;
    }
    return n;
  }

  function parsePositiveInt(raw) {
    const token = cleanToken(raw).replace(/[_\s]/g, '');
    if (!/^\d+$/.test(token)) return null;
    const value = Number(token);
    if (!Number.isFinite(value) || value <= 0) return null;
    return value;
  }

  function foldSelection(raw) {
    return String(raw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  function isHighThroughput(raw) {
    const key = foldSelection(raw);
    if (HIGH_THROUGHPUT[key]) return true;
    if (key === 'yeast_display' || key === 'yeastdisplay') return true;
    if (key === 'high_throughput' || key === 'highthroughput') return true;
    return false;
  }

  function readFields(body) {
    const fields = [];
    let i = 0;
    while (i < body.length) {
      const ch = body[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < body.length && /[A-Za-z0-9_]/.test(body[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = body.slice(start, i).toLowerCase();
      while (i < body.length && /\s/.test(body[i])) i += 1;
      if (body[i] !== ':' || !FIELD_KEYS[key]) {
        while (i < body.length && body[i] !== '\n' && body[i] !== ',' && body[i] !== ';' && body[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < body.length && /\s/.test(body[i])) i += 1;
      if (body[i] === '"' || body[i] === "'") {
        const quote = body[i];
        i += 1;
        const contentAt = i;
        while (i < body.length && body[i] !== quote) i += 1;
        const raw = body.slice(contentAt, i);
        if (i < body.length && body[i] === quote) i += 1;
        fields.push({ key: key, raw: raw, offset: contentAt });
        continue;
      }
      const bareAt = i;
      if (LIST_KEYS[key]) {
        while (i < body.length && body[i] !== '\n' && body[i] !== ';' && body[i] !== '}' && body[i] !== '{') i += 1;
      } else {
        while (i < body.length && body[i] !== '\n' && body[i] !== ',' && body[i] !== ';' && body[i] !== '}' && body[i] !== '{') i += 1;
      }
      const raw = body.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      const local = body.slice(bareAt, i).indexOf(raw);
      fields.push({ key: key, raw: raw, offset: bareAt + (local < 0 ? 0 : local) });
    }
    return fields;
  }

  function splitSites(raw, listKey) {
    const text = String(raw || '');
    if (!declaredContent(text)) return [];
    if (listKey || text.indexOf(',') >= 0) {
      return text.split(',').map(function (part) { return part.trim(); });
    }
    return [text.trim()];
  }

  function parseMixture(chunk) {
    const text = String(chunk || '').trim();
    const parts = text.split('+');
    const terms = [];
    let emptyTerm = false;
    parts.forEach(function (part) {
      const trimmed = part.trim();
      if (!trimmed) {
        emptyTerm = true;
        terms.push({ raw: '', empty: true, label: '', codon: '', bad: [], length: 0 });
        return;
      }
      const tokens = trimmed.split(/\s+/).filter(Boolean);
      const labels = [];
      const codonTokens = [];
      tokens.forEach(function (token) {
        if (isPositionLabel(token)) labels.push(token);
        else codonTokens.push(token);
      });
      if (!codonTokens.length) {
        terms.push({
          raw: trimmed,
          empty: false,
          label: labels.join(' '),
          codon: '',
          bad: [],
          length: 0,
          positionOnly: true,
        });
        return;
      }
      const codon = codonTokens.join('');
      terms.push({
        raw: trimmed,
        empty: false,
        label: labels.join(' '),
        codon: compactCodon(codon),
        bad: badChars(codon),
        length: compactCodon(codon).length,
        positionOnly: false,
      });
    });
    return { terms: terms, emptyTerm: emptyTerm, mixture: parts.length > 1 };
  }

  function analyzeSite(site) {
    const unique = [];
    const seen = {};
    const overlap = [];
    const termSets = [];
    let expandable = 0;
    site.terms.forEach(function (term) {
      if (term.empty || term.positionOnly) {
        termSets.push([]);
        return;
      }
      if (term.bad.length || term.length !== 3) {
        termSets.push([]);
        return;
      }
      const expanded = expandCodon(term.codon);
      term.expanded = expanded;
      termSets.push(expanded);
      expandable += 1;
      expanded.forEach(function (triplet) {
        if (!seen[triplet]) {
          seen[triplet] = 0;
          unique.push(triplet);
        }
        seen[triplet] += 1;
      });
    });
    if (site.mixture && expandable >= 2) {
      unique.forEach(function (triplet) {
        let hits = 0;
        termSets.forEach(function (set) {
          if (set.indexOf(triplet) >= 0) hits += 1;
        });
        if (hits >= 2) overlap.push(triplet);
      });
    }
    const aaCounts = {};
    let stopCount = 0;
    unique.forEach(function (triplet) {
      const aa = translate(triplet);
      if (aa === '*') stopCount += 1;
      else if (aa) aaCounts[aa] = (aaCounts[aa] || 0) + 1;
    });
    const aaKeys = Object.keys(aaCounts).sort();
    let minCount = 0;
    let maxCount = 0;
    aaKeys.forEach(function (aa) {
      const n = aaCounts[aa];
      if (!minCount || n < minCount) minCount = n;
      if (n > maxCount) maxCount = n;
    });
    const total = unique.length;
    const uniqueAA = aaKeys.length;
    const ratio = minCount > 0 ? maxCount / minCount : 0;
    const stopFrac = total > 0 ? stopCount / total : 0;
    const rarestP = total > 0 && minCount > 0 ? minCount / total : 0;
    site.codons = unique;
    site.codonCount = total;
    site.aaCounts = aaCounts;
    site.uniqueAA = uniqueAA;
    site.stopCount = stopCount;
    site.stopFrac = stopFrac;
    site.minCount = minCount;
    site.maxCount = maxCount;
    site.ratio = ratio;
    site.rarestP = rarestP;
    site.overlap = overlap;
    site.expandable = expandable;
    return site;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const assays = [];
    const open = /^\s*(mutagenesis|saturation|degenerate)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      const sites = [];
      let budget = null;
      let budgetKey = '';
      let selection = '';
      let declared = false;
      fields.forEach(function (field) {
        if (SITE_KEYS[field.key]) {
          if (!declaredContent(field.raw)) return;
          declared = true;
          const chunks = splitSites(field.raw, LIST_KEYS[field.key]);
          chunks.forEach(function (chunk) {
            if (!declaredContent(chunk) && chunk.indexOf('+') < 0) return;
            const parsed = parseMixture(chunk);
            const hasCodon = parsed.terms.some(function (term) {
              return term.empty || (!term.positionOnly && term.codon);
            });
            if (!hasCodon && !parsed.emptyTerm) {
              sites.push({
                key: field.key,
                raw: chunk,
                label: parsed.terms.map(function (term) { return term.label; }).filter(Boolean).join(' '),
                line: lineOf(source, braceAt + field.offset),
                terms: parsed.terms,
                mixture: parsed.mixture,
                emptyTerm: parsed.emptyTerm,
                positionOnly: true,
              });
              return;
            }
            if (!declaredContent(chunk) && !parsed.emptyTerm) return;
            sites.push({
              key: field.key,
              raw: chunk,
              label: parsed.terms.map(function (term) { return term.label; }).filter(Boolean).join(' '),
              line: lineOf(source, braceAt + field.offset),
              terms: parsed.terms,
              mixture: parsed.mixture,
              emptyTerm: parsed.emptyTerm,
              positionOnly: false,
            });
          });
        } else if (field.key === 'colonies' || field.key === 'screen' || field.key === 'budget') {
          const value = parsePositiveInt(field.raw);
          if (value != null && budget == null) {
            budget = value;
            budgetKey = field.key;
          }
        } else if (field.key === 'selection') {
          if (!selection) selection = cleanToken(field.raw);
        }
      });
      if (!declared || !sites.length) continue;
      sites.forEach(analyzeSite);
      assays.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        sites: sites,
        budget: budget,
        budgetKey: budgetKey,
        selection: selection,
        highThroughput: isHighThroughput(selection),
      });
    }
    return { assays: assays };
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
    }, extra || {});
  }

  function assayWhere(assay) {
    const name = assay.name ? '«' + assay.name + '»' : 'sin nombre';
    return 'el bloque ' + assay.kind + ' ' + name + ' (línea ' + assay.line + ')';
  }

  function siteWhere(site) {
    const label = site.label ? ' ' + site.label : '';
    return 'el sitio' + label + ' (línea ' + site.line + ', ' + site.key + ': ' + site.raw + ')';
  }

  function assayStats(assay) {
    let codonTotal = 0;
    let uniqueProduct = 1;
    let stopSurvive = 1;
    let rarestP = 1;
    let maxRatio = 0;
    let scored = 0;
    assay.sites.forEach(function (site) {
      codonTotal += site.codonCount || 0;
      if (site.uniqueAA > 0) {
        uniqueProduct *= site.uniqueAA;
        scored += 1;
      }
      if (site.codonCount > 0) {
        stopSurvive *= (1 - site.stopFrac);
      }
      if (site.rarestP > 0) rarestP *= site.rarestP;
      if (site.ratio > maxRatio) maxRatio = site.ratio;
    });
    if (!scored) uniqueProduct = 0;
    if (!(rarestP > 0) || rarestP === 1 && !assay.sites.some(function (site) { return site.rarestP > 0; })) {
      rarestP = 0;
    }
    const stopFrac = assay.sites.some(function (site) { return site.codonCount > 0; })
      ? 1 - stopSurvive
      : 0;
    const n95 = rarestP > 0 ? smallestInclusion(rarestP, COVER_P) : null;
    assay.codonTotal = codonTotal;
    assay.uniqueProduct = uniqueProduct;
    assay.stopFrac = stopFrac;
    assay.maxRatio = maxRatio;
    assay.rarestP = rarestP;
    assay.n95 = n95;
    return assay;
  }

  function problemsOf(assay) {
    const out = [];
    assay.sites.forEach(function (site) {
      site.terms.forEach(function (term) {
        if (term.empty) {
          out.push(diagnostic(
            'W-DEGEN-CHARS',
            'warning',
            'W-DEGEN-CHARS: ' + siteWhere(site) + ' de ' + assayWhere(assay) + ' trae un término vacío mal formado en la mezcla (por ejemplo NDT + + VHG). ' + LIMIT,
            site.line,
            { assay: assay.name, site: site.raw, empty: true },
          ));
          return;
        }
        if (term.positionOnly) return;
        if (term.bad.length) {
          out.push(diagnostic(
            'W-DEGEN-CHARS',
            'warning',
            'W-DEGEN-CHARS: ' + siteWhere(site) + ' de ' + assayWhere(assay) + ' contiene caracteres fuera del alfabeto IUPAC de ADN/ARN ACGTURYSWKMBDHVN (' + term.bad.join(', ') + '). ' + LIMIT,
            site.line,
            { assay: assay.name, site: site.raw, chars: term.bad.slice() },
          ));
        }
        if (term.length !== 3) {
          out.push(diagnostic(
            'W-DEGEN-LEN',
            'warning',
            'W-DEGEN-LEN: el codón degenerado ' + (term.codon || term.raw) + ' de ' + siteWhere(site) + ' en ' + assayWhere(assay) + ' mide ' + term.length + ' letras, no 3.',
            site.line,
            { assay: assay.name, site: site.raw, length: term.length },
          ));
        }
      });
      if (site.overlap && site.overlap.length) {
        out.push(diagnostic(
          'W-DEGEN-OVERLAP',
          'warning',
          'W-DEGEN-OVERLAP: en la mezcla de ' + siteWhere(site) + ' de ' + assayWhere(assay) + ' dos o más términos generan tripletes idénticos (' + site.overlap.slice(0, 8).join(', ') + (site.overlap.length > 8 ? ', …' : '') + '), lo que altera la estequiometría prevista. El 22c-trick NDT + VHG + TGG no se solapa. ' + KILLE,
          site.line,
          { assay: assay.name, site: site.raw, overlap: site.overlap.slice() },
        ));
      }
      if (site.ratio >= BIAS_RATIO) {
        out.push(diagnostic(
          'W-DEGEN-BIAS',
          'warning',
          'W-DEGEN-BIAS: ' + siteWhere(site) + ' de ' + assayWhere(assay) + ' tiene ratio de redundancia aminoácida ' + formatRatio(site.ratio) + ' (máximo ' + site.maxCount + ', mínimo ' + site.minCount + '), umbral ≥ 3. Eso eleva el número de clones necesarios para cubrir los aminoácidos raros. NDT es 1:1 y el 22c-trick es 2:1. ' + HEURISTIC + ' ' + KILLE + ' ' + BOSLEY,
          site.line,
          { assay: assay.name, site: site.raw, ratio: site.ratio, maxCount: site.maxCount, minCount: site.minCount },
        ));
      }
    });

    assayStats(assay);
    if (assay.stopFrac > 0) {
      const stopSites = assay.sites.filter(function (site) { return site.stopCount > 0; });
      const detail = stopSites.map(function (site) {
        return siteWhere(site) + ' ' + site.stopCount + '/' + site.codonCount + ' (' + formatPercent(site.stopCount, site.codonCount) + '%)';
      }).join('; ');
      out.push(diagnostic(
        'W-DEGEN-STOP',
        'warning',
        'W-DEGEN-STOP: ' + assayWhere(assay) + ' introduce codones de parada (TAA, TAG, TGA). Fracción de clones truncados en el conjunto combinatorio: ' + formatPercent(Math.round(assay.stopFrac * 1e12), 1e12) + '% (1 − ∏(1 − stopFrac_i)). ' + detail + '. Alternativas sin parada: NDT (Reetz 2008) o NDT + VHG + TGG (22c-trick, Kille 2013). ' + REETZ + ' ' + KILLE,
        assay.line,
        { assay: assay.name, stopFrac: assay.stopFrac },
      ));
    }

    if (assay.budget != null && assay.n95 != null && assay.budget < assay.n95) {
      out.push(diagnostic(
        'W-DEGEN-UNDERSAMPLED',
        'warning',
        'W-DEGEN-UNDERSAMPLED: ' + assayWhere(assay) + ' declara ' + assay.budgetKey + ': ' + assay.budget + ', por debajo de N_95 = ' + assay.n95 + ' para 95% de probabilidad de muestrear la variante funcional menos frecuente (p = ' + assay.rarestP + '). ' + PATRICK + ' ' + LIMIT,
        assay.line,
        { assay: assay.name, budget: assay.budget, n95: assay.n95, rarestP: assay.rarestP },
      ));
    }

    if (assay.uniqueProduct > EXPLOSION && !assay.highThroughput) {
      out.push(diagnostic(
        'W-DEGEN-EXPLOSION',
        'warning',
        'W-DEGEN-EXPLOSION: el producto combinatorio de variantes de proteína de ' + assayWhere(assay) + ' es ' + formatCount(assay.uniqueProduct) + ' (∏ uniqueAA_i), por encima de 100000 (1e5), sin selección de alto rendimiento declarada en selection:. ' + HEURISTIC,
        assay.line,
        { assay: assay.name, uniqueProduct: assay.uniqueProduct },
      ));
    }
    return out;
  }

  function summaryOf(assay) {
    assayStats(assay);
    const bits = [];
    bits.push('I-DEGEN: ' + assayWhere(assay) + ' tiene ' + assay.sites.length + ' sitio' + (assay.sites.length === 1 ? '' : 's') + ' y ' + assay.codonTotal + ' codones.');
    assay.sites.forEach(function (site, index) {
      bits.push('Sitio ' + (index + 1) + ': ' + (site.codonCount || 0) + ' codones, ' + (site.uniqueAA || 0) + ' aminoácidos únicos, ratio ' + (site.ratio ? formatRatio(site.ratio) : 'n/d') + '.');
    });
    bits.push('Aminoácidos combinados: ' + assay.uniqueProduct + '.');
    bits.push('Fracción libre de paradas: ' + formatPercent(Math.round((1 - assay.stopFrac) * 1e12), 1e12) + '%.');
    bits.push('Ratio máximo de redundancia: ' + (assay.maxRatio ? formatRatio(assay.maxRatio) : 'n/d') + '.');
    bits.push('N_95 (Patrick et al. 2003, 95%): ' + (assay.n95 != null ? assay.n95 : 'n/d') + '.');
    if (assay.budget != null) bits.push('Presupuesto declarado: ' + assay.budget + '.');
    if (assay.selection) bits.push('selection: ' + assay.selection + '.');
    bits.push(LIMIT);
    bits.push(HEURISTIC);
    return bits.filter(Boolean).join(' ');
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.assays.length) return emptyReport();
    const diagnostics = [];
    parsed.assays.forEach(function (assay) {
      problemsOf(assay).forEach(function (item) { diagnostics.push(item); });
      diagnostics.push(diagnostic(
        'I-DEGEN',
        'info',
        summaryOf(assay),
        assay.line,
        {
          assay: assay.name,
          sites: assay.sites.length,
          codons: assay.codonTotal,
          uniqueProduct: assay.uniqueProduct,
          n95: assay.n95,
        },
      ));
    });
    return { assays: parsed.assays, diagnostics: diagnostics };
  }

  function hasDeclaredSite(text) {
    return parseSource(text).assays.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    expandCodon: expandCodon,
    smallestInclusion: smallestInclusion,
    inclusion: inclusion,
    hasDeclaredSite: hasDeclaredSite,
    PATRICK: PATRICK,
    BOSLEY: BOSLEY,
    REETZ: REETZ,
    KILLE: KILLE,
    HEURISTIC: HEURISTIC,
    LIMIT: LIMIT,
    CITE: CITE,
  };
});
