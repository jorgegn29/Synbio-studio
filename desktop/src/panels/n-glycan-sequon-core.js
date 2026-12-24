/* Auditoría local de sitios de N-glicosilación (sequones Asn-X-Ser/Thr)
   en proteínas recombinantes. Un sequon válido es N-X-S/T con X
   distinto de P. N-P-S/T no se glicosila y no cuenta como sequon
   válido. La regla 36 SignalPeptide cubre la secreción. La regla 45
   TranscriptFidelity cubre el procesamiento nuclear del pre-ARNm.
   Ninguna mira los sequones de N-glicosilación. Este módulo es una
   heurística local, determinista y sin red. No predice ocupación
   del sitio, ni tipo de glicano, ni accesibilidad 3D. La
   O-glicosilación queda fuera de alcance. No reescribe el diseño.

   Apertura:
   - bloque explícito `glycosylation`, `n_glycan`, `sequon` o
     `nglycosylation` (con o sin nombre).
   Un `cds`, `protein`, `sequence` o `host` genérico, solo, no abre
   la regla.

   Campos leídos en esos bloques:
   - secuencia: `sequence:`, `protein:`, `aa:`, `cds:`, `dna:`,
     `rna:`, `orf:`, `insert:`
   - huésped: `host:`, `organism:`, `chassis:`, `strain:`
   - necesidad: `required:`, `glycosylation:`
   - sitios esperados: `expected_sites:`, `sites:`
   - etiqueta: `tag:`, `linker:`, `tag_pos:`
   - sistema bacteriano: `system:`, `pgl:`, `glycosylation_system:`
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:`,
   `rna:`, `protein:` o `aa:`, o nombrar un `sequence nombre = "..."`
   del mismo archivo. El catálogo se resuelve PRIMERO; un valor vacío
   o solo con separadores no cuenta como secuencia. Los comentarios se
   anulan primero. La llave `{` puede ir en la línea siguiente. Un
   valor desnudo se corta en `^[ \t]+(?:<claves>)\s*[:=]`. Los nombres
   se pliegan con normalize('NFD') para aceptar tildes y plurales en
   español.

   Si el valor trae prefijo `dna:` / `rna:`, o si es claramente
   nucleotídico, se traduce con el código estándar antes de escanear.

   Heurísticas declaradas, porque los artículos no imprimen cada
   detalle como corte único:
   - Sequon válido: N-X-S/T con X ≠ P. Se informan posiciones
     1-indexed de la Asn.
   - N-P-S/T: aviso W-NGLY-PRO; no entra en el recuento válido.
   - Huésped procariota estándar (E. coli, B. subtilis) que no hace
     N-glicosilación eucariota: aviso W-NGLY-HOST solo si el diseño
     declara sequones necesarios (`required: true` /
     `glycosylation: required`). Las cepas de E. coli se reconocen
     por tokens (`BL21`, `BL21(DE3)`, `BL21(DE3) pLysS`, `DH5alpha`,
     `DH5α`, `DH5a`, `Rosetta`, `MG1655`, `K-12`, `TOP10`, `JM109`,
     `HB101`, `XL1-Blue`, y las equivalentes de DisulfideRedox y
     NDegron) en `host:`, `strain:`, `organism:` y `chassis:`.
     HEK293, CHO, levadura, Pichia y planta no avisan. Un sistema
     de glicosilación bacteriana (`pgl`, Campylobacter) tampoco
     avisa. Un huésped eucariota no se clasifica como E. coli.
   - Sitios esperados (`expected_sites:` / `sites:`) que no aparecen
     como sequon válido: W-NGLY-MISSING.
   - Sequon válido dentro de una etiqueta o un enlazador declarados,
     o creado en la junta etiqueta–proteína, cuando el diseño dice
     que no se quiere glicosilación extra: W-NGLY-TAG. Sin etiqueta
     no se inventa el aviso.
   - Sequon válido cuya Asn o el residuo +2 está a 1 residuo de una
     Cys: W-NGLY-CYS, heurística de posible interferencia con
     puentes, sin afirmar estructura 3D.
   - Caracteres inválidos: W-NGLY-CHARS.
   - I-NGLY: resumen con el número de sequones válidos cuando no hay
     avisos.

   Literatura:
   - Marshall RD. 1972. Annu. Rev. Biochem. 41:673-702.
     doi:10.1146/annurev.bi.41.070172.003325. Sequon Asn-X-Ser/Thr.
   - Bause E. 1983. Biochem. J. 209(2):331-336.
     doi:10.1042/bj2090331. La prolina en X inhibe la N-glicosilación.
   - Helenius A, Aebi M. 2004. Annu. Rev. Biochem. 73:1019-1049.
     doi:10.1146/annurev.biochem.73.011303.073752. N-glicanos en el
     retículo endoplásmico.

   Diagnósticos (source NGlycanSequon):
   - W-NGLY-PRO, W-NGLY-HOST, W-NGLY-MISSING, W-NGLY-TAG,
     W-NGLY-CYS, W-NGLY-CHARS
   - I-NGLY: resumen cuando no hay avisos.

   Límites: no predice ocupación del sitio, ni tipo de glicano, ni
   accesibilidad 3D. O-glicosilación fuera de alcance. Heurística
   local, sin red. No reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioNGlycanSequon = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MARSHALL = 'Marshall RD. 1972. Annu. Rev. Biochem. 41:673-702. doi:10.1146/annurev.bi.41.070172.003325: el sequon de N-glicosilación es Asn-X-Ser/Thr.';
  const BAUSE = 'Bause E. 1983. Biochem. J. 209(2):331-336. doi:10.1042/bj2090331: la prolina en X del sequon inhibe la N-glicosilación.';
  const HELENIUS = 'Helenius A, Aebi M. 2004. Annu. Rev. Biochem. 73:1019-1049. doi:10.1146/annurev.biochem.73.011303.073752: los N-glicanos se añaden en el retículo y participan en el plegamiento.';
  const LIMIT = 'Heurística local: no predice ocupación del sitio, ni tipo de glicano, ni accesibilidad 3D. La O-glicosilación queda fuera de alcance. Sin red. No reescribe la secuencia.';

  const CITE = {
    marshall: MARSHALL,
    bause: BAUSE,
    helenius: HELENIUS,
    limit: LIMIT,
  };

  const CODON = {
    TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L',
    TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S',
    TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*',
    TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W',
    CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L',
    CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P',
    CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q',
    CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R',
    ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M',
    ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T',
    AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K',
    AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R',
    GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V',
    GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A',
    GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E',
    GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G',
  };

  const AA = 'ACDEFGHIKLMNPQRSTVWY';

  const FIELD_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, rna: true,
    orf: true, insert: true, seq: true,
    host: true, organism: true, chassis: true, strain: true,
    required: true, glycosylation: true, n_glycan: true,
    expected_sites: true, sites: true, expected: true,
    tag: true, linker: true, tag_pos: true, tag_position: true, terminus: true,
    extra: true, unwanted: true, avoid: true, extra_glycosylation: true,
    avoid_glycosylation: true, glycosylation_extra: true,
    system: true, pgl: true, glycosylation_system: true, pathway: true,
    name: true,
  };

  const SEQ_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, rna: true,
    orf: true, insert: true, seq: true,
  };

  const HOST_KEYS = { host: true, organism: true, chassis: true, strain: true };
  const SITE_KEYS = { expected_sites: true, sites: true, expected: true };
  const TAG_KEYS = { tag: true, linker: true };
  const POS_KEYS = { tag_pos: true, tag_position: true, terminus: true };
  const SYS_KEYS = { system: true, pgl: true, glycosylation_system: true, pathway: true };

  const OPEN_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, rna: true,
    orf: true, insert: true, seq: true,
    host: true, organism: true, chassis: true, strain: true,
    required: true, glycosylation: true, n_glycan: true,
    expected_sites: true, sites: true, expected: true,
    tag: true, linker: true, tag_pos: true,
    system: true, pgl: true, glycosylation_system: true,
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
    const pref = /^(dna|rna|protein|aa)\s*:\s*/i.exec(compact);
    if (!pref) return { prefix: '', body: compact };
    const kind = pref[1].toLowerCase();
    return { prefix: kind === 'aa' ? 'protein' : kind, body: compact.slice(pref[0].length).trim() };
  }

  function translateDna(dna) {
    const src = String(dna || '').replace(/U/g, 'T').toUpperCase();
    let aa = '';
    for (let i = 0; i + 2 < src.length; i += 3) {
      const codon = src.slice(i, i + 3);
      aa += Object.prototype.hasOwnProperty.call(CODON, codon) ? CODON[codon] : 'X';
    }
    return aa;
  }

  function looksCoding(compact, key, prefix) {
    if (prefix === 'dna' || prefix === 'rna') return true;
    if (prefix === 'protein') return false;
    if (key === 'protein' || key === 'aa') return false;
    if ((key === 'cds' || key === 'dna' || key === 'rna' || key === 'orf') && /^[ACGTU]+$/.test(compact)) return true;
    if (!/^[ACGTU]+$/.test(compact)) return false;
    return compact.length >= 9 && compact.length % 3 === 0 && /^(ATG|AUG)/.test(compact);
  }

  function resolveSeq(raw, catalog, key) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const ref = named != null ? token : '';
    const stripped = stripPrefix(source);
    if (!declaredContent(stripped.body)) {
      return {
        raw: token, empty: true, protein: '', compact: '', bad: [], ref: ref,
        coding: false, prefix: stripped.prefix,
      };
    }
    const compact = compactSeq(stripped.body);
    const coding = looksCoding(compact, key || '', stripped.prefix);
    const bad = [];
    if (coding) {
      const nucleic = compact.replace(/U/g, 'T');
      for (let i = 0; i < nucleic.length; i += 1) {
        const ch = nucleic.charAt(i);
        if (!/[ACGT]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
      }
      const dna = bad.length ? '' : nucleic;
      let protein = dna ? translateDna(dna) : '';
      protein = protein.replace(/\*+$/g, '');
      const aaBad = [];
      for (let i = 0; i < protein.length; i += 1) {
        const ch = protein.charAt(i);
        if (AA.indexOf(ch) < 0 && aaBad.indexOf(ch) < 0) aaBad.push(ch);
      }
      return {
        raw: token,
        empty: false,
        protein: protein,
        compact: compact,
        bad: bad.concat(aaBad.filter(function (ch) { return bad.indexOf(ch) < 0; })),
        ref: ref,
        coding: true,
        prefix: stripped.prefix,
        dna: dna,
      };
    }
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (AA.indexOf(ch) < 0 && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return {
      raw: token,
      empty: false,
      protein: compact,
      compact: compact,
      bad: bad,
      ref: ref,
      coding: false,
      prefix: stripped.prefix,
    };
  }

  function hostClass(token) {
    const t = blobOf(token);
    if (!t) return 'unknown';
    if (/\b(pgl|campylobacter|jejuni)\b/.test(t)) return 'bacterial_glycan';
    if (/\b(hek293[a-z0-9]*|hek|cho|hela|human|humano|humana|mammal|mammalian|mamifero|mamiferos|mouse|murine)\b/.test(t)) {
      return 'mammal';
    }
    if (/\b(s cerevisiae|saccharomyces|pichia|pastoris|komagataella|yeast|yeasts|levadura|levaduras)\b/.test(t)) {
      return 'yeast';
    }
    if (/\b(plant|plants|planta|plantas|arabidopsis|nicotiana|benthamiana|thaliana)\b/.test(t)) {
      return 'plant';
    }
    if (/\b(bl21|k 12|k12|dh5alpha|dh5a|dh5|mg1655|dh10b|top10|jm109|hb101|xl1|origami|shuffle|rosetta|cydisco|hms174|tuner)\b/.test(t)
      || /\b(e coli|escherichia|ecoli|b subtilis|bacillus subtilis|subtilis|bacteria|bacterias|bacterial|procariota|procariotas|prokaryote|prokaryotic)\b/.test(t)) {
      return 'prokaryote';
    }
    return 'unknown';
  }

  function isEukaryoteGlycan(kind) {
    return kind === 'mammal' || kind === 'yeast' || kind === 'plant';
  }

  function truthy(raw) {
    const t = blobOf(raw);
    return t === 'true' || t === 'yes' || t === 'si' || t === '1' || t === 'required'
      || t === 'necesaria' || t === 'necesario' || t === 'obligatoria' || t === 'obligatorio';
  }

  function falsy(raw) {
    const t = blobOf(raw);
    return t === 'false' || t === 'no' || t === '0' || t === 'none' || t === 'ninguna'
      || t === 'avoid' || t === 'evitar' || t === 'unwanted' || t === 'off';
  }

  function requiredGlycan(design) {
    if (design.requiredDeclared && truthy(design.required)) return true;
    const g = blobOf(design.glycosylation);
    if (!g) return false;
    if (g === 'required' || g === 'necesaria' || g === 'necesario' || g === 'obligatoria'
      || g === 'obligatorio' || g === 'yes' || g === 'true' || g === 'si') return true;
    return false;
  }

  function unwantedExtra(design) {
    if (design.unwantedDeclared && truthy(design.unwanted)) return true;
    if (design.avoidDeclared && truthy(design.avoid)) return true;
    if (design.extraDeclared && falsy(design.extra)) return true;
    const g = blobOf(design.glycosylation);
    if (g === 'none' || g === 'ninguna' || g === 'avoid' || g === 'evitar'
      || g === 'unwanted' || g === 'false' || g === 'no' || g === 'off') return true;
    const n = blobOf(design.nGlycan);
    if (n === 'none' || n === 'avoid' || n === 'unwanted' || n === 'false' || n === 'no') return true;
    return false;
  }

  function bacterialSystem(design) {
    const blob = blobOf([design.system, design.pgl, design.glycosylationSystem, design.pathway, design.host].filter(Boolean).join(' '));
    if (!blob) return false;
    if (/\b(pgl|campylobacter|jejuni)\b/.test(blob)) return true;
    if (design.pglDeclared && (truthy(design.pgl) || blobOf(design.pgl) === 'pgl')) return true;
    return false;
  }

  function tagSide(raw) {
    const t = blobOf(raw);
    if (!t) return '';
    if (/\b(n|nterm|n terminal|nterminal|amino|n extremo)\b/.test(t) || t === 'n') return 'n';
    if (/\b(c|cterm|c terminal|cterminal|carboxy|c extremo)\b/.test(t) || t === 'c') return 'c';
    return '';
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

  function scanSequons(protein) {
    const valid = [];
    const pro = [];
    const src = String(protein || '');
    for (let i = 0; i + 2 < src.length; i += 1) {
      if (src.charAt(i) !== 'N') continue;
      const x = src.charAt(i + 1);
      const st = src.charAt(i + 2);
      if (st !== 'S' && st !== 'T') continue;
      const hit = {
        position: i + 1,
        motif: src.slice(i, i + 3),
        x: x,
        st: st,
      };
      if (x === 'P') pro.push(hit);
      else valid.push(hit);
    }
    return { valid: valid, pro: pro };
  }

  function positionsText(hits) {
    if (!hits.length) return 'ninguna';
    return hits.map(function (hit) { return String(hit.position) + ' (' + hit.motif + ')'; }).join(', ');
  }

  function parseSites(raw) {
    const text = String(raw || '');
    const items = [];
    const parts = text.split(/[,\s;|]+/).filter(Boolean);
    parts.forEach(function (part) {
      const token = cleanToken(part).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!token) return;
      if (/^\d+$/.test(token)) {
        items.push({ kind: 'pos', position: Number(token), raw: part });
        return;
      }
      if (/^[ACDEFGHIKLMNPQRSTVWY]{3}$/.test(token)) {
        items.push({ kind: 'motif', motif: token, raw: part });
        return;
      }
      items.push({ kind: 'other', raw: part, token: token });
    });
    return items;
  }

  function siteFound(item, protein, valid) {
    if (item.kind === 'pos') {
      return valid.some(function (hit) { return hit.position === item.position; });
    }
    if (item.kind === 'motif') {
      if (item.motif.charAt(0) !== 'N') return protein.indexOf(item.motif) >= 0
        && valid.some(function (hit) { return hit.motif === item.motif; });
      return valid.some(function (hit) { return hit.motif === item.motif; });
    }
    return false;
  }

  function cysNear(protein, hit) {
    const src = String(protein || '');
    const asn = hit.position - 1;
    const plus2 = asn + 2;
    const near = [];
    function consider(idx, label) {
      if (idx < 0 || idx >= src.length) return;
      if (src.charAt(idx) === 'C') near.push(label + ' en ' + (idx + 1));
    }
    consider(asn - 1, 'Cys junto a la Asn');
    consider(asn + 1, 'Cys junto a la Asn');
    consider(plus2 - 1, 'Cys junto al residuo +2');
    consider(plus2 + 1, 'Cys junto al residuo +2');
    return near;
  }

  function junctionSequons(tagProtein, protein, side) {
    const tag = String(tagProtein || '');
    const prot = String(protein || '');
    if (!tag || !prot) return [];
    const assembled = side === 'c' ? prot + tag : tag + prot;
    const scan = scanSequons(assembled);
    const tagLen = tag.length;
    return scan.valid.filter(function (hit) {
      const start = hit.position - 1;
      const end = start + 2;
      if (side === 'c') return start < prot.length && end >= prot.length;
      return start < tagLen && end >= tagLen;
    }).map(function (hit) {
      return Object.assign({}, hit, { assembled: assembled, side: side || 'n' });
    });
  }

  function fileHost(source) {
    const re = /^\s*(organism|host|chassis|strain|codon_host)\s*[:=]\s*["']?([^"'\n,}]+)/gim;
    let match;
    let found = '';
    while ((match = re.exec(source))) {
      if (!found) found = match[2].trim();
      if (match[1].toLowerCase() === 'organism' || match[1].toLowerCase() === 'host') {
        found = match[2].trim();
        break;
      }
    }
    return found;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(nglycosylation|n_glycan|glycosylation|sequon)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    const fallbackHost = fileHost(source);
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
        host: '',
        required: '',
        requiredDeclared: false,
        glycosylation: '',
        nGlycan: '',
        sitesRaw: '',
        sitesDeclared: false,
        tag: null,
        linker: null,
        tagPos: '',
        extra: '',
        extraDeclared: false,
        unwanted: '',
        unwantedDeclared: false,
        avoid: '',
        avoidDeclared: false,
        system: '',
        pgl: '',
        pglDeclared: false,
        glycosylationSystem: '',
        pathway: '',
      };
      let opened = false;
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !design.host) {
          const token = cleanToken(field.raw);
          if (declaredContent(token)) {
            design.host = token;
            opened = true;
          }
          return;
        }
        if (SEQ_KEYS[field.key] && !design.sequence) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (!resolved.empty) {
            design.sequence = resolved;
            opened = true;
          }
          return;
        }
        if (field.key === 'required') {
          design.requiredDeclared = true;
          design.required = cleanToken(field.raw);
          if (declaredContent(design.required)) opened = true;
          return;
        }
        if (field.key === 'glycosylation') {
          design.glycosylation = cleanToken(field.raw);
          if (declaredContent(design.glycosylation)) opened = true;
          return;
        }
        if (field.key === 'n_glycan') {
          design.nGlycan = cleanToken(field.raw);
          if (declaredContent(design.nGlycan)) opened = true;
          return;
        }
        if (SITE_KEYS[field.key]) {
          design.sitesDeclared = true;
          design.sitesRaw = [design.sitesRaw, cleanToken(field.raw)].filter(Boolean).join(', ');
          if (declaredContent(design.sitesRaw)) opened = true;
          return;
        }
        if (TAG_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key === 'linker' ? 'protein' : field.key);
          if (!resolved.empty) {
            if (field.key === 'linker') design.linker = resolved;
            else design.tag = resolved;
            opened = true;
          }
          return;
        }
        if (POS_KEYS[field.key] && !design.tagPos) {
          design.tagPos = cleanToken(field.raw);
          return;
        }
        if (field.key === 'extra' || field.key === 'extra_glycosylation' || field.key === 'glycosylation_extra') {
          design.extraDeclared = true;
          design.extra = cleanToken(field.raw);
          return;
        }
        if (field.key === 'unwanted') {
          design.unwantedDeclared = true;
          design.unwanted = cleanToken(field.raw);
          return;
        }
        if (field.key === 'avoid' || field.key === 'avoid_glycosylation') {
          design.avoidDeclared = true;
          design.avoid = cleanToken(field.raw);
          return;
        }
        if (SYS_KEYS[field.key]) {
          if (field.key === 'pgl') {
            design.pglDeclared = true;
            design.pgl = cleanToken(field.raw) || 'pgl';
          } else if (field.key === 'system' && !design.system) design.system = cleanToken(field.raw);
          else if (field.key === 'glycosylation_system' && !design.glycosylationSystem) {
            design.glycosylationSystem = cleanToken(field.raw);
          } else if (field.key === 'pathway' && !design.pathway) design.pathway = cleanToken(field.raw);
          if (declaredContent(cleanToken(field.raw) || field.key)) opened = true;
        }
      });
      if (!design.host) design.host = fallbackHost;
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const seq = design.sequence;
    const protein = seq ? seq.protein : '';
    const hostKind = hostClass(design.host);
    const scan = scanSequons(protein);
    const validCount = Math.round(scan.valid.length);

    if (seq && seq.bad && seq.bad.length) {
      out.push(diagnostic(
        'W-NGLY-CHARS',
        'warning',
        'W-NGLY-CHARS: la secuencia del ' + where + ' tiene caracteres fuera del alfabeto ('
          + seq.bad.join(', ') + '). ' + LIMIT,
        line,
        { bad: seq.bad.slice() },
      ));
    }
    if (design.tag && design.tag.bad && design.tag.bad.length) {
      out.push(diagnostic(
        'W-NGLY-CHARS',
        'warning',
        'W-NGLY-CHARS: la etiqueta del ' + where + ' tiene caracteres fuera del alfabeto ('
          + design.tag.bad.join(', ') + '). ' + LIMIT,
        line,
      ));
    }
    if (design.linker && design.linker.bad && design.linker.bad.length) {
      out.push(diagnostic(
        'W-NGLY-CHARS',
        'warning',
        'W-NGLY-CHARS: el enlazador del ' + where + ' tiene caracteres fuera del alfabeto ('
          + design.linker.bad.join(', ') + '). ' + LIMIT,
        line,
      ));
    }

    scan.pro.forEach(function (hit) {
      out.push(diagnostic(
        'W-NGLY-PRO',
        'warning',
        'W-NGLY-PRO: el motivo ' + hit.motif + ' en la posición ' + hit.position
          + ' del ' + where + ' tiene prolina en X y no se glicosila; no cuenta como sequon válido. '
          + BAUSE + ' ' + LIMIT,
        line,
        { position: hit.position, motif: hit.motif },
      ));
    });

    if (requiredGlycan(design) && validCount > 0 && hostKind === 'prokaryote' && !bacterialSystem(design)) {
      out.push(diagnostic(
        'W-NGLY-HOST',
        'warning',
        'W-NGLY-HOST: el ' + where + ' declara sequones necesarios y hay ' + validCount
          + ' sequon' + (validCount === 1 ? '' : 'es') + ' válido' + (validCount === 1 ? '' : 's')
          + ' en un huésped procariota estándar (' + (design.host || 'procariota')
          + ') que no hace N-glicosilación eucariota. ' + HELENIUS + ' ' + LIMIT,
        line,
        { host: design.host, count: validCount },
      ));
    }

    if (design.sitesDeclared && declaredContent(design.sitesRaw)) {
      const expected = parseSites(design.sitesRaw);
      expected.forEach(function (item) {
        if (siteFound(item, protein, scan.valid)) return;
        const label = item.kind === 'pos' ? ('posición ' + item.position)
          : item.kind === 'motif' ? ('motivo ' + item.motif)
            : ('sitio ' + item.raw);
        out.push(diagnostic(
          'W-NGLY-MISSING',
          'warning',
          'W-NGLY-MISSING: el ' + where + ' declara el sitio esperado ' + label
            + ' y no aparece como sequon válido N-X-S/T (X ≠ P) en la secuencia. '
            + MARSHALL + ' ' + LIMIT,
          line,
          { site: item },
        ));
      });
    }

    if (unwantedExtra(design) && (design.tag || design.linker)) {
      const pieces = [];
      if (design.tag && design.tag.protein) pieces.push({ kind: 'etiqueta', protein: design.tag.protein });
      if (design.linker && design.linker.protein) pieces.push({ kind: 'enlazador', protein: design.linker.protein });
      pieces.forEach(function (piece) {
        const inner = scanSequons(piece.protein);
        inner.valid.forEach(function (hit) {
          out.push(diagnostic(
            'W-NGLY-TAG',
            'warning',
            'W-NGLY-TAG: hay un sequon válido ' + hit.motif + ' en la posición ' + hit.position
              + ' de la ' + piece.kind + ' declarada del ' + where
              + ', y el diseño dice que no se quiere glicosilación extra. ' + MARSHALL + ' ' + LIMIT,
            line,
            { position: hit.position, motif: hit.motif, where: piece.kind },
          ));
        });
      });
      const side = tagSide(design.tagPos);
      const tagProt = design.tag && design.tag.protein ? design.tag.protein : '';
      const sides = side ? [side] : (tagProt && protein ? ['n', 'c'] : []);
      sides.forEach(function (which) {
        junctionSequons(tagProt, protein, which).forEach(function (hit) {
          out.push(diagnostic(
            'W-NGLY-TAG',
            'warning',
            'W-NGLY-TAG: la junta ' + (which === 'c' ? 'proteína–etiqueta' : 'etiqueta–proteína')
              + ' del ' + where + ' introduce el sequon válido ' + hit.motif
              + ', y el diseño dice que no se quiere glicosilación extra. ' + MARSHALL + ' ' + LIMIT,
            line,
            { motif: hit.motif, junction: which },
          ));
        });
      });
      if (design.linker && design.linker.protein && protein) {
        const linkSides = side ? [side] : ['n', 'c'];
        linkSides.forEach(function (which) {
          junctionSequons(design.linker.protein, protein, which).forEach(function (hit) {
            out.push(diagnostic(
              'W-NGLY-TAG',
              'warning',
              'W-NGLY-TAG: la junta enlazador–proteína del ' + where + ' introduce el sequon válido '
                + hit.motif + ', y el diseño dice que no se quiere glicosilación extra. '
                + MARSHALL + ' ' + LIMIT,
              line,
            ));
          });
        });
      }
    }

    scan.valid.forEach(function (hit) {
      const near = cysNear(protein, hit);
      if (!near.length) return;
      out.push(diagnostic(
        'W-NGLY-CYS',
        'warning',
        'W-NGLY-CYS: el sequon válido ' + hit.motif + ' en la posición ' + hit.position
          + ' del ' + where + ' tiene ' + near.join(' y ')
          + '. Es una heurística de posible interferencia con puentes; no se afirma estructura 3D. '
          + LIMIT,
        line,
        { position: hit.position, motif: hit.motif },
      ));
    });

    const warnings = out.filter(function (item) { return item.severity !== 'info'; });
    if (!warnings.length) {
      out.push(diagnostic(
        'I-NGLY',
        'info',
        'I-NGLY: el ' + where + ' tiene ' + validCount + ' sequon'
          + (validCount === 1 ? '' : 'es') + ' válido' + (validCount === 1 ? '' : 's')
          + ' N-X-S/T (X ≠ P)'
          + (validCount ? ' en ' + positionsText(scan.valid) : '')
          + '. Huésped: ' + (design.host || 'no declarado')
          + '. ' + LIMIT + ' ' + MARSHALL + ' ' + HELENIUS,
        line,
        { count: validCount, positions: scan.valid.map(function (hit) { return hit.position; }) },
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

  function hasDeclaredNGlycan(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredNGlycan: hasDeclaredNGlycan,
    hostClass: hostClass,
    scanSequons: scanSequons,
    translateDna: translateDna,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    MARSHALL: MARSHALL,
    BAUSE: BAUSE,
    HELENIUS: HELENIUS,
  };
});
