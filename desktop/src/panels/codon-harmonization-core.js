/* Codon-harmonization diagnostic.
   CAI maximization replaces rare codons with the host's favorite synonym.
   Those rare codons are the ones that can slow the source ribosome and
   leave time for co-translational folding. This module does not rewrite
   the CDS and does not add a codon table. It reads the Kazusa frequencies
   already embedded in bio-multicursor-engine.js (CODON_USAGE, per
   thousand; Nakamura et al., Nucleic Acids Res 28:292, 2000) and, only if
   that module cannot be loaded, the relative tables in real-algorithms.js.

   Relative adaptiveness is Sharp & Li, Nucleic Acids Res 15:1281 (1987):
   w = frequency / maximum synonymous frequency. A codon with w <= 0.30 is
   the rare class. A codon with w >= 0.70 is the common class. Those two
   cutoffs are class boundaries for this diagnostic, not measured dwell
   times. A lost pause is rare in the origin and common in the host. A new
   pause is common in the origin and rare in the host. The message names
   the host synonym whose w is closest to the origin w and the class that
   synonym actually falls in. Closeness in w does not mean the synonym is
   in the same class. The sequence stays as written. Nothing here enters
   the synbio.lock signature.

   Literals follow forms already in the repo: `sequence name = "ATG..."`
   (client/README.md, the intellisense notes, and
   examples/crispr-biosafety/designs/egfp-guide.bio) and `sequence: "ATG..."`
   (client/snippets/bioscript.json). A literal is a CDS inside a gene or
   cds block, when the keyword is cds, or when the bases are one frame:
   length a multiple of 3, ATG at the start, and any in-frame stop on the
   final codon. A 5' fragment with no stop is still that frame. The name
   (`target`, `gfp`) is not the role. Promoter, RBS, terminator, spacer,
   origin, operator, primer, and gRNA sequences are not CDS lines. Any
   other literal is ignored with no diagnostic. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodonHarmonizationCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RARE_MAX = 0.30;
  const COMMON_MIN = 0.70;
  const AA3 = {
    A: 'Ala', C: 'Cys', D: 'Asp', E: 'Glu', F: 'Phe', G: 'Gly', H: 'His',
    I: 'Ile', K: 'Lys', L: 'Leu', M: 'Met', N: 'Asn', P: 'Pro', Q: 'Gln',
    R: 'Arg', S: 'Ser', T: 'Thr', V: 'Val', W: 'Trp', Y: 'Tyr',
  };
  /* Names researchers already type. Each alias points at a key that must
     exist in the loaded table; a missing key is not filled in. */
  const ALIASES = {
    e_coli: 'E_coli',
    ecoli: 'E_coli',
    escherichia_coli: 'E_coli',
    e_coli_k_12: 'E_coli',
    e_coli_k12: 'E_coli',
    e_coli_mg1655: 'E_coli',
    s_cerevisiae: 'S_cerevisiae',
    saccharomyces_cerevisiae: 'S_cerevisiae',
    yeast: 'S_cerevisiae',
    s288c: 'S_cerevisiae',
    b_subtilis: 'B_subtilis',
    bacillus_subtilis: 'B_subtilis',
    b_subtilis_168: 'B_subtilis',
    hek293: 'HEK293',
    h_sapiens: 'HEK293',
    homo_sapiens: 'HEK293',
    human: 'HEK293',
    cho: 'CHO',
    c_griseus: 'CHO',
    cricetulus_griseus: 'CHO',
  };
  const REAL_ALIASES = {
    e_coli: 'E. coli K-12',
    ecoli: 'E. coli K-12',
    escherichia_coli: 'E. coli K-12',
    e_coli_k_12: 'E. coli K-12',
    e_coli_k12: 'E. coli K-12',
    s_cerevisiae: 'S. cerevisiae',
    saccharomyces_cerevisiae: 'S. cerevisiae',
    yeast: 'S. cerevisiae',
    h_sapiens: 'H. sapiens',
    homo_sapiens: 'H. sapiens',
    human: 'H. sapiens',
    hek293: 'H. sapiens',
  };

  let publishedCache;

  function ensureWindow() {
    const scope = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!scope.window) scope.window = scope;
    return scope;
  }

  function loadModule(file, globalName) {
    const scope = ensureWindow();
    if (scope[globalName] && (scope[globalName].CODON_USAGE || scope[globalName].CODON_TABLES)) {
      return scope[globalName];
    }
    if (typeof require === 'function') {
      try { require('./' + file); } catch (_) { /* classic browser script */ }
    }
    return scope[globalName] || null;
  }

  function published() {
    if (publishedCache !== undefined) return publishedCache;
    const multi = loadModule('bio-multicursor-engine.js', 'BioMultiCursor');
    if (multi && multi.CODON_USAGE && multi.CODON_TABLE) {
      const genetic = {};
      Object.entries(multi.CODON_TABLE).forEach(([codon, info]) => {
        genetic[codon] = info.aa1;
      });
      publishedCache = {
        source: 'bio-multicursor-engine.js CODON_USAGE',
        tables: multi.CODON_USAGE,
        genetic,
      };
      return publishedCache;
    }
    const real = loadModule('real-algorithms.js', 'RealAlgorithms');
    if (real && real.CODON_TABLES && real.GENETIC_CODE) {
      publishedCache = {
        source: 'real-algorithms.js CODON_TABLES',
        tables: real.CODON_TABLES,
        genetic: real.GENETIC_CODE,
      };
      return publishedCache;
    }
    publishedCache = null;
    return null;
  }

  function norm(token) {
    return String(token || '')
      .toLowerCase()
      .replace(/["']/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
  }

  function resolveKey(token, keys) {
    const present = new Set(keys);
    const raw = String(token || '').trim();
    if (present.has(raw)) return raw;
    const folded = norm(raw);
    if (present.has(folded)) return folded;
    const insensitive = keys.find((key) => norm(key) === folded);
    if (insensitive) return insensitive;
    if (ALIASES[folded] && present.has(ALIASES[folded])) return ALIASES[folded];
    if (REAL_ALIASES[folded] && present.has(REAL_ALIASES[folded])) return REAL_ALIASES[folded];
    return null;
  }

  function tableKeys() {
    const data = published();
    return data ? Object.keys(data.tables) : [];
  }

  function resolveOrganism(token) {
    const key = resolveKey(token, tableKeys());
    return key ? { token: String(token).trim(), key } : null;
  }

  function families(genetic) {
    const grouped = {};
    Object.entries(genetic).forEach(([codon, aa]) => {
      if (!grouped[aa]) grouped[aa] = [];
      grouped[aa].push(codon);
    });
    return grouped;
  }

  function adaptiveness(table, genetic) {
    const weight = {};
    Object.entries(families(genetic)).forEach(([aa, codons]) => {
      if (aa === '*') return;
      const max = Math.max(...codons.map((codon) => Number(table[codon]) || 0));
      codons.forEach((codon) => {
        weight[codon] = max > 0 ? (Number(table[codon]) || 0) / max : 0;
      });
    });
    return weight;
  }

  function weightsFor(key) {
    const data = published();
    if (!data || !data.tables[key]) return null;
    return adaptiveness(data.tables[key], data.genetic);
  }

  function publishedFrequency(organism, codon) {
    const data = published();
    const resolved = resolveOrganism(organism);
    if (!data || !resolved) return null;
    const table = data.tables[resolved.key];
    const cleaned = String(codon || '').toUpperCase().replace(/U/g, 'T');
    if (!table || !Object.prototype.hasOwnProperty.call(table, cleaned)) return null;
    return table[cleaned];
  }

  function relativeAdaptiveness(organism, codon) {
    const resolved = resolveOrganism(organism);
    if (!resolved) return null;
    const weight = weightsFor(resolved.key);
    const cleaned = String(codon || '').toUpperCase().replace(/U/g, 'T');
    if (!weight || !Object.prototype.hasOwnProperty.call(weight, cleaned)) return null;
    return weight[cleaned];
  }

  function band(weight) {
    if (weight <= RARE_MAX) return 'rare';
    if (weight >= COMMON_MIN) return 'common';
    return 'mid';
  }

  function formatW(weight) {
    return weight.toFixed(2);
  }

  function closestCodon(codons, hostWeight, target) {
    let best = null;
    codons.forEach((codon) => {
      const weight = hostWeight[codon];
      const distance = Math.abs(weight - target);
      if (!best || distance < best.distance - 1e-12 || (Math.abs(distance - best.distance) <= 1e-12 && codon < best.codon)) {
        best = { codon, w: weight, distance };
      }
    });
    return best;
  }

  function cleanDna(sequence) {
    return String(sequence || '').toUpperCase().replace(/U/g, 'T').replace(/[^ACGT]/g, '');
  }

  function diagnostic(code, severity, message, line) {
    return { code, severity, message, line: line || null };
  }

  function evaluate(input) {
    const body = input || {};
    const line = body.line || null;
    const name = body.name || 'CDS';
    const originToken = body.origin;
    const hostToken = body.host;
    const data = published();
    if (!data) {
      return {
        ok: false,
        name,
        sites: [],
        diagnostics: [diagnostic(
          'W-HARMON-TABLE',
          'warning',
          'W-HARMON-TABLE: the published codon tables could not be loaded from bio-multicursor-engine.js or real-algorithms.js. No table was added.',
          line,
        )],
      };
    }
    const origin = resolveOrganism(originToken);
    const host = resolveOrganism(hostToken);
    if (!origin || !host) {
      const missing = !origin ? originToken : hostToken;
      const role = !origin ? 'origin' : 'host';
      return {
        ok: false,
        name,
        sites: [],
        diagnostics: [diagnostic(
          'W-HARMON-TABLE',
          'warning',
          `W-HARMON-TABLE: no published codon table for ${role} "${missing}". Tables on disk: ${tableKeys().join(', ')}. No table was added.`,
          line,
        )],
      };
    }
    const sequence = cleanDna(body.sequence);
    const diagnostics = [];
    if (sequence.length < 3) {
      diagnostics.push(diagnostic(
        'W-HARMON-CDS',
        'warning',
        `W-HARMON-CDS: ${name} has no CDS long enough to score.`,
        line,
      ));
      return { ok: false, name, origin, host, sites: [], diagnostics, tableSource: data.source };
    }
    if (sequence.length % 3 !== 0) {
      diagnostics.push(diagnostic(
        'W-HARMON-FRAME',
        'warning',
        `W-HARMON-FRAME: ${name} length ${sequence.length} is not a multiple of 3. The last ${sequence.length % 3} base(s) were left unscored.`,
        line,
      ));
    }
    const originWeight = weightsFor(origin.key);
    const hostWeight = weightsFor(host.key);
    const grouped = families(data.genetic);
    const sites = [];
    const limit = sequence.length - (sequence.length % 3);
    for (let index = 0; index < limit; index += 3) {
      const codon = sequence.slice(index, index + 3);
      const aa = data.genetic[codon];
      const residue = index / 3 + 1;
      if (!aa) {
        sites.push({ residue, codon, aa: 'X', kind: 'invalid' });
        continue;
      }
      if (aa === '*') {
        sites.push({ residue, codon, aa: '*', kind: 'stop' });
        continue;
      }
      const synonyms = grouped[aa] || [];
      if (synonyms.length < 2) {
        sites.push({ residue, codon, aa, kind: 'invariant', wOrigin: originWeight[codon], wHost: hostWeight[codon] });
        continue;
      }
      const wOrigin = originWeight[codon];
      const wHost = hostWeight[codon];
      const originBand = band(wOrigin);
      const hostBand = band(wHost);
      let kind = 'conserved';
      if (originBand === 'rare' && hostBand === 'common') kind = 'lost';
      else if (originBand === 'common' && hostBand === 'rare') kind = 'new';
      const suggestion = closestCodon(synonyms, hostWeight, wOrigin);
      sites.push({
        residue,
        codon,
        aa,
        aa3: AA3[aa] || aa,
        kind,
        originBand,
        hostBand,
        wOrigin,
        wHost,
        suggestion,
      });
    }
    const lost = sites.filter((site) => site.kind === 'lost');
    const created = sites.filter((site) => site.kind === 'new');
    const rareKept = sites.filter((site) => site.kind === 'conserved' && site.originBand === 'rare' && site.hostBand === 'rare');
    const invalid = sites.filter((site) => site.kind === 'invalid');
    if (invalid.length) {
      diagnostics.push(diagnostic(
        'W-HARMON-BASE',
        'warning',
        `W-HARMON-BASE: ${name} has ${invalid.length} codon(s) outside the published genetic code. Those positions were not scored.`,
        line,
      ));
    }

    function suggestionHint(site) {
      const sug = site.suggestion;
      if (!sug) return 'The CDS was not rewritten.';
      const sugBand = band(sug.w);
      const where = sugBand === 'rare'
        ? `in the rare class (w=${sug.w.toFixed(3)})`
        : sugBand === 'common'
          ? `in the common class (w=${sug.w.toFixed(3)})`
          : `between the rare and common cutoffs (w=${sug.w.toFixed(3)})`;
      const gap = sugBand === site.originBand ? '' : ` It is not in the ${site.originBand} class.`;
      const which = sug.codon === site.codon
        ? `This codon is already the closest ${host.token} synonym by relative adaptiveness, ${where}.`
        : `The closest ${host.token} synonym by relative adaptiveness is ${sug.codon}, ${where}.`;
      return `${which}${gap} The CDS was not rewritten.`;
    }

    function pauseMessage(site, kind) {
      const aa = site.aa3 || site.aa;
      const hint = suggestionHint(site);
      if (kind === 'lost') {
        return `W-HARMON-LOST: ${name} residue ${site.residue} ${aa} ${site.codon} is rare in ${origin.token} (w=${formatW(site.wOrigin)}) and common in ${host.token} (w=${formatW(site.wHost)}). The source pause is absent in the host. ${hint}`;
      }
      return `W-HARMON-NEW: ${name} residue ${site.residue} ${aa} ${site.codon} is common in ${origin.token} (w=${formatW(site.wOrigin)}) and rare in ${host.token} (w=${formatW(site.wHost)}). The host adds a pause the source does not have. ${hint}`;
    }

    lost.forEach((site) => {
      diagnostics.push(diagnostic('W-HARMON-LOST', 'warning', pauseMessage(site, 'lost'), line));
    });
    created.forEach((site) => {
      diagnostics.push(diagnostic('W-HARMON-NEW', 'warning', pauseMessage(site, 'new'), line));
    });

    const scored = sites.filter((site) => site.kind === 'lost' || site.kind === 'new' || site.kind === 'conserved').length;
    let summary;
    if (origin.key === host.key) {
      summary = `HARMON: ${name} ${origin.token} and ${host.token} use the published table ${origin.key}. The rarity profile is that same table: ${scored} codons, 0 lost pauses, 0 new pauses. The CDS was not rewritten.`;
    } else if (lost.length === 0 && created.length === 0) {
      summary = `HARMON: ${name} ${origin.token} → ${host.token}: ${scored} codons, 0 lost pauses, 0 new pauses, ${rareKept.length} rare codons kept. The rarity profile is conserved. The CDS was not rewritten.`;
    } else {
      summary = `HARMON: ${name} ${origin.token} → ${host.token}: ${lost.length} lost pauses, ${created.length} new pauses, ${rareKept.length} rare codons kept. The CDS was not rewritten.`;
    }
    diagnostics.push(diagnostic('HARMON', 'info', summary, line));
    return {
      ok: lost.length === 0 && created.length === 0 && invalid.length === 0,
      name,
      origin,
      host,
      sequence,
      sites,
      lost: lost.length,
      created: created.length,
      rareKept: rareKept.length,
      summary,
      diagnostics,
      tableSource: data.source,
    };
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

  const BLOCK_ROLE = {
    gene: 'cds',
    cds: 'cds',
    promoter: 'noncoding',
    rbs: 'noncoding',
    terminator: 'noncoding',
    origin: 'noncoding',
    ori: 'noncoding',
    spacer: 'noncoding',
    grna: 'noncoding',
    operator: 'noncoding',
    insulator: 'noncoding',
    primer: 'noncoding',
    scar: 'noncoding',
    protein: 'noncoding',
  };
  const STOP_CODONS = { TAA: true, TAG: true, TGA: true };

  function frameIsCoding(dna) {
    const seq = cleanDna(dna);
    if (seq.length < 3 || seq.length % 3 !== 0) return false;
    if (seq.slice(0, 3) !== 'ATG') return false;
    for (let i = 0; i < seq.length; i += 3) {
      if (STOP_CODONS[seq.slice(i, i + 3)] && i + 3 !== seq.length) return false;
    }
    return true;
  }

  function maskQuotes(line) {
    return line.replace(/"(?:[^"\\]|\\.)*"/g, (literal) => '"' + ' '.repeat(Math.max(0, literal.length - 2)) + '"');
  }

  function walkBraces(masked, stack, until) {
    let pending = null;
    const limit = until == null ? masked.length : until;
    for (let i = 0; i < limit; i += 1) {
      const ch = masked[i];
      if (/[A-Za-z_]/.test(ch)) {
        let j = i + 1;
        while (j < limit && /\w/.test(masked[j])) j += 1;
        const word = masked.slice(i, j).toLowerCase();
        if (Object.prototype.hasOwnProperty.call(BLOCK_ROLE, word)) pending = BLOCK_ROLE[word];
        i = j - 1;
        continue;
      }
      if (ch === '{') {
        stack.push(pending || 'other');
        pending = null;
      } else if (ch === '}') {
        stack.pop();
        pending = null;
      }
    }
    return stack;
  }

  function chooseDecl(decls, line) {
    if (!decls.length) return null;
    if (decls.length === 1) return decls[0];
    let before = null;
    let after = null;
    decls.forEach((decl) => {
      if (decl.line <= line) before = decl;
      else if (!after) after = decl;
    });
    return before || after;
  }

  function evaluateSource(text) {
    const source = uncomment(text);
    const lines = source.split('\n');
    const origins = [];
    const hosts = [];
    const literals = [];
    const stack = [];
    const originRe = /^(origin_organism|source_organism|native_organism|codon_origin)\s*:\s*(.+)$/i;
    const hostRe = /^(organism|host|codon_host)\s*:\s*(.+)$/i;
    const sequenceRe = /\b(sequence|cds)(?:\s+([A-Za-z_][\w]*))?\s*[:=]\s*"([ACGTUacgtu]+)"/i;
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      const masked = maskQuotes(line);
      const seqAt = masked.search(/\b(?:sequence|cds)\b/i);
      const cut = seqAt >= 0 ? seqAt : masked.length;
      walkBraces(masked, stack, cut);
      const role = stack.length ? stack[stack.length - 1] : null;
      if (cut < masked.length) walkBraces(masked.slice(cut), stack, null);
      const originMatch = trimmed.match(originRe);
      if (originMatch) {
        origins.push({ token: cleanToken(originMatch[2]), line: index + 1 });
        return;
      }
      const hostMatch = trimmed.match(hostRe);
      if (hostMatch) {
        hosts.push({ token: cleanToken(hostMatch[2]), line: index + 1 });
        return;
      }
      const sequenced = trimmed.match(sequenceRe);
      if (!sequenced) return;
      literals.push({
        keyword: sequenced[1].toLowerCase(),
        name: sequenced[2] || 'CDS',
        sequence: sequenced[3],
        line: index + 1,
        role,
      });
    });
    const coding = literals.filter((row) => {
      if (row.role === 'noncoding') return false;
      if (row.role === 'cds' || row.keyword === 'cds') return true;
      return frameIsCoding(row.sequence);
    });
    if (!origins.length) return { cds: [], diagnostics: [] };
    if (!coding.length) {
      if (literals.length) return { cds: [], diagnostics: [] };
      const line = origins[0].line;
      if (!hosts.length) {
        return {
          cds: [],
          diagnostics: [diagnostic(
            'W-HARMON-HOST',
            'warning',
            `W-HARMON-HOST: origin organism ${origins[0].token} is set and the host organism is not. Declare organism: or host:.`,
            line,
          )],
        };
      }
      return {
        cds: [],
        diagnostics: [diagnostic(
          'W-HARMON-CDS',
          'warning',
          `W-HARMON-CDS: origin ${origins[0].token} and host ${hosts[hosts.length - 1].token} are set and no CDS sequence was found.`,
          line,
        )],
      };
    }
    const cds = [];
    const diagnostics = [];
    coding.forEach((row) => {
      const origin = chooseDecl(origins, row.line);
      const host = chooseDecl(hosts, row.line);
      if (!origin || !host) {
        const code = origin ? 'W-HARMON-HOST' : 'W-HARMON-TABLE';
        const message = origin
          ? `W-HARMON-HOST: ${row.name} has origin ${origin.token} and no host. Declare organism: or host:.`
          : `W-HARMON-TABLE: ${row.name} has no origin organism on this CDS.`;
        diagnostics.push(diagnostic(code, 'warning', message, row.line));
        return;
      }
      const result = evaluate({
        sequence: row.sequence,
        origin: origin.token,
        host: host.token,
        line: row.line,
        name: row.name,
      });
      cds.push(result);
      diagnostics.push(...result.diagnostics);
    });
    return { cds, diagnostics };
  }

  return {
    RARE_MAX,
    COMMON_MIN,
    evaluate,
    evaluateSource,
    relativeAdaptiveness,
    publishedFrequency,
    resolveOrganism,
    tableSource() {
      const data = published();
      return data ? data.source : null;
    },
  };
});
