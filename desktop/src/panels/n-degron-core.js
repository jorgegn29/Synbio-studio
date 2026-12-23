/* Auditoría local de escisión proteolítica de tags de purificación
   y de la estabilidad del extremo N resultante (regla del extremo N
   / N-degron). Tras el corte, el primer residuo que queda expuesto
   (P1') decide si ClpS/ClpAP en bacteria o la vía Arg/N-degron en
   eucariotas degradan la proteína. La proteasa, el tampón, un sitio
   interno críptico, un P1' incompatible y un espaciador corto
   también avisan. La regla 31 mira el marco de una fusión. La
   regla 36 mira el péptido señal. La regla 40 mira los puentes
   disulfuro. Este módulo audita el bloque cleavage, protease,
   tag_removal o ndegron. No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o
   sin él:
   - proteasa: `protease:`, `enzyme:`, `cutter:`
   - sitio: `site:`, `motif:`, `recognition:`
   - diana: `cargo:`, `protein:`, `sequence:`, `target:`, `cds:`,
     `dna:`, `orf:`, `insert:`
   - tag: `tag:`, `fusion_tag:`, `purification_tag:`
   - P1': `p1_prime:`, `p1p:`, `p1prime:`
   - P2': `p2_prime:`, `p2p:`
   - huésped: `host:`, `organism:`, `strain:`, `chassis:`
   - tampón: `buffer:`, `redox:`, `additives:`
   - puentes: `disulfides:`, `bonds:`
   - espaciador: `spacer:`, `linker:`
   - compatibilidad: `compatibility:`, `note:`, `notes:`,
     `compatible:`, `reductant:`, `dtt:`, `tcep:`
   Una línea suelta, un `gene`, un `fusion` o un
   `sequence nombre = "..."` de archivo no abren la regla. Los
   comentarios se anulan primero. La llave `{` puede ir en la
   línea siguiente, con una línea en blanco o un comentario de
   línea o de bloque entre el encabezado y la llave. Un valor
   puede ir entre comillas o desnudo, con prefijo `dna:`, `rna:`,
   `protein:` o `aa:`, o puede nombrar un `sequence nombre = "..."`
   del mismo archivo. El catálogo se resuelve PRIMERO; después, un
   valor vacío o solo con separadores (`"+"`, `","`, `"|"`,
   espacios) no abre la regla. Hace falta al menos una proteasa,
   un sitio, una diana, un P1', un tag o un espaciador con
   contenido. Los nombres de cepa se pliegan con normalize('NFD')
   para aceptar `E. coli BL21(DE3) pLysS`, `HEK293T`, `CHO`,
   `mamíferos`, `levaduras`, `plantas`, `bacterias` y `Pichia`.
   El clasificador usa tokens y regex, nunca igualdad exacta de
   la cadena entera. Si no hay huésped, se asume bacteria
   (*E. coli*).

   Tabla interna fija de proteasas de laboratorio (sin red):
   - TEV: ENLYFQ|X, cisteína, pide DTT/TCEP. P1' tolera G/S/A/M,
     queda bloqueado con P y es lento con V/I/L/K/R/D/E.
   - HRV 3C / PreScission: LEVLFQ|GP, cisteína, pide reductor.
     P1' exige G y P2' exige P.
   - SUMO / Ulp1: reconoce el plegamiento SUMO con GG|X, cisteína,
     pide reductor. No corta si P1' es P. No se busca GG como
     sitio interno: reconoce estructura terciaria, no el dipéptido.
   - Thrombin / Trombina: LVPR|GS, serina. P1' preferido G/S/A;
     P en P1' inhibe.
   - Factor Xa: IEGR|X / IDGR|X, serina dependiente de Ca²⁺.
     EDTA/EGTA y P/R en P1' inhiben.
   - Enterokinase / Enteroquinasa: DDDDK|X, serina dependiente
     de Ca²⁺. EDTA/EGTA y P en P1' inhiben.
   - WELQut: WELQ|X, serina. No corta con P en P1'.

   Literatura primaria:
   - Tobias JW, Shrader TE, Rocap G, Varshavsky A. 1991. Science
     254(5036):1374-1377. doi:10.1126/science.1962196. La regla
     del extremo N en E. coli: F, L, W, Y desestabilizan; R y K
     son secundarios vía Aat.
   - Kapust RB, Tözsér J, Copeland TD, Waugh DS. 2002. Biochem.
     Biophys. Res. Commun. 294(5):949-955.
     doi:10.1016/S0006-291X(02)00574-0. Especificidad P1' de TEV:
     G/S/A/M se toleran; P bloquea; residuos voluminosos o
     cargados ralentizan.
   - Malakhov MP, Mattern MR, Malakhova OA, Drinker M, Weeks SD,
     Butt TR. 2004. J. Struct. Funct. Genomics 5(1-2):75-86.
     doi:10.1023/B:JSFG.0000029237.70316.52. Ulp1 corta fusiones
     SUMO en GG|X y no corta si P1' es P.
   - Varshavsky A. 2011. Protein Sci. 20(8):1298-1345.
     doi:10.1002/pro.666. Revisa la vía N-end rule, ClpS/ClpAP
     en bacteria y los residuos estabilizantes.
   - Varshavsky A. 2019. Proc. Natl. Acad. Sci. USA 116(2):358-366.
     doi:10.1073/pnas.1816596116. Vías N-degron y C-degron; en
     eucariotas la vía Arg/N-degron reconoce R, K, H y hidrófobos
     voluminosos, y D, E, N, Q, C son secundarios o terciarios.

   Heurísticas que este archivo declara:
   - Tabla fija de 7 proteasas comunes, sin consulta externa.
   - Sitio interno: coincidencia exacta del motivo de
     reconocimiento en la diana. SUMO no busca GG.
   - N-degron clásico sobre el residuo P1', sin acetilación
     N-terminal (Ac/N-degron) ni Met-aminopeptidasa.
   - Espaciador declarado de menos de 3 aa avisa de impedimento
     estérico.
   - Sin predicción de accesibilidad estructural 3D ni de
     cinética de proteólisis.

   Diagnósticos:
   - W-NDEG-UNKNOWN: proteasa fuera de la tabla local fija.
   - W-NDEG-INTERNAL: motivo de reconocimiento dentro de la
     proteína diana.
   - W-NDEG-P1P: P1' incompatible o de corte pobre.
   - W-NDEG-UNSTABLE: neo-N-terminal desestabilizante según el
     huésped.
   - W-NDEG-BUFFER: reductor incompatible con puentes, o EDTA/EGTA
     con una proteasa dependiente de Ca²⁺.
   - W-NDEG-SPACER: espaciador de menos de 3 aa entre el tag y
     el sitio de corte.
   - W-NDEG-CHARS: carácter fuera del alfabeto proteico o
     nucleotídico.
   - I-NDEG: resumen cuando el diseño de escisión es limpio.

   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`).

   Límites: tabla fija de 7 proteasas comunes sin red; no predice
   accesibilidad estructural 3D ni cinética de proteólisis; regla
   N-degron clásica sobre el residuo P1' sin modelar acetilación
   N-terminal Ac/N-degron. Sin red. No reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioNDegron = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SPACER_MIN = 3;

  const TOBIAS = 'Tobias JW, Shrader TE, Rocap G, Varshavsky A. 1991. Science 254(5036):1374-1377. doi:10.1126/science.1962196: la regla del extremo N en E. coli; F, L, W, Y desestabilizan y R, K son secundarios vía Aat.';
  const KAPUST = 'Kapust RB, Tözsér J, Copeland TD, Waugh DS. 2002. Biochem. Biophys. Res. Commun. 294(5):949-955. doi:10.1016/S0006-291X(02)00574-0: P1\' de TEV; G/S/A/M se toleran, P bloquea y los residuos voluminosos o cargados ralentizan.';
  const MALAKHOV = 'Malakhov MP, Mattern MR, Malakhova OA, Drinker M, Weeks SD, Butt TR. 2004. J. Struct. Funct. Genomics 5(1-2):75-86. doi:10.1023/B:JSFG.0000029237.70316.52: Ulp1 corta fusiones SUMO en GG|X y no corta si P1\' es P.';
  const VARSHA11 = 'Varshavsky A. 2011. Protein Sci. 20(8):1298-1345. doi:10.1002/pro.666: revisa la vía N-end rule, ClpS/ClpAP en bacteria y los residuos estabilizantes.';
  const VARSHA19 = 'Varshavsky A. 2019. Proc. Natl. Acad. Sci. USA 116(2):358-366. doi:10.1073/pnas.1816596116: vías N-degron y C-degron; en eucariotas Arg/N-degron reconoce R, K, H e hidrófobos, y D, E, N, Q, C son secundarios o terciarios.';
  const LIMIT = 'Tabla fija de 7 proteasas comunes sin red; no predice accesibilidad estructural 3D ni cinética de proteólisis; regla N-degron clásica sobre el residuo P1\' sin modelar acetilación N-terminal Ac/N-degron. Sin red. No reescribe la secuencia.';

  const CITE = {
    tobias: TOBIAS,
    kapust: KAPUST,
    malakhov: MALAKHOV,
    varshavsky2011: VARSHA11,
    varshavsky2019: VARSHA19,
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

  const AA = 'ACDEFGHIKLMNPQRSTVWY*';

  const PROTEASES = [
    {
      id: 'TEV',
      names: ['tev', 'tobacco etch'],
      motifs: ['ENLYFQ'],
      kind: 'cysteine',
      calcium: false,
      p1Good: 'GSAM',
      p1Block: 'P',
      p1Slow: 'VILKRDE',
      p2Need: '',
    },
    {
      id: 'HRV 3C',
      names: ['hrv 3c', 'hrv3c', 'hrv', 'prescission', '3c'],
      motifs: ['LEVLFQGP'],
      kind: 'cysteine',
      calcium: false,
      p1Good: 'G',
      p1Block: '',
      p1Slow: '',
      p2Need: 'P',
      requireGP: true,
    },
    {
      id: 'SUMO',
      names: ['sumo', 'ulp1', 'ulp'],
      motifs: [],
      kind: 'cysteine',
      calcium: false,
      p1Good: '',
      p1Block: 'P',
      p1Slow: '',
      p2Need: '',
      skipInternalGG: true,
    },
    {
      id: 'Thrombin',
      names: ['thrombin', 'trombina'],
      motifs: ['LVPRGS'],
      kind: 'serine',
      calcium: false,
      p1Good: 'GSA',
      p1Block: 'P',
      p1Slow: '',
      p2Need: '',
    },
    {
      id: 'Factor Xa',
      names: ['factor xa', 'factorxa', 'fxa'],
      motifs: ['IEGR', 'IDGR'],
      kind: 'serine',
      calcium: true,
      p1Good: '',
      p1Block: 'PR',
      p1Slow: '',
      p2Need: '',
    },
    {
      id: 'Enterokinase',
      names: ['enterokinase', 'enteroquinasa', 'enteropeptidase'],
      motifs: ['DDDDK'],
      kind: 'serine',
      calcium: true,
      p1Good: '',
      p1Block: 'P',
      p1Slow: '',
      p2Need: '',
    },
    {
      id: 'WELQut',
      names: ['welqut', 'welq'],
      motifs: ['WELQ'],
      kind: 'serine',
      calcium: false,
      p1Good: '',
      p1Block: 'P',
      p1Slow: '',
      p2Need: '',
    },
  ];

  const BACT_PRIMARY = 'FLWY';
  const BACT_SECONDARY = 'RK';
  const BACT_STABLE = 'MGASTVP';
  const EUK_PRIMARY = 'RKHFLWYI';
  const EUK_SECONDARY = 'DENQC';
  const EUK_STABLE = 'MGASTVP';

  const PROT_KEYS = { protease: true, enzyme: true, cutter: true };
  const SITE_KEYS = { site: true, motif: true, recognition: true };
  const SEQ_KEYS = {
    cargo: true, protein: true, sequence: true, target: true,
    cds: true, dna: true, orf: true, insert: true,
  };
  const TAG_KEYS = { tag: true, fusion_tag: true, purification_tag: true };
  const P1_KEYS = { p1_prime: true, p1p: true, p1prime: true };
  const P2_KEYS = { p2_prime: true, p2p: true };
  const HOST_KEYS = { host: true, organism: true, strain: true, chassis: true };
  const BUF_KEYS = { buffer: true, redox: true, additives: true };
  const BOND_KEYS = { disulfides: true, bonds: true };
  const SPACE_KEYS = { spacer: true, linker: true };
  const NOTE_KEYS = {
    compatibility: true, note: true, notes: true, compatible: true,
    reductant: true, dtt: true, tcep: true,
  };

  const FIELD_KEYS = {
    protease: true, enzyme: true, cutter: true,
    site: true, motif: true, recognition: true,
    cargo: true, protein: true, sequence: true, target: true,
    cds: true, dna: true, orf: true, insert: true,
    tag: true, fusion_tag: true, purification_tag: true,
    p1_prime: true, p1p: true, p1prime: true,
    p2_prime: true, p2p: true,
    host: true, organism: true, strain: true, chassis: true,
    buffer: true, redox: true, additives: true,
    disulfides: true, bonds: true,
    spacer: true, linker: true,
    compatibility: true, note: true, notes: true, compatible: true,
    reductant: true, dtt: true, tcep: true,
  };

  const OPEN_KEYS = {
    protease: true, enzyme: true, cutter: true,
    site: true, motif: true, recognition: true,
    cargo: true, protein: true, sequence: true, target: true,
    cds: true, dna: true, orf: true, insert: true,
    tag: true, fusion_tag: true, purification_tag: true,
    p1_prime: true, p1p: true, p1prime: true,
    spacer: true, linker: true,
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
    if (key === 'protein' || key === 'aa' || key === 'cargo' || key === 'target') return false;
    if ((key === 'cds' || key === 'dna' || key === 'orf') && /^[ACGTU]+$/.test(compact)) return true;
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
    if (/^\d+$/.test(compact) && (key === 'spacer' || key === 'linker' || key === 'bonds' || key === 'disulfides')) {
      return {
        raw: token, empty: false, protein: '', compact: compact, bad: [], ref: ref,
        coding: false, prefix: stripped.prefix, numeric: Number(compact),
      };
    }
    const coding = looksCoding(compact, key || '', stripped.prefix);
    const bad = [];
    if (coding) {
      const nucleic = compact.replace(/U/g, 'T');
      for (let i = 0; i < nucleic.length; i += 1) {
        const ch = nucleic.charAt(i);
        if (!/[ACGT]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
      }
      const dna = bad.length ? '' : nucleic;
      return {
        raw: token,
        empty: false,
        protein: dna ? translateDna(dna) : '',
        compact: compact,
        bad: bad,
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
      protein: bad.length ? compact.replace(new RegExp('[^' + AA + ']', 'g'), '') : compact,
      compact: compact,
      bad: bad,
      ref: ref,
      coding: false,
      prefix: stripped.prefix,
    };
  }

  function fileField(source, keys) {
    const re = new RegExp('(?:^|\\n)\\s*(?:' + keys + ')\\s*[:=]\\s*([^\\n]+)', 'i');
    const match = re.exec(source);
    if (!match) return '';
    return match[1].replace(/["']/g, '').trim();
  }

  function hostClass(token) {
    const t = blobOf(token);
    if (!t) return { kind: 'bacteria', bacterial: true, eukaryote: false, token: '', assumed: true };
    if (/\b(bl21|k 12|k12|dh5a|dh5|mg1655|dh10b|top10|jm109|origami|shuffle|rosetta|cydisco|hms174|tuner)\b/.test(t)
      || /\b(e coli|escherichia|ecoli|bacteria|bacterias|bacillus|pseudomonas)\b/.test(t)) {
      return { kind: 'bacteria', bacterial: true, eukaryote: false, token: t, assumed: false };
    }
    if (/\b(levadura|levaduras|yeast|yeasts|cerevisiae|pastoris|saccharomyces|pichia|komagataella)\b/.test(t)) {
      return { kind: 'yeast', bacterial: false, eukaryote: true, token: t, assumed: false };
    }
    if (/\b(mamifero|mamiferos|mammal|mammals|mammalian|human|humano|cho|hek|hek293[a-z0-9]*|hela)\b/.test(t)) {
      return { kind: 'mammal', bacterial: false, eukaryote: true, token: t, assumed: false };
    }
    if (/\b(planta|plantas|plant|plants|arabidopsis|nicotiana|thaliana|benthamiana)\b/.test(t)) {
      return { kind: 'plant', bacterial: false, eukaryote: true, token: t, assumed: false };
    }
    return { kind: 'unknown', bacterial: false, eukaryote: false, token: t, assumed: false };
  }

  function proteaseOf(token) {
    const t = blobOf(token);
    if (!t) return null;
    for (let i = 0; i < PROTEASES.length; i += 1) {
      const item = PROTEASES[i];
      for (let j = 0; j < item.names.length; j += 1) {
        const name = item.names[j];
        if (t === name || new RegExp('\\b' + name.replace(/\s+/g, '\\s+') + '\\b').test(t)) return item;
      }
    }
    return null;
  }

  function inferProteaseFromSite(site) {
    const motif = compactSeq(site);
    if (!motif) return null;
    for (let i = 0; i < PROTEASES.length; i += 1) {
      const item = PROTEASES[i];
      for (let j = 0; j < item.motifs.length; j += 1) {
        if (motif.indexOf(item.motifs[j]) >= 0) return item;
      }
    }
    return null;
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

  function firstResidue(resolved) {
    if (!resolved || resolved.empty) return '';
    const protein = resolved.protein || '';
    return protein ? protein.charAt(0) : '';
  }

  function residueAt(resolved, index) {
    if (!resolved || resolved.empty) return '';
    const protein = resolved.protein || '';
    return protein.length > index ? protein.charAt(index) : '';
  }

  function spacerLen(resolved) {
    if (!resolved || resolved.empty) return null;
    if (typeof resolved.numeric === 'number') return Math.round(resolved.numeric);
    const protein = resolved.protein || '';
    return Math.round(protein.length);
  }

  function truthyFlag(raw) {
    const t = blobOf(raw);
    if (!t) return false;
    if (/^(true|yes|si|on|1)$/.test(t)) return true;
    if (/^\d+$/.test(t) && Math.round(Number(t)) >= 1) return true;
    return false;
  }

  function bondCount(raw) {
    const t = cleanToken(raw);
    if (/^\d+$/.test(t)) return Math.round(Number(t));
    if (truthyFlag(t)) return 1;
    return 0;
  }

  function oxidizingBlob(blob) {
    const t = blobOf(blob);
    if (!t) return false;
    if (/\b(oxidizing|oxidante|oxidized|oxidado|oxidative|oxidativo|gssg|peroxide|peroxido|h2o2)\b/.test(t)) return true;
    return false;
  }

  function reducingBlob(blob) {
    const t = blobOf(blob);
    if (!t) return false;
    if (/\b(reducing|reductor|reduced|reducido|reductive|dtt|tcep|bme|beta mercaptoethanol)\b/.test(t)) return true;
    return false;
  }

  function chelatorBlob(blob) {
    const t = blobOf(blob);
    if (!t) return false;
    return /\b(edta|egta)\b/.test(t);
  }

  function compatibilityNote(design) {
    const blob = [design.note, design.reductant, design.buffer, design.redox].filter(Boolean).join(' ');
    const t = blobOf(blob);
    if (!t) return false;
    if (reducingBlob(blob)) return true;
    if (/\b(compatib|compatible|dtt|tcep|reductant|reductor)\b/.test(t)) return true;
    return false;
  }

  function findMotifs(protein, motifs) {
    const hits = [];
    const src = String(protein || '');
    (motifs || []).forEach(function (motif) {
      if (!motif) return;
      let from = 0;
      while (from <= src.length - motif.length) {
        const at = src.indexOf(motif, from);
        if (at < 0) break;
        hits.push({ motif: motif, at: at });
        from = at + 1;
      }
    });
    return hits;
  }

  function designedSiteSpan(protein, protease, site) {
    const src = String(protein || '');
    const declared = compactSeq(site);
    if (declared && src.indexOf(declared) >= 0) {
      return { at: src.indexOf(declared), len: declared.length };
    }
    if (!protease) return null;
    for (let i = 0; i < protease.motifs.length; i += 1) {
      const motif = protease.motifs[i];
      const at = src.indexOf(motif);
      if (at >= 0) return { at: at, len: motif.length };
    }
    if (protease.id === 'SUMO') {
      const at = src.indexOf('GG');
      if (at >= 0) return { at: at, len: 2 };
    }
    return null;
  }

  function targetProtein(design) {
    if (design.cargo && design.cargo.protein) return design.cargo.protein;
    if (design.protein && design.protein.protein && !design.sequence) return design.protein.protein;
    const seq = design.sequence || design.protein || design.target;
    if (!seq || !seq.protein) return '';
    const span = designedSiteSpan(seq.protein, design.proteaseInfo, design.site);
    if (span) return seq.protein.slice(span.at + span.len);
    return seq.protein;
  }

  function resolveP1(design) {
    if (design.p1prime) {
      const token = compactSeq(stripPrefix(design.p1prime).body);
      if (token) return token.charAt(0);
    }
    if (design.cargo) {
      const aa = firstResidue(design.cargo);
      if (aa) return aa;
    }
    const seq = design.sequence || design.protein || design.target;
    if (seq && seq.protein) {
      const span = designedSiteSpan(seq.protein, design.proteaseInfo, design.site);
      if (span && span.at + span.len < seq.protein.length) {
        return seq.protein.charAt(span.at + span.len);
      }
    }
    return '';
  }

  function resolveP2(design) {
    if (design.p2prime) {
      const token = compactSeq(stripPrefix(design.p2prime).body);
      if (token) return token.charAt(0);
    }
    if (design.cargo) {
      const aa = residueAt(design.cargo, 1);
      if (aa) return aa;
    }
    const seq = design.sequence || design.protein || design.target;
    if (seq && seq.protein) {
      const span = designedSiteSpan(seq.protein, design.proteaseInfo, design.site);
      if (span && span.at + span.len + 1 < seq.protein.length) {
        return seq.protein.charAt(span.at + span.len + 1);
      }
    }
    return '';
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(tag_removal|ndegron|cleavage|protease)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    const fileHost = fileField(source, 'host|strain|organism|chassis');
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
        protease: '',
        proteaseInfo: null,
        site: '',
        cargo: null,
        protein: null,
        sequence: null,
        target: null,
        tag: null,
        p1prime: '',
        p2prime: '',
        host: '',
        buffer: '',
        redox: '',
        additives: '',
        disulfides: '',
        bonds: 0,
        spacer: null,
        note: '',
        reductant: '',
      };
      let opened = false;
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !design.host) {
          design.host = cleanToken(field.raw);
          return;
        }
        if (PROT_KEYS[field.key] && !design.protease) {
          const token = cleanToken(field.raw);
          const named = lookupSequence(token, catalog);
          const value = named != null ? named : token;
          const stripped = stripPrefix(value);
          if (!declaredContent(stripped.body)) return;
          design.protease = stripped.body;
          opened = true;
          return;
        }
        if (SITE_KEYS[field.key] && !design.site) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (resolved.empty) return;
          design.site = resolved.protein || resolved.compact;
          opened = true;
          return;
        }
        if (P1_KEYS[field.key] && !design.p1prime) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.p1prime = token;
          opened = true;
          return;
        }
        if (P2_KEYS[field.key] && !design.p2prime) {
          design.p2prime = cleanToken(field.raw);
          return;
        }
        if (BUF_KEYS[field.key]) {
          const value = cleanToken(field.raw);
          if (field.key === 'buffer' && !design.buffer) design.buffer = value;
          if (field.key === 'redox' && !design.redox) design.redox = value;
          if (field.key === 'additives') {
            design.additives = [design.additives, value].filter(Boolean).join(' ');
          }
          return;
        }
        if (BOND_KEYS[field.key]) {
          design.disulfides = [design.disulfides, cleanToken(field.raw)].filter(Boolean).join(' ');
          const count = bondCount(field.raw);
          if (count > design.bonds) design.bonds = count;
          return;
        }
        if (NOTE_KEYS[field.key]) {
          const value = cleanToken(field.raw) || field.key;
          if (field.key === 'reductant' || field.key === 'dtt' || field.key === 'tcep') {
            design.reductant = [design.reductant, value].filter(Boolean).join(' ');
          } else {
            design.note = [design.note, value].filter(Boolean).join(' ');
          }
          return;
        }
        if (SPACE_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (!resolved.empty) {
            design.spacer = resolved;
            opened = true;
          }
          return;
        }
        if (TAG_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (!resolved.empty) {
            design.tag = resolved;
            opened = true;
          }
          return;
        }
        if (!SEQ_KEYS[field.key]) return;
        const resolved = resolveSeq(field.raw, catalog, field.key);
        if (resolved.empty) return;
        if (field.key === 'cargo' && !design.cargo) design.cargo = resolved;
        else if (field.key === 'protein' && !design.protein) design.protein = resolved;
        else if (field.key === 'target' && !design.target) design.target = resolved;
        else if (!design.sequence) design.sequence = resolved;
        opened = true;
      });
      if (!design.host) design.host = fileHost;
      design.proteaseInfo = proteaseOf(design.protease) || (!design.protease ? inferProteaseFromSite(design.site) : null);
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function p1Issue(protease, p1, p2) {
    if (!protease || !p1) return '';
    if (protease.requireGP) {
      if (p1 !== 'G') return 'HRV 3C exige G en P1\' y P en P2\' (sitio LEVLFQ|GP)';
      if (p2 && p2 !== 'P') return 'HRV 3C exige P en P2\' (el sitio canónico es LEVLFQ|GP)';
      return '';
    }
    if (protease.p1Block && protease.p1Block.indexOf(p1) >= 0) {
      return protease.id + ' queda bloqueada o inhibida con ' + p1 + ' en P1\'';
    }
    if (protease.id === 'TEV' && protease.p1Slow.indexOf(p1) >= 0) {
      return 'TEV corta despacio con ' + p1 + ' en P1\' (residuo voluminoso o cargado)';
    }
    if (protease.id === 'Thrombin' && protease.p1Good && protease.p1Good.indexOf(p1) < 0) {
      return 'trombina prefiere G/S/A en P1\'; ' + p1 + ' reduce la eficiencia';
    }
    return '';
  }

  function ndegronIssue(host, p1) {
    if (!p1) return '';
    const euk = host.eukaryote;
    if (euk) {
      if (EUK_PRIMARY.indexOf(p1) >= 0) {
        return p1 + ' es un desestabilizante primario de la vía Arg/N-degron eucariota';
      }
      if (EUK_SECONDARY.indexOf(p1) >= 0) {
        return p1 + ' es un desestabilizante secundario o terciario de la vía N-degron eucariota';
      }
      return '';
    }
    if (BACT_PRIMARY.indexOf(p1) >= 0) {
      return p1 + ' es un desestabilizante primario de la regla del extremo N bacteriana (~2 min)';
    }
    if (BACT_SECONDARY.indexOf(p1) >= 0) {
      return p1 + ' es un desestabilizante secundario en bacteria (requiere L/F-transferasa Aat)';
    }
    return '';
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const host = hostClass(design.host);
    const hostForRule = host.kind === 'unknown' && design.host
      ? { kind: 'bacteria', bacterial: true, eukaryote: false, token: host.token, assumed: true }
      : host;
    const protease = design.proteaseInfo;
    const p1 = resolveP1(design);
    const p2 = resolveP2(design);
    const target = targetProtein(design);
    const seqs = [design.cargo, design.protein, design.sequence, design.target, design.tag, design.spacer];

    seqs.forEach(function (seq) {
      if (seq && seq.bad && seq.bad.length) {
        out.push(diagnostic(
          'W-NDEG-CHARS',
          'warning',
          'W-NDEG-CHARS: una secuencia de ' + designWhere(design) + ' trae caracteres fuera del alfabeto ('
            + seq.bad.join(', ') + '). ' + LIMIT,
          line,
        ));
      }
    });

    if (design.protease && !protease) {
      out.push(diagnostic(
        'W-NDEG-UNKNOWN',
        'warning',
        'W-NDEG-UNKNOWN: la proteasa «' + design.protease + '» de ' + designWhere(design)
          + ' no está en la tabla local fija (TEV, HRV 3C, SUMO/Ulp1, trombina, Factor Xa, enteroquinasa, WELQut). No se inventa el sitio. '
          + LIMIT,
        line,
      ));
    }

    if (protease && target && !protease.skipInternalGG) {
      const hits = findMotifs(target, protease.motifs);
      if (hits.length) {
        out.push(diagnostic(
          'W-NDEG-INTERNAL',
          'warning',
          'W-NDEG-INTERNAL: la proteína diana de ' + designWhere(design)
            + ' contiene un motivo interno de ' + protease.id + ' ('
            + hits.map(function (hit) { return hit.motif + ' en la posición ' + (hit.at + 1); }).join(', ')
            + '). El corte puede partir la carga. ' + KAPUST,
          line,
        ));
      }
    }

    const p1why = p1Issue(protease, p1, p2);
    if (p1why) {
      out.push(diagnostic(
        'W-NDEG-P1P',
        'warning',
        'W-NDEG-P1P: ' + designWhere(design) + ' deja P1\' = ' + p1
          + (p2 ? ' y P2\' = ' + p2 : '')
          + '. ' + p1why + '. '
          + (protease && protease.id === 'SUMO' ? MALAKHOV : KAPUST),
        line,
        { p1: p1, p2: p2 },
      ));
    }

    const unstable = ndegronIssue(hostForRule, p1);
    if (unstable) {
      out.push(diagnostic(
        'W-NDEG-UNSTABLE',
        'warning',
        'W-NDEG-UNSTABLE: el neo-N-terminal de ' + designWhere(design) + ' es ' + p1
          + (design.host ? ' en ' + design.host : ' (huésped por defecto: bacteria / E. coli)')
          + '. ' + unstable + '. '
          + (hostForRule.eukaryote ? VARSHA19 : TOBIAS + ' ' + VARSHA11),
        line,
        { p1: p1, host: hostForRule.kind },
      ));
    }

    const bufBlob = [design.buffer, design.redox, design.additives].filter(Boolean).join(' ');
    if (protease && protease.kind === 'cysteine') {
      const oxidizing = oxidizingBlob(design.buffer) || oxidizingBlob(design.redox);
      const bridges = truthyFlag(design.disulfides) || Math.round(design.bonds) >= 1;
      if ((oxidizing || bridges) && !compatibilityNote(design)) {
        out.push(diagnostic(
          'W-NDEG-BUFFER',
          'warning',
          'W-NDEG-BUFFER: ' + protease.id + ' de ' + designWhere(design)
            + ' es una cisteína proteasa y pide DTT o TCEP'
            + (oxidizing ? ', pero el tampón o el redox están oxidados' : '')
            + (bridges ? ', y hay puentes disulfuro declarados' : '')
            + '. El reductor reduce esos puentes. Anote la compatibilidad o use una proteasa de serina. '
            + KAPUST,
          line,
        ));
      }
    }
    if (protease && protease.calcium && chelatorBlob(bufBlob)) {
      out.push(diagnostic(
        'W-NDEG-BUFFER',
        'warning',
        'W-NDEG-BUFFER: ' + protease.id + ' de ' + designWhere(design)
          + ' depende de Ca²⁺ y el tampón o los aditivos traen EDTA o EGTA, que quelan el calcio e inhiben el corte. '
          + LIMIT,
        line,
      ));
    }

    if (design.spacer) {
      const len = spacerLen(design.spacer);
      if (len != null && Math.round(len) < SPACER_MIN) {
        out.push(diagnostic(
          'W-NDEG-SPACER',
          'warning',
          'W-NDEG-SPACER: el espaciador de ' + designWhere(design) + ' tiene '
            + Math.round(len) + ' aa entre el tag y el sitio de corte; hacen falta al menos '
            + SPACER_MIN + ' para que la proteasa acceda. ' + KAPUST,
          line,
          { spacer: Math.round(len) },
        ));
      }
    }

    const warnings = out.filter(function (item) { return item.severity !== 'info'; });
    if (!warnings.length) {
      out.push(diagnostic(
        'I-NDEG',
        'info',
        'I-NDEG: ' + designWhere(design)
          + '. Proteasa: ' + (protease ? protease.id : (design.protease || 'no declarada'))
          + '. P1\': ' + (p1 || 'no resuelto')
          + '. Huésped: ' + (design.host || 'bacteria / E. coli por defecto')
          + '. Diseño de escisión limpio. ' + LIMIT + ' '
          + TOBIAS + ' ' + KAPUST + ' ' + MALAKHOV + ' ' + VARSHA11 + ' ' + VARSHA19,
        line,
        { p1: p1, protease: protease ? protease.id : '' },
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

  function hasDeclaredNdegron(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredNdegron: hasDeclaredNdegron,
    hostClass: hostClass,
    proteaseOf: proteaseOf,
    translateDna: translateDna,
    resolveSeq: resolveSeq,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    PROTEASES: PROTEASES,
    CITE: CITE,
    TOBIAS: TOBIAS,
    KAPUST: KAPUST,
    MALAKHOV: MALAKHOV,
    VARSHA11: VARSHA11,
    VARSHA19: VARSHA19,
    LIMIT: LIMIT,
    SPACER_MIN: SPACER_MIN,
    BACT_PRIMARY: BACT_PRIMARY,
    BACT_SECONDARY: BACT_SECONDARY,
    BACT_STABLE: BACT_STABLE,
    EUK_PRIMARY: EUK_PRIMARY,
    EUK_SECONDARY: EUK_SECONDARY,
    EUK_STABLE: EUK_STABLE,
  };
});
