/* Homology-arm audit for homologous recombination.
   A knock-in, an HDR donor or a λ-Red cassette fails on the bench
   when a homology arm is shorter than the host can use, the two
   arms are strongly unequal, local GC or a homopolymer stalls
   synthesis or pairing, an exact microhomology at a junction or
   between the two arms favours MMEJ/SSA deletion of the cargo, a
   letter is not DNA, or a declared donor does not start with the
   left arm and end with the right arm. Rule 1 scores global GC of
   any quoted DNA literal. Rule 3 scores Gibson overlap Tm. Rule 30
   scores a CRISPR spacer. Rule 32 scores a PCR primer pair. Rule 34
   scores manufacturability of a synthesis block. This module audits
   homology arms written inside a homology, hdr, knockin, or
   recombineering block. It does not rewrite sequences.

   Arms are read only inside a homology, hdr, knockin, or
   recombineering block, named or not:
   - left: `left:`, `left_arm:`, `ha_left:`, `arm_5:`
   - right: `right:`, `right_arm:`, `ha_right:`, `arm_3:`
   Optional fields: `cargo:` / `insert:`, `donor:`, `host:` /
   `organism:` / `codon_host:`, `format:` / `donor_format:` /
   `template_type:`.
   A gene, cds line, promoter, part line, or a file-level
   `sequence name = "..."` is not an HDR donor. A line
   `homology: name` with no block is not one either. Comments are
   blanked first. The opening brace may sit on the next line, with a
   blank line or a // or slash-star comment between the header and
   the brace, and an arm may sit on the brace line. The literal is
   read as written. A value may be quoted or bare, or it may name a
   `sequence name = "..."` declared in the same file. The catalog is
   resolved FIRST; only afterwards is a value treated as empty or
   only separators (`"+"`, `","`, `"|"`, spaces). A field whose
   resolved value is empty does not open the rule. Host and organism
   tokens are accent-folded with normalize('NFD') before they are
   classified, so `mamífero`, `levadura`, `bacteria`, `e. coli` and
   `planta` are accepted.

   Primary literature, not vendor rule sheets:
   - Datsenko KA, Wanner BL. 2000. PNAS 97(12):6640-6645.
     doi:10.1073/pnas.120163297. One-step inactivation of chromosomal
     genes in Escherichia coli K-12 using PCR products. λ-Red
     recombineering with short homology extensions on the primers.
   - Ran FA, Hsu PD, Wright J, Agarwala V, Scott DA, Zhang F. 2013.
     Nature Protocols 8(11):2281-2308. doi:10.1038/nprot.2013.143.
     Genome engineering using the CRISPR-Cas9 system. HDR donor
     design, including plasmid donors with longer arms and ssODN
     donors with shorter arms.
   - Richardson CD, Ray GJ, DeWitt MA, Curie GL, Corn JE. 2016.
     Nature Biotechnology 34(3):339-344. doi:10.1038/nbt.3481.
     Enhancing homology-directed genome editing by catalytically
     active and inactive CRISPR-Cas9 using asymmetric donor DNA.
   - Zhang JP, Li XL, Li GH, Chen W, Arakaki C, Botimer GD, Baylink
     D, Zhang L, Wen W, Fu YW, Xu J, Chun N, Yuan W, Cheng T,
     Zhang XB. 2017. Genome Biology 18:35.
     doi:10.1186/s13059-017-1164-8. Efficient precise knockin with
     a double cut HDR donor after CRISPR/Cas9-mediated cleavage.
   - Bae S, Kweon J, Kim HS, Kim JS. 2014. Nature Methods
     11(7):705-706. doi:10.1038/nmeth.3015. Microhomology-based
     choice of Cas9 nuclease target sites. Microhomology that
     favours MMEJ rather than HDR.

   Heuristics this file declares, because those papers do not print
   the integer as a single laboratory cutoff:
   - Bacteria / λ-Red recombineering, and yeast S. cerevisiae:
     recommended arm ≥ 40–50 nt. The warning floor is 40 nt. 40 does
     not warn. 39 does.
   - Mammals / plants with a dsDNA donor: recommended ≥ 300–500 nt.
     The warning floor is 300 nt. 300 does not warn. 299 does.
   - ssODN, when `format:` / `donor_format:` / `template_type:`
     declares a short single-stranded donor: floor 30 nt.
   - Default when no host is declared: 40 nt, the bacterial/yeast
     floor. I-HDR names that default and recalls that mammalian or
     plant dsDNA typically needs ≥ 300 nt.
   - Asymmetry max(L, R) / min(L, R), rounded to 2 decimals, over
     2.00 is W-HDR-ASYM. 2.00 does not warn.
   - A sliding window of 50 nt, or the global GC of an arm, whose
     percent rounded to 1 decimal is under 25.0 or over 75.0 is
     W-HDR-GC. 25.0 and 75.0 do not warn. An arm shorter than 50 nt
     is scored only on global GC.
   - An A/T run of 10 nt or more, or a G/C run of 6 nt or more, is
     W-HDR-HOMOPOLY. 9 A/T and 5 G/C do not warn.
   - An exact overlap or direct identity of 12 nt or more at a
     left–cargo, cargo–right, or (when no cargo is declared)
     left–right junction is W-HDR-JUNCTION. 11 nt does not warn.
   - An exact shared stretch of 12 nt or more between the two arms
     is W-HDR-SELF-HOMOL. 11 nt does not warn.

   Every numeric gate compares the ROUNDED value with the limit
   (`if (rounded > LIMITE)` or `if (rounded < LIMITE)`), so an
   IEEE-754 residue cannot warn and then print the threshold.

   Scientific honesty: this is a purely local audit of the sequences
   declared in the file. There is no alignment against a reference
   genome, no CRISPR cut-efficiency prediction, and no model of
   cellular repair. No network. No sequence is rewritten. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioHomologyArm = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_BACTERIA = 40;
  const MIN_YEAST = 40;
  const MIN_MAMMAL = 300;
  const MIN_PLANT = 300;
  const MIN_SSODN = 30;
  const MIN_DEFAULT = 40;
  const ASYM_MAX = 2.0;
  const GC_WINDOW = 50;
  const GC_MIN = 25.0;
  const GC_MAX = 75.0;
  const HOMOPOLYMER_AT = 10;
  const HOMOPOLYMER_GC = 6;
  const MICRO_MIN = 12;
  const SCAN_CAP = 4000;

  const DATSENKO = 'Datsenko KA, Wanner BL. 2000. PNAS 97(12):6640-6645. doi:10.1073/pnas.120163297: el recombineering λ-Red en E. coli usa extensiones de homología cortas en los cebadores.';
  const RAN = 'Ran FA, Hsu PD, Wright J, Agarwala V, Scott DA, Zhang F. 2013. Nat. Protoc. 8(11):2281-2308. doi:10.1038/nprot.2013.143: el diseño de donantes HDR distingue plásmidos de brazos largos y ssODN de brazos más cortos.';
  const RICHARDSON = 'Richardson CD, Ray GJ, DeWitt MA, Curie GL, Corn JE. 2016. Nat. Biotechnol. 34(3):339-344. doi:10.1038/nbt.3481: un donante de ADN asimétrico cambia el rendimiento de la edición HDR.';
  const ZHANG = 'Zhang JP, Li XL, Li GH, Chen W, Arakaki C, Botimer GD, Baylink D, Zhang L, Wen W, Fu YW, Xu J, Chun N, Yuan W, Cheng T, Zhang XB. 2017. Genome Biol. 18:35. doi:10.1186/s13059-017-1164-8: un knock-in preciso con donante de doble corte depende de brazos de homología suficientes.';
  const BAE = 'Bae S, Kweon J, Kim HS, Kim JS. 2014. Nat. Methods 11(7):705-706. doi:10.1038/nmeth.3015: una microhomología local favorece MMEJ frente a HDR.';
  const HEURISTIC = 'Es heurístico: suelo de 40 nt en bacteria, levadura y sin huésped (recomendado 40–50 nt); 300 nt en mamífero o planta con donante dsDNA (recomendado 300–500 nt); 30 nt si el formato declarado es ssODN; asimetría max/min redondeada a 2 decimales > 2,00 (2,00 no avisa); GC de ventana de 50 nt o GC global fuera de 25,0–75,0% tras redondear a 1 decimal (25,0 y 75,0 no avisan); homopolímero A/T ≥ 10 nt o G/C ≥ 6 nt; microhomología exacta ≥ 12 nt en junta o entre brazos. Esos enteros no los imprimen Datsenko & Wanner 2000, Ran 2013, Richardson 2016, Zhang 2017 ni Bae 2014 como umbral único. Cada corte compara el valor REDONDEADO con el límite.';
  const LIMIT = 'Auditoría puramente local sobre las secuencias declaradas: sin alineamiento contra genoma de referencia, sin predicción de eficiencia de corte CRISPR ni de reparación celular. Sin red. No reescribe la secuencia.';

  const CITE = {
    datsenko: DATSENKO,
    ran: RAN,
    richardson: RICHARDSON,
    zhang: ZHANG,
    bae: BAE,
    heuristic: HEURISTIC,
    limit: LIMIT,
  };

  const LEFT_KEYS = {
    left: true,
    left_arm: true,
    ha_left: true,
    arm_5: true,
  };

  const RIGHT_KEYS = {
    right: true,
    right_arm: true,
    ha_right: true,
    arm_3: true,
  };

  const CARGO_KEYS = {
    cargo: true,
    insert: true,
  };

  const DONOR_KEYS = {
    donor: true,
  };

  const HOST_KEYS = {
    host: true,
    organism: true,
    codon_host: true,
  };

  const FORMAT_KEYS = {
    format: true,
    donor_format: true,
    template_type: true,
  };

  const FIELD_KEYS = {
    left: true,
    left_arm: true,
    ha_left: true,
    arm_5: true,
    right: true,
    right_arm: true,
    ha_right: true,
    arm_3: true,
    cargo: true,
    insert: true,
    donor: true,
    host: true,
    organism: true,
    codon_host: true,
    format: true,
    donor_format: true,
    template_type: true,
  };

  function emptyReport() {
    return { designs: [], diagnostics: [] };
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

  function foldHost(token) {
    return String(token || '')
      .replace(/[αΑ]/g, 'a')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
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
    return String(raw || '').replace(/[|+\s,;]+/g, '');
  }

  function compactSeq(raw) {
    return String(raw || '').replace(/\s+/g, '').toUpperCase();
  }

  function round1(value) {
    return Math.round(Number(value) * 10) / 10;
  }

  function round2(value) {
    return Math.round(Number(value) * 100) / 100;
  }

  function format1(value) {
    const rounded = round1(value);
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded)).replace('.', ',');
    return rounded.toFixed(1).replace('.', ',');
  }

  function format2(value) {
    const rounded = round2(value);
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded)).replace('.', ',');
    return rounded.toFixed(2).replace('.', ',');
  }

  function catalogOf(source) {
    const map = new Map();
    const named = /^\s*sequence\s+([A-Za-z_][\w]*)\s*=\s*(["'])([^"']*)\2/gim;
    let match;
    while ((match = named.exec(source))) {
      map.set(match[1], match[3]);
    }
    return map;
  }

  function lookupSequence(token, catalog) {
    if (!catalog || !token) return null;
    if (catalog.has(token)) return catalog.get(token);
    const folded = String(token).toLowerCase();
    const names = Array.from(catalog.keys());
    for (let i = 0; i < names.length; i += 1) {
      if (names[i].toLowerCase() === folded) return catalog.get(names[i]);
    }
    return null;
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
      const assign = body[i];
      if ((assign !== ':' && assign !== '=') || !FIELD_KEYS[key]) {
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
      while (i < body.length && body[i] !== '\n' && body[i] !== ',' && body[i] !== ';' && body[i] !== '}' && body[i] !== '{') i += 1;
      const raw = body.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      const local = body.slice(bareAt, i).indexOf(raw);
      fields.push({ key: key, raw: raw, offset: bareAt + (local < 0 ? 0 : local) });
    }
    return fields;
  }

  function resolveLiteral(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const ref = named != null ? token : '';
    if (!declaredContent(source)) {
      return { raw: token, dna: '', empty: true, bad: [], ref: ref, compact: '' };
    }
    const compact = compactSeq(source).replace(/U/g, 'T');
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (!/[ACGT]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    const dna = bad.length ? '' : compact;
    return { raw: token, dna: dna, empty: false, bad: bad, ref: ref, compact: compact };
  }

  function gcCount(dna) {
    let n = 0;
    for (let i = 0; i < dna.length; i += 1) {
      const ch = dna.charAt(i);
      if (ch === 'G' || ch === 'C') n += 1;
    }
    return n;
  }

  function gcPercent(dna) {
    if (!dna.length) return 0;
    return (gcCount(dna) / dna.length) * 100;
  }

  function scanHomopolymers(dna) {
    const hits = [];
    let i = 0;
    while (i < dna.length) {
      const base = dna.charAt(i);
      let j = i + 1;
      while (j < dna.length && dna.charAt(j) === base) j += 1;
      const run = j - i;
      const limit = (base === 'A' || base === 'T') ? HOMOPOLYMER_AT : HOMOPOLYMER_GC;
      if (run >= limit) hits.push({ base: base, run: run, pos: i + 1, limit: limit });
      i = j;
    }
    return hits;
  }

  function scanWindowsGc(dna) {
    const hits = [];
    if (dna.length < GC_WINDOW) return hits;
    for (let i = 0; i + GC_WINDOW <= dna.length; i += 1) {
      const pct = gcPercent(dna.slice(i, i + GC_WINDOW));
      const rounded = round1(pct);
      if (rounded < GC_MIN || rounded > GC_MAX) {
        hits.push({ pos: i + 1, pct: pct, rounded: rounded });
      }
    }
    return hits;
  }

  function isSsodn(format) {
    const t = foldHost(format).toLowerCase().replace(/[_-]+/g, ' ');
    return /\bssodn\b|\bss odn\b|\bss oligo|\bsingle strand|\bssdna\b|\bss dna\b/.test(t);
  }

  function hostClass(host, kind) {
    if (kind === 'recombineering') return 'bacteria';
    const t = foldHost(host).toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return 'default';
    if (/\b(bacteria|bacterias|e coli|escherichia|bacillus|pseudomonas|salmonella|vibrio|lactococcus|corynebacterium|streptomyces)\b/.test(t)) {
      return 'bacteria';
    }
    if (/\b(levadura|levaduras|yeast|yeasts|cerevisiae|pastoris|saccharomyces|pichia|komagataella)\b/.test(t)) {
      return 'yeast';
    }
    if (/\b(mamifero|mamiferos|mammal|mammals|mammalian|human|humans|humano|humanos|mouse|raton|cho|hek|hek293[a-z0-9]*|hela|u2os|a549|jurkat|mcf ?7|huh7|k562|homo sapiens|mus musculus)\b/.test(t)) {
      return 'mammal';
    }
    if (/\b(planta|plantas|plant|plants|arabidopsis|nicotiana|thaliana|benthamiana)\b/.test(t)) {
      return 'plant';
    }
    return 'default';
  }

  function minArmLength(klass, ssodn) {
    if (ssodn) return MIN_SSODN;
    if (klass === 'mammal') return MIN_MAMMAL;
    if (klass === 'plant') return MIN_PLANT;
    if (klass === 'yeast') return MIN_YEAST;
    if (klass === 'bacteria') return MIN_BACTERIA;
    return MIN_DEFAULT;
  }

  function recommendedRange(klass, ssodn) {
    if (ssodn) return '30–60 nt (ssODN)';
    if (klass === 'mammal' || klass === 'plant') return '300–500 nt (dsDNA)';
    if (klass === 'yeast') return '40–50 nt';
    if (klass === 'bacteria') return '40–50 nt';
    return '40–50 nt (suelo por defecto; mamífero o planta con dsDNA suelen pedir ≥ 300 nt)';
  }

  function longestShared(a, b) {
    const left = String(a || '').slice(0, SCAN_CAP);
    const right = String(b || '').slice(0, SCAN_CAP);
    if (left.length < MICRO_MIN || right.length < MICRO_MIN) return null;
    let best = null;
    for (let i = 0; i + MICRO_MIN <= left.length; i += 1) {
      const seed = left.slice(i, i + MICRO_MIN);
      let from = 0;
      while (from + MICRO_MIN <= right.length) {
        const at = right.indexOf(seed, from);
        if (at < 0) break;
        let len = MICRO_MIN;
        while (i + len < left.length && at + len < right.length && left.charAt(i + len) === right.charAt(at + len)) {
          len += 1;
        }
        if (!best || len > best.length) {
          best = { length: len, seq: left.slice(i, i + len), leftAt: i + 1, rightAt: at + 1 };
        }
        from = at + 1;
      }
    }
    return best;
  }

  function junctionHit(upstream, downstream) {
    const a = String(upstream || '');
    const b = String(downstream || '');
    if (a.length < MICRO_MIN || b.length < MICRO_MIN) return null;
    const max = Math.min(a.length, b.length, SCAN_CAP);
    for (let n = max; n >= MICRO_MIN; n -= 1) {
      if (a.slice(-n) === b.slice(0, n)) {
        return { length: n, seq: a.slice(-n), kind: 'solape' };
      }
    }
    function extendIdentity(aStart, bStart) {
      let left = 0;
      let right = 0;
      while (
        aStart - left - 1 >= 0
        && bStart - left - 1 >= 0
        && a.charAt(aStart - left - 1) === b.charAt(bStart - left - 1)
      ) left += 1;
      while (
        aStart + MICRO_MIN + right < a.length
        && bStart + MICRO_MIN + right < b.length
        && a.charAt(aStart + MICRO_MIN + right) === b.charAt(bStart + MICRO_MIN + right)
      ) right += 1;
      const start = aStart - left;
      const length = MICRO_MIN + left + right;
      return { length: length, seq: a.slice(start, start + length), kind: 'identidad directa' };
    }
    let best = null;
    const tail = a.slice(-MICRO_MIN);
    let from = 0;
    while (from + MICRO_MIN <= b.length) {
      const at = b.indexOf(tail, from);
      if (at < 0) break;
      const hit = extendIdentity(a.length - MICRO_MIN, at);
      if (!best || hit.length > best.length) best = hit;
      from = at + 1;
    }
    const head = b.slice(0, MICRO_MIN);
    from = 0;
    while (from + MICRO_MIN <= a.length) {
      const at = a.indexOf(head, from);
      if (at < 0) break;
      const hit = extendIdentity(at, 0);
      if (!best || hit.length > best.length) best = hit;
      from = at + 1;
    }
    return best;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(homology|hdr|knockin|recombineering)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      let host = '';
      let format = '';
      let left = null;
      let right = null;
      let cargo = null;
      let donor = null;
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !host) {
          host = foldHost(cleanToken(field.raw));
          return;
        }
        if (FORMAT_KEYS[field.key] && !format) {
          format = foldHost(cleanToken(field.raw));
          return;
        }
        if (LEFT_KEYS[field.key] && !left) {
          const resolved = resolveLiteral(field.raw, catalog);
          if (resolved.empty) return;
          left = {
            key: field.key,
            raw: field.raw,
            dna: resolved.dna,
            compact: resolved.compact || compactSeq(resolved.raw),
            bad: resolved.bad,
            ref: resolved.ref,
            line: lineOf(source, braceAt + field.offset),
          };
          return;
        }
        if (RIGHT_KEYS[field.key] && !right) {
          const resolved = resolveLiteral(field.raw, catalog);
          if (resolved.empty) return;
          right = {
            key: field.key,
            raw: field.raw,
            dna: resolved.dna,
            compact: resolved.compact || compactSeq(resolved.raw),
            bad: resolved.bad,
            ref: resolved.ref,
            line: lineOf(source, braceAt + field.offset),
          };
          return;
        }
        if (CARGO_KEYS[field.key] && !cargo) {
          const resolved = resolveLiteral(field.raw, catalog);
          if (resolved.empty) return;
          cargo = {
            key: field.key,
            raw: field.raw,
            dna: resolved.dna,
            compact: resolved.compact || compactSeq(resolved.raw),
            bad: resolved.bad,
            ref: resolved.ref,
            line: lineOf(source, braceAt + field.offset),
          };
          return;
        }
        if (DONOR_KEYS[field.key] && !donor) {
          const resolved = resolveLiteral(field.raw, catalog);
          if (resolved.empty) return;
          donor = {
            key: field.key,
            raw: field.raw,
            dna: resolved.dna,
            compact: resolved.compact || compactSeq(resolved.raw),
            bad: resolved.bad,
            ref: resolved.ref,
            line: lineOf(source, braceAt + field.offset),
          };
        }
      });
      if (!left && !right) continue;
      designs.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        host: host,
        format: format,
        left: left,
        right: right,
        cargo: cargo,
        donor: donor,
      });
    }
    return { designs: designs };
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
    }, extra || {});
  }

  function designWhere(design) {
    const name = design.name ? '«' + design.name + '»' : 'sin nombre';
    return 'el bloque ' + design.kind + ' ' + name + ' (línea ' + design.line + ')';
  }

  function armWhere(arm) {
    const ref = arm.ref ? ' → ' + arm.ref : '';
    return arm.key + ': ' + (arm.raw.length > 24 ? arm.raw.slice(0, 24) + '…' : arm.raw) + ref + ' (línea ' + arm.line + ')';
  }

  function armSide(arm, design) {
    if (design.left === arm) return 'izquierdo';
    if (design.right === arm) return 'derecho';
    return arm.key;
  }

  function scoreArm(arm, design, klass, ssodn, floor) {
    const out = [];
    if (!arm) return out;
    if (arm.bad && arm.bad.length) {
      out.push(diagnostic(
        'W-HDR-CHARS',
        'warning',
        'W-HDR-CHARS: ' + armWhere(arm) + ' de ' + designWhere(design) + ' contiene caracteres fuera de A/C/G/T/U (' + arm.bad.join(', ') + '). No se inventa longitud, GC ni microhomología sobre bases ambiguas. ' + LIMIT,
        arm.line,
      ));
      return out;
    }
    const dna = arm.dna;
    if (!dna) return out;
    const side = armSide(arm, design);

    if (dna.length < floor) {
      out.push(diagnostic(
        'W-HDR-SHORT',
        'warning',
        'W-HDR-SHORT: el brazo ' + side + ' de ' + designWhere(design) + ' mide ' + dna.length + ' nt, por debajo del suelo de ' + floor + ' nt (' + recommendedRange(klass, ssodn) + '). ' + DATSENKO + ' ' + RAN + ' ' + HEURISTIC,
        arm.line,
        { length: dna.length, floor: floor, hostClass: klass },
      ));
    }

    const globalPct = gcPercent(dna);
    const globalRounded = round1(globalPct);
    const windows = scanWindowsGc(dna);
    if (globalRounded < GC_MIN || globalRounded > GC_MAX || windows.length) {
      const win = windows[0];
      const detail = win
        ? 'la ventana de ' + GC_WINDOW + ' nt en la posición ' + win.pos + ' tiene GC ' + format1(win.rounded) + '%'
        : 'el GC global es ' + format1(globalRounded) + '%';
      out.push(diagnostic(
        'W-HDR-GC',
        'warning',
        'W-HDR-GC: el brazo ' + side + ' de ' + designWhere(design) + ': ' + detail + ' (GC global ' + format1(globalRounded) + '%). El rango declarado es 25,0–75,0% tras redondear a 1 decimal; 25,0 y 75,0 no avisan. ' + HEURISTIC,
        arm.line,
        { gc: globalRounded, window: win || null },
      ));
    }

    const homos = scanHomopolymers(dna);
    if (homos.length) {
      const hit = homos[0];
      out.push(diagnostic(
        'W-HDR-HOMOPOLY',
        'warning',
        'W-HDR-HOMOPOLY: el brazo ' + side + ' de ' + designWhere(design) + ' tiene un homopolímero ' + hit.base + '×' + hit.run + ' en la posición ' + hit.pos + ' (corte A/T ≥ ' + HOMOPOLYMER_AT + ', G/C ≥ ' + HOMOPOLYMER_GC + '). ' + HEURISTIC,
        arm.line,
        { homopolymer: hit },
      ));
    }
    return out;
  }

  function donorMatches(design) {
    const donor = design.donor && design.donor.dna;
    if (!donor) return true;
    const left = design.left && design.left.dna;
    const right = design.right && design.right.dna;
    const cargo = design.cargo && design.cargo.dna;
    if (left && right && donor.length < left.length + right.length) return false;
    const starts = !left || donor.indexOf(left) === 0;
    const ends = !right || (donor.length >= right.length && donor.slice(-right.length) === right);
    if (left && right && cargo) {
      if (starts && ends) {
        const inner = donor.slice(left.length, donor.length - right.length);
        if (inner.indexOf(cargo) >= 0) return true;
      }
      if (donor.indexOf(left + cargo + right) >= 0) return true;
      return false;
    }
    if (left && cargo && !right) {
      if (starts && donor.slice(left.length).indexOf(cargo) >= 0) return true;
      if (donor.indexOf(left + cargo) >= 0) return true;
      return false;
    }
    if (right && cargo && !left) {
      if (ends && donor.slice(0, donor.length - right.length).indexOf(cargo) >= 0) return true;
      if (donor.indexOf(cargo + right) >= 0) return true;
      return false;
    }
    if (starts && ends) return true;
    return false;
  }

  function problemsOf(design) {
    const out = [];
    const klass = hostClass(design.host, design.kind);
    const ssodn = isSsodn(design.format);
    const floor = minArmLength(klass, ssodn);

    scoreArm(design.left, design, klass, ssodn, floor).forEach(function (item) { out.push(item); });
    scoreArm(design.right, design, klass, ssodn, floor).forEach(function (item) { out.push(item); });

    if (design.cargo && design.cargo.bad && design.cargo.bad.length) {
      out.push(diagnostic(
        'W-HDR-CHARS',
        'warning',
        'W-HDR-CHARS: ' + armWhere(design.cargo) + ' de ' + designWhere(design) + ' contiene caracteres fuera de A/C/G/T/U (' + design.cargo.bad.join(', ') + '). ' + LIMIT,
        design.cargo.line,
      ));
    }
    if (design.donor && design.donor.bad && design.donor.bad.length) {
      out.push(diagnostic(
        'W-HDR-CHARS',
        'warning',
        'W-HDR-CHARS: ' + armWhere(design.donor) + ' de ' + designWhere(design) + ' contiene caracteres fuera de A/C/G/T/U (' + design.donor.bad.join(', ') + '). ' + LIMIT,
        design.donor.line,
      ));
    }

    const leftDna = design.left && design.left.dna;
    const rightDna = design.right && design.right.dna;
    const cargoDna = design.cargo && design.cargo.dna;

    if (leftDna && rightDna) {
      const hi = Math.max(leftDna.length, rightDna.length);
      const lo = Math.min(leftDna.length, rightDna.length);
      const ratio = lo ? hi / lo : 0;
      const rounded = round2(ratio);
      if (rounded > ASYM_MAX) {
        out.push(diagnostic(
          'W-HDR-ASYM',
          'warning',
          'W-HDR-ASYM: los brazos de ' + designWhere(design) + ' miden ' + leftDna.length + ' nt y ' + rightDna.length + ' nt; la razón max/min redondeada a 2 decimales es ' + format2(rounded) + ' (corte > 2,00; 2,00 no avisa). ' + RICHARDSON + ' ' + HEURISTIC,
          design.line,
          { ratio: rounded, left: leftDna.length, right: rightDna.length },
        ));
      }
    }

    const junctions = [];
    if (leftDna && cargoDna) junctions.push({ hit: junctionHit(leftDna, cargoDna), where: 'brazo izquierdo–cargo' });
    if (cargoDna && rightDna) junctions.push({ hit: junctionHit(cargoDna, rightDna), where: 'cargo–brazo derecho' });
    if (leftDna && rightDna && !cargoDna) junctions.push({ hit: junctionHit(leftDna, rightDna), where: 'brazo izquierdo–brazo derecho' });
    junctions.forEach(function (item) {
      if (!item.hit) return;
      out.push(diagnostic(
        'W-HDR-JUNCTION',
        'warning',
        'W-HDR-JUNCTION: ' + designWhere(design) + ' tiene ' + item.hit.kind + ' exacta de ' + item.hit.length + ' nt en la junta ' + item.where + ' (' + item.hit.seq + '; corte ≥ ' + MICRO_MIN + ' nt). Una microhomología en la junta favorece deleción del cargo por MMEJ/SSA. ' + BAE + ' ' + HEURISTIC,
        design.line,
        { junction: item.hit },
      ));
    });

    if (leftDna && rightDna) {
      const shared = longestShared(leftDna, rightDna);
      if (shared && shared.length >= MICRO_MIN) {
        out.push(diagnostic(
          'W-HDR-SELF-HOMOL',
          'warning',
          'W-HDR-SELF-HOMOL: los dos brazos de ' + designWhere(design) + ' comparten un tramo exacto de ' + shared.length + ' nt (' + shared.seq + '; posiciones ' + shared.leftAt + ' y ' + shared.rightAt + '; corte ≥ ' + MICRO_MIN + ' nt). Esa coincidencia favorece deleción del cargo por MMEJ/SSA. ' + BAE + ' ' + HEURISTIC,
          design.line,
          { shared: shared },
        ));
      }
    }

    if (design.donor && design.donor.dna && (leftDna || rightDna) && !donorMatches(design)) {
      out.push(diagnostic(
        'W-HDR-DONOR-MISMATCH',
        'warning',
        'W-HDR-DONOR-MISMATCH: el donante de ' + designWhere(design) + ' no comienza con el brazo izquierdo y termina con el brazo derecho' + (cargoDna ? ', ni contiene left+cargo+right' : '') + '. ' + RAN + ' ' + ZHANG + ' ' + LIMIT,
        design.donor.line,
      ));
    }

    const leftLen = leftDna ? leftDna.length : (design.left ? design.left.compact.length : 0);
    const rightLen = rightDna ? rightDna.length : (design.right ? design.right.compact.length : 0);
    let ratioNote = 'razón de asimetría: no aplicable (falta un brazo)';
    if (leftDna && rightDna) {
      const hi = Math.max(leftDna.length, rightDna.length);
      const lo = Math.min(leftDna.length, rightDna.length);
      ratioNote = 'razón de asimetría ' + format2(round2(lo ? hi / lo : 0));
    }
    const gcBits = [];
    if (leftDna) gcBits.push('GC izquierdo ' + format1(round1(gcPercent(leftDna))) + '%');
    if (rightDna) gcBits.push('GC derecho ' + format1(round1(gcPercent(rightDna))) + '%');
    const donorLen = design.donor && design.donor.dna ? design.donor.dna.length : 0;
    const donorNote = donorLen ? ' Longitud total del donante: ' + donorLen + ' nt.' : '';
    const hostNote = design.host
      ? ' Huésped declarado (plegado): ' + design.host + ' (clase ' + klass + ', suelo ' + floor + ' nt).'
      : ' Sin huésped declarado: se aplica el suelo por defecto de ' + floor + ' nt; un donante dsDNA de mamífero o planta suele pedir ≥ 300 nt.';
    const formatNote = ssodn ? ' Formato declarado: ssODN.' : '';
    out.push(diagnostic(
      'I-HDR',
      'info',
      'I-HDR: ' + designWhere(design) + '. Brazo izquierdo ' + leftLen + ' nt, brazo derecho ' + rightLen + ' nt, ' + ratioNote + '. ' + (gcBits.join(', ') || 'GC no evaluable') + '.' + donorNote + hostNote + formatNote + ' ' + LIMIT + ' ' + HEURISTIC + ' ' + DATSENKO + ' ' + RAN + ' ' + RICHARDSON + ' ' + ZHANG + ' ' + BAE,
      design.line,
      { left: leftLen, right: rightLen, hostClass: klass, floor: floor },
    ));
    return out;
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.designs.length) return emptyReport();
    const diagnostics = [];
    parsed.designs.forEach(function (design) {
      problemsOf(design).forEach(function (item) { diagnostics.push(item); });
    });
    return { designs: parsed.designs, diagnostics: diagnostics };
  }

  function hasDeclaredArm(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredArm: hasDeclaredArm,
    hostClass: hostClass,
    minArmLength: minArmLength,
    round1: round1,
    round2: round2,
    gcPercent: gcPercent,
    MIN_BACTERIA: MIN_BACTERIA,
    MIN_YEAST: MIN_YEAST,
    MIN_MAMMAL: MIN_MAMMAL,
    MIN_PLANT: MIN_PLANT,
    MIN_SSODN: MIN_SSODN,
    MIN_DEFAULT: MIN_DEFAULT,
    ASYM_MAX: ASYM_MAX,
    GC_WINDOW: GC_WINDOW,
    GC_MIN: GC_MIN,
    GC_MAX: GC_MAX,
    HOMOPOLYMER_AT: HOMOPOLYMER_AT,
    HOMOPOLYMER_GC: HOMOPOLYMER_GC,
    MICRO_MIN: MICRO_MIN,
    DATSENKO: DATSENKO,
    RAN: RAN,
    RICHARDSON: RICHARDSON,
    ZHANG: ZHANG,
    BAE: BAE,
    HEURISTIC: HEURISTIC,
    LIMIT: LIMIT,
    CITE: CITE,
  };
});
