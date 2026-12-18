/* Fusion-protein frame audit.
   A fusion fails on the bench when a segment shifts the reading frame,
   a stop sits before the end of the protein, a linker is too short or
   too hydrophobic or carries a free cysteine, an exact DNA repeat makes
   the linker a recombination and synthesis risk, or a 2A peptide is
   asked to skip on a bacterial ribosome. Rule 15 scores rare-codon
   pauses inside a CDS. Rules 18 and 19 score the σ70 spacer and the
   intrinsic terminator. Rule 29 scores the Shine-Dalgarno gap. Rule 30
   scores a CRISPR spacer. This module audits the segments written
   inside a fusion block. It does not rewrite them.

   Segments are read only inside a fusion block, named or not:
   - `part:`, `domain:`, `segment:`, `cds:`, `linker:`, `tag:`,
     `peptide2a:`, `2a:`
   A gene, cds line, promoter, or a file-level `sequence name = "..."`
   is not a fusion. A line `fusion: name` with no block is not one
   either. Comments are blanked first. The opening brace may sit on the
   next line, with a blank line or a // or slash-star comment between
   the header and the brace, and a segment may sit on the brace line.
   The literal is read as written. A value may be quoted or bare, with
   an optional `dna:` or `aa:` / `protein:` prefix, or it may name a
   `sequence name = "..."` declared in the same file.

   DNA is a `dna:` prefix, a resolved sequence name, or a string of only
   A/C/G/T/U at least 6 letters long on those segment keys when no
   `aa:` or `protein:` prefix is written. Amino acids are an `aa:` or
   `protein:` prefix, or a string of standard residues
   ACDEFGHIKLMNPQRSTVWY* that includes a letter outside A/C/G/T/U.
   A bare linker shorter than 6 letters and made only of A/C/G/T/U is
   read as amino acids: it is under the DNA length gate, and a 1 or 2
   residue linker is written that way. Any other pure A/C/G/T/U string
   shorter than 6 is incomplete DNA. P2A, T2A, E2A and F2A, and the
   motif D[A-Z]E[A-Z]NPGP, are 2A peptides. Host names are accent-folded
   before the bacterial and eukaryotic stems are tested. A Greek alpha
   in DH5α is folded to a so the stem dh5a matches.

   Primary measurements, not thresholds this file invented:
   - Chen X, Zaro JL, Shen WC. 2013. Advanced Drug Delivery Reviews
     65(10):1357-1369. doi:10.1016/j.addr.2012.09.039. Design, length and
     composition of flexible (GGGGS)n and rigid (EAAAK)n linkers in
     fusion proteins. The review does not print 3 residues, 50%, a
     cysteine ban, or 15 nt.
   - Donnelly MLL, Luke G, Mehrotra A, Li X, Hughes LE, Gani D, Ryan MD.
     2001. Journal of General Virology 82:1027-1041.
     doi:10.1099/0022-1317-82-5-1027. 2A peptides cause ribosomal
     skipping on eukaryotic 80S ribosomes.
   - Szymczak AL, Workman CJ, Wang Y, Vignali KM, Dilioglou S,
     Vanin EF, Vignali DAA. 2004. Nature Biotechnology 22:589-594.
     doi:10.1038/nbt957. The same 2A skip is used to co-express proteins
     in eukaryotic cells. It is not a function of the prokaryotic 70S
     ribosome.
   - The internal codon table is the standard code (NCBI tables 1 and
     11). TAA, TAG and TGA are stops. Table 11 also allows GTG and TTG
     as bacterial starts. Those two are not a hard warning when the
     bacterial host is written; the note is I-FUS. In every other case,
     including a eukaryotic host and a missing host, a first DNA segment
     that does not start with ATG is W-FUS-NO-START.

   Heuristics this file declares, because the papers do not print the
   integer:
   - A linker of fewer than 3 amino acids is W-FUS-SHORT-LINKER.
     3 is not a warning.
   - A linker whose fraction of I, L, V, F, W and M is over 50% is
     W-FUS-HYDROPHOBIC. 50% is not a warning.
   - A cysteine in a linker is W-FUS-CYS-LINKER. The letter C in DNA is
     not a cysteine; the codon is translated first.
   - An exact DNA subsequence of at least 15 nt that occurs twice,
     without the two copies sharing bases, inside one linker is
     W-FUS-LINK-REPEAT. The same peptide written with synonymous codons
     does not match. 15 is not in Chen et al. 2013.
   - A named 2A peptide or the motif above, in an explicit bacterial
     host, is W-FUS-2A-PROK. No host, or a eukaryotic host, does not
     get that warning.

   A bare P2A, T2A, E2A or F2A uses the canonical peptide only to count
   residues. That string is not a claim that the cell produces it.
   Stops are read inside each segment. A stop in a segment that is not
   the last, or a stop that is not the final codon or residue of the
   last segment, is W-FUS-INTERNAL-STOP. DNA whose length is not a
   multiple of 3 is W-FUS-FRAMESHIFT. A last DNA segment that does not
   end in TAA, TAG or TGA is W-FUS-NO-STOP.

   Scientific limit: this rule does not predict 3D folding, thermal
   stability, solubility, expression, or enzymatic activity. It audits,
   locally and deterministically, reading-frame continuity, stop
   codons, linker composition and repeats, and 2A host compatibility.
   No network. No sequence is rewritten. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioFusionFrame = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SEGMENT_KEYS = {
    part: true,
    domain: true,
    segment: true,
    cds: true,
    linker: true,
    tag: true,
    peptide2a: true,
    '2a': true,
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

  const PEPTIDE_2A = {
    P2A: 'ATNFSLLKQAGDVEENPGP',
    T2A: 'EGRGSLLTCGDVEENPGP',
    E2A: 'QCTNYALLKLAGDVESNPGP',
    F2A: 'VKQTLNFDLLKLAGDVESNPGP',
  };

  const HYDROPHOBIC = { I: true, L: true, V: true, F: true, W: true, M: true };
  const REPEAT_MIN = 15;

  const CHEN = 'Chen X, Zaro JL, Shen WC. 2013. Adv. Drug Deliv. Rev. 65(10):1357-1369. doi:10.1016/j.addr.2012.09.039: el diseño, la longitud y la composición de los enlazadores flexibles (GGGGS)n y rígidos (EAAAK)n. La revisión no imprime 3 residuos, ni el 50%, ni una prohibición de la cisteína, ni 15 nt.';
  const DONNELLY = 'Donnelly MLL, Luke G, Mehrotra A, Li X, Hughes LE, Gani D, Ryan MD. 2001. J. Gen. Virol. 82:1027-1041. doi:10.1099/0022-1317-82-5-1027: el péptido 2A provoca el salto del ribosoma 80S eucariota.';
  const SZYMCZAK = 'Szymczak AL, Workman CJ, Wang Y, Vignali KM, Dilioglou S, Vanin EF, Vignali DAA. 2004. Nat. Biotechnol. 22:589-594. doi:10.1038/nbt957: el mismo salto 2A se usa para coexpresar proteínas en células eucariotas. No es una función del ribosoma 70S procariota.';
  const HEURISTIC = 'Es heurístico: un enlazador de menos de 3 aa (3 no avisa); más del 50% de I, L, V, F, W o M (el 50% no avisa); una cisteína en el enlazador, leída en la proteína y no como la letra C del ADN; una subsecuencia exacta de al menos 15 nt repetida dos veces, sin que las dos copias compartan bases, dentro del mismo enlazador de ADN. Esos enteros no están en Chen et al. 2013. Un primer segmento de ADN que empieza por GTG o TTG no emite W-FUS-NO-START si el huésped bacteriano está escrito; la nota queda en I-FUS. Sin ese huésped, o con un huésped eucariota, sí se emite. Un péptido 2A solo emite W-FUS-2A-PROK con un huésped bacteriano explícito.';
  const LIMIT = 'Esta regla no predice plegamiento 3D, estabilidad térmica, solubilidad, expresión ni actividad enzimática. Solo audita, de forma local y determinista, la continuidad del marco, los codones de parada, la composición y la repetición de los enlazadores, y la compatibilidad de huésped de los péptidos 2A.';

  const CITE = {
    chen: CHEN,
    donnelly: DONNELLY,
    szymczak: SZYMCZAK,
    heuristic: HEURISTIC,
    limit: LIMIT,
  };

  const BACTERIAL = ['escherichia', 'ecoli', 'k12', 'mg1655', 'bl21', 'dh5a', 'dh10b', 'top10', 'jm109', 'nissle', 'w3110', 'bacillus', 'pseudomonas', 'bacteria', 'prokaryote', 'procariota'];
  const EUKARYOTIC = ['yeast', 'levadura', 'cerevisiae', 'pichia', 'komagataella', 'human', 'humano', 'mammalian', 'mamifero', 'hek', 'cho', 'hela', 'plant', 'planta', 'arabidopsis', 'eukaryote', 'eucariota'];

  function emptyReport() {
    return { fusions: [], hosts: [], diagnostics: [] };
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
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  }

  function classifyHost(token) {
    const raw = cleanToken(token);
    if (!raw) return null;
    const folded = foldHost(raw);
    if (!folded) return null;
    if (BACTERIAL.some(function (stem) { return folded.includes(stem); }) || folded.startsWith('dh5')) {
      return { token: raw, kind: 'bacteria', folded: folded };
    }
    if (EUKARYOTIC.some(function (stem) { return folded.includes(stem); })) {
      return { token: raw, kind: 'eukaryote', folded: folded };
    }
    return { token: raw, kind: 'other', folded: folded };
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

  function pureDna(raw) {
    const compact = String(raw || '').replace(/\s+/g, '');
    if (!compact || /[^ACGTUacgtu]/.test(compact)) return '';
    return compact.toUpperCase().replace(/U/g, 'T');
  }

  function pureAa(raw) {
    const compact = String(raw || '').replace(/\s+/g, '').toUpperCase();
    if (!compact || /[^ACDEFGHIKLMNPQRSTVWY*]/.test(compact)) return '';
    return compact;
  }

  function isNamed2A(token) {
    return Object.prototype.hasOwnProperty.call(PEPTIDE_2A, String(token || '').toUpperCase());
  }

  function translateDna(dna) {
    const codons = [];
    let aa = '';
    const source = String(dna || '');
    for (let i = 0; i + 3 <= source.length; i += 3) {
      const codon = source.slice(i, i + 3);
      const residue = Object.prototype.hasOwnProperty.call(CODON, codon) ? CODON[codon] : 'X';
      codons.push({ codon: codon, residue: residue, index: codons.length + 1 });
      aa += residue;
    }
    return { aa: aa, codons: codons, remainder: source.length % 3 };
  }

  function residueLetters(aa) {
    return String(aa || '').replace(/[^ACDEFGHIKLMNPQRSTVWY]/g, '');
  }

  function residueCount(aa) {
    return residueLetters(aa).length;
  }

  function has2AMotif(aa) {
    return /D[A-Z]E[A-Z]NPGP/.test(String(aa || '').replace(/\*/g, ''));
  }

  function findDnaRepeat(dna) {
    const source = String(dna || '');
    if (source.length < REPEAT_MIN * 2) return null;
    const seen = new Map();
    let best = null;
    for (let i = 0; i + REPEAT_MIN <= source.length; i += 1) {
      const sub = source.slice(i, i + REPEAT_MIN);
      const prev = seen.get(sub);
      if (prev !== undefined && i - prev >= REPEAT_MIN) {
        let len = REPEAT_MIN;
        while (prev + len < i && i + len <= source.length && source[prev + len] === source[i + len]) len += 1;
        if (!best || len > best.length || (len === best.length && prev < best.first)) {
          best = {
            seq: source.slice(prev, prev + len),
            first: prev + 1,
            second: i + 1,
            length: len,
          };
        }
      }
      if (prev === undefined) seen.set(sub, i);
    }
    return best;
  }

  function catalogOf(source) {
    const map = new Map();
    const named = /^\s*sequence\s+([A-Za-z_][\w]*)\s*=\s*(["'])([^"']*)\2/gim;
    let match;
    while ((match = named.exec(source))) {
      const dna = pureDna(match[3]);
      if (dna) map.set(match[1], dna);
    }
    return map;
  }

  function lookupSequence(token, catalog) {
    if (!catalog || !token) return '';
    if (catalog.has(token)) return catalog.get(token);
    const folded = String(token).toLowerCase();
    const names = Array.from(catalog.keys());
    for (let i = 0; i < names.length; i += 1) {
      if (names[i].toLowerCase() === folded) return catalog.get(names[i]);
    }
    return '';
  }

  function dnaSegment(dna, via, ref) {
    const translation = translateDna(dna);
    return {
      kind: 'dna',
      dna: dna,
      aa: translation.aa,
      translation: translation,
      via: via,
      ref: ref || '',
    };
  }

  function aaSegment(aa, via) {
    return {
      kind: 'aa',
      dna: '',
      aa: aa,
      translation: null,
      via: via || 'literal',
      ref: '',
    };
  }

  function named2ASegment(token) {
    const name = String(token || '').toUpperCase();
    const aa = PEPTIDE_2A[name];
    return {
      kind: '2a',
      dna: '',
      aa: aa,
      translation: null,
      via: 'name',
      ref: name,
      peptide: name,
    };
  }

  function unknownSegment(raw) {
    return {
      kind: 'unknown',
      dna: '',
      aa: '',
      translation: null,
      via: 'unresolved',
      ref: '',
      unresolved: raw,
    };
  }

  function classifyValue(raw, key, catalog) {
    const compact = String(raw || '').replace(/\s+/g, '');
    if (!compact) return null;
    let prefix = '';
    let body = compact;
    const pref = /^(dna|aa|protein)\s*:\s*/i.exec(compact);
    if (pref) {
      prefix = pref[1].toLowerCase();
      body = compact.slice(pref[0].length).replace(/\s+/g, '');
    }
    if (!body) return null;

    if (isNamed2A(body) && prefix !== 'dna') return named2ASegment(body);

    if (prefix === 'dna') {
      const named = lookupSequence(body, catalog);
      if (named) return dnaSegment(named, 'sequence', body);
      const dna = pureDna(body);
      if (dna) return dnaSegment(dna, 'literal', '');
      return unknownSegment(body);
    }

    if (prefix === 'aa' || prefix === 'protein') {
      const aa = pureAa(body);
      if (aa) return aaSegment(aa, prefix);
      return unknownSegment(body);
    }

    if (/^[A-Za-z_][\w]*$/.test(body)) {
      const named = lookupSequence(body, catalog);
      if (named) return dnaSegment(named, 'sequence', body);
    }

    const dna = pureDna(body);
    if (dna && dna.length >= 6) return dnaSegment(dna, 'literal', '');

    const aa = pureAa(body);
    if (aa && /[^ACGTU]/.test(aa)) return aaSegment(aa, 'literal');

    if (dna && dna.length < 6 && key === 'linker') {
      const asAa = pureAa(dna);
      if (asAa) return aaSegment(asAa, 'short-linker');
    }

    if (dna) return dnaSegment(dna, 'literal', '');
    return unknownSegment(body);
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
      if (body[i] !== ':' || !SEGMENT_KEYS[key]) {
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
        if (String(raw).trim()) fields.push({ key: key, raw: raw, offset: contentAt });
        continue;
      }
      const bareAt = i;
      while (i < body.length && body[i] !== '\n' && body[i] !== ',' && body[i] !== ';' && body[i] !== '}' && body[i] !== '{') i += 1;
      const raw = body.slice(bareAt, i).trim().replace(/[,;]+$/g, '');
      if (raw) {
        const local = body.slice(bareAt, i).indexOf(raw);
        fields.push({ key: key, raw: raw, offset: bareAt + (local < 0 ? 0 : local) });
      }
    }
    return fields;
  }

  function collectHosts(source) {
    const hosts = [];
    const re = /(?:^|[\n{])\s*(organism|host|codon_host)\s*:\s*([^\n}]+)/gi;
    let match;
    while ((match = re.exec(source))) {
      const classified = classifyHost(match[2]);
      if (!classified) continue;
      hosts.push({ line: lineOf(source, match.index), host: classified });
    }
    return hosts;
  }

  function chooseHost(hosts, line) {
    if (!hosts.length) return null;
    let before = null;
    let after = null;
    hosts.forEach(function (host) {
      if (host.line <= line) before = host;
      else if (!after) after = host;
    });
    return (before || after).host;
  }

  function linkerType(segment) {
    if (!segment || segment.kind === 'unknown') return 'unknown';
    if (segment.is2a) return '2a';
    const aa = String(segment.aa || '').replace(/\*/g, '');
    if (aa && /^[GS]+$/.test(aa)) return 'gs';
    if (aa && (/^(EAAAK)+$/.test(aa) || /^A(EAAAK)+A$/.test(aa))) return 'rigid';
    return 'custom';
  }

  function mark2A(segment) {
    if (segment.key === 'peptide2a' || segment.key === '2a') return true;
    if (segment.kind === '2a') return true;
    return has2AMotif(segment.aa);
  }

  function parseSource(text) {
    const source = uncomment(text);
    const hosts = collectHosts(source);
    const catalog = catalogOf(source);
    const fusions = [];
    const open = /^\s*fusion(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      const segments = [];
      fields.forEach(function (field) {
        const classified = classifyValue(field.raw, field.key, catalog);
        if (!classified) return;
        const segment = Object.assign({
          key: field.key,
          raw: field.raw,
          line: lineOf(source, braceAt + field.offset),
          is2a: false,
          peptide: classified.peptide || '',
        }, classified);
        segment.is2a = mark2A(segment);
        if (segment.is2a && !segment.peptide && isNamed2A(field.raw.replace(/\s+/g, ''))) {
          segment.peptide = field.raw.replace(/\s+/g, '').toUpperCase();
        }
        segments.push(segment);
      });
      if (!segments.length) continue;
      fusions.push({
        name: match[1] || '',
        line: lineOf(source, match.index),
        segments: segments,
      });
    }
    return { fusions: fusions, hosts: hosts };
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
    }, extra || {});
  }

  function fusionWhere(fusion) {
    const name = fusion.name ? '«' + fusion.name + '»' : 'sin nombre';
    return 'la fusión ' + name + ' (línea ' + fusion.line + ')';
  }

  function segmentWhere(segment) {
    return 'el segmento ' + segment.key + ' (línea ' + segment.line + ')';
  }

  function joinAnd(items) {
    if (items.length <= 1) return items.join('');
    if (items.length === 2) return items[0] + ' y ' + items[1];
    return items.slice(0, -1).join(', ') + ' y ' + items[items.length - 1];
  }

  function internalStops(segment, isLast) {
    if (segment.kind === 'dna' && segment.translation) {
      const codons = segment.translation.codons;
      const terminal = isLast
        && segment.translation.remainder === 0
        && codons.length > 0
        && codons[codons.length - 1].residue === '*';
      return codons.filter(function (codon, index) {
        if (codon.residue !== '*') return false;
        if (terminal && index === codons.length - 1) return false;
        return true;
      });
    }
    if (segment.kind === 'aa' || segment.kind === '2a') {
      const stops = [];
      const chars = String(segment.aa || '');
      for (let i = 0; i < chars.length; i += 1) {
        if (chars[i] === '*') stops.push({ index: i + 1, codon: '*', residue: '*' });
      }
      if (isLast && stops.length && stops[stops.length - 1].index === chars.length) stops.pop();
      return stops;
    }
    return [];
  }

  function endsWithStop(segment) {
    if (!segment || segment.kind !== 'dna' || !segment.translation) return false;
    const codons = segment.translation.codons;
    return segment.translation.remainder === 0 && codons.length > 0 && codons[codons.length - 1].residue === '*';
  }

  function hydrophobicOf(aa) {
    const letters = residueLetters(aa);
    let hits = 0;
    for (let i = 0; i < letters.length; i += 1) if (HYDROPHOBIC[letters[i]]) hits += 1;
    return { hits: hits, total: letters.length };
  }

  function percentText(hits, total) {
    if (!total) return '0';
    const pct = Math.round((hits * 1000) / total) / 10;
    if (Math.abs(pct - Math.round(pct)) < 1e-9) return String(Math.round(pct));
    return pct.toFixed(1).replace('.', ',');
  }

  function linkerPhrase(segments) {
    const linkers = segments.filter(function (segment) { return segment.key === 'linker'; });
    const has2a = segments.some(function (segment) { return segment.is2a; });
    if (!linkers.length && !has2a) return 'No se declaró enlazador.';
    const labels = {
      gs: 'flexible tipo GS',
      rigid: 'rígido tipo EAAAK',
      '2a': 'péptido 2A',
      custom: 'personalizado',
      unknown: 'sin clasificar',
    };
    const types = [];
    linkers.forEach(function (segment) {
      const kind = linkerType(segment);
      if (types.indexOf(kind) < 0) types.push(kind);
    });
    const bits = [];
    if (linkers.length) {
      const names = types.map(function (kind) { return labels[kind] || kind; });
      bits.push(linkers.length === 1
        ? 'El enlazador es ' + names[0] + '.'
        : 'Los enlazadores son ' + joinAnd(names) + '.');
    }
    if (has2a && types.indexOf('2a') < 0) bits.push('Incluye un péptido 2A.');
    return bits.join(' ');
  }

  function peptideLabel(segment) {
    if (segment.peptide) return segment.peptide;
    if (segment.kind === '2a' && segment.ref) return segment.ref;
    if (has2AMotif(segment.aa)) return 'motivo DXEXNPGP';
    if (segment.key === 'peptide2a' || segment.key === '2a') return '2A';
    return '2A';
  }

  function problemsOf(fusion, host) {
    const out = [];
    const segments = fusion.segments;
    const first = segments[0];
    const last = segments[segments.length - 1];
    let altStart = '';

    if (first && first.kind === 'dna') {
      const start = first.dna.slice(0, 3);
      if (start === 'ATG') {
        altStart = '';
      } else if ((start === 'GTG' || start === 'TTG') && host && host.kind === 'bacteria') {
        altStart = start;
      } else {
        const shown = start || first.dna || '(vacío)';
        out.push(diagnostic(
          'W-FUS-NO-START',
          'warning',
          'W-FUS-NO-START: ' + segmentWhere(first) + ' de ' + fusionWhere(fusion) + ' es ADN y empieza por ' + shown + ', no por ATG. Un inicio GTG o TTG solo se anota en I-FUS cuando el huésped bacteriano está escrito. La tabla 11 admite esos inicios en bacterias; aquí no hay ese huésped, o el huésped no es bacteriano. No es una medida de eficiencia de iniciación.',
          first.line,
          { fusion: fusion.name, segment: first.key, start: shown },
        ));
      }
    }

    segments.forEach(function (segment, index) {
      const isLast = index === segments.length - 1;
      if (segment.kind === 'dna' && segment.dna.length % 3 !== 0) {
        out.push(diagnostic(
          'W-FUS-FRAMESHIFT',
          'warning',
          'W-FUS-FRAMESHIFT: ' + segmentWhere(segment) + ' de ' + fusionWhere(fusion) + ' tiene ' + segment.dna.length + ' nt, que no es múltiplo de 3 (resto ' + (segment.dna.length % 3) + '). El marco del segmento siguiente, o el de la fusión si este es el último, queda roto. No es una predicción de plegamiento.',
          segment.line,
          { fusion: fusion.name, segment: segment.key, length: segment.dna.length, remainder: segment.dna.length % 3 },
        ));
      }

      const stops = internalStops(segment, isLast);
      if (stops.length) {
        const places = stops.map(function (stop) {
          if (segment.kind === 'dna') return 'codón ' + stop.index + ' (' + stop.codon + ')';
          return 'residuo ' + stop.index;
        });
        out.push(diagnostic(
          'W-FUS-INTERNAL-STOP',
          'warning',
          'W-FUS-INTERNAL-STOP: ' + segmentWhere(segment) + ' de ' + fusionWhere(fusion) + ' tiene una parada en ' + joinAnd(places) + (isLast ? ', antes del final del último segmento.' : ', y este segmento no es el último de la fusión.') + ' El código estándar (tablas 1 y 11) lee TAA, TAG y TGA como parada; en aminoácidos la parada es *. Esta regla no predice si el ribosoma termina ahí.',
          segment.line,
          { fusion: fusion.name, segment: segment.key, stops: stops.length },
        ));
      }

      if (segment.key === 'linker' && segment.kind !== 'unknown') {
        const count = residueCount(segment.aa);
        if (count < 3) {
          out.push(diagnostic(
            'W-FUS-SHORT-LINKER',
            'warning',
            'W-FUS-SHORT-LINKER: ' + segmentWhere(segment) + ' de ' + fusionWhere(fusion) + ' tiene ' + count + ' aminoácidos. Por debajo de 3 aa es heurístico: Chen, Zaro y Shen (2013, Adv. Drug Deliv. Rev. 65(10):1357-1369, doi:10.1016/j.addr.2012.09.039) describen enlazadores flexibles (GGGGS)n y rígidos (EAAAK)n, y no fijan el entero 3. 3 aa no avisa.',
            segment.line,
            { fusion: fusion.name, segment: segment.key, length: count },
          ));
        }
        const hydro = hydrophobicOf(segment.aa);
        if (hydro.total > 0 && hydro.hits * 2 > hydro.total) {
          out.push(diagnostic(
            'W-FUS-HYDROPHOBIC',
            'warning',
            'W-FUS-HYDROPHOBIC: ' + segmentWhere(segment) + ' de ' + fusionWhere(fusion) + ' tiene un ' + percentText(hydro.hits, hydro.total) + '% de residuos I, L, V, F, W o M (' + hydro.hits + ' de ' + hydro.total + '). Por encima del 50% es heurístico a partir de la composición que discuten Chen, Zaro y Shen (2013, doi:10.1016/j.addr.2012.09.039). Ese 50% no está en el artículo. El 50% exacto no avisa.',
            segment.line,
            { fusion: fusion.name, segment: segment.key, hits: hydro.hits, total: hydro.total },
          ));
        }
        if (String(segment.aa || '').indexOf('C') >= 0) {
          out.push(diagnostic(
            'W-FUS-CYS-LINKER',
            'warning',
            'W-FUS-CYS-LINKER: ' + segmentWhere(segment) + ' de ' + fusionWhere(fusion) + ' contiene cisteína (C). Una cisteína libre en el enlazador es heurística; Chen, Zaro y Shen (2013, doi:10.1016/j.addr.2012.09.039) discuten la composición y no publican ese corte. La letra C de un enlazador de ADN no cuenta: se traduce el codón.',
            segment.line,
            { fusion: fusion.name, segment: segment.key },
          ));
        }
        if (segment.kind === 'dna') {
          const repeat = findDnaRepeat(segment.dna);
          if (repeat) {
            out.push(diagnostic(
              'W-FUS-LINK-REPEAT',
              'warning',
              'W-FUS-LINK-REPEAT: ' + segmentWhere(segment) + ' de ' + fusionWhere(fusion) + ' repite ' + repeat.seq + ' (' + repeat.length + ' nt) en las posiciones ' + repeat.first + ' y ' + repeat.second + '. Una repetición exacta de al menos 15 nt, dos veces o más y sin bases compartidas, dentro del mismo enlazador de ADN, es heurística: riesgo de recombinación homóloga y de fallos de síntesis o PCR. El entero 15 no sale de Chen et al. 2013. El mismo péptido con codones sinónimos no entra.',
              segment.line,
              { fusion: fusion.name, segment: segment.key, repeat: repeat.seq, length: repeat.length, first: repeat.first, second: repeat.second },
            ));
          }
        }
      }

      if (segment.is2a && host && host.kind === 'bacteria') {
        out.push(diagnostic(
          'W-FUS-2A-PROK',
          'warning',
          'W-FUS-2A-PROK: ' + segmentWhere(segment) + ' de ' + fusionWhere(fusion) + ' declara un péptido 2A (' + peptideLabel(segment) + ') y el huésped ' + host.token + ' es bacteriano. Donnelly et al. (2001, J. Gen. Virol. 82:1027-1041, doi:10.1099/0022-1317-82-5-1027) y Szymczak et al. (2004, Nat. Biotechnol. 22:589-594, doi:10.1038/nbt957) describen el salto del ribosoma 80S eucariota. En ribosomas 70S procariotas ese péptido no separa las proteínas.',
          segment.line,
          { fusion: fusion.name, segment: segment.key, peptide: peptideLabel(segment), host: host.token },
        ));
      }
    });

    if (last && last.kind === 'dna' && !endsWithStop(last)) {
      const tail = last.dna.slice(-3) || last.dna || '(vacío)';
      out.push(diagnostic(
        'W-FUS-NO-STOP',
        'warning',
        'W-FUS-NO-STOP: ' + segmentWhere(last) + ' de ' + fusionWhere(fusion) + ' es el último segmento, es ADN, y termina en ' + tail + ', no en TAA, TAG ni TGA. El código estándar (tablas 1 y 11) usa esos tres codones como parada. No se exige parada cuando el último segmento está escrito en aminoácidos.',
        last.line,
        { fusion: fusion.name, segment: last.key, tail: tail },
      ));
    }

    return { warnings: out, altStart: altStart };
  }

  function summaryOf(fusion, host, altStart) {
    const segments = fusion.segments;
    let aa = 0;
    let nt = 0;
    let unknown = 0;
    let frame = true;
    segments.forEach(function (segment) {
      aa += residueCount(segment.aa);
      if (segment.kind === 'dna') {
        nt += segment.dna.length;
        if (segment.dna.length % 3 !== 0) frame = false;
      }
      if (segment.kind === 'unknown') unknown += 1;
    });
    const bits = [];
    bits.push('I-FUS: ' + fusionWhere(fusion) + ' tiene ' + segments.length + ' segmento' + (segments.length === 1 ? '' : 's') + ', ' + aa + ' aa y ' + nt + ' nt.');
    bits.push('Marco conservado: ' + (frame ? 'sí' : 'no') + '.');
    bits.push(linkerPhrase(segments));
    if (unknown) {
      bits.push(unknown + ' segmento' + (unknown === 1 ? '' : 's') + ' no se clasificó como ADN, aminoácidos ni péptido 2A.');
    }
    if (altStart) {
      const hostName = host && host.token ? host.token : 'bacteriano';
      bits.push('El primer segmento empieza por ' + altStart + '. El huésped ' + hostName + ' es bacteriano y la tabla 11 admite ese inicio, así que no se emite W-FUS-NO-START.');
    }
    const has2a = segments.some(function (segment) { return segment.is2a; });
    if (has2a && !(host && host.kind === 'bacteria')) {
      if (host && host.kind === 'eukaryote') {
        bits.push('Hay un péptido 2A y el huésped ' + host.token + ' es eucariota, así que no se emite W-FUS-2A-PROK.');
      } else if (host) {
        bits.push('Hay un péptido 2A y el huésped ' + host.token + ' no es un bacteriano explícito de esta regla, así que no se emite W-FUS-2A-PROK.');
      } else {
        bits.push('Hay un péptido 2A y no hay un huésped bacteriano explícito, así que no se emite W-FUS-2A-PROK.');
      }
    }
    bits.push(LIMIT);
    bits.push(HEURISTIC);
    return bits.filter(Boolean).join(' ');
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.fusions.length) return emptyReport();
    const diagnostics = [];
    parsed.fusions.forEach(function (fusion) {
      const host = chooseHost(parsed.hosts, fusion.line);
      fusion.host = host;
      const found = problemsOf(fusion, host);
      found.warnings.forEach(function (item) { diagnostics.push(item); });
      diagnostics.push(diagnostic(
        'I-FUS',
        'info',
        summaryOf(fusion, host, found.altStart),
        fusion.line,
        {
          fusion: fusion.name,
          segments: fusion.segments.length,
          frame: fusion.segments.every(function (segment) {
            return segment.kind !== 'dna' || segment.dna.length % 3 === 0;
          }),
        },
      ));
    });
    return { fusions: parsed.fusions, hosts: parsed.hosts, diagnostics: diagnostics };
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    classifyHost: classifyHost,
    translateDna: translateDna,
    findDnaRepeat: findDnaRepeat,
    foldHost: foldHost,
    PEPTIDE_2A: PEPTIDE_2A,
    CHEN: CHEN,
    DONNELLY: DONNELLY,
    SZYMCZAK: SZYMCZAK,
    HEURISTIC: HEURISTIC,
    LIMIT: LIMIT,
    CITE: CITE,
  };
});
