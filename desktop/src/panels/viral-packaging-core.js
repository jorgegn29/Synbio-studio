/* Auditoría local de capacidad de empaquetado de vectores virales
   y de la integridad de los elementos cis (ssAAV, scAAV, lentivirus,
   retrovirus). Un casete demasiado largo no cabe en la cápside; uno
   demasiado corto en ssAAV empaqueta mal si no hay stuffer; un
   esqueleto menor que el genoma AAV puede cruzarse al virión. En
   lentivirus y retrovirus, una poliadenilación interna en sentido
   directo trunca el ARN genómico, un casete invertido puede formar
   dsRNA antisentido, un donante de splicing críptico o un intrón
   directo recorta el genoma, y las repeticiones directas favorecen
   la recombinación. Las cepas RecA+ y 37 °C desestabilizan ITR/LTR.
   Este módulo audita el bloque viral, viral_vector, aav, scaav,
   lentivirus o retrovirus. No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o
   sin él:
   - tipo: `type:`, `vector:`, `system:`, `genome:`, `class:`
   - tamaño: `payload_bp:`, `insert_bp:`, `size_bp:`, `payload:`,
     `insert:`, `size:`
   - secuencia: `sequence:`, `cassette:`, `genome_seq:`, `dna:`,
     `insert_seq:`, `payload_seq:`
   - esqueleto: `backbone_bp:`, `backbone_size:`, `backbone:`
   - relleno: `stuffer:`, `filler:`
   - elementos: `elements:`, `cis:`, `features:`, `promoters:`,
     `linkers:`
   - orientación: `orientation:`, `strand:`, `direction:`
   - clonación: `cloning_strain:`, `strain:`, `host:`,
     `cloning_temp:`, `temp:`
   - intrón: `intron:`, `introns:`
   - WPRE: `wpre:`
   Una línea suelta, un `gene`, un `circuit` o un
   `sequence nombre = "..."` de archivo no abren la regla. Los
   comentarios se anulan primero. La llave `{` puede ir en la
   línea siguiente, con una línea en blanco o un comentario de
   línea o de bloque entre el encabezado y la llave. Un valor
   puede ir entre comillas o desnudo, con prefijo `dna:` o `rna:`,
   o puede nombrar un `sequence nombre = "..."` del mismo archivo.
   El catálogo se resuelve PRIMERO; después, un valor vacío o solo
   con separadores (`"+"`, `","`, `"|"`, espacios) no abre la
   regla. Hace falta al menos un tamaño, una secuencia, un tipo,
   un elemento cis, un stuffer, un esqueleto, una cepa de
   clonación o una temperatura con contenido. Los nombres de cepa
   se pliegan con normalize('NFD') para aceptar `DH5α`, `Stbl3`,
   `NEB Stable`, `SURE`, `TOP10` y `XL1-Blue`. El clasificador usa
   tokens y regex, nunca igualdad exacta de la cadena entera.

   Límites de empaquetado que este archivo declara, en pares de
   bases, comparando el valor REDONDEADO:
   - ssAAV: aviso si > 4700 bp, error si > 5000 bp, aviso si
     < 2500 bp sin stuffer. 4700, 5000 y 2500 no cruzan el corte.
   - scAAV: aviso si > 2300 bp, error si > 2500 bp.
   - lentivirus / retrovirus: aviso si > 8500 bp, error si
     > 9500 bp.
   - esqueleto AAV < 4700 bp: aviso informativo de
     empaquetamiento cruzado.

   Literatura primaria:
   - Dong JY, Fan PD, Frizzell RA. 1996. Hum. Gene Ther.
     7(17):2101-2112. doi:10.1089/hum.1996.7.17-2101. El AAV
     empaqueta con eficiencia un genoma de hasta ~4,7-5,0 kb;
     por encima, el título cae y el genoma se trunca.
   - Wu Z, Yang H, Colosi P. 2010. Mol. Ther. 18(1):80-86.
     PMID:19904234. El scAAV tiene la mitad de capacidad (~2,3-
     2,5 kb) porque el casete es autocomplementario.
   - Kumar M, Keller B, Makalou N, Sutton RE. 2001. Hum. Gene
     Ther. 12(15):1893-1905. doi:10.1089/104303401753153947. El
     título lentiviral cae al crecer el inserto; ~8,5-9,5 kb es
     el techo práctico del casete LTR-LTR.
   - Sweeney NP, Vink CA. 2021. Mol. Ther. Methods Clin. Dev.
     21:583-593. PMC8141603. Poliadenilación interna, splicing
     críptico y elementos cis (psi, RRE, cPPT, WPRE) del
     lentivirus.
   - Revisión 2024/2025 sobre estabilidad de ITR/LTR en
     propagación bacteriana. PMC11320455. Cepas RecA− (Stbl3,
     Stbl2, NEB Stable, SURE) y 30 °C frente a DH5α / TOP10 /
     XL1-Blue / BL21 / JM109 a 37 °C.
   - Cells 2026. doi:10.3390/cells15242292. Integridad de
     elementos cis y capacidad de empaquetado en vectores
     virales de terapia génica.

   Heurísticas que este archivo declara:
   - Motivos de poliadenilación AATAAA / ATTAAA (y AAUAAA /
     AUUAAA) en la secuencia del casete.
   - Donante de splicing canónico fuerte `[CA]AGGT[AG]AGT`.
   - Repetición directa exacta de ≥ 45 bp dentro del casete.
   - ITR duplicado en la lista cis no avisa: el AAV
     lleva dos ITR de flanco. EF1a, U6 o P2A duplicados sí.
   - Sin predicción de título viral, sin modelado 3D de la
     cápside y sin validación en laboratorio húmedo.

   Diagnósticos:
   - E-VIR-HARD-LIMIT: el casete supera el techo duro del vector.
   - W-VIR-OVERPACK: el casete supera el aviso de capacidad.
   - W-VIR-UNDERPACK: ssAAV por debajo de 2,5 kb sin stuffer.
   - I-VIR-BACKBONE-CROSSPACK: esqueleto AAV menor que 4,7 kb.
   - E-VIR-INTERNAL-POLYA: poli(A) interna en sentido directo.
   - W-VIR-ANTISENSE-DSRNA: casete lentiviral/retroviral invertido.
   - W-VIR-CRYPTIC-SPLICE: donante críptico en lentivirus.
   - W-VIR-LENTI-INTRON: intrón declarado en sentido directo.
   - W-VIR-REPEAT-RECOMB: elemento duplicado o repetición ≥ 45 bp.
   - W-VIR-CLONING-STRAIN: cepa RecA+ para ITR/LTR.
   - W-VIR-CLONING-TEMP: temperatura de clonación ≥ 37 °C.
   - W-VIR-MISSING-CIS: falta ITR (AAV) o psi/RRE/cPPT/WPRE
     (lentivirus), o WPRE invertido.
   - W-VIR-CHARS: carácter fuera del alfabeto nucleotídico.
   - I-VIR: resumen cuando el bloque viral pasa sin avisos ni
     errores.

   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`).

   Límites: heurística local sobre la secuencia y los metadatos
   declarados; no predice título viral, no modela la cápside en
   3D y no valida en laboratorio húmedo. Sin red. No reescribe
   la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioViralPack = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SSAAV_WARN = 4700;
  const SSAAV_HARD = 5000;
  const SSAAV_UNDER = 2500;
  const SCAAV_WARN = 2300;
  const SCAAV_HARD = 2500;
  const LENTI_WARN = 8500;
  const LENTI_HARD = 9500;
  const BACKBONE_MIN = 4700;
  const REPEAT_MIN = 45;
  const TEMP_WARN = 37;

  const DONG = 'Dong JY, Fan PD, Frizzell RA. 1996. Hum. Gene Ther. 7(17):2101-2112. doi:10.1089/hum.1996.7.17-2101: el AAV empaqueta con eficiencia hasta ~4,7-5,0 kb; por encima, el título cae y el genoma se trunca.';
  const WU = 'Wu Z, Yang H, Colosi P. 2010. Mol. Ther. 18(1):80-86. PMID:19904234: el scAAV tiene ~2,3-2,5 kb de capacidad porque el casete es autocomplementario.';
  const KUMAR = 'Kumar M, Keller B, Makalou N, Sutton RE. 2001. Hum. Gene Ther. 12(15):1893-1905. doi:10.1089/104303401753153947: el título lentiviral cae al crecer el inserto; ~8,5-9,5 kb es el techo práctico LTR-LTR.';
  const SWEENEY = 'Sweeney NP, Vink CA. 2021. Mol. Ther. Methods Clin. Dev. 21:583-593. PMC8141603: poliadenilación interna, splicing críptico y elementos cis (psi, RRE, cPPT, WPRE) del lentivirus.';
  const PMC_ITR = 'Revisión 2024/2025, PMC11320455: las ITR/LTR se propagan mejor en cepas RecA− (Stbl3, Stbl2, NEB Stable, SURE) a 30 °C que en DH5α, TOP10, XL1-Blue, BL21 o JM109 a 37 °C.';
  const CELLS = 'Cells 2026. doi:10.3390/cells15242292: integridad cis y capacidad de empaquetado en vectores virales de terapia génica.';
  const LIMIT = 'Heurística local sobre la secuencia y los metadatos declarados; no predice título viral, no modela la cápside en 3D y no valida en laboratorio húmedo. Sin red. No reescribe la secuencia.';

  const CITE = {
    dong: DONG,
    wu: WU,
    kumar: KUMAR,
    sweeney: SWEENEY,
    pmcItr: PMC_ITR,
    cells: CELLS,
    limit: LIMIT,
  };

  const TYPE_KEYS = { type: true, vector: true, system: true, genome: true, class: true };
  const SIZE_KEYS = {
    payload_bp: true, insert_bp: true, size_bp: true,
    payload: true, insert: true, size: true,
  };
  const SEQ_KEYS = {
    sequence: true, cassette: true, genome_seq: true, dna: true,
    insert_seq: true, payload_seq: true,
  };
  const BACKBONE_KEYS = { backbone_bp: true, backbone_size: true, backbone: true };
  const STUFFER_KEYS = { stuffer: true, filler: true };
  const ELEM_KEYS = { elements: true, cis: true, features: true, promoters: true, linkers: true };
  const ORIENT_KEYS = { orientation: true, strand: true, direction: true };
  const STRAIN_KEYS = { cloning_strain: true, strain: true, host: true };
  const TEMP_KEYS = { cloning_temp: true, temp: true };
  const INTRON_KEYS = { intron: true, introns: true };
  const WPRE_KEYS = { wpre: true };

  const FIELD_KEYS = {
    type: true, vector: true, system: true, genome: true, class: true,
    payload_bp: true, insert_bp: true, size_bp: true,
    payload: true, insert: true, size: true,
    sequence: true, cassette: true, genome_seq: true, dna: true,
    insert_seq: true, payload_seq: true,
    backbone_bp: true, backbone_size: true, backbone: true,
    stuffer: true, filler: true,
    elements: true, cis: true, features: true, promoters: true, linkers: true,
    orientation: true, strand: true, direction: true,
    cloning_strain: true, strain: true, host: true,
    cloning_temp: true, temp: true,
    intron: true, introns: true,
    wpre: true,
  };

  const OPEN_KEYS = {
    type: true, vector: true, system: true, genome: true, class: true,
    payload_bp: true, insert_bp: true, size_bp: true,
    payload: true, insert: true, size: true,
    sequence: true, cassette: true, genome_seq: true, dna: true,
    insert_seq: true, payload_seq: true,
    backbone_bp: true, backbone_size: true, backbone: true,
    stuffer: true, filler: true,
    elements: true, cis: true, features: true, promoters: true, linkers: true,
    cloning_strain: true, strain: true, host: true,
    cloning_temp: true, temp: true,
    intron: true, introns: true,
    wpre: true,
  };

  const POLYA_NAMES = /^(polya|poly_a|sv40pa|sv40_pa|bghpa|bgh_pa|hghpa|hgh_pa|spa|spa_pa)$/i;
  const SPLICE_DONOR = /[CA]AGGT[AG]AGT/g;
  const POLYA_MOTIF = /AA[TU]AAA|AT[TU]AAA/g;
  const FLANK_OK = { itr: true, ltr: true, '5itr': true, '3itr': true, '5ltr': true, '3ltr': true };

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

  function foldHost(token) {
    return String(token || '')
      .replace(/[αΑ]/g, 'a')
      .replace(/[−–—]/g, '-')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function blobOf(token) {
    return foldHost(token).toLowerCase().replace(/[()]/g, ' ').replace(/[._/-]+/g, ' ').replace(/\s+/g, ' ').trim();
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

  function declaredContent(raw) {
    return String(raw || '').replace(/[|+\s,;\-]+/g, '');
  }

  function compactSeq(raw) {
    return String(raw || '').replace(/[\s\-]+/g, '').toUpperCase();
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
      i = bareValueEnd(body, i);
      const raw = body.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      const local = body.slice(bareAt, i).indexOf(raw);
      fields.push({ key: key, raw: raw, offset: bareAt + (local < 0 ? 0 : local) });
    }
    return fields;
  }

  function stripPrefix(raw) {
    const compact = String(raw || '').trim();
    const pref = /^(dna|rna|protein|aa)\s*:\s*/i.exec(compact);
    if (!pref) return { prefix: '', body: compact };
    const kind = pref[1].toLowerCase();
    return { prefix: kind === 'aa' ? 'protein' : kind, body: compact.slice(pref[0].length).trim() };
  }

  function fileField(source, keys) {
    const re = new RegExp('(?:^|\\n)\\s*(?:' + keys + ')\\s*[:=]\\s*([^\\n]+)', 'i');
    const match = re.exec(source);
    if (!match) return '';
    return match[1].replace(/["']/g, '').trim();
  }

  function parseBp(raw) {
    const token = cleanToken(raw);
    if (!token) return null;
    const kb = /^([0-9]+(?:\.[0-9]+)?)\s*(kb|kbp)$/i.exec(token);
    if (kb) return Math.round(Number(kb[1]) * 1000);
    const bp = /^([0-9]+(?:\.[0-9]+)?)\s*(bp|b)?$/i.exec(token.replace(/,/g, ''));
    if (bp) return Math.round(Number(bp[1]));
    const embedded = /([0-9]+(?:\.[0-9]+)?)\s*(kb|kbp|bp)?/i.exec(token);
    if (!embedded) return null;
    const n = Number(embedded[1]);
    if (!isFinite(n)) return null;
    if (embedded[2] && /^kb/i.test(embedded[2])) return Math.round(n * 1000);
    return Math.round(n);
  }

  function parseTemp(raw) {
    const token = foldHost(raw);
    const match = /(-?[0-9]+(?:\.[0-9]+)?)/.exec(token);
    if (!match) return null;
    return Math.round(Number(match[1]));
  }

  function resolveSeq(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const ref = named != null ? token : '';
    const stripped = stripPrefix(source);
    if (!declaredContent(stripped.body)) {
      return { raw: token, empty: true, compact: '', dna: '', bad: [], ref: ref };
    }
    const compact = compactSeq(stripped.body);
    const nucleic = compact.replace(/U/g, 'T');
    const bad = [];
    for (let i = 0; i < nucleic.length; i += 1) {
      const ch = nucleic.charAt(i);
      if (!/[ACGT]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return {
      raw: token,
      empty: false,
      compact: compact,
      dna: bad.length ? nucleic.replace(/[^ACGT]/g, '') : nucleic,
      bad: bad,
      ref: ref,
    };
  }

  function vectorClass(kind, typeToken) {
    const blob = blobOf(typeToken);
    if (/\b(scaav|sc aav|self complementary|selfcomplementary|sc)\b/.test(blob) || kind === 'scaav') {
      return 'scaav';
    }
    if (/\b(lentivirus|lenti|hiv)\b/.test(blob) || kind === 'lentivirus') return 'lentivirus';
    if (/\b(retrovirus|retro|mlv|gamma retrovirus|gammaretrovirus)\b/.test(blob) || kind === 'retrovirus') {
      return 'retrovirus';
    }
    if (/\b(ssaav|ss aav|single stranded|aav)\b/.test(blob) || kind === 'aav' || kind === 'scaav') {
      return kind === 'scaav' ? 'scaav' : 'ssaav';
    }
    if (kind === 'viral' || kind === 'viral_vector') {
      if (blob) return 'ssaav';
      return 'ssaav';
    }
    return 'ssaav';
  }

  function strainClass(token) {
    const t = blobOf(token);
    if (!t) return { kind: 'unknown', stable: false, unstable: false, token: '' };
    if (/\b(stbl3|stbl2|neb stable|sure2|sure|pmc113)\b/.test(t) || /\bneb\b/.test(t) && /\bstable\b/.test(t)) {
      return { kind: 'stable', stable: true, unstable: false, token: t };
    }
    if (/\b(dh5a|dh5|top10|xl1 blue|xl1blue|xl1|bl21|jm109)\b/.test(t)) {
      return { kind: 'unstable', stable: false, unstable: true, token: t };
    }
    return { kind: 'other', stable: false, unstable: false, token: t };
  }

  function reverseOrientation(token) {
    const t = blobOf(token);
    if (!t) return false;
    return /\b(reverse|inverted|invertida|invertido|antisense|minus|rev)\b/.test(t);
  }

  function splitElements(raw) {
    return String(raw || '')
      .split(/[,;|+]+/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return declaredContent(part); });
  }

  function elementKey(token) {
    return blobOf(token).replace(/\s+/g, '');
  }

  function hasStuffer(design) {
    if (design.stuffer) return true;
    return design.elements.some(function (item) {
      return /\b(stuffer|filler|relleno)\b/.test(blobOf(item));
    });
  }

  function findDirectRepeat(seq, minLen) {
    const src = String(seq || '');
    if (src.length < minLen * 2) return null;
    const seen = new Map();
    for (let i = 0; i <= src.length - minLen; i += 1) {
      const mer = src.slice(i, i + minLen);
      if (seen.has(mer)) {
        const first = seen.get(mer);
        if (i >= first + minLen) return { at: first, again: i, len: minLen, mer: mer };
      } else {
        seen.set(mer, i);
      }
    }
    return null;
  }

  function motifHits(seq, regex) {
    const src = String(seq || '');
    const hits = [];
    const re = new RegExp(regex.source, 'g');
    let match;
    while ((match = re.exec(src))) {
      hits.push({ motif: match[0], at: match.index });
      if (match[0].length === 0) re.lastIndex += 1;
    }
    return hits;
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
    return 'el bloque ' + design.kind + ' ' + name + ' (línea ' + design.line + ')';
  }

  function limitsOf(vector) {
    if (vector === 'scaav') return { warn: SCAAV_WARN, hard: SCAAV_HARD, under: null, cite: WU };
    if (vector === 'lentivirus' || vector === 'retrovirus') {
      return { warn: LENTI_WARN, hard: LENTI_HARD, under: null, cite: KUMAR };
    }
    return { warn: SSAAV_WARN, hard: SSAAV_HARD, under: SSAAV_UNDER, cite: DONG };
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(viral_vector|lentivirus|retrovirus|scaav|viral|aav)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    const fileStrain = fileField(source, 'cloning_strain|strain|host');
    const fileTemp = fileField(source, 'cloning_temp|temp');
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
        type: '',
        vector: '',
        sizeBp: null,
        sequence: null,
        backboneBp: null,
        stuffer: '',
        elements: [],
        elementsDeclared: false,
        promoters: [],
        linkers: [],
        orientation: '',
        strain: '',
        temp: null,
        intron: '',
        wpre: '',
      };
      let opened = false;
      fields.forEach(function (field) {
        if (TYPE_KEYS[field.key] && !design.type) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.type = token;
          opened = true;
          return;
        }
        if (SIZE_KEYS[field.key] && design.sizeBp == null) {
          const token = cleanToken(field.raw);
          const named = lookupSequence(token, catalog);
          if (named != null) {
            const resolved = resolveSeq(field.raw, catalog);
            if (resolved.empty) return;
            if (!design.sequence) design.sequence = resolved;
            opened = true;
            return;
          }
          const bp = parseBp(token);
          if (bp != null) {
            design.sizeBp = bp;
            opened = true;
            return;
          }
          if (declaredContent(token) && /[ACGTUacgtu]/.test(token)) {
            const resolved = resolveSeq(field.raw, catalog);
            if (!resolved.empty) {
              if (!design.sequence) design.sequence = resolved;
              opened = true;
            }
          }
          return;
        }
        if (SEQ_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog);
          if (resolved.empty) return;
          if (!design.sequence) design.sequence = resolved;
          opened = true;
          return;
        }
        if (BACKBONE_KEYS[field.key] && design.backboneBp == null) {
          const bp = parseBp(field.raw);
          if (bp != null) {
            design.backboneBp = bp;
            opened = true;
          }
          return;
        }
        if (STUFFER_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token) && !/^(true|yes|si|on|1)$/i.test(token)) return;
          design.stuffer = token || field.key;
          opened = true;
          return;
        }
        if (ELEM_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          const named = lookupSequence(token, catalog);
          const value = named != null ? named : token;
          if (!declaredContent(value)) return;
          const parts = splitElements(value);
          if (field.key === 'promoters') design.promoters = design.promoters.concat(parts);
          else if (field.key === 'linkers') design.linkers = design.linkers.concat(parts);
          else {
            design.elements = design.elements.concat(parts);
            design.elementsDeclared = true;
          }
          opened = true;
          return;
        }
        if (ORIENT_KEYS[field.key] && !design.orientation) {
          design.orientation = cleanToken(field.raw);
          return;
        }
        if (STRAIN_KEYS[field.key] && !design.strain) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.strain = token;
          opened = true;
          return;
        }
        if (TEMP_KEYS[field.key] && design.temp == null) {
          const temp = parseTemp(field.raw);
          if (temp == null) return;
          design.temp = temp;
          opened = true;
          return;
        }
        if (INTRON_KEYS[field.key] && !design.intron) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token) && !/^(true|yes|si|on|1)$/i.test(token)) return;
          design.intron = token || field.key;
          opened = true;
          return;
        }
        if (WPRE_KEYS[field.key] && !design.wpre) {
          design.wpre = cleanToken(field.raw);
          opened = true;
        }
      });
      if (!design.strain) design.strain = fileStrain;
      if (design.temp == null && fileTemp) design.temp = parseTemp(fileTemp);
      design.vector = vectorClass(design.kind, design.type);
      if (design.sizeBp == null && design.sequence && !design.sequence.empty) {
        design.sizeBp = Math.round((design.sequence.dna || design.sequence.compact).length);
      }
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function duplicateElements(list) {
    const counts = {};
    const labels = {};
    (list || []).forEach(function (item) {
      const key = elementKey(item);
      if (!key || FLANK_OK[key]) return;
      counts[key] = (counts[key] || 0) + 1;
      labels[key] = item;
    });
    return Object.keys(counts).filter(function (key) { return counts[key] >= 2; }).map(function (key) {
      return labels[key];
    });
  }

  function cisTokens(design) {
    return design.elements.map(elementKey).concat(design.wpre ? [elementKey(design.wpre)] : []);
  }

  function hasCis(tokens, names) {
    return names.some(function (name) {
      return tokens.some(function (token) { return token.indexOf(name) >= 0; });
    });
  }

  function wpreInverted(design) {
    const blob = blobOf([design.wpre].concat(design.elements).join(' '));
    if (!/\bwpre\b/.test(blob) && blob.indexOf('wpre') < 0) return false;
    if (/\b(inv|inverted|invertido|invertida|reverse|rev|antisense)\b/.test(blob) && blob.indexOf('wpre') >= 0) {
      return true;
    }
    return design.elements.some(function (item) {
      const key = elementKey(item);
      return key.indexOf('wpre') >= 0 && /(inv|rev|reverse|inverted)/.test(key);
    });
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const vector = design.vector;
    const limits = limitsOf(vector);
    const seq = design.sequence;
    const dna = seq && !seq.empty ? (seq.dna || seq.compact.replace(/U/g, 'T')) : '';
    const lentiLike = vector === 'lentivirus' || vector === 'retrovirus';
    const aavLike = vector === 'ssaav' || vector === 'scaav';
    const reversed = reverseOrientation(design.orientation);

    if (seq && seq.bad && seq.bad.length) {
      out.push(diagnostic(
        'W-VIR-CHARS',
        'warning',
        'W-VIR-CHARS: una secuencia de ' + designWhere(design) + ' trae caracteres fuera del alfabeto ('
          + seq.bad.join(', ') + '). ' + LIMIT,
        line,
      ));
    }

    if (design.sizeBp != null) {
      const size = Math.round(design.sizeBp);
      if (size > limits.hard) {
        out.push(diagnostic(
          'E-VIR-HARD-LIMIT',
          'error',
          'E-VIR-HARD-LIMIT: el casete de ' + designWhere(design) + ' mide ' + size
            + ' bp y supera el techo duro de ' + limits.hard + ' bp para ' + vector + '. '
            + limits.cite + ' ' + CELLS,
          line,
          { size: size, vector: vector },
        ));
      } else if (size > limits.warn) {
        out.push(diagnostic(
          'W-VIR-OVERPACK',
          'warning',
          'W-VIR-OVERPACK: el casete de ' + designWhere(design) + ' mide ' + size
            + ' bp y supera el aviso de ' + limits.warn + ' bp para ' + vector + '. '
            + limits.cite,
          line,
          { size: size, vector: vector },
        ));
      }
      if (vector === 'ssaav' && limits.under != null && size < limits.under && !hasStuffer(design)) {
        out.push(diagnostic(
          'W-VIR-UNDERPACK',
          'warning',
          'W-VIR-UNDERPACK: el casete ssAAV de ' + designWhere(design) + ' mide ' + size
            + ' bp, por debajo de ' + limits.under + ' bp, y no declara stuffer. ' + DONG,
          line,
          { size: size },
        ));
      }
    }

    if (aavLike && design.backboneBp != null && Math.round(design.backboneBp) < BACKBONE_MIN) {
      out.push(diagnostic(
        'I-VIR-BACKBONE-CROSSPACK',
        'info',
        'I-VIR-BACKBONE-CROSSPACK: el esqueleto de ' + designWhere(design) + ' mide '
          + Math.round(design.backboneBp) + ' bp, por debajo de ' + BACKBONE_MIN
          + ' bp. Un esqueleto más corto que el genoma AAV puede empaquetarse junto al casete. '
          + DONG + ' ' + LIMIT,
        line,
        { backbone: Math.round(design.backboneBp) },
      ));
    }

    if (lentiLike) {
      const polyHits = dna ? motifHits(dna, POLYA_MOTIF) : [];
      const namedPoly = design.elements.concat(design.promoters).filter(function (item) {
        return POLYA_NAMES.test(elementKey(item)) || /\b(polya|sv40pa|bghpa|hghpa)\b/.test(blobOf(item).replace(/\s+/g, ''));
      });
      if (reversed) {
        out.push(diagnostic(
          'W-VIR-ANTISENSE-DSRNA',
          'warning',
          'W-VIR-ANTISENSE-DSRNA: el casete de ' + designWhere(design)
            + ' está en orientación invertida o antisentido. En células productoras eso puede formar dsRNA y disparar la respuesta de estrés integrado. '
            + SWEENEY,
          line,
        ));
      } else if (polyHits.length || namedPoly.length) {
        const detail = polyHits.length
          ? polyHits.map(function (hit) { return hit.motif + ' en la posición ' + (hit.at + 1); }).join(', ')
          : namedPoly.join(', ');
        out.push(diagnostic(
          'E-VIR-INTERNAL-POLYA',
          'error',
          'E-VIR-INTERNAL-POLYA: ' + designWhere(design)
            + ' declara una poliadenilación interna en sentido directo (' + detail
            + '). El ARN genómico se trunca antes del LTR 3\'. ' + SWEENEY,
          line,
        ));
      }
    }

    if (vector === 'lentivirus') {
      const spliceHits = dna ? motifHits(dna, SPLICE_DONOR) : [];
      if (spliceHits.length) {
        out.push(diagnostic(
          'W-VIR-CRYPTIC-SPLICE',
          'warning',
          'W-VIR-CRYPTIC-SPLICE: la secuencia de ' + designWhere(design)
            + ' contiene un donante de splicing canónico fuerte ('
            + spliceHits.map(function (hit) { return hit.motif + ' en la posición ' + (hit.at + 1); }).join(', ')
            + '). ' + SWEENEY,
          line,
        ));
      }
      if (design.intron && !reversed) {
        out.push(diagnostic(
          'W-VIR-LENTI-INTRON',
          'warning',
          'W-VIR-LENTI-INTRON: ' + designWhere(design)
            + ' declara un intrón en sentido directo. El ARN genómico lentiviral puede empalmarse y perder el inserto. '
            + SWEENEY,
          line,
        ));
      }
    }

    const dups = duplicateElements(design.elements.concat(design.promoters).concat(design.linkers));
    const repeat = dna ? findDirectRepeat(dna, REPEAT_MIN) : null;
    if (dups.length || repeat) {
      const bits = [];
      if (dups.length) bits.push('elementos repetidos (' + dups.join(', ') + ')');
      if (repeat) {
        bits.push('repetición directa exacta de ' + repeat.len + ' bp en las posiciones '
          + (repeat.at + 1) + ' y ' + (repeat.again + 1));
      }
      out.push(diagnostic(
        'W-VIR-REPEAT-RECOMB',
        'warning',
        'W-VIR-REPEAT-RECOMB: ' + designWhere(design) + ' tiene ' + bits.join(' y ')
          + '. Las repeticiones directas favorecen la recombinación y la pérdida del casete. '
          + SWEENEY + ' ' + CELLS,
        line,
      ));
    }

    if (design.strain) {
      const strain = strainClass(design.strain);
      if (strain.unstable) {
        out.push(diagnostic(
          'W-VIR-CLONING-STRAIN',
          'warning',
          'W-VIR-CLONING-STRAIN: la cepa «' + design.strain + '» de ' + designWhere(design)
            + ' no es deficiente en recombinación. Para ITR/LTR use Stbl3, Stbl2, NEB Stable o SURE. '
            + PMC_ITR,
          line,
        ));
      }
    }

    if (design.temp != null && Math.round(design.temp) >= TEMP_WARN) {
      out.push(diagnostic(
        'W-VIR-CLONING-TEMP',
        'warning',
        'W-VIR-CLONING-TEMP: la temperatura de clonación de ' + designWhere(design) + ' es '
          + Math.round(design.temp) + ' °C. Las ITR/LTR se propagan mejor a 30 °C. ' + PMC_ITR,
        line,
        { temp: Math.round(design.temp) },
      ));
    }

    if (design.elementsDeclared) {
      const tokens = cisTokens(design);
      const missing = [];
      if (aavLike && !hasCis(tokens, ['itr'])) missing.push('ITR');
      if (vector === 'lentivirus') {
        if (!hasCis(tokens, ['psi', 'packaging'])) missing.push('psi');
        if (!hasCis(tokens, ['rre'])) missing.push('RRE');
        if (!hasCis(tokens, ['cppt'])) missing.push('cPPT');
        if (!hasCis(tokens, ['wpre'])) missing.push('WPRE');
      }
      if (vector === 'retrovirus' && !hasCis(tokens, ['psi', 'packaging'])) missing.push('psi');
      if (missing.length) {
        out.push(diagnostic(
          'W-VIR-MISSING-CIS',
          'warning',
          'W-VIR-MISSING-CIS: ' + designWhere(design) + ' declara elementos cis y le falta '
            + missing.join(', ') + '. ' + (aavLike ? DONG : SWEENEY),
          line,
        ));
      }
      if (wpreInverted(design)) {
        out.push(diagnostic(
          'W-VIR-MISSING-CIS',
          'warning',
          'W-VIR-MISSING-CIS: el WPRE de ' + designWhere(design)
            + ' está invertido. Un WPRE en antisentido no aumenta el título y puede generar dsRNA. '
            + SWEENEY,
          line,
        ));
      }
    }

    const problems = out.filter(function (item) {
      return item.severity === 'warning' || item.severity === 'error';
    });
    if (!problems.length) {
      out.push(diagnostic(
        'I-VIR',
        'info',
        'I-VIR: ' + designWhere(design)
          + '. Vector: ' + vector
          + '. Tamaño: ' + (design.sizeBp != null ? Math.round(design.sizeBp) + ' bp' : 'no declarado')
          + '. Cepa: ' + (design.strain || 'no declarada')
          + '. Diseño de empaquetado limpio. ' + LIMIT + ' '
          + DONG + ' ' + WU + ' ' + KUMAR + ' ' + SWEENEY + ' ' + PMC_ITR + ' ' + CELLS,
        line,
        { vector: vector, size: design.sizeBp },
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

  function hasDeclaredViral(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredViral: hasDeclaredViral,
    vectorClass: vectorClass,
    strainClass: strainClass,
    parseBp: parseBp,
    resolveSeq: resolveSeq,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    DONG: DONG,
    WU: WU,
    KUMAR: KUMAR,
    SWEENEY: SWEENEY,
    PMC_ITR: PMC_ITR,
    CELLS: CELLS,
    LIMIT: LIMIT,
    SSAAV_WARN: SSAAV_WARN,
    SSAAV_HARD: SSAAV_HARD,
    SSAAV_UNDER: SSAAV_UNDER,
    SCAAV_WARN: SCAAV_WARN,
    SCAAV_HARD: SCAAV_HARD,
    LENTI_WARN: LENTI_WARN,
    LENTI_HARD: LENTI_HARD,
    BACKBONE_MIN: BACKBONE_MIN,
    REPEAT_MIN: REPEAT_MIN,
    TEMP_WARN: TEMP_WARN,
  };
});
