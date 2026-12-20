/* DNA synthesis manufacturability audit.
   A commercial gene fragment or gBlock fails on the synthesizer or
   during assembly when local GC leaves the synthesizable window, a
   homopolymer stalls phosphoramidite coupling, an exact direct or
   inverted repeat, or a short tandem, confuses assembly, a local
   hairpin is stable enough to block extension, window entropy is
   low, or dinucleotide composition is extremely skewed. Rule 1
   scores global GC of any quoted DNA literal. Rule 2 scores repeats
   of those literals. Rules 10, 11 and 13 partition a synthesis
   block, write the order sheet, and screen fragments. This module
   audits manufacturability of DNA written inside a synthesis,
   gblock, or gene_synthesis block. It does not rewrite sequences.

   Sequences are read only inside a synthesis, gblock, or
   gene_synthesis block, named or not:
   - `sequence:`, `seq:`, `dna:`, `data:`, `fragment:`, `insert:`
   - `sequence name = "..."` inside the block
   Optional fields: `host:`, `organism:`, `codon_host:`.
   A gene, cds line, promoter, part line, or a file-level
   `sequence name = "..."` is not a synthesis order. A line
   `synthesis: name` with no block is not one either. Comments are
   blanked first. The opening brace may sit on the next line, with a
   blank line or a // or slash-star comment between the header and
   the brace, and a sequence may sit on the brace line. The literal
   is read as written. A value may be quoted or bare, or it may name
   a `sequence name = "..."` declared in the same file. A field whose
   value is empty or only separators (`"+"`, `","`, `"|"`, spaces)
   does not open the rule. Host and organism tokens are accent-folded
   with normalize('NFD') before they are reported.

   Primary literature, not vendor rule sheets:
   - Kosuri S, Church GM. 2014. Nature Methods 11(5):499-507.
     doi:10.1038/nmeth.2918. Large-scale de novo DNA synthesis:
     oligonucleotide synthesis, assembly of longer fragments, and
     the sequence features (GC, repeats, secondary structure) that
     make a construct hard to manufacture.
   - Hughes RA, Ellington AD. 2017. Cold Spring Harbor Perspectives
     in Biology 9(1):a023812. doi:10.1101/cshperspect.a023812.
     Synthetic DNA synthesis and assembly: phosphoramidite coupling,
     error modes, and why extreme composition and repeats remain
     practical limits.
   - Gibson DG, Young L, Chuang RY, Venter JC, Hutchison CA 3rd,
     Smith HO. 2009. Nature Methods 6(5):343-345.
     doi:10.1038/nmeth.1318. Enzymatic assembly of overlapping
     fragments. Exact repeats at junctions make the join ambiguous.
   - Ma S, Tang N, Tian J. 2012. Current Opinion in Chemical
     Biology 16(3-4):260-267. doi:10.1016/j.cbpa.2012.05.001.
     DNA synthesis, assembly and applications in synthetic biology.

   Heuristics this file declares, because those papers do not print
   the integer:
   - A sliding window of 50 nt whose GC percent, rounded to 1
     decimal, is under 25.0 or over 75.0 is W-SYNTH-GC. Global GC
     uses the same rounded comparison. 25.0 and 75.0 do not warn.
   - An A/T run of 10 nt or more, or a G/C run of 6 nt or more, is
     W-SYNTH-HOMOPOLYMER. 9 A/T and 5 G/C do not warn.
   - An exact direct or inverted repeat of 20 nt or more, without
     the two copies sharing bases, is W-SYNTH-REPEAT. 19 nt does
     not warn.
   - A tandem of a 2-6 nt unit repeated at least 4 times is
     W-SYNTH-TANDEM.
   - A local hairpin with a stem of at least 6 bp and a loop of at
     least 3 nt, whose approximate ΔG (G·C −2.0, A·T −1.0 kcal/mol,
     no full nearest-neighbor model) rounded to 1 decimal is under
     −8.0, is W-SYNTH-HAIRPIN. −8.0 does not warn.
   - A 50 nt window whose Shannon entropy in bits, rounded to 2
     decimals, is under 1.20 is W-SYNTH-COMPLEXITY. 1.20 does not
     warn.
   - A dinucleotide whose |obs−exp|/exp, rounded to 2 decimals, is
     over 1.50 is W-SYNTH-DINUC. 1.50 does not warn.
   - Length over 3000 nt is named only in I-SYNTH: typical commercial
     fragments above that length are assembled from pieces. 3000 does
     not raise that note.

   Every numeric gate compares the ROUNDED value with the limit
   (`if (rounded > LIMITE)` or `if (rounded < LIMITE)`), so an
   IEEE-754 residue cannot warn and then print the threshold.

   Scientific honesty: these are local approximate heuristics. There
   is no full thermodynamic model, no SantaLucia nearest-neighbor
   fold, and no proprietary rule of any vendor. No network. No
   sequence is rewritten. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioSynthesisFeasibility = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const GC_WINDOW = 50;
  const GC_MIN = 25.0;
  const GC_MAX = 75.0;
  const HOMOPOLYMER_AT = 10;
  const HOMOPOLYMER_GC = 6;
  const REPEAT_MIN = 20;
  const TANDEM_UNIT_MIN = 2;
  const TANDEM_UNIT_MAX = 6;
  const TANDEM_COPIES = 4;
  const HAIRPIN_STEM_MIN = 6;
  const HAIRPIN_LOOP_MIN = 3;
  const HAIRPIN_LOOP_MAX = 20;
  const HAIRPIN_DG = -8.0;
  const STEM_GC = -2.0;
  const STEM_AT = -1.0;
  const ENTROPY_WINDOW = 50;
  const ENTROPY_MIN = 1.20;
  const DINUC_BIAS_MAX = 1.50;
  const FRAGMENT_TYPICAL = 3000;
  const SCAN_CAP = 20000;

  const KOSURI = 'Kosuri S, Church GM. 2014. Nat. Methods 11(5):499-507. doi:10.1038/nmeth.2918: la síntesis de novo a gran escala y el ensamblaje de fragmentos más largos tropiezan con GC extremo, repeticiones y estructura secundaria.';
  const HUGHES = 'Hughes RA, Ellington AD. 2017. Cold Spring Harb. Perspect. Biol. 9(1):a023812. doi:10.1101/cshperspect.a023812: el acoplamiento por fosforamiditas y el ensamblaje siguen limitados por composición extrema, homopolímeros y repeticiones.';
  const GIBSON = 'Gibson DG, Young L, Chuang RY, Venter JC, Hutchison CA 3rd, Smith HO. 2009. Nat. Methods 6(5):343-345. doi:10.1038/nmeth.1318: el ensamblaje enzimático de fragmentos solapados exige uniones únicas; una repetición exacta hace ambigua la junta.';
  const MA = 'Ma S, Tang N, Tian J. 2012. Curr. Opin. Chem. Biol. 16(3-4):260-267. doi:10.1016/j.cbpa.2012.05.001: síntesis, ensamblaje y aplicaciones del ADN en biología sintética.';
  const HEURISTIC = 'Es heurístico: ventana de GC de 50 nt y GC global fuera de 25,0–75,0% tras redondear a 1 decimal (25,0 y 75,0 no avisan); homopolímero A/T ≥ 10 nt o G/C ≥ 6 nt; repetición directa o invertida exacta ≥ 20 nt; tándem de unidad de 2–6 nt repetida ≥ 4 veces; horquilla con tallo ≥ 6 pb, bucle ≥ 3 nt y ΔG aproximado (G·C −2,0, A·T −1,0 kcal/mol) redondeado a 1 decimal < −8,0; entropía de ventana de 50 nt redondeada a 2 decimales < 1,20 bits; sesgo dinucleotídico |obs−exp|/exp redondeado a 2 decimales > 1,50; tramo > 3000 nt, citado solo en I-SYNTH. Esos enteros no los imprimen Kosuri & Church 2014, Hughes & Ellington 2017, Gibson 2009 ni Ma 2012 como umbral único. Cada corte compara el valor REDONDEADO con el límite.';
  const LIMIT = 'Heurísticas locales aproximadas: sin modelo termodinámico completo, sin plegado nearest-neighbor y sin reglas propietarias de ningún proveedor. Sin red. No reescribe la secuencia.';

  const CITE = {
    kosuri: KOSURI,
    hughes: HUGHES,
    gibson: GIBSON,
    ma: MA,
    heuristic: HEURISTIC,
    limit: LIMIT,
  };

  const SEQ_KEYS = {
    sequence: true,
    seq: true,
    dna: true,
    data: true,
    fragment: true,
    insert: true,
  };

  const HOST_KEYS = {
    host: true,
    organism: true,
    codon_host: true,
  };

  const FIELD_KEYS = {
    sequence: true,
    seq: true,
    dna: true,
    data: true,
    fragment: true,
    insert: true,
    host: true,
    organism: true,
    codon_host: true,
  };

  function emptyReport() {
    return { orders: [], diagnostics: [] };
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
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded));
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
    const named = /(?:^|[\n{;])\s*sequence\s+([A-Za-z_][\w]*)\s*=\s*(["'])([^"']*)\2/gi;
    let match;
    while ((match = named.exec(body))) {
      fields.push({ key: 'sequence', raw: match[3], offset: match.index, named: match[1] });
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

  function revcomp(seq) {
    const table = { A: 'T', C: 'G', G: 'C', T: 'A' };
    let out = '';
    for (let i = seq.length - 1; i >= 0; i -= 1) out += table[seq.charAt(i)] || '';
    return out;
  }

  function scanDirectRepeats(dna) {
    if (dna.length < REPEAT_MIN * 2) return null;
    const seen = new Map();
    let best = null;
    for (let i = 0; i + REPEAT_MIN <= dna.length; i += 1) {
      const sub = dna.slice(i, i + REPEAT_MIN);
      const prev = seen.get(sub);
      if (prev !== undefined && i - prev >= REPEAT_MIN) {
        let len = REPEAT_MIN;
        while (prev + len < i && i + len <= dna.length && dna.charAt(prev + len) === dna.charAt(i + len)) len += 1;
        if (!best || len > best.length || (len === best.length && prev < best.first)) {
          best = { kind: 'directa', seq: dna.slice(prev, prev + len), first: prev + 1, second: i + 1, length: len };
        }
      }
      if (prev === undefined) seen.set(sub, i);
    }
    return best;
  }

  function complementBase(base) {
    if (base === 'A') return 'T';
    if (base === 'T') return 'A';
    if (base === 'G') return 'C';
    if (base === 'C') return 'G';
    return '';
  }

  function scanInvertedRepeats(dna) {
    if (dna.length < REPEAT_MIN * 2) return null;
    let best = null;
    const used = new Set();
    for (let i = 0; i + REPEAT_MIN <= dna.length; i += 1) {
      const frag = dna.slice(i, i + REPEAT_MIN);
      const rc = revcomp(frag);
      let from = i + REPEAT_MIN;
      while (from + REPEAT_MIN <= dna.length) {
        const at = dna.indexOf(rc, from);
        if (at < 0) break;
        const seedKey = i + ':' + at;
        if (used.has(seedKey)) {
          from = at + 1;
          continue;
        }
        let left = 0;
        let right = 0;
        while (
          i + REPEAT_MIN + right < dna.length
          && at - right - 1 >= 0
          && complementBase(dna.charAt(i + REPEAT_MIN + right)) === dna.charAt(at - right - 1)
        ) {
          const nextLen = REPEAT_MIN + left + right + 1;
          const nextSecond = at - right - 1;
          const nextFirst = i - left;
          if (nextFirst + nextLen > nextSecond) break;
          right += 1;
        }
        while (
          i - left - 1 >= 0
          && at + REPEAT_MIN + left < dna.length
          && complementBase(dna.charAt(i - left - 1)) === dna.charAt(at + REPEAT_MIN + left)
        ) {
          const nextLen = REPEAT_MIN + left + 1 + right;
          const nextFirst = i - left - 1;
          const nextSecond = at - right;
          if (nextFirst + nextLen > nextSecond) break;
          left += 1;
        }
        const first = i - left;
        const second = at - right;
        const len = REPEAT_MIN + left + right;
        if (first + len <= second) {
          for (let s = 0; s + REPEAT_MIN <= len; s += 1) {
            used.add((first + s) + ':' + (second + (len - s - REPEAT_MIN)));
          }
          if (!best || len > best.length || (len === best.length && first + 1 < best.first)) {
            best = {
              kind: 'invertida',
              seq: dna.slice(first, first + len),
              first: first + 1,
              second: second + 1,
              length: len,
            };
          }
        }
        from = at + 1;
      }
    }
    return best;
  }

  function scanTandem(dna) {
    let best = null;
    for (let unitLen = TANDEM_UNIT_MIN; unitLen <= TANDEM_UNIT_MAX; unitLen += 1) {
      for (let i = 0; i + unitLen * TANDEM_COPIES <= dna.length; i += 1) {
        const unit = dna.slice(i, i + unitLen);
        if (/^(A+|T+|G+|C+)$/.test(unit)) continue;
        let copies = 1;
        let j = i + unitLen;
        while (j + unitLen <= dna.length && dna.slice(j, j + unitLen) === unit) {
          copies += 1;
          j += unitLen;
        }
        if (copies >= TANDEM_COPIES) {
          if (!best || copies > best.copies || (copies === best.copies && unitLen > best.unitLen)) {
            best = { unit: unit, unitLen: unitLen, copies: copies, pos: i + 1, length: copies * unitLen };
          }
          i = j - 1;
        }
      }
    }
    return best;
  }

  function pairScore(a, b) {
    if ((a === 'G' && b === 'C') || (a === 'C' && b === 'G')) return STEM_GC;
    if ((a === 'A' && b === 'T') || (a === 'T' && b === 'A')) return STEM_AT;
    return null;
  }

  function scanHairpin(dna) {
    let best = null;
    const n = Math.min(dna.length, SCAN_CAP);
    for (let i = 0; i + HAIRPIN_STEM_MIN + HAIRPIN_LOOP_MIN + HAIRPIN_STEM_MIN <= n; i += 1) {
      for (let stem = HAIRPIN_STEM_MIN; stem <= 16; stem += 1) {
        for (let loop = HAIRPIN_LOOP_MIN; loop <= HAIRPIN_LOOP_MAX; loop += 1) {
          const right = i + stem + loop;
          if (right + stem > n) continue;
          let dg = 0;
          let ok = true;
          for (let k = 0; k < stem; k += 1) {
            const score = pairScore(dna.charAt(i + k), dna.charAt(right + stem - 1 - k));
            if (score == null) {
              ok = false;
              break;
            }
            dg += score;
          }
          if (!ok) continue;
          const rounded = round1(dg);
          if (!best || rounded < best.rounded || (rounded === best.rounded && stem > best.stem)) {
            best = {
              stem: stem,
              loop: loop,
              dg: dg,
              rounded: rounded,
              start: i + 1,
              end: right + stem,
            };
          }
        }
      }
    }
    return best;
  }

  function shannon(window) {
    const counts = { A: 0, C: 0, G: 0, T: 0 };
    for (let i = 0; i < window.length; i += 1) {
      const ch = window.charAt(i);
      if (counts[ch] != null) counts[ch] += 1;
    }
    let h = 0;
    const n = window.length;
    ['A', 'C', 'G', 'T'].forEach(function (base) {
      if (!counts[base]) return;
      const p = counts[base] / n;
      h -= p * Math.log(p) / Math.LN2;
    });
    return h;
  }

  function scanEntropy(dna) {
    if (dna.length < ENTROPY_WINDOW) return null;
    let worst = null;
    for (let i = 0; i + ENTROPY_WINDOW <= dna.length; i += 1) {
      const h = shannon(dna.slice(i, i + ENTROPY_WINDOW));
      const rounded = round2(h);
      if (!worst || rounded < worst.rounded) worst = { entropy: h, rounded: rounded, pos: i + 1 };
    }
    return worst;
  }

  function scanDinuc(dna) {
    if (dna.length < 2) return null;
    const mono = { A: 0, C: 0, G: 0, T: 0 };
    for (let i = 0; i < dna.length; i += 1) {
      const ch = dna.charAt(i);
      if (mono[ch] != null) mono[ch] += 1;
    }
    const n = dna.length;
    const pairs = n - 1;
    const obs = {};
    for (let i = 0; i < pairs; i += 1) {
      const di = dna.slice(i, i + 2);
      obs[di] = (obs[di] || 0) + 1;
    }
    let worst = null;
    const bases = ['A', 'C', 'G', 'T'];
    for (let a = 0; a < 4; a += 1) {
      for (let b = 0; b < 4; b += 1) {
        const di = bases[a] + bases[b];
        const expected = (mono[bases[a]] / n) * (mono[bases[b]] / n) * pairs;
        if (!(expected > 0)) continue;
        const observed = obs[di] || 0;
        const bias = Math.abs(observed - expected) / expected;
        const rounded = round2(bias);
        if (!worst || rounded > worst.rounded) {
          worst = { dinuc: di, observed: observed, expected: expected, bias: bias, rounded: rounded };
        }
      }
    }
    return worst;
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

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const orders = [];
    const open = /^\s*(synthesis|gblock|gene_synthesis)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      const fragments = [];
      let host = '';
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !host) {
          host = foldHost(cleanToken(field.raw));
          return;
        }
        if (!SEQ_KEYS[field.key]) return;
        const resolved = resolveLiteral(field.raw, catalog);
        if (resolved.empty) return;
        fragments.push({
          key: field.key,
          raw: field.raw,
          dna: resolved.dna,
          compact: resolved.compact || compactSeq(resolved.raw),
          bad: resolved.bad,
          ref: resolved.ref,
          line: lineOf(source, braceAt + field.offset),
        });
      });
      if (!fragments.length) continue;
      orders.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        host: host,
        fragments: fragments,
      });
    }
    return { orders: orders };
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
    }, extra || {});
  }

  function orderWhere(order) {
    const name = order.name ? '«' + order.name + '»' : 'sin nombre';
    return 'el bloque ' + order.kind + ' ' + name + ' (línea ' + order.line + ')';
  }

  function fragWhere(frag) {
    const ref = frag.ref ? ' → ' + frag.ref : '';
    return frag.key + ': ' + (frag.raw.length > 24 ? frag.raw.slice(0, 24) + '…' : frag.raw) + ref + ' (línea ' + frag.line + ')';
  }

  function difficultyOf(flags, length) {
    let score = 0;
    if (flags.gc) score += 2;
    if (flags.homopolymer) score += 2;
    if (flags.repeat) score += 2;
    if (flags.tandem) score += 1;
    if (flags.hairpin) score += 2;
    if (flags.complexity) score += 1;
    if (flags.dinuc) score += 1;
    if (length > FRAGMENT_TYPICAL) score += 1;
    if (score >= 5) return { score: score, label: 'alta' };
    if (score >= 2) return { score: score, label: 'media' };
    return { score: score, label: 'baja' };
  }

  function problemsOf(order) {
    const out = [];
    order.fragments.forEach(function (frag) {
      if (frag.bad && frag.bad.length) {
        out.push(diagnostic(
          'W-SYNTH-CHARS',
          'warning',
          'W-SYNTH-CHARS: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ' contiene caracteres fuera de A/C/G/T/U (' + frag.bad.join(', ') + '). No se inventa GC ni ΔG sobre bases ambiguas. ' + LIMIT,
          frag.line,
        ));
        return;
      }
      const dna = frag.dna;
      if (!dna) return;
      const flags = {
        gc: false,
        homopolymer: false,
        repeat: false,
        tandem: false,
        hairpin: false,
        complexity: false,
        dinuc: false,
      };

      const globalPct = gcPercent(dna);
      const globalRounded = round1(globalPct);
      const windows = scanWindowsGc(dna);
      if (globalRounded < GC_MIN || globalRounded > GC_MAX || windows.length) {
        flags.gc = true;
        const win = windows[0];
        const detail = win
          ? 'la ventana de ' + GC_WINDOW + ' nt en la posición ' + win.pos + ' tiene GC ' + format1(win.rounded) + '%'
          : 'el GC global es ' + format1(globalRounded) + '%';
        out.push(diagnostic(
          'W-SYNTH-GC',
          'warning',
          'W-SYNTH-GC: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ': ' + detail + ' (GC global ' + format1(globalRounded) + '%). El rango sintetizable declarado es 25,0–75,0% tras redondear a 1 decimal; 25,0 y 75,0 no avisan. ' + HEURISTIC + ' ' + KOSURI + ' ' + HUGHES,
          frag.line,
          { gc: globalRounded, window: win || null },
        ));
      }

      const homos = scanHomopolymers(dna);
      if (homos.length) {
        flags.homopolymer = true;
        const hit = homos[0];
        out.push(diagnostic(
          'W-SYNTH-HOMOPOLYMER',
          'warning',
          'W-SYNTH-HOMOPOLYMER: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ' tiene un homopolímero ' + hit.base + '×' + hit.run + ' en la posición ' + hit.pos + ' (corte A/T ≥ ' + HOMOPOLYMER_AT + ', G/C ≥ ' + HOMOPOLYMER_GC + '). Un tramo así bloquea el acoplamiento por fosforamiditas. ' + HUGHES + ' ' + HEURISTIC,
          frag.line,
          { homopolymer: hit },
        ));
      }

      const direct = scanDirectRepeats(dna);
      const inverted = scanInvertedRepeats(dna);
      const repeat = (!direct) ? inverted : (!inverted ? direct : (direct.length >= inverted.length ? direct : inverted));
      if (repeat) {
        flags.repeat = true;
        out.push(diagnostic(
          'W-SYNTH-REPEAT',
          'warning',
          'W-SYNTH-REPEAT: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ' tiene una repetición ' + repeat.kind + ' exacta de ' + repeat.length + ' nt en las posiciones ' + repeat.first + ' y ' + repeat.second + ' (corte ≥ ' + REPEAT_MIN + ' nt). Las repeticiones hacen fallar el ensamblaje. ' + GIBSON + ' ' + MA + ' ' + KOSURI,
          frag.line,
          { repeat: repeat },
        ));
      }

      const tandem = scanTandem(dna);
      if (tandem) {
        flags.tandem = true;
        out.push(diagnostic(
          'W-SYNTH-TANDEM',
          'warning',
          'W-SYNTH-TANDEM: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ' tiene un tándem (' + tandem.unit + ')×' + tandem.copies + ' en la posición ' + tandem.pos + ' (unidad de ' + tandem.unitLen + ' nt, ≥ ' + TANDEM_COPIES + ' copias). ' + MA + ' ' + HEURISTIC,
          frag.line,
          { tandem: tandem },
        ));
      }

      const hairpin = scanHairpin(dna);
      if (hairpin && hairpin.rounded < HAIRPIN_DG) {
        flags.hairpin = true;
        out.push(diagnostic(
          'W-SYNTH-HAIRPIN',
          'warning',
          'W-SYNTH-HAIRPIN: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ' tiene una horquilla local de tallo ' + hairpin.stem + ' pb y bucle ' + hairpin.loop + ' nt (posiciones ' + hairpin.start + '–' + hairpin.end + '), ΔG aproximado ' + format1(hairpin.rounded) + ' kcal/mol (corte < −8,0; −8,0 no avisa). Heurística de emparejamiento de tallo, no un modelo termodinámico completo. ' + HUGHES + ' ' + HEURISTIC,
          frag.line,
          { hairpin: hairpin },
        ));
      }

      const entropy = scanEntropy(dna);
      if (entropy && entropy.rounded < ENTROPY_MIN) {
        flags.complexity = true;
        out.push(diagnostic(
          'W-SYNTH-COMPLEXITY',
          'warning',
          'W-SYNTH-COMPLEXITY: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ' tiene una ventana de ' + ENTROPY_WINDOW + ' nt en la posición ' + entropy.pos + ' con entropía ' + format2(entropy.rounded) + ' bits (corte < 1,20; 1,20 no avisa). Complejidad baja. ' + KOSURI + ' ' + HEURISTIC,
          frag.line,
          { entropy: entropy },
        ));
      }

      const dinuc = scanDinuc(dna);
      if (dinuc && dinuc.rounded > DINUC_BIAS_MAX) {
        flags.dinuc = true;
        out.push(diagnostic(
          'W-SYNTH-DINUC',
          'warning',
          'W-SYNTH-DINUC: ' + fragWhere(frag) + ' de ' + orderWhere(order) + ' tiene sesgo dinucleotídico ' + dinuc.dinuc + ' |obs−exp|/exp = ' + format2(dinuc.rounded) + ' (corte > 1,50; 1,50 no avisa). ' + HUGHES + ' ' + HEURISTIC,
          frag.line,
          { dinuc: dinuc },
        ));
      }

      const difficulty = difficultyOf(flags, dna.length);
      const lengthNote = dna.length > FRAGMENT_TYPICAL
        ? 'Longitud ' + dna.length + ' nt: por encima de ' + FRAGMENT_TYPICAL + ' nt el tramo típico se ensambla en fragmentos.'
        : 'Longitud ' + dna.length + ' nt: dentro del tramo típico de ' + FRAGMENT_TYPICAL + ' nt.';
      const hostNote = order.host ? ' Huésped declarado (plegado): ' + order.host + '.' : '';
      out.push(diagnostic(
        'I-SYNTH',
        'info',
        'I-SYNTH: ' + fragWhere(frag) + ' de ' + orderWhere(order) + '. Dificultad relativa estimada: ' + difficulty.label + ' (puntuación ' + difficulty.score + '). ' + lengthNote + hostNote + ' GC global ' + format1(globalRounded) + '%. ' + LIMIT + ' ' + HEURISTIC + ' ' + KOSURI + ' ' + HUGHES + ' ' + GIBSON + ' ' + MA,
        order.line,
        { length: dna.length, gc: globalRounded, difficulty: difficulty, host: order.host },
      ));
    });
    return out;
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.orders.length) return emptyReport();
    const diagnostics = [];
    parsed.orders.forEach(function (order) {
      problemsOf(order).forEach(function (item) { diagnostics.push(item); });
    });
    return { orders: parsed.orders, diagnostics: diagnostics };
  }

  function hasDeclaredSequence(text) {
    return parseSource(text).orders.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredSequence: hasDeclaredSequence,
    scanInvertedRepeats: scanInvertedRepeats,
    round1: round1,
    round2: round2,
    gcPercent: gcPercent,
    GC_WINDOW: GC_WINDOW,
    GC_MIN: GC_MIN,
    GC_MAX: GC_MAX,
    HOMOPOLYMER_AT: HOMOPOLYMER_AT,
    HOMOPOLYMER_GC: HOMOPOLYMER_GC,
    REPEAT_MIN: REPEAT_MIN,
    HAIRPIN_DG: HAIRPIN_DG,
    ENTROPY_MIN: ENTROPY_MIN,
    DINUC_BIAS_MAX: DINUC_BIAS_MAX,
    FRAGMENT_TYPICAL: FRAGMENT_TYPICAL,
    KOSURI: KOSURI,
    HUGHES: HUGHES,
    GIBSON: GIBSON,
    MA: MA,
    HEURISTIC: HEURISTIC,
    LIMIT: LIMIT,
    CITE: CITE,
  };
});
