/* Auditoría local de toehold switches (riboreguladores de Green
   et al., 2014). El interruptor y el disparador son dos hebras de
   ARN. En el diseño canónico de primera generación el dominio
   toehold a mide 12 nt y el dominio b mide 18 nt. El RBS queda
   desapareado en un bucle de 11 nt. El codón de inicio AUG queda
   desapareado, como un bulto de 3 nt. Las bases justo antes y
   después del AUG se secuestran en dúplex. Después de la horquilla
   hay un enlazador común de 21 nt, cribado para que no tenga
   codones de parada.

   No es la regla 29 RbsSpacing, ni la regla 19 de terminadores, ni
   el análisis de riboswitches de rna-structure-engine.js. Este
   módulo es una heurística local, determinista y sin red. No
   calcula energía libre, no predice ON/OFF, no diseña la secuencia
   y no modela la cinética de desplazamiento de hebra. No reescribe
   el diseño.

   Apertura:
   - bloque explícito `toehold`, `toehold_switch`, `toehold_sensor`
     o `riboregulator_toehold` (con o sin nombre) que declare
     contenido real del bloque.
   Un riboswitch genérico, un rbs, un gene o una sequence suelta no
   abren la regla.

   Campos leídos en esos bloques:
   - interruptor: `switch:`, `sequence:`, `rna:`
   - disparador: `trigger:`
   - toehold: `toehold:` (dominio o longitud)
   - enlazador: `linker:`
   - CDS: `cds:` si se declara aparte
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:` o
   `rna:`, o nombrar un `sequence nombre = "..."` del mismo archivo.
   El catálogo se resuelve PRIMERO; un valor vacío o solo con
   separadores no cuenta. Los comentarios se anulan primero. La
   llave `{` puede ir en la línea siguiente. Un valor desnudo se
   corta en `^[ \t]+(?:<claves>)\s*[:=]`. El cierre ignora `}`
   dentro de comillas. T y U se tratan como equivalentes.

   Comprobaciones, solo cuando el dato necesario está declarado:
   - W-TOE-START: falta un AUG en el interruptor declarado.
   - W-TOE-RBS: no aparece un Shine-Dalgarno reconocible (AGGAGG,
     AAGGAG, GGAGG y variantes cercanas ya usadas en el repo). No
     se inventa un RBS.
   - W-TOE-STOP: codón de parada en marco dentro del enlazador
     declarado, o en el tramo de 21 nt inmediatamente posterior a
     la horquilla si el enlazador se puede delimitar sin adivinar
     (enlazador declarado, CDS declarado y localizado, o el
     enlazador AACCUGGCGGCAGCGCAAAAG verificado en diseños
     derivados). Si no se puede delimitar, no se avisa. Ese 21-mer
     no se exige como única secuencia válida.
   - W-TOE-TRIGGER: si hay interruptor y disparador, el disparador
     no contiene el complementario inverso de la región sensora 5'
     (toehold a + tallo b). La ventana no pasa de esa región: 12+18
     = 30 nt canónicos, o la longitud de toehold declarada + 18 nt.
     Un líder T7 GGG u otros flancos no alargan la ventana. Se
     informan desajustes. Si el disparador es más corto que la
     longitud de toehold declarada, se avisa. Si falta el
     disparador, no se inventa el aviso.
   - W-TOE-LEN: si la longitud del toehold está declarada y no es
     12 nt, se avisa citando el diseño canónico, sin afirmar que
     otra longitud sea imposible. Si no está declarada, no se
     infiere.
   - W-TOE-CHARS: carácter fuera de A/C/G/U/T.
   - I-TOE: resumen cuando no hay avisos.

   Literatura:
   - Green AA, Silver PA, Collins JJ, Yin P. 2014. Cell
     159:925-939. doi:10.1016/j.cell.2014.10.002.

   Diagnósticos (source ToeholdSwitch):
   - W-TOE-START, W-TOE-RBS, W-TOE-STOP, W-TOE-TRIGGER, W-TOE-LEN,
     W-TOE-CHARS
   - I-TOE: resumen cuando no hay avisos.

   Límites: no calcula energía libre, no predice ON/OFF, no diseña
   la secuencia, no modela la cinética de desplazamiento de hebra.
   Heurística local, sin red. No reescribe secuencias. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioToeholdSwitch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const GREEN = 'Green AA, Silver PA, Collins JJ, Yin P. 2014. Cell 159:925-939. doi:10.1016/j.cell.2014.10.002: el interruptor y el disparador son dos hebras de ARN; el toehold canónico a mide 12 nt y el dominio b mide 18 nt; el RBS queda desapareado en un bucle de 11 nt; el AUG queda desapareado como un bulto de 3 nt; después de la horquilla hay un enlazador común de 21 nt cribado para que no tenga codones de parada.';
  const LIMIT = 'Heurística local: no calcula energía libre, no predice ON/OFF, no diseña la secuencia y no modela la cinética de desplazamiento de hebra. Sin red. No reescribe la secuencia.';
  const LINKER_21 = 'AACCUGGCGGCAGCGCAAAAG';
  const CANON_TOEHOLD = 12;
  const CANON_STEM = 18;
  const CANON_LINKER = 21;

  const CITE = {
    green: GREEN,
    limit: LIMIT,
  };

  const FIELD_KEYS = {
    switch: true, sequence: true, rna: true, trigger: true, toehold: true,
    linker: true, cds: true, dna: true, name: true,
  };

  const SWITCH_KEYS = { switch: true, sequence: true, rna: true };
  const OPEN_KEYS = {
    switch: true, sequence: true, rna: true, trigger: true, toehold: true,
    linker: true, cds: true, dna: true,
  };

  const SD_MOTIFS = [
    'AGGAGG', 'AAGGAGG', 'AAGGAG', 'AGGAGGU', 'UAAGGAGG', 'AAGGAGGU',
    'GGAGG', 'AGGAG', 'AAGGA',
  ];

  const STOP = { UAA: true, UAG: true, UGA: true };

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

  function lineOf(source, index) {
    let line = 1;
    const stop = Math.min(index, source.length);
    for (let i = 0; i < stop; i += 1) if (source[i] === '\n') line += 1;
    return line;
  }

  function blockEnd(source, braceAt) {
    let depth = 0;
    let quote = null;
    for (let i = braceAt; i < source.length; i += 1) {
      const ch = source[i];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
    }
    return source.length;
  }

  function declaredContent(raw) {
    return String(raw || '').replace(/[|+\s,;\-]+/g, '');
  }

  function compactSeq(raw) {
    return String(raw || '').replace(/[\s\-]+/g, '').toUpperCase();
  }

  function toRna(seq) {
    return compactSeq(seq).replace(/T/g, 'U');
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

  function bareValueEnd(body, start) {
    const keys = Object.keys(FIELD_KEYS).join('|');
    const next = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
    let i = start;
    while (i < body.length && body[i] !== '\n' && body[i] !== ';' && body[i] !== '}' && body[i] !== '{') {
      if (/\s/.test(body[i]) && next.test(body.slice(i))) break;
      i += 1;
    }
    return i;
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
      i = bareValueEnd(body, i);
      const raw = body.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw, offset: bareAt });
    }
    return fields;
  }

  function stripPrefix(raw) {
    const compact = String(raw || '').trim();
    const pref = /^(dna|rna)\s*:\s*/i.exec(compact);
    if (!pref) return { prefix: '', body: compact };
    return { prefix: pref[1].toLowerCase(), body: compact.slice(pref[0].length).trim() };
  }

  function resolveSeq(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const ref = named != null ? token : '';
    const stripped = stripPrefix(source);
    if (!declaredContent(stripped.body)) {
      return {
        raw: token, empty: true, compact: '', rna: '', bad: [], ref: ref, prefix: stripped.prefix,
      };
    }
    const compact = compactSeq(stripped.body);
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (!/[ACGTU]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return {
      raw: token,
      empty: false,
      compact: compact,
      rna: compact.replace(/T/g, 'U'),
      bad: bad,
      ref: ref,
      prefix: stripped.prefix,
    };
  }

  function parseToeholdField(raw, catalog) {
    const token = cleanToken(raw);
    if (!declaredContent(token)) return { declared: false, length: null, seq: null };
    const stripped = stripPrefix(lookupSequence(token, catalog) != null ? lookupSequence(token, catalog) : token);
    const body = stripped.body;
    const lenMatch = /^(\d+)\s*(?:nt|bp)?$/i.exec(body.trim());
    if (lenMatch) {
      return { declared: true, length: Number(lenMatch[1]), seq: null };
    }
    const seq = resolveSeq(raw, catalog);
    if (seq.empty) return { declared: false, length: null, seq: null };
    return { declared: true, length: seq.rna.length, seq: seq };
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
    return 'bloque ' + design.kind + ' ' + name + ' (línea ' + design.line + ')';
  }

  function hasStart(rna) {
    return /AUG/.test(String(rna || ''));
  }

  function hasShineDalgarno(rna) {
    const src = String(rna || '');
    for (let i = 0; i < SD_MOTIFS.length; i += 1) {
      if (src.indexOf(SD_MOTIFS[i]) >= 0) return SD_MOTIFS[i];
    }
    return '';
  }

  function inFrameStops(rna) {
    const src = String(rna || '');
    const hits = [];
    for (let i = 0; i + 2 < src.length; i += 3) {
      const codon = src.slice(i, i + 3);
      if (STOP[codon]) hits.push({ position: i + 1, codon: codon });
    }
    return hits;
  }

  function reverseComplement(rna) {
    const pair = { A: 'U', U: 'A', G: 'C', C: 'G' };
    const src = String(rna || '');
    let out = '';
    for (let i = src.length - 1; i >= 0; i -= 1) {
      const ch = src.charAt(i);
      out += pair[ch] || ch;
    }
    return out;
  }

  function findWindow(haystack, needle) {
    if (!needle) return -1;
    return String(haystack || '').indexOf(needle);
  }

  function alignTrigger(switchRna, triggerRna, toeholdLen) {
    const sw = String(switchRna || '');
    const trg = String(triggerRna || '');
    if (!sw || !trg) return { ok: true, mismatches: [], window: 0 };
    const declaredToehold = toeholdLen && toeholdLen > 0 ? toeholdLen : 0;
    const sensorToehold = declaredToehold || CANON_TOEHOLD;
    const sensorMax = Math.min(sw.length, sensorToehold + CANON_STEM);
    const window = Math.min(sensorMax, trg.length);
    const prefix = sw.slice(0, window);
    const expect = reverseComplement(prefix);
    const mismatches = [];
    if (declaredToehold && trg.length < declaredToehold) {
      mismatches.push({ position: trg.length + 1, trigger: '-', expected: 'ventana incompleta' });
      return { ok: false, mismatches: mismatches, window: window, expected: expect };
    }
    const direct = trg.slice(0, window);
    for (let i = 0; i < window; i += 1) {
      if (direct.charAt(i) !== expect.charAt(i)) {
        mismatches.push({
          position: i + 1,
          trigger: direct.charAt(i) || '-',
          expected: expect.charAt(i) || '-',
        });
      }
    }
    if (!mismatches.length && trg.length >= window) {
      return { ok: true, mismatches: [], window: window, expected: expect };
    }
    const sensorExpect = reverseComplement(sw.slice(0, sensorMax));
    const embedded = findWindow(trg, sensorExpect);
    if (embedded >= 0 && trg.length >= sensorMax) {
      return { ok: true, mismatches: [], window: sensorMax, expected: sensorExpect };
    }
    return { ok: false, mismatches: mismatches, window: window, expected: expect };
  }

  function delimitLinker(design) {
    if (design.linker && design.linker.rna) {
      return { rna: design.linker.rna, how: 'declarado' };
    }
    const sw = design.switchSeq && design.switchSeq.rna ? design.switchSeq.rna : '';
    if (!sw) return null;
    const known = toRna(LINKER_21);
    const at = sw.indexOf(known);
    if (at >= 0) return { rna: sw.slice(at, at + CANON_LINKER), how: 'enlazador de 21 nt verificado' };
    if (design.cds && design.cds.rna) {
      const cdsAt = sw.indexOf(design.cds.rna);
      if (cdsAt >= CANON_LINKER) {
        return { rna: sw.slice(cdsAt - CANON_LINKER, cdsAt), how: '21 nt anteriores al CDS declarado' };
      }
    }
    return null;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(riboregulator_toehold|toehold_switch|toehold_sensor|toehold)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      const design = {
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        switchSeq: null,
        trigger: null,
        toehold: { declared: false, length: null, seq: null },
        linker: null,
        cds: null,
      };
      let opened = false;
      fields.forEach(function (field) {
        if (SWITCH_KEYS[field.key] && !design.switchSeq) {
          const resolved = resolveSeq(field.raw, catalog);
          if (!resolved.empty) {
            design.switchSeq = resolved;
            opened = true;
          }
          return;
        }
        if (field.key === 'dna' && !design.switchSeq) {
          const resolved = resolveSeq(field.raw, catalog);
          if (!resolved.empty) {
            design.switchSeq = resolved;
            opened = true;
          }
          return;
        }
        if (field.key === 'trigger' && !design.trigger) {
          const resolved = resolveSeq(field.raw, catalog);
          if (!resolved.empty) {
            design.trigger = resolved;
            opened = true;
          }
          return;
        }
        if (field.key === 'toehold' && !design.toehold.declared) {
          const parsed = parseToeholdField(field.raw, catalog);
          if (parsed.declared) {
            design.toehold = parsed;
            opened = true;
          }
          return;
        }
        if (field.key === 'linker' && !design.linker) {
          const resolved = resolveSeq(field.raw, catalog);
          if (!resolved.empty) {
            design.linker = resolved;
            opened = true;
          }
          return;
        }
        if (field.key === 'cds' && !design.cds) {
          const resolved = resolveSeq(field.raw, catalog);
          if (!resolved.empty) {
            design.cds = resolved;
            opened = true;
          }
        }
      });
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function collectBad(design) {
    const bad = [];
    function take(seq) {
      if (!seq || !seq.bad) return;
      seq.bad.forEach(function (ch) {
        if (bad.indexOf(ch) < 0) bad.push(ch);
      });
    }
    take(design.switchSeq);
    take(design.trigger);
    take(design.linker);
    take(design.cds);
    if (design.toehold && design.toehold.seq) take(design.toehold.seq);
    return bad;
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const sw = design.switchSeq;
    const rna = sw ? sw.rna : '';

    const bad = collectBad(design);
    if (bad.length) {
      out.push(diagnostic(
        'W-TOE-CHARS',
        'warning',
        'W-TOE-CHARS: la secuencia del ' + where + ' tiene caracteres fuera de A/C/G/U/T ('
          + bad.join(', ') + '). ' + LIMIT,
        line,
        { bad: bad.slice() },
      ));
    }

    if (sw && rna) {
      if (!hasStart(rna)) {
        out.push(diagnostic(
          'W-TOE-START',
          'warning',
          'W-TOE-START: el interruptor declarado del ' + where + ' no contiene un AUG. '
            + GREEN + ' ' + LIMIT,
          line,
        ));
      }
      if (!hasShineDalgarno(rna)) {
        out.push(diagnostic(
          'W-TOE-RBS',
          'warning',
          'W-TOE-RBS: el interruptor declarado del ' + where
            + ' no muestra un Shine-Dalgarno reconocible (por ejemplo AGGAGG o AAGGAG). '
            + 'No se inventa un RBS. ' + LIMIT,
          line,
        ));
      }
    }

    const linker = delimitLinker(design);
    if (linker && linker.rna) {
      inFrameStops(linker.rna).forEach(function (hit) {
        out.push(diagnostic(
          'W-TOE-STOP',
          'warning',
          'W-TOE-STOP: el enlazador del ' + where + ' tiene el codón de parada '
            + hit.codon + ' en marco en la posición ' + hit.position
            + ' (' + linker.how + '). Una parada ahí terminaría la traducción. '
            + GREEN + ' ' + LIMIT,
          line,
          { codon: hit.codon, position: hit.position },
        ));
      });
    }

    if (sw && rna && design.trigger && design.trigger.rna) {
      const toeholdLen = design.toehold && design.toehold.declared ? design.toehold.length : 0;
      const aligned = alignTrigger(rna, design.trigger.rna, toeholdLen);
      if (!aligned.ok) {
        const detail = aligned.mismatches.slice(0, 8).map(function (hit) {
          return hit.position + ':' + hit.trigger + '/' + hit.expected;
        }).join(', ');
        out.push(diagnostic(
          'W-TOE-TRIGGER',
          'warning',
          'W-TOE-TRIGGER: el disparador del ' + where
            + ' no es complementario inverso del extremo 5\' del interruptor en la ventana alineable'
            + (detail ? ' (desajustes ' + detail + ')' : '')
            + '. ' + GREEN + ' ' + LIMIT,
          line,
          { mismatches: aligned.mismatches },
        ));
      }
    }

    if (design.toehold && design.toehold.declared && design.toehold.length !== CANON_TOEHOLD) {
      out.push(diagnostic(
        'W-TOE-LEN',
        'warning',
        'W-TOE-LEN: la longitud del toehold declarada en el ' + where + ' es '
          + design.toehold.length + ' nt. El diseño canónico de primera generación usa 12 nt. '
          + 'El aviso cita ese diseño y no cierra otra longitud. ' + GREEN + ' ' + LIMIT,
        line,
        { length: design.toehold.length },
      ));
    }

    const warnings = out.filter(function (item) { return item.severity !== 'info'; });
    if (!warnings.length) {
      out.push(diagnostic(
        'I-TOE',
        'info',
        'I-TOE: el ' + where + ' declara un interruptor de toehold'
          + (sw && rna ? ' de ' + rna.length + ' nt' : '')
          + (design.trigger ? ' y un disparador' : '')
          + (design.toehold && design.toehold.declared ? ', toehold ' + design.toehold.length + ' nt' : '')
          + '. ' + LIMIT + ' ' + GREEN,
        line,
      ));
    }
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

  function hasDeclaredToehold(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredToehold: hasDeclaredToehold,
    reverseComplement: reverseComplement,
    toRna: toRna,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    GREEN: GREEN,
    LINKER_21: LINKER_21,
    CANON_TOEHOLD: CANON_TOEHOLD,
    CANON_STEM: CANON_STEM,
    SD_MOTIFS: SD_MOTIFS,
  };
});
