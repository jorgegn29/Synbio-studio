/* Auditoría local de recombinasas sitio-específicas, integrasas de
   serina y landing pads. La regla 28 Golden Gate cubre overhangs de
   4 nt. La regla 35 HomologyArm cubre brazos HDR. Ninguna mira el
   dinucleótido central de attB/attP, la polaridad de hebra, el
   cofactor RDF, la geometría de los sitios ni la cicatriz
   recombinante. Este módulo es una heurística local, determinista y
   sin red. No predice eficiencia de integración, no modela la
   sinapsis en 3D y no valida en laboratorio húmedo. No reescribe
   el diseño.

   Apertura:
   - bloque explícito `recombinase`, `integrase`, `landing_pad`,
     `rmce` o `site_recombination` (con o sin nombre) con contenido
     real (campos reconocidos).
   Un bloque vacío, comentado, un `gene`, un `circuit` o una
   `sequence` suelta no abre la regla.

   Campos leídos:
   - enzima: `enzyme:`, `integrase:`, `recombinase:`, `system:`
   - operación: `operation:`, `reaction:`, `intent:`
   - sitios: `attB:`, `attP:`, `attL:`, `attR:`, `attB2:`, `attP2:`,
     `lox:`, `lox_left:`, `lox_right:`, `lox1:`, `lox2:`, `frt:`,
     `frt_left:`, `frt_right:`, `site:`, `sites:`
   - CDN: `cdn:`, `cdn_b:`, `cdn_p:`, `overlap:`
   - polaridad: `strand:`, `attB_strand:`, `attP_strand:`,
     `orientation:`, `polarity:`
   - RDF: `rdf:`, `gp47:`, `gp3:`, `directionality:`
   - geometría: `spacing:`, `distance:`, `gap:`, `attB_pos:`,
     `attP_pos:`
   - marco: `in_frame:`, `junction:`, `coding:`, `frame:`
   - bloqueo: `unidirectional:`, `irreversible:`, `lock:`
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:`
   o `rna:`, o nombrar un `sequence nombre = "..."` del mismo
   archivo. El catálogo se resuelve PRIMERO; un valor vacío o solo
   con separadores no cuenta. Los comentarios se anulan primero.
   La llave `{` puede ir en la línea siguiente. Un valor desnudo
   se corta en `^[ \t]+(?:<claves>)\s*[:=]`. Los nombres se pliegan
   con normalize('NFD').

   Heurísticas declaradas:
   - CDN palindrómico (AT, TA, CG, GC): pierde la direccionalidad.
     El CDN se lee en el núcleo canónico de la integrasa, aceptando
     bases flanqueantes. Si el sitio es demasiado corto o el núcleo
     no se localiza con certeza, no se inventa un desajuste de CDN.
   - attB y attP emparejados deben compartir el mismo CDN.
     En RMCE también se compara el segundo par (`cdn_b2` / `cdn_p2`).
   - CDN y su complemento inverso (GT frente a AC) en el mismo
     constructo o RMCE colisionan.
   - Polaridad igual (repetición directa) favorece escisión;
     polaridad opuesta favorece inversión.
   - attL+attR sin el RDF cognado (gp47 en Bxb1, gp3 en PhiC31)
     no escinde. attB+attP con RDF activo inhibe la integración.
   - Longitud mínima: Bxb1 attB 38 / attP 48; PhiC31 34 / 39;
     TP901-1 31 / 50. lox y FRT funcionales miden 34 pb.
   - Espaciado intramolecular < 100 pb: impedimento estérico.
     < 50 pb es error; 50–99 pb es aviso. 100 no avisa.
   - loxP × lox511: reactividad cruzada parcial. Un bloqueo
     unidireccional declarado sin lox71+lox66 avisa de
     reversibilidad en equilibrio.
   - Cicatriz: se reconstruye attL/attR o el lox residual. Si
     `in_frame: true` o `junction: coding`, un cambio de marco
     (`length % 3 !== 0`) o un codón de parada interno es error.

   Literatura:
   - Ghosh P, Kim AI, Hatfull GF. 2003. Mol. Cell 12:1101-1111.
     doi:10.1016/S1097-2765(03)00444-1. El CDN no palindrómico
     fija la orientación de Bxb1. attB mínimo 38 pb, attP 48 pb.
   - Singh S, Ghosh P, Hatfull GF. 2013. Nucleic Acids Res.
     41:8345-8356. doi:10.1093/nar/gkt580. Direccionalidad y RDF.
   - Ghosh P, Wasil LR, Hatfull GF. 2006. PLoS Biol. 4:e186.
     doi:10.1371/journal.pbio.0040186. Bxb1 gp47.
   - Groth AC, Olivares EC, Thyagarajan B, Calos MP. 2000.
     Proc. Natl. Acad. Sci. USA 97:5995-6000.
     doi:10.1073/pnas.090527097. PhiC31 attB 34 pb, attP 39 pb.
   - Stoll SM, Ginsburg DS, Calos MP. 2002. J. Bacteriol.
     184:3657-3663. doi:10.1128/JB.184.13.3657-3663.2002.
     TP901-1 attB 31 pb, attP 50 pb.
   - Breuner A, Brondsted L, Hammer K. 2001. Microbiology
     147:2051-2063. El solape de TP901-1 es el dinucleótido TC.
   - Albert H, Dale EC, Lee E, Ow DW. 1995. Plant J. 7:649-659.
     doi:10.1046/j.1365-313X.1995.7040649.x. lox66/lox71.
   - Lee G, Saito I. 1998. Gene 216:55-65. Espaciador de lox.
   - Soma T et al. 2026. Mol. Cell 86:2247-2262.
     doi:10.1016/j.molcel.2026.05.018. Estructura de Bxb1.
   - Fauser F et al. 2026. Nat. Biotechnol.
     doi:10.1038/s41587-026-03186-1. Integrasas de serina
     redirigidas para integración en células humanas.
   - Kim H et al. 2026. Nucleic Acids Res. 54:gkaf1444.
     doi:10.1093/nar/gkaf1444. Landing pads compactos.

   Diagnósticos (source RecombinaseCircuit):
   - E-REC, W-REC, I-REC.

   Límites: heurística local, sin red, sin validación en
   laboratorio húmedo. No reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioRecombinaseCircuit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_SPACING = 100;
  const HARD_SPACING = 50;
  const LOX_LEN = 34;

  const GHOSH = 'Ghosh P, Kim AI, Hatfull GF. 2003. Mol. Cell 12:1101-1111. doi:10.1016/S1097-2765(03)00444-1: el dinucleótido central no palindrómico fija la orientación de Bxb1; attB mínimo 38 pb y attP 48 pb.';
  const SINGH = 'Singh S, Ghosh P, Hatfull GF. 2013. Nucleic Acids Res. 41:8345-8356. doi:10.1093/nar/gkt580: la direccionalidad de las integrasas de serina depende del RDF; gp47 en Bxb1 y gp3 en PhiC31.';
  const GHOSH06 = 'Ghosh P, Wasil LR, Hatfull GF. 2006. PLoS Biol. 4:e186. doi:10.1371/journal.pbio.0040186: Bxb1 gp47 es el RDF de la escisión attL × attR e inhibe attB × attP.';
  const GROTH = 'Groth AC, Olivares EC, Thyagarajan B, Calos MP. 2000. Proc. Natl. Acad. Sci. USA 97:5995-6000. doi:10.1073/pnas.090527097: PhiC31 attB mínimo 34 pb y attP 39 pb.';
  const STOLL = 'Stoll SM, Ginsburg DS, Calos MP. 2002. J. Bacteriol. 184:3657-3663. doi:10.1128/JB.184.13.3657-3663.2002: TP901-1 attB mínimo 31 pb y attP 50 pb.';
  const BREUNER = 'Breuner A, Brondsted L, Hammer K. 2001. Microbiology 147:2051-2063: el solape de TP901-1 es el dinucleótido TC.';
  const ALBERT = 'Albert H, Dale EC, Lee E, Ow DW. 1995. Plant J. 7:649-659. doi:10.1046/j.1365-313X.1995.7040649.x: lox66 y lox71 dejan un lox72 poco reactivo y sesgan la recombinación.';
  const LEE = 'Lee G, Saito I. 1998. Gene 216:55-65. doi:10.1016/S0378-1119(98)00325-4: el espaciador de 8 pb de lox fija la compatibilidad; lox511 conserva reactividad residual con loxP.';
  const SOMA = 'Soma T, Hiraizumi M, Fell CW et al. 2026. Mol. Cell 86:2247-2262. doi:10.1016/j.molcel.2026.05.018: estructuras del complejo sináptico de Bxb1.';
  const FAUSER = 'Fauser F, Arangundy-Franklin S, Davis JE et al. 2026. Nat. Biotechnol. doi:10.1038/s41587-026-03186-1: integrasas de serina redirigidas para integrar ADN grande en células humanas.';
  const KIM = 'Kim H et al. 2026. Nucleic Acids Res. 54:gkaf1444. doi:10.1093/nar/gkaf1444: landing pads compactos y variantes de recombinasa para integración de ADN grande.';
  const LIMIT = 'Heurística local, sin red, sin validación en laboratorio húmedo. No predice eficiencia de integración ni modela la sinapsis en 3D. No reescribe la secuencia.';

  const CITE = {
    ghosh: GHOSH,
    singh: SINGH,
    ghosh06: GHOSH06,
    groth: GROTH,
    stoll: STOLL,
    breuner: BREUNER,
    albert: ALBERT,
    lee: LEE,
    soma: SOMA,
    fauser: FAUSER,
    kim: KIM,
    limit: LIMIT,
  };

  const FIELD_KEYS = {
    enzyme: true, integrase: true, recombinase: true, system: true, name: true,
    operation: true, reaction: true, intent: true, mode: true,
    attb: true, attp: true, attl: true, attr: true, attb2: true, attp2: true,
    attl2: true, attr2: true, att_b: true, att_p: true, att_l: true, att_r: true,
    lox: true, lox_left: true, lox_right: true, lox1: true, lox2: true,
    loxp: true, frt: true, frt_left: true, frt_right: true, frt1: true, frt2: true,
    site: true, sites: true, sequence: true, dna: true, insert: true, cassette: true,
    cdn: true, cdn_b: true, cdn_p: true, cdn_b2: true, cdn_p2: true, overlap: true,
    strand: true, attb_strand: true, attp_strand: true, attl_strand: true,
    attr_strand: true, orientation: true, polarity: true, strands: true,
    rdf: true, gp47: true, gp3: true, directionality: true, cofactor: true,
    spacing: true, distance: true, gap: true, attb_pos: true, attp_pos: true,
    pos: true, positions: true,
    in_frame: true, junction: true, coding: true, frame: true,
    unidirectional: true, irreversible: true, lock: true, directional: true,
    host: true, organism: true, chassis: true,
  };

  const OPEN_KEYS = {
    enzyme: true, integrase: true, recombinase: true, system: true,
    operation: true, reaction: true, intent: true,
    attb: true, attp: true, attl: true, attr: true, attb2: true, attp2: true,
    lox: true, lox_left: true, lox_right: true, lox1: true, lox2: true, loxp: true,
    frt: true, frt_left: true, frt_right: true, site: true, sites: true,
    sequence: true, dna: true, insert: true, cassette: true,
    cdn: true, rdf: true, gp47: true, gp3: true, spacing: true,
    in_frame: true, junction: true, unidirectional: true,
  };

  const ENZYMES = {
    bxb1: { family: 'serine', key: 'bxb1', label: 'Bxb1', minB: 38, minP: 48, cdn: 'GT', rdf: ['gp47', '47'], cite: GHOSH },
    phic31: { family: 'serine', key: 'phic31', label: 'PhiC31', minB: 34, minP: 39, cdn: 'TT', rdf: ['gp3', '3'], cite: GROTH },
    phic31phi: { family: 'serine', key: 'phic31', label: 'PhiC31', minB: 34, minP: 39, cdn: 'TT', rdf: ['gp3', '3'], cite: GROTH },
    tp901: { family: 'serine', key: 'tp901', label: 'TP901-1', minB: 31, minP: 50, cdn: 'TC', rdf: ['orf1', 'tp901-rdf'], cite: STOLL },
    tp9011: { family: 'serine', key: 'tp901', label: 'TP901-1', minB: 31, minP: 50, cdn: 'TC', rdf: ['orf1', 'tp901-rdf'], cite: STOLL },
    cre: { family: 'tyrosine', key: 'cre', label: 'Cre', minB: 34, minP: 34, cdn: '', rdf: [], cite: LEE },
    flp: { family: 'tyrosine', key: 'flp', label: 'Flp', minB: 34, minP: 34, cdn: '', rdf: [], cite: LEE },
  };

  const CANON = {
    bxb1_attb: 'GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATCAT',
    bxb1_attp: 'GGTTTGTCTGGTCAACCACCGCGGTCTCAGTGGTGTACGGTACAAACC',
    phic31_attb: 'TGCGGGTGCCAGGGCGTGCCCTTGGGCTCCCCGG',
    phic31_attp: 'CCCCAACTGGGGTAACCTTTGAGTTCTCTCAGTTGGGGG',
    tp901_attb: 'GCCAACACAATTAACATCTCAATCAAGGTAA',
    tp901_attp: 'TTTTATTTCGTTTATTTCAATTAAGGTAACTAAAAAACTCCTTTTAATTT',
    loxp: 'ATAACTTCGTATAATGTATGCTATACGAAGTTAT',
    lox2272: 'ATAACTTCGTATAATGTGTACTATACGAAGTTAT',
    lox511: 'ATAACTTCGTATAATGTATACTATACGAAGTTAT',
    loxn: 'ATAACTTCGTATAGTATACCTTATACGAAGTTAT',
    lox66: 'ATAACTTCGTATAATGTATGCTATACGAACGGTA',
    lox71: 'TACCGTTCGTATAATGTATGCTATACGAAGTTAT',
    lox72: 'TACCGTTCGTATAATGTATGCTATACGAACGGTA',
    frt: 'GAAGTTCCTATTCTCTAGAAAGTATAGGAACTTC',
    f3: 'GAAGTTCCTATTCTTCAAATAGTATAGGAACTTC',
    f5: 'GAAGTTCCTATTCTTCAAAAAGTATAGGAACTTC',
  };

  const LOX_SPACER = {
    loxp: 'ATGTATGC',
    lox2272: 'ATGTGTAC',
    lox511: 'ATGTATAC',
    loxn: 'GTATACCT',
    lox66: 'ATGTATGC',
    lox71: 'ATGTATGC',
    lox72: 'ATGTATGC',
  };

  const PALINDROME = { AT: true, TA: true, CG: true, GC: true };

  const CODON_STOP = { TAA: true, TAG: true, TGA: true };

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

  function fold(token) {
    return String(token || '')
      .replace(/[αΑ]/g, 'a')
      .replace(/[−–—]/g, '-')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function blobOf(token) {
    return fold(token).toLowerCase().replace(/[()]/g, ' ').replace(/[._/-]+/g, ' ').replace(/\s+/g, ' ').trim();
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

  function compactDna(raw) {
    return String(raw || '').replace(/[\s\-]+/g, '').replace(/U/g, 'T').toUpperCase();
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
      dna: compactDna(body),
      ref: named != null ? token : '',
    };
  }

  function revComp(dna) {
    const map = { A: 'T', T: 'A', C: 'G', G: 'C', U: 'A' };
    const src = compactDna(dna);
    let out = '';
    for (let i = src.length - 1; i >= 0; i -= 1) {
      out += map[src.charAt(i)] || 'N';
    }
    return out;
  }

  function enzymeOf(token) {
    const t = blobOf(token).replace(/\s+/g, '');
    if (!t) return null;
    if (t.indexOf('bxb1') >= 0 || t === 'bxb') return ENZYMES.bxb1;
    if (t.indexOf('phic31') >= 0 || t.indexOf('phi c31') >= 0 || t === 'c31' || t.indexOf('φc31') >= 0) return ENZYMES.phic31;
    if (t.indexOf('tp901') >= 0) return ENZYMES.tp901;
    if (t === 'cre' || t.indexOf('cre recombinase') >= 0 || t.indexOf('lox') >= 0) return ENZYMES.cre;
    if (t === 'flp' || t.indexOf('flp') >= 0 || t.indexOf('frt') >= 0) return ENZYMES.flp;
    return null;
  }

  function namedSite(token) {
    const t = blobOf(token).replace(/\s+/g, '');
    if (!t) return '';
    if (CANON[t]) return t;
    if (t === 'loxp' || t === 'lox') return 'loxp';
    if (t === 'lox2272') return 'lox2272';
    if (t === 'lox511') return 'lox511';
    if (t === 'loxn') return 'loxn';
    if (t === 'lox66') return 'lox66';
    if (t === 'lox71') return 'lox71';
    if (t === 'lox72') return 'lox72';
    if (t === 'frt' || t === 'frtwt') return 'frt';
    if (t === 'f3' || t === 'frt3') return 'f3';
    if (t === 'f5' || t === 'frt5') return 'f5';
    const qualified = /^(bxb1|phic31|phi|tp9011|tp901)(attb|attp|attl|attr)$/.exec(t.replace(/_/g, ''));
    if (qualified) {
      const enz = qualified[1] === 'phi' ? 'phic31' : qualified[1] === 'tp9011' ? 'tp901' : qualified[1];
      return enz + '_' + qualified[2];
    }
    if (t === 'attb' || t === 'attp' || t === 'attl' || t === 'attr') return t;
    return '';
  }

  function canonFor(enzyme, role) {
    if (!enzyme || enzyme.family !== 'serine') return '';
    const side = (role === 'attP' || role === 'attP2' || role === 'attp') ? 'attp' : 'attb';
    return CANON[enzyme.key + '_' + side] || '';
  }

  const CDN_POS = {
    bxb1_attb: 18, bxb1_attp: 23,
    phic31_attb: 21, phic31_attp: 18,
    tp901_attb: 18, tp901_attp: 16,
  };

  function coreOf(key) {
    const canon = CANON[key];
    const at = CDN_POS[key];
    if (!canon || at == null || at < 6 || at + 8 > canon.length) return null;
    return {
      key: key,
      left: canon.slice(at - 6, at),
      right: canon.slice(at + 2, at + 8),
      cdn: canon.slice(at, at + 2),
    };
  }

  function locateCdn(dna, enzyme) {
    const src = compactDna(dna);
    if (!src) return '';
    const keys = enzyme && enzyme.family === 'serine'
      ? [enzyme.key + '_attb', enzyme.key + '_attp']
      : ['bxb1_attb', 'bxb1_attp', 'phic31_attb', 'phic31_attp', 'tp901_attb', 'tp901_attp'];
    const found = [];
    keys.forEach(function (key) {
      const core = coreOf(key);
      if (!core) return;
      let from = 0;
      while (from <= src.length - (core.left.length + 2 + core.right.length)) {
        const at = src.indexOf(core.left, from);
        if (at < 0) break;
        const cdnAt = at + core.left.length;
        if (src.slice(cdnAt + 2, cdnAt + 2 + core.right.length) === core.right) {
          const cdn = src.slice(cdnAt, cdnAt + 2);
          if (/^[ACGT]{2}$/.test(cdn) && found.indexOf(cdn) < 0) found.push(cdn);
        }
        from = at + 1;
      }
    });
    return found.length === 1 ? found[0] : '';
  }

  function siteFrom(raw, catalog, enzyme, role) {
    const resolved = resolveValue(raw, catalog);
    if (resolved.empty) return null;
    const named = namedSite(resolved.text);
    let dna = resolved.dna;
    let variant = named;
    if (named && CANON[named] && (!/^[ACGT]+$/.test(dna) || dna.length < 8)) {
      dna = CANON[named];
    } else if ((named === 'attb' || named === 'attp' || named === 'attl' || named === 'attr') && enzyme) {
      const canon = canonFor(enzyme, named === 'attp' || named === 'attr' ? 'attP' : 'attB');
      if (canon && (!/^[ACGT]+$/.test(dna) || dna.length < 8)) dna = canon;
    }
    const letters = dna.replace(/[^ACGT]/g, '');
    return {
      role: role,
      raw: resolved.raw,
      dna: letters || dna,
      named: variant,
      length: (letters || dna).length,
    };
  }

  function resolveGenericSites(design) {
    if (!design.enzyme || design.enzyme.family !== 'serine') return;
    Object.keys(design.sites).forEach(function (role) {
      const site = design.sites[role];
      if (!site) return;
      const named = site.named || namedSite(site.raw);
      if (named && CANON[named] && site.length < 8) {
        site.dna = CANON[named];
        site.length = site.dna.length;
        site.named = named;
        return;
      }
      if (named === 'attb' || named === 'attp' || named === 'attl' || named === 'attr' || named === 'attB' || named === 'attP') {
        const canon = canonFor(design.enzyme, role);
        if (canon && site.length < 8) {
          site.dna = canon;
          site.length = canon.length;
          site.named = design.enzyme.key + ((role.indexOf('attP') === 0 || role.indexOf('attR') === 0) ? '_attp' : '_attb');
        }
      }
    });
  }

  function cdnOf(site, declared, enzyme) {
    if (declared && /^[ACGT]{2}$/.test(compactDna(declared))) return compactDna(declared);
    if (!site) return '';
    if (site.named && CDN_POS[site.named] != null && site.dna === CANON[site.named]) {
      return CANON[site.named].slice(CDN_POS[site.named], CDN_POS[site.named] + 2);
    }
    return locateCdn(site.dna, enzyme);
  }

  function polarityOf(raw) {
    const original = String(raw || '').trim();
    if (original === '-' || original === '−') return '-';
    if (original === '+') return '+';
    const t = blobOf(raw);
    if (!t) return '+';
    if (t === 'minus' || t === 'reverse' || t === 'rev' || t === 'neg' || t === 'rc' || t.indexOf('invert') >= 0) return '-';
    return '+';
  }

  function strandDeclared(raw) {
    const t = String(raw || '').trim();
    if (!t) return false;
    if (/^[+\-−\s\/,]+$/.test(t) && /[+\-−]/.test(t)) return true;
    return !!declaredContent(t);
  }

  function codingJunction(raw) {
    const t = blobOf(raw);
    if (!t) return false;
    if (/\b(non coding|noncoding|no coding|nocoding|no codificante|nocodificante|non codificante)\b/.test(t)) return false;
    if (t.indexOf('non') === 0 && t.indexOf('coding') >= 0) return false;
    if (t === 'coding' || t === 'codificante' || t.indexOf('coding') >= 0 || t.indexOf('codificante') >= 0) return true;
    return false;
  }

  function operationOf(raw, kind) {
    const t = blobOf(raw);
    if (!t) {
      if (kind === 'rmce') return 'rmce';
      if (kind === 'landing_pad') return 'integration';
      return '';
    }
    if (t.indexOf('rmce') >= 0 || t.indexOf('cassette exchange') >= 0 || t.indexOf('intercambio') >= 0) return 'rmce';
    if (t.indexOf('invers') >= 0) return 'inversion';
    if (t.indexOf('excis') >= 0 || t.indexOf('deletion') >= 0 || t.indexOf('delecion') >= 0 || t.indexOf('escision') >= 0) return 'excision';
    if (t.indexOf('integr') >= 0 || t.indexOf('landing') >= 0) return 'integration';
    return t;
  }

  function truthy(raw) {
    const t = blobOf(raw);
    return t === 'true' || t === 'yes' || t === 'si' || t === '1' || t === 'on' || t === 'coding' || t === 'in frame' || t === 'inframe';
  }

  function rdfActive(design) {
    if (design.gp47 && (truthy(design.gp47) || blobOf(design.gp47).indexOf('gp47') >= 0 || blobOf(design.gp47) === '47')) return 'gp47';
    if (design.gp3 && (truthy(design.gp3) || blobOf(design.gp3).indexOf('gp3') >= 0 || blobOf(design.gp3) === '3')) return 'gp3';
    const t = blobOf(design.rdf || design.directionality || design.cofactor);
    if (!t || t === 'false' || t === 'no' || t === 'none' || t === 'off' || t === '0') return '';
    if (t.indexOf('gp47') >= 0 || t === '47') return 'gp47';
    if (t.indexOf('gp3') >= 0 || t === '3') return 'gp3';
    if (truthy(design.rdf) || t === 'rdf' || t === 'active' || t === 'activo') return 'rdf';
    return t;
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

  function loxVariant(site) {
    if (!site) return '';
    if (site.named && LOX_SPACER[site.named]) return site.named;
    const dna = site.dna || '';
    const names = Object.keys(CANON);
    for (let i = 0; i < names.length; i += 1) {
      if (dna === CANON[names[i]] && LOX_SPACER[names[i]]) return names[i];
    }
    if (dna.length >= 34) {
      const spacer = dna.slice(13, 21);
      const found = Object.keys(LOX_SPACER).filter(function (key) { return LOX_SPACER[key] === spacer; });
      if (found.length === 1) return found[0];
      if (spacer === 'ATGTATGC') {
        if (dna.slice(0, 13) === 'TACCGTTCGTATA') return 'lox71';
        if (dna.slice(21) === 'TATACGAACGGTA') return 'lox66';
        return 'loxp';
      }
    }
    const token = namedSite(site.raw);
    return token;
  }

  function frtVariant(site) {
    if (!site) return '';
    if (site.named === 'frt' || site.named === 'f3' || site.named === 'f5') return site.named;
    const dna = site.dna || '';
    if (dna === CANON.frt) return 'frt';
    if (dna === CANON.f3) return 'f3';
    if (dna === CANON.f5) return 'f5';
    return namedSite(site.raw);
  }

  function scarSerine(attB, attP) {
    const b = attB && attB.dna ? attB.dna : '';
    const p = attP && attP.dna ? attP.dna : '';
    if (b.length < 4 || p.length < 4) return { attL: '', attR: '' };
    const bMid = Math.floor(b.length / 2);
    const pMid = Math.floor(p.length / 2);
    return {
      attL: b.slice(0, bMid) + p.slice(pMid),
      attR: p.slice(0, pMid) + b.slice(bMid),
    };
  }

  function internalStops(dna, frame) {
    const src = compactDna(dna);
    const start = frame || 0;
    const hits = [];
    for (let i = start; i + 2 < src.length; i += 3) {
      const codon = src.slice(i, i + 3);
      if (CODON_STOP[codon]) hits.push({ codon: codon, at: i + 1 });
    }
    return hits;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(site_recombination|landing_pad|recombinase|integrase|rmce)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        enzymeRaw: '',
        enzyme: null,
        operation: '',
        sites: {},
        cdn: '',
        cdnB: '',
        cdnP: '',
        cdnB2: '',
        cdnP2: '',
        strand: '+',
        strandB: '',
        strandP: '',
        rdf: '',
        gp47: '',
        gp3: '',
        directionality: '',
        cofactor: '',
        spacing: null,
        posB: null,
        posP: null,
        inFrame: false,
        junction: '',
        frame: 0,
        unidirectional: false,
        sequence: '',
      };
      let opened = false;
      fields.forEach(function (field) {
        const resolved = resolveValue(field.raw, catalog);
        const strandKey = field.key === 'strand' || field.key === 'orientation' || field.key === 'polarity' || field.key === 'strands'
          || field.key === 'attb_strand' || field.key === 'attp_strand' || field.key === 'attl_strand' || field.key === 'attr_strand';
        if (resolved.empty && !strandKey && field.key !== 'in_frame' && field.key !== 'coding' && field.key !== 'unidirectional' && field.key !== 'irreversible') {
          return;
        }
        if (strandKey && !strandDeclared(field.raw) && resolved.empty) return;
        if (OPEN_KEYS[field.key] || declaredContent(resolved.text) || strandKey || field.key === 'in_frame' || field.key === 'junction') {
          opened = true;
        }
        if ((field.key === 'enzyme' || field.key === 'integrase' || field.key === 'recombinase' || field.key === 'system') && !design.enzymeRaw) {
          design.enzymeRaw = resolved.text;
          design.enzyme = enzymeOf(resolved.text);
          return;
        }
        if (field.key === 'operation' || field.key === 'reaction' || field.key === 'intent' || field.key === 'mode') {
          if (!design.operation) design.operation = operationOf(resolved.text, design.kind);
          return;
        }
        const roleMap = {
          attb: 'attB', att_b: 'attB', attp: 'attP', att_p: 'attP',
          attl: 'attL', att_l: 'attL', attr: 'attR', att_r: 'attR',
          attb2: 'attB2', attp2: 'attP2', attl2: 'attL2', attr2: 'attR2',
          lox: 'lox', loxp: 'lox', lox_left: 'loxLeft', lox1: 'loxLeft',
          lox_right: 'loxRight', lox2: 'loxRight',
          frt: 'frt', frt_left: 'frtLeft', frt1: 'frtLeft',
          frt_right: 'frtRight', frt2: 'frtRight',
          site: 'site', sites: 'sites',
        };
        if (roleMap[field.key]) {
          const site = siteFrom(field.raw, catalog, design.enzyme, roleMap[field.key]);
          if (site) design.sites[roleMap[field.key]] = site;
          return;
        }
        if (field.key === 'sequence' || field.key === 'dna' || field.key === 'insert' || field.key === 'cassette') {
          if (!design.sequence) design.sequence = resolved.dna || resolved.text;
          return;
        }
        if (field.key === 'cdn' || field.key === 'overlap') {
          design.cdn = compactDna(resolved.text);
          return;
        }
        if (field.key === 'cdn_b') {
          design.cdnB = compactDna(resolved.text);
          return;
        }
        if (field.key === 'cdn_p') {
          design.cdnP = compactDna(resolved.text);
          return;
        }
        if (field.key === 'cdn_b2') {
          design.cdnB2 = compactDna(resolved.text);
          return;
        }
        if (field.key === 'cdn_p2') {
          design.cdnP2 = compactDna(resolved.text);
          return;
        }
        if (field.key === 'strand' || field.key === 'orientation' || field.key === 'polarity' || field.key === 'strands') {
          design.strand = cleanToken(field.raw) || resolved.text;
          return;
        }
        if (field.key === 'attb_strand') {
          design.strandB = polarityOf(cleanToken(field.raw) || resolved.text);
          return;
        }
        if (field.key === 'attp_strand') {
          design.strandP = polarityOf(cleanToken(field.raw) || resolved.text);
          return;
        }
        if (field.key === 'rdf') design.rdf = resolved.text;
        if (field.key === 'gp47') design.gp47 = resolved.text || 'gp47';
        if (field.key === 'gp3') design.gp3 = resolved.text || 'gp3';
        if (field.key === 'directionality') design.directionality = resolved.text;
        if (field.key === 'cofactor') design.cofactor = resolved.text;
        if (field.key === 'spacing' || field.key === 'distance' || field.key === 'gap') {
          const n = Number(String(resolved.text).replace(/[^\d.\-]/g, ''));
          if (Number.isFinite(n)) design.spacing = n;
          return;
        }
        if (field.key === 'attb_pos') {
          const n = Number(String(resolved.text).replace(/[^\d.\-]/g, ''));
          if (Number.isFinite(n)) design.posB = n;
          return;
        }
        if (field.key === 'attp_pos') {
          const n = Number(String(resolved.text).replace(/[^\d.\-]/g, ''));
          if (Number.isFinite(n)) design.posP = n;
          return;
        }
        if (field.key === 'in_frame' || field.key === 'coding') {
          if (truthy(resolved.text) || resolved.text === '') design.inFrame = truthy(resolved.text) || field.key === 'coding' && blobOf(resolved.text) === 'coding';
          if (truthy(resolved.text)) design.inFrame = true;
          return;
        }
        if (field.key === 'junction') {
          design.junction = resolved.text;
          if (codingJunction(resolved.text)) design.inFrame = true;
          return;
        }
        if (field.key === 'frame') {
          const n = Number(resolved.text);
          if (n === 0 || n === 1 || n === 2) design.frame = n;
          return;
        }
        if (field.key === 'unidirectional' || field.key === 'irreversible' || field.key === 'lock' || field.key === 'directional') {
          if (truthy(resolved.text) || blobOf(resolved.text).indexOf('uni') >= 0 || blobOf(resolved.text).indexOf('irrevers') >= 0) {
            design.unidirectional = true;
          }
        }
      });
      if (!design.operation) design.operation = operationOf('', design.kind);
      if (!design.enzyme && (design.sites.lox || design.sites.loxLeft || design.sites.loxRight || design.sites.loxp)) {
        design.enzyme = ENZYMES.cre;
        design.enzymeRaw = design.enzymeRaw || 'Cre';
      }
      if (!design.enzyme && (design.sites.frt || design.sites.frtLeft || design.sites.frtRight)) {
        design.enzyme = ENZYMES.flp;
        design.enzymeRaw = design.enzymeRaw || 'Flp';
      }
      resolveGenericSites(design);
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function pairPolarity(design) {
    if (design.strandB || design.strandP) {
      return { left: design.strandB || '+', right: design.strandP || '+' };
    }
    const raw = String(design.strand || '+');
    const parts = raw.split(/[\/,\s]+/).filter(Boolean);
    if (parts.length >= 2) return { left: polarityOf(parts[0]), right: polarityOf(parts[1]) };
    return { left: polarityOf(raw), right: polarityOf(raw) };
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const enzyme = design.enzyme;
    const family = enzyme ? enzyme.family : (design.sites.lox || design.sites.loxLeft || design.sites.frt ? 'tyrosine' : 'serine');
    const attB = design.sites.attB || null;
    const attP = design.sites.attP || null;
    const attL = design.sites.attL || null;
    const attR = design.sites.attR || null;
    const attB2 = design.sites.attB2 || null;
    const attP2 = design.sites.attP2 || null;
    const rdf = rdfActive(design);
    const pol = pairPolarity(design);
    const sameStrand = pol.left === pol.right;

    if (family === 'serine') {
      const cdnB = cdnOf(attB, design.cdnB || design.cdn, enzyme);
      const cdnP = cdnOf(attP, design.cdnP || design.cdn, enzyme);
      const cdnL = attL ? cdnOf(attL, '', enzyme) : '';
      const cdnR = attR ? cdnOf(attR, '', enzyme) : '';
      const cdns = [];
      if (cdnB) cdns.push({ role: 'attB', cdn: cdnB });
      if (cdnP) cdns.push({ role: 'attP', cdn: cdnP });
      if (cdnL) cdns.push({ role: 'attL', cdn: cdnL });
      if (cdnR) cdns.push({ role: 'attR', cdn: cdnR });
        if (attB2) cdns.push({ role: 'attB2', cdn: cdnOf(attB2, design.cdnB2, enzyme) });
      if (attP2) cdns.push({ role: 'attP2', cdn: cdnOf(attP2, design.cdnP2, enzyme) });

      cdns.forEach(function (item) {
        if (item.cdn && PALINDROME[item.cdn]) {
          out.push(diagnostic(
            'E-REC',
            'error',
            'E-REC: el CDN ' + item.cdn + ' de ' + item.role + ' en el ' + where
              + ' es palindrómico y destruye la direccionalidad de la integrasa de serina. '
              + GHOSH + ' ' + LIMIT,
            line,
            { cdn: item.cdn, role: item.role },
          ));
        }
      });

      if (cdnB && cdnP && cdnB !== cdnP) {
        out.push(diagnostic(
          'E-REC',
          'error',
          'E-REC: attB (' + cdnB + ') y attP (' + cdnP + ') del ' + where
            + ' no comparten el mismo dinucleótido central; la religación no cierra. '
            + GHOSH + ' ' + LIMIT,
          line,
          { cdnB: cdnB, cdnP: cdnP },
        ));
      }
      const cdnB2 = attB2 ? cdnOf(attB2, design.cdnB2, enzyme) : (design.cdnB2 || '');
      const cdnP2 = attP2 ? cdnOf(attP2, design.cdnP2, enzyme) : (design.cdnP2 || '');
      if (cdnB2 && cdnP2 && cdnB2 !== cdnP2) {
        out.push(diagnostic(
          'E-REC',
          'error',
          'E-REC: attB2 (' + cdnB2 + ') y attP2 (' + cdnP2 + ') del ' + where
            + ' no comparten el mismo dinucleótido central; la religación no cierra. '
            + GHOSH + ' ' + LIMIT,
          line,
          { cdnB2: cdnB2, cdnP2: cdnP2 },
        ));
      }

      for (let i = 0; i < cdns.length; i += 1) {
        for (let j = i + 1; j < cdns.length; j += 1) {
          const a = cdns[i].cdn;
          const b = cdns[j].cdn;
          if (!a || !b || a === b) continue;
          if (revComp(a) === b) {
            out.push(diagnostic(
              'E-REC',
              'error',
              'E-REC: el ' + where + ' enfrenta el CDN ' + a + ' (' + cdns[i].role
                + ') con su complemento inverso ' + b + ' (' + cdns[j].role
                + '). Esos sitios pueden religar en la orientación no deseada. '
                + GHOSH + ' ' + LIMIT,
              line,
              { left: a, right: b },
            ));
          }
        }
      }

      if (enzyme) {
        if (attB && attB.length > 0 && attB.length < enzyme.minB) {
          out.push(diagnostic(
            'E-REC',
            'error',
            'E-REC: attB del ' + where + ' mide ' + Math.round(attB.length)
              + ' pb y el mínimo funcional de ' + enzyme.label + ' es ' + enzyme.minB
              + ' pb. ' + enzyme.cite + ' ' + LIMIT,
            line,
            { length: attB.length, min: enzyme.minB },
          ));
        }
        if (attP && attP.length > 0 && attP.length < enzyme.minP) {
          out.push(diagnostic(
            'E-REC',
            'error',
            'E-REC: attP del ' + where + ' mide ' + Math.round(attP.length)
              + ' pb y el mínimo funcional de ' + enzyme.label + ' es ' + enzyme.minP
              + ' pb. ' + enzyme.cite + ' ' + LIMIT,
            line,
            { length: attP.length, min: enzyme.minP },
          ));
        }
      }

      const wantsExcision = design.operation === 'excision' || (!!attL && !!attR && design.operation !== 'integration');
      if ((attL && attR) || wantsExcision) {
        const cognate = enzyme && enzyme.rdf ? enzyme.rdf : [];
        const hasCognate = rdf && cognate.some(function (name) { return rdf.indexOf(name) >= 0 || name.indexOf(rdf) >= 0; });
        if (!rdf || (enzyme && cognate.length && !hasCognate && rdf !== 'rdf')) {
          out.push(diagnostic(
            'E-REC',
            'error',
            'E-REC: el ' + where + ' declara attL+attR (o una escisión) sin el RDF cognado'
              + (enzyme && enzyme.key === 'bxb1' ? ' gp47' : enzyme && enzyme.key === 'phic31' ? ' gp3' : '')
              + '. Sin RDF la integrasa de serina no escinde. ' + SINGH + ' ' + GHOSH06 + ' ' + LIMIT,
            line,
          ));
        }
      }
      if (attB && attP && rdf) {
        out.push(diagnostic(
          'W-REC',
          'warning',
          'W-REC: el ' + where + ' declara attB+attP con RDF activo (' + rdf
            + '). El RDF inhibe la integración attB × attP. ' + SINGH + ' ' + LIMIT,
          line,
        ));
      }
    }

    const op = design.operation;
    if (op === 'inversion' && sameStrand && (attB || design.sites.loxLeft || design.sites.lox || design.sites.frtLeft)) {
      out.push(diagnostic(
        'E-REC',
        'error',
        'E-REC: el ' + where + ' declara inversión, pero los sitios tienen la misma polaridad ('
          + pol.left + '/' + pol.right + '). Una repetición directa produce escisión del casete. '
          + GHOSH + ' ' + LIMIT,
        line,
      ));
    }
    if (op === 'excision' && !sameStrand && (attB || attL || design.sites.loxLeft || design.sites.frtLeft)) {
      out.push(diagnostic(
        'E-REC',
        'error',
        'E-REC: el ' + where + ' declara escisión, pero los sitios tienen polaridad opuesta ('
          + pol.left + '/' + pol.right + '). Una repetición invertida invierte el casete. '
          + GHOSH + ' ' + LIMIT,
        line,
      ));
    }
    if (op === 'integration' && attL && attR && !attB && !attP) {
      out.push(diagnostic(
        'E-REC',
        'error',
        'E-REC: el ' + where + ' declara integración con attL+attR. La integración usa attB × attP. '
          + SINGH + ' ' + LIMIT,
        line,
      ));
    }

    let spacing = design.spacing;
    if (spacing == null && design.posB != null && design.posP != null) {
      spacing = Math.abs(design.posP - design.posB);
    }
    if (spacing != null && Number.isFinite(spacing)) {
      const rounded = Math.round(spacing);
      if (rounded < HARD_SPACING) {
        out.push(diagnostic(
          'E-REC',
          'error',
          'E-REC: el espaciado intramolecular del ' + where + ' es ' + rounded
            + ' pb (< ' + HARD_SPACING + ' pb). El impedimento estérico y el bucleo impiden la sinapsis. '
            + LIMIT,
          line,
          { spacing: rounded },
        ));
      } else if (rounded < MIN_SPACING) {
        out.push(diagnostic(
          'W-REC',
          'warning',
          'W-REC: el espaciado intramolecular del ' + where + ' es ' + rounded
            + ' pb (< ' + MIN_SPACING + ' pb). Hay riesgo de impedimento estérico o bucleo. '
            + LIMIT,
          line,
          { spacing: rounded },
        ));
      }
    }

    if (family === 'tyrosine' || design.sites.lox || design.sites.loxLeft || design.sites.frt || design.sites.frtLeft) {
      const left = design.sites.loxLeft || design.sites.lox || design.sites.frtLeft || design.sites.frt;
      const right = design.sites.loxRight || design.sites.lox || design.sites.frtRight || design.sites.frt;
      const leftVar = left && (left.role.indexOf('frt') === 0 || (design.enzyme && design.enzyme.key === 'flp'))
        ? frtVariant(left) : loxVariant(left);
      const rightVar = right && (right.role.indexOf('frt') === 0 || (design.enzyme && design.enzyme.key === 'flp'))
        ? frtVariant(right) : loxVariant(right);
      [left, right].forEach(function (site, idx) {
        if (!site || site.length <= 0 || site.length >= LOX_LEN || !/^[ACGT]+$/.test(site.dna)) return;
        if (idx === 1 && site === left) return;
        out.push(diagnostic(
          'E-REC',
          'error',
          'E-REC: el sitio lox/FRT ' + (idx === 0 ? 'izquierdo' : 'derecho') + ' del ' + where
            + ' mide ' + Math.round(site.length)
            + ' pb; el sitio funcional mide ' + LOX_LEN + ' pb. ' + LEE + ' ' + LIMIT,
          line,
        ));
      });
      if (leftVar && rightVar && leftVar !== rightVar) {
        const pair = [leftVar, rightVar].sort().join('x');
        if (pair === 'lox511xloxp' || pair === 'loxp x lox511'.replace(/ /g, '') || (leftVar === 'loxp' && rightVar === 'lox511') || (leftVar === 'lox511' && rightVar === 'loxp')) {
          out.push(diagnostic(
            'W-REC',
            'warning',
            'W-REC: el ' + where + ' empareja loxP con lox511. Conservan reactividad cruzada parcial. '
              + LEE + ' ' + LIMIT,
            line,
          ));
        } else if (!((leftVar === 'lox71' && rightVar === 'lox66') || (leftVar === 'lox66' && rightVar === 'lox71'))) {
          out.push(diagnostic(
            'W-REC',
            'warning',
            'W-REC: el ' + where + ' empareja variantes incompatibles ' + leftVar + ' × ' + rightVar
              + '. La recombinación eficiente exige el mismo espaciador. ' + LEE + ' ' + LIMIT,
            line,
          ));
        }
      }
      const hasMutantLock = (leftVar === 'lox71' && rightVar === 'lox66') || (leftVar === 'lox66' && rightVar === 'lox71');
      if (design.unidirectional && !hasMutantLock) {
        out.push(diagnostic(
          'W-REC',
          'warning',
          'W-REC: el ' + where + ' declara un bloqueo unidireccional sin el par lox71+lox66. '
            + 'Cre/loxP y Flp/FRT son reversibles en equilibrio. ' + ALBERT + ' ' + LIMIT,
          line,
        ));
      }
    }

    const scar = family === 'serine' ? scarSerine(attB, attP) : {
      attL: (design.sites.loxLeft && design.sites.loxLeft.dna) || (design.sites.lox && design.sites.lox.dna) || '',
      attR: (design.sites.loxRight && design.sites.loxRight.dna) || '',
    };
    design.scar = scar;
    if (design.inFrame) {
      const pieces = [scar.attL, scar.attR].filter(Boolean);
      pieces.forEach(function (piece) {
        const len = piece.length;
        if (len % 3 !== 0) {
          out.push(diagnostic(
            'E-REC',
            'error',
            'E-REC: la cicatriz recombinante del ' + where + ' mide ' + Math.round(len)
              + ' pb y la unión está declarada codificante (`in_frame` / `junction: coding`); '
              + Math.round(len) + ' % 3 ≠ 0, así que el marco se desplaza. ' + LIMIT,
            line,
            { length: len },
          ));
        }
        const stops = internalStops(piece, design.frame);
        if (stops.length) {
          out.push(diagnostic(
            'E-REC',
            'error',
            'E-REC: la cicatriz recombinante del ' + where + ' introduce el codón de parada '
              + stops[0].codon + ' en la posición ' + stops[0].at + ' de la junta codificante. '
              + LIMIT,
            line,
            { codon: stops[0].codon },
          ));
        }
      });
    }

    const blocking = out.filter(function (item) { return item.severity === 'error' || item.severity === 'warning'; });
    if (!blocking.length) {
      const alreadyInfo = out.some(function (item) { return item.code === 'I-REC'; });
      if (!alreadyInfo) {
        out.push(diagnostic(
          'I-REC',
          'info',
          'I-REC: el ' + where + ' pasa las comprobaciones locales de CDN, polaridad, RDF, geometría, variantes y cicatriz'
            + (enzyme ? ' para ' + enzyme.label : '')
            + (op ? ' (' + op + ')' : '')
            + '. ' + LIMIT + ' ' + GHOSH + ' ' + SINGH + ' ' + SOMA + ' ' + FAUSER + ' ' + KIM,
          line,
        ));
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

  function hasDeclaredRecombinase(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredRecombinase: hasDeclaredRecombinase,
    revComp: revComp,
    cdnOf: cdnOf,
    scarSerine: scarSerine,
    enzymeOf: enzymeOf,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CANON: CANON,
    CITE: CITE,
    LIMIT: LIMIT,
    GHOSH: GHOSH,
    SINGH: SINGH,
    SOMA: SOMA,
    FAUSER: FAUSER,
    KIM: KIM,
  };
});
