/* Auditoría local de puentes disulfuro, estado redox y cisteínas
   en proteínas recombinantes y fusiones. El citoplasma bacteriano
   es reductor: una proteína que espera puentes no se pliega ahí
   sin cepa o sistema oxidante, ni sin secreción al periplasma, al
   RE o al exterior. Un recuento impar de Cys, un par mal escrito,
   una densidad alta de puentes sin isomerasa, o una Cys en el
   enlazador o junto a un sitio de corte, también avisan. La regla
   31 mira el marco de una fusión. La regla 36 mira el péptido
   señal. Este módulo audita el bloque disulfide, redox, cysteine
   u oxidative_folding. No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o
   sin él:
   - secuencia: `sequence:`, `protein:`, `aa:`, `cds:`, `dna:`,
     `orf:`, `insert:`
   - puentes: `bonds:`, `disulfides:`, `pairs:`, `cys:`
   - huésped: `host:`, `strain:`, `organism:`, `chassis:`
   - compartimento: `compartment:`, `location:`, `localization:`
   - ruta: `pathway:`, `secretion:`, `route:`
   - entorno: `environment:`, `redox:`, `folding:`
   - enlazador: `linker:`
   - corte: `cleavage:`, `protease:`, `site:`, `tev:`, `thrombin:`
   - isomerasa / sistema: `isomerase:`, `dsbc:`, `pdi:`,
     `helpers:`, `system:`, `signal:`, `peptide:`
   Una línea suelta, un `gene`, un `fusion` o un
   `sequence nombre = "..."` de archivo no abren la regla. Los
   comentarios se anulan primero. La llave `{` puede ir en la
   línea siguiente, con una línea en blanco o un comentario de
   línea o de bloque entre el encabezado y la llave. Un valor
   puede ir entre comillas o desnudo, con prefijo `dna:`, `rna:`,
   `protein:` o `aa:`, o puede nombrar un `sequence nombre = "..."`
   del mismo archivo. El catálogo se resuelve PRIMERO; después, un
   valor vacío o solo con separadores (`"+"`, `","`, `"|"`,
   espacios) no abre la regla. Hace falta al menos una secuencia
   o un puente declarado con contenido. Los nombres de cepa y de
   compartimento se pliegan con normalize('NFD') para aceptar
   `BL21(DE3) pLysS`, `SHuffle T7 Express`, `Origami B(DE3)`,
   `Rosetta-gami 2(DE3)`, `periplasma`, `citoplasma`, `retículo`,
   `mamíferos`, `levaduras`, `plantas`, `HEK293T`, `CHO` y
   `Pichia`. El clasificador usa tokens y regex, nunca igualdad
   exacta de la cadena entera.

   Literatura primaria:
   - de Marco A. 2009. Microb. Cell Fact. 8:26.
     doi:10.1186/1475-2859-8-26. El citoplasma de E. coli es
     reductor; los puentes se forman en el periplasma oxidante o
     en cepas trxB/gor, y DsbC isomeriza puentes mal emparejados.
   - de Marco A. 2025. Microb. Cell Fact. 24:21.
     doi:10.1186/s12934-025-02646-8. Revisa el plegamiento
     oxidativo en E. coli: Origami, sulfhidril oxidasa Erv1p,
     DsbC y la capacidad residual del huésped.
   - Lobstein J, Emrich CA, Jeans C, Faulkner M, Riggs P,
     Berkmen M. 2012. Microb. Cell Fact. 11:56.
     doi:10.1186/1475-2859-11-56. SHuffle oxida el citoplasma
     (trxB gor ahpC*) e integra DsbC sin péptido señal.
   - Gaciarz A, Veijola J, Uchida Y, Saaranen MJ, Wang C,
     Hörkkö S, Ruddock LW. 2016. Microb. Cell Fact. 15:22.
     doi:10.1186/s12934-016-0419-5. CyDisCo coexpresa un
     catalizador de formación (Erv1p) y uno de isomerización
     en el citoplasma, sin borrar las vías reductoras.
   - Berkmen M. 2012. Protein Expr. Purif. 82(1):240-251.
     doi:10.1016/j.pep.2011.10.009. DsbA oxida y DsbC isomeriza
     en el periplasma; Origami (trxB− gor−) oxida el citoplasma
     y no aporta DsbC citoplasmática.

   Heurísticas que este archivo declara, porque esos artículos no
   imprimen cada entero como corte único de laboratorio:
   - ≥2 Cys en la secuencia, o puentes declarados, cuentan como
     proteína que espera puentes.
   - Recuento impar de Cys avisa si hay puentes esperados o si
     hay ≥3 Cys.
   - ≥3 puentes (o ≥6 Cys que formarían puentes) en bacteria
     sin isomerasa avisan de mezcla.
   - Cys en el primer o el último residuo, o el motivo CC,
     avisan de extremo o de par vicinal.
   - Origami oxida y no cuenta como isomerasa. SHuffle y
     CyDisCo sí. El periplasma bacteriano trae DsbC nativa.

   Diagnósticos:
   - W-SS-REDUCING: puentes esperados en citoplasma bacteriano
     reductor sin cepa oxidante ni secreción.
   - W-SS-CONFLICT: compartimento y ruta se contradicen, o se
     pide entorno reductor junto a puentes obligatorios.
   - W-SS-ODD: número impar de Cys.
   - W-SS-MISMATCH: menos Cys que 2 × puentes declarados.
   - W-SS-PAIR: posición fuera de rango, no es Cys, o la misma
     Cys en dos puentes.
   - W-SS-ISOMERASE: ≥3 puentes en bacteria sin isomerasa.
   - W-SS-LINKER: Cys en el enlazador declarado.
   - W-SS-VICINAL: motivo CC, Cys terminal o Cys junto a un
     sitio de corte declarado.
   - W-SS-CHARS: carácter fuera del alfabeto proteico o
     nucleotídico.
   - I-SS: resumen cuando la configuración redox es consistente.

   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`).

   Límites: sin predicción estructural 3D, sin cálculo de
   potencial redox ni de energía libre. Heurística local sobre
   secuencia y metadatos de cepa y compartimento. Sin red. No
   reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioDisulfideRedox = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CYS_EXPECT = 2;
  const ODD_CYS_MIN = 3;
  const ISOMERASE_BONDS = 3;
  const ISOMERASE_CYS = 6;

  const DEMARCO09 = 'de Marco A. 2009. Microb. Cell Fact. 8:26. doi:10.1186/1475-2859-8-26: el citoplasma de E. coli es reductor; los puentes se forman en el periplasma o en cepas trxB/gor, y DsbC isomeriza puentes mal emparejados.';
  const DEMARCO25 = 'de Marco A. 2025. Microb. Cell Fact. 24:21. doi:10.1186/s12934-025-02646-8: revisa el plegamiento oxidativo en E. coli, Origami, Erv1p, DsbC y la capacidad residual del huésped.';
  const LOBSTEIN = 'Lobstein J, Emrich CA, Jeans C, Faulkner M, Riggs P, Berkmen M. 2012. Microb. Cell Fact. 11:56. doi:10.1186/1475-2859-11-56: SHuffle oxida el citoplasma e integra DsbC sin péptido señal.';
  const GACIARZ = 'Gaciarz A, Veijola J, Uchida Y, Saaranen MJ, Wang C, Hörkkö S, Ruddock LW. 2016. Microb. Cell Fact. 15:22. doi:10.1186/s12934-016-0419-5: CyDisCo coexpresa un catalizador de formación y uno de isomerización en el citoplasma.';
  const BERKMEN = 'Berkmen M. 2012. Protein Expr. Purif. 82(1):240-251. doi:10.1016/j.pep.2011.10.009: DsbA oxida y DsbC isomeriza en el periplasma; Origami oxida el citoplasma y no aporta DsbC citoplasmática.';
  const LIMIT = 'Sin predicción estructural 3D, sin cálculo de potencial redox ni de energía libre. Heurística local sobre secuencia y metadatos de cepa y compartimento. Sin red. No reescribe la secuencia.';

  const CITE = {
    demarco09: DEMARCO09,
    demarco25: DEMARCO25,
    lobstein: LOBSTEIN,
    gaciarz: GACIARZ,
    berkmen: BERKMEN,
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
  const CLEAVAGE = [
    { name: 'TEV', motif: 'ENLYFQ' },
    { name: 'thrombin', motif: 'LVPRGS' },
    { name: 'Xa', motif: 'IEGR' },
    { name: 'HRV3C', motif: 'LEVLFQGP' },
    { name: 'enterokinase', motif: 'DDDDK' },
  ];

  const SEQ_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, orf: true, insert: true,
  };
  const BOND_KEYS = { bonds: true, disulfides: true, pairs: true, cys: true };
  const HOST_KEYS = { host: true, strain: true, organism: true, chassis: true };
  const COMP_KEYS = { compartment: true, location: true, localization: true };
  const PATH_KEYS = { pathway: true, secretion: true, route: true };
  const ENV_KEYS = { environment: true, redox: true, folding: true };
  const LINK_KEYS = { linker: true };
  const CUT_KEYS = { cleavage: true, protease: true, site: true, tev: true, thrombin: true };
  const HELP_KEYS = {
    isomerase: true, dsbc: true, pdi: true, helpers: true, system: true,
    signal: true, peptide: true, chaperone: true, foldase: true,
  };

  const FIELD_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, orf: true, insert: true,
    bonds: true, disulfides: true, pairs: true, cys: true,
    host: true, strain: true, organism: true, chassis: true,
    compartment: true, location: true, localization: true,
    pathway: true, secretion: true, route: true,
    environment: true, redox: true, folding: true,
    linker: true,
    cleavage: true, protease: true, site: true, tev: true, thrombin: true,
    isomerase: true, dsbc: true, pdi: true, helpers: true, system: true,
    signal: true, peptide: true, chaperone: true, foldase: true,
  };

  const OPEN_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, orf: true, insert: true,
    bonds: true, disulfides: true, pairs: true, cys: true, linker: true,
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

  function tokensOf(blob) {
    return String(blob || '')
      .split(/[+,;|/]| y | and /i)
      .map(function (item) { return cleanToken(item); })
      .filter(function (item) { return item.length > 0; });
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

  function declaredSeq(raw, catalog, key) {
    return !resolveSeq(raw, catalog, key).empty;
  }

  function cysPositions(protein) {
    const hits = [];
    const src = String(protein || '');
    for (let i = 0; i < src.length; i += 1) {
      if (src.charAt(i) === 'C') hits.push(i + 1);
    }
    return hits;
  }

  function parsePairs(raw) {
    const pairs = [];
    const text = String(raw || '');
    const re = /C?\s*(\d+)\s*[-–:]\s*C?\s*(\d+)/gi;
    let match;
    while ((match = re.exec(text))) {
      pairs.push({ a: Number(match[1]), b: Number(match[2]), raw: match[0] });
    }
    return pairs;
  }

  function parseBondCount(raw) {
    const text = cleanToken(raw);
    if (/^\d+$/.test(text)) return Number(text);
    const pairs = parsePairs(text);
    if (pairs.length) return pairs.length;
    const nums = text.match(/\d+/g);
    if (nums && nums.length && !/[-–:]/.test(text) && /^[\d\s,|+]+$/.test(text)) return nums.length;
    return 0;
  }

  function fileField(source, keys) {
    const re = new RegExp('(?:^|\\n)\\s*(?:' + keys + ')\\s*[:=]\\s*([^\\n]+)', 'i');
    const match = re.exec(source);
    if (!match) return '';
    return match[1].replace(/["']/g, '').trim();
  }

  function hostClass(token) {
    const t = blobOf(token);
    if (!t) return { kind: 'unknown', bacterial: false, eukaryote: false, token: '' };
    if (/\b(shuffle|origami|cydisco)\b/.test(t) || /rosetta\s*gami/.test(t)) {
      return { kind: 'bacteria', bacterial: true, eukaryote: false, token: t };
    }
    if (/\b(bl21|k 12|k12|dh5a|dh5|mg1655|dh10b|top10|jm109|origami|shuffle|rosetta|cydisco|hms174|tuner)\b/.test(t)
      || /\b(e coli|escherichia|ecoli|bacteria|bacterias|bacillus|pseudomonas)\b/.test(t)) {
      return { kind: 'bacteria', bacterial: true, eukaryote: false, token: t };
    }
    if (/\b(levadura|levaduras|yeast|yeasts|cerevisiae|pastoris|saccharomyces|pichia|komagataella)\b/.test(t)) {
      return { kind: 'yeast', bacterial: false, eukaryote: true, token: t };
    }
    if (/\b(mamifero|mamiferos|mammal|mammals|mammalian|human|humano|cho|hek|hek293[a-z0-9]*|hela)\b/.test(t)) {
      return { kind: 'mammal', bacterial: false, eukaryote: true, token: t };
    }
    if (/\b(planta|plantas|plant|plants|arabidopsis|nicotiana|thaliana|benthamiana)\b/.test(t)) {
      return { kind: 'plant', bacterial: false, eukaryote: true, token: t };
    }
    return { kind: 'unknown', bacterial: false, eukaryote: false, token: t };
  }

  function oxidizingStrain(blob) {
    const t = blobOf(blob);
    if (!t) return false;
    if (/\bshuffle\b/.test(t)) return true;
    if (/\borigami\b/.test(t)) return true;
    if (/rosetta\s*gami/.test(t)) return true;
    if (/\bcydisco\b/.test(t)) return true;
    if (/\bdsba\b/.test(t) || /\bdsbc\b/.test(t)) return true;
    if (/\berv1p?\b/.test(t) || /\bpdi\b/.test(t)) return true;
    if (/\btrxb\b/.test(t) && /\bgor\b/.test(t)) return true;
    return false;
  }

  function hasIsomerase(blob, compartment) {
    const t = blobOf(blob);
    if (/\bshuffle\b/.test(t)) return true;
    if (/\bcydisco\b/.test(t)) return true;
    if (/\bdsbc\b/.test(t) || /\bpdi\b/.test(t)) return true;
    if (compartment === 'periplasm' || compartment === 'secreted') return true;
    return false;
  }

  function compartmentKind(token) {
    const t = blobOf(token);
    if (!t) return '';
    if (/\b(periplasm|periplasma|periplasmic|periplasmico)\b/.test(t)) return 'periplasm';
    if (/\b(er|reticulo|endoplasmic|retículo)\b/.test(t) || t === 're') return 'er';
    if (/\b(secreted|extracellular|secretory|secrecion|secretado|extracelular|medium|medio)\b/.test(t)) return 'secreted';
    if (/\b(cytoplasm|citoplasma|cytosol|citosol|cytoplasmic|citoplasmico)\b/.test(t)) return 'cytoplasm';
    return '';
  }

  function pathwayKind(token) {
    const t = blobOf(token);
    if (!t) return '';
    if (/\b(periplasm|periplasma|sec|tat|secretion|secrecion|secretory|export)\b/.test(t)) return 'secretion';
    if (/\b(cytoplasm|citoplasma|cytosol)\b/.test(t)) return 'cytoplasm';
    return '';
  }

  function envKind(token) {
    const t = blobOf(token);
    if (!t) return '';
    if (/\b(reducing|reductor|reduced|reducido|reductive)\b/.test(t)) return 'reducing';
    if (/\b(oxidizing|oxidante|oxidized|oxidado|oxidative|oxidativo)\b/.test(t)) return 'oxidizing';
    return '';
  }

  function oxidizingCompartment(kind) {
    return kind === 'periplasm' || kind === 'er' || kind === 'secreted';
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

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(oxidative_folding|disulfide|cysteine|redox)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        sequence: null,
        linker: null,
        bondsRaw: '',
        pairs: [],
        declaredBonds: 0,
        host: '',
        compartment: '',
        pathway: '',
        environment: '',
        helpers: '',
        cleavage: '',
        signal: '',
      };
      let opened = false;
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !design.host) {
          design.host = cleanToken(field.raw);
          return;
        }
        if (COMP_KEYS[field.key] && !design.compartment) {
          design.compartment = cleanToken(field.raw);
          return;
        }
        if (PATH_KEYS[field.key] && !design.pathway) {
          design.pathway = cleanToken(field.raw);
          return;
        }
        if (ENV_KEYS[field.key] && !design.environment) {
          design.environment = cleanToken(field.raw);
          return;
        }
        if (HELP_KEYS[field.key]) {
          design.helpers = [design.helpers, cleanToken(field.raw)].filter(Boolean).join(' ');
          if ((field.key === 'signal' || field.key === 'peptide') && !design.signal) {
            design.signal = cleanToken(field.raw);
          }
          return;
        }
        if (CUT_KEYS[field.key] && !design.cleavage) {
          design.cleavage = cleanToken(field.raw) || field.key;
          return;
        }
        if (LINK_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (!resolved.empty) {
            design.linker = resolved;
            opened = true;
          }
          return;
        }
        if (BOND_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          const named = lookupSequence(token, catalog);
          const value = named != null ? named : token;
          const stripped = stripPrefix(value);
          if (!declaredContent(stripped.body) && !declaredContent(value)) return;
          design.bondsRaw = [design.bondsRaw, stripped.body || value].filter(Boolean).join(', ');
          parsePairs(stripped.body || value).forEach(function (pair) { design.pairs.push(pair); });
          const count = parseBondCount(stripped.body || value);
          if (count > design.declaredBonds) design.declaredBonds = count;
          opened = true;
          return;
        }
        if (!SEQ_KEYS[field.key]) return;
        const resolved = resolveSeq(field.raw, catalog, field.key);
        if (resolved.empty) return;
        if (!design.sequence) design.sequence = resolved;
        opened = true;
      });
      if (!design.host) design.host = fileHost;
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const seq = design.sequence;
    const protein = seq ? seq.protein : '';
    const positions = cysPositions(protein);
    const cysCount = Math.round(positions.length);
    const declared = Math.round(design.declaredBonds || 0);
    const pairBonds = design.pairs.length;
    const inferredBonds = declared || pairBonds || (cysCount >= CYS_EXPECT && cysCount % 2 === 0 ? Math.round(cysCount / 2) : 0);
    const expectSs = declared > 0 || pairBonds > 0 || cysCount >= CYS_EXPECT;
    const hostBlob = [design.host, design.helpers, design.signal].filter(Boolean).join(' ');
    const host = hostClass(design.host || hostBlob);
    const comp = compartmentKind(design.compartment);
    const path = pathwayKind(design.pathway);
    const env = envKind(design.environment);
    const oxidizing = oxidizingStrain(hostBlob) || env === 'oxidizing';
    const secreted = oxidizingCompartment(comp) || path === 'secretion' || !!(design.signal && declaredContent(design.signal));
    const isomerase = hasIsomerase(hostBlob, secreted && host.bacterial ? (comp || 'periplasm') : comp);
    const bacterialCytoplasm = host.bacterial && !oxidizing && !secreted && (comp === 'cytoplasm' || comp === '' || path === 'cytoplasm');
    const eukCytoplasm = host.eukaryote && !secreted && (comp === 'cytoplasm' || (comp === '' && !design.signal));
    let conflict = false;
    let reducingIssue = false;

    if (seq && seq.bad && seq.bad.length) {
      out.push(diagnostic(
        'W-SS-CHARS',
        'warning',
        'W-SS-CHARS: la secuencia de ' + designWhere(design) + ' trae caracteres fuera del alfabeto ('
          + seq.bad.join(', ') + '). ' + LIMIT,
        line,
      ));
    }
    if (design.linker && design.linker.bad && design.linker.bad.length) {
      out.push(diagnostic(
        'W-SS-CHARS',
        'warning',
        'W-SS-CHARS: el enlazador de ' + designWhere(design) + ' trae caracteres fuera del alfabeto ('
          + design.linker.bad.join(', ') + '). ' + LIMIT,
        line,
      ));
    }

    if ((comp === 'cytoplasm' && (path === 'secretion' || oxidizingCompartment(compartmentKind(design.pathway))))
      || (comp && oxidizingCompartment(comp) && path === 'cytoplasm')
      || (env === 'reducing' && expectSs && (declared > 0 || pairBonds > 0))) {
      conflict = true;
      out.push(diagnostic(
        'W-SS-CONFLICT',
        'warning',
        'W-SS-CONFLICT: ' + designWhere(design) + ' declara un conflicto redox'
          + (comp === 'cytoplasm' && path === 'secretion' ? ' (compartment cytoplasm junto a pathway de secreción o periplasma)' : '')
          + (env === 'reducing' && (declared > 0 || pairBonds > 0) ? ' (entorno reductor junto a puentes disulfuro obligatorios)' : '')
          + '. ' + DEMARCO09 + ' ' + BERKMEN,
        line,
      ));
    }

    if (expectSs && (bacterialCytoplasm || (eukCytoplasm && !oxidizing))) {
      reducingIssue = true;
      out.push(diagnostic(
        'W-SS-REDUCING',
        'warning',
        'W-SS-REDUCING: ' + designWhere(design) + ' espera puentes disulfuro ('
          + cysCount + ' Cys'
          + (declared ? ', ' + declared + ' puentes declarados' : '')
          + ') en un entorno reductor'
          + (design.host ? ' (' + design.host + ')' : '')
          + ' sin cepa o sistema oxidante (SHuffle, Origami, Rosetta-gami, CyDisCo, DsbA/DsbC, Erv1p, PDI) ni secreción a periplasma, RE o exterior. '
          + DEMARCO09 + ' ' + DEMARCO25 + ' ' + BERKMEN,
        line,
      ));
    }

    const odd = cysCount % 2 === 1;
    if (odd && (expectSs || cysCount >= ODD_CYS_MIN)) {
      out.push(diagnostic(
        'W-SS-ODD',
        'warning',
        'W-SS-ODD: ' + designWhere(design) + ' tiene ' + cysCount
          + ' cisteínas, un recuento impar. Queda una Cys libre, con riesgo de agregación intermolecular o mal emparejamiento. '
          + BERKMEN,
        line,
        { cys: cysCount },
      ));
    }

    if (declared > 0 && cysCount < Math.round(2 * declared)) {
      out.push(diagnostic(
        'W-SS-MISMATCH',
        'warning',
        'W-SS-MISMATCH: ' + designWhere(design) + ' declara ' + declared
          + ' puentes y la secuencia solo tiene ' + cysCount + ' Cys; hacen falta '
          + Math.round(2 * declared) + '. ' + BERKMEN,
        line,
        { bonds: declared, cys: cysCount },
      ));
    }

    const used = {};
    design.pairs.forEach(function (pair) {
      const a = Math.round(pair.a);
      const b = Math.round(pair.b);
      const len = Math.round(protein.length);
      function badPos(pos) {
        if (!protein) return 'no hay secuencia para comprobar la posición ' + pos;
        if (pos < 1 || pos > len) return 'la posición ' + pos + ' queda fuera de 1–' + len;
        if (protein.charAt(pos - 1) !== 'C') {
          return 'la posición ' + pos + ' es ' + protein.charAt(pos - 1) + ', no Cys';
        }
        return '';
      }
      const whyA = badPos(a);
      const whyB = badPos(b);
      if (whyA || whyB || a === b) {
        out.push(diagnostic(
          'W-SS-PAIR',
          'warning',
          'W-SS-PAIR: el par ' + pair.raw + ' de ' + designWhere(design) + ' no es válido'
            + (whyA ? ': ' + whyA : '')
            + (whyB ? (whyA ? '; ' : ': ') + whyB : '')
            + (a === b ? ': las dos posiciones son la misma Cys' : '')
            + '. ' + BERKMEN,
          line,
        ));
      }
      [a, b].forEach(function (pos) {
        if (used[pos]) {
          out.push(diagnostic(
            'W-SS-PAIR',
            'warning',
            'W-SS-PAIR: la Cys ' + pos + ' de ' + designWhere(design) + ' participa en dos puentes. ' + BERKMEN,
            line,
          ));
        }
        used[pos] = true;
      });
    });

    const bondLoad = Math.max(declared, pairBonds, inferredBonds);
    const cysLoad = cysCount;
    if (host.bacterial && !isomerase
      && (Math.round(bondLoad) >= ISOMERASE_BONDS || Math.round(cysLoad) >= ISOMERASE_CYS)) {
      out.push(diagnostic(
        'W-SS-ISOMERASE',
        'warning',
        'W-SS-ISOMERASE: ' + designWhere(design) + ' acumula '
          + Math.round(bondLoad) + ' puentes / ' + cysLoad
          + ' Cys en bacteria sin isomerasa (DsbC, PDI, SHuffle o CyDisCo). Origami oxida y no aporta DsbC citoplasmática. Hay riesgo de mezcla de puentes. '
          + LOBSTEIN + ' ' + GACIARZ + ' ' + BERKMEN,
        line,
      ));
    }

    if (design.linker && design.linker.protein && design.linker.protein.indexOf('C') >= 0) {
      out.push(diagnostic(
        'W-SS-LINKER',
        'warning',
        'W-SS-LINKER: el enlazador de ' + designWhere(design) + ' contiene cisteína. Una Cys en el enlazador puede formar un puente intermolecular. No se reescribe la secuencia. '
          + BERKMEN,
        line,
      ));
    }

    if (protein.indexOf('CC') >= 0) {
      out.push(diagnostic(
        'W-SS-VICINAL',
        'warning',
        'W-SS-VICINAL: ' + designWhere(design) + ' tiene cisteínas adyacentes (motivo CC). El par vicinal puede oxidarse mal. No se reescribe la secuencia. '
          + BERKMEN,
        line,
      ));
    }
    if (protein.length && (protein.charAt(0) === 'C' || protein.charAt(protein.length - 1) === 'C')) {
      out.push(diagnostic(
        'W-SS-VICINAL',
        'info',
        'W-SS-VICINAL: ' + designWhere(design) + ' tiene una Cys pegada al extremo '
          + (protein.charAt(0) === 'C' ? 'N' : 'C')
          + '. No se reescribe la secuencia. ' + BERKMEN,
        line,
      ));
    }
    if (design.cleavage && protein) {
      const cutBlob = blobOf(design.cleavage);
      CLEAVAGE.forEach(function (item) {
        if (cutBlob && cutBlob.indexOf(blobOf(item.name)) < 0 && blobOf(item.name).indexOf(cutBlob) < 0
          && cutBlob !== 'tev' && cutBlob !== 'thrombin') {
          if (cutBlob.indexOf(blobOf(item.motif)) < 0) return;
        }
        const at = protein.indexOf(item.motif);
        if (at < 0) return;
        const left = at > 0 ? protein.charAt(at - 1) : '';
        const right = at + item.motif.length < protein.length ? protein.charAt(at + item.motif.length) : '';
        if (left === 'C' || right === 'C' || protein.charAt(at) === 'C') {
          out.push(diagnostic(
            'W-SS-VICINAL',
            'warning',
            'W-SS-VICINAL: hay una Cys junto al sitio de corte ' + item.name + ' de ' + designWhere(design)
              + '. No se reescribe la secuencia. ' + BERKMEN,
            line,
          ));
        }
      });
      if (/cys|cistein/.test(cutBlob) === false) {
        const rawMotif = compactSeq(stripPrefix(design.cleavage).body);
        if (rawMotif.length >= 4 && AA.indexOf(rawMotif.charAt(0)) >= 0 && protein.indexOf(rawMotif) >= 0) {
          const at = protein.indexOf(rawMotif);
          const left = at > 0 ? protein.charAt(at - 1) : '';
          const right = at + rawMotif.length < protein.length ? protein.charAt(at + rawMotif.length) : '';
          if (left === 'C' || right === 'C') {
            out.push(diagnostic(
              'W-SS-VICINAL',
              'warning',
              'W-SS-VICINAL: hay una Cys junto al sitio de corte declarado de ' + designWhere(design)
                + '. No se reescribe la secuencia. ' + BERKMEN,
              line,
            ));
          }
        }
      }
    }

    const warnings = out.filter(function (item) { return item.severity !== 'info'; });
    if (!warnings.length && !conflict && !reducingIssue) {
      out.push(diagnostic(
        'I-SS',
        'info',
        'I-SS: ' + designWhere(design) + '. Cys: ' + cysCount
          + '. Puentes declarados: ' + declared
          + '. Huésped: ' + (design.host || 'no declarado')
          + '. Compartimento: ' + (design.compartment || (secreted ? 'oxidante' : 'no declarado'))
          + '. Configuración redox consistente. ' + LIMIT + ' '
          + DEMARCO09 + ' ' + DEMARCO25 + ' ' + LOBSTEIN + ' ' + GACIARZ + ' ' + BERKMEN,
        line,
        { cys: cysCount, bonds: declared },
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

  function hasDeclaredDisulfide(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredDisulfide: hasDeclaredDisulfide,
    hostClass: hostClass,
    compartmentKind: compartmentKind,
    oxidizingStrain: oxidizingStrain,
    hasIsomerase: hasIsomerase,
    translateDna: translateDna,
    cysPositions: cysPositions,
    resolveSeq: resolveSeq,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    DEMARCO09: DEMARCO09,
    DEMARCO25: DEMARCO25,
    LOBSTEIN: LOBSTEIN,
    GACIARZ: GACIARZ,
    BERKMEN: BERKMEN,
    LIMIT: LIMIT,
    CYS_EXPECT: CYS_EXPECT,
    ISOMERASE_BONDS: ISOMERASE_BONDS,
    ISOMERASE_CYS: ISOMERASE_CYS,
  };
});
