/* Auditoría local de clonación clásica por digestión con enzimas de
   restricción. Un inserto falla en el banco cuando una enzima declarada
   corta dentro del CDS, cuando una sola enzima o un extremo romo deja
   la clonación sin dirección, cuando dos isocaudámeros ligan y dejan
   una cicatriz que ya no se puede recortar, cuando los extremos no
   casan, o cuando Dam o Dcm metilan el sitio en una cepa dam+/dcm+.
   La regla 28 mira los overhangs de 4 nt de un Golden Gate / Type IIS.
   La regla 17 mira si Dam o Dcm bloquean un sitio en las secuencias
   que el archivo ya declara. Este módulo audita la digestión clásica
   escrita dentro de un bloque digest, restriction, restriction_digest
   o cloning_digest. No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o sin él:
   - enzimas: `enzymes:`, `enzyme:`, `enzyme_5:`, `enzyme_3:`
     (`EcoRI, BamHI`, `EcoRI + XhoI`, `enzyme_5: EcoRI; enzyme_3: HindIII`)
   - inserto: `insert:`, `fragment:`, `sequence:`
   - vector: `vector:` (opcional)
   - extremos: `flanking:`, `ends:` (opcional)
   - huésped: `strain:`, `host:` (opcional)
   Una línea suelta, un `gene`, un `verify { digest EcoRI+XbaI }` o un
   `sequence nombre = "..."` de archivo no abren la regla. Los
   comentarios se anulan primero. La llave `{` puede ir en la línea
   siguiente, con una línea en blanco o un comentario de línea o de
   bloque entre el encabezado y la llave, y el inserto puede ir en la
   misma línea que la llave. El literal se lee tal cual. Un valor puede
   ir entre comillas o desnudo, con prefijo `dna:`, o puede nombrar un
   `sequence nombre = "..."` del mismo archivo. El catálogo se resuelve
   PRIMERO; después, un valor vacío o solo con separadores (`"+"`,
   `","`, `"|"`, espacios) no abre la regla. Hace falta al menos una
   enzima declarada y un inserto con contenido. Los nombres de cepa y
   de huésped se pliegan con normalize('NFD') para aceptar `DH5α`,
   `E. coli` y `dam−`.

   Tabla local fija de enzimas comunes (sitio IUPAC, corte en hebra
   directa e inversa, tipo de extremo, overhang de 4 nt cuando aplica,
   sensibilidad Dam/Dcm). No consulta REBASE en red:
   - Roberts RJ, Vincze T, Posfai J, Macelis D. 2023. Nucleic Acids
     Res. 51(D1):D629-D630. doi:10.1093/nar/gkac975. REBASE.
   - Roberts RJ, et al. 2003. Nucleic Acids Res. 31(7):1805-1812.
     doi:10.1093/nar/gkg274. Nomenclatura de enzimas de restricción.
   - Sambrook J, Russell DW. 2001. Molecular Cloning: A Laboratory
     Manual. 3.ª ed. Cold Spring Harbor Laboratory Press. Clonación
     por digestión, extremos cohesivos y romos, desfosforilación.
   - Palmer BR, Marinus MG. 1994. Gene 143(1):1-12.
     doi:10.1016/0378-1119(94)90597-5. Dam y Dcm de E. coli.
   - NEB Dam and Dcm Methylases / Dam-Dcm methylation chart: ClaI,
     BclI, XbaI (solape GATC), EcoRII (CCWGG), StuI y ApaI (solape
     CCWGG). BamHI contiene GATC y NEB no la lista como bloqueada.

   Diagnósticos:
   - W-DIGEST-INTERNAL: sitio interno (o más de 2 sitios si el inserto
     ya trae flancos), hebra directa e inversa si el sitio no es
     palíndromo. Posición 1-indexed y nombre de la enzima.
   - W-DIGEST-NO-FLANK: doble digestión cuyo inserto no trae los sitios
     en los extremos y no se declara flanking.
   - W-DIGEST-SINGLE: una sola enzima, extremos iguales, o extremo
     romo: clonación no direccional; recircularización e inserción
     invertida; hace falta CIP/rSAP.
   - W-DIGEST-SCAR: isocaudámeros (BamHI+BglII, XbaI+SpeI+NheI+AvrII,
     EcoRI+MfeI, SalI+XhoI): la ligación híbrida destruye ambos sitios.
   - W-DIGEST-COMPAT: extremos incompatibles, o romo + cohesivo sin
     plan de relleno.
   - W-DIGEST-UNKNOWN: enzima fuera de la tabla local. No se inventa
     el sitio.
   - W-DIGEST-METH: enzima sensible a Dam/Dcm y contexto real GATC o
     CCWGG en huésped dam+/dcm+ (por defecto E. coli; DH5α, TOP10,
     BL21, K-12). Silencio en JM110 / SCS110 / dam- / dcm-.
   - W-DIGEST-CHARS: carácter fuera de A/C/G/T/U, respetando espacios
     y separadores habituales.
   - I-DIGEST: enzimas reconocidas, extremos, direccionalidad, longitud
     del inserto y cortes internos.

   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`).

   Límites: tabla local fija de enzimas comunes, sin consulta REBASE
   online. No modela actividad estrella dependiente de glicerol o sal,
   ni cinética de digestión, ni temperaturas de incubación. Sin red.
   No reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioRestrictionDigest = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const REBASE = 'Roberts RJ, Vincze T, Posfai J, Macelis D. 2023. Nucleic Acids Res. 51(D1):D629-D630. doi:10.1093/nar/gkac975: REBASE cataloga sitios, cortes y sensibilidad a metilación; esta regla usa una tabla local fija y no consulta REBASE en red.';
  const NOMEN = 'Roberts RJ, Belfort M, Bestor T, et al. 2003. Nucleic Acids Res. 31(7):1805-1812. doi:10.1093/nar/gkg274: nomenclatura de enzimas de restricción y metiltransferasas.';
  const SAMBROOK = 'Sambrook J, Russell DW. 2001. Molecular Cloning: A Laboratory Manual. 3.ª ed. Cold Spring Harbor Laboratory Press: la clonación direccional pide dos extremos distintos; un solo sitio o un extremo romo recirculariza y admite inserción invertida, y el vector se desfosforila con CIP o rSAP.';
  const PALMER = 'Palmer BR, Marinus MG. 1994. Gene 143(1):1-12. doi:10.1016/0378-1119(94)90597-5: Dam metila GATC y Dcm metila CCWGG en E. coli.';
  const NEB_METH = 'NEB, Dam and Dcm Methylases of E. coli y Dam-Dcm methylation chart: ClaI, BclI y XbaI (solape GATC) y EcoRII, StuI y ApaI (CCWGG o solape) quedan bloqueadas o afectadas; BamHI contiene GATC y no figura como bloqueada.';
  const LIMIT = 'Tabla local fija de enzimas comunes: no consulta REBASE online. No modela actividad estrella dependiente de glicerol o sal, ni cinética de digestión, ni temperaturas de incubación. Sin red. No reescribe la secuencia.';

  const CITE = {
    rebase: REBASE,
    nomen: NOMEN,
    sambrook: SAMBROOK,
    palmer: PALMER,
    neb: NEB_METH,
    limit: LIMIT,
  };

  const IUPAC = {
    A: 'A', C: 'C', G: 'G', T: 'T', U: 'T',
    R: 'AG', Y: 'CT', S: 'GC', W: 'AT', K: 'GT', M: 'AC',
    B: 'CGT', D: 'AGT', H: 'ACT', V: 'ACG', N: 'ACGT',
  };

  const COMP = {
    A: 'T', T: 'A', C: 'G', G: 'C', U: 'A',
    R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K',
    B: 'V', V: 'B', D: 'H', H: 'D', N: 'N',
  };

  /* site, cutFwd/cutRev (0-based, corte DESPUÉS de esa base en el sitio
     escrito 5'→3'), end, overhang 5'→3' de la hebra directa cuando es
     cohesivo de 4 nt, dam/dcm: '' | 'blocked' | 'overlap'. */
  const ENZYMES = {
    ecori: { name: 'EcoRI', site: 'GAATTC', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'AATT', dam: '', dcm: '' },
    bamhi: { name: 'BamHI', site: 'GGATCC', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'GATC', dam: '', dcm: '' },
    hindiii: { name: 'HindIII', site: 'AAGCTT', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'AGCT', dam: '', dcm: '' },
    xbai: { name: 'XbaI', site: 'TCTAGA', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'CTAG', dam: 'overlap', dcm: '' },
    spei: { name: 'SpeI', site: 'ACTAGT', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'CTAG', dam: '', dcm: '' },
    nhei: { name: 'NheI', site: 'GCTAGC', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'CTAG', dam: '', dcm: '' },
    avrii: { name: 'AvrII', site: 'CCTAGG', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'CTAG', dam: '', dcm: '' },
    psti: { name: 'PstI', site: 'CTGCAG', cutFwd: 5, cutRev: 1, end: "3'-overhang", overhang: 'TGCA', dam: '', dcm: '' },
    sali: { name: 'SalI', site: 'GTCGAC', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'TCGA', dam: '', dcm: '' },
    xhoi: { name: 'XhoI', site: 'CTCGAG', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'TCGA', dam: '', dcm: '' },
    kpni: { name: 'KpnI', site: 'GGTACC', cutFwd: 5, cutRev: 1, end: "3'-overhang", overhang: 'GTAC', dam: '', dcm: '' },
    saci: { name: 'SacI', site: 'GAGCTC', cutFwd: 5, cutRev: 1, end: "3'-overhang", overhang: 'AGCT', dam: '', dcm: '' },
    noti: { name: 'NotI', site: 'GCGGCCGC', cutFwd: 2, cutRev: 6, end: "5'-overhang", overhang: 'GGCC', dam: '', dcm: '' },
    ncoi: { name: 'NcoI', site: 'CCATGG', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'CATG', dam: '', dcm: '' },
    ndei: { name: 'NdeI', site: 'CATATG', cutFwd: 2, cutRev: 4, end: "5'-overhang", overhang: 'TA', dam: '', dcm: '' },
    bglii: { name: 'BglII', site: 'AGATCT', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'GATC', dam: '', dcm: '' },
    mfei: { name: 'MfeI', site: 'CAATTG', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'AATT', dam: '', dcm: '' },
    agei: { name: 'AgeI', site: 'ACCGGT', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'CCGG', dam: '', dcm: '' },
    ecorv: { name: 'EcoRV', site: 'GATATC', cutFwd: 3, cutRev: 3, end: 'blunt', overhang: '', dam: '', dcm: '' },
    smai: { name: 'SmaI', site: 'CCCGGG', cutFwd: 3, cutRev: 3, end: 'blunt', overhang: '', dam: '', dcm: '' },
    stui: { name: 'StuI', site: 'AGGCCT', cutFwd: 3, cutRev: 3, end: 'blunt', overhang: '', dam: '', dcm: 'overlap' },
    scai: { name: 'ScaI', site: 'AGTACT', cutFwd: 3, cutRev: 3, end: 'blunt', overhang: '', dam: '', dcm: '' },
    apai: { name: 'ApaI', site: 'GGGCCC', cutFwd: 5, cutRev: 1, end: "3'-overhang", overhang: 'GGCC', dam: '', dcm: 'overlap' },
    clai: { name: 'ClaI', site: 'ATCGAT', cutFwd: 2, cutRev: 4, end: "5'-overhang", overhang: 'CG', dam: 'overlap', dcm: '' },
    bcli: { name: 'BclI', site: 'TGATCA', cutFwd: 1, cutRev: 5, end: "5'-overhang", overhang: 'GATC', dam: 'blocked', dcm: '' },
    bsai: { name: 'BsaI', site: 'GGTCTC', cutFwd: 7, cutRev: 11, end: "5'-overhang", overhang: '', dam: '', dcm: '' },
    bsmbi: { name: 'BsmBI', site: 'CGTCTC', cutFwd: 7, cutRev: 11, end: "5'-overhang", overhang: '', dam: '', dcm: '' },
    ecorii: { name: 'EcoRII', site: 'CCWGG', cutFwd: 0, cutRev: 5, end: "5'-overhang", overhang: '', dam: '', dcm: 'blocked' },
  };

  const ENZYME_KEYS = { enzymes: true, enzyme: true, enzyme_5: true, enzyme_3: true };
  const INSERT_KEYS = { insert: true, fragment: true, sequence: true };
  const VECTOR_KEYS = { vector: true };
  const FLANK_KEYS = { flanking: true, ends: true };
  const HOST_KEYS = { strain: true, host: true };

  const FIELD_KEYS = {
    enzymes: true, enzyme: true, enzyme_5: true, enzyme_3: true,
    insert: true, fragment: true, sequence: true,
    vector: true, flanking: true, ends: true, strain: true, host: true,
  };

  const OPEN_KEYS = {
    insert: true, fragment: true, sequence: true,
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

  function foldHost(token) {
    return String(token || '')
      .replace(/[αΑ]/g, 'a')
      .replace(/[−–—]/g, '-')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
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
    return String(raw || '').replace(/[|+\s,;]+/g, '');
  }

  function compactSeq(raw) {
    return String(raw || '').replace(/\s+/g, '').toUpperCase();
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
    const pref = /^(dna)\s*:\s*/i.exec(compact);
    if (!pref) return { prefix: '', body: compact };
    return { prefix: 'dna', body: compact.slice(pref[0].length).trim() };
  }

  function resolveDna(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const ref = named != null ? token : '';
    const stripped = stripPrefix(source);
    if (!declaredContent(stripped.body)) {
      return { raw: token, empty: true, dna: '', bad: [], ref: ref, compact: '' };
    }
    const compact = compactSeq(stripped.body).replace(/U/g, 'T');
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (!/[ACGT]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return {
      raw: token,
      empty: false,
      dna: bad.length ? '' : compact,
      bad: bad,
      ref: ref,
      compact: compact,
    };
  }

  function canonEnzyme(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/hfv2$/, '').replace(/hf$/, '');
  }

  function lookupEnzyme(name) {
    return ENZYMES[canonEnzyme(name)] || null;
  }

  function enzymeTokens(blob) {
    return String(blob || '')
      .split(/[+,;/]| y | and /i)
      .map(function (item) { return cleanToken(item).split(/\s+/)[0]; })
      .filter(function (item) { return /^[A-Za-z][A-Za-z0-9-]*$/.test(item); });
  }

  function revComp(seq) {
    const src = String(seq || '');
    let out = '';
    for (let i = src.length - 1; i >= 0; i -= 1) {
      const ch = src.charAt(i).toUpperCase();
      out += COMP[ch] || ch;
    }
    return out;
  }

  function iupacMatch(dna, at, site) {
    if (at < 0 || at + site.length > dna.length) return false;
    for (let i = 0; i < site.length; i += 1) {
      const allowed = IUPAC[site.charAt(i)] || site.charAt(i);
      if (allowed.indexOf(dna.charAt(at + i)) < 0) return false;
    }
    return true;
  }

  function isPalindrome(site) {
    return site === revComp(site);
  }

  function findSites(dna, enzyme) {
    const hits = [];
    const site = enzyme.site;
    const n = site.length;
    if (!dna || dna.length < n) return hits;
    for (let i = 0; i <= dna.length - n; i += 1) {
      if (iupacMatch(dna, i, site)) {
        hits.push({ pos: i + 1, strand: '+', index: i });
      }
    }
    if (!isPalindrome(site)) {
      const rc = revComp(dna);
      for (let i = 0; i <= rc.length - n; i += 1) {
        if (!iupacMatch(rc, i, site)) continue;
        const fwdIndex = dna.length - (i + n);
        const already = hits.some(function (hit) { return hit.index === fwdIndex; });
        if (!already) hits.push({ pos: fwdIndex + 1, strand: '-', index: fwdIndex });
      }
    }
    hits.sort(function (a, b) { return a.index - b.index || (a.strand < b.strand ? -1 : 1); });
    return hits;
  }

  function flankMode(raw) {
    const t = foldHost(raw).toLowerCase().replace(/[_-]+/g, ' ').trim();
    if (!t) return '';
    if (/\b(yes|si|true|1|included|incluye|incluidos|flanked|with flanks|con flancos|present|ya)\b/.test(t)) return 'included';
    if (/\b(no|none|cds|internal|interno|without|sin|absent)\b/.test(t)) return 'none';
    return t;
  }

  function hostMethyl(token) {
    const raw = foldHost(token);
    const folded = raw.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const damOff = /dam\s*-/i.test(raw) || /\bdam\s*(minus|negative|neg)\b/i.test(raw)
      || folded === 'jm110' || folded === 'scs110' || folded.indexOf('jm110') >= 0 || folded.indexOf('scs110') >= 0;
    const dcmOff = /dcm\s*-/i.test(raw) || /\bdcm\s*(minus|negative|neg)\b/i.test(raw)
      || folded === 'jm110' || folded === 'scs110' || folded.indexOf('jm110') >= 0 || folded.indexOf('scs110') >= 0;
    if (!folded) {
      return { token: '', kind: 'default-ecoli', dam: true, dcm: true, assumed: true };
    }
    const ecoli = folded.indexOf('escherichia') >= 0
      || folded.indexOf('ecoli') >= 0
      || folded === 'k12'
      || folded === 'mg1655'
      || folded === 'bl21'
      || folded === 'bl21de3'
      || folded === 'dh5alpha'
      || folded === 'dh5a'
      || folded === 'top10'
      || folded === 'dh10b'
      || folded === 'jm110'
      || folded === 'scs110'
      || folded.indexOf('jm110') >= 0
      || folded.indexOf('scs110') >= 0;
    if (ecoli) {
      return { token: raw, kind: 'ecoli', dam: !damOff, dcm: !dcmOff, assumed: false };
    }
    const non = ['cerevisiae', 'yeast', 'pastoris', 'subtilis', 'cho', 'hek293', 'human', 'thaliana'];
    if (non.some(function (stem) { return folded.indexOf(stem) >= 0; })) {
      return { token: raw, kind: 'non-methylating', dam: false, dcm: false, assumed: false };
    }
    return { token: raw, kind: 'other', dam: false, dcm: false, assumed: false };
  }

  function dcmAt(dna, at) {
    return at >= 0 && at + 5 <= dna.length
      && dna.charAt(at) === 'C'
      && dna.charAt(at + 1) === 'C'
      && (dna.charAt(at + 2) === 'A' || dna.charAt(at + 2) === 'T')
      && dna.charAt(at + 3) === 'G'
      && dna.charAt(at + 4) === 'G';
  }

  function methContext(dna, enzyme, hit) {
    const at = hit.index;
    const site = enzyme.site;
    if (enzyme.dam === 'blocked') {
      if (dna.slice(at, at + site.length).indexOf('GATC') >= 0) {
        return { methylase: 'Dam', motif: 'GATC', context: dna.slice(at, at + site.length) };
      }
    }
    if (enzyme.dam === 'overlap') {
      if (enzyme.name === 'ClaI') {
        if (dna.charAt(at + 6) === 'C' || dna.charAt(at - 1) === 'G') {
          const context = dna.charAt(at + 6) === 'C' ? dna.slice(at, at + 7) : dna.slice(Math.max(0, at - 1), at + 6);
          return { methylase: 'Dam', motif: 'GATC', context: context };
        }
      } else if (enzyme.name === 'XbaI') {
        if (dna.slice(at + 6, at + 8) === 'TC' || dna.slice(Math.max(0, at - 2), at) === 'GA') {
          const context = dna.slice(at + 6, at + 8) === 'TC' ? dna.slice(at, at + 8) : dna.slice(Math.max(0, at - 2), at + 6);
          return { methylase: 'Dam', motif: 'GATC', context: context };
        }
      }
    }
    if (enzyme.dcm === 'blocked') {
      if (dcmAt(dna, at) || (site === 'CCWGG' && iupacMatch(dna, at, 'CCWGG'))) {
        return { methylase: 'Dcm', motif: 'CCWGG', context: dna.slice(at, at + 5) };
      }
    }
    if (enzyme.dcm === 'overlap') {
      const from = Math.max(0, at - 4);
      const to = Math.min(dna.length - 5, at + site.length - 1);
      for (let i = from; i <= to; i += 1) {
        if (!dcmAt(dna, i)) continue;
        if (i < at + site.length && i + 5 > at) {
          return { methylase: 'Dcm', motif: 'CCWGG', context: dna.slice(i, i + 5) };
        }
      }
    }
    return null;
  }

  function siteAtStart(dna, enzyme) {
    return iupacMatch(dna, 0, enzyme.site);
  }

  function siteAtEnd(dna, enzyme) {
    const n = enzyme.site.length;
    if (dna.length < n) return false;
    if (iupacMatch(dna, dna.length - n, enzyme.site)) return true;
    if (!isPalindrome(enzyme.site) && iupacMatch(dna, dna.length - n, revComp(enzyme.site))) return true;
    return false;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(digest|restriction_digest|cloning_digest|restriction)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      const enzymeNames = [];
      let enzyme5 = '';
      let enzyme3 = '';
      let insert = null;
      let vector = null;
      let flanking = '';
      let host = '';
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !host) {
          host = foldHost(cleanToken(field.raw));
          return;
        }
        if (FLANK_KEYS[field.key] && !flanking) {
          flanking = cleanToken(field.raw);
          return;
        }
        if (field.key === 'enzyme_5' && !enzyme5) {
          enzyme5 = enzymeTokens(field.raw)[0] || cleanToken(field.raw);
          if (enzyme5) enzymeNames.push(enzyme5);
          return;
        }
        if (field.key === 'enzyme_3' && !enzyme3) {
          enzyme3 = enzymeTokens(field.raw)[0] || cleanToken(field.raw);
          if (enzyme3) enzymeNames.push(enzyme3);
          return;
        }
        if (ENZYME_KEYS[field.key]) {
          enzymeTokens(field.raw).forEach(function (name) {
            if (enzymeNames.indexOf(name) < 0) enzymeNames.push(name);
          });
          return;
        }
        if (INSERT_KEYS[field.key] && !insert) {
          const resolved = resolveDna(field.raw, catalog);
          if (resolved.empty) return;
          insert = {
            key: field.key,
            raw: field.raw,
            dna: resolved.dna,
            compact: resolved.compact,
            bad: resolved.bad,
            ref: resolved.ref,
            line: lineOf(source, braceAt + field.offset),
          };
          return;
        }
        if (VECTOR_KEYS[field.key] && !vector) {
          const resolved = resolveDna(field.raw, catalog);
          if (resolved.empty) return;
          vector = {
            key: field.key,
            raw: field.raw,
            dna: resolved.dna,
            compact: resolved.compact,
            bad: resolved.bad,
            ref: resolved.ref,
            line: lineOf(source, braceAt + field.offset),
          };
        }
      });
      if (!insert || !enzymeNames.length) continue;
      designs.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        enzymes: enzymeNames,
        enzyme5: enzyme5,
        enzyme3: enzyme3,
        insert: insert,
        vector: vector,
        flanking: flanking,
        host: host,
      });
    }
    return { designs: designs };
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

  function seqWhere(item) {
    const ref = item.ref ? ' → ' + item.ref : '';
    const shown = item.raw.length > 24 ? item.raw.slice(0, 24) + '…' : item.raw;
    return item.key + ': ' + shown + ref + ' (línea ' + item.line + ')';
  }

  function uniqueKnown(names) {
    const out = [];
    names.forEach(function (name) {
      const enzyme = lookupEnzyme(name);
      if (!enzyme) return;
      if (!out.some(function (item) { return item.name === enzyme.name; })) out.push(enzyme);
    });
    return out;
  }

  function problemsOf(design) {
    const out = [];
    const insert = design.insert;
    const vector = design.vector;
    const host = hostMethyl(design.host);
    const mode = flankMode(design.flanking);

    function charsOf(item) {
      if (!item || !item.bad || !item.bad.length) return;
      out.push(diagnostic(
        'W-DIGEST-CHARS',
        'warning',
        'W-DIGEST-CHARS: ' + seqWhere(item) + ' de ' + designWhere(design) + ' contiene caracteres fuera de A/C/G/T/U (' + item.bad.join(', ') + '). Los espacios y separadores habituales se ignoran. No se inventan sitios sobre letras ambiguas. ' + LIMIT,
        item.line,
      ));
    }
    charsOf(insert);
    charsOf(vector);

    const unknown = [];
    design.enzymes.forEach(function (name) {
      if (!lookupEnzyme(name) && unknown.indexOf(name) < 0) unknown.push(name);
    });
    unknown.forEach(function (name) {
      out.push(diagnostic(
        'W-DIGEST-UNKNOWN',
        'warning',
        'W-DIGEST-UNKNOWN: la enzima ' + name + ' de ' + designWhere(design) + ' no está en la tabla interna local. No se inventa el sitio de reconocimiento. ' + REBASE + ' ' + LIMIT,
        design.line,
        { enzyme: name },
      ));
    });

    const known = uniqueKnown(design.enzymes);
    const dna = insert && insert.dna ? insert.dna : '';
    const hitsBy = [];
    let internalCount = 0;
    if (dna) {
      known.forEach(function (enzyme) {
        const hits = findSites(dna, enzyme);
        hitsBy.push({ enzyme: enzyme, hits: hits });
      });
    }

    const five = design.enzyme5 ? lookupEnzyme(design.enzyme5) : (known[0] || null);
    const three = design.enzyme3 ? lookupEnzyme(design.enzyme3) : (known.length > 1 ? known[known.length - 1] : null);
    const pair = [];
    if (five) pair.push(five);
    if (three && (!five || three.name !== five.name)) pair.push(three);
    known.forEach(function (enzyme) {
      if (!pair.some(function (item) { return item.name === enzyme.name; })) pair.push(enzyme);
    });

    const included = mode === 'included'
      || (mode !== 'none' && dna && five && siteAtStart(dna, five) && (
        (three && siteAtEnd(dna, three)) || (!three && siteAtEnd(dna, five))
      ));

    hitsBy.forEach(function (row) {
      const enzyme = row.enzyme;
      const hits = row.hits;
      hits.forEach(function (hit) {
        const atFlank5 = included && hit.index === 0 && five && enzyme.name === five.name;
        const atFlank3 = included && hit.index === dna.length - enzyme.site.length && (
          (three && enzyme.name === three.name) || (!three && five && enzyme.name === five.name)
        );
        if (atFlank5 || atFlank3) return;
        internalCount += 1;
        const strandNote = hit.strand === '-' ? ', hebra inversa' : '';
        out.push(diagnostic(
          'W-DIGEST-INTERNAL',
          'warning',
          'W-DIGEST-INTERNAL: ' + enzyme.name + ' reconoce ' + enzyme.site + ' en la posición ' + hit.pos + ' (1-indexed' + strandNote + ') del inserto de ' + designWhere(design) + '. Un corte interno parte el inserto. ' + REBASE + ' ' + SAMBROOK,
          insert.line,
          { enzyme: enzyme.name, position: hit.pos, strand: hit.strand },
        ));
      });
      const roundedHits = Math.round(hits.length);
      if (included && roundedHits > 2) {
        const already = out.some(function (item) {
          return item.code === 'W-DIGEST-INTERNAL' && item.enzyme === enzyme.name;
        });
        if (!already) {
          out.push(diagnostic(
            'W-DIGEST-INTERNAL',
            'warning',
            'W-DIGEST-INTERNAL: ' + enzyme.name + ' aparece ' + roundedHits + ' veces en el inserto de ' + designWhere(design) + '; con flancos se esperan como máximo 2 sitios. ' + SAMBROOK,
            insert.line,
            { enzyme: enzyme.name, count: roundedHits },
          ));
        }
      }
    });

    const blunt = pair.some(function (enzyme) { return enzyme.end === 'blunt'; });
    const sameOverhang = pair.length >= 2 && pair[0].overhang && pair[0].overhang === pair[1].overhang && pair[0].name !== pair[1].name;
    const directional = pair.length >= 2 && !sameOverhang && pair[0].end !== 'blunt' && pair[1].end !== 'blunt'
      && pair[0].overhang && pair[1].overhang && pair[0].overhang !== pair[1].overhang
      && pair[0].end === pair[1].end;

    if (pair.length === 1) {
      out.push(diagnostic(
        'W-DIGEST-SINGLE',
        'warning',
        'W-DIGEST-SINGLE: ' + designWhere(design) + ' usa ' + (pair[0] ? pair[0].name : 'una sola enzima') + (pair[0] && pair[0].end === 'blunt' ? ' (extremo romo)' : '') + '. La clonación no es direccional: el vector puede recircularizar y el inserto puede entrar invertido. Conviene desfosforilar el vector (CIP/rSAP). ' + SAMBROOK,
        design.line,
      ));
    } else if (blunt && pair.length >= 2 && pair.every(function (enzyme) { return enzyme.end === 'blunt'; })) {
      out.push(diagnostic(
        'W-DIGEST-SINGLE',
        'warning',
        'W-DIGEST-SINGLE: ' + designWhere(design) + ' combina extremos romos (' + pair.map(function (e) { return e.name; }).join(', ') + '). Los extremos romos no imponen dirección. Hace falta desfosforilar (CIP/rSAP). ' + SAMBROOK,
        design.line,
      ));
    }

    if (pair.length >= 2 && mode !== 'included' && dna && five && three && !(siteAtStart(dna, five) && siteAtEnd(dna, three))) {
      out.push(diagnostic(
        'W-DIGEST-NO-FLANK',
        'warning',
        'W-DIGEST-NO-FLANK: ' + designWhere(design) + ' declara dos enzimas (' + five.name + ' / ' + three.name + ') y el inserto no trae esos sitios en los extremos. Sin flancos no hay digestión dirigida del fragmento. ' + SAMBROOK,
        insert ? insert.line : design.line,
      ));
    }

    if (pair.length >= 2) {
      const a = pair[0];
      const b = pair[1];
      if (a.name !== b.name && a.overhang && a.overhang === b.overhang && a.end === b.end) {
        out.push(diagnostic(
          'W-DIGEST-SCAR',
          'warning',
          'W-DIGEST-SCAR: ' + a.name + ' y ' + b.name + ' de ' + designWhere(design) + ' son isocaudámeros (overhang ' + a.overhang + '). La ligación híbrida destruye ambos sitios de restricción y deja una cicatriz que ya no se puede recortar. ' + SAMBROOK + ' ' + REBASE,
          design.line,
          { enzymes: [a.name, b.name], overhang: a.overhang },
        ));
      } else if ((a.end === 'blunt' && b.end !== 'blunt') || (b.end === 'blunt' && a.end !== 'blunt')) {
        out.push(diagnostic(
          'W-DIGEST-COMPAT',
          'warning',
          'W-DIGEST-COMPAT: ' + a.name + ' (' + a.end + ') y ' + b.name + ' (' + b.end + ') de ' + designWhere(design) + ' mezclan extremo romo y cohesivo sin un plan de relleno. ' + SAMBROOK,
          design.line,
        ));
      } else if (a.end !== b.end) {
        out.push(diagnostic(
          'W-DIGEST-COMPAT',
          'warning',
          'W-DIGEST-COMPAT: ' + a.name + ' (' + a.end + (a.overhang ? ' ' + a.overhang : '') + ') y ' + b.name + ' (' + b.end + (b.overhang ? ' ' + b.overhang : '') + ') de ' + designWhere(design) + ' dejan extremos incompatibles. ' + SAMBROOK,
          design.line,
        ));
      }
    }

    if (vector && vector.dna && pair.length >= 2) {
      pair.forEach(function (enzyme) {
        const vHits = findSites(vector.dna, enzyme);
        if (!vHits.length) {
          out.push(diagnostic(
            'W-DIGEST-COMPAT',
            'warning',
            'W-DIGEST-COMPAT: el vector de ' + designWhere(design) + ' no contiene el sitio de ' + enzyme.name + '. ' + SAMBROOK,
            vector.line,
          ));
        }
      });
    }

    function scanMeth(seq, item) {
      if (!seq || !item) return;
      known.forEach(function (enzyme) {
        if (!enzyme.dam && !enzyme.dcm) return;
        findSites(seq, enzyme).forEach(function (hit) {
          const ctx = methContext(seq, enzyme, hit);
          if (!ctx) return;
          if (ctx.methylase === 'Dam' && !host.dam) return;
          if (ctx.methylase === 'Dcm' && !host.dcm) return;
          const hostNote = host.assumed
            ? 'huésped por defecto E. coli dam+/dcm+'
            : ('huésped ' + (design.host || host.token));
          out.push(diagnostic(
            'W-DIGEST-METH',
            'warning',
            'W-DIGEST-METH: ' + enzyme.name + ' en la posición ' + hit.pos + ' de ' + seqWhere(item) + ' de ' + designWhere(design) + ' queda afectado por ' + ctx.methylase + ' (' + ctx.motif + ', contexto ' + ctx.context + ') en ' + hostNote + '. Enlace conceptual con la regla 17 (MethylSens). ' + PALMER + ' ' + NEB_METH,
            item.line,
            { enzyme: enzyme.name, position: hit.pos, methylase: ctx.methylase },
          ));
        });
      });
    }
    scanMeth(dna, insert);
    if (vector) scanMeth(vector.dna, vector);

    const rec = known.map(function (enzyme) {
      return enzyme.name + ' ' + enzyme.site + ' corte ' + enzyme.cutFwd + '/' + enzyme.cutRev
        + ' ' + enzyme.end + (enzyme.overhang ? ' ' + enzyme.overhang : '');
    }).join('; ');
    const dirNote = directional ? 'direccional' : 'no direccional';
    const hostNote = design.host
      ? (' Huésped declarado (plegado): ' + design.host + '.')
      : ' Sin cepa declarada: se asume E. coli dam+/dcm+.';
    const roundedInternal = Math.round(internalCount);
    const roundedLen = dna ? Math.round(dna.length) : 0;
    out.push(diagnostic(
      'I-DIGEST',
      'info',
      'I-DIGEST: ' + designWhere(design) + '. Enzimas reconocidas: ' + (rec || 'ninguna de la tabla local') + '. Extremos ' + (pair.map(function (e) { return e.end; }).join(', ') || 'no evaluables') + '; clonación ' + dirNote + '. Inserto ' + roundedLen + ' nt; cortes internos ' + roundedInternal + '.' + hostNote + ' ' + LIMIT + ' ' + REBASE + ' ' + NOMEN + ' ' + SAMBROOK + ' ' + PALMER,
      design.line,
      { length: roundedLen, internal: roundedInternal, directional: directional },
    ));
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

  function hasDeclaredDigest(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredDigest: hasDeclaredDigest,
    lookupEnzyme: lookupEnzyme,
    findSites: findSites,
    hostMethyl: hostMethyl,
    revComp: revComp,
    ENZYMES: ENZYMES,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    REBASE: REBASE,
    NOMEN: NOMEN,
    SAMBROOK: SAMBROOK,
    PALMER: PALMER,
    NEB_METH: NEB_METH,
    LIMIT: LIMIT,
    CITE: CITE,
  };
});
