/* Auditoría local de ribozimas hammerhead. El núcleo catalítico
   mínimo está flanqueado por tres tallos. El giro de uridina que
   une el tallo I con el II suele contener CUGA, y el motivo
   conservado entre esos tallos se describe como CUGANGA (N
   cualquier base). El enlace entre los tallos II y III contiene
   GAAA. El corte ocurre en 3' de un triplete. La regla clásica es
   NUH (H = A, C o U, no G). El triplete más eficiente y más
   frecuente es GUC. Kore et al. reformularon NUH como NHH porque
   tripletes como GAC y GCC también se cortan, aunque más despacio.

   No es la regla 47 ToeholdSwitch, ni la regla 19 de terminadores,
   ni el plegamiento de rna-structure-engine.js. Este módulo es una
   heurística local, determinista y sin red. No calcula energía
   libre, no predice la velocidad de corte, no modela la interacción
   terciaria de los bucles periféricos ni el magnesio, y no diseña
   la secuencia. No reescribe el diseño. No clasifica el tipo I, II
   o III si no está declarado.

   Apertura:
   - bloque explícito `hammerhead`, `hammerhead_ribozyme`,
     `ribozyme_hammerhead` o `hhr` (con o sin nombre) que declare
     contenido real del bloque.
   Un ribozyme genérico, un toehold, un riboswitch, un gene o una
   sequence suelta no abren la regla. Un bloque entero comentado
   sigue en silencio.

   Campos leídos en esos bloques:
   - hebra de la ribozima: `sequence:`, `rna:`, `ribozyme:`
   - sustrato: `substrate:`, `target:` (formato trans)
   - triplete de corte: `cleavage:`, `cleavage_site:`
   - tallos: `stem1:`, `stem2:`, `stem3:` si se declaran
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:` o
   `rna:`, o nombrar un `sequence nombre = "..."` del mismo archivo.
   El catálogo se resuelve PRIMERO; un valor vacío o solo con
   separadores no cuenta. Los comentarios se anulan primero. La
   llave `{` puede ir en la línea siguiente. Un valor desnudo se
   corta en `^[ \t]+(?:<claves>)\s*[:=]`. El cierre ignora `}`
   dentro de comillas. T y U se tratan como equivalentes.

   Comprobaciones, solo cuando el dato necesario está declarado:
   - W-HHR-CORE: la secuencia declarada de la ribozima no contiene
     el motivo CUGANGA o no contiene GAAA. Informa cuál falta. No
     exige que estén contiguos.
   - W-HHR-CLEAVE: un triplete de corte declarado, o un triplete
     que se pueda leer sin adivinar en un substrate declarado,
     termina en G, o no cumple NHH. Si no hay sitio de corte
     declarado ni sustrato del que se pueda leer, no se inventa el
     aviso. Un triplete NAH o NCH no emite W-HHR-CLEAVE; puede
     emitir una info que cite la reformulación NHH.
   - W-HHR-STEM: si un tallo está declarado como dos hebras y las
     dos mitades no son complementarias (incluyendo pares GU),
     avisa. Si los tallos no están declarados, no se infieren
     plegando la secuencia.
   - W-HHR-CHARS: carácter fuera de A/C/G/U/T.
   - I-HHR: resumen cuando no hay avisos, con los motivos
     encontrados.

   Literatura:
   - Hammann C, Luptak A, Perreault J, de la Peña M. 2012. RNA
     18:871-885. Núcleo catalítico, CUGANGA y GAAA.
   - Scott y colaboradores. Revisión del núcleo hammerhead.
   - Kore AR, Vaish NK, Kutzke U, Eckstein F. 1998. Nucleic Acids
     Res. 26:4116-4120. Reformulación NUH → NHH.

   Diagnósticos (source HammerheadRibozyme):
   - W-HHR-CORE, W-HHR-CLEAVE, W-HHR-STEM, W-HHR-CHARS
   - I-HHR: resumen cuando no hay avisos.

   Límites: no calcula energía libre, no predice la velocidad de
   corte, no modela la interacción terciaria de los bucles
   periféricos ni el magnesio, no diseña la secuencia. Heurística
   local, sin red. No reescribe secuencias. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioHammerheadRibozyme = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HAMMANN = 'Hammann C, Luptak A, Perreault J, de la Peña M. 2012. RNA (2012) 18:871-885: el núcleo catalítico mínimo está flanqueado por tres tallos; el giro que une el tallo I con el II suele contener CUGA y el motivo conservado se describe como CUGANGA; el enlace entre los tallos II y III contiene GAAA.';
  const SCOTT = 'Scott y colaboradores: revisión del núcleo catalítico de la ribozima hammerhead y de los tres tallos que lo flanquean.';
  const KORE = 'Kore AR, Vaish NK, Kutzke U, Eckstein F. 1998. Nucleic Acids Res. (1998) 26:4116-4120: la regla clásica NUH se reformula como NHH; tripletes como GAC y GCC también se cortan, aunque más despacio. H es A, C o U, no G. El triplete más eficiente y más frecuente es GUC.';
  const LIMIT = 'Heurística local: no calcula energía libre, no predice la velocidad de corte, no modela la interacción terciaria de los bucles periféricos ni el magnesio, y no diseña la secuencia. Sin red. No reescribe la secuencia.';

  const CITE = {
    hammann: HAMMANN,
    scott: SCOTT,
    kore: KORE,
    limit: LIMIT,
  };

  const FIELD_KEYS = {
    sequence: true, rna: true, ribozyme: true, substrate: true, target: true,
    cleavage: true, cleavage_site: true, stem1: true, stem2: true, stem3: true,
    dna: true, name: true,
  };

  const SEQ_KEYS = { sequence: true, rna: true, ribozyme: true, dna: true };
  const SUB_KEYS = { substrate: true, target: true };
  const CUT_KEYS = { cleavage: true, cleavage_site: true };
  const STEM_KEYS = { stem1: true, stem2: true, stem3: true };
  const OPEN_KEYS = {
    sequence: true, rna: true, ribozyme: true, substrate: true, target: true,
    cleavage: true, cleavage_site: true, stem1: true, stem2: true, stem3: true,
    dna: true,
  };

  const PAIR = {
    A: { U: true },
    U: { A: true, G: true },
    G: { C: true, U: true },
    C: { G: true },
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
    return String(raw || '').replace(/[|+\s,;\-\/^]+/g, '');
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
    if (!pref) return compact;
    return compact.slice(pref[0].length).trim();
  }

  function resolveValue(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const body = stripPrefix(source);
    return {
      raw: token,
      empty: !declaredContent(body),
      text: body,
      rna: toRna(body),
      ref: named != null ? token : '',
    };
  }

  function invalidLetters(raw) {
    const compact = compactSeq(raw).replace(/[|+\-,;\/\^]/g, '');
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (!/[ACGTU]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return bad;
  }

  function hasCuganga(rna) {
    return /CUGA[ACGU]GA/.test(String(rna || ''));
  }

  function hasGaaa(rna) {
    return String(rna || '').indexOf('GAAA') >= 0;
  }

  function tripletLetters(raw) {
    return toRna(raw).replace(/[^ACGU]/g, '');
  }

  function readableTriplet(raw) {
    const compact = compactSeq(raw);
    const rna = compact.replace(/T/g, 'U');
    if (/^[ACGU]{3}$/.test(rna)) return rna;
    const marked = /([ACGTU]{3})[|^\/]/.exec(compact);
    if (marked) return marked[1].replace(/T/g, 'U');
    return '';
  }

  function isNuh(triplet) {
    return /^[ACGU]U[ACU]$/.test(triplet);
  }

  function isNhh(triplet) {
    return /^[ACGU][ACU][ACU]$/.test(triplet);
  }

  function splitStem(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    const parts = text.split(/[\/|,+\s]+/).map(function (part) {
      return part.trim();
    }).filter(Boolean);
    if (parts.length === 2) return parts;
    return null;
  }

  function stemComplementary(left, right) {
    const a = toRna(left).replace(/[^ACGU]/g, '');
    const b = toRna(right).replace(/[^ACGU]/g, '');
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      const x = a.charAt(i);
      const y = b.charAt(b.length - 1 - i);
      if (!PAIR[x] || !PAIR[x][y]) return false;
    }
    return true;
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

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(hammerhead_ribozyme|ribozyme_hammerhead|hammerhead|hhr)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        sequence: null,
        substrate: null,
        cleavage: null,
        stems: {},
      };
      let opened = false;
      fields.forEach(function (field) {
        const resolved = resolveValue(field.raw, catalog);
        if (resolved.empty) return;
        if (OPEN_KEYS[field.key]) opened = true;
        if (SEQ_KEYS[field.key] && !design.sequence) {
          design.sequence = resolved;
          return;
        }
        if (SUB_KEYS[field.key] && !design.substrate) {
          design.substrate = resolved;
          return;
        }
        if (CUT_KEYS[field.key] && !design.cleavage) {
          design.cleavage = resolved;
          return;
        }
        if (STEM_KEYS[field.key] && !design.stems[field.key]) {
          design.stems[field.key] = resolved;
        }
      });
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function cleavageOf(design) {
    if (design.cleavage && !design.cleavage.empty) {
      const letters = tripletLetters(design.cleavage.text);
      if (letters.length === 3) return { triplet: letters, how: 'declarado' };
      const readable = readableTriplet(design.cleavage.text);
      if (readable) return { triplet: readable, how: 'declarado' };
      return { triplet: letters, how: 'declarado', odd: true };
    }
    if (design.substrate && !design.substrate.empty) {
      const readable = readableTriplet(design.substrate.text);
      if (readable) return { triplet: readable, how: 'sustrato' };
    }
    return null;
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const seq = design.sequence && design.sequence.rna ? design.sequence.rna : '';
    const foundCuga = seq ? hasCuganga(seq) : false;
    const foundGaaa = seq ? hasGaaa(seq) : false;

    const charSources = [];
    if (design.sequence) charSources.push(design.sequence.text);
    if (design.substrate) charSources.push(design.substrate.text);
    if (design.cleavage) charSources.push(design.cleavage.text);
    Object.keys(design.stems).forEach(function (key) {
      charSources.push(design.stems[key].text);
    });
    const bad = [];
    charSources.forEach(function (raw) {
      invalidLetters(raw).forEach(function (ch) {
        if (bad.indexOf(ch) < 0) bad.push(ch);
      });
    });
    if (bad.length) {
      out.push(diagnostic(
        'W-HHR-CHARS',
        'warning',
        'W-HHR-CHARS: el ' + where + ' declara un carácter fuera de A/C/G/U/T ('
          + bad.join(', ') + '). T y U se tratan como equivalentes. ' + LIMIT,
        line,
        { chars: bad },
      ));
    }

    if (seq) {
      const missing = [];
      if (!foundCuga) missing.push('CUGANGA');
      if (!foundGaaa) missing.push('GAAA');
      if (missing.length) {
        out.push(diagnostic(
          'W-HHR-CORE',
          'warning',
          'W-HHR-CORE: la secuencia declarada de la ribozima del ' + where
            + ' no contiene ' + (missing.length === 2 ? 'el motivo CUGANGA ni GAAA' : (missing[0] === 'CUGANGA' ? 'el motivo CUGANGA' : 'GAAA'))
            + '. Falta ' + missing.join(' y ') + '. No se exige que estén contiguos. '
            + HAMMANN + ' ' + SCOTT + ' ' + LIMIT,
          line,
          { missing: missing },
        ));
      }
    }

    const cut = cleavageOf(design);
    if (cut && cut.triplet) {
      const triplet = cut.triplet;
      if (triplet.length === 3 && /^[ACGU]{3}$/.test(triplet)) {
        if (triplet.charAt(2) === 'G' || !isNhh(triplet)) {
          out.push(diagnostic(
            'W-HHR-CLEAVE',
            'warning',
            'W-HHR-CLEAVE: el triplete de corte ' + triplet + ' del ' + where
              + (triplet.charAt(2) === 'G' ? ' termina en G' : ' no cumple NHH')
              + '. La regla clásica es NUH y la reformulación es NHH; H es A, C o U, no G. '
              + KORE + ' ' + LIMIT,
            line,
            { triplet: triplet },
          ));
        } else if (!isNuh(triplet)) {
          out.push(diagnostic(
            'I-HHR',
            'info',
            'I-HHR: el triplete ' + triplet + ' del ' + where
              + ' no entra en la regla clásica NUH, pero sí en la reformulación NHH. '
              + 'GAC y GCC se cortan, aunque más despacio. No se trata igual que un triplete que termina en G. '
              + KORE + ' ' + LIMIT,
            line,
            { triplet: triplet },
          ));
        }
      } else if (cut.how === 'declarado') {
        out.push(diagnostic(
          'W-HHR-CLEAVE',
          'warning',
          'W-HHR-CLEAVE: el sitio de corte declarado del ' + where
            + ' no se lee como un triplete NHH. ' + KORE + ' ' + LIMIT,
          line,
        ));
      }
    }

    Object.keys(design.stems).forEach(function (key) {
      const stem = design.stems[key];
      const halves = splitStem(stem.text);
      if (!halves) return;
      if (!stemComplementary(halves[0], halves[1])) {
        out.push(diagnostic(
          'W-HHR-STEM',
          'warning',
          'W-HHR-STEM: el tallo ' + key + ' del ' + where
            + ' está declarado como dos hebras y esas mitades no son complementarias, '
            + 'incluyendo pares GU. No se infieren tallos plegando la secuencia. '
            + HAMMANN + ' ' + LIMIT,
          line,
          { stem: key },
        ));
      }
    });

    const blocking = out.filter(function (item) { return item.severity === 'error' || item.severity === 'warning'; });
    if (!blocking.length) {
      const alreadyInfo = out.some(function (item) { return item.code === 'I-HHR'; });
      const motifs = [];
      if (foundCuga) motifs.push('CUGANGA');
      if (foundGaaa) motifs.push('GAAA');
      const motifText = motifs.length
        ? ' Motivos encontrados: ' + motifs.join(' y ') + '.'
        : (seq ? '' : ' No hay secuencia de ribozima declarada; no se inventan los motivos.');
      if (!alreadyInfo) {
        out.push(diagnostic(
          'I-HHR',
          'info',
          'I-HHR: el ' + where + ' pasa las comprobaciones locales del núcleo catalítico'
            + (cut && cut.triplet ? ' y del triplete ' + cut.triplet : '')
            + '.' + motifText + ' ' + LIMIT + ' ' + HAMMANN + ' ' + SCOTT + ' ' + KORE,
          line,
        ));
      } else if (motifs.length) {
        out[out.length - 1].message += motifText;
      }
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

  function hasDeclaredHammerhead(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredHammerhead: hasDeclaredHammerhead,
    toRna: toRna,
    hasCuganga: hasCuganga,
    hasGaaa: hasGaaa,
    stemComplementary: stemComplementary,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    HAMMANN: HAMMANN,
    SCOTT: SCOTT,
    KORE: KORE,
  };
});
