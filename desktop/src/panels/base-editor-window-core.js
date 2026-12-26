/* Auditoría local de la ventana de edición de un editor de bases.
   Un CBE (citidina desaminasa) convierte C→T. Un ABE (adenina
   desaminasa) convierte A→G. La desaminasa actúa sobre el ADN
   monocatenario del bucle R, en una ventana corta del protospacer.
   Otras C (CBE) u otras A (ABE) dentro de esa ventana pueden
   editarse a la vez: son ediciones colaterales (bystander).

   No es la regla 30 CrisprGuide. Aquella audita la geometría del
   espaciador de un bloque sgrna, grna o crispr. No es la regla 50
   PrimeEditingPegRna. Aquella audita PBS, RTT y la edición de un
   pegRNA. Esta no mide la longitud del espaciador, ni un PAM
   pegado al espaciador, ni TTTT de Pol III, ni el GC del
   espaciador, ni un tallo interno, ni el PBS ni la RTT.

   Este módulo es una heurística local, determinista y sin red.
   No calcula eficiencia, no predice off-targets genómicos, no
   diseña la guía y no reescribe secuencias.

   Numeración: la posición 1 es el extremo 5' del protospacer,
   distal al PAM, que es la convención de Komor 2016 y Gaudelli
   2017 (el PAM de SpCas9 queda en las posiciones 21–23).

   Apertura:
   - bloque explícito `base_editor`, `base_editing`, `cbe` o
     `abe` (con o sin nombre) que declare contenido real.
   Un sgrna, un crispr, un pegrna, un gene o una sequence suelta
   no abren la regla. Un bloque entero comentado sigue en
   silencio.

   Campos leídos:
   - protospacer: `spacer:`, `protospacer:`, `guide:`, `sequence:`
   - editor: `editor:`, `variant:`, `base_editor:`, `system:`
   - ventana declarada: `window:`, `editing_window:`,
     `activity_window:`
   - posición de la base diana: `position:`, `target_pos:`,
     `pos:`, `target_position:`
   - edición: `edit:`, `target_base:`, `from:`
   - diana: `target:`, `locus:`
   - PAM: `pam:`
   - Cas: `cas:`, `nuclease:`, `cas_variant:`
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:` o
   `rna:`, o nombrar un `sequence nombre = "..."` del mismo archivo.
   El catálogo se resuelve PRIMERO; un valor vacío o solo con
   separadores no cuenta. Los comentarios se anulan primero. La
   llave `{` puede ir en la línea siguiente. Un valor desnudo se
   corta en `^[ \t]+(?:<claves>)\s*[:=]`. El cierre ignora `}`
   dentro de comillas. T y U se tratan como equivalentes.

   Comprobaciones, solo cuando el dato necesario está declarado:
   - W-BE-WINDOW: la posición declarada de la base diana queda
     fuera de la ventana descrita para el editor declarado, o
     fuera de una ventana declarada. Si no hay editor ni ventana,
     no se inventa el aviso. Las ventanas usadas son las que
     describen los artículos, no umbrales de imposibilidad:
     BE1/BE3 y CBE genérico, posiciones 4–8 (Komor 2016);
     BE4/BE4max, 4–8 (Koblan 2018; la forma de la ventana de
     BE4max no cambió respecto de BE4); ABE7.10 y ABE genérico,
     ~4–7 (Gaudelli 2017 recomienda ABE7.10); ABE6.3, ABE7.8 y
     ABE7.9, ~4–9. Gaudelli et al. advierten que los bordes
     pueden variar según la diana.
   - W-BE-TARGET: en esa posición el protospacer no tiene C
     (CBE) o A (ABE).
   - W-BE-BYSTANDER: hay otra C (CBE) u otra A (ABE) dentro de
     la ventana. Komor et al. observaron conversión de la C
     diana o de al menos una C de la ventana cuando había
     varias. Gaudelli et al. midieron edición de adeninas
     vecinas dentro de la ventana.
   - W-BE-CONTEXT: en un CBE, la base inmediatamente 5' de la C
     diana es G. Komor et al. vieron que la eficiencia solo
     bajaba de forma sustancial en ese caso, y que el orden
     era TC ≥ CC ≥ AC > GC. No se aplica a ABE: Gaudelli et al.
     ensayaron todos los contextos NAN.
   - W-BE-PAM: el PAM declarado es incompatible con la variante
     de Cas declarada. SpCas9: NGG. SaCas9: NNGRRT (Ran 2015).
     Cas12a/Cpf1: TTN en 5' (Zetsche 2015, FnCpf1). Si falta el
     PAM o la Cas, no se inventa el aviso.
   - W-BE-CHARS: carácter fuera de A/C/G/U/T.
   - W-BE-POS: `position:` declarado que no es un entero
     positivo. `0`, un negativo o un decimal no se leen como
     otra posición.
   - I-BE: resumen cuando no hay avisos.

   Literatura:
   - Komor AC, Kim YB, Packer MS, Zuris JA, Liu DR. 2016.
     Nature 533:420-424. doi:10.1038/nature17946.
     CBE, ventana 4–8, contexto GC, bystander de C.
   - Gaudelli NM, Komor AC, Rees HA, Packer MS, Badran AH,
     Bryson DI, Liu DR. 2017. Nature 551:464-471.
     doi:10.1038/nature24644.
     ABE, ventana de ABE7.10 ~4–7, bystander de A.
   - Koblan LW, Doman JL, Wilson C, Levy JM, Tay T, Newby GA,
     Maianti JP, Raguram A, Liu DR. 2018. Nat Biotechnol
     36:843-846. doi:10.1038/nbt.4172.
     BE4 ventana 4–8; BE4max conserva esa forma.
   - Ran FA, Cong L, Yan WX, Scott DA, Gootenberg JS, Kriz AJ,
     Zetsche B, Shalem O, Wu X, Makarova KS, Koonin EV, Sharp
     PA, Zhang F. 2015. Nature 520:186-191.
     doi:10.1038/nature14299. PAM NNGRRT de SaCas9.
   - Zetsche B, Gootenberg JS, Abudayyeh OO, Slaymaker IM,
     Makarova KS, Essletzbichler P, Volz SE, Joung J, van der
     Oost J, Regev A, Koonin EV, Zhang F. 2015. Cell
     163:759-771. doi:10.1016/j.cell.2015.09.038.
     PAM 5'-TTN de FnCpf1.

   Diagnósticos (source BaseEditorWindow):
   - W-BE-WINDOW, W-BE-TARGET, W-BE-BYSTANDER, W-BE-CONTEXT,
     W-BE-PAM, W-BE-CHARS, W-BE-POS
   - I-BE: resumen cuando no hay avisos.

   Límites: no calcula eficiencia, no predice off-targets
   genómicos, no diseña la guía, no reescribe secuencias.
   Heurística local, sin red. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioBaseEditorWindow = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const KOMOR = 'Komor AC, Kim YB, Packer MS, Zuris JA, Liu DR. 2016. Nature 533:420-424. doi:10.1038/nature17946: el editor de citidina convierte C→T en una ventana de unas cinco nt, típicamente posiciones 4–8 del protospacer, contando como 1 el extremo distal al PAM; la eficiencia solo bajó de forma sustancial cuando la base inmediatamente 5\' de la C era G; con varias C en la ventana se editó la diana o al menos una C de esa ventana.';
  const GAUDELLI = 'Gaudelli NM, Komor AC, Rees HA, Packer MS, Badran AH, Bryson DI, Liu DR. 2017. Nature 551:464-471. doi:10.1038/nature24644: ABE7.10 convierte A→G; su ventana es de unas 4–6 nt, aproximadamente posiciones 4–7; ABE6.3, ABE7.8 y ABE7.9 cubren aproximadamente 4–9; los bordes pueden variar según la diana; recomiendan ABE7.10 para uso general.';
  const KOBLAN = 'Koblan LW, Doman JL, Wilson C, Levy JM, Tay T, Newby GA, Maianti JP, Raguram A, Liu DR. 2018. Nat Biotechnol 36:843-846. doi:10.1038/nbt.4172: BE4 edita en las posiciones 4–8 (PAM en 21–23); la forma de la ventana de BE4max y AncBE4max no cambió respecto de BE4.';
  const RAN = 'Ran FA, Cong L, Yan WX, Scott DA, Gootenberg JS, Kriz AJ, Zetsche B, Shalem O, Wu X, Makarova KS, Koonin EV, Sharp PA, Zhang F. 2015. Nature 520:186-191. doi:10.1038/nature14299: SaCas9 usa el PAM NNGRRT; SpCas9 usa NGG.';
  const ZETSCHE = 'Zetsche B, Gootenberg JS, Abudayyeh OO, Slaymaker IM, Makarova KS, Essletzbichler P, Volz SE, Joung J, van der Oost J, Regev A, Koonin EV, Zhang F. 2015. Cell 163:759-771. doi:10.1016/j.cell.2015.09.038: FnCpf1 (Cas12a) usa un PAM 5\'-TTN, aguas arriba del protospacer.';
  const NUMBERING = 'La posición 1 es el extremo 5\' del protospacer, distal al PAM.';
  const LIMIT = 'Heurística local: no calcula eficiencia, no predice off-targets genómicos, no diseña la guía y no reescribe secuencias. Sin red.';
  const WINDOW_NOTE = 'Esas ventanas son las descritas en los artículos, no un corte de imposibilidad. Gaudelli et al. advierten que los bordes pueden variar según la diana.';

  const CITE = {
    komor: KOMOR,
    gaudelli: GAUDELLI,
    koblan: KOBLAN,
    ran: RAN,
    zetsche: ZETSCHE,
    numbering: NUMBERING,
    limit: LIMIT,
    windowNote: WINDOW_NOTE,
  };

  const FIELD_KEYS = {
    spacer: true, protospacer: true, guide: true, sequence: true, rna: true, dna: true,
    editor: true, variant: true, base_editor: true, system: true,
    window: true, editing_window: true, activity_window: true,
    position: true, target_pos: true, pos: true, target_position: true,
    edit: true, target_base: true, from: true,
    target: true, locus: true,
    pam: true, cas: true, nuclease: true, cas_variant: true,
    name: true,
  };

  const SPACER_KEYS = { spacer: true, protospacer: true, guide: true, sequence: true, rna: true, dna: true };
  const EDITOR_KEYS = { editor: true, variant: true, base_editor: true, system: true };
  const WINDOW_KEYS = { window: true, editing_window: true, activity_window: true };
  const POS_KEYS = { position: true, target_pos: true, pos: true, target_position: true };
  const EDIT_KEYS = { edit: true, target_base: true, from: true };
  const TARGET_KEYS = { target: true, locus: true };
  const CAS_KEYS = { cas: true, nuclease: true, cas_variant: true };
  const OPEN_KEYS = {
    spacer: true, protospacer: true, guide: true, sequence: true, rna: true, dna: true,
    editor: true, variant: true, base_editor: true, system: true,
    window: true, editing_window: true, activity_window: true,
    position: true, target_pos: true, pos: true, target_position: true,
    edit: true, target_base: true, from: true,
    target: true, locus: true,
    pam: true, cas: true, nuclease: true, cas_variant: true,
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

  function toDna(seq) {
    return compactSeq(seq).replace(/U/g, 'T');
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
      dna: toDna(body),
      ref: named != null ? token : '',
    };
  }

  function lettersOnly(raw) {
    return toDna(raw).replace(/[^ACGT]/g, '');
  }

  function invalidLetters(raw, alphabet) {
    const compact = compactSeq(raw).replace(/[|+\-,;\/\^>→]/g, '');
    const allowed = alphabet || /[ACGTU]/;
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (!allowed.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return bad;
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
    const open = /^\s*(base_editing|base_editor|cbe|abe)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        spacer: null,
        editor: null,
        window: null,
        position: null,
        edit: null,
        target: null,
        pam: null,
        cas: null,
      };
      let opened = false;
      fields.forEach(function (field) {
        const resolved = resolveValue(field.raw, catalog);
        if (resolved.empty) return;
        if (OPEN_KEYS[field.key]) opened = true;
        if (SPACER_KEYS[field.key] && !design.spacer) design.spacer = resolved;
        else if (EDITOR_KEYS[field.key] && !design.editor) design.editor = resolved;
        else if (WINDOW_KEYS[field.key] && !design.window) design.window = resolved;
        else if (POS_KEYS[field.key] && !design.position) design.position = resolved;
        else if (EDIT_KEYS[field.key] && !design.edit) design.edit = resolved;
        else if (TARGET_KEYS[field.key] && !design.target) design.target = resolved;
        else if (field.key === 'pam' && !design.pam) design.pam = resolved;
        else if (CAS_KEYS[field.key] && !design.cas) design.cas = resolved;
      });
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function editorToken(design) {
    const bits = [];
    if (design.kind === 'cbe' || design.kind === 'abe') bits.push(design.kind);
    if (design.editor) bits.push(design.editor.text);
    return bits.join(' ').toUpperCase().replace(/[^A-Z0-9.]+/g, ' ');
  }

  function editChemistry(raw) {
    const text = String(raw || '');
    const cbe = /C\s*(?:→|->|>)\s*T/i.test(text)
      || /C\s+to\s+T/i.test(text)
      || /C_to_T/i.test(text);
    const abe = /A\s*(?:→|->|>)\s*G/i.test(text)
      || /A\s+to\s+G/i.test(text)
      || /A_to_G/i.test(text);
    if (cbe && !abe) return 'cbe';
    if (abe && !cbe) return 'abe';
    return '';
  }

  function classifyEditor(design) {
    const token = editorToken(design);
    const chemistry = design.edit ? editChemistry(design.edit.text) : '';
    const cbeHit = /\b(CBE|BE[1234]|BE4MAX|ANCBE4MAX|APOBEC|CYTIDINE|CITIDINA)\b/.test(token)
      || chemistry === 'cbe'
      || design.kind === 'cbe';
    const abeHit = /\b(ABE|ABEMAX|ABE7\.10|ABE7\.9|ABE7\.8|ABE6\.3|TADA|ADENINE|ADENINA)\b/.test(token)
      || chemistry === 'abe'
      || design.kind === 'abe';
    if (cbeHit && !abeHit) return 'cbe';
    if (abeHit && !cbeHit) return 'abe';
    if (design.kind === 'cbe') return 'cbe';
    if (design.kind === 'abe') return 'abe';
    return '';
  }

  function variantKey(design) {
    const token = editorToken(design).replace(/\s+/g, '');
    if (/ABE7\.10|ABE710/.test(token) || /\bABEMAX\b/.test(editorToken(design))) return 'abe710';
    if (/ABE7\.9|ABE79/.test(token)) return 'abe79';
    if (/ABE7\.8|ABE78/.test(token)) return 'abe78';
    if (/ABE6\.3|ABE63/.test(token)) return 'abe63';
    if (/BE4MAX|ANCBE4MAX/.test(token)) return 'be4max';
    if (/\bBE4\b/.test(editorToken(design))) return 'be4';
    if (/\bBE3\b/.test(editorToken(design))) return 'be3';
    if (/\bBE2\b/.test(editorToken(design))) return 'be2';
    if (/\bBE1\b/.test(editorToken(design))) return 'be1';
    return '';
  }

  function parseWindow(raw) {
    const text = String(raw || '');
    const pair = /(\d+)\s*[-–—to]+\s*(\d+)/i.exec(text);
    if (!pair) return null;
    const start = parseInt(pair[1], 10);
    const end = parseInt(pair[2], 10);
    if (!isFinite(start) || !isFinite(end) || start < 1 || end < start) return null;
    return { start: start, end: end, declared: true };
  }

  function literatureWindow(design) {
    const variant = variantKey(design);
    const klass = classifyEditor(design);
    if (variant === 'abe63' || variant === 'abe78' || variant === 'abe79') {
      return { start: 4, end: 9, declared: false, cite: GAUDELLI, label: 'ABE6.3/ABE7.8/ABE7.9 ~4–9' };
    }
    if (variant === 'abe710' || klass === 'abe') {
      return { start: 4, end: 7, declared: false, cite: GAUDELLI, label: 'ABE7.10 ~4–7' };
    }
    if (variant === 'be4' || variant === 'be4max') {
      return { start: 4, end: 8, declared: false, cite: KOBLAN, label: 'BE4/BE4max 4–8' };
    }
    if (variant === 'be1' || variant === 'be2' || variant === 'be3' || klass === 'cbe') {
      return { start: 4, end: 8, declared: false, cite: KOMOR, label: 'CBE 4–8' };
    }
    return null;
  }

  function windowOf(design) {
    if (design.window) {
      const declared = parseWindow(design.window.text);
      if (declared) {
        declared.cite = '';
        declared.label = declared.start + '–' + declared.end;
        return declared;
      }
    }
    const klass = classifyEditor(design);
    if (!klass) return null;
    if (!design.editor && design.kind !== 'cbe' && design.kind !== 'abe' && !design.edit) return null;
    return literatureWindow(design);
  }

  function declaredPosition(design) {
    if (!design.position) return { present: false, value: 0, invalid: false, raw: '' };
    const raw = String(design.position.text || '').trim();
    if (/^[1-9]\d*$/.test(raw)) {
      return { present: true, value: parseInt(raw, 10), invalid: false, raw: raw };
    }
    return { present: true, value: 0, invalid: true, raw: raw };
  }

  function parsePosition(design, spacer) {
    const declared = declaredPosition(design);
    if (declared.present) return declared.invalid ? 0 : declared.value;
    const edit = design.edit ? String(design.edit.text || '') : '';
    const marked = /[CAUT](\d{1,2})/i.exec(edit);
    if (marked) return parseInt(marked[1], 10);
    if (design.target && spacer) {
      const needle = lettersOnly(design.target.dna);
      if (needle && needle.length <= spacer.length && /^[ACGT]+$/.test(needle) && needle.length >= 1 && needle.length <= 3) {
        const at = spacer.indexOf(needle);
        if (at >= 0 && spacer.indexOf(needle, at + 1) < 0) return at + 1;
      }
    }
    return 0;
  }

  function editableBase(klass) {
    if (klass === 'cbe') return 'C';
    if (klass === 'abe') return 'A';
    return '';
  }

  function classifyCas(design) {
    const raw = design.cas ? String(design.cas.text || '') : '';
    const token = raw.toUpperCase().replace(/[^A-Z0-9]+/g, '');
    if (!token) return '';
    if (/CAS12A|CPF1|FNCPF1|ASCPF1|LBCPF1/.test(token)) return 'cas12a';
    if (/SACAS9|SACAS/.test(token)) return 'sacas9';
    if (/SPCAS9|NCAS9|DCAS9|CAS9/.test(token)) return 'spcas9';
    return 'unknown';
  }

  function pamFits(kind, pamRaw) {
    const pam = toDna(pamRaw).replace(/[^ACGTNRYWSKMBDHV]/g, '');
    if (!pam) return true;
    if (kind === 'spcas9') {
      if (pam === 'NGG') return true;
      return /^[ACGT]GG$/.test(pam);
    }
    if (kind === 'sacas9') {
      if (pam === 'NNGRRT') return true;
      return /^[ACGT][ACGT]G[AG][AG]T$/.test(pam);
    }
    if (kind === 'cas12a') {
      if (pam === 'TTN' || pam === 'TTTV') return true;
      return /^TT[ACGT]$/.test(pam) || /^TTT[AGC]$/.test(pam);
    }
    return true;
  }

  function pamCite(kind) {
    if (kind === 'sacas9') return RAN;
    if (kind === 'cas12a') return ZETSCHE;
    return KOMOR + ' ' + RAN;
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const spacer = design.spacer ? lettersOnly(design.spacer.dna) : '';
    const klass = classifyEditor(design);
    const win = windowOf(design);
    const declaredPos = declaredPosition(design);
    const pos = parsePosition(design, spacer);
    const base = editableBase(klass);

    if (declaredPos.invalid) {
      out.push(diagnostic(
        'W-BE-POS',
        'warning',
        'W-BE-POS: la posición declarada del ' + where + ' («' + declaredPos.raw
          + '») no es un entero positivo. Un valor ≤ 0, un signo o un decimal no se leen como otra posición. '
          + NUMBERING + ' ' + LIMIT,
        line,
        { position: declaredPos.raw },
      ));
    }

    const charSources = [];
    ['spacer', 'target'].forEach(function (key) {
      if (!design[key]) return;
      if (key === 'target') {
        const letters = lettersOnly(design[key].dna);
        if (!letters || letters.length !== compactSeq(design[key].text).replace(/[^A-Za-z]/g, '').length) return;
      }
      charSources.push({ raw: design[key].text, alphabet: /[ACGTU]/ });
    });
    if (design.pam) charSources.push({ raw: design.pam.text, alphabet: /[ACGTUNRYWSKMBDHV]/ });
    const bad = [];
    charSources.forEach(function (item) {
      invalidLetters(item.raw, item.alphabet).forEach(function (ch) {
        if (bad.indexOf(ch) < 0) bad.push(ch);
      });
    });
    if (bad.length) {
      out.push(diagnostic(
        'W-BE-CHARS',
        'warning',
        'W-BE-CHARS: el ' + where + ' declara un carácter fuera de A/C/G/U/T ('
          + bad.join(', ') + '). T y U se tratan como equivalentes. ' + LIMIT,
        line,
        { chars: bad },
      ));
    }

    if (spacer && pos) {
      if (pos > spacer.length) {
        out.push(diagnostic(
          'W-BE-WINDOW',
          'warning',
          'W-BE-WINDOW: la posición ' + pos + ' del ' + where
            + ' queda fuera del protospacer declarado (' + spacer.length + ' nt). '
            + NUMBERING + ' ' + LIMIT,
          line,
          { position: pos },
        ));
      } else if (win && (pos < win.start || pos > win.end)) {
        out.push(diagnostic(
          'W-BE-WINDOW',
          'warning',
          'W-BE-WINDOW: la base diana del ' + where + ' está en la posición ' + pos
            + ', fuera de la ventana ' + win.start + '–' + win.end
            + (win.declared ? ' declarada' : ' descrita para el editor declarado (' + win.label + ')')
            + '. ' + NUMBERING + ' ' + WINDOW_NOTE + ' '
            + (win.cite || '') + ' ' + LIMIT,
          line,
          { position: pos, start: win.start, end: win.end },
        ));
      }
      if (base && pos >= 1 && pos <= spacer.length && spacer.charAt(pos - 1) !== base) {
        out.push(diagnostic(
          'W-BE-TARGET',
          'warning',
          'W-BE-TARGET: la posición ' + pos + ' del protospacer del ' + where
            + ' es ' + spacer.charAt(pos - 1) + ', no ' + base
            + (klass === 'cbe' ? ' (un CBE convierte C→T)' : ' (un ABE convierte A→G)')
            + '. ' + NUMBERING + ' ' + (klass === 'cbe' ? KOMOR : GAUDELLI) + ' ' + LIMIT,
          line,
          { position: pos, observed: spacer.charAt(pos - 1) },
        ));
      }
    }

    if (spacer && win && base) {
      const hits = [];
      const last = Math.min(win.end, spacer.length);
      for (let p = win.start; p <= last; p += 1) {
        if (spacer.charAt(p - 1) === base) hits.push(p);
      }
      const extras = pos ? hits.filter(function (p) { return p !== pos; }) : hits.slice(1);
      const multi = pos ? extras.length > 0 && hits.indexOf(pos) >= 0 : hits.length > 1;
      const onlyOthers = pos && hits.indexOf(pos) < 0 && hits.length > 0;
      if (multi || onlyOthers) {
        out.push(diagnostic(
          'W-BE-BYSTANDER',
          'warning',
          'W-BE-BYSTANDER: el protospacer del ' + where + ' tiene '
            + (base === 'C' ? 'otras C' : 'otras A')
            + ' editables en la ventana ' + win.start + '–' + win.end
            + ' (posiciones ' + hits.join(', ') + '). Esas bases pueden producir ediciones colaterales. '
            + NUMBERING + ' ' + (klass === 'cbe' ? KOMOR : GAUDELLI) + ' ' + LIMIT,
          line,
          { positions: hits },
        ));
      }
    }

    if (klass === 'cbe' && spacer && pos >= 2 && pos <= spacer.length && spacer.charAt(pos - 1) === 'C') {
      const prev = spacer.charAt(pos - 2);
      if (prev === 'G') {
        out.push(diagnostic(
          'W-BE-CONTEXT',
          'warning',
          'W-BE-CONTEXT: la C diana del ' + where + ' (posición ' + pos
            + ') tiene una G inmediatamente 5\'. Komor et al. observaron que la eficiencia de BE1 solo bajaba de forma sustancial en ese contexto; el orden fue TC ≥ CC ≥ AC > GC. '
            + NUMBERING + ' ' + KOMOR + ' ' + LIMIT,
          line,
          { context: 'GC' },
        ));
      }
    }

    const cas = classifyCas(design);
    if (design.pam && cas && cas !== 'unknown') {
      if (!pamFits(cas, design.pam.text)) {
        out.push(diagnostic(
          'W-BE-PAM',
          'warning',
          'W-BE-PAM: el PAM declarado (' + design.pam.text + ') del ' + where
            + ' no es compatible con la variante de Cas declarada (' + design.cas.text + '). '
            + pamCite(cas) + ' ' + LIMIT,
          line,
          { pam: design.pam.text, cas: design.cas.text },
        ));
      }
    }

    const blocking = out.filter(function (item) { return item.severity === 'error' || item.severity === 'warning'; });
    if (!blocking.length) {
      out.push(diagnostic(
        'I-BE',
        'info',
        'I-BE: el editor de bases del ' + where + ' pasa las comprobaciones locales de la ventana'
          + (win ? ' ' + win.start + '–' + win.end : '')
          + (pos ? ', posición diana ' + pos : '')
          + '. ' + NUMBERING + ' ' + LIMIT + ' ' + KOMOR + ' ' + GAUDELLI,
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

  function hasDeclaredBaseEditor(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredBaseEditor: hasDeclaredBaseEditor,
    toRna: toRna,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    KOMOR: KOMOR,
    GAUDELLI: GAUDELLI,
  };
});
