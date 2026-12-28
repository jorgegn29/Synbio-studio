/* Auditoría local de expansión del código genético declarada
   (supresión de ámbar / incorporación de aminoácidos no canónicos).
   Es una comprobación de coherencia de un diseño declarado.
   No genera secuencias, no diseña pares aaRS/tRNA, no incluye
   protocolos de laboratorio y no predice eficiencia de
   incorporación. Heurística local, sin red, sin validación en
   laboratorio húmedo.

   Apertura:
   - bloque explícito `genetic_code_expansion`,
     `amber_suppression` o `ncaa_incorporation` (con o sin
     nombre) que declare contenido real en campos reconocidos.
   Los alias cortos `gce` y `ncaa` no abren la regla.
   Un bloque vacío, un bloque comentado, un `gene`, un `cds`
   suelto o un diseño general no la abren.

   Campos leídos:
   - CDS: `cds:`, `sequence:`, `orf:`, `dna:`
   - codón reasignado: `reassigned_codon:`, `codon:`
   - par ortogonal: `orthogonal_pair:`, `pair:`
   - sintetasa y tRNA: `aars:`, `synthetase:`, `trna:`
   - ncAA: `ncaa:`, `ncAA:`, `unnatural:`
   - varias asignaciones: `assignments:` como lista
     `CODON:ncAA` separada por comas, o varias líneas
     `assignment: CODON:ncAA`
   - huésped: `host:`, `organism:`, `chassis:`
   - RF1: `rf1_deleted:`, `prfA_deleted:`
   - stop terminal: `terminal_stop:`, `stop:`
   - cuádruples: `quadruplet_sites:`, `quadruplet_codon:`
   - uniones de exón: `exon_junctions:`, `junctions:`

   Un valor puede ir entre comillas o desnudo, con prefijo
   `dna:` o `rna:`. Solo los campos de secuencia (`cds:`,
   `sequence:`, `orf:`, `dna:`) pueden nombrar un
   `sequence nombre = "..."` del mismo archivo. El catálogo
   se resuelve PRIMERO en esos campos; un valor vacío o solo
   con separadores no cuenta. Los comentarios se anulan
   primero. La llave `{` puede ir en la línea siguiente. Un
   valor desnudo se corta en `^[ \t]+(?:<claves>)\s*[:=]`.
   El cierre ignora `}` dentro de comillas. T y U se tratan
   como equivalentes. Los nombres de par y de huésped se
   reconocen por tokens, no por subcadena.

   Comprobaciones, solo cuando el dato necesario está declarado:
   - E-GCE-CODON: longitud o caracteres inválidos del codón.
     Un stop UAG/UAA/UGA es válido. Un triplete de sentido no
     es error.
   - W-GCE-SENSE: triplete de sentido; requiere un huésped
     recodificado que haya liberado ese codón.
   - W-GCE-SITE: 0 sitios en marco del codón reasignado,
     sin contar el stop terminal.
   - E-GCE-STOP: el último codón en marco es realmente un
     stop igual al reasignado, o el `terminal_stop` declarado
     coincide con él. Si el último codón no es stop, cuenta
     como sitio interno y no dispara este error.
     Traspaso y extensión C-terminal. Se sugiere otro stop.
   - W-GCE-TERM: el CDS no termina en stop y no se declara
     `terminal_stop`.
   - W-GCE-RF: en huésped bacteriano, UAA reasignado (RF1 y
     RF2; la supresión ocre existe) o UGA (RF2 y lectura de
     traspaso Trp/Sec).
   - I-GCE-RF1: UAG sin `rf1_deleted`. La supresión de ámbar
     con RF1 activo es práctica habitual.
   - I-GCE-ERF: en eucariotas, nota sobre eRF1. No se aplica
     la lógica RF1/RF2.
   - E-GCE-HOST: desajuste conocido par↔huésped.
     Mj-TyrRS/tRNA (Methanocaldococcus jannaschii) se usa en
     E. coli y no es ortogonal en eucariotas; E.coli-TyrRS/tRNA
     se usa en eucariotas y no es ortogonal en E. coli;
     PylRS/tRNA^Pyl de Methanosarcina se usa en E. coli y en
     eucariotas. El error de E.coli-TyrRS se limita a E. coli.
     En otra bacteria, un par conocido no se da por válido
     sin matiz: W-GCE-HOST.
   - I-GCE-PAIR: par o huésped desconocido; no se evalúa.
   - W-GCE-PAIR: solo `aars` o solo `trna`, o un par
     contradictorio como «Mj PylRS».
   - W-GCE-HOST: par conocido en una bacteria que no es
     E. coli; la tabla documentada no cubre ese huésped.
   - E-GCE-REF: un campo de secuencia nombra un
     `sequence` que no existe en el archivo.
   - E-GCE-PAIR: `aars` y `trna` de pares conocidos distintos.
   - E-GCE-NCAA: dos ncAA distintos asignados al mismo codón.
   - I-GCE-MULTI: varios ncAA en codones distintos; hacen
     falta pares mutuamente ortogonales.
   - E-GCE-QUAD: cuádruple que no tiene 4 nt, sitio fuera de
     marco o solapado.
   - I-GCE-QUAD: los cuádruples suelen requerir un ribosoma
     ortogonal.
   - I-GCE-NMD: en eucariotas, stop reasignado interno más de
     ~50-55 nt aguas arriba de una unión de exón declarada.
   - E-GCE-CHARS: carácter fuera de A/C/G/U/T.
   - E-GCE-LEN: longitud del CDS incoherente. Con cuádruples,
     la longitud menos 1 nt por sitio debe ser múltiplo de 3.
   - W-GCE-NUM: valor numérico inválido (negativo, decimal,
     fuera de rango). No se reinterpreta en silencio.
   - I-GCE: resumen cuando no hay errores ni avisos.

   Literatura:
   - Wang L, Brock A, Herberich B, Schultz PG. 2001. Science
     292:498-500. doi:10.1126/science.1060077.
     Par Mj-TyrRS/tRNA ortogonal en E. coli.
   - Chin JW, Cropp TA, Anderson JC, Mukherji M, Zhang Z,
     Schultz PG. 2003. Science 301:964-967.
     doi:10.1126/science.1084772.
     Par E.coli-TyrRS/tRNA en levadura; el par Mj no es
     ortogonal en eucariotas.
   - Blight SK et al. 2004. Nature 431:333-335.
     doi:10.1038/nature02895.
     PylRS/tRNA^Pyl de Methanosarcina en E. coli.
   - Neumann H, Wang K, Davis L, Garcia-Alai M, Chin JW.
     2010. Nature 464:441-444. doi:10.1038/nature08817.
     Ribosoma ortogonal para decodificar cuádruples.
   - Scolnick E, Tompkins R, Caskey T, Nirenberg M. 1968.
     PNAS 61:768-774. RF1 reconoce UAA y UAG; RF2 reconoce
     UAA y UGA.
   - Nagy E, Maquat LE. 1998. Trends Biochem Sci 23:198-199.
     Un stop más de ~50-55 nt aguas arriba de la última
     unión de exón puede disparar NMD.

   Diagnósticos (source GeneticCodeExpansion):
   - E-GCE-CODON, E-GCE-STOP, E-GCE-HOST, E-GCE-PAIR,
     E-GCE-NCAA, E-GCE-QUAD, E-GCE-CHARS, E-GCE-LEN,
     E-GCE-REF
   - W-GCE-SENSE, W-GCE-SITE, W-GCE-TERM, W-GCE-RF,
     W-GCE-PAIR, W-GCE-HOST, W-GCE-NUM
   - I-GCE, I-GCE-RF1, I-GCE-ERF, I-GCE-PAIR, I-GCE-MULTI,
     I-GCE-QUAD, I-GCE-NMD

   Límites: no genera secuencias, no diseña pares aaRS/tRNA,
   no predice eficiencia de incorporación. Heurística local,
   sin red, sin validación en laboratorio húmedo. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioGeneticCodeExpansion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const WANG = 'Wang L, Brock A, Herberich B, Schultz PG. 2001. Science 292:498-500. doi:10.1126/science.1060077: el par Mj-TyrRS/tRNA de Methanocaldococcus jannaschii es ortogonal en E. coli.';
  const CHIN = 'Chin JW, Cropp TA, Anderson JC, Mukherji M, Zhang Z, Schultz PG. 2003. Science 301:964-967. doi:10.1126/science.1084772: el par E.coli-TyrRS/tRNA se usa en eucariotas; el par de M. jannaschii no es ortogonal allí.';
  const BLIGHT = 'Blight SK et al. 2004. Nature 431:333-335. doi:10.1038/nature02895: PylRS/tRNA^Pyl de Methanosarcina funciona en E. coli; el mismo sistema se usa también en eucariotas.';
  const NEUMANN = 'Neumann H, Wang K, Davis L, Garcia-Alai M, Chin JW. 2010. Nature 464:441-444. doi:10.1038/nature08817: la decodificación de codones cuádruples suele requerir un ribosoma ortogonal.';
  const SCOLNICK = 'Scolnick E, Tompkins R, Caskey T, Nirenberg M. 1968. PNAS 61:768-774: RF1 reconoce UAA y UAG; RF2 reconoce UAA y UGA.';
  const NAGY = 'Nagy E, Maquat LE. 1998. Trends Biochem Sci 23:198-199: un stop más de ~50-55 nt aguas arriba de la última unión de exón puede disparar NMD.';
  const LIMIT = 'Límites: no genera secuencias, no diseña pares aaRS/tRNA, no predice eficiencia de incorporación. Heurística local, sin red, sin validación en laboratorio húmedo.';

  const CITE = {
    wang: WANG,
    chin: CHIN,
    blight: BLIGHT,
    neumann: NEUMANN,
    scolnick: SCOLNICK,
    nagy: NAGY,
    limit: LIMIT,
  };

  const FIELD_KEYS = {
    cds: true, sequence: true, orf: true, dna: true,
    reassigned_codon: true, codon: true,
    orthogonal_pair: true, pair: true,
    aars: true, synthetase: true, trna: true,
    ncaa: true, unnatural: true,
    assignments: true, assignment: true,
    host: true, organism: true, chassis: true,
    rf1_deleted: true, prfa_deleted: true,
    terminal_stop: true, stop: true,
    quadruplet_sites: true, quadruplet_codon: true, quadruplet: true,
    exon_junctions: true, junctions: true,
    name: true,
  };

  const CDS_KEYS = { cds: true, sequence: true, orf: true, dna: true };
  const CODON_KEYS = { reassigned_codon: true, codon: true };
  const PAIR_KEYS = { orthogonal_pair: true, pair: true };
  const AARS_KEYS = { aars: true, synthetase: true };
  const NCAA_KEYS = { ncaa: true, unnatural: true };
  const HOST_KEYS = { host: true, organism: true, chassis: true };
  const RF1_KEYS = { rf1_deleted: true, prfa_deleted: true };
  const STOP_KEYS = { terminal_stop: true, stop: true };
  const QUAD_SITE_KEYS = { quadruplet_sites: true };
  const QUAD_CODON_KEYS = { quadruplet_codon: true, quadruplet: true };
  const JUNCTION_KEYS = { exon_junctions: true, junctions: true };
  const SEQ_RESOLVE_KEYS = { cds: true, sequence: true, orf: true, dna: true };
  const OPEN_KEYS = {
    cds: true, sequence: true, orf: true, dna: true,
    reassigned_codon: true, codon: true,
    orthogonal_pair: true, pair: true,
    aars: true, synthetase: true, trna: true,
    ncaa: true, unnatural: true,
    assignments: true, assignment: true,
    host: true, organism: true, chassis: true,
    rf1_deleted: true, prfa_deleted: true,
    terminal_stop: true, stop: true,
    quadruplet_sites: true, quadruplet_codon: true, quadruplet: true,
    exon_junctions: true, junctions: true,
  };

  const STOPS = { UAA: true, UAG: true, UGA: true };
  const NMD_NT = 50;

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

  function resolveValue(raw, catalog, allowCatalog) {
    const token = cleanToken(raw);
    const named = allowCatalog ? lookupSequence(token, catalog) : null;
    const identifier = /^[A-Za-z_][\w]*$/.test(token);
    const bodyGuess = compactSeq(stripPrefix(token));
    let nt = 0;
    for (let n = 0; n < bodyGuess.length; n += 1) {
      if (/[ACGTU]/i.test(bodyGuess.charAt(n))) nt += 1;
    }
    const sequenceAttempt = bodyGuess.length > 0 && (nt / bodyGuess.length) >= 0.75;
    const missingRef = !!(allowCatalog && identifier && named == null && !sequenceAttempt);
    const source = named != null ? named : token;
    const body = stripPrefix(source);
    return {
      raw: token,
      empty: !declaredContent(body),
      text: body,
      rna: toRna(body),
      ref: named != null ? token : '',
      missingRef: missingRef,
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

  function nameTokens(raw) {
    const folded = String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/α/g, 'a')
      .replace(/β/g, 'b');
    return folded.split(/[^a-z0-9]+/).filter(Boolean);
  }

  function hasToken(tokens, name) {
    for (let i = 0; i < tokens.length; i += 1) {
      if (tokens[i] === name) return true;
    }
    return false;
  }

  function hasAny(tokens, names) {
    for (let i = 0; i < names.length; i += 1) {
      if (hasToken(tokens, names[i])) return true;
    }
    return false;
  }

  function hostKind(raw) {
    const tokens = nameTokens(raw);
    if (!tokens.length) return '';
    const eukaryotic = [
      'cerevisiae', 'scerevisiae', 'saccharomyces', 'pastoris', 'komagataella', 'pombe', 'yeast', 'yeasts',
      'human', 'humans', 'humano', 'hek', 'cho', 'hela', 'hek293', 'hek293t',
      'mammal', 'mammalian', 'mouse', 'mice', 'arabidopsis', 'nicotiana',
      'eukaryote', 'eukaryotic', 'eucariota', 'eucariotas', 'sce',
    ];
    if (hasAny(tokens, eukaryotic) || /^hek\d+/.test(tokens.join(''))) {
      if (hasToken(tokens, 'hek') || tokens.some(function (token) { return /^hek\d+[a-z0-9]*$/.test(token); })) return 'eukaryote';
      if (hasAny(tokens, eukaryotic)) return 'eukaryote';
    }
    if (tokens.some(function (token) { return /^hek\d+[a-z0-9]*$/.test(token); })) return 'eukaryote';
    if (hasAny(tokens, ['cho', 'chok1', 'hela', 'jurkat'])) return 'eukaryote';
    const bacterial = [
      'escherichia', 'ecoli', 'k12', 'bl21', 'dh5a', 'dh5alpha', 'mg1655',
      'bacteria', 'bacterial', 'bacterium', 'subtilis', 'putida',
    ];
    if (hasAny(tokens, bacterial)) return 'bacteria';
    if (hasToken(tokens, 'e') && hasToken(tokens, 'coli')) return 'bacteria';
    if (hasToken(tokens, 's') && hasToken(tokens, 'cerevisiae')) return 'eukaryote';
    return 'other';
  }

  function isEcoliHost(raw) {
    const tokens = nameTokens(raw);
    if (!tokens.length) return false;
    if (hasAny(tokens, ['escherichia', 'ecoli', 'k12', 'bl21', 'dh5a', 'dh5alpha', 'mg1655', 'top10', 'dh10b', 'jm109'])) return true;
    if (hasToken(tokens, 'e') && hasToken(tokens, 'coli')) return true;
    return false;
  }

  function classifyPairTokens(tokens) {
    if (!tokens.length) return '';
    const pyl = hasAny(tokens, [
      'pyl', 'pylrs', 'pyls', 'pylt', 'pyltRNA'.toLowerCase(), 'trnapyl',
      'methanosarcina', 'mazei', 'barkeri', 'acetivorans', 'mm pylrs'.replace(' ', ''),
      'mbpylrs', 'mmpylrs',
    ]) || tokens.some(function (token) {
      return token === 'pylrs' || token.indexOf('pyl') === 0 && token.length <= 8 && /pyl/.test(token) && token !== 'pylori';
    });
    const mj = hasAny(tokens, [
      'mj', 'mjtyr', 'mjtyrs', 'mjtyrrs', 'mjtrna', 'methanocaldococcus', 'jannaschii',
    ]);
    const ecoliTyr = !mj && !pyl && (
      hasAny(tokens, ['ecolityr', 'ecolityrs', 'ecolityrrs', 'ectyr', 'ectyrs', 'ectyrrs'])
      || ((hasToken(tokens, 'ecoli') || (hasToken(tokens, 'e') && hasToken(tokens, 'coli')))
        && hasAny(tokens, ['tyr', 'tyrs', 'tyrrs', 'tyrosine', 'tyrosyl']))
    );
    if (pyl && !mj && !ecoliTyr) return 'pyl';
    if (mj && !pyl && !ecoliTyr) return 'mj';
    if (ecoliTyr && !mj && !pyl) return 'ecoliTyr';
    if ((pyl && mj) || (pyl && ecoliTyr) || (mj && ecoliTyr)) return 'mixed';
    return 'unknown';
  }

  function classifyPair(raw) {
    return classifyPairTokens(nameTokens(raw));
  }

  function parseBool(raw) {
    const token = String(raw || '').trim().toLowerCase();
    if (token === 'true' || token === 'yes' || token === '1' || token === 'deleted' || token === 'si' || token === 'sí') {
      return { ok: true, value: true, raw: raw };
    }
    if (token === 'false' || token === 'no' || token === '0' || token === 'present') {
      return { ok: true, value: false, raw: raw };
    }
    return { ok: false, value: null, raw: raw };
  }

  function parsePositiveInt(raw) {
    const text = String(raw || '').trim();
    if (!/^[0-9]+$/.test(text)) return { ok: false, raw: text };
    const value = Number(text);
    if (!isFinite(value) || value < 1) return { ok: false, raw: text };
    return { ok: true, value: value, raw: text };
  }

  function parseIntList(raw) {
    const text = String(raw || '').trim();
    if (!text) return { ok: true, values: [], bad: [] };
    const parts = text.split(/[,;\s]+/).filter(Boolean);
    const values = [];
    const bad = [];
    parts.forEach(function (part) {
      const parsed = parsePositiveInt(part);
      if (!parsed.ok) bad.push(part);
      else values.push(parsed.value);
    });
    return { ok: bad.length === 0, values: values, bad: bad };
  }

  function normalizeCodon(raw) {
    return toRna(raw).replace(/[^A-Z]/g, '');
  }

  function parseAssignments(design) {
    const list = [];
    function add(codonRaw, ncaaRaw) {
      const codon = normalizeCodon(codonRaw);
      const ncaa = String(ncaaRaw || '').trim();
      if (!codon && !ncaa) return;
      list.push({ codon: codon, ncaa: ncaa, codonRaw: String(codonRaw || '').trim() });
    }
    if (design.reassignedCodon) add(design.reassignedCodon.text, design.ncaa ? design.ncaa.text : '');
    design.assignmentLines.forEach(function (line) {
      const text = String(line || '').trim();
      const split = text.split(/[:=]/);
      if (split.length >= 2) add(split[0], split.slice(1).join(':'));
      else add(text, design.ncaa ? design.ncaa.text : '');
    });
    if (design.assignments) {
      String(design.assignments.text || '').split(/[,;]+/).forEach(function (part) {
        const text = part.trim();
        if (!text) return;
        const split = text.split(/[:=]/);
        if (split.length >= 2) add(split[0], split.slice(1).join(':'));
        else add(text, '');
      });
    }
    return list;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(genetic_code_expansion|amber_suppression|ncaa_incorporation)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        cds: null,
        reassignedCodon: null,
        pair: null,
        aars: null,
        trna: null,
        ncaa: null,
        assignments: null,
        assignmentLines: [],
        host: null,
        rf1: null,
        terminalStop: null,
        quadSites: null,
        quadCodon: null,
        junctions: null,
      };
      let opened = false;
      fields.forEach(function (field) {
        const resolved = resolveValue(field.raw, catalog, !!SEQ_RESOLVE_KEYS[field.key]);
        if (resolved.empty) return;
        if (OPEN_KEYS[field.key]) opened = true;
        if (CDS_KEYS[field.key] && !design.cds) design.cds = resolved;
        else if (CODON_KEYS[field.key] && !design.reassignedCodon) design.reassignedCodon = resolved;
        else if (PAIR_KEYS[field.key] && !design.pair) design.pair = resolved;
        else if (AARS_KEYS[field.key] && !design.aars) design.aars = resolved;
        else if (field.key === 'trna' && !design.trna) design.trna = resolved;
        else if (NCAA_KEYS[field.key] && !design.ncaa) design.ncaa = resolved;
        else if (field.key === 'assignments' && !design.assignments) design.assignments = resolved;
        else if (field.key === 'assignment') design.assignmentLines.push(resolved.text);
        else if (HOST_KEYS[field.key] && !design.host) design.host = resolved;
        else if (RF1_KEYS[field.key] && !design.rf1) design.rf1 = resolved;
        else if (STOP_KEYS[field.key] && !design.terminalStop) design.terminalStop = resolved;
        else if (QUAD_SITE_KEYS[field.key] && !design.quadSites) design.quadSites = resolved;
        else if (QUAD_CODON_KEYS[field.key] && !design.quadCodon) design.quadCodon = resolved;
        else if (JUNCTION_KEYS[field.key] && !design.junctions) design.junctions = resolved;
      });
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function walkCds(rna, quadStarts) {
    const starts = {};
    (quadStarts || []).forEach(function (pos) { starts[pos] = true; });
    const codons = [];
    let i = 0;
    let truncated = false;
    while (i < rna.length) {
      const size = starts[i] ? 4 : 3;
      if (i + size > rna.length) {
        truncated = true;
        break;
      }
      codons.push({ start: i, size: size, codon: rna.slice(i, i + size) });
      i += size;
    }
    return { codons: codons, consumed: i, truncated: truncated };
  }

  function otherStops(codon) {
    return ['UAA', 'UAG', 'UGA'].filter(function (item) { return item !== codon; }).join(' o ');
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const host = design.host ? hostKind(design.host.text) : '';
    const cdsRaw = design.cds ? design.cds.text : '';
    const cdsRna = design.cds ? design.cds.rna : '';
    const assignments = parseAssignments(design);
    const uniqueCodons = [];
    assignments.forEach(function (item) {
      if (item.codon && uniqueCodons.indexOf(item.codon) < 0) uniqueCodons.push(item.codon);
    });

    if (design.cds && design.cds.missingRef) {
      out.push(diagnostic(
        'E-GCE-REF',
        'error',
        'E-GCE-REF: el CDS del ' + where + ' nombra «' + design.cds.raw
          + '», y esa secuencia no existe en el archivo. No se lee como secuencia. ' + LIMIT,
        line,
        { ref: design.cds.raw },
      ));
    } else if (design.cds) {
      const bad = invalidLetters(cdsRaw);
      if (bad.length) {
        out.push(diagnostic(
          'E-GCE-CHARS',
          'error',
          'E-GCE-CHARS: el CDS del ' + where + ' declara un carácter fuera de A/C/G/U/T ('
            + bad.join(', ') + '). T y U se tratan como equivalentes. ' + LIMIT,
          line,
          { chars: bad },
        ));
      }
    }

    assignments.forEach(function (item) {
      const raw = item.codonRaw || item.codon;
      const compact = toRna(raw);
      if (!compact) return;
      if (!/^[ACGU]+$/.test(compact) || (compact.length !== 3 && compact.length !== 4)) {
        out.push(diagnostic(
          'E-GCE-CODON',
          'error',
          'E-GCE-CODON: el codón reasignado del ' + where + ' («' + raw
            + '») no es un triplete ni un cuádruple de A/C/G/U/T. T y U se aceptan por igual. ' + LIMIT,
          line,
          { codon: raw },
        ));
      }
    });

    if (design.quadCodon) {
      const quad = normalizeCodon(design.quadCodon.text);
      if (quad.length !== 4 || !/^[ACGU]{4}$/.test(quad)) {
        out.push(diagnostic(
          'E-GCE-QUAD',
          'error',
          'E-GCE-QUAD: el codón cuádruple del ' + where + ' («' + design.quadCodon.text
            + '») debe tener 4 nt de A/C/G/U/T. ' + LIMIT,
          line,
        ));
      }
    }

    const codon0 = uniqueCodons[0] || (design.quadCodon ? normalizeCodon(design.quadCodon.text) : '');
    const isQuadCodon = codon0.length === 4 || !!(design.quadSites || design.quadCodon);

    let quadPositions = [];
    if (design.quadSites) {
      const parsed = parseIntList(design.quadSites.text);
      parsed.bad.forEach(function (raw) {
        out.push(diagnostic(
          'W-GCE-NUM',
          'warning',
          'W-GCE-NUM: quadruplet_sites del ' + where + ' («' + raw
            + '») no es un entero positivo. Un negativo, un decimal o un texto no se reinterpreta. ' + LIMIT,
          line,
          { value: raw },
        ));
      });
      parsed.values.forEach(function (value) {
        if (cdsRna && (value < 1 || value > cdsRna.length)) {
          out.push(diagnostic(
            'W-GCE-NUM',
            'warning',
            'W-GCE-NUM: quadruplet_sites del ' + where + ' («' + value
              + '») queda fuera del CDS. No se reinterpreta. ' + LIMIT,
            line,
            { value: String(value) },
          ));
        } else {
          quadPositions.push(value);
        }
      });
    }

    let junctionPositions = [];
    if (design.junctions) {
      const parsed = parseIntList(design.junctions.text);
      parsed.bad.forEach(function (raw) {
        out.push(diagnostic(
          'W-GCE-NUM',
          'warning',
          'W-GCE-NUM: exon_junctions del ' + where + ' («' + raw
            + '») no es un entero positivo. Un negativo, un decimal o un texto no se reinterpreta. ' + LIMIT,
          line,
          { value: raw },
        ));
      });
      parsed.values.forEach(function (value) {
        if (cdsRna && (value < 1 || value > cdsRna.length)) {
          out.push(diagnostic(
            'W-GCE-NUM',
            'warning',
            'W-GCE-NUM: exon_junctions del ' + where + ' («' + value
              + '») queda fuera del CDS. No se reinterpreta. ' + LIMIT,
            line,
            { value: String(value) },
          ));
        } else {
          junctionPositions.push(value);
        }
      });
    }

    if (design.rf1) {
      const parsed = parseBool(design.rf1.text);
      if (!parsed.ok) {
        out.push(diagnostic(
          'W-GCE-NUM',
          'warning',
          'W-GCE-NUM: rf1_deleted del ' + where + ' («' + design.rf1.text
            + '») no es un sí/no reconocible. No se reinterpreta. ' + LIMIT,
          line,
        ));
      }
    }

    const quadStarts = quadPositions.map(function (pos) { return pos - 1; }).sort(function (a, b) { return a - b; });
    if (cdsRna && !invalidLetters(cdsRaw).length) {
      if (!isQuadCodon && cdsRna.length % 3 !== 0) {
        out.push(diagnostic(
          'E-GCE-LEN',
          'error',
          'E-GCE-LEN: el CDS del ' + where + ' mide ' + cdsRna.length
            + ' nt y no es múltiplo de 3. ' + LIMIT,
          line,
        ));
      }
      if (isQuadCodon) {
        const expected = cdsRna.length - quadStarts.length;
        if (quadStarts.length && expected % 3 !== 0) {
          out.push(diagnostic(
            'E-GCE-LEN',
            'error',
            'E-GCE-LEN: el CDS del ' + where + ' mide ' + cdsRna.length
              + ' nt; tras restar 1 nt por cada sitio cuádruple (' + quadStarts.length
              + ') la longitud debe ser múltiplo de 3. ' + LIMIT,
            line,
          ));
        }
        if (codon0.length === 4 && quadStarts.length === 0 && design.quadSites) {
          /* sites failed numeric parse */
        }
        if ((design.quadSites || codon0.length === 4) && codon0 && codon0.length !== 4 && design.quadSites
          && !out.some(function (item) { return item.code === 'E-GCE-QUAD'; })) {
          out.push(diagnostic(
            'E-GCE-QUAD',
            'error',
            'E-GCE-QUAD: hay sitios cuádruples en el ' + where
              + ' y el codón reasignado no tiene 4 nt. ' + LIMIT,
            line,
          ));
        }
      }
    }

    if (cdsRna && quadStarts.length) {
      for (let i = 0; i < quadStarts.length; i += 1) {
        if (i > 0 && quadStarts[i] < quadStarts[i - 1] + 4) {
          out.push(diagnostic(
            'E-GCE-QUAD',
            'error',
            'E-GCE-QUAD: los sitios cuádruples del ' + where + ' se solapan. ' + LIMIT,
            line,
          ));
          break;
        }
      }
      const walked = walkCds(cdsRna, []);
      const landed = {};
      let cursor = 0;
      const ordered = quadStarts.slice();
      let shiftOk = true;
      while (cursor < cdsRna.length) {
        if (ordered.indexOf(cursor) >= 0) {
          landed[cursor] = true;
          cursor += 4;
        } else {
          cursor += 3;
        }
      }
      ordered.forEach(function (start) {
        if (!landed[start]) shiftOk = false;
      });
      if (!shiftOk) {
        out.push(diagnostic(
          'E-GCE-QUAD',
          'error',
          'E-GCE-QUAD: un sitio cuádruple del ' + where
            + ' no está en marco tras el desplazamiento acumulado de los sitios anteriores. ' + LIMIT,
          line,
        ));
      }
      void walked;
    }

    const walked = cdsRna ? walkCds(cdsRna, isQuadCodon ? quadStarts : []) : { codons: [], truncated: false, consumed: 0 };
    if (cdsRna && isQuadCodon && walked.truncated) {
      if (!out.some(function (item) { return item.code === 'E-GCE-LEN'; })) {
        out.push(diagnostic(
          'E-GCE-LEN',
          'error',
          'E-GCE-LEN: el CDS del ' + where + ' no se recorre entero con los sitios cuádruples declarados. ' + LIMIT,
          line,
        ));
      }
    }

    const last = walked.codons.length ? walked.codons[walked.codons.length - 1] : null;
    const lastCodon = last ? last.codon : '';
    const declaredStop = design.terminalStop ? normalizeCodon(design.terminalStop.text) : '';
    const terminal = declaredStop || (STOPS[lastCodon] ? lastCodon : '');

    uniqueCodons.forEach(function (codon) {
      if (codon.length === 3 && !STOPS[codon] && /^[ACGU]{3}$/.test(codon)) {
        out.push(diagnostic(
          'W-GCE-SENSE',
          'warning',
          'W-GCE-SENSE: el codón ' + codon + ' del ' + where
            + ' es un triplete de sentido. Reasignarlo requiere un huésped recodificado que haya liberado ese codón. ' + LIMIT,
          line,
          { codon: codon },
        ));
      }
    });

    if (cdsRna && uniqueCodons.length && design.cds && !design.cds.missingRef && !invalidLetters(cdsRaw).length && !walked.truncated) {
      uniqueCodons.forEach(function (codon) {
        if (codon.length !== 3 && codon.length !== 4) return;
        let sites = 0;
        walked.codons.forEach(function (item, index) {
          const isLast = index === walked.codons.length - 1;
          if (item.codon === codon && !(isLast && STOPS[item.codon] && codon.length === 3)) sites += 1;
        });
        if (sites === 0) {
          out.push(diagnostic(
            'W-GCE-SITE',
            'warning',
            'W-GCE-SITE: el CDS del ' + where + ' tiene 0 sitios en marco del codón '
              + codon + ', sin contar el stop terminal. ' + LIMIT,
            line,
            { codon: codon, sites: 0 },
          ));
        }
      });
    }

    uniqueCodons.forEach(function (codon) {
      if (!codon) return;
      const lastIsStop = !!(last && last.size === 3 && STOPS[lastCodon]);
      const lastMatches = lastIsStop && lastCodon === codon;
      const declaredMatches = declaredStop && declaredStop === codon;
      if (lastMatches || declaredMatches) {
        out.push(diagnostic(
          'E-GCE-STOP',
          'error',
          'E-GCE-STOP: el stop terminal del ' + where + ' coincide con el codón reasignado '
            + codon + '. Eso produce traspaso y extensión C-terminal. Use otro stop ('
            + otherStops(codon.length === 3 ? codon : 'UAG') + '). ' + LIMIT,
          line,
          { codon: codon },
        ));
      }
    });

    if (cdsRna && design.cds && !design.cds.missingRef && !terminal && !walked.truncated && !invalidLetters(cdsRaw).length) {
      out.push(diagnostic(
        'W-GCE-TERM',
        'warning',
        'W-GCE-TERM: el CDS del ' + where + ' no termina en un stop y no se declara terminal_stop. ' + LIMIT,
        line,
      ));
    }

    const rf1 = design.rf1 ? parseBool(design.rf1.text) : { ok: true, value: false };
    if (host === 'bacteria') {
      uniqueCodons.forEach(function (codon) {
        if (codon === 'UAA') {
          out.push(diagnostic(
            'W-GCE-RF',
            'warning',
            'W-GCE-RF: el codón UAA del ' + where
              + ' lo reconocen RF1 y RF2. La supresión ocre existe, así que no es un error. '
              + SCOLNICK + ' ' + LIMIT,
            line,
          ));
        } else if (codon === 'UGA') {
          out.push(diagnostic(
            'W-GCE-RF',
            'warning',
            'W-GCE-RF: el codón UGA del ' + where
              + ' compite con RF2 y puede leerse por traspaso como Trp o Sec. '
              + SCOLNICK + ' ' + LIMIT,
            line,
          ));
        } else if (codon === 'UAG' && !(rf1.ok && rf1.value)) {
          out.push(diagnostic(
            'I-GCE-RF1',
            'info',
            'I-GCE-RF1: el codón UAG del ' + where
              + ' compite con RF1. La supresión de ámbar con RF1 activo es práctica habitual. '
              + SCOLNICK + ' ' + LIMIT,
            line,
          ));
        }
      });
    } else if (host === 'eukaryote' && uniqueCodons.some(function (codon) { return !!STOPS[codon]; })) {
      out.push(diagnostic(
        'I-GCE-ERF',
        'info',
        'I-GCE-ERF: en un huésped eucariota el ' + where
          + ' no usa la lógica RF1/RF2. eRF1 reconoce los tres stops. ' + LIMIT,
        line,
      ));
    }

    const pairRaw = design.pair ? design.pair.text : '';
    const aarsRaw = design.aars ? design.aars.text : '';
    const trnaRaw = design.trna ? design.trna.text : '';
    if ((aarsRaw && !trnaRaw && !pairRaw) || (trnaRaw && !aarsRaw && !pairRaw)) {
      out.push(diagnostic(
        'W-GCE-PAIR',
        'warning',
        'W-GCE-PAIR: el ' + where + ' declara solo '
          + (aarsRaw ? 'aars' : 'trna') + '. Hace falta el par aaRS/tRNA completo. ' + LIMIT,
        line,
      ));
    }
    const aarsClass = aarsRaw ? classifyPair(aarsRaw) : '';
    const trnaClass = trnaRaw ? classifyPair(trnaRaw) : '';
    if (aarsClass && trnaClass && aarsClass !== 'unknown' && trnaClass !== 'unknown' && aarsClass !== trnaClass) {
      out.push(diagnostic(
        'E-GCE-PAIR',
        'error',
        'E-GCE-PAIR: aars y trna del ' + where + ' pertenecen a pares conocidos distintos ('
          + aarsClass + ' frente a ' + trnaClass + '). ' + LIMIT,
        line,
      ));
    }
    const pairClass = pairRaw ? classifyPair(pairRaw) : (aarsClass && aarsClass !== 'unknown' ? aarsClass : trnaClass);
    if (pairRaw || aarsRaw || trnaRaw) {
      if (pairClass === 'mixed') {
        out.push(diagnostic(
          'W-GCE-PAIR',
          'warning',
          'W-GCE-PAIR: el par del ' + where + ' mezcla nombres de pares conocidos distintos. No se evalúa como un par coherente. ' + LIMIT,
          line,
        ));
      } else if (!pairClass || pairClass === 'unknown') {
        out.push(diagnostic(
          'I-GCE-PAIR',
          'info',
          'I-GCE-PAIR: el par ortogonal del ' + where + ' no se reconoce; la ortogonalidad par↔huésped no se evalúa. ' + LIMIT,
          line,
        ));
      } else if (!design.host) {
        /* no host: skip host mismatch */
      } else if (host === 'other' || host === '') {
        out.push(diagnostic(
          'I-GCE-PAIR',
          'info',
          'I-GCE-PAIR: el huésped del ' + where + ' no se clasifica; la ortogonalidad par↔huésped no se evalúa. ' + LIMIT,
          line,
        ));
      } else if (pairClass === 'mj' && host === 'eukaryote') {
        out.push(diagnostic(
          'E-GCE-HOST',
          'error',
          'E-GCE-HOST: el par Mj-TyrRS/tRNA de Methanocaldococcus jannaschii del ' + where
            + ' no es ortogonal en eucariotas. ' + WANG + ' ' + CHIN + ' ' + LIMIT,
          line,
        ));
      } else if (pairClass === 'ecoliTyr' && isEcoliHost(design.host.text)) {
        out.push(diagnostic(
          'E-GCE-HOST',
          'error',
          'E-GCE-HOST: el par E.coli-TyrRS/tRNA del ' + where
            + ' no es ortogonal en E. coli. ' + CHIN + ' ' + LIMIT,
          line,
        ));
      } else if (host === 'bacteria' && !isEcoliHost(design.host.text)) {
        out.push(diagnostic(
          'W-GCE-HOST',
          'warning',
          'W-GCE-HOST: el par del ' + where + ' está documentado para E. coli o eucariotas, no para esta otra bacteria. No se da por válido sin ese matiz. ' + LIMIT,
          line,
        ));
      }
    }

    const byCodon = {};
    assignments.forEach(function (item) {
      if (!item.codon || !item.ncaa) return;
      if (!byCodon[item.codon]) byCodon[item.codon] = [];
      const folded = item.ncaa.toLowerCase();
      if (!byCodon[item.codon].some(function (name) { return name.toLowerCase() === folded; })) {
        byCodon[item.codon].push(item.ncaa);
      }
    });
    Object.keys(byCodon).forEach(function (codon) {
      if (byCodon[codon].length > 1) {
        out.push(diagnostic(
          'E-GCE-NCAA',
          'error',
          'E-GCE-NCAA: el codón ' + codon + ' del ' + where
            + ' tiene dos ncAA distintos (' + byCodon[codon].join(', ') + '). ' + LIMIT,
          line,
        ));
      }
    });
    const ncaaNames = [];
    assignments.forEach(function (item) {
      if (item.ncaa && !ncaaNames.some(function (name) { return name.toLowerCase() === item.ncaa.toLowerCase(); })) {
        ncaaNames.push(item.ncaa);
      }
    });
    if (ncaaNames.length > 1 && uniqueCodons.length > 1) {
      out.push(diagnostic(
        'I-GCE-MULTI',
        'info',
        'I-GCE-MULTI: el ' + where + ' asigna varios ncAA a codones distintos. Hacen falta pares aaRS/tRNA mutuamente ortogonales. ' + LIMIT,
        line,
      ));
    }

    if (isQuadCodon && (quadStarts.length || codon0.length === 4)) {
      out.push(diagnostic(
        'I-GCE-QUAD',
        'info',
        'I-GCE-QUAD: los codones cuádruples del ' + where
          + ' suelen requerir un ribosoma ortogonal. ' + NEUMANN + ' ' + LIMIT,
        line,
      ));
    }

    if (host === 'eukaryote' && junctionPositions.length && cdsRna && uniqueCodons.length) {
      uniqueCodons.forEach(function (codon) {
        if (!STOPS[codon]) return;
        walked.codons.forEach(function (item, index) {
          const isLast = index === walked.codons.length - 1;
          if (isLast || item.codon !== codon) return;
          const stopEnd = item.start + item.size;
          junctionPositions.forEach(function (junction) {
            const distance = junction - stopEnd;
            if (distance > NMD_NT) {
              out.push(diagnostic(
                'I-GCE-NMD',
                'info',
                'I-GCE-NMD: el stop reasignado ' + codon + ' del ' + where
                  + ' queda más de ~50-55 nt aguas arriba de una unión de exón declarada. '
                  + NAGY + ' ' + LIMIT,
                line,
              ));
            }
          });
        });
      });
    }

    const blocking = out.filter(function (item) { return item.severity === 'error' || item.severity === 'warning'; });
    if (!blocking.length) {
      out.push(diagnostic(
        'I-GCE',
        'info',
        'I-GCE: la expansión del código genético del ' + where
          + ' pasa las comprobaciones locales de declaración. '
          + LIMIT + ' ' + WANG + ' ' + CHIN,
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

  function hasDeclaredGeneticCodeExpansion(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredGeneticCodeExpansion: hasDeclaredGeneticCodeExpansion,
    toRna: toRna,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    WANG: WANG,
    CHIN: CHIN,
  };
});
