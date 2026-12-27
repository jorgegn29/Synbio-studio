/* Auditoría local de riboswitches declarados.
   Un riboswitch une un ligando en un aptámero y cambia la
   expresión mediante una plataforma. Esta regla no pliega el
   ARN, no calcula energía libre, no calcula Kd y no predice
   ON/OFF. Es un diagnóstico determinista, local y sin red de
   incoherencias que se pueden corregir antes del banco.

   No es la regla 47 ToeholdSwitch, ni la 29 de espaciado
   Shine-Dalgarno de un bloque rbs, ni el plegado de
   rna-structure-engine.js. Aquel motor ya pliega riboswitches
   y guarda consensos; esta regla no duplica ese plegado y no
   usa el consenso de purinas de ese archivo, porque no
   reconoce el aptámero xpt caracterizado.

   Apertura:
   - bloque explícito `riboswitch` (con o sin nombre) que
     declare contenido real.
   `let sensor: Riboswitch = sense("HER2")` no abre la regla.
   Un toehold, un hammerhead, un gene o una sequence suelta
   no la abren. Un bloque entero comentado sigue en silencio.
   Un bloque sin contenido útil no la abre.

   Campos leídos:
   - ligando: `type:`, `ligand:`, `class:`
   - mecanismo: `mechanism:`, `mode:`, `regulation:`
   - gen: `target_gene:`, `gene:`, `target:`
   - Kd declarado: `kd:`
   - rango: `dynamic_range:`, `range:`
   - aptámero: `aptamer:`, `aptamer_sequence:`
   - secuencia: `sequence:`, `rna:`, `dna:`
   - plataforma: `platform:`, `expression_platform:`,
     `utr:`, `five_prime_utr:`, `rbs:`
   - huésped: `host:`, `organism:`, `chassis:`
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:` o
   `rna:`, o nombrar un `sequence nombre = "..."` del mismo archivo.
   El catálogo se resuelve PRIMERO; un valor vacío o solo con
   separadores no cuenta. Los comentarios se anulan primero. La
   llave `{` puede ir en la línea siguiente. Un valor desnudo se
   corta en `^[ \t]+(?:<claves>)\s*[:=]`. El cierre ignora `}`
   dentro de comillas. Las flechas `>`, `->` y `→` de un mecanismo
   no se borran antes de interpretarlo. T y U se tratan como
   equivalentes.

   Comprobaciones, solo cuando el dato necesario está declarado:
   - W-RS-TYPE: `type:` / `ligand:` declarado que no es
     theophylline, tetracycline, lysine, guanine ni adenine, ni
     un alias de esas clases. El snippet del lenguaje ofrece
     esas cinco.
   - W-RS-SEQ: hay secuencia o aptámero y un tipo conocido, y
     la secuencia no es compatible con esa clase.
     Teofilina: Jenison 1994 conserva AUACCA y CCUUGG(C/A)AG.
     Si falta alguno, se avisa. No se exige la secuencia
     completa de un clon.
     Lisina: se busca el consenso local GGA…UCC ya usado por
     rna-structure-engine.js, que reconoce el líder lysC
     guardado en ese motor. Es un barrido de consenso, no un
     plegado. Si no aparece, se avisa.
     Guanina, adenina y tetraciclina: no se exige un consenso
     lineal. Sí se avisa si la secuencia lleva los dos motivos
     de Jenison, o el consenso de lisina, porque eso apunta a
     otra clase. El aptámero xpt no se rechaza.
     Tetraciclina: Berens 2001 seleccionó el aptámero; Xiao
     2008 resume que los extremos de P1 y P2 son dispensables
     y que L3 es necesario. No se exige una única secuencia
     publicada.
   - W-RS-SD: mecanismo traslacional y plataforma de expresión
     declarada (`platform:`, `expression_platform:`, `utr:`,
     `five_prime_utr:` o `rbs:`) sin un Shine-Dalgarno
     reconocible. Un aptámero solo, sin plataforma, no dispara
     el aviso: el aptámero de teofilina no lleva SD. Un huésped
     eucariota declarado (levadura, mamífero, planta) tampoco,
     porque ahí el inicio no usa Shine-Dalgarno. Los motivos
     AGGAGG, AAGGAG, GGAGG y variantes cercanas son la misma
     heurística local que ya usa la regla 47, no un umbral de
     un artículo. Shine y Dalgarno 1974 describen el sitio.
     Desai y Gallivan 2004 colocaron el aptámero mTCT8-4 cinco
     bases aguas arriba del sitio de unión del ribosoma.
   - W-RS-CLASS: el mecanismo contradice lo caracterizado para
     esa clase. Es un aviso, no una imposibilidad: la
     plataforma se puede rediseñar.
     Guanina: el riboswitch xpt reprime (Mandal 2003). Un
     mecanismo ON avisa.
     Adenina: los riboswitches de adenina caracterizados
     activan (Mandal y Breaker 2004). Un mecanismo OFF avisa.
     Lisina: el líder lysC de B. subtilis reprime; los
     homólogos de gramnegativos también reprimen, a menudo en
     la traducción (Grundy 2003). Un mecanismo ON avisa.
     Teofilina: Desai y Gallivan 2004 describen un interruptor
     que activa la traducción. También se han construido
     versiones OFF, así que OFF no avisa.
     Tetraciclina: hay diseños ON y OFF. No se avisa solo por
     el mecanismo.
   - W-RS-MECH: mecanismo declarado que no se lee como ON u
     OFF, ni como una flecha OFF→ON u ON→OFF.
   - W-RS-KD: `kd:` declarado que no es un número positivo.
     0, un negativo o un texto no se leen como otro Kd. No se
     compara el valor con un Kd publicado.
   - W-RS-RANGE: `dynamic_range:` declarado que no es un
     número positivo. No se inventa un mínimo de rango.
   - W-RS-CHARS: carácter fuera de A/C/G/U/T en una secuencia.
   - I-RS: resumen cuando no hay avisos.

   Literatura:
   - Jenison RD, Gill SC, Pardi A, Polisky B. 1994. Science
     263:1425-1429. doi:10.1126/science.7510417.
     Aptámero de teofilina. Motivos AUACCA y CCUUGG(C/A)AG.
     Un ARN une teofilina con Kd 0,1 µM y discrimina cafeína.
   - Desai SK, Gallivan JP. 2004. J Am Chem Soc
     126:13247-13254. doi:10.1021/ja048634j.
     Riboswitch sintético de teofilina que activa la
     traducción en E. coli. Aptámero mTCT8-4, cinco bases
     aguas arriba del sitio de unión del ribosoma.
   - Mandal M, Boese B, Barrick JE, Winkler WC, Breaker RR.
     2003. Cell 113:577-586. Riboswitch de guanina xpt, OFF.
   - Mandal M, Breaker RR. 2004. Nat Struct Mol Biol
     11:29-35. doi:10.1038/nsmb710. Riboswitch de adenina, ON.
   - Grundy FJ, Lehman SC, Henkin TM. 2003. PNAS
     100:12057-12062. doi:10.1073/pnas.2133705100.
     Caja L de lisina; lysC de B. subtilis reprime.
   - Berens C, Thain A, Schroeder R. 2001. Bioorg Med Chem
     9:2549-2556. Aptámero de tetraciclina.
   - Xiao H, Edwards TE, Ferré-D'Amaré AR. 2008. Chem Biol
     15:1125-1137. P1 y P2 del aptámero de tetraciclina son
     andamio; L3 es necesario para unir tetraciclina.
   - Shine J, Dalgarno L. 1974. Proc Natl Acad Sci USA
     71:1342-1346. Sitio de unión del ribosoma.

   Diagnósticos (source RiboswitchAudit):
   - W-RS-TYPE, W-RS-SEQ, W-RS-SD, W-RS-CLASS, W-RS-MECH,
     W-RS-KD, W-RS-RANGE, W-RS-CHARS
   - I-RS: resumen cuando no hay avisos.

   Límites: no predice ON/OFF, no calcula Kd, no pliega.
   Heurística local, sin red. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioRiboswitchAudit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const JENISON = 'Jenison RD, Gill SC, Pardi A, Polisky B. 1994. Science 263:1425-1429. doi:10.1126/science.7510417: los aptámeros de teofilina conservan 5\'-AUACCA-3\' y 5\'-CCUUGG(C/A)AG-3\'; un ARN une teofilina con Kd 0,1 µM y discrimina cafeína.';
  const DESAI = 'Desai SK, Gallivan JP. 2004. J Am Chem Soc 126:13247-13254. doi:10.1021/ja048634j: un riboswitch sintético con el aptámero mTCT8-4, cinco bases aguas arriba del sitio de unión del ribosoma, activa la traducción en E. coli en presencia de teofilina.';
  const MANDAL2003 = 'Mandal M, Boese B, Barrick JE, Winkler WC, Breaker RR. 2003. Cell 113:577-586: el riboswitch de guanina del operón xpt-pbuX de B. subtilis reprime la expresión al unir guanina.';
  const MANDAL2004 = 'Mandal M, Breaker RR. 2004. Nat Struct Mol Biol 11:29-35. doi:10.1038/nsmb710: los riboswitches de adenina caracterizados activan la expresión; la especificidad adenina/guanina cambia con un nucleótido del núcleo.';
  const GRUNDY = 'Grundy FJ, Lehman SC, Henkin TM. 2003. PNAS 100:12057-12062. doi:10.1073/pnas.2133705100: la caja L de lisina reprime lysC de B. subtilis por terminación; los homólogos de gramnegativos también reprimen, a menudo en la traducción.';
  const BERENS = 'Berens C, Thain A, Schroeder R. 2001. Bioorg Med Chem 9:2549-2556. doi:10.1016/S0968-0896(01)00063-3: selección in vitro de un aptámero de ARN que une tetraciclina.';
  const XIAO = 'Xiao H, Edwards TE, Ferré-D\'Amaré AR. 2008. Chem Biol 15:1125-1137. doi:10.1016/j.chembiol.2008.09.004: en el aptámero de tetraciclina, los extremos de P1 y P2 son dispensables y el bucle L3 es necesario para unir el ligando.';
  const SHINE = 'Shine J, Dalgarno L. 1974. Proc Natl Acad Sci USA 71:1342-1346. doi:10.1073/pnas.71.4.1342: el extremo 3\' del ARNr 16S se aparea con el sitio de unión del ribosoma.';
  const LIMIT = 'Límites: no predice ON/OFF, no calcula Kd, no pliega. Heurística local. Sin red.';
  const SD_HEURISTIC = 'Los motivos Shine-Dalgarno reconocibles (AGGAGG, AAGGAG, GGAGG y variantes cercanas) son la misma heurística local que ya usa la auditoría de toehold; no son un umbral publicado.';
  const LYS_HEURISTIC = 'El consenso GGA seguido de 5 a 10 nt y UCC es el barrido local de rna-structure-engine.js, no un plegado ni una prueba de unión.';

  const CITE = {
    jenison: JENISON,
    desai: DESAI,
    mandal2003: MANDAL2003,
    mandal2004: MANDAL2004,
    grundy: GRUNDY,
    berens: BERENS,
    xiao: XIAO,
    shine: SHINE,
    limit: LIMIT,
    sdHeuristic: SD_HEURISTIC,
    lysHeuristic: LYS_HEURISTIC,
  };

  const FIELD_KEYS = {
    type: true, ligand: true, class: true,
    mechanism: true, mode: true, regulation: true,
    target_gene: true, gene: true, target: true,
    kd: true, dynamic_range: true, range: true,
    aptamer: true, aptamer_sequence: true,
    sequence: true, rna: true, dna: true,
    platform: true, expression_platform: true, utr: true,
    five_prime_utr: true, rbs: true,
    host: true, organism: true, chassis: true,
    name: true,
  };

  const TYPE_KEYS = { type: true, ligand: true, class: true };
  const MECH_KEYS = { mechanism: true, mode: true, regulation: true };
  const GENE_KEYS = { target_gene: true, gene: true, target: true };
  const RANGE_KEYS = { dynamic_range: true, range: true };
  const APT_KEYS = { aptamer: true, aptamer_sequence: true };
  const SEQ_KEYS = { sequence: true, rna: true, dna: true };
  const PLAT_KEYS = { platform: true, expression_platform: true, utr: true, five_prime_utr: true, rbs: true };
  const HOST_KEYS = { host: true, organism: true, chassis: true };
  const OPEN_KEYS = {
    type: true, ligand: true, class: true,
    mechanism: true, mode: true, regulation: true,
    target_gene: true, gene: true, target: true,
    kd: true, dynamic_range: true, range: true,
    aptamer: true, aptamer_sequence: true,
    sequence: true, rna: true, dna: true,
    platform: true, expression_platform: true, utr: true,
    five_prime_utr: true, rbs: true,
    host: true, organism: true, chassis: true,
  };

  const SD_MOTIFS = [
    'AGGAGG', 'AAGGAGG', 'AAGGAG', 'AGGAGGU', 'UAAGGAGG', 'AAGGAGGU',
    'GGAGG', 'AGGAG', 'AAGGA',
  ];

  const KNOWN = {
    theophylline: true, teofilina: true, theo: true,
    tetracycline: true, tetraciclina: true, tet: true,
    lysine: true, lisina: true, lys: true,
    guanine: true, guanina: true,
    adenine: true, adenina: true,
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
    const compact = compactSeq(raw);
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (!/[ACGTU]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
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
    const open = /^\s*(riboswitch)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      const design = {
        kind: 'riboswitch',
        name: match[2] || '',
        line: lineOf(source, match.index),
        type: null,
        mechanism: null,
        gene: null,
        kd: null,
        range: null,
        aptamer: null,
        sequence: null,
        platform: null,
        host: null,
      };
      let opened = false;
      fields.forEach(function (field) {
        const resolved = resolveValue(field.raw, catalog);
        if (resolved.empty) return;
        if (OPEN_KEYS[field.key]) opened = true;
        if (TYPE_KEYS[field.key] && !design.type) design.type = resolved;
        else if (MECH_KEYS[field.key] && !design.mechanism) design.mechanism = resolved;
        else if (GENE_KEYS[field.key] && !design.gene) design.gene = resolved;
        else if (field.key === 'kd' && !design.kd) design.kd = resolved;
        else if (RANGE_KEYS[field.key] && !design.range) design.range = resolved;
        else if (APT_KEYS[field.key] && !design.aptamer) design.aptamer = resolved;
        else if (SEQ_KEYS[field.key] && !design.sequence) design.sequence = resolved;
        else if (PLAT_KEYS[field.key] && !design.platform) design.platform = resolved;
        else if (HOST_KEYS[field.key] && !design.host) design.host = resolved;
      });
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function foldLigand(raw) {
    return String(raw || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function classifyLigand(design) {
    if (!design.type) return '';
    const token = foldLigand(design.type.text);
    if (!token) return '';
    if (token === 'theophylline' || token === 'teofilina' || token === 'theo') return 'theophylline';
    if (token === 'tetracycline' || token === 'tetraciclina' || token === 'tet') return 'tetracycline';
    if (token === 'lysine' || token === 'lisina' || token === 'lys' || token === 'llysine') return 'lysine';
    if (token === 'guanine' || token === 'guanina') return 'guanine';
    if (token === 'adenine' || token === 'adenina') return 'adenine';
    return 'unknown';
  }

  function mechanismPolarity(raw) {
    const text = String(raw || '');
    if (!text) return '';
    const offOn = /OFF\s*(?:->|→|>)\s*ON/i.test(text);
    const onOff = /ON\s*(?:->|→|>)\s*OFF/i.test(text);
    if (offOn && !onOff) return 'on';
    if (onOff && !offOn) return 'off';
    const on = /(?:^|[^A-Za-z])ON(?:[^A-Za-z]|$)/i.test(text) || /translational[_\s-]*on/i.test(text) || /transcription(?:al)?[_\s-]*on/i.test(text);
    const off = /(?:^|[^A-Za-z])OFF(?:[^A-Za-z]|$)/i.test(text) || /translational[_\s-]*off/i.test(text) || /transcription(?:al)?[_\s-]*off/i.test(text);
    if (on && !off) return 'on';
    if (off && !on) return 'off';
    return '';
  }

  function isTranslational(raw) {
    return /translat/i.test(String(raw || ''));
  }

  function positiveNumber(raw) {
    const text = String(raw || '').trim();
    if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text) && !/^\.\d+$/.test(text)) {
      return { ok: false, raw: text };
    }
    const value = Number(text);
    if (!isFinite(value) || value <= 0) return { ok: false, raw: text };
    return { ok: true, raw: text, value: value };
  }

  function aptamerRna(design) {
    if (design.aptamer) return design.aptamer.rna;
    if (design.sequence) return design.sequence.rna;
    return '';
  }

  function hasJenison(rna) {
    return rna.indexOf('AUACCA') >= 0 && /CCUUGG[CA]AG/.test(rna);
  }

  function hasLysineConsensus(rna) {
    return /GGA[ACGU]{5,10}UCC/.test(rna);
  }

  function hasShineDalgarno(rna) {
    const src = String(rna || '');
    for (let i = 0; i < SD_MOTIFS.length; i += 1) {
      if (src.indexOf(SD_MOTIFS[i]) >= 0) return SD_MOTIFS[i];
    }
    return '';
  }

  function eukaryoticHost(design) {
    if (!design.host) return false;
    const token = String(design.host.text || '').toLowerCase();
    return /cerevisiae|pastoris|yeast|levadura|hek|cho\b|mammal|human|humano|plant|arabidopsis|benthamiana|nicotiana/.test(token);
  }

  function sequenceProblem(klass, rna) {
    if (!klass || klass === 'unknown' || !rna) return '';
    if (klass === 'theophylline') {
      if (!hasJenison(rna)) {
        return 'no contiene los dos motivos conservados de Jenison, AUACCA y CCUUGG(C/A)AG';
      }
      return '';
    }
    if (klass === 'lysine') {
      if (!hasLysineConsensus(rna)) {
        return 'no contiene el consenso local de lisina GGA…UCC';
      }
      return '';
    }
    if (hasJenison(rna)) {
      return 'contiene los motivos AUACCA y CCUUGG(C/A)AG del aptámero de teofilina';
    }
    if ((klass === 'guanine' || klass === 'adenine' || klass === 'tetracycline') && hasLysineConsensus(rna) && rna.length >= 40) {
      if (klass === 'tetracycline') return 'contiene el consenso local de lisina GGA…UCC';
      return '';
    }
    return '';
  }

  function classCite(klass) {
    if (klass === 'guanine') return MANDAL2003;
    if (klass === 'adenine') return MANDAL2004;
    if (klass === 'lysine') return GRUNDY;
    if (klass === 'theophylline') return DESAI;
    if (klass === 'tetracycline') return BERENS + ' ' + XIAO;
    return '';
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const klass = classifyLigand(design);
    const rna = aptamerRna(design);
    const mechRaw = design.mechanism ? design.mechanism.text : '';
    const polarity = design.mechanism ? mechanismPolarity(mechRaw) : '';

    if (design.type && klass === 'unknown') {
      out.push(diagnostic(
        'W-RS-TYPE',
        'warning',
        'W-RS-TYPE: el tipo de ligando del ' + where + ' («' + design.type.text
          + '») no es theophylline, tetracycline, lysine, guanine ni adenine. '
          + LIMIT,
        line,
        { ligand: design.type.text },
      ));
    }

    if (design.mechanism && !polarity) {
      out.push(diagnostic(
        'W-RS-MECH',
        'warning',
        'W-RS-MECH: el mecanismo del ' + where + ' («' + mechRaw
          + '») no se lee como ON u OFF. Las flechas >, -> y → se conservan al interpretarlo. '
          + LIMIT,
        line,
        { mechanism: mechRaw },
      ));
    }

    if (design.kd) {
      const parsed = positiveNumber(design.kd.text);
      if (!parsed.ok) {
        out.push(diagnostic(
          'W-RS-KD',
          'warning',
          'W-RS-KD: el kd declarado del ' + where + ' («' + parsed.raw
            + '») no es un número positivo. Un cero, un negativo o un texto no se leen como otro Kd. '
            + LIMIT,
          line,
          { kd: parsed.raw },
        ));
      }
    }

    if (design.range) {
      const parsed = positiveNumber(design.range.text);
      if (!parsed.ok) {
        out.push(diagnostic(
          'W-RS-RANGE',
          'warning',
          'W-RS-RANGE: el dynamic_range declarado del ' + where + ' («' + parsed.raw
            + '») no es un número positivo. Un cero, un negativo o un texto no se leen como otro rango. '
            + LIMIT,
          line,
          { dynamic_range: parsed.raw },
        ));
      }
    }

    const charSources = [];
    if (design.aptamer) charSources.push(design.aptamer.text);
    if (design.sequence) charSources.push(design.sequence.text);
    if (design.platform) charSources.push(design.platform.text);
    const bad = [];
    charSources.forEach(function (raw) {
      invalidLetters(raw).forEach(function (ch) {
        if (bad.indexOf(ch) < 0) bad.push(ch);
      });
    });
    if (bad.length) {
      out.push(diagnostic(
        'W-RS-CHARS',
        'warning',
        'W-RS-CHARS: el ' + where + ' declara un carácter fuera de A/C/G/U/T ('
          + bad.join(', ') + '). T y U se tratan como equivalentes. ' + LIMIT,
        line,
        { chars: bad },
      ));
    }

    if (rna && klass && klass !== 'unknown' && !bad.length) {
      const why = sequenceProblem(klass, rna);
      if (why) {
        out.push(diagnostic(
          'W-RS-SEQ',
          'warning',
          'W-RS-SEQ: la secuencia declarada del ' + where + ' ' + why
            + '. Es un aviso de compatibilidad local, no un plegado. '
            + (klass === 'theophylline' || why.indexOf('teofilina') >= 0 ? JENISON + ' ' : '')
            + (klass === 'lysine' || why.indexOf('lisina') >= 0 ? LYS_HEURISTIC + ' ' : '')
            + LIMIT,
          line,
          { ligand: klass },
        ));
      }
    }

    if (design.mechanism && isTranslational(mechRaw) && design.platform && !eukaryoticHost(design)) {
      if (!hasShineDalgarno(design.platform.rna)) {
        out.push(diagnostic(
          'W-RS-SD',
          'warning',
          'W-RS-SD: el mecanismo traslacional del ' + where
            + ' declara una plataforma de expresión sin un Shine-Dalgarno reconocible. '
            + SD_HEURISTIC + ' ' + SHINE + ' ' + DESAI + ' ' + LIMIT,
          line,
        ));
      }
    }

    if (klass && klass !== 'unknown' && polarity) {
      let contradict = '';
      if (klass === 'guanine' && polarity === 'on') {
        contradict = 'los riboswitches de guanina caracterizados reprimen la expresión';
      } else if (klass === 'adenine' && polarity === 'off') {
        contradict = 'los riboswitches de adenina caracterizados activan la expresión';
      } else if (klass === 'lysine' && polarity === 'on') {
        contradict = 'los riboswitches de lisina caracterizados reprimen la expresión';
      }
      if (contradict) {
        out.push(diagnostic(
          'W-RS-CLASS',
          'warning',
          'W-RS-CLASS: el mecanismo del ' + where + ' es ' + polarity.toUpperCase()
            + ', y ' + contradict
            + '. Es un aviso, no una imposibilidad: la plataforma de expresión se puede rediseñar. '
            + classCite(klass) + ' ' + LIMIT,
          line,
          { ligand: klass, polarity: polarity },
        ));
      }
    }

    const blocking = out.filter(function (item) { return item.severity === 'error' || item.severity === 'warning'; });
    if (!blocking.length) {
      out.push(diagnostic(
        'I-RS',
        'info',
        'I-RS: el riboswitch del ' + where + ' pasa las comprobaciones locales de declaración'
          + (klass && klass !== 'unknown' ? ' (' + klass + ')' : '')
          + '. ' + LIMIT + ' ' + JENISON + ' ' + DESAI,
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

  function hasDeclaredRiboswitch(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredRiboswitch: hasDeclaredRiboswitch,
    toRna: toRna,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    JENISON: JENISON,
    DESAI: DESAI,
  };
});
