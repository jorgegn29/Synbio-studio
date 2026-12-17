/* Bacterial ribosome binding site geometry.
   A custom RBS often fails because the Shine-Dalgarno core is missing,
   pasted backwards, or the aligned spacing to the start codon is not the
   distance the 30S subunit can use, even when the letters look plausible.
   Rule 15 scores rare-codon pauses inside a CDS. Rules 18 and 19 score
   the σ70 spacer and the intrinsic terminator. This module measures the
   leader and the start codon written inside an rbs block. It does not
   rewrite that sequence and it does not predict a translation initiation
   rate.

   Sequences are read only inside an rbs block, in the forms the snippets
   already use:
   - `sequence: "..."`, `sequence name = "..."`, `data: "..."`
   A gene, cds, promoter, terminator, or file-level `sequence name = "..."`
   is not an RBS. A line `rbs: B0034` with no block is not one either.
   `rbs name (strength: 0.3) {}` is a block and stays silent when it has
   no sequence. Comments are blanked first. The opening brace may sit on
   the next line, with a blank line or a // or slash-star comment between
   the header and the brace, and the sequence may sit on the brace line.
   The literal is read as written. A strand key is not consulted.

   Aligned spacing is Chen, Bjerknes, Kumar and Jay 1994. The full
   Shine-Dalgarno is 5'-UAAGGAGGU. SDref is its 3'-U, the complement of
   the 5'-A of the anti-Shine-Dalgarno. Aligned spacing is the number of
   nucleotides between that reference base and the adenine of the start
   codon. When the core contains SDref, as GAGGU does, aligned spacing
   equals the ordinary gap. Both of their series peaked at an aligned
   spacing of 5 nt. In the GAGGU series a spacing of 4 or 6 nt, which is
   the aligned spacing, retained about 80% of the maximum (Figure 4).
   That 80% is not a threshold. The Dn series they tabulated is the
   aligned spacings 3, 4, 5, 6, 7, 9, 11, 13 and 15.

   Ringquist et al. 1992 required an ordinary gap of at least 3 nt after
   UAAGGAGG and at least 5 nt after AAGGA before translation was driven,
   and the drop below that minimum was sharp. Recasting those two minima
   with Chen's SDref gives an aligned spacing of 2 in both cases
   (3−1 and 5−3). The papers do not print that integer; the recast is
   stated as a heuristic. AUG initiated more efficiently than GUG, and
   GUG only slightly more than UUG. Their roughly fourfold UAAGGAGG versus
   AAGGA difference is not used as a cutoff.

   Hecht et al. 2017 measured initiation at all 64 codons. ATG, GTG and
   TTG are the three canonical starts (about 10–100% of ATG in their GFP
   assay). Every other codon is non-canonical (0.007–3% of ATG). Those
   ranges are their measurements, not thresholds. Their spacer was
   designed so it would not create another canonical start, in frame or
   out of frame.

   A recognizable core is an exact contiguous match of at least 5 nt to
   TAAGGAGGT, the DNA spelling of UAAGGAGGU. Both experimental oligos
   were 5 nt. A 4 nt GGAG or GAGG is not called a core. The reverse
   complement of a core of at least 6 nt, for example CCTCCT from AGGAGG,
   is reported as a backwards paste when no forward core is present. A
   5 nt reverse complement is not: that string is short enough to appear
   by chance. The longest forward core wins, then the start codon whose
   aligned spacing is closest to 5, then ATG over GTG over TTG. If the
   literal ends in a triplet that is not AAA or TTT and no ATG, GTG or
   TTG is present, that triplet is read as a non-canonical start. AAA
   and TTT are left as an A/T spacer, the filler Chen used. A literal
   longer than 200 bp is not scored. All of those choices are heuristic.

   Bands, once a forward core and a start codon are located in E. coli:
   - Aligned spacing 5 with ATG, no extra canonical codon in the spacer,
     and no stop in the next codon: silent.
   - Aligned spacing 2 through 15 except 5: I-RBS-SPACE. Info, not a
     warning. 4 and 6 cite the ~80% measurement. 2, 8, 10, 12 and 14 are
     an interpolation. The others are points on the Dn series that were
     not the optimum. None of this is an expression model.
   - Aligned spacing below 2: W-RBS-SHORT. Below the recast Ringquist
     minimum. A warning, not an error.
   - Aligned spacing above 15: W-RBS-LONG. Outside the Dn series. Chen
     still saw about 15% of the maximum at ordinary spacings of 2 and 17
     nt. That 15% is not a threshold. A warning, not an error.
   GTG or TTG is W-RBS-ALT. Another codon is W-RBS-NONCANON. No codon
   after the core is W-RBS-NOSTART. No core is W-RBS-NOSD. A backwards
   core is W-RBS-REVERSE. An in-frame stop in the codon immediately after
   the start, only when those three bases are present, is W-RBS-STOP.
   Another ATG, GTG or TTG in the spacer is W-RBS-FRAME.

   Host lines are `organism:`, `host:`, and `codon_host:`. Warnings are
   only for E. coli names the repo already uses. Yeast, mammalian, and
   plant names stay silent, including the Spanish names the coverage
   profile already treats as those hosts (levadura, mamífero, planta).
   Another declared host gets at most an info marker. No host → one
   info marker, never a spacing warning. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RbsSpacingCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CONSENSUS = 'TAAGGAGGT';
  const SDREF = 8;
  const CORE_MIN = 5;
  const REVERSE_MIN = 6;
  const ALIGNED_OPT = 5;
  const ALIGNED_FLOOR = 2;
  const ALIGNED_CEILING = 15;
  const LENGTH_CAP = 200;
  const MEASURED = { 3: true, 4: true, 6: true, 7: true, 9: true, 11: true, 13: true, 15: true };
  const INTERPOLATED = { 2: true, 8: true, 10: true, 12: true, 14: true };

  const CHEN = 'Chen H, Bjerknes M, Kumar R, Jay E. 1994. Nucleic Acids Res. 22(23):4953-4957. doi:10.1093/nar/22.23.4953: el espaciado alineado óptimo es 5 nt en las series GAGGU y UAAGG. SDref es el 3′-U de 5′-UAAGGAGGU. En la serie GAGGU el espaciado y el alineado coinciden; 4 o 6 nt retuvieron cerca del 80% del máximo (Figura 4). Ese 80% no es un umbral. La serie Dn tabula los alineados 3, 4, 5, 6, 7, 9, 11, 13 y 15. Incluso con un espaciado de 2 o 17 nt quedaba cerca del 15% del máximo; ese 15% no es un umbral ni una predicción.';
  const RINGQUIST = 'Ringquist S, Shinedling S, Barrick D, Green L, Binkley J, Stormo GD, Gold L. 1992. Mol. Microbiol. 6(9):1219-1229. doi:10.1111/j.1365-2958.1992.tb01561.x: UAAGGAGG necesita al menos 3 nt hasta el inicio y AAGGA al menos 5 nt; por debajo la caída es brusca. AUG inicia mejor que GUG, y GUG solo un poco mejor que UUG. El cuádruple aproximado de UAAGGAGG frente a AAGGA no se usa como corte.';
  const HECHT = 'Hecht A, Glasgow J, Jaschke PR, Bawazer LA, Munson MS, Cochran JR, Endy D, Salit M. 2017. Nucleic Acids Res. 45(7):3615-3626. doi:10.1093/nar/gkx070: ATG, GTG y TTG son los tres inicios canónicos y en su ensayo de GFP dieron del 10% al 100% del ATG. El resto es no canónico y dio del 0,007% al 3% respecto del ATG. Esos intervalos no son umbrales. El espaciador se diseñó para no crear otro inicio canónico, en fase o fuera de fase. En su Tabla 1, sobre 69 genomas, GUG es el 13,799% de los ORF anotados y UUG el 4,348%.';
  const HEURISTIC = 'Es heurístico: el núcleo es un tramo contiguo de al menos 5 nt de TAAGGAGGT (las dos series de Chen son de 5 nt; GGAG o GAGG de 4 nt no cuentan); el complemento inverso solo se marca desde 6 nt (CCTCCT es el de AGGAGG); los mínimos de Ringquist se reescriben como espaciado alineado 2 (3−1 y 5−3) porque los artículos no imprimen ese entero; por debajo de 2 es corto y por encima de 15 es largo; de 2 a 15, salvo 5, es informativo, y 2, 8, 10, 12 y 14 se interpolan; el triplete final se lee como inicio no canónico solo si no es AAA ni TTT y no hay ATG, GTG ni TTG; gana el núcleo más largo y luego el alineado más cercano a 5; un literal de más de 200 bp no se puntúa; no se consulta una clave strand. No es el calculador de Salis ni una predicción de expresión.';

  function emptyReport() {
    return { sites: [], hosts: [], diagnostics: [] };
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
    return String(token || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function classifyHost(token) {
    const raw = cleanToken(token);
    if (!raw) return null;
    const folded = foldHost(raw);
    const stems = ['escherichia', 'ecoli', 'k12', 'mg1655', 'bl21', 'top10', 'dh10b', 'jm109', 'nissle', 'w3110'];
    const ecoli = stems.some(function (stem) { return folded.includes(stem); }) || folded.startsWith('dh5');
    if (ecoli) return { token: raw, kind: 'ecoli', folded: folded };
    const notRbs = ['cerevisiae', 'yeast', 's288c', 'pastoris', 'komagataella', 'lipolytica', 'marxianus', 'pombe', 'levadura', 'cho', 'hek293', 'hek', 'hela', 'jurkat', 'ipsc', 'human', 'sapiens', 'mamifer', 'mammal', 'thaliana', 'arabidopsis', 'benthamiana', 'nicotiana', 'chlamydomonas', 'physcomitrella', 'griseus', 'plant'];
    if (notRbs.some(function (stem) { return folded.includes(stem); })) {
      return { token: raw, kind: 'not-rbs', folded: folded };
    }
    return { token: raw, kind: 'other', folded: folded };
  }

  function lineOf(source, index) {
    let line = 1;
    const stop = Math.min(index, source.length);
    for (let i = 0; i < stop; i += 1) if (source[i] === '\n') line += 1;
    return line;
  }

  function patterns() {
    const found = [];
    for (let len = CONSENSUS.length; len >= CORE_MIN; len -= 1) {
      for (let start = 0; start + len <= CONSENSUS.length; start += 1) {
        found.push({ seq: CONSENSUS.slice(start, start + len), cStart: start });
      }
    }
    return found;
  }

  function findAll(dna, seq) {
    const found = [];
    let from = 0;
    while (from + seq.length <= dna.length) {
      const at = dna.indexOf(seq, from);
      if (at < 0) break;
      found.push(at);
      from = at + 1;
    }
    return found;
  }

  function findHits(dna) {
    const hits = [];
    patterns().forEach(function (pattern) {
      findAll(dna, pattern.seq).forEach(function (index) {
        hits.push({ seq: pattern.seq, cStart: pattern.cStart, index: index, length: pattern.seq.length });
      });
    });
    return hits;
  }

  function reverseComplement(seq) {
    const pair = { A: 'T', T: 'A', G: 'C', C: 'G' };
    let out = '';
    for (let i = seq.length - 1; i >= 0; i -= 1) out += pair[seq[i]] || 'N';
    return out;
  }

  function findReverse(dna) {
    let best = null;
    patterns().forEach(function (pattern) {
      if (pattern.seq.length < REVERSE_MIN) return;
      const rc = reverseComplement(pattern.seq);
      findAll(dna, rc).forEach(function (index) {
        const item = { seq: rc, forward: pattern.seq, index: index, length: rc.length };
        if (!best || item.length > best.length || (item.length === best.length && item.index < best.index)) best = item;
      });
    });
    return best;
  }

  function codonRank(codon) {
    if (codon === 'ATG') return 0;
    if (codon === 'GTG') return 1;
    if (codon === 'TTG') return 2;
    return 9;
  }

  function canonicalCodons(dna) {
    const out = [];
    for (let i = 0; i + 3 <= dna.length; i += 1) {
      const codon = dna.slice(i, i + 3);
      if (codon === 'ATG' || codon === 'GTG' || codon === 'TTG') out.push({ index: i, codon: codon });
    }
    return out;
  }

  function collect(hits, codons) {
    const pool = [];
    hits.forEach(function (hit) {
      const coreEnd = hit.index + hit.length;
      const sdRef = hit.index + (SDREF - hit.cStart);
      codons.forEach(function (start) {
        if (coreEnd > start.index) return;
        pool.push({
          hit: hit,
          sdRef: sdRef,
          startIndex: start.index,
          codon: start.codon,
          aligned: start.index - sdRef - 1,
        });
      });
    });
    return pool;
  }

  function better(candidate, incumbent) {
    if (!incumbent) return true;
    if (candidate.hit.length !== incumbent.hit.length) return candidate.hit.length > incumbent.hit.length;
    const left = Math.abs(candidate.aligned - ALIGNED_OPT);
    const right = Math.abs(incumbent.aligned - ALIGNED_OPT);
    if (left !== right) return left < right;
    if (codonRank(candidate.codon) !== codonRank(incumbent.codon)) return codonRank(candidate.codon) < codonRank(incumbent.codon);
    if (candidate.startIndex !== incumbent.startIndex) return candidate.startIndex > incumbent.startIndex;
    return candidate.hit.index > incumbent.hit.index;
  }

  function frameHits(dna, coreEnd, startIndex) {
    const hits = [];
    for (let i = coreEnd; i + 3 <= startIndex; i += 1) {
      const codon = dna.slice(i, i + 3);
      if (codon !== 'ATG' && codon !== 'GTG' && codon !== 'TTG') continue;
      hits.push({ index: i, codon: codon, inFrame: (startIndex - i) % 3 === 0 });
    }
    return hits;
  }

  function nextCodon(dna, startIndex) {
    if (startIndex + 6 > dna.length) return '';
    return dna.slice(startIndex + 3, startIndex + 6);
  }

  function longestHit(hits) {
    let best = hits[0];
    hits.forEach(function (hit) {
      if (hit.length > best.length || (hit.length === best.length && hit.index > best.index)) best = hit;
    });
    return best;
  }

  function locate(dna) {
    const seq = String(dna || '');
    if (seq.length > LENGTH_CAP) return { reason: 'long', length: seq.length };
    if (seq.length < CORE_MIN) return { reason: 'short', length: seq.length };
    const hits = findHits(seq);
    if (!hits.length) {
      const rev = findReverse(seq);
      if (rev) {
        return {
          reason: 'reverse',
          length: seq.length,
          core: rev.seq,
          forward: rev.forward,
          index: rev.index,
        };
      }
      return { reason: 'no-core', length: seq.length };
    }
    let pool = collect(hits, canonicalCodons(seq));
    if (!pool.length && seq.length >= 3) {
      const term = { index: seq.length - 3, codon: seq.slice(seq.length - 3) };
      if (term.codon !== 'AAA' && term.codon !== 'TTT') pool = collect(hits, [term]);
    }
    if (!pool.length) {
      const hit = longestHit(hits);
      return { reason: 'no-start', length: seq.length, core: hit.seq, index: hit.index };
    }
    let best = null;
    pool.forEach(function (item) {
      if (better(item, best)) best = item;
    });
    const next = nextCodon(seq, best.startIndex);
    return {
      reason: 'match',
      length: seq.length,
      aligned: best.aligned,
      codon: best.codon,
      core: best.hit.seq,
      index: best.hit.index,
      sdRef: best.sdRef,
      startIndex: best.startIndex,
      frames: frameHits(seq, best.hit.index + best.hit.length, best.startIndex),
      stop: next === 'TAA' || next === 'TAG' || next === 'TGA' ? next : '',
    };
  }

  function inspectLiteral(raw) {
    const text = String(raw || '');
    if (/[^ACGTUacgtu\s]/.test(text)) return { reason: 'impure', dna: '' };
    const dna = text.toUpperCase().replace(/\s+/g, '').replace(/U/g, 'T');
    if (!dna) return { reason: 'empty', dna: '' };
    return { reason: 'dna', dna: dna };
  }

  function parseSource(text) {
    const source = uncomment(text);
    const lines = source.split('\n');
    const hosts = [];
    lines.forEach(function (line, index) {
      const hostMatch = line.trim().match(/^(organism|host|codon_host)\s*:\s*(.+)$/i);
      if (!hostMatch) return;
      const classified = classifyHost(hostMatch[2]);
      if (classified) hosts.push({ line: index + 1, host: classified });
    });

    const sites = [];
    const open = /^\s*rbs(?:\s+([A-Za-z_][\w]*))?(?:\s*\([^)]*\))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = source.length;
      for (let i = braceAt; i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        else if (source[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      const body = source.slice(braceAt, end);
      const sequenceRe = /\b(?:sequence|data)(?:\s+([A-Za-z_][\w]*))?\s*[:=]\s*(["'])([^"']*)\2/gi;
      let literal;
      while ((literal = sequenceRe.exec(body))) {
        const inspected = inspectLiteral(literal[3]);
        if (inspected.reason === 'empty') continue;
        const at = braceAt + literal.index;
        sites.push({
          name: match[1] || 'rbs',
          label: literal[1] || '',
          raw: literal[3],
          dna: inspected.dna,
          reason: inspected.reason,
          line: lineOf(source, at),
        });
      }
      open.lastIndex = end;
    }
    return { sites: sites, hosts: hosts };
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

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
      citation: CHEN + ' ' + RINGQUIST + ' ' + HECHT,
    }, extra || {});
  }

  function where(site) {
    return 'el RBS ' + site.name + ' (línea ' + site.line + ')';
  }

  function place(geometry) {
    const coreAt = geometry.index + 1;
    const refAt = geometry.sdRef + 1;
    const startAt = geometry.startIndex + 1;
    return 'núcleo ' + geometry.core + ' en la posición ' + coreAt
      + ', SDref en la posición ' + refAt
      + ', inicio ' + geometry.codon + ' en la posición ' + startAt
      + ', espaciado alineado ' + geometry.aligned + ' nt';
  }

  function spacePhrase(aligned) {
    if (aligned === 4 || aligned === 6) {
      return ' En la serie GAGGU, donde el espaciado y el alineado coinciden, 4 o 6 nt retuvieron cerca del 80% del máximo. Ese 80% no es un umbral.';
    }
    if (INTERPOLATED[aligned]) {
      return ' El entero ' + aligned + ' no está en la serie Dn ni es el mínimo que Ringquist imprimió. Tratarlo como informativo, dentro de 2 a 15, es heurístico.';
    }
    if (MEASURED[aligned]) {
      return ' La serie Dn midió este alineado y no fue el óptimo. Dejarlo en informativo, y no en aviso, sigue a que la actividad no cayó a cero; no es una predicción.';
    }
    return '';
  }

  function problemsOf(site) {
    if (site.reason === 'impure') {
      return [diagnostic('I-RBS', 'info', 'I-RBS: el literal de ' + where(site) + ' no es ADN puro, así que no se mide el espaciado alineado. ' + HEURISTIC, site.line, { rbs: site.name })];
    }
    const geometry = locate(site.dna);
    if (geometry.reason === 'short') {
      return [diagnostic('I-RBS', 'info', 'I-RBS: ' + where(site) + ' tiene ' + geometry.length + ' bp, menos de los ' + CORE_MIN + ' nt de un núcleo de las series de Chen. No se decide. ' + HEURISTIC, site.line, { rbs: site.name })];
    }
    if (geometry.reason === 'long') {
      return [diagnostic('I-RBS', 'info', 'I-RBS: ' + where(site) + ' tiene ' + geometry.length + ' bp, por encima de ' + LENGTH_CAP + '. No se trata un plásmido entero como si fuera la unión de inicio. ' + HEURISTIC, site.line, { rbs: site.name })];
    }
    if (geometry.reason === 'reverse') {
      return [diagnostic(
        'W-RBS-REVERSE',
        'warning',
        'W-RBS-REVERSE: ' + where(site) + ' contiene ' + geometry.core + ', el complemento inverso de ' + geometry.forward + ', y no contiene un núcleo Shine-Dalgarno en la orientación escrita. Es un aviso, no un error, y no reescribe la secuencia. ' + CHEN + ' ' + HEURISTIC,
        site.line,
        { rbs: site.name, core: geometry.core, forward: geometry.forward },
      )];
    }
    if (geometry.reason === 'no-core') {
      return [diagnostic(
        'W-RBS-NOSD',
        'warning',
        'W-RBS-NOSD: ' + where(site) + ' no tiene un tramo contiguo de al menos ' + CORE_MIN + ' nt de ' + CONSENSUS + ' aguas arriba de un inicio. Sin ese núcleo no hay espaciado alineado que medir. Es un aviso, no un error. ' + CHEN + ' ' + RINGQUIST + ' ' + HEURISTIC,
        site.line,
        { rbs: site.name },
      )];
    }
    if (geometry.reason === 'no-start') {
      return [diagnostic(
        'W-RBS-NOSTART',
        'warning',
        'W-RBS-NOSTART: ' + where(site) + ' tiene el núcleo ' + geometry.core + ' y no tiene un codón de inicio después. ATG, GTG y TTG son los tres inicios canónicos; un triplete final AAA o TTT se lee como relleno A/T, no como inicio. Es un aviso, no un error. ' + HECHT + ' ' + HEURISTIC,
        site.line,
        { rbs: site.name, core: geometry.core },
      )];
    }

    const out = [];
    const base = {
      rbs: site.name,
      aligned: geometry.aligned,
      codon: geometry.codon,
      core: geometry.core,
      position: geometry.index + 1,
    };
    if (geometry.codon === 'GTG' || geometry.codon === 'TTG') {
      out.push(diagnostic(
        'W-RBS-ALT',
        'warning',
        'W-RBS-ALT: ' + where(site) + ' inicia en ' + geometry.codon + ' (' + place(geometry) + '). Ringquist et al. vieron AUG mejor que GUG y GUG solo un poco mejor que UUG. Hecht et al. cuentan GTG y TTG entre los tres inicios canónicos, no entre los no canónicos. Es un aviso, no un error, y no es una predicción de expresión. ' + RINGQUIST + ' ' + HECHT,
        site.line,
        base,
      ));
    } else if (geometry.codon !== 'ATG') {
      out.push(diagnostic(
        'W-RBS-NONCANON',
        'warning',
        'W-RBS-NONCANON: ' + where(site) + ' inicia en ' + geometry.codon + ' (' + place(geometry) + '), que no es ATG, GTG ni TTG. Hecht et al. midieron el resto de los codones entre el 0,007% y el 3% respecto del ATG. Esos intervalos no son umbrales. Es un aviso, no un error, y no es una predicción. ' + HECHT + ' ' + HEURISTIC,
        site.line,
        base,
      ));
    }
    if (geometry.aligned < ALIGNED_FLOOR) {
      out.push(diagnostic(
        'W-RBS-SHORT',
        'warning',
        'W-RBS-SHORT: ' + where(site) + ' tiene ' + place(geometry) + '. Queda por debajo de 2 nt, la lectura alineada de los mínimos de Ringquist (3 nt tras UAAGGAGG y 5 nt tras AAGGA). Chen et al. lo atribuyen a la distancia entre el anti-SD y el sitio P. Es un aviso, no un error, y no es una predicción. ' + CHEN + ' ' + RINGQUIST + ' ' + HEURISTIC,
        site.line,
        base,
      ));
    } else if (geometry.aligned > ALIGNED_CEILING) {
      out.push(diagnostic(
        'W-RBS-LONG',
        'warning',
        'W-RBS-LONG: ' + where(site) + ' tiene ' + place(geometry) + '. Queda por encima de 15 nt, el último alineado de la serie Dn. El corte en 15 es heurístico: Chen et al. todavía midieron actividad en ese extremo, y cerca del 15% del máximo con espaciados de 2 o 17 nt. Ese 15% no es un umbral. Es un aviso, no un error, y no es una predicción de expresión. ' + CHEN + ' ' + HEURISTIC,
        site.line,
        base,
      ));
    } else if (geometry.aligned !== ALIGNED_OPT) {
      out.push(diagnostic(
        'I-RBS-SPACE',
        'info',
        'I-RBS-SPACE: ' + where(site) + ' tiene ' + place(geometry) + '. El óptimo medido es 5 nt.' + spacePhrase(geometry.aligned) + ' Es informativo, no un aviso de fallo. ' + CHEN + ' ' + RINGQUIST + ' ' + HEURISTIC,
        site.line,
        base,
      ));
    }
    if (geometry.stop) {
      out.push(diagnostic(
        'W-RBS-STOP',
        'warning',
        'W-RBS-STOP: ' + where(site) + ' tiene el codón ' + geometry.stop + ' inmediatamente después de ' + geometry.codon + '. TAA, TAG y TGA son las paradas del código estándar. Mirar solo ese triplete, y no más adentro del marco, es heurístico. Es un aviso, no un error, y no predice un péptido. ' + HEURISTIC,
        site.line,
        Object.assign({}, base, { stop: geometry.stop }),
      ));
    }
    if (geometry.frames.length) {
      const first = geometry.frames[0];
      const phase = first.inFrame ? 'en fase' : 'fuera de fase';
      out.push(diagnostic(
        'W-RBS-FRAME',
        'warning',
        'W-RBS-FRAME: ' + where(site) + ' tiene otro ' + first.codon + ' ' + phase + ' en el espaciador, en la posición ' + (first.index + 1) + ', además del inicio ' + geometry.codon + '. Hecht et al. diseñaron el espaciador para no crear un inicio canónico en fase ni fuera de fase. Avisar por la presencia es heurístico: no publican una tasa para ese codón. Es un aviso, no un error. ' + HECHT + ' ' + HEURISTIC,
        site.line,
        Object.assign({}, base, { frame: first.codon, inFrame: first.inFrame }),
      ));
    }
    return out;
  }

  function hostNotice(line) {
    return diagnostic(
      'I-RBS',
      'info',
      'I-RBS: hay una secuencia de RBS y no hay organism, host ni codon_host. La geometría Shine-Dalgarno se midió en E. coli; no se emite aviso de espaciado ni de inicio. ' + CHEN,
      line,
      { rbs: null },
    );
  }

  function withheldMessage(site, host) {
    return 'I-RBS: ' + where(site) + ' tiene una geometría de inicio que en E. coli sería un aviso o una nota. El huésped ' + host.token + ' no es E. coli. ' + CHEN + ' ' + RINGQUIST + ' ' + HECHT + ' Esas cifras no se aplican como aviso. ' + HEURISTIC;
  }

  function analyzeSite(site) {
    const geometry = site.reason === 'dna' ? locate(site.dna) : { reason: site.reason };
    return Object.assign({}, site, { geometry: geometry, host: null });
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.sites.length) return emptyReport();
    const sites = parsed.sites.map(analyzeSite);
    const diagnostics = [];
    let missingHost = false;

    sites.forEach(function (site) {
      site.host = chooseHost(parsed.hosts, site.line);
      const host = site.host;
      const marks = problemsOf(site);
      if (!host) {
        if (!missingHost) {
          missingHost = true;
          diagnostics.push(hostNotice(site.line));
        }
        return;
      }
      if (host.kind === 'not-rbs') return;
      const actionable = marks.some(function (item) { return item.code !== 'I-RBS'; });
      if (host.kind !== 'ecoli') {
        if (actionable) {
          diagnostics.push(diagnostic('I-RBS', 'info', withheldMessage(site, host), site.line, { rbs: site.name }));
        }
        return;
      }
      marks.forEach(function (item) { diagnostics.push(item); });
    });

    return { sites: sites, hosts: parsed.hosts, diagnostics: diagnostics };
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    classifyHost: classifyHost,
    locate: locate,
    reverseComplement: reverseComplement,
    CONSENSUS: CONSENSUS,
    SDREF: SDREF,
    CORE_MIN: CORE_MIN,
    REVERSE_MIN: REVERSE_MIN,
    ALIGNED_OPT: ALIGNED_OPT,
    ALIGNED_FLOOR: ALIGNED_FLOOR,
    ALIGNED_CEILING: ALIGNED_CEILING,
    LENGTH_CAP: LENGTH_CAP,
    CHEN: CHEN,
    RINGQUIST: RINGQUIST,
    HECHT: HECHT,
    HEURISTIC: HEURISTIC,
  };
});
