/* CRISPR guide geometry.
   A guide fails on the bench when the spacer is the wrong length for the
   nuclease, still carries the PAM, runs into a Pol III terminator, or
   folds against itself or the scaffold, even when every letter is a base.
   Rule 15 scores rare-codon pauses inside a CDS. Rules 18 and 19 score
   the σ70 spacer and the intrinsic terminator. Rule 29 scores the
   Shine-Dalgarno gap. This module measures the spacer written inside an
   sgrna, grna, or crispr block. It does not rewrite that sequence.

   Sequences are read only inside one of those blocks, in the forms the
   snippets already use:
   - `spacer: "..."`, `guide: "..."`, `sequence: "..."`,
     `sequence name = "..."`, `data: "..."`
   A gene, cds, promoter, terminator, rbs, or a file-level
   `sequence name = "..."` is not a guide. A line `sgrna: name` with no
   block is not one either. Comments are blanked first. The opening brace
   may sit on the next line, with a blank line or a // or slash-star
   comment between the header and the brace, and the spacer may sit on
   the brace line. The literal is read as written.

   Primary measurements, not thresholds this file invented:
   - Fu et al. 2014, Nature Biotechnology 32:279-284, doi:10.1038/nbt.2808.
     Truncated SpCas9 guides of 17 and 18 nt, against the 20 nt spacer.
     This module treats 17–20 nt as the SpCas9 window.
   - Ran et al. 2015, Nature 520:186-191, doi:10.1038/nature14299.
     SaCas9 uses a 21–22 nt spacer and the PAM NNGRRT.
   - Zetsche et al. 2015, Cell 163:759-771, doi:10.1016/j.cell.2015.09.038.
     Cas12a/Cpf1 uses a 20–23 nt spacer and a 5' PAM TTTV.
   - Cong et al. 2013, Science 339:819-823, doi:10.1126/science.1231143,
     and Doench et al. 2014, Nature Biotechnology 32:1262-1267,
     doi:10.1038/nbt.3026. Pol III (U6) terminates at a run of four T, and
     Doench discusses the GC composition of the spacer. The integers
     below 25% and above 75% are not in those papers.
   - Wang et al. 2014, Science 343:80-84, doi:10.1126/science.1246981.
     Extreme GC content of the spacer reduced SpCas9 activity. They do
     not print 25% or 75%.
   - Thyme et al. 2016, Nature Communications 7:11750,
     doi:10.1038/ncomms11750. Spacer nucleotides interact with the SpCas9
     scaffold. They do not print a 7 bp cutoff, and the scaffold prefix
     used here is the first 11 nt of the common SpCas9 repeat,
     GTTTTAGAGCT.

   Heuristics this file declares, because the papers do not print the
   integer:
   - GC under 25% or over 75% is W-CRISPR-GC. 25 and 75 are not warnings.
   - A PAM glued to the spacer: SpCas9 23 nt ending in NGG, SaCas9 27 or
     28 nt ending in NNGRRT, Cas12a 24–27 nt starting with TTTV.
     W-CRISPR-PAM-IN-SPACER then suppresses W-CRISPR-LEN.
   - An internal inverted repeat of at least 6 bp with a loop of at least
     3 nt, or, for SpCas9 only, 7 bp or more of Watson-Crick complementarity
     with GTTTTAGAGCT. A spacer longer than 200 nt is not scanned for the
     internal stem.
   - 21 nt starting with G is inside the SpCas9 window only when the
     promoter is U6, hU6, H1, 7SK, SNR52, or T7. The extra G is the
     transcribed start, not a second measurement.
   - Four T (or U, read as T) is W-CRISPR-POLY-T when the promoter is
     Pol III, when the host is eukaryotic, or when no bacterial host is
     written. An explicit bacterial host without a Pol III promoter does
     not get that warning. A homopolymer of 5 or more, in that bacterial
     case only, is named in I-CRISPR.
   - U6, hU6, H1, 7SK, and SNR52 want a 5' G. T7 wants 5' GG. That note
     is I-CRISPR-5G, not a cutting defect.

   Scientific limit: this rule does not compute genomic off-targets and
   it does not compute an ML score (Rule Set 2, Azimuth, or DeepHF).
   It audits the local geometry of the spacer. When `target:` resolves
   to DNA in this file, or to a literal of at least 23 nt, it also checks
   that the spacer occurs on the + strand or the reverse complement and
   that a canonical PAM sits next to that hit. NAG next to an SpCas9
   spacer is reported as a weak non-canonical PAM and is not a valid site.
   Host names are accent-folded before the bacterial and eukaryotic
   stems are tested. No network. No sequence is rewritten. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioCrisprGuide = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCAFFOLD = 'GTTTTAGAGCT';
  const STEM_MIN = 6;
  const LOOP_MIN = 3;
  const SCAFFOLD_MIN = 7;
  const HAIRPIN_CAP = 200;
  const TARGET_MIN = 23;

  const FU = 'Fu Y, Sander JD, Reyon D, Cascio VM, Joung JK. 2014. Nature Biotechnology 32:279-284. doi:10.1038/nbt.2808: los truncados de SpCas9 de 17 y 18 nt siguen cortando; la ventana que se usa aquí es 17–20 nt.';
  const RAN = 'Ran FA, Cong L, Yan WX, Scott DA, Gootenberg JS, Kriz AJ, Zetsche B, Shalem O, Wu X, Makarova KS, Koonin EV, Sharp PA, Zhang F. 2015. Nature 520:186-191. doi:10.1038/nature14299: SaCas9 usa un espaciador de 21–22 nt y el PAM NNGRRT.';
  const ZETSCHE = 'Zetsche B, Gootenberg JS, Abudayyeh OO, Slaymaker IM, Makarova KS, Essletzbichler P, Volz SE, Joung J, van der Oost J, Regev A, Koonin EV, Zhang F. 2015. Cell 163:759-771. doi:10.1016/j.cell.2015.09.038: Cas12a/Cpf1 usa un espaciador de 20–23 nt y un PAM 5′ TTTV.';
  const CONG = 'Cong L, Ran FA, Cox D, Lin S, Barretto R, Habib N, Hsu PD, Wu X, Jiang W, Marraffini LA, Zhang F. 2013. Science 339:819-823. doi:10.1126/science.1231143: la terminación de Pol III en una tanda de T.';
  const DOENCH = 'Doench JG, Hartenian E, Graham DB, Tothova Z, Hegde M, Smith I, Sullender M, Ebert BL, Xavier RJ, Root DE. 2014. Nature Biotechnology 32:1262-1267. doi:10.1038/nbt.3026: el contenido de GC del espaciador entra en la actividad, y una tanda TTTT corta la transcripción de U6. El artículo no imprime el corte del 25% ni el del 75%.';
  const WANG = 'Wang T, Wei JJ, Sabatini DM, Lander ES. 2014. Science 343:80-84. doi:10.1126/science.1246981: el GC extremo del espaciador bajó la actividad de SpCas9. No publican 25% ni 75%.';
  const THYME = 'Thyme SB, Akhmetova L, Montague TG, Valen E, Schier AF. 2016. Nature Communications 7:11750. doi:10.1038/ncomms11750: nucleótidos del espaciador interaccionan con el scaffold de SpCas9. No fijan un corte de 7 pb. GTTTTAGAGCT es el inicio del repeat habitual, no una secuencia que el artículo aisle como umbral.';
  const HEURISTIC = 'Es heurístico: avisar por GC <25% o >75%; tratar como PAM pegado un SpCas9 de 23 nt que termina en NGG, un SaCas9 de 27–28 nt que termina en NNGRRT, o un Cas12a de 24–27 nt que empieza por TTTV; no duplicar W-CRISPR-LEN cuando ese PAM pegado ya se emitió; aceptar 21 nt que empiece por G solo con promotor U6, hU6, H1, 7SK, SNR52 o T7; marcar un tallo invertido-complementario de al menos 6 pb con bucle de al menos 3 nt, y no escanear ese tallo por encima de 200 nt; marcar, solo en SpCas9, 7 pb o más complementarias a GTTTTAGAGCT; emitir W-CRISPR-POLY-T por TTTT o UUUU con promotor Pol III, con huésped eucariota o sin huésped bacteriano explícito, y callarlo si el huésped es bacteriano y el promotor no es Pol III; mencionar un homopolímero de 5 o más solo en ese caso bacteriano, dentro de I-CRISPR; anotar la G 5′ de U6/H1/7SK/SNR52 y el GG de T7 como I-CRISPR-5G. No calcula off-targets genómicos ni una puntuación ML (Rule Set 2, Azimuth o DeepHF).';

  const CITE = {
    fu: FU,
    ran: RAN,
    zetsche: ZETSCHE,
    cong: CONG,
    doench: DOENCH,
    wang: WANG,
    thyme: THYME,
    heuristic: HEURISTIC,
  };

  function emptyReport() {
    return { guides: [], hosts: [], diagnostics: [] };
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

  function foldToken(token) {
    return String(token || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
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

  function revcomp(seq) {
    const table = { A: 'T', C: 'G', G: 'C', T: 'A' };
    let out = '';
    for (let i = seq.length - 1; i >= 0; i -= 1) out += table[seq[i]] || '';
    return out;
  }

  function classifyHost(token) {
    const raw = cleanToken(token);
    if (!raw) return null;
    const folded = foldToken(raw);
    if (!folded) return null;
    const bacterial = ['escherichia', 'ecoli', 'coli', 'k12', 'mg1655', 'bl21', 'bacillus', 'pseudomonas', 'bacteria', 'subtilis', 'putida', 'natriegens', 'glutamicum', 'lactis', 'typhimurium', 'vibrio', 'salmonella', 'lactococcus', 'streptomyces', 'streptococcus', 'staphylococcus', 'mycobacter', 'mycoplasma', 'synechoc', 'agrobacter', 'rhizobium', 'top10', 'dh10', 'jm109', 'w3110', 'nissle', 'rel606', 'bw25113'];
    const bacteria = bacterial.some(function (stem) { return folded.includes(stem); }) || folded.startsWith('dh5');
    if (bacteria) return { token: raw, kind: 'bacteria', folded: folded };
    const eukaryotic = ['cerevisiae', 'yeast', 'levadura', 'pastoris', 'komagataella', 'lipolytica', 'marxianus', 'pombe', 'human', 'humano', 'sapiens', 'mammal', 'mamifer', 'hek', 'cho', 'hela', 'jurkat', 'ipsc', 'plant', 'planta', 'arabidopsis', 'thaliana', 'benthamiana', 'nicotiana', 'chlamydomonas', 'physcomitrella', 'griseus'];
    if (eukaryotic.some(function (stem) { return folded.includes(stem); })) {
      return { token: raw, kind: 'eukaryote', folded: folded };
    }
    return { token: raw, kind: 'other', folded: folded };
  }

  function classifyNuclease(token) {
    const raw = cleanToken(token);
    const folded = foldToken(raw);
    if (!folded) return { kind: 'sp', name: 'SpCas9', token: 'SpCas9', recognized: true, explicit: false };
    if (folded.includes('sacas9')) return { kind: 'sa', name: 'SaCas9', token: raw, recognized: true, explicit: true };
    if (folded.includes('cas12') || folded.includes('cpf1')) {
      return { kind: 'cas12', name: 'Cas12a', token: raw, recognized: true, explicit: true };
    }
    if (folded.includes('dcas9') || folded.includes('spcas9') || folded.includes('cas9')) {
      return { kind: 'sp', name: folded.includes('dcas9') ? 'dCas9' : 'SpCas9', token: raw, recognized: true, explicit: true };
    }
    return { kind: 'sp', name: 'SpCas9', token: raw, recognized: false, explicit: true };
  }

  function classifyPromoter(token) {
    const raw = cleanToken(token);
    const folded = foldToken(raw);
    const pol3 = folded === 'u6' || folded === 'hu6' || folded === 'h1' || folded === '7sk' || folded === 'snr52';
    const t7 = folded === 't7' || folded === 'pt7';
    return { token: raw, folded: folded, pol3: pol3, t7: t7 };
  }

  function nucleaseLabel(nuclease) {
    if (nuclease.kind === 'sa') return 'SaCas9';
    if (nuclease.kind === 'cas12') return 'Cas12a';
    if (nuclease.name === 'dCas9') return 'dCas9 (geometría SpCas9)';
    return 'SpCas9';
  }

  function rangeText(kind) {
    if (kind === 'sa') return '21–22 nt (Ran et al. 2015)';
    if (kind === 'cas12') return '20–23 nt (Zetsche et al. 2015)';
    return '17–20 nt (Fu et al. 2014); 21 nt que empieza por G solo con promotor U6, hU6, H1, 7SK, SNR52 o T7';
  }

  function lengthOk(dna, kind, promoter) {
    const n = dna.length;
    if (kind === 'sa') return n >= 21 && n <= 22;
    if (kind === 'cas12') return n >= 20 && n <= 23;
    if (n >= 17 && n <= 20) return true;
    if (n === 21 && dna.charAt(0) === 'G' && promoter && (promoter.pol3 || promoter.t7)) return true;
    return false;
  }

  function pamStuck(dna, kind) {
    if (kind === 'sa') {
      if ((dna.length === 27 || dna.length === 28) && /^[ACGT]{2}G[AG]{2}T$/.test(dna.slice(-6))) return dna.slice(-6);
      return '';
    }
    if (kind === 'cas12') {
      if (dna.length >= 24 && dna.length <= 27 && /^TTT[ACG]/.test(dna)) return dna.slice(0, 4);
      return '';
    }
    if (dna.length === 23 && /^[ACGT]GG$/.test(dna.slice(-3))) return dna.slice(-3);
    return '';
  }

  function gcCount(dna) {
    let n = 0;
    for (let i = 0; i < dna.length; i += 1) if (dna[i] === 'G' || dna[i] === 'C') n += 1;
    return n;
  }

  function gcPercent(dna) {
    if (!dna) return 0;
    return (gcCount(dna) * 100) / dna.length;
  }

  function formatGc(dna) {
    const rounded = Math.round(gcPercent(dna) * 10) / 10;
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded));
    return rounded.toFixed(1).replace('.', ',');
  }

  function gcBand(dna) {
    const gc = gcCount(dna);
    const n = dna.length;
    if (!n) return '';
    if (gc * 4 < n) return 'low';
    if (gc * 4 > n * 3) return 'high';
    return '';
  }

  function homopolymer(dna) {
    const match = String(dna || '').match(/A{5,}|C{5,}|G{5,}|T{5,}/);
    return match ? match[0] : '';
  }

  function hasPolyT(raw) {
    return /T{4,}/.test(String(raw || '').toUpperCase().replace(/U/g, 'T'));
  }

  function findHairpin(dna) {
    if (!dna || dna.length > HAIRPIN_CAP) return null;
    let best = null;
    const maxStem = Math.floor((dna.length - LOOP_MIN) / 2);
    for (let stem = STEM_MIN; stem <= maxStem; stem += 1) {
      for (let i = 0; i + stem * 2 + LOOP_MIN <= dna.length; i += 1) {
        const left = dna.slice(i, i + stem);
        const mate = revcomp(left);
        const rightStartMin = i + stem + LOOP_MIN;
        const rightStartMax = dna.length - stem;
        for (let r = rightStartMin; r <= rightStartMax; r += 1) {
          if (dna.slice(r, r + stem) !== mate) continue;
          const loop = r - (i + stem);
          if (!best || stem > best.stem || (stem === best.stem && loop < best.loop) || (stem === best.stem && loop === best.loop && i < best.index)) {
            best = { stem: stem, loop: loop, index: i, left: left };
          }
        }
      }
    }
    return best;
  }

  function findScaffold(dna) {
    for (let len = SCAFFOLD.length; len >= SCAFFOLD_MIN; len -= 1) {
      for (let i = 0; i + len <= SCAFFOLD.length; i += 1) {
        const piece = SCAFFOLD.slice(i, i + len);
        const mate = revcomp(piece);
        const at = dna.indexOf(mate);
        if (at >= 0) return { piece: piece, mate: mate, index: at, length: len };
      }
    }
    return null;
  }

  function canonicalPam(pam, kind) {
    if (kind === 'sa') return /^[ACGT]{2}G[AG]{2}T$/.test(pam);
    if (kind === 'cas12') return /^TTT[ACG]$/.test(pam);
    return /^[ACGT]GG$/.test(pam);
  }

  function weakPam(pam, kind) {
    return kind === 'sp' && /^[ACGT]AG$/.test(pam);
  }

  function pamAt(seq, at, spacerLen, kind) {
    if (kind === 'cas12') {
      if (at < 4) return '';
      return seq.slice(at - 4, at);
    }
    const pamLen = kind === 'sa' ? 6 : 3;
    const start = at + spacerLen;
    if (start + pamLen > seq.length) return '';
    return seq.slice(start, start + pamLen);
  }

  function pushHit(found, seq, at, spacerLen, kind, strand, targetLen) {
    const pam = pamAt(seq, at, spacerLen, kind);
    const position = strand === '+' ? at + 1 : (targetLen - at - spacerLen) + 1;
    found.push({
      strand: strand,
      position: position,
      pam: pam,
      canonical: canonicalPam(pam, kind),
      weak: weakPam(pam, kind),
    });
  }

  function findSites(target, spacer, kind) {
    const found = [];
    if (!target || !spacer || spacer.length > target.length) return found;
    let from = 0;
    while (from + spacer.length <= target.length) {
      const at = target.indexOf(spacer, from);
      if (at < 0) break;
      pushHit(found, target, at, spacer.length, kind, '+', target.length);
      from = at + 1;
    }
    const rc = revcomp(target);
    from = 0;
    while (from + spacer.length <= rc.length) {
      const at = rc.indexOf(spacer, from);
      if (at < 0) break;
      pushHit(found, rc, at, spacer.length, kind, '-', target.length);
      from = at + 1;
    }
    found.sort(function (a, b) {
      if (a.position !== b.position) return a.position - b.position;
      if (a.strand !== b.strand) return a.strand < b.strand ? -1 : 1;
      return 0;
    });
    return found;
  }

  function pureDna(raw) {
    const compact = String(raw || '').replace(/\s+/g, '');
    if (!compact || /[^ACGTUacgtu]/.test(compact)) return '';
    return compact.toUpperCase().replace(/U/g, 'T');
  }

  function inspectSpacer(raw) {
    const compact = String(raw || '').replace(/\s+/g, '');
    if (!compact) return { empty: true, raw: '' };
    const bad = compact.match(/[^ACGTUacgtu]/g);
    if (bad) {
      const unique = [];
      bad.forEach(function (ch) {
        const up = ch.toUpperCase();
        if (unique.indexOf(up) < 0) unique.push(up);
      });
      return { empty: false, impure: true, raw: compact, bad: unique };
    }
    return { empty: false, impure: false, raw: compact, dna: compact.toUpperCase().replace(/U/g, 'T') };
  }

  function fieldAt(body, labelRe) {
    const re = new RegExp('(?:^|[\\n{;])\\s*' + labelRe + '\\s*[:=]\\s*', 'i');
    const match = re.exec(body);
    if (!match) return null;
    const rest = body.slice(match.index + match[0].length);
    const quoted = rest.match(/^(["'])([^"']*)\1/);
    if (quoted) {
      return {
        raw: quoted[2],
        offset: match.index + match[0].length + 1,
      };
    }
    const bare = rest.match(/^[^\n}]*/);
    if (!bare) return null;
    const token = bare[0].trim();
    if (!token) return null;
    return {
      raw: token,
      offset: match.index + match[0].length + bare[0].indexOf(token),
    };
  }

  function readSpacer(body) {
    const labels = ['spacer', 'guide', 'sequence(?:\\s+[A-Za-z_][\\w]*)?', 'data'];
    for (let i = 0; i < labels.length; i += 1) {
      const found = fieldAt(body, labels[i]);
      if (found && String(found.raw || '').replace(/\s+/g, '')) return found;
    }
    return null;
  }

  function catalogOf(source) {
    const map = new Map();
    const named = /^\s*sequence\s+([A-Za-z_][\w]*)\s*=\s*(["'])([^"']*)\2/gim;
    let match;
    while ((match = named.exec(source))) {
      const dna = pureDna(match[3]);
      if (dna) map.set(match[1], dna);
    }
    const open = /^\s*(?:gene|sequence|cds)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    while ((match = open.exec(source))) {
      const name = match[1];
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      open.lastIndex = end;
      if (!name || map.has(name)) continue;
      const body = source.slice(braceAt, end);
      const literal = fieldAt(body, '(?:sequence|data)');
      if (!literal) continue;
      const dna = pureDna(literal.raw);
      if (dna) map.set(name, dna);
    }
    return map;
  }

  function resolveTarget(raw, catalog) {
    const text = cleanToken(raw);
    if (!text) return null;
    if (catalog.has(text)) return { dna: catalog.get(text), via: text, missing: false };
    const folded = text.toLowerCase();
    const names = Array.from(catalog.keys());
    for (let i = 0; i < names.length; i += 1) {
      if (names[i].toLowerCase() === folded) return { dna: catalog.get(names[i]), via: names[i], missing: false };
    }
    const dna = pureDna(text);
    if (dna && dna.length >= TARGET_MIN) return { dna: dna, via: 'literal', missing: false };
    return { dna: '', via: text, missing: true };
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

  function parseSource(text) {
    const source = uncomment(text);
    const hosts = collectHosts(source);
    const catalog = catalogOf(source);
    const guides = [];
    const open = /^\s*(sgrna|grna|crispr)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const spacer = readSpacer(body);
      if (!spacer) continue;
      const inspected = inspectSpacer(spacer.raw);
      if (inspected.empty) continue;
      const nuclease = classifyNuclease((fieldAt(body, 'nuclease') || fieldAt(body, 'cas') || fieldAt(body, 'enzyme') || {}).raw || '');
      const promoter = classifyPromoter((fieldAt(body, 'promoter') || {}).raw || '');
      const targetField = fieldAt(body, 'target');
      const pamField = fieldAt(body, 'pam');
      const at = braceAt + spacer.offset;
      const guide = {
        keyword: match[1].toLowerCase(),
        name: match[2] || match[1].toLowerCase(),
        raw: inspected.raw,
        dna: inspected.dna || '',
        impure: !!inspected.impure,
        bad: inspected.bad || [],
        line: lineOf(source, at),
        nuclease: nuclease,
        promoter: promoter,
        pamNote: pamField ? cleanToken(pamField.raw) : '',
        target: null,
      };
      if (targetField) guide.target = resolveTarget(targetField.raw, catalog);
      guides.push(guide);
    }
    return { guides: guides, hosts: hosts };
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
    }, extra || {});
  }

  function where(guide) {
    return 'el guía ' + guide.name + ' (línea ' + guide.line + ')';
  }

  function pamPhrase(kind) {
    if (kind === 'sa') return '3′ NNGRRT';
    if (kind === 'cas12') return '5′ TTTV';
    return '3′ NGG';
  }

  function sitePhrase(site) {
    const pam = site.pam || 'sin PAM adyacente';
    return 'hebra ' + site.strand + ' posición ' + site.position + ' PAM ' + pam;
  }

  function polyTReason(guide, host) {
    if (guide.promoter && guide.promoter.pol3) {
      return 'El promotor ' + (guide.promoter.token || 'Pol III') + ' es Pol III y termina en una tanda de cuatro T.';
    }
    if (host && host.kind === 'eukaryote') {
      return 'El huésped ' + host.token + ' es eucariota; un guía en ese huésped se transcribe casi siempre desde Pol III, que termina en cuatro T.';
    }
    return 'No hay un huésped bacteriano explícito; cuatro T es la terminación de Pol III.';
  }

  function fivePrime(guide) {
    const promoter = guide.promoter;
    if (!promoter || !guide.dna) return '';
    if (promoter.pol3 && guide.dna.charAt(0) !== 'G') return 'pol3';
    if (promoter.t7 && guide.dna.slice(0, 2) !== 'GG') return 't7';
    return '';
  }

  function problemsOf(guide, host) {
    const out = [];
    const base = { guide: guide.name, nuclease: guide.nuclease.name };
    if (guide.impure) {
      out.push(diagnostic(
        'W-CRISPR-CHARS',
        'warning',
        'W-CRISPR-CHARS: ' + where(guide) + ' contiene caracteres fuera de A/C/G/T/U (' + guide.bad.join(', ') + '). Un código IUPAC ambiguo o un texto que no es nucleótido no entra en la geometría. Es un aviso, no un error. ' + HEURISTIC,
        guide.line,
        Object.assign({}, base, { chars: guide.bad.slice() }),
      ));
      return out;
    }

    const dna = guide.dna;
    const kind = guide.nuclease.kind;
    const stuck = pamStuck(dna, kind);
    if (stuck) {
      const wherePam = kind === 'cas12' ? 'empieza por ' + stuck : 'termina en ' + stuck;
      out.push(diagnostic(
        'W-CRISPR-PAM-IN-SPACER',
        'warning',
        'W-CRISPR-PAM-IN-SPACER: ' + where(guide) + ' tiene ' + dna.length + ' nt y ' + wherePam + '. Ese patrón es un PAM ' + pamPhrase(kind) + ' pegado al espaciador. No se emite W-CRISPR-LEN además de este aviso. ' + (kind === 'sa' ? RAN : kind === 'cas12' ? ZETSCHE : FU) + ' ' + HEURISTIC,
        guide.line,
        Object.assign({}, base, { length: dna.length, pam: stuck }),
      ));
    } else if (!lengthOk(dna, kind, guide.promoter)) {
      out.push(diagnostic(
        'W-CRISPR-LEN',
        'warning',
        'W-CRISPR-LEN: ' + where(guide) + ' tiene ' + dna.length + ' nt. El rango de ' + nucleaseLabel(guide.nuclease) + ' es ' + rangeText(kind) + '. Es un aviso, no un error. ' + (kind === 'sa' ? RAN : kind === 'cas12' ? ZETSCHE : FU),
        guide.line,
        Object.assign({}, base, { length: dna.length }),
      ));
    }

    const bacterialQuiet = host && host.kind === 'bacteria' && !(guide.promoter && guide.promoter.pol3);
    if (hasPolyT(guide.raw) && !bacterialQuiet) {
      out.push(diagnostic(
        'W-CRISPR-POLY-T',
        'warning',
        'W-CRISPR-POLY-T: ' + where(guide) + ' contiene TTTT (UUUU se lee igual). ' + polyTReason(guide, host) + ' Cong et al. 2013 y Doench et al. 2014 describen esa terminación. Es un aviso, no un error. ' + CONG + ' ' + DOENCH,
        guide.line,
        Object.assign({}, base, { length: dna.length }),
      ));
    }

    const band = gcBand(dna);
    if (band) {
      const edge = band === 'low' ? 'por debajo del 25%' : 'por encima del 75%';
      out.push(diagnostic(
        'W-CRISPR-GC',
        'warning',
        'W-CRISPR-GC: ' + where(guide) + ' tiene un ' + formatGc(dna) + '% de GC, ' + edge + '. El corte en 25% y en 75% es una heurística declarada. Wang et al. 2014 vieron que el GC extremo baja la actividad y no imprimen estos enteros. Doench et al. 2014 usan el GC sin este umbral. No es una puntuación ML. ' + WANG + ' ' + DOENCH + ' ' + HEURISTIC,
        guide.line,
        Object.assign({}, base, { gc: formatGc(dna), band: band }),
      ));
    }

    if (dna.length > HAIRPIN_CAP) guide.hairpinSkipped = true;
    const hairpin = findHairpin(dna);
    const scaffold = kind === 'sp' ? findScaffold(dna) : null;
    if (hairpin || scaffold) {
      let detail = '';
      if (hairpin) {
        detail += 'Tiene un tallo invertido-complementario de ' + hairpin.stem + ' pb (' + hairpin.left + ') con un bucle de ' + hairpin.loop + ' nt, empezando en la posición ' + (hairpin.index + 1) + ' del espaciador. ';
      }
      if (scaffold) {
        detail += 'Tiene ' + scaffold.length + ' pb (' + scaffold.mate + ') complementarias a ' + scaffold.piece + ' dentro de GTTTTAGAGCT, el inicio del scaffold de SpCas9: secuestro del scaffold. ';
      }
      out.push(diagnostic(
        'W-CRISPR-HAIRPIN',
        'warning',
        'W-CRISPR-HAIRPIN: ' + where(guide) + '. ' + detail + 'El tallo de 6 pb, el bucle de 3 nt y las 7 pb contra el scaffold son heurísticos. Thyme et al. 2016 describen la interacción espaciador-scaffold y no fijan esos enteros. Es un aviso, no un error. ' + THYME + ' ' + HEURISTIC,
        guide.line,
        Object.assign({}, base, {
          stem: hairpin ? hairpin.stem : 0,
          loop: hairpin ? hairpin.loop : 0,
          scaffold: scaffold ? scaffold.mate : '',
        }),
      ));
    } else if (dna.length > HAIRPIN_CAP) {
      guide.hairpinSkipped = true;
    }

    if (guide.target && !guide.target.missing && guide.target.dna) {
      const sites = findSites(guide.target.dna, dna, kind);
      const valid = sites.filter(function (site) { return site.canonical; });
      const weak = sites.filter(function (site) { return site.weak; });
      guide.sites = sites;
      if (!sites.length) {
        out.push(diagnostic(
          'W-CRISPR-NO-TARGET',
          'warning',
          'W-CRISPR-NO-TARGET: ' + where(guide) + ' no aparece en la hebra + ni en el complemento inverso de la diana declarada. La búsqueda no sale de esa secuencia. Es un aviso, no un error. ' + HEURISTIC,
          guide.line,
          Object.assign({}, base, { hits: 0 }),
        ));
      } else if (!valid.length) {
        const weakNote = weak.length
          ? ' Se halló PAM débil no canónico NAG (' + weak.map(sitePhrase).join('; ') + '). NAG no cuenta como sitio válido.'
          : ' Ninguna coincidencia tiene un PAM canónico ' + pamPhrase(kind) + ' adyacente.';
        out.push(diagnostic(
          'W-CRISPR-BAD-PAM',
          'warning',
          'W-CRISPR-BAD-PAM: ' + where(guide) + ' aparece en la diana, y ninguna coincidencia tiene el PAM canónico adyacente (' + pamPhrase(kind) + ').' + weakNote + ' Es un aviso, no un error. ' + (kind === 'sa' ? RAN : kind === 'cas12' ? ZETSCHE : FU),
          guide.line,
          Object.assign({}, base, { hits: sites.length, weak: weak.length }),
        ));
      } else if (valid.length >= 2) {
        out.push(diagnostic(
          'W-CRISPR-MULTI-TARGET',
          'warning',
          'W-CRISPR-MULTI-TARGET: ' + where(guide) + ' tiene ' + valid.length + ' sitios con PAM canónico en la misma diana declarada: ' + valid.map(sitePhrase).join('; ') + '. Esto cuenta sitios dentro de esa secuencia, no off-targets genómicos. Es un aviso, no un error. ' + HEURISTIC,
          guide.line,
          Object.assign({}, base, { hits: valid.length }),
        ));
      } else {
        const site = valid[0];
        out.push(diagnostic(
          'I-CRISPR-TARGET',
          'info',
          'I-CRISPR-TARGET: ' + where(guide) + ' coincide una vez con la diana, hebra ' + site.strand + ', posición ' + site.position + ' (1-based, inicio del protospacer en la secuencia escrita 5′→3′), PAM ' + site.pam + '. La búsqueda es solo la secuencia declarada en este archivo.',
          guide.line,
          Object.assign({}, base, { strand: site.strand, position: site.position, pam: site.pam }),
        ));
      }
    }
    return out;
  }

  function summaryOf(guide, host) {
    const bits = [];
    bits.push('I-CRISPR: ' + where(guide) + ' es ' + nucleaseLabel(guide.nuclease));
    if (!guide.nuclease.recognized) {
      bits.push('el nombre «' + guide.nuclease.token + '» no es SpCas9, SaCas9 ni Cas12a, así que se usa la geometría SpCas9');
    }
    if (guide.impure) {
      bits.push('el literal no es A/C/G/T/U y no se mide longitud, GC, PAM ni horquilla');
    } else {
      bits.push('espaciador de ' + guide.dna.length + ' nt, GC ' + formatGc(guide.dna) + '%');
      if (lengthOk(guide.dna, guide.nuclease.kind, guide.promoter) && guide.dna.length === 21 && guide.nuclease.kind === 'sp') {
        bits.push('la longitud 21 nt empieza por G con promotor ' + (guide.promoter.token || '') + ' y no se emite W-CRISPR-LEN');
      }
      const run = homopolymer(guide.dna);
      const bacterialQuiet = host && host.kind === 'bacteria' && !(guide.promoter && guide.promoter.pol3);
      if (bacterialQuiet && run) {
        bits.push('hay un homopolímero de ' + run.length + ' bases (' + run + '); no se emite W-CRISPR-POLY-T porque el huésped es bacteriano y el promotor no es Pol III');
      }
      if (guide.hairpinSkipped) {
        bits.push('el espaciador pasa de ' + HAIRPIN_CAP + ' nt y no se escanea el tallo interno');
      }
    }
    if (guide.promoter && guide.promoter.token) bits.push('promotor ' + guide.promoter.token);
    if (guide.pamNote) bits.push('PAM anotado ' + guide.pamNote);
    if (guide.target && guide.target.missing) {
      bits.push('target: ' + guide.target.via + ' no se resolvió a una secuencia de este archivo ni a un literal de al menos ' + TARGET_MIN + ' nt');
    }
    bits.push('Esta regla no calcula off-targets genómicos ni puntuaciones ML (Rule Set 2, Azimuth o DeepHF). ' + HEURISTIC);
    return bits.map(function (bit) {
      const trimmed = String(bit || '').trim();
      if (!trimmed) return '';
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    }).filter(Boolean).join('. ').replace(/\.\./g, '.');
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.guides.length) return emptyReport();
    const diagnostics = [];
    parsed.guides.forEach(function (guide) {
      const host = chooseHost(parsed.hosts, guide.line);
      guide.host = host;
      problemsOf(guide, host).forEach(function (item) { diagnostics.push(item); });
      const five = fivePrime(guide);
      if (five === 'pol3') {
        diagnostics.push(diagnostic(
          'I-CRISPR-5G',
          'info',
          'I-CRISPR-5G: el promotor ' + guide.promoter.token + ' transcribe desde una G y ' + where(guide) + ' empieza por ' + guide.dna.charAt(0) + '. Es informativo: esa G puede ser el nucleótido de inicio y no forma parte del apareamiento con la diana. No es un fallo de corte.',
          guide.line,
          { guide: guide.name, promoter: guide.promoter.token },
        ));
      } else if (five === 't7') {
        diagnostics.push(diagnostic(
          'I-CRISPR-5G',
          'info',
          'I-CRISPR-5G: el promotor T7 inicia en GG y ' + where(guide) + ' empieza por ' + guide.dna.slice(0, 2) + '. Es informativo: las dos G pueden ser el inicio de la transcripción. No es un fallo de corte.',
          guide.line,
          { guide: guide.name, promoter: guide.promoter.token },
        ));
      }
      diagnostics.push(diagnostic(
        'I-CRISPR',
        'info',
        summaryOf(guide, host),
        guide.line,
        {
          guide: guide.name,
          nuclease: guide.nuclease.name,
          length: guide.dna.length,
          gc: guide.impure ? '' : formatGc(guide.dna),
        },
      ));
    });
    return { guides: parsed.guides, hosts: parsed.hosts, diagnostics: diagnostics };
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    classifyHost: classifyHost,
    classifyNuclease: classifyNuclease,
    classifyPromoter: classifyPromoter,
    findSites: findSites,
    findHairpin: findHairpin,
    findScaffold: findScaffold,
    revcomp: revcomp,
    gcPercent: gcPercent,
    SCAFFOLD: SCAFFOLD,
    FU: FU,
    RAN: RAN,
    ZETSCHE: ZETSCHE,
    CONG: CONG,
    DOENCH: DOENCH,
    WANG: WANG,
    THYME: THYME,
    HEURISTIC: HEURISTIC,
    CITE: CITE,
  };
});
