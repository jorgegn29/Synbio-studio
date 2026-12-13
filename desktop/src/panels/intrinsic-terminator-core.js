/* Intrinsic terminator geometry.
   A custom terminator often fails to stop E. coli RNA polymerase because
   the sequence is only a hairpin, or only a run of T, or a real terminator
   pasted backwards. Rule 16 scores named parts (BBa_B0010 and the rest)
   with a leakage table. It does not look at a sequence. This module
   measures the sequence written inside a terminator block. It does not
   rewrite that sequence and it does not predict terminator strength.

   Sequences are read only inside a terminator block, in the forms the
   snippets already use:
   - `sequence: "GGGG...TTTT"`, `sequence name = "GGGG...TTTT"`, `data: "..."`
   A gene, cds, promoter, or file-level `sequence name = "..."` is not a
   terminator. A `terminator: B0015` line with no block is not one either.
   Comments are blanked first. A literal that is not pure DNA is not folded.
   A blank line may sit between the header and `{`.

   The hairpin search is the candidate filter of Kingsford, Ayanbule and
   Salzberg 2007 (Genome Biol. 8:R22), not their genome scan and not their
   confidence score. Table 1, which they take from Ermolaeva et al. 2000,
   prices a pair in tenths so the sum stays exact: G-C −2.3, A-T −0.9,
   G-T +1.3, mismatch +3.5, gap +6.0, loop 1·(n−2). The recurrence is their
   equation 2. A candidate has a loop of 3–13 nt, at least 4 nt on each
   stem side, at least 4 pairs, and a score ≤ −2. Figure 1 states the 4 nt
   side; the methods sentence that discards stems of length ≤ 4 would mean
   5, and this module follows the figure. The illegal-loop constant is not
   numbered in the paper; 1e6 is used so that loop is never chosen. Their
   59 nt genome cap is not applied: the cap here is 100 nt, a heuristic,
   because the sequence is already the declared terminator. A literal longer
   than 2000 bp is not folded.

   The U-tract is the 15 nt immediately 3' of that hairpin, the window of
   the d'Aubenton Carafa / Thermes U-score as written by Chen et al. 2013
   (supplementary note 3) and by Kingsford equation 1: x0 = 1, and each
   next base multiplies by 0.9 if it is T/U and by 0.6 otherwise. U-score
   is the sum of those fifteen terms (about 1.5 to 7.15). It is reported
   and it is not the decision. Chen supplementary note 6 says that in
   synthetic library 1 every designed U-tract with 3 or fewer uridines gave
   TS ~ 1. Counting those uridines in this 15 nt window, rather than in the
   oligo they ordered, is a heuristic. A tail shorter than 15 nt is not
   that window, so it is not a warning. Chen supplementary note 3 also says
   TS does not correlate with hairpin ΔG or hairpin length, and note 6 says
   a perfect U-tract is not sufficient. This module does not predict TS.

   Host lines are `organism:`, `host:`, and `codon_host:`. Warnings are
   only for E. coli names the repo already uses, plus TOP10, DH10B, JM109,
   and Nissle. Yeast, mammalian, and plant names stay silent. Another
   declared host gets at most an info marker. No host → one info marker,
   never a hairpin or U-tract warning. `strand: -`, `reverse`, or
   `complement` scores the reverse complement; an omitted strand is the
   literal as written.

   Bands, once the literal is pure DNA in E. coli:
   - A candidate hairpin whose 15 nt tail has 4 or more T, or a shorter
     tail that already has 4 or more T: silent.
   - A candidate hairpin and a complete 15 nt tail with 3 or fewer T:
     W-TERM-UTRACT. A warning, not an error.
   - No candidate hairpin, and the literal is long enough to hold one
     (11 nt): W-TERM-STEM. A warning, not an error.
   - Shorter than 11 nt, a tail that never reaches 15 nt and never reaches
     4 T, an impure literal, an unknown strand, or a literal longer than
     2000 bp: I-TERM. The design did not declare enough to decide. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IntrinsicTerminatorCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LOOP_MIN = 3;
  const LOOP_MAX = 13;
  const STEM_MIN = 4;
  const TAIL = 15;
  const U_FAIL = 3;
  const SCORE_MAX_TENTHS = -20;
  const MAX_SPAN = 100;
  const LENGTH_CAP = 2000;
  const MIN_SPAN = STEM_MIN + LOOP_MIN + STEM_MIN;
  const LARGE = 1000000;
  const GAP_TENTHS = 60;

  const KINGSFORD = 'Kingsford CL, Ayanbule K, Salzberg SL. 2007. Genome Biol. 8:R22. doi:10.1186/gb-2007-8-2-r22: horquilla candidata con bucle de 3 a 13 nt, cada lado del tallo ≥ 4 nt (Figura 1), puntuación ≤ −2, Tabla 1 (G-C −2.3, A-T −0.9, G-T 1.3, desapareamiento 3.5, hueco 6.0, bucle 1·(n−2)); la ecuación 2 es la recurrencia. El U-score de la ecuación 1 es la suma con peso 0.9 en T y 0.6 en el resto sobre 15 nt. Esos cortes filtran candidatos; no miden fuerza.';
  const CHEN = 'Chen YJ, Liu P, Nielsen AAK, Brophy JAN, Clancy K, Peterson T, Voigt CA. 2013. Nat. Methods 10:659-664. doi:10.1038/nmeth.2515: en la biblioteca sintética 1, los U-tracts con 3 o menos uridinas dieron TS ~ 1 (nota suplementaria 6). La misma nota dice que un U-tract perfecto no basta. La nota suplementaria 3 dice que TS no correlaciona con ΔGH ni con la longitud de la horquilla, y reescribe el U-score de d\'Aubenton Carafa (suma sobre 15 nt, de ~1.5 a ~7.15).';
  const CARAFA = 'd\'Aubenton Carafa Y, Brody E, Thermes C. 1990. J. Mol. Biol. 216:835-858: U-score del tracto de U, citado por Chen et al. 2013 nota suplementaria 3 y por Kingsford et al. 2007 ecuación 1.';
  const HEURISTIC = 'Es heurístico: la constante 1000000 de un bucle ilegal (el artículo no da el número), el tope de ' + MAX_SPAN + ' nt en lugar del filtro genómico de 59 nt, no plegar un literal de más de ' + LENGTH_CAP + ' bp, el desempate a favor de más pares, y contar las uridinas de la biblioteca 1 en la ventana de 15 nt del U-score. No es un modelo de TS.';

  function emptyReport() {
    return { terminators: [], hosts: [], diagnostics: [] };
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
    return String(token || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function classifyHost(token) {
    const raw = cleanToken(token);
    if (!raw) return null;
    const folded = foldHost(raw);
    const stems = ['escherichia', 'ecoli', 'k12', 'mg1655', 'bl21', 'top10', 'dh10b', 'jm109', 'nissle', 'w3110'];
    const ecoli = stems.some(function (stem) { return folded.includes(stem); }) || folded.startsWith('dh5');
    if (ecoli) return { token: raw, kind: 'ecoli', folded: folded };
    const notIntrinsic = ['cerevisiae', 'yeast', 's288c', 'pastoris', 'cho', 'hek293', 'hek', 'human', 'sapiens', 'thaliana', 'benthamiana', 'griseus', 'mammal', 'plant'];
    if (notIntrinsic.some(function (stem) { return folded.includes(stem); })) {
      return { token: raw, kind: 'not-intrinsic', folded: folded };
    }
    return { token: raw, kind: 'other', folded: folded };
  }

  function parseStrand(raw) {
    const token = cleanToken(raw).toLowerCase();
    if (token === '+' || token === 'forward' || token === 'plus') return '+';
    if (token === '-' || token === 'reverse' || token === 'complement' || token === 'minus') return '-';
    return 'unknown';
  }

  function reverseComplement(seq) {
    const pair = { A: 'T', T: 'A', G: 'C', C: 'G' };
    let out = '';
    for (let i = seq.length - 1; i >= 0; i -= 1) out += pair[seq[i]] || 'N';
    return out;
  }

  function pairTenths(a, b) {
    const xy = a + b;
    if (xy === 'GC' || xy === 'CG') return -23;
    if (xy === 'AT' || xy === 'TA') return -9;
    if (xy === 'GT' || xy === 'TG') return 13;
    return 35;
  }

  function countT(tail) {
    let count = 0;
    for (let i = 0; i < tail.length; i += 1) if (tail[i] === 'T') count += 1;
    return count;
  }

  function uScore(tail) {
    const n = Math.min(TAIL, String(tail || '').length);
    let weight = 1;
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      weight *= tail[i] === 'T' ? 0.9 : 0.6;
      sum += weight;
    }
    return sum;
  }

  function preferFold(current, next) {
    if (!next) return current;
    if (!current) return next;
    if (next.score < current.score) return next;
    if (next.score === current.score && next.pairs > current.pairs) return next;
    return current;
  }

  function findCandidates(seq) {
    const n = seq.length;
    const dp = new Array(n);
    for (let i = 0; i < n; i += 1) dp[i] = new Array(MAX_SPAN);

    function at(i, j) {
      if (i < 0 || j < i || j >= n) return null;
      const index = j - i;
      if (index >= MAX_SPAN) return null;
      return dp[i][index];
    }

    const limit = Math.min(MAX_SPAN, n);
    for (let span = 1; span <= limit; span += 1) {
      const index = span - 1;
      for (let i = 0; i + span - 1 < n; i += 1) {
        const j = i + span - 1;
        let best = null;
        if (span >= LOOP_MIN && span <= LOOP_MAX) {
          best = { score: 10 * (span - 2), pairs: 0, left: 0, right: 0, loop: span };
        } else {
          best = { score: LARGE, pairs: 0, left: 0, right: 0, loop: 0 };
        }
        if (j - 1 >= i + 1) {
          const inside = at(i + 1, j - 1);
          if (inside && inside.score < LARGE) {
            best = preferFold(best, {
              score: inside.score + pairTenths(seq[i], seq[j]),
              pairs: inside.pairs + 1,
              left: inside.left + 1,
              right: inside.right + 1,
              loop: inside.loop,
            });
          }
        }
        if (span >= 2) {
          const gapL = at(i + 1, j);
          if (gapL && gapL.score < LARGE) {
            best = preferFold(best, {
              score: gapL.score + GAP_TENTHS,
              pairs: gapL.pairs,
              left: gapL.left + 1,
              right: gapL.right,
              loop: gapL.loop,
            });
          }
          const gapR = at(i, j - 1);
          if (gapR && gapR.score < LARGE) {
            best = preferFold(best, {
              score: gapR.score + GAP_TENTHS,
              pairs: gapR.pairs,
              left: gapR.left,
              right: gapR.right + 1,
              loop: gapR.loop,
            });
          }
        }
        dp[i][index] = best;
      }
    }

    const found = [];
    for (let i = 0; i < n; i += 1) {
      const last = Math.min(n - 1, i + MAX_SPAN - 1);
      for (let j = i; j <= last; j += 1) {
        const cell = dp[i][j - i];
        if (!cell || cell.score > SCORE_MAX_TENTHS) continue;
        if (cell.pairs < STEM_MIN || cell.left < STEM_MIN || cell.right < STEM_MIN) continue;
        if (cell.loop < LOOP_MIN || cell.loop > LOOP_MAX) continue;
        const tail = seq.slice(j + 1, j + 1 + TAIL);
        const complete = tail.length === TAIL;
        found.push({
          start: i + 1,
          end: j + 1,
          scoreTenths: cell.score,
          pairs: cell.pairs,
          left: cell.left,
          right: cell.right,
          loop: cell.loop,
          tail: tail,
          complete: complete,
          thymines: countT(tail),
          uscore: complete ? uScore(tail) : null,
        });
      }
    }
    return found;
  }

  function betterCandidate(candidate, incumbent) {
    if (!incumbent) return true;
    if (candidate.thymines !== incumbent.thymines) return candidate.thymines > incumbent.thymines;
    const left = candidate.uscore == null ? -1 : candidate.uscore;
    const right = incumbent.uscore == null ? -1 : incumbent.uscore;
    if (Math.abs(left - right) > 1e-9) return left > right;
    if (candidate.scoreTenths !== incumbent.scoreTenths) return candidate.scoreTenths < incumbent.scoreTenths;
    if (candidate.start !== incumbent.start) return candidate.start < incumbent.start;
    return candidate.end < incumbent.end;
  }

  function selectCandidate(list) {
    let best = null;
    list.forEach(function (candidate) {
      if (betterCandidate(candidate, best)) best = candidate;
    });
    return best;
  }

  function classifyGeometry(dna) {
    const seq = String(dna || '');
    if (seq.length > LENGTH_CAP) return { located: false, reason: 'long', length: seq.length };
    if (seq.length < MIN_SPAN) return { located: false, reason: 'short', length: seq.length };
    const found = findCandidates(seq);
    if (!found.length) return { located: false, reason: 'no-hairpin', length: seq.length };
    const rich = found.filter(function (candidate) { return candidate.thymines > U_FAIL; });
    if (rich.length) return { located: true, reason: 'pass', length: seq.length, candidate: selectCandidate(rich) };
    const complete = found.filter(function (candidate) { return candidate.complete; });
    if (complete.length) return { located: true, reason: 'utract', length: seq.length, candidate: selectCandidate(complete) };
    return { located: true, reason: 'incomplete', length: seq.length, candidate: selectCandidate(found) };
  }

  function inspectLiteral(raw) {
    const text = String(raw || '');
    if (/[^ACGTUacgtu\s]/.test(text)) return { reason: 'impure', dna: '' };
    const dna = text.toUpperCase().replace(/\s+/g, '').replace(/U/g, 'T');
    if (!dna) return { reason: 'empty', dna: '' };
    return { reason: 'dna', dna: dna };
  }

  function terminatorName(trimmed) {
    const named = trimmed.match(/^terminator\s+([A-Za-z_][\w]*)\b/i);
    if (named) return named[1];
    if (/^terminator\b/i.test(trimmed)) return '';
    return null;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const lines = source.split('\n');
    const terminators = [];
    const hosts = [];
    let depth = 0;
    const stack = [];
    let pending = null;

    function current() {
      return stack.length ? stack[stack.length - 1] : null;
    }

    lines.forEach(function (line, index) {
      const lineNo = index + 1;
      const trimmed = line.trim();
      const hostMatch = trimmed.match(/^(organism|host|codon_host)\s*:\s*(.+)$/i);
      if (hostMatch) {
        const classified = classifyHost(hostMatch[2]);
        if (classified) hosts.push({ line: lineNo, host: classified });
      }

      const name = terminatorName(trimmed);
      const word = trimmed.match(/^([A-Za-z_][\w]*)\s+([A-Za-z_][\w]*)\b/);
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;

      if (pending && trimmed !== '' && opens === 0) pending = null;

      if (opens) {
        let kind = 'block';
        let blockName = '';
        if (name !== null) {
          kind = 'terminator';
          blockName = name;
          pending = null;
        } else if (pending && /^\{/.test(trimmed)) {
          kind = pending.kind;
          blockName = pending.name;
          pending = null;
        } else if (word) {
          kind = word[1].toLowerCase();
          blockName = word[2];
          pending = null;
        } else {
          pending = null;
        }
        stack.push({ kind: kind, name: blockName, depth: depth + 1, strand: '+' });
      } else if (name !== null) {
        pending = { kind: 'terminator', name: name };
      }

      const frame = current();
      if (frame && frame.kind === 'terminator') {
        const strandMatch = trimmed.match(/^strand\s*:\s*(.+)$/i);
        if (strandMatch) frame.strand = parseStrand(strandMatch[1]);
        const sequenceRe = /\b(?:sequence|data)(?:\s+([A-Za-z_][\w]*))?\s*[:=]\s*["']([^"']*)["']/gi;
        let match;
        while ((match = sequenceRe.exec(line))) {
          const inspected = inspectLiteral(match[2]);
          if (inspected.reason === 'empty') continue;
          terminators.push({
            name: frame.name || 'terminator',
            label: match[1] || '',
            raw: match[2],
            dna: inspected.dna,
            reason: inspected.reason,
            line: lineNo,
            frame: frame,
          });
        }
      }

      depth += opens - closes;
      if (depth < 0) depth = 0;
      while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
    });

    terminators.forEach(function (item) {
      item.strand = item.frame.strand;
      delete item.frame;
    });
    return { terminators: terminators, hosts: hosts };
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

  function transcriptOf(item) {
    if (item.reason !== 'dna' || item.strand !== '-') return item.dna;
    return reverseComplement(item.dna);
  }

  function analyzeTerminator(item) {
    if (item.reason !== 'dna') {
      return Object.assign({}, item, { geometry: { located: false, reason: item.reason }, host: null });
    }
    if (item.strand === 'unknown') {
      return Object.assign({}, item, { geometry: { located: false, reason: 'strand', length: item.dna.length }, host: null });
    }
    return Object.assign({}, item, { geometry: classifyGeometry(transcriptOf(item)), host: null });
  }

  function scoreText(tenths) {
    const sign = tenths < 0 ? '-' : '';
    const abs = Math.abs(tenths);
    return sign + Math.floor(abs / 10) + '.' + String(abs % 10);
  }

  function where(item) {
    const strand = item.strand === '-' ? ', leído en la hebra declarada −' : '';
    return 'el terminador ' + item.name + ' (línea ' + item.line + strand + ')';
  }

  function hairpinPhrase(candidate) {
    const score = 'puntuación ' + scoreText(candidate.scoreTenths);
    const uscore = candidate.uscore == null ? '' : ', U-score ' + candidate.uscore.toFixed(2);
    return 'horquilla de ' + candidate.pairs + ' pares, bucle de ' + candidate.loop
      + ' nt, ' + score + ', 3′ en la posición ' + candidate.end
      + ', cola de ' + candidate.tail.length + ' nt con ' + candidate.thymines + ' T' + uscore;
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
      citation: CHEN + ' ' + KINGSFORD,
    }, extra || {});
  }

  function hostNotice(line) {
    return diagnostic(
      'I-TERM',
      'info',
      'I-TERM: hay una secuencia de terminador y no hay organism, host ni codon_host. La geometría del terminador intrínseco se midió en E. coli; no se emite aviso de horquilla ni de U-tract. ' + CHEN,
      line,
      { terminator: null },
    );
  }

  function infoMessage(item) {
    const geometry = item.geometry;
    if (item.reason === 'impure' || (geometry && geometry.reason === 'impure')) {
      return 'I-TERM: el literal de ' + where(item) + ' no es ADN puro, así que no se pliega. ' + HEURISTIC;
    }
    if (item.strand === 'unknown' || (geometry && geometry.reason === 'strand')) {
      return 'I-TERM: ' + where(item) + ' declara una hebra que no es +, −, forward, reverse ni complement. No se decide la geometría. ' + HEURISTIC;
    }
    if (geometry && geometry.reason === 'long') {
      return 'I-TERM: ' + where(item) + ' tiene ' + geometry.length + ' bp, por encima de ' + LENGTH_CAP + '. No se pliega un plásmido entero como si fuera un terminador. ' + HEURISTIC;
    }
    if (geometry && geometry.reason === 'short') {
      return 'I-TERM: ' + where(item) + ' tiene ' + geometry.length + ' bp, menos de los ' + MIN_SPAN + ' bp de un tallo de ' + STEM_MIN + ', un bucle de ' + LOOP_MIN + ' y el otro tallo. No se decide. ' + HEURISTIC;
    }
    if (geometry && geometry.reason === 'incomplete') {
      return 'I-TERM: ' + where(item) + ' tiene una ' + hairpinPhrase(geometry.candidate) + '. La cola no llega a ' + TAIL + ' nt ni a ' + (U_FAIL + 1) + ' T, así que no es la ventana en la que Chen et al. contaron las uridinas. No se decide. ' + CHEN + ' ' + HEURISTIC;
    }
    return 'I-TERM: ' + where(item) + ' no se decide. ' + HEURISTIC;
  }

  function withheldMessage(item) {
    const geometry = item.geometry;
    const detail = geometry && geometry.reason === 'utract'
      ? ' tiene una ' + hairpinPhrase(geometry.candidate) + '.'
      : ' no tiene una horquilla candidata.';
    return 'I-TERM: ' + where(item) + detail + ' El huésped ' + item.host.token
      + ' no es E. coli. ' + CHEN + ' ' + KINGSFORD + ' Esas cifras no se aplican como aviso. ' + HEURISTIC;
  }

  function stemMessage(item) {
    return 'W-TERM-STEM: ' + where(item) + ' no tiene una horquilla candidata (bucle de ' + LOOP_MIN + ' a ' + LOOP_MAX
      + ' nt, cada lado ≥ ' + STEM_MIN + ' nt, puntuación ≤ −2). Sin esa horquilla no hay U-tract que contar. Es un aviso, no un error, y no es una predicción de fuerza. '
      + KINGSFORD + ' ' + CHEN + ' ' + CARAFA + ' ' + HEURISTIC;
  }

  function uTractMessage(item) {
    const candidate = item.geometry.candidate;
    return 'W-TERM-UTRACT: ' + where(item) + ' tiene una ' + hairpinPhrase(candidate)
      + '. En la biblioteca sintética 1, un U-tract con ' + U_FAIL + ' o menos uridinas dio TS ~ 1. Es un aviso, no un error, y no predice TS: un U-tract más largo no garantiza terminación. '
      + CHEN + ' ' + CARAFA + ' ' + KINGSFORD + ' ' + HEURISTIC;
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.terminators.length) return emptyReport();
    const terminators = parsed.terminators.map(analyzeTerminator);
    const diagnostics = [];
    let missingHost = false;

    terminators.forEach(function (item) {
      item.host = chooseHost(parsed.hosts, item.line);
      const host = item.host;
      if (!host) {
        if (!missingHost) {
          missingHost = true;
          diagnostics.push(hostNotice(item.line));
        }
        return;
      }
      if (host.kind === 'not-intrinsic') return;

      const geometry = item.geometry;
      const failure = geometry && (geometry.reason === 'no-hairpin' || geometry.reason === 'utract');
      const undecided = !failure;
      if (undecided) {
        if (host.kind === 'ecoli' && geometry && geometry.reason !== 'pass') {
          diagnostics.push(diagnostic('I-TERM', 'info', infoMessage(item), item.line, {
            terminator: item.name,
            strand: item.strand,
          }));
        }
        return;
      }
      if (host.kind !== 'ecoli') {
        diagnostics.push(diagnostic('I-TERM', 'info', withheldMessage(item), item.line, {
          terminator: item.name,
          strand: item.strand,
          thymines: geometry.candidate ? geometry.candidate.thymines : null,
        }));
        return;
      }
      if (geometry.reason === 'no-hairpin') {
        diagnostics.push(diagnostic('W-TERM-STEM', 'warning', stemMessage(item), item.line, {
          terminator: item.name,
          strand: item.strand,
          thymines: null,
          pairs: null,
        }));
        return;
      }
      const candidate = geometry.candidate;
      diagnostics.push(diagnostic('W-TERM-UTRACT', 'warning', uTractMessage(item), item.line, {
        terminator: item.name,
        strand: item.strand,
        thymines: candidate.thymines,
        uscore: candidate.uscore,
        pairs: candidate.pairs,
        scoreTenths: candidate.scoreTenths,
        end: candidate.end,
      }));
    });

    return { terminators: terminators, hosts: parsed.hosts, diagnostics: diagnostics };
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    classifyHost: classifyHost,
    classifyGeometry: classifyGeometry,
    findCandidates: findCandidates,
    uScore: uScore,
    pairTenths: pairTenths,
    reverseComplement: reverseComplement,
    LOOP_MIN: LOOP_MIN,
    LOOP_MAX: LOOP_MAX,
    STEM_MIN: STEM_MIN,
    TAIL: TAIL,
    U_FAIL: U_FAIL,
    SCORE_MAX_TENTHS: SCORE_MAX_TENTHS,
    MAX_SPAN: MAX_SPAN,
    LENGTH_CAP: LENGTH_CAP,
    MIN_SPAN: MIN_SPAN,
    KINGSFORD: KINGSFORD,
    CHEN: CHEN,
    CARAFA: CARAFA,
    HEURISTIC: HEURISTIC,
  };
});
