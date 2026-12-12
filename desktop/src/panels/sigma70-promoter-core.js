/* σ70 promoter geometry.
   A custom promoter often fails because the spacer between the -35 and
   -10 hexamers is not the length σ70 can use, even when both boxes look
   right on their own. Rule 5 only compares a promoter name with the host
   class. This module measures the spacer on a promoter sequence. It does
   not rewrite that sequence and it does not predict a fold change.

   Sequences are read only inside a promoter block, in the forms the
   snippets already use (client/snippets/bioscript.json):
   - `sequence: "TTGACA..."` and `sequence name = "TTGACA..."`
   - `data: "TTGACA..."`
   A gene, cds, or file-level `sequence name = "..."` is not a promoter.
   Comments are blanked first. A literal that is not pure DNA (the
   placeholder `TTGACA-N17-TATAAT`) is not collapsed into a fake spacer.

   The search is not the Harley and Reynolds aligner. That aligner used
   the transcription start, which these blocks do not declare, so the
   start-site offset they reported (7±1 bp for 75% of promoters) is not
   judged. Hexamers are the consensus they give, TTGACA and TATAAT.
   Pairs are tried at spacer lengths 12 through 23, the range of the
   synthetic σ70 library in Klein et al. 2021. A pair is "located" only
   when each hexamer has at least 3 identities and the total is at least
   7. Both cutoffs are heuristics: the araBAD -35/-10 in the repo's pBAD
   literal scores 4/6 and 3/6. Among pairs, the one with the higher
   (identities − penalty) is kept. The penalty is 0 at 16–18 bp, 1 at
   15 or 19 bp, and |spacer−17| otherwise. It only breaks competition
   between alignments; it is not an expression model. Ties go to the
   spacer closer to 17, then to more identities, then to the leftmost
   pair. A 6/6 pair is chosen over every imperfect pair, so a consensus
   written at 14, 20, or 23 bp is not hidden by a weaker alignment nearer
   17. Among 6/6 pairs, the same penalty applies.

   Host lines are `organism:`, `host:`, and `codon_host:`. Warnings are
   only for E. coli names the repo already uses. Another declared host
   gets at most an info marker: the 92% figure and the 15–19 bp window
   are E. coli results. Yeast, mammalian, and plant names are not σ70
   and stay silent. No host → one info marker, never a spacer warning.
   A sequence that starts with the T7 promoter TAATACGACTCACTATA is not
   scored (Studier and Moffatt 1986).

   Bands, once a pair is located in E. coli:
   - 16, 17 or 18 bp: silent. Harley and Reynolds 1987: 92% of 263
     promoters have a spacer of 17±1 bp.
   - 15 or 19 bp: I-SIGMA-SPACER. Outside that 92%, inside the window
     where Klein et al. 2021 still saw high expression.
   - 12–14 or 20–23 bp: W-SIGMA-SPACER. Klein et al. saw expression drop
     outside 15–19 bp, still above a random-sequence background, so this
     is a warning and not an error.
   The extended -10 TG at -15/-14 (Mitchell et al. 2003; the third-to-last
   and second-to-last bases of the spacer) is reported and does not change
   the band. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Sigma70PromoterCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CONSENSUS_35 = 'TTGACA';
  const CONSENSUS_10 = 'TATAAT';
  const SPACER_MIN = 12;
  const SPACER_MAX = 23;
  const MIN_EACH = 3;
  const MIN_TOTAL = 7;
  const T7_PREFIX = 'TAATACGACTCACTATA';

  const HARLEY = 'Harley CB, Reynolds RP. 1987. Nucleic Acids Res. 15:2343-2361: el 92% de 263 promotores de E. coli tiene un espaciador de 17±1 bp entre -35 (TTGACA) y -10 (TATAAT).';
  const KLEIN = 'Klein CA, Teufel M, Weile CJ, Sobetzko P. 2021. Sci. Rep. doi:10.1038/s41598-021-03817-4: en una biblioteca sintética de σ70 la expresión alta se observó entre 15 y 19 bp; por debajo de 15 y por encima de 19 bajó y siguió por encima del fondo de una secuencia aleatoria.';
  const MITCHELL = 'Mitchell JE, Zheng D, Busby SJW, Minchin SD. 2003. Nucleic Acids Res. 31:4689-4695: el -10 extendido es TG en -15/-14.';
  const STUDIER = 'Studier FW, Moffatt BA. 1986. J. Mol. Biol. 189:113-130: TAATACGACTCACTATA es el promotor de la T7 RNAP, no de σ70.';
  const HEURISTIC = 'El umbral de ' + MIN_EACH + '/6 en cada hexámero y ' + MIN_TOTAL + ' identidades en total, la búsqueda entre ' + SPACER_MIN + ' y ' + SPACER_MAX + ' bp, y la penalización de alineación (0 en 16–18 bp, 1 en 15 o 19, y |espaciador−17| fuera de eso) son heurísticos: no son el alineador de Harley y Reynolds, que usaba el sitio de inicio. La penalización solo elige entre alineamientos; no es un modelo de expresión.';

  function emptyReport() {
    return { promoters: [], hosts: [], diagnostics: [] };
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

  function identities(hex, consensus) {
    let count = 0;
    for (let i = 0; i < consensus.length; i += 1) {
      if (hex[i] === consensus[i]) count += 1;
    }
    return count;
  }

  function classifyHost(token) {
    const raw = cleanToken(token);
    if (!raw) return null;
    const folded = foldHost(raw);
    const ecoli = folded.includes('escherichia')
      || folded.includes('ecoli')
      || folded === 'k12'
      || folded === 'mg1655'
      || folded === 'bl21'
      || folded === 'bl21de3'
      || folded.startsWith('dh5');
    if (ecoli) return { token: raw, kind: 'ecoli', folded: folded };
    const notSigma = ['cerevisiae', 'yeast', 's288c', 'pastoris', 'cho', 'hek293', 'hek', 'human', 'sapiens', 'thaliana', 'benthamiana', 'griseus', 'mammal', 'plant'];
    if (notSigma.some(function (stem) { return folded.includes(stem); })) {
      return { token: raw, kind: 'not-sigma70', folded: folded };
    }
    return { token: raw, kind: 'other', folded: folded };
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

  function bandOf(spacer) {
    if (spacer >= 16 && spacer <= 18) return 'consensus';
    if (spacer === 15 || spacer === 19) return 'high';
    return 'low';
  }

  function alignmentPenalty(spacer) {
    const distance = Math.abs(spacer - 17);
    if (distance <= 1) return 0;
    if (distance === 2) return 1;
    return distance;
  }

  function alignmentScore(candidate) {
    return candidate.total - alignmentPenalty(candidate.spacer);
  }

  function betterPair(candidate, incumbent) {
    if (!incumbent) return true;
    const left = alignmentScore(candidate);
    const right = alignmentScore(incumbent);
    if (left !== right) return left > right;
    const distanceLeft = Math.abs(candidate.spacer - 17);
    const distanceRight = Math.abs(incumbent.spacer - 17);
    if (distanceLeft !== distanceRight) return distanceLeft < distanceRight;
    if (candidate.total !== incumbent.total) return candidate.total > incumbent.total;
    return candidate.index < incumbent.index;
  }

  function passes(candidate) {
    return candidate.m35 >= MIN_EACH && candidate.m10 >= MIN_EACH && candidate.total >= MIN_TOTAL;
  }

  function extendedMinus10(gap) {
    return gap.length >= 3 && gap[gap.length - 3] === 'T' && gap[gap.length - 2] === 'G';
  }

  function locate(dna) {
    const seq = String(dna || '');
    const candidates = [];
    for (let spacer = SPACER_MIN; spacer <= SPACER_MAX; spacer += 1) {
      const span = 6 + spacer + 6;
      for (let index = 0; index + span <= seq.length; index += 1) {
        const minus35 = seq.slice(index, index + 6);
        const gap = seq.slice(index + 6, index + 6 + spacer);
        const minus10 = seq.slice(index + 6 + spacer, index + span);
        const m35 = identities(minus35, CONSENSUS_35);
        const m10 = identities(minus10, CONSENSUS_10);
        candidates.push({
          index: index,
          position: index + 1,
          spacer: spacer,
          minus35: minus35,
          minus10: minus10,
          gap: gap,
          m35: m35,
          m10: m10,
          total: m35 + m10,
        });
      }
    }
    if (!candidates.length) {
      return { located: false, reason: 'short', length: seq.length, slack: false };
    }
    const perfect = candidates.filter(function (candidate) {
      return candidate.m35 === 6 && candidate.m10 === 6;
    });
    const pool = perfect.length ? perfect : candidates;
    let best = null;
    let richest = null;
    pool.forEach(function (candidate) {
      if (betterPair(candidate, best)) best = candidate;
    });
    candidates.forEach(function (candidate) {
      if (!richest || candidate.total > richest.total || (candidate.total === richest.total && candidate.index < richest.index)) {
        richest = candidate;
      }
    });
    const located = passes(best);
    return {
      located: located,
      reason: located ? 'ok' : 'weak',
      length: seq.length,
      slack: richest.total !== best.total,
      position: best.position,
      spacer: best.spacer,
      minus35: best.minus35,
      minus10: best.minus10,
      m35: best.m35,
      m10: best.m10,
      total: best.total,
      extended10: extendedMinus10(best.gap),
      band: bandOf(best.spacer),
    };
  }

  function inspectLiteral(raw) {
    const text = String(raw || '');
    if (/[^ACGTUacgtu\s]/.test(text)) return { reason: 'impure', dna: '' };
    const dna = text.toUpperCase().replace(/\s+/g, '').replace(/U/g, 'T');
    if (!dna) return { reason: 'empty', dna: '' };
    if (dna.startsWith(T7_PREFIX)) return { reason: 't7', dna: dna };
    return { reason: 'dna', dna: dna };
  }

  function parseSource(text) {
    const source = uncomment(text);
    const lines = source.split('\n');
    const promoters = [];
    const hosts = [];
    let depth = 0;
    const stack = [];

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

      const promoterHeader = trimmed.match(/^promoter\s+([A-Za-z_][\w]*)\b/i);
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;
      if (opens) {
        if (promoterHeader) {
          stack.push({ kind: 'promoter', name: promoterHeader[1], depth: depth + 1 });
        } else {
          const word = trimmed.match(/^([A-Za-z_][\w]*)\b/);
          stack.push({ kind: word ? word[1].toLowerCase() : 'block', name: '', depth: depth + 1 });
        }
      }

      const frame = current();
      if (frame && frame.kind === 'promoter') {
        const sequenceRe = /\b(?:sequence|data)(?:\s+([A-Za-z_][\w]*))?\s*[:=]\s*["']([^"']*)["']/gi;
        let match;
        while ((match = sequenceRe.exec(line))) {
          const inspected = inspectLiteral(match[2]);
          if (inspected.reason === 'empty') continue;
          promoters.push({
            name: frame.name,
            label: match[1] || '',
            raw: match[2],
            dna: inspected.dna,
            reason: inspected.reason,
            line: lineNo,
          });
        }
      }

      depth += opens - closes;
      if (depth < 0) depth = 0;
      while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
    });

    return { promoters: promoters, hosts: hosts };
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
      citation: HARLEY + ' ' + KLEIN,
    }, extra || {});
  }

  function boxPhrase(geometry) {
    return '-35 ' + geometry.minus35 + ' (' + geometry.m35 + '/6 frente a ' + CONSENSUS_35
      + ') y -10 ' + geometry.minus10 + ' (' + geometry.m10 + '/6 frente a ' + CONSENSUS_10 + ')';
  }

  function tgPhrase(geometry) {
    return geometry.extended10
      ? ' El TG de -15/-14 está presente.'
      : ' El TG de -15/-14 no está presente.';
  }

  function where(promoter) {
    return 'el promotor ' + promoter.name + ' (línea ' + promoter.line + ')';
  }

  function spacerMessage(code, promoter, geometry) {
    const lead = code === 'W-SIGMA-SPACER' ? 'W-SIGMA-SPACER: ' : 'I-SIGMA-SPACER: ';
    const tail = code === 'W-SIGMA-SPACER'
      ? ' Queda fuera de 15–19 bp. Es un aviso, no un error.'
      : ' Queda fuera del 17±1 bp y dentro de 15–19 bp, donde la expresión siguió siendo alta. Es informativo, no un aviso de fallo.';
    return lead + where(promoter) + ' tiene ' + boxPhrase(geometry)
      + ' separadas por ' + geometry.spacer + ' bp (la -35 empieza en la posición ' + geometry.position + ').'
      + tail + tgPhrase(geometry) + ' ' + MITCHELL + ' ' + HARLEY + ' ' + KLEIN + ' ' + HEURISTIC;
  }

  function withheldMessage(promoter, geometry) {
    return 'I-SIGMA: ' + where(promoter) + ' tiene un espaciador de ' + geometry.spacer
      + ' bp (' + boxPhrase(geometry) + '), pero el huésped ' + promoter.host.token
      + ' no es E. coli. ' + HARLEY + ' ' + KLEIN + ' Esas cifras no se aplican como aviso.';
  }

  function weakMessage(promoter, geometry) {
    if (promoter.reason === 'impure') {
      return 'I-SIGMA: el literal del promotor ' + promoter.name + ' (línea ' + promoter.line
        + ') no es ADN puro, así que no se mide el espaciador. ' + HEURISTIC;
    }
    if (promoter.reason === 'short' || (geometry && geometry.reason === 'short')) {
      const length = geometry && geometry.length ? geometry.length : (promoter.dna || '').length;
      return 'I-SIGMA: ' + where(promoter) + ' tiene ' + length
        + ' bp, menos de los ' + (6 + SPACER_MIN + 6) + ' bp de un par -35, espaciador de '
        + SPACER_MIN + ' y -10. No se decide el espaciador. ' + HEURISTIC;
    }
    return 'I-SIGMA: en ' + where(promoter) + ' ningún par entre ' + SPACER_MIN + ' y ' + SPACER_MAX
      + ' bp alcanza ' + MIN_EACH + '/6 en cada hexámero y ' + MIN_TOTAL
      + ' identidades en total. No se decide el espaciador. ' + HEURISTIC;
  }

  function hostNotice(line) {
    return diagnostic(
      'I-SIGMA',
      'info',
      'I-SIGMA: hay una secuencia de promotor y no hay organism, host ni codon_host. La geometría σ70 depende del huésped; no se emite aviso de espaciador. ' + HARLEY,
      line,
      { promoter: null, spacer: null },
    );
  }

  function analyzePromoter(promoter) {
    if (promoter.reason === 't7') {
      return Object.assign({}, promoter, { geometry: null, host: null });
    }
    if (promoter.reason !== 'dna') {
      return Object.assign({}, promoter, { geometry: { located: false, reason: promoter.reason }, host: null });
    }
    return Object.assign({}, promoter, { geometry: locate(promoter.dna), host: null });
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (!parsed.promoters.length) return emptyReport();
    const promoters = parsed.promoters.map(analyzePromoter);
    const diagnostics = [];
    let missingHost = false;

    promoters.forEach(function (promoter) {
      promoter.host = chooseHost(parsed.hosts, promoter.line);
      if (promoter.reason === 't7') return;
      const host = promoter.host;
      if (!host) {
        if (!missingHost) {
          missingHost = true;
          diagnostics.push(hostNotice(promoter.line));
        }
        return;
      }
      if (host.kind === 'not-sigma70') return;

      const geometry = promoter.geometry;
      const undecided = promoter.reason !== 'dna' || !geometry || !geometry.located;
      if (undecided) {
        if (host.kind === 'ecoli') {
          diagnostics.push(diagnostic('I-SIGMA', 'info', weakMessage(promoter, geometry), promoter.line, {
            promoter: promoter.name,
            spacer: null,
          }));
        }
        return;
      }

      if (geometry.band === 'consensus') return;
      if (host.kind !== 'ecoli') {
        diagnostics.push(diagnostic('I-SIGMA', 'info', withheldMessage(promoter, geometry), promoter.line, {
          promoter: promoter.name,
          spacer: geometry.spacer,
          position: geometry.position,
        }));
        return;
      }
      const code = geometry.band === 'high' ? 'I-SIGMA-SPACER' : 'W-SIGMA-SPACER';
      const severity = geometry.band === 'high' ? 'info' : 'warning';
      diagnostics.push(diagnostic(code, severity, spacerMessage(code, promoter, geometry), promoter.line, {
        promoter: promoter.name,
        spacer: geometry.spacer,
        position: geometry.position,
        minus35: geometry.minus35,
        minus10: geometry.minus10,
        m35: geometry.m35,
        m10: geometry.m10,
        extended10: geometry.extended10,
      }));
    });

    return { promoters: promoters, hosts: parsed.hosts, diagnostics: diagnostics };
  }

  return {
    evaluateSource: evaluateSource,
    locate: locate,
    classifyHost: classifyHost,
    parseSource: parseSource,
    bandOf: bandOf,
    extendedMinus10: extendedMinus10,
    CONSENSUS_35: CONSENSUS_35,
    CONSENSUS_10: CONSENSUS_10,
    SPACER_MIN: SPACER_MIN,
    SPACER_MAX: SPACER_MAX,
    MIN_EACH: MIN_EACH,
    MIN_TOTAL: MIN_TOTAL,
    T7_PREFIX: T7_PREFIX,
    HARLEY: HARLEY,
    KLEIN: KLEIN,
    MITCHELL: MITCHELL,
    STUDIER: STUDIER,
    HEURISTIC: HEURISTIC,
  };
});
