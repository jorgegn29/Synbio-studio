/* PCR primer-pair audit.
   A PCR fails on the bench when a primer is the wrong length, the GC
   fraction or the nearest-neighbor Tm sits outside the usual window,
   the two primers of a pair melt more than a few degrees apart, the
   3' end is a GC clamp or a homopolymer, the 3' ends dimerize, the
   oligo folds into a hairpin, or a declared template does not carry
   a unique convergent binding site. Rule 3 scores Gibson overlap Tm.
   Rule 15 scores rare-codon pauses. Rules 18, 19 and 29 score the
   σ70 spacer, the intrinsic terminator and the Shine-Dalgarno gap.
   Rule 30 scores a CRISPR spacer. Rule 31 scores a fusion frame.
   This module audits primers written inside a pcr or primers block.
   It does not rewrite them.

   Primers are read only inside a pcr or primers block, named or not:
   - `forward:`, `fwd:`, `f:`, `reverse:`, `rev:`, `r:`, `primer:`
   Optional fields: `template:`, `anneal:`, `ta:`.
   A gene, cds line, promoter, or a file-level `sequence name = "..."`
   is not a PCR assay. A line `pcr: name` with no block is not one
   either. Comments are blanked first. The opening brace may sit on
   the next line, with a blank line or a // or slash-star comment
   between the header and the brace, and a primer may sit on the
   brace line. The literal is read as written. A value may be quoted
   or bare, or it may name a `sequence name = "..."` declared in the
   same file. A 5' cloning tail is split on the first `|` or `+`:
   `gcggccgc|ATGGTGAGCAAGGGCGAGGA` keeps `gcggccgc` as tail5 and
   `ATGGTGAGCAAGGGCGAGGA` as the binding region. Tm, GC, binding
   length and the template search use the binding region. 3' dimers
   and hairpins scan the whole oligo (tail plus binding, separator
   removed).

   Primary measurements, not thresholds this file invented:
   - SantaLucia J Jr. 1998. PNAS 95(4):1460-1465.
     doi:10.1073/pnas.95.4.1460. Unified DNA nearest-neighbor
     parameters: ΔH° in kcal/mol and ΔS° in cal/(mol·K) for the ten
     Watson-Crick dimers, plus terminal initiation (G·C: ΔH° 0.1,
     ΔS° −2.8; A·T: ΔH° 2.3, ΔS° 4.1). Salt correction of entropy:
     ΔS°([Na+]) = ΔS°(1 M NaCl) + 0.368 × N × ln[Na+], where N is
     the oligo length minus 1 (phosphates per strand). Tm of a
     non-self-complementary oligo at 50 mM Na+/K+ and 250 nM primer
     uses C_T/4.
   - Owczarzy R, You Y, Moreira BG, Manthey JA, Huang L, Behlke MA,
     Walder JA. 2004. Biochemistry 43(12):3537-3554.
     doi:10.1021/bi034621r. Melting depends on monovalent salt and
     on divalent cations. This module does not apply that Mg2+
     correction.
   - Dieffenbach CW, Lowe TM, Dveksler GS. 1993. PCR Methods Appl.
     3:S30-S37. doi:10.1101/gr.3.3.s30. Primer length, GC, matched
     Tm and the 3' end as practical PCR design criteria. The paper
     does not print 18–35 nt, 35–65% GC, 50–72 °C or ΔTm 5 °C.
   - Untergasser A, Cutcutache I, Koressaar T, Ye J, Faircloth BC,
     Remm M, Rozen SG. 2012. Nucleic Acids Res. 40(15):e115.
     doi:10.1093/nar/gks596. Primer3 design constraints for length,
     GC, Tm, Tm difference and 3' complementarity. The integers
     below are declared heuristics, not Primer3 defaults copied
     as a certificate.

   Heuristics this file declares, because the papers do not print
   the integer:
   - Binding length under 18 nt or over 35 nt is W-PCR-LEN.
   - GC of the binding region under 35% or over 65% is W-PCR-GC.
   - Nearest-neighbor Tm under 50 °C or over 72 °C is W-PCR-TM-RANGE.
   - |Tm_fwd − Tm_rev| over 5 °C is W-PCR-TM-DIFF.
   - More than 3 G/C in the last 5 nt of the 3' end (4 or 5 of 5),
     or a 3' homopolymer of 4 or more identical bases, is W-PCR-3END.
   - A 3' self-dimer or a 3' heterodimer with at least 5 contiguous
     complementary base pairs anchored in the last 6 nt of the 3'
     end of at least one primer is W-PCR-DIMER.
   - An internal inverted-complement stem of at least 5 bp with a
     loop of at least 3 nt is W-PCR-HAIRPIN.

   Scientific honesty: Tm is the standard nearest-neighbor value at
   50 mM monovalent cations and 250 nM primer, WITHOUT a correction
   for Mg2+, dNTPs, DMSO, betaine or proprietary buffers (Q5 or
   Phusion from NEB, whose effective Tm is often higher). Binding
   is an exact match against the `template:` declared in the same
   file. This rule does not BLAST and does not search off-target
   sites in a complete genome. No network. No sequence is rewritten. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioPrimerPair = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const NA_M = 0.05;
  const OLIGO_M = 250e-9;
  const R_CAL = 1.987;
  const LEN_MIN = 18;
  const LEN_MAX = 35;
  const GC_MIN = 35;
  const GC_MAX = 65;
  const TM_MIN = 50;
  const TM_MAX = 72;
  const TM_DIFF = 5;
  const END_GC_MAX = 3;
  const HOMOPOLY = 4;
  const DIMER_MIN = 5;
  const DIMER_ANCHOR = 6;
  const STEM_MIN = 5;
  const LOOP_MIN = 3;

  const NN = {
    AA: { dH: -7.9, dS: -22.2 },
    TT: { dH: -7.9, dS: -22.2 },
    AT: { dH: -7.2, dS: -20.4 },
    TA: { dH: -7.2, dS: -21.3 },
    CA: { dH: -8.5, dS: -22.7 },
    TG: { dH: -8.5, dS: -22.7 },
    GT: { dH: -8.4, dS: -22.4 },
    AC: { dH: -8.4, dS: -22.4 },
    CT: { dH: -7.8, dS: -21.0 },
    AG: { dH: -7.8, dS: -21.0 },
    GA: { dH: -8.2, dS: -22.2 },
    TC: { dH: -8.2, dS: -22.2 },
    CG: { dH: -10.6, dS: -27.2 },
    GC: { dH: -9.8, dS: -24.4 },
    GG: { dH: -8.0, dS: -19.9 },
    CC: { dH: -8.0, dS: -19.9 },
  };

  const SANTALUCIA = 'SantaLucia J Jr. 1998. PNAS 95(4):1460-1465. doi:10.1073/pnas.95.4.1460: parámetros unificados nearest-neighbor de ADN (ΔH° en kcal/mol y ΔS° en cal/(mol·K), iniciación terminal G·C y A·T) y corrección salina de cationes monovalentes. Aquí: 50 mM Na⁺/K⁺ y 250 nM de cebador no autocomplementario (C_T/4).';
  const OWCZARZY = 'Owczarzy R, You Y, Moreira BG, Manthey JA, Huang L, Behlke MA, Walder JA. 2004. Biochemistry 43(12):3537-3554. doi:10.1021/bi034621r: la Tm depende de la salinidad y de los cationes divalentes. Esta regla no aplica la corrección de Mg²⁺.';
  const DIEFFENBACH = 'Dieffenbach CW, Lowe TM, Dveksler GS. 1993. PCR Methods Appl. 3:S30-S37. doi:10.1101/gr.3.3.s30: criterios prácticos de longitud, GC, Tm emparejada y extremo 3′. El artículo no imprime 18–35 nt, 35–65% GC, 50–72 °C ni ΔTm 5 °C.';
  const UNTERGASSER = 'Untergasser A, Cutcutache I, Koressaar T, Ye J, Faircloth BC, Remm M, Rozen SG. 2012. NAR 40(15):e115. doi:10.1093/nar/gks596: Primer3 usa longitud, GC, Tm, diferencia de Tm y complementariedad 3′. Los enteros de esta regla son heurísticos declarados, no un certificado de Primer3.';
  const HEURISTIC = 'Es heurístico: longitud de unión 18–35 nt; GC 35–65%; Tm 50–72 °C; ΔTm ≤ 5 °C; GC clamp excesivo (>3 G/C en los últimos 5 nt en 3′) u homopolímero ≥4 en 3′; autodímero o heterodímero 3′ con complementariedad contigua ≥5 pb anclada en los últimos 6 nt del extremo 3′; horquilla interna con tallo invertido-complementario ≥5 pb y bucle ≥3 nt. Esos enteros no los imprimen SantaLucia 1998, Dieffenbach 1993 ni Primer3 como umbral único.';
  const LIMIT = 'El cálculo de Tm es nearest-neighbor estándar a 50 mM de cationes monovalentes y 250 nM de cebador, SIN corrección de Mg²⁺, dNTPs, DMSO, betaína ni tampones propietarios (como Q5/Phusion de NEB, cuya Tm efectiva suele ser mayor). La comprobación de unión solo busca coincidencias exactas en el template: declarado en el mismo archivo; no realiza BLAST ni busca sitios inespecíficos en un genoma completo.';

  const CITE = {
    santaLucia: SANTALUCIA,
    owczarzy: OWCZARZY,
    dieffenbach: DIEFFENBACH,
    untergasser: UNTERGASSER,
    heuristic: HEURISTIC,
    limit: LIMIT,
  };

  const PRIMER_KEYS = {
    forward: 'forward',
    fwd: 'forward',
    f: 'forward',
    reverse: 'reverse',
    rev: 'reverse',
    r: 'reverse',
    primer: 'primer',
  };

  const FIELD_KEYS = {
    forward: true,
    fwd: true,
    f: true,
    reverse: true,
    rev: true,
    r: true,
    primer: true,
    template: true,
    anneal: true,
    ta: true,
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

  function revcomp(seq) {
    const table = { A: 'T', C: 'G', G: 'C', T: 'A' };
    let out = '';
    const source = String(seq || '');
    for (let i = source.length - 1; i >= 0; i -= 1) out += table[source[i]] || '';
    return out;
  }

  function compactSeq(raw) {
    return String(raw || '').replace(/\s+/g, '').toUpperCase();
  }

  function splitTail(raw) {
    const compact = compactSeq(raw);
    const pipe = compact.indexOf('|');
    const plus = compact.indexOf('+');
    let cut = -1;
    if (pipe >= 0 && plus >= 0) cut = Math.min(pipe, plus);
    else if (pipe >= 0) cut = pipe;
    else if (plus >= 0) cut = plus;
    if (cut < 0) return { tail5: '', binding: compact, oligo: compact, separator: '' };
    return {
      tail5: compact.slice(0, cut),
      binding: compact.slice(cut + 1),
      oligo: compact.slice(0, cut) + compact.slice(cut + 1),
      separator: compact.charAt(cut),
    };
  }

  function badChars(seq) {
    const compact = compactSeq(seq);
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact[i];
      if (!/[ACGT]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return bad;
  }

  function pureBinding(seq) {
    const compact = compactSeq(seq);
    if (!compact || /[^ACGT]/.test(compact)) return '';
    return compact;
  }

  function gcCount(dna) {
    let n = 0;
    const source = String(dna || '');
    for (let i = 0; i < source.length; i += 1) if (source[i] === 'G' || source[i] === 'C') n += 1;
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

  function formatTm(value) {
    if (value == null || !Number.isFinite(value)) return '';
    const rounded = Math.round(value * 10) / 10;
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded));
    return rounded.toFixed(1).replace('.', ',');
  }

  function calcTm(seq) {
    const s = pureBinding(seq);
    if (s.length < 2) return null;
    let dH = 0;
    let dS = 0;
    const ends = [s.charAt(0), s.charAt(s.length - 1)];
    for (let e = 0; e < ends.length; e += 1) {
      if (ends[e] === 'G' || ends[e] === 'C') {
        dH += 0.1;
        dS += -2.8;
      } else {
        dH += 2.3;
        dS += 4.1;
      }
    }
    for (let i = 0; i < s.length - 1; i += 1) {
      const step = NN[s.charAt(i) + s.charAt(i + 1)];
      if (!step) return null;
      dH += step.dH;
      dS += step.dS;
    }
    dH *= 1000;
    dS += 0.368 * (s.length - 1) * Math.log(NA_M);
    const tm = dH / (dS + R_CAL * Math.log(OLIGO_M / 4)) - 273.15;
    return Math.round(tm * 10) / 10;
  }

  function wc(a, b) {
    return (a === 'A' && b === 'T') || (a === 'T' && b === 'A')
      || (a === 'G' && b === 'C') || (a === 'C' && b === 'G');
  }

  function threePrimeIssue(binding) {
    const dna = String(binding || '');
    if (dna.length < 4) return null;
    const last5 = dna.slice(-5);
    let gc = 0;
    for (let i = 0; i < last5.length; i += 1) if (last5[i] === 'G' || last5[i] === 'C') gc += 1;
    const last4 = dna.slice(-HOMOPOLY);
    const homo = last4.length === HOMOPOLY && /^(A{4}|C{4}|G{4}|T{4})$/.test(last4);
    if (dna.length >= 5 && gc > END_GC_MAX) {
      return { kind: 'gc-clamp', gc: gc, last5: last5, homo: homo ? last4 : '' };
    }
    if (homo) return { kind: 'homopolymer', gc: gc, last5: last5, homo: last4 };
    return null;
  }

  function findDimer(seqA, seqB) {
    const a = String(seqA || '');
    const b = String(seqB || '');
    if (a.length < DIMER_MIN || b.length < DIMER_MIN) return null;
    const bRev = b.split('').reverse().join('');
    let best = null;
    for (let shift = 1 - bRev.length; shift < a.length; shift += 1) {
      let run = 0;
      let startA = 0;
      let startB = 0;
      for (let i = 0; i < a.length; i += 1) {
        const j = i - shift;
        const paired = j >= 0 && j < bRev.length && wc(a.charAt(i), bRev.charAt(j));
        if (paired) {
          if (run === 0) {
            startA = i;
            startB = j;
          }
          run += 1;
          if (run >= DIMER_MIN) {
            const endA = i;
            const endB = j;
            const a3 = endA >= a.length - DIMER_ANCHOR || startA >= a.length - DIMER_ANCHOR;
            const b3 = startB < DIMER_ANCHOR || endB < DIMER_ANCHOR;
            if (a3 || b3) {
              if (!best || run > best.run || (run === best.run && startA < best.startA)) {
                best = {
                  run: run,
                  startA: startA,
                  endA: endA,
                  startB: startB,
                  endB: endB,
                  a3: a3,
                  b3: b3,
                };
              }
            }
          }
        } else {
          run = 0;
        }
      }
    }
    return best;
  }

  function findHairpin(dna) {
    const source = String(dna || '');
    if (source.length < STEM_MIN * 2 + LOOP_MIN) return null;
    let best = null;
    const maxStem = Math.floor((source.length - LOOP_MIN) / 2);
    for (let stem = STEM_MIN; stem <= maxStem; stem += 1) {
      for (let i = 0; i + stem * 2 + LOOP_MIN <= source.length; i += 1) {
        const left = source.slice(i, i + stem);
        const mate = revcomp(left);
        const rightStartMin = i + stem + LOOP_MIN;
        const rightStartMax = source.length - stem;
        for (let r = rightStartMin; r <= rightStartMax; r += 1) {
          if (source.slice(r, r + stem) !== mate) continue;
          const loop = r - (i + stem);
          if (!best || stem > best.stem || (stem === best.stem && loop < best.loop)
            || (stem === best.stem && loop === best.loop && i < best.index)) {
            best = { stem: stem, loop: loop, index: i, left: left };
          }
        }
      }
    }
    return best;
  }

  function findExact(hay, needle) {
    const found = [];
    if (!hay || !needle || needle.length > hay.length) return found;
    let from = 0;
    while (from + needle.length <= hay.length) {
      const at = hay.indexOf(needle, from);
      if (at < 0) break;
      found.push(at);
      from = at + 1;
    }
    return found;
  }

  function catalogOf(source) {
    const map = new Map();
    const named = /^\s*sequence\s+([A-Za-z_][\w]*)\s*=\s*(["'])([^"']*)\2/gim;
    let match;
    while ((match = named.exec(source))) {
      const dna = compactSeq(match[3]);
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

  function resolveOligo(raw, catalog) {
    const token = cleanToken(raw);
    if (!token) return null;
    const named = lookupSequence(token, catalog);
    if (named) {
      const split = splitTail(named);
      return {
        raw: token,
        via: 'sequence',
        ref: token,
        tail5: split.tail5,
        binding: split.binding,
        oligo: split.oligo,
        separator: split.separator,
      };
    }
    const split = splitTail(token);
    if (!split.oligo && !split.binding) return null;
    return {
      raw: token,
      via: 'literal',
      ref: '',
      tail5: split.tail5,
      binding: split.binding,
      oligo: split.oligo,
      separator: split.separator,
    };
  }

  function resolveTemplate(raw, catalog) {
    const token = cleanToken(raw);
    if (!token) return { declared: false, dna: '', via: '', ref: '' };
    const named = lookupSequence(token, catalog);
    if (named && /^[ACGT]+$/.test(named)) {
      return { declared: true, dna: named, via: 'sequence', ref: token, missing: false };
    }
    const compact = compactSeq(token);
    if (compact && /^[ACGT]+$/.test(compact)) {
      return { declared: true, dna: compact, via: 'literal', ref: '', missing: false };
    }
    return { declared: true, dna: '', via: named ? 'impure' : 'unresolved', ref: token, missing: true };
  }

  function parseAnneal(raw) {
    const token = cleanToken(raw).replace(/°?\s*c$/i, '').replace(',', '.');
    const value = Number(token);
    if (!Number.isFinite(value)) return null;
    return value;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const assays = [];
    const open = /^\s*(pcr|primers)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      const primers = [];
      let template = { declared: false, dna: '', via: '', ref: '', missing: false };
      let anneal = null;
      fields.forEach(function (field) {
        if (PRIMER_KEYS[field.key]) {
          const resolved = resolveOligo(field.raw, catalog);
          if (!resolved) return;
          const impure = [];
          badChars(resolved.tail5).concat(badChars(resolved.binding)).forEach(function (ch) {
            if (impure.indexOf(ch) < 0) impure.push(ch);
          });
          const bindingPure = pureBinding(resolved.binding);
          const primer = {
            key: field.key,
            role: PRIMER_KEYS[field.key],
            raw: field.raw,
            line: lineOf(source, braceAt + field.offset),
            via: resolved.via,
            ref: resolved.ref,
            tail5: resolved.tail5,
            binding: resolved.binding,
            oligo: resolved.oligo,
            separator: resolved.separator,
            impure: impure,
            bindingPure: bindingPure,
            tm: bindingPure ? calcTm(bindingPure) : null,
            gc: bindingPure ? gcPercent(bindingPure) : null,
            hairpin: resolved.oligo && !impure.length ? findHairpin(resolved.oligo) : null,
            end: bindingPure ? threePrimeIssue(bindingPure) : null,
          };
          primers.push(primer);
        } else if (field.key === 'template') {
          template = resolveTemplate(field.raw, catalog);
          template.line = lineOf(source, braceAt + field.offset);
        } else if (field.key === 'anneal' || field.key === 'ta') {
          const value = parseAnneal(field.raw);
          if (value != null) anneal = value;
        }
      });
      if (!primers.length) continue;
      assays.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        primers: primers,
        template: template,
        anneal: anneal,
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

  function primerWhere(primer) {
    return 'el cebador ' + primer.role + ' (línea ' + primer.line + ')';
  }

  function pickRole(assay, role) {
    const found = assay.primers.filter(function (primer) { return primer.role === role; });
    return found.length ? found[0] : null;
  }

  function bindForward(template, primer) {
    if (!primer || !primer.bindingPure) return { hits: [], query: '' };
    return { hits: findExact(template, primer.bindingPure), query: primer.bindingPure };
  }

  function bindReverse(template, primer) {
    if (!primer || !primer.bindingPure) return { hits: [], query: '', direct: [] };
    const query = revcomp(primer.bindingPure);
    return {
      hits: findExact(template, query),
      query: query,
      direct: findExact(template, primer.bindingPure),
    };
  }

  function problemsOf(assay) {
    const out = [];
    assay.primers.forEach(function (primer) {
      if (primer.impure.length) {
        out.push(diagnostic(
          'W-PCR-CHARS',
          'warning',
          'W-PCR-CHARS: ' + primerWhere(primer) + ' de ' + assayWhere(assay) + ' contiene caracteres fuera de A/C/G/T (' + primer.impure.join(', ') + '). No se inventa una Tm nearest-neighbor sobre bases degeneradas. ' + SANTALUCIA,
          primer.line,
          { assay: assay.name, primer: primer.role, chars: primer.impure.slice() },
        ));
      }
      const bindingLen = primer.binding.length;
      if (bindingLen && (bindingLen < LEN_MIN || bindingLen > LEN_MAX)) {
        out.push(diagnostic(
          'W-PCR-LEN',
          'warning',
          'W-PCR-LEN: la región de hibridación de ' + primerWhere(primer) + ' mide ' + bindingLen + ' nt, fuera de 18–35 nt. ' + HEURISTIC + ' ' + DIEFFENBACH,
          primer.line,
          { assay: assay.name, primer: primer.role, length: bindingLen },
        ));
      }
      if (primer.bindingPure) {
        const gc = primer.gc;
        if (gc < GC_MIN || gc > GC_MAX) {
          out.push(diagnostic(
            'W-PCR-GC',
            'warning',
            'W-PCR-GC: el GC de la región de hibridación de ' + primerWhere(primer) + ' es ' + formatGc(primer.bindingPure) + '%, fuera de 35–65%. ' + HEURISTIC,
            primer.line,
            { assay: assay.name, primer: primer.role, gc: gc },
          ));
        }
        if (primer.tm != null && (primer.tm < TM_MIN || primer.tm > TM_MAX)) {
          out.push(diagnostic(
            'W-PCR-TM-RANGE',
            'warning',
            'W-PCR-TM-RANGE: la Tm nearest-neighbor de ' + primerWhere(primer) + ' es ' + formatTm(primer.tm) + ' °C (SantaLucia 1998, 50 mM Na⁺, 250 nM), fuera de 50–72 °C. ' + LIMIT,
            primer.line,
            { assay: assay.name, primer: primer.role, tm: primer.tm },
          ));
        }
        if (primer.end) {
          const detail = primer.end.kind === 'gc-clamp'
            ? 'tiene ' + primer.end.gc + ' bases G/C en los últimos 5 nt (' + primer.end.last5 + '), más de 3, con riesgo de mispriming'
            : 'termina en el homopolímero ' + primer.end.homo + ' (≥4 bases idénticas en 3′)';
          out.push(diagnostic(
            'W-PCR-3END',
            'warning',
            'W-PCR-3END: el extremo 3′ de ' + primerWhere(primer) + ' ' + detail + '. ' + HEURISTIC + ' ' + DIEFFENBACH,
            primer.line,
            { assay: assay.name, primer: primer.role, end: primer.end.kind },
          ));
        }
      }
      if (primer.oligo && !primer.impure.length) {
        const self = findDimer(primer.oligo, primer.oligo);
        primer.selfDimer = self;
        if (self) {
          out.push(diagnostic(
            'W-PCR-DIMER',
            'warning',
            'W-PCR-DIMER: autodímero 3′ en ' + primerWhere(primer) + ' con ' + self.run + ' pb de complementariedad contigua anclada en los últimos 6 nt del extremo 3′. ' + HEURISTIC + ' ' + UNTERGASSER,
            primer.line,
            { assay: assay.name, primer: primer.role, run: self.run, kind: 'self' },
          ));
        }
        if (primer.hairpin) {
          out.push(diagnostic(
            'W-PCR-HAIRPIN',
            'warning',
            'W-PCR-HAIRPIN: ' + primerWhere(primer) + ' forma un tallo invertido-complementario interno de ' + primer.hairpin.stem + ' pb con bucle de ' + primer.hairpin.loop + ' nt. ' + HEURISTIC,
            primer.line,
            { assay: assay.name, primer: primer.role, stem: primer.hairpin.stem, loop: primer.hairpin.loop },
          ));
        }
      }
    });

    const fwd = pickRole(assay, 'forward');
    const rev = pickRole(assay, 'reverse');
    if (fwd && rev && fwd.tm != null && rev.tm != null) {
      const diff = Math.abs(fwd.tm - rev.tm);
      assay.tmDiff = Math.round(diff * 10) / 10;
      if (assay.tmDiff > TM_DIFF) {
        out.push(diagnostic(
          'W-PCR-TM-DIFF',
          'warning',
          'W-PCR-TM-DIFF: en ' + assayWhere(assay) + ' |Tm_fwd − Tm_rev| = ' + formatTm(assay.tmDiff) + ' °C, por encima de 5 °C (forward ' + formatTm(fwd.tm) + ' °C, reverse ' + formatTm(rev.tm) + ' °C). ' + HEURISTIC,
          assay.line,
          { assay: assay.name, diff: assay.tmDiff, tmFwd: fwd.tm, tmRev: rev.tm },
        ));
      }
    }
    if (fwd && rev && fwd.oligo && rev.oligo && !fwd.impure.length && !rev.impure.length) {
      const hetero = findDimer(fwd.oligo, rev.oligo);
      assay.heteroDimer = hetero;
      if (hetero) {
        out.push(diagnostic(
          'W-PCR-DIMER',
          'warning',
          'W-PCR-DIMER: heterodímero 3′ entre forward y reverse de ' + assayWhere(assay) + ' con ' + hetero.run + ' pb de complementariedad contigua anclada en los últimos 6 nt del extremo 3′ de al menos un cebador. ' + HEURISTIC,
          assay.line,
          { assay: assay.name, run: hetero.run, kind: 'hetero' },
        ));
      }
    }

    const template = assay.template && assay.template.dna ? assay.template.dna : '';
    if (template) {
      let fwdHits = [];
      let revHits = [];
      if (fwd && fwd.bindingPure) {
        const bound = bindForward(template, fwd);
        fwdHits = bound.hits;
        fwd.hits = fwdHits;
        if (!fwdHits.length) {
          out.push(diagnostic(
            'W-PCR-NO-BIND',
            'warning',
            'W-PCR-NO-BIND: forward no une en la hebra + del molde declarado en ' + assayWhere(assay) + '. La búsqueda es una coincidencia exacta de la región de hibridación. ' + LIMIT,
            fwd.line,
            { assay: assay.name, primer: 'forward', hits: 0 },
          ));
        } else if (fwdHits.length >= 2) {
          out.push(diagnostic(
            'W-PCR-MULTI-BIND',
            'warning',
            'W-PCR-MULTI-BIND: forward tiene ' + fwdHits.length + ' sitios exactos en el mismo molde declarado de ' + assayWhere(assay) + '. ' + LIMIT,
            fwd.line,
            { assay: assay.name, primer: 'forward', hits: fwdHits.length },
          ));
        }
      }
      if (rev && rev.bindingPure) {
        const bound = bindReverse(template, rev);
        revHits = bound.hits;
        rev.hits = revHits;
        rev.directHits = bound.direct;
        if (!revHits.length) {
          let extra = '';
          if (bound.direct.length) {
            extra = ' El reverse parece en orientación directa; falta el complemento inverso del cebador reverse.';
          }
          out.push(diagnostic(
            'W-PCR-NO-BIND',
            'warning',
            'W-PCR-NO-BIND: reverse (como complemento inverso) no une en el molde declarado de ' + assayWhere(assay) + '.' + extra + ' ' + LIMIT,
            rev.line,
            { assay: assay.name, primer: 'reverse', hits: 0, direct: bound.direct.length > 0 },
          ));
        } else if (revHits.length >= 2) {
          out.push(diagnostic(
            'W-PCR-MULTI-BIND',
            'warning',
            'W-PCR-MULTI-BIND: reverse tiene ' + revHits.length + ' sitios exactos (complemento inverso) en el mismo molde declarado de ' + assayWhere(assay) + '. ' + LIMIT,
            rev.line,
            { assay: assay.name, primer: 'reverse', hits: revHits.length },
          ));
        }
      }
      if (fwd && rev && fwdHits.length === 1 && revHits.length === 1) {
        const fStart = fwdHits[0];
        const rStart = revHits[0];
        const rEnd = rStart + rev.bindingPure.length - 1;
        const fEnd = fStart + fwd.bindingPure.length - 1;
        assay.forwardStart = fStart + 1;
        assay.reverseStart = rStart + 1;
        assay.reverseEnd = rEnd + 1;
        if (fStart > rEnd) {
          out.push(diagnostic(
            'W-PCR-ORIENT',
            'warning',
            'W-PCR-ORIENT: en ' + assayWhere(assay) + ' ambos cebadores unen en el molde, pero forward empieza después del extremo de reverse (orientación divergente en molde lineal). Forward en ' + (fStart + 1) + ', reverse hasta ' + (rEnd + 1) + ' (1-based).',
            assay.line,
            { assay: assay.name, forwardStart: fStart + 1, reverseEnd: rEnd + 1 },
          ));
        } else if (rEnd >= fStart) {
          const size = rEnd - fStart + 1;
          assay.amplicon = {
            size: size,
            start: fStart + 1,
            end: rEnd + 1,
            forwardEnd: fEnd + 1,
            reverseStart: rStart + 1,
          };
          out.push(diagnostic(
            'I-PCR-AMPLICON',
            'info',
            'I-PCR-AMPLICON: forward y reverse unen exactamente 1 vez en orientación convergente. Amplicón de ' + size + ' pb, coordenadas 1-based ' + (fStart + 1) + '–' + (rEnd + 1) + ' sobre el template: declarado. ' + LIMIT,
            assay.line,
            { assay: assay.name, size: size, start: fStart + 1, end: rEnd + 1 },
          ));
        }
      }
    }
    return out;
  }

  function summaryOf(assay) {
    const bits = [];
    bits.push('I-PCR: ' + assayWhere(assay));
    assay.primers.forEach(function (primer) {
      let bit = primer.role + ' ' + primer.binding.length + ' nt';
      if (primer.tail5) bit += ' (cola 5′ ' + primer.tail5.length + ' nt)';
      if (primer.bindingPure) {
        bit += ', GC ' + formatGc(primer.bindingPure) + '%';
        if (primer.tm != null) bit += ', Tm ' + formatTm(primer.tm) + ' °C';
      } else if (primer.impure.length) {
        bit += ', sin Tm nearest-neighbor por caracteres fuera de A/C/G/T';
      }
      bits.push(bit);
    });
    if (assay.tmDiff != null) bits.push('ΔTm ' + formatTm(assay.tmDiff) + ' °C');
    if (assay.anneal != null) bits.push('anneal/ta ' + formatTm(assay.anneal) + ' °C (no se usa para corregir la Tm)');
    if (assay.template && assay.template.declared && assay.template.missing) {
      bits.push('template: no se resolvió a ADN de este archivo');
    }
    bits.push('Tm SantaLucia 1998, 50 mM Na⁺, 250 nM');
    bits.push(LIMIT);
    bits.push(HEURISTIC);
    return bits.map(function (bit) {
      const trimmed = String(bit || '').trim();
      if (!trimmed) return '';
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    }).filter(Boolean).join('. ').replace(/\.\./g, '.');
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.assays.length) return emptyReport();
    const diagnostics = [];
    parsed.assays.forEach(function (assay) {
      problemsOf(assay).forEach(function (item) { diagnostics.push(item); });
      diagnostics.push(diagnostic(
        'I-PCR',
        'info',
        summaryOf(assay),
        assay.line,
        {
          assay: assay.name,
          primers: assay.primers.length,
          tmDiff: assay.tmDiff == null ? null : assay.tmDiff,
        },
      ));
    });
    return { assays: parsed.assays, diagnostics: diagnostics };
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    calcTm: calcTm,
    gcPercent: gcPercent,
    findHairpin: findHairpin,
    findDimer: findDimer,
    revcomp: revcomp,
    splitTail: splitTail,
    SANTALUCIA: SANTALUCIA,
    OWCZARZY: OWCZARZY,
    DIEFFENBACH: DIEFFENBACH,
    UNTERGASSER: UNTERGASSER,
    HEURISTIC: HEURISTIC,
    LIMIT: LIMIT,
    CITE: CITE,
  };
});
