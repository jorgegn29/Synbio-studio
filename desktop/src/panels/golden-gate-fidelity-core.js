/* Golden Gate / Type IIS overhang ligation fidelity.
   Rule 9 asks whether a screen would tell misassembly products apart.
   Rule 3 scores Gibson overlap Tm. This module does neither. It asks
   whether the 4 nt overhangs declared in one pot can ligate to the wrong
   partner: the same overhang twice, an overhang and its own complement
   written as two junctions, a self-complementary palindrome, or an
   overhang Potapov et al. 2018 name as mismatch-prone or slow.

   It reads one golden_gate block. It does not read `assembly { }` part
   lines, Gibson overlaps, or a sequence literal. It does not rewrite a
   sequence, does not fetch, and does not write a lock or an export.

   Every biological sentence below is tied to Potapov, Ong, Kucera,
   Langhorst, Bilotti, Pryor, Cantor, Canton, Knight, Evans and Lohman,
   ACS Synth. Biol. 2018, 7(11):2665-2674, doi:10.1021/acssynbio.8b00333.
   A cutoff this module chose, rather than a figure they published, is
   named in HEURISTICS and the diagnostic says so.

   Not used as thresholds, because the paper does not define them that way:
   - Figure 3 edge G:T shares (2.88% and 2.53%) are the fraction of
     mismatch events that are that base pair, not the chance that two
     particular overhangs ligate.
   - Table 1 estimated fidelities (98.5%, 98.1%, 95.8%, 91.7%) are
     predictions for those sets. This module does not certify them and
     does not treat the sets as an allow-list.
   - The ~23% drop at junction 6 is not used: the results text writes
     GCCG/CGGC and the discussion writes GCCC/CGGC.
   - TNNA is not flagged as a class. Table 1 includes TACA, TAGA, TGAA
     and TCAA. Only the pair they call high-fidelity but low-efficiency,
     TAAA/ATTT, is marked, and the ~30% / ~33% figures stay attached to
     that FP experiment.
   - A one-base difference is not a warning. They say many such pairs
     form few or no mismatch products. The two-base rule of thumb is not
     applied.
   - Different palindromes are not marked as cross-talk. They predict
     only trace cross-talk among palindromic overhangs (Figure S10).

   Grammar, one key per line, comments with // or slash-star. The opening
   brace may sit on the golden_gate line or on a later line, with blank
   lines in between. A `{` that belongs to a different block is not taken.
   This file does not change the protocol or reagents parsers.

     golden_gate lac {
       enzyme: BsaI
       junction entry: TGCC
       junction promoter: GCAA
       junction scar: AATT
     }

   `junction name: TGCC/GGCA` is one Watson-Crick pair when the second
   side is the reverse complement. A second golden_gate block is another
   pot and is not compared with the first. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GoldenGateFidelityCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const OPEN = /^\s*golden_gate(?:\s+([A-Za-z_][\w]*))?\s*\{/;

  const CITE = {
    potapov: 'Potapov et al. 2018, ACS Synth. Biol. 7(11):2665-2674, doi:10.1021/acssynbio.8b00333.',
  };

  const HEURISTICS = {
    'lowfid-presence': 'Es heurístico avisar por la sola presencia de GGCG o GGCC. Potapov et al. 2018 dicen que en el ensayo multiplexado (T4, 18 h, 25°C) la mayoría de los compañeros de esos overhangs tenían al menos un desapareamiento, y también dicen que un overhang de baja fidelidad puede usarse si esos compañeros no están. El texto no lista la pareja ni da un porcentaje.',
  };

  const LOW_FIDELITY = {
    GGCG: 'GGCG',
    CGCC: 'GGCG',
    GGCC: 'GGCC',
  };

  function cite(extra) {
    return extra ? extra + ' ' + CITE.potapov : CITE.potapov;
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

  function revcomp(seq) {
    const table = { A: 'T', C: 'G', G: 'C', T: 'A' };
    return seq.split('').reverse().map((base) => table[base] || '').join('');
  }

  function canonical(seq) {
    const mate = revcomp(seq);
    return seq <= mate ? seq : mate;
  }

  function palindrome(seq) {
    return seq === revcomp(seq);
  }

  function allGC(seq) {
    return /^[GC]{4}$/.test(seq);
  }

  function blank() {
    return {
      version: VERSION,
      applicable: false,
      blocks: [],
      diagnostics: [],
      heuristics: [],
    };
  }

  function walkLine(line, depth, skipUntilBrace) {
    let content = '';
    let started = !skipUntilBrace;
    let quote = null;
    let closed = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quote) {
        if (started) content += ch;
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        if (started) content += ch;
        continue;
      }
      if (!started) {
        if (ch === '{') {
          depth += 1;
          started = true;
        }
        continue;
      }
      if (ch === '{') {
        depth += 1;
        continue;
      }
      if (ch === '}') {
        depth -= 1;
        if (depth <= 0) {
          closed = true;
          break;
        }
        continue;
      }
      content += ch;
    }
    return { content: content.trim(), depth: depth, closed: closed };
  }

  function stripToken(value) {
    return String(value || '').replace(/^["'\s]+|["'\s,;]+$/g, '').trim();
  }

  function classify(raw) {
    const text = stripToken(raw).replace(/\s+/g, '');
    if (!text) return { kind: 'len' };
    const parts = text.split('/');
    if (parts.length > 2 || parts.some((part) => part.length === 0)) return { kind: 'base' };
    for (let i = 0; i < parts.length; i += 1) {
      const side = parts[i].toUpperCase();
      parts[i] = side;
      if (!/^[ACGT]+$/.test(side)) return { kind: 'base' };
      if (side.length !== 4) return { kind: 'len' };
    }
    if (parts.length === 2 && parts[1] !== revcomp(parts[0])) {
      return { kind: 'pair', seq: parts[0], mate: parts[1] };
    }
    return { kind: 'ok', seq: parts[0] };
  }

  function readJunction(content, lineNo, block) {
    const named = content.match(/^(?:junction|overhang)\s+(\S+)\s*[:=]\s*(.+)$/i);
    const bare = content.match(/^(?:junction|overhang)\s*[:=]\s*(.+)$/i);
    if (!named && !bare) return;
    const id = named ? named[1] : 'junction@' + lineNo;
    const raw = named ? named[2] : bare[1];
    const parsed = classify(raw);
    block.junctions.push({
      id: id,
      line: lineNo,
      kind: parsed.kind,
      seq: parsed.seq || '',
      mate: parsed.mate || '',
      raw: stripToken(raw),
    });
  }

  const BARE = /^\s*golden_gate(?:\s+([A-Za-z_][\w]*))?\s*$/;

  function braceAfter(lines, from) {
    let j = from;
    while (j < lines.length && lines[j].trim() === '') j += 1;
    if (j < lines.length && /^\s*\{/.test(lines[j])) return j;
    return -1;
  }

  function parseSource(text) {
    const lines = uncomment(text).split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      const same = lines[i].match(OPEN);
      const bare = same ? null : lines[i].match(BARE);
      if (!same && !bare) {
        i += 1;
        continue;
      }
      const declaredAt = i;
      let start = i;
      if (!same) {
        const brace = braceAfter(lines, i + 1);
        if (brace < 0) {
          i += 1;
          continue;
        }
        start = brace;
      }
      const block = { name: ((same || bare)[1]) || '', line: declaredAt + 1, junctions: [] };
      let depth = 0;
      let closed = false;
      let first = true;
      i = start;
      while (i < lines.length && !closed) {
        const walked = walkLine(lines[i], depth, first);
        depth = walked.depth;
        closed = walked.closed;
        if (walked.content) readJunction(walked.content, i + 1, block);
        first = false;
        i += 1;
      }
      blocks.push(block);
    }
    return { applicable: blocks.length > 0, blocks: blocks };
  }

  function fromObject(input) {
    const source = input || {};
    const list = Array.isArray(source.junctions) ? source.junctions : [];
    const block = { name: source.name ? String(source.name) : '', line: 1, junctions: [] };
    list.forEach((item, index) => {
      const row = item || {};
      const seq = row.overhang != null ? row.overhang : row.seq;
      const parsed = classify(seq);
      block.junctions.push({
        id: row.id ? String(row.id) : 'junction@' + (index + 1),
        line: Number.isInteger(row.line) ? row.line : index + 1,
        kind: parsed.kind,
        seq: parsed.seq || '',
        mate: parsed.mate || '',
        raw: stripToken(seq),
      });
    });
    return { applicable: true, blocks: [block] };
  }

  function judge(parsed) {
    if (!parsed || !parsed.applicable) return blank();
    const diagnostics = [];
    const used = new Set();

    function add(code, severity, line, message, heuristic) {
      diagnostics.push({
        severity: severity,
        line: line || 1,
        code: code,
        message: code + ': ' + message,
      });
      if (heuristic) used.add(heuristic);
    }

    (parsed.blocks || []).forEach((block) => {
      const scored = [];
      (block.junctions || []).forEach((junction) => {
        if (junction.kind === 'len') {
          add('I-OH-LEN', 'info', junction.line, 'la unión ' + junction.id + ' escribe «' + junction.raw + '». Este módulo solo puntúa overhangs de 4 nt. ' + cite('Potapov et al. 2018 perfilan cuatro bases; otra longitud no hereda esas observaciones.'));
          return;
        }
        if (junction.kind === 'base') {
          add('I-OH-BASE', 'info', junction.line, 'la unión ' + junction.id + ' escribe «' + junction.raw + '». No es un overhang concreto de A, C, G y T, y no se puntúa. ' + cite(''));
          return;
        }
        if (junction.kind === 'pair') {
          add('E-OH-PAIR', 'error', junction.line, 'la unión ' + junction.id + ' escribe ' + junction.seq + '/' + junction.mate + ' y esos dos lados no son complementarios. ' + cite('El producto de ligación que definen es el par Watson-Crick: el overhang 5′ y el 5′ del otro sustrato, que es su complemento inverso. Esto no es una frecuencia de desajuste.'));
        }
        const seq = junction.seq;
        scored.push(junction);
        if (palindrome(seq)) {
          add('W-OH-PAL', 'warning', junction.line, 'la unión ' + junction.id + ' declara ' + seq + ', igual a su complemento inverso, así que puede ligar consigo mismo. ' + cite('Potapov et al. 2018 recuerdan que conviene evitar los overhangs palindrómicos autocomplementarios. No publican una tasa de autoligación y aquí no se inventa. Entre palíndromos distintos predicen solo una conversación cruzada residual (Figura S10); este módulo no marca esa conversación.'));
        }
        if (seq === 'TTAA' || seq === 'TATA') {
          add('W-OH-POOR', 'warning', junction.line, 'la unión ' + junction.id + ' declara ' + seq + '. ' + cite('Potapov et al. 2018 dicen que hay que evitar TTAA y TATA porque reaccionan mal. No dan un porcentaje para esos dos.'));
        }
        if (seq === 'TAAA' || seq === 'ATTT') {
          add('W-OH-SLOW', 'warning', junction.line, 'la unión ' + junction.id + ' declara ' + seq + ', el par TAAA/ATTT. ' + cite('Potapov et al. 2018 lo llaman de alta fidelidad y baja eficiencia. En el conjunto FP de 10 fragmentos la unión 7 tuvo un descenso de ~30% respecto de las otras uniones, y la leyenda de la Figura 4 dice una incidencia reducida ~33%. Esas dos cifras son de ese experimento (5 min a 37°C y 5 min a 16°C, 30 ciclos) y no son un umbral para otros overhangs. No se marca toda la clase TNNA: la Tabla 1 incluye TACA, TAGA, TGAA y TCAA.'));
        }
        if (allGC(seq)) {
          add('W-OH-GC', 'warning', junction.line, 'la unión ' + junction.id + ' declara ' + seq + ', 100% G/C. ' + cite('Potapov et al. 2018 dicen que esos overhangs pueden no ensamblar con la eficiencia que predice el ensayo de ligación, porque Golden Gate añade digestión y fusión, y los conjuntos de la Tabla 1 los evitan. No se usa un porcentaje: el texto nombra la unión 6 como GCCG/CGGC y la discusión como GCCC/CGGC, y no se elige una grafía.'));
        }
        if (LOW_FIDELITY[seq]) {
          add('W-OH-LOWFID', 'warning', junction.line, 'la unión ' + junction.id + ' declara ' + seq + (seq === LOW_FIDELITY[seq] ? '' : ', el mismo par que ' + LOW_FIDELITY[seq]) + '. ' + cite(HEURISTICS['lowfid-presence']), 'lowfid-presence');
        }
      });

      const byKey = new Map();
      scored.forEach((junction) => {
        const key = canonical(junction.seq);
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(junction);
      });
      byKey.forEach((list) => {
        if (list.length < 2) return;
        const bySeq = new Map();
        list.forEach((junction) => {
          if (!bySeq.has(junction.seq)) bySeq.set(junction.seq, []);
          bySeq.get(junction.seq).push(junction);
        });
        bySeq.forEach((same, seq) => {
          if (same.length < 2) return;
          const names = same.map((junction) => junction.id + ' (' + seq + ')').join(', ');
          add('E-OH-DUP', 'error', same[1].line, 'las uniones ' + names + ' declaran el mismo overhang. ' + cite('El orden en Golden Gate lo fija un par Watson-Crick distinto por unión; dos uniones iguales pueden ligar cruzadas. No es una tasa de desajuste.'));
        });
        if (bySeq.size > 1) {
          const names = list.map((junction) => junction.id + ' (' + junction.seq + ')').join(', ');
          add('E-OH-COMPLEMENT', 'error', list[list.length - 1].line, 'las uniones ' + names + ' son el mismo par Watson-Crick escrito desde las dos hebras. ' + cite('La Tabla 1 muestra un solo miembro de cada par complementario. No son dos uniones ortogonales.'));
        }
      });
    });

    diagnostics.sort((a, b) => a.line - b.line || a.code.localeCompare(b.code) || a.message.localeCompare(b.message));
    return {
      version: VERSION,
      applicable: true,
      blocks: (parsed.blocks || []).map((block) => ({
        name: block.name,
        line: block.line,
        junctions: (block.junctions || []).filter((junction) => junction.kind === 'ok' || junction.kind === 'pair').map((junction) => ({
          id: junction.id,
          seq: junction.seq,
          line: junction.line,
        })),
      })),
      diagnostics: diagnostics,
      heuristics: Array.from(used),
    };
  }

  function evaluate(input) {
    if (typeof input === 'string') return judge(parseSource(input));
    if (input == null || typeof input !== 'object') return blank();
    return judge(fromObject(input));
  }

  function evaluateSource(text) {
    return evaluate(text);
  }

  return {
    VERSION: VERSION,
    CITE: CITE,
    HEURISTICS: HEURISTICS,
    OPEN: OPEN,
    evaluate: evaluate,
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    revcomp: revcomp,
  };
});
