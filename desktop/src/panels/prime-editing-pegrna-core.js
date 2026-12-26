/* Auditoría local de pegRNA de prime editing. Un pegRNA no es un
   sgRNA: además del espaciador lleva una extensión 3' con la
   plantilla de transcripción inversa (RTT) y el sitio de unión del
   cebador (PBS). El PBS hibrida con el extremo 3' de la hebra que
   contiene el PAM, cortada por la nickasa. La RTT es homóloga al
   ADN aguas abajo del corte, salvo las bases editadas. PE3 añade
   un sgRNA que corta la hebra no editada.

   No es la regla 30 CrisprGuide. Aquella audita la geometría del
   espaciador de un bloque sgrna, grna o crispr. Esta no mide la
   longitud del espaciador, ni un PAM pegado al espaciador, ni
   TTTT de Pol III, ni el GC del espaciador, ni un tallo interno.
   Este módulo es una heurística local, determinista y sin red.
   No calcula eficiencia, no predice off-targets genómicos, no
   diseña el pegRNA y no reescribe secuencias.

   Apertura:
   - bloque explícito `pegrna`, `prime_editing`, `prime_edit` o
     `pegRNA` (con o sin nombre) que declare contenido real.
   Un sgrna, un crispr, un gene o una sequence suelta no abren la
   regla. Un bloque entero comentado sigue en silencio.

   Campos leídos:
   - PBS: `pbs:`, `primer_binding_site:`, `primer_binding:`
   - RTT: `rtt:`, `rt_template:`, `rt:`,
     `reverse_transcriptase_template:`
   - edición: `edit:`, `intended_edit:`, `mutation:`
   - diana: `target:`, `locus:`
   - sitio de unión del PBS: `pbs_site:`, `binding_site:`
   - espaciador, solo para localizar el corte en la diana:
     `spacer:`, `sequence:`, `rna:`
   - PAM: `pam:`
   - nick PE3: `nick:`, `nicking:`, `nicking_sgrna:`,
     `nicking_guide:`, `pe3_sgrna:`, `nick_distance:`,
     `system:`
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:` o
   `rna:`, o nombrar un `sequence nombre = "..."` del mismo archivo.
   El catálogo se resuelve PRIMERO; un valor vacío o solo con
   separadores no cuenta. Los comentarios se anulan primero. La
   llave `{` puede ir en la línea siguiente. Un valor desnudo se
   corta en `^[ \t]+(?:<claves>)\s*[:=]`. El cierre ignora `}`
   dentro de comillas. T y U se tratan como equivalentes.

   Comprobaciones, solo cuando el dato necesario está declarado:
   - W-PEG-PBS-LEN: PBS declarado fuera de 8–17 nt. Anzalone et al.
     extendieron el PBS a 8–15 nt para ver edición con PE1 y
     ensayaron 8–17 nt; recomiendan empezar en ~13 nt. 8 y 17 no
     avisan. El corte 8–17 es la ventana ensayada, no un umbral
     de imposibilidad. PE2 admite PBS más cortos.
   - W-PEG-RTT-LEN: RTT declarada de menos de 10 nt. El mismo
     artículo recomienda empezar con 10–16 nt y observa que muchas
     RTT de 10 nt o más rindieron de forma comparable. 10 no avisa.
     Una RTT más larga que 16 no se trata como fallo: usaron
     plantillas de hasta 31–34 nt en ediciones largas.
   - W-PEG-RTT-C: la primera base de la extensión 3', leída como
     la primera base de la RTT, es C. El artículo pide evitar esa C.
   - W-PEG-PBS: el PBS no es el complementario inverso del sitio
     de unión, si `pbs_site:` / `binding_site:` está declarado, o
     si la diana y el espaciador permiten localizar el corte de
     SpCas9 3 nt aguas arriba del PAM. Si no hay sitio ni diana
     localizable, no se inventa el aviso.
   - W-PEG-RTT: la RTT no contiene la edición declarada, ni en
     directo ni en el complementario inverso.
   - W-PEG-PAM: la edición declarada no altera un PAM NGG y el
     producto sigue siendo recortable. Anzalone et al. recomiendan
     editar el PAM cuando se pueda. Si no hay diana ni PAM
     localizable, no se inventa el aviso.
   - W-PEG-NICK: `system: PE3` sin guía de corte, o una distancia
     de nick declarada fuera de 40–90 pb. Ensayaron nicks a 14–116
     nt y vieron que 40–90 pb aguas abajo de la edición solían
     subir la eficiencia. 40 y 90 no avisan. Sin distancia
     declarada no se infiere.
   - W-PEG-CHARS: carácter fuera de A/C/G/U/T.
   - W-PEG-MISSING: falta el PBS o la RTT en un bloque que ya
     abrió.
   - I-PEG: resumen cuando no hay avisos.

   Literatura:
   - Anzalone AV, Randolph PB, Davis JR, Sousa AA, Koblan LW,
     Levy JM, Chen PJ, Wilson C, Newby GA, Raguram A, Liu DR.
     2019. Nature 576:149-157. doi:10.1038/s41586-019-1711-4.
     pegRNA, PBS, RTT, PE3 y la recomendación de editar el PAM.

   Diagnósticos (source PrimeEditingPegRna):
   - W-PEG-PBS-LEN, W-PEG-RTT-LEN, W-PEG-RTT-C, W-PEG-PBS,
     W-PEG-RTT, W-PEG-PAM, W-PEG-NICK, W-PEG-CHARS, W-PEG-MISSING
   - I-PEG: resumen cuando no hay avisos.

   Límites: no calcula eficiencia, no predice off-targets
   genómicos, no diseña el pegRNA, no reescribe secuencias.
   Heurística local, sin red. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioPrimeEditingPegRna = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ANZALONE = 'Anzalone AV, Randolph PB, Davis JR, Sousa AA, Koblan LW, Levy JM, Chen PJ, Wilson C, Newby GA, Raguram A, Liu DR. 2019. Nature 576:149-157. doi:10.1038/s41586-019-1711-4: el pegRNA lleva PBS y plantilla de transcripción inversa; el PBS hibrida con la hebra del PAM cortada; recomiendan empezar con PBS de ~13 nt y RTT de ~10-16 nt; PE3 corta la hebra no editada; conviene editar el PAM cuando se pueda.';
  const LIMIT = 'Heurística local: no calcula eficiencia, no predice off-targets genómicos, no diseña el pegRNA y no reescribe secuencias. Sin red.';
  const HEURISTIC_PBS = 'La ventana 8-17 nt recoge los PBS que Anzalone et al. ensayaron con PE1; no es un corte de imposibilidad. PE2 admite PBS más cortos. El inicio recomendado es ~13 nt.';
  const HEURISTIC_RTT = 'El mínimo de 10 nt recoge la observación de que muchas RTT de 10 nt o más rindieron de forma comparable y la recomendación de empezar en 10-16 nt. Una RTT más larga no se trata como fallo.';
  const HEURISTIC_NICK = 'La ventana 40-90 pb es la que Anzalone et al. describen como habitual para el nick de PE3 aguas abajo de la edición; ensayaron 14-116 nt. No predice la eficiencia de un locus concreto.';

  const CITE = {
    anzalone: ANZALONE,
    limit: LIMIT,
    heuristicPbs: HEURISTIC_PBS,
    heuristicRtt: HEURISTIC_RTT,
    heuristicNick: HEURISTIC_NICK,
  };

  const FIELD_KEYS = {
    pbs: true, primer_binding_site: true, primer_binding: true,
    rtt: true, rt_template: true, rt: true, reverse_transcriptase_template: true,
    edit: true, intended_edit: true, mutation: true,
    target: true, locus: true, pbs_site: true, binding_site: true,
    spacer: true, sequence: true, rna: true, dna: true,
    pam: true, nick: true, nicking: true, nicking_sgrna: true,
    nicking_guide: true, pe3_sgrna: true, nick_distance: true,
    nick_offset: true, nicking_distance: true, system: true, pe_system: true,
    name: true,
  };

  const PBS_KEYS = { pbs: true, primer_binding_site: true, primer_binding: true };
  const RTT_KEYS = { rtt: true, rt_template: true, rt: true, reverse_transcriptase_template: true };
  const EDIT_KEYS = { edit: true, intended_edit: true, mutation: true };
  const TARGET_KEYS = { target: true, locus: true };
  const SITE_KEYS = { pbs_site: true, binding_site: true };
  const SPACER_KEYS = { spacer: true, sequence: true, rna: true, dna: true };
  const NICK_KEYS = { nick: true, nicking: true, nicking_sgrna: true, nicking_guide: true, pe3_sgrna: true };
  const DIST_KEYS = { nick_distance: true, nick_offset: true, nicking_distance: true };
  const SYS_KEYS = { system: true, pe_system: true };
  const OPEN_KEYS = {
    pbs: true, primer_binding_site: true, primer_binding: true,
    rtt: true, rt_template: true, rt: true, reverse_transcriptase_template: true,
    edit: true, intended_edit: true, mutation: true,
    target: true, locus: true, pbs_site: true, binding_site: true,
    spacer: true, sequence: true, rna: true, dna: true,
    pam: true, nick: true, nicking: true, nicking_sgrna: true,
    nicking_guide: true, pe3_sgrna: true, nick_distance: true,
    nick_offset: true, nicking_distance: true, system: true, pe_system: true,
  };

  const PBS_MIN = 8;
  const PBS_MAX = 17;
  const RTT_MIN = 10;
  const NICK_MIN = 40;
  const NICK_MAX = 90;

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

  function invalidLetters(raw) {
    const compact = compactSeq(raw).replace(/[|+\-,;\/\^>]/g, '');
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (!/[ACGTU]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return bad;
  }

  function revcompDna(seq) {
    const dna = lettersOnly(seq);
    const pair = { A: 'T', T: 'A', G: 'C', C: 'G' };
    let out = '';
    for (let i = dna.length - 1; i >= 0; i -= 1) out += pair[dna.charAt(i)] || 'N';
    return out;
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
    const open = /^\s*(prime_editing|prime_edit|pegrna)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        pbs: null,
        rtt: null,
        edit: null,
        target: null,
        site: null,
        spacer: null,
        pam: null,
        nick: null,
        distance: null,
        system: null,
      };
      let opened = false;
      fields.forEach(function (field) {
        const resolved = resolveValue(field.raw, catalog);
        if (resolved.empty) return;
        if (OPEN_KEYS[field.key]) opened = true;
        if (PBS_KEYS[field.key] && !design.pbs) design.pbs = resolved;
        else if (RTT_KEYS[field.key] && !design.rtt) design.rtt = resolved;
        else if (EDIT_KEYS[field.key] && !design.edit) design.edit = resolved;
        else if (TARGET_KEYS[field.key] && !design.target) design.target = resolved;
        else if (SITE_KEYS[field.key] && !design.site) design.site = resolved;
        else if (SPACER_KEYS[field.key] && !design.spacer) design.spacer = resolved;
        else if (field.key === 'pam' && !design.pam) design.pam = resolved;
        else if (NICK_KEYS[field.key] && !design.nick) design.nick = resolved;
        else if (DIST_KEYS[field.key] && !design.distance) design.distance = resolved;
        else if (SYS_KEYS[field.key] && !design.system) design.system = resolved;
      });
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function locateNick(design) {
    if (!design.target || !design.spacer) return null;
    const target = lettersOnly(design.target.dna);
    const spacer = lettersOnly(design.spacer.dna);
    if (!target || spacer.length < 4) return null;
    const at = target.indexOf(spacer);
    if (at < 0) return null;
    const nick = at + spacer.length - 3;
    if (nick <= 0 || nick > target.length) return null;
    const pamAt = at + spacer.length;
    const pam = design.pam ? lettersOnly(design.pam.dna) : target.slice(pamAt, pamAt + 3);
    return { target: target, spacer: spacer, nick: nick, pamAt: pamAt, pam: pam };
  }

  function editAllele(edit) {
    const raw = String(edit && edit.text || '').trim();
    if (!raw) return '';
    const arrow = raw.split(/>/);
    if (arrow.length === 2) return lettersOnly(arrow[1]);
    return lettersOnly(raw);
  }

  function productFlap(design, loc) {
    if (!design.rtt || !loc) return '';
    return revcompDna(design.rtt.dna);
  }

  function pamAfterEdit(design, loc) {
    if (!loc || !loc.pam) return '';
    const flap = productFlap(design, loc);
    if (flap.length >= 6) return flap.slice(3, 6);
    return loc.pam;
  }

  function isNgg(pam) {
    return /^[ACGT]GG$/.test(String(pam || ''));
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const pbs = design.pbs ? lettersOnly(design.pbs.dna) : '';
    const rtt = design.rtt ? lettersOnly(design.rtt.dna) : '';

    const charSources = [];
    ['pbs', 'rtt', 'edit', 'target', 'site', 'spacer', 'pam', 'nick'].forEach(function (key) {
      if (design[key]) charSources.push(design[key].text);
    });
    const bad = [];
    charSources.forEach(function (raw) {
      invalidLetters(raw).forEach(function (ch) {
        if (bad.indexOf(ch) < 0) bad.push(ch);
      });
    });
    if (bad.length) {
      out.push(diagnostic(
        'W-PEG-CHARS',
        'warning',
        'W-PEG-CHARS: el ' + where + ' declara un carácter fuera de A/C/G/U/T ('
          + bad.join(', ') + '). T y U se tratan como equivalentes. ' + LIMIT,
        line,
        { chars: bad },
      ));
    }

    if (!design.pbs) {
      out.push(diagnostic(
        'W-PEG-MISSING',
        'warning',
        'W-PEG-MISSING: el ' + where + ' no declara el PBS. ' + ANZALONE + ' ' + LIMIT,
        line,
      ));
    }
    if (!design.rtt) {
      out.push(diagnostic(
        'W-PEG-MISSING',
        'warning',
        'W-PEG-MISSING: el ' + where + ' no declara la RTT. ' + ANZALONE + ' ' + LIMIT,
        line,
      ));
    }

    if (pbs && (pbs.length < PBS_MIN || pbs.length > PBS_MAX)) {
      out.push(diagnostic(
        'W-PEG-PBS-LEN',
        'warning',
        'W-PEG-PBS-LEN: el PBS del ' + where + ' mide ' + pbs.length
          + ' nt, fuera de 8–17 nt. Anzalone et al. extendieron el PBS a 8–15 nt para ver edición con PE1 y ensayaron 8–17 nt; recomiendan empezar en ~13 nt. '
          + HEURISTIC_PBS + ' ' + ANZALONE + ' ' + LIMIT,
        line,
        { length: pbs.length },
      ));
    }

    if (rtt && rtt.length < RTT_MIN) {
      out.push(diagnostic(
        'W-PEG-RTT-LEN',
        'warning',
        'W-PEG-RTT-LEN: la RTT del ' + where + ' mide ' + rtt.length
          + ' nt, por debajo de 10 nt. Anzalone et al. recomiendan empezar con una RTT de ~10–16 nt. '
          + HEURISTIC_RTT + ' ' + ANZALONE + ' ' + LIMIT,
        line,
        { length: rtt.length },
      ));
    }

    if (rtt && rtt.charAt(0) === 'C') {
      out.push(diagnostic(
        'W-PEG-RTT-C',
        'warning',
        'W-PEG-RTT-C: la primera base de la RTT del ' + where
          + ' es C. Anzalone et al. recomiendan que la primera base de la extensión 3\' no sea C. '
          + ANZALONE + ' ' + LIMIT,
        line,
      ));
    }

    if (pbs) {
      let site = '';
      if (design.site) site = lettersOnly(design.site.dna);
      else {
        const loc = locateNick(design);
        if (loc && loc.nick >= pbs.length) site = loc.target.slice(loc.nick - pbs.length, loc.nick);
      }
      if (site) {
        const expected = revcompDna(site);
        if (expected !== pbs) {
          out.push(diagnostic(
            'W-PEG-PBS',
            'warning',
            'W-PEG-PBS: el PBS del ' + where
              + ' no es complementario del sitio de unión declarado o localizado en la diana. '
              + 'El PBS debe ser el complementario inverso de ese sitio. '
              + ANZALONE + ' ' + LIMIT,
            line,
            { expected: expected, observed: pbs },
          ));
        }
      }
    }

    const allele = design.edit ? editAllele(design.edit) : '';
    if (rtt && allele) {
      const hay = rtt + '|' + revcompDna(rtt);
      if (hay.indexOf(allele) < 0) {
        out.push(diagnostic(
          'W-PEG-RTT',
          'warning',
          'W-PEG-RTT: la RTT del ' + where
            + ' no contiene la edición declarada (' + allele + '), ni en directo ni en el complementario inverso. '
            + ANZALONE + ' ' + LIMIT,
          line,
          { edit: allele },
        ));
      }
    }

    const loc = locateNick(design);
    if (design.edit && loc && isNgg(loc.pam)) {
      const after = pamAfterEdit(design, loc);
      if (isNgg(after) && after === loc.pam) {
        out.push(diagnostic(
          'W-PEG-PAM',
          'warning',
          'W-PEG-PAM: la edición del ' + where
            + ' no altera el PAM ' + loc.pam
            + ' y el producto sigue siendo recortable. Anzalone et al. observaron más edición y menos indels cuando el PAM cambia, y recomiendan editarlo cuando se pueda. '
            + ANZALONE + ' ' + LIMIT,
          line,
          { pam: loc.pam },
        ));
      }
    }

    const system = design.system ? String(design.system.text || '').toUpperCase() : '';
    const wantsPe3 = /\bPE3B?\b/.test(system);
    if (wantsPe3 && !design.nick) {
      out.push(diagnostic(
        'W-PEG-NICK',
        'warning',
        'W-PEG-NICK: el ' + where
          + ' declara PE3 y no declara la guía de corte (nicking sgRNA) de la hebra no editada. '
          + ANZALONE + ' ' + LIMIT,
        line,
      ));
    }
    if (design.distance) {
      const dist = parseInt(String(design.distance.text || '').replace(/[^\d\-]/g, ''), 10);
      if (isFinite(dist) && (dist < NICK_MIN || dist > NICK_MAX)) {
        out.push(diagnostic(
          'W-PEG-NICK',
          'warning',
          'W-PEG-NICK: la distancia de nick declarada del ' + where
            + ' es ' + dist + ' pb, fuera de 40–90 pb. '
            + HEURISTIC_NICK + ' ' + ANZALONE + ' ' + LIMIT,
          line,
          { distance: dist },
        ));
      }
    }

    const blocking = out.filter(function (item) { return item.severity === 'error' || item.severity === 'warning'; });
    if (!blocking.length) {
      out.push(diagnostic(
        'I-PEG',
        'info',
        'I-PEG: el pegRNA del ' + where + ' pasa las comprobaciones locales del PBS'
          + (pbs ? ' (' + pbs.length + ' nt)' : '')
          + ' y de la RTT'
          + (rtt ? ' (' + rtt.length + ' nt)' : '')
          + '. ' + LIMIT + ' ' + ANZALONE,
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

  function hasDeclaredPegRna(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredPegRna: hasDeclaredPegRna,
    toRna: toRna,
    revcompDna: revcompDna,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    ANZALONE: ANZALONE,
  };
});
