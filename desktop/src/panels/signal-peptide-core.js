/* Auditoría local de péptidos señal y de la estrategia de secreción.
   Una enzima industrial o una proteína recombinante falla en el banco
   cuando el péptido señal Sec no tiene la arquitectura n/h/c, la región
   h es corta o poco hidrofóbica, el sitio de corte de la peptidasa
   señal I viola la regla (−3,−1), la ruta Tat no lleva el motivo de
   doble arginina, una etiqueta N-terminal tapa el péptido, el ADN no
   empieza en el codón 1 o no está en marco, o el péptido se usa fuera
   de su huésped habitual. La regla 31 cubre el marco y los enlazadores
   de una fusión. La regla 29 cubre la geometría del RBS. Este módulo
   audita la secreción escrita dentro de un bloque secretion, signal,
   signal_peptide o export. No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o sin él:
   - péptido: `peptide:`, `signal:`
   - carga madura: `protein:`, `cargo:`, `mature:`
   - ruta: `pathway:`, `route:` (`sec` / `tat` / `spi`)
   - huésped: `host:`, `organism:`
   - etiqueta: `tag:`, `n_tag:`, `tag_pos:`, `terminus:`
   - plegado o cofactor: `folded:`, `folding:`, `cofactor:`, `cofactors:`
   - proteasa: `protease:`, `protease_site:`
   Una línea `gene`, un `cds`, un `sequence nombre = "..."` de archivo
   o `emit_signal(...)` no abren la regla. Los comentarios se anulan
   primero. La llave `{` puede ir en la línea siguiente, con una línea
   en blanco o un comentario de línea o de bloque entre el encabezado y
   la llave, y el péptido puede ir en la misma línea que la llave. El
   literal se lee tal cual. Un valor puede ir entre comillas o desnudo,
   con prefijo `dna:` o `aa:` / `protein:`, o puede nombrar un
   `sequence nombre = "..."` del mismo archivo, o un péptido canónico
   (`pelB`, `ompA`, `torA`, `alpha_factor`, `IgK`). El catálogo se
   resuelve PRIMERO; después, un valor vacío o solo con separadores
   (`"+"`, `","`, `"|"`, espacios) no abre la regla. Los nombres de
   huésped se pliegan con normalize('NFD') para aceptar `mamífero`,
   `levadura`, `bacterias`, `e. coli` y líneas celulares comunes.

   Un valor claramente nucleotídico (solo A/C/G/T/U, al menos 6 letras,
   o prefijo `dna:`) se traduce en marco con el código estándar. Un
   valor con una letra de aminoácido fuera de A/C/G/T/U se lee como
   proteína. Un péptido de ADN de menos de 6 letras no se inventa.

   Literatura primaria, no hojas de un proveedor:
   - von Heijne G. 1983. Eur. J. Biochem. 133(1):17-21.
     doi:10.1111/j.1432-1033.1983.tb07424.x. Patrones de secuencia del
     sitio de corte de los péptidos señal.
   - von Heijne G. 1990. J. Membr. Biol. 115(3):195-201.
     doi:10.1007/BF01868635. La regla (−3,−1) de la peptidasa señal I:
     residuos pequeños en −3 y −1.
   - Kyte J, Doolittle RF. 1982. J. Mol. Biol. 157(1):105-132.
     doi:10.1016/0022-2836(82)90515-0. Escala de hidropatía usada en
     la región h.
   - Berks BC. 1996. Mol. Microbiol. 22(3):393-404.
     doi:10.1046/j.1365-2958.1996.00114.x. El sistema Tat y el motivo
     de doble arginina.
   - Berks BC, Palmer T, Sargent F. 2003. Curr. Opin. Microbiol.
     6(2):187-193. doi:10.1016/S1369-5274(03)00035-3. Tat transporta
     proteínas ya plegadas y cofactores; Sec transporta cadenas
     desplegadas.
   - Choo KH, Ranganathan S. 2008. BMC Bioinformatics 9:S15.
     doi:10.1186/1471-2105-9-S12-S15. Revisión de péptidos señal y de
     su arquitectura n/h/c.
   - Owji H, Nezafat N, Negahdaripour M, Hajiebrahimi A, Ghasemi Y.
     2018. Eur. J. Cell Biol. 97(6):422-441.
     doi:10.1016/j.ejcb.2018.06.003. Revisión de péptidos señal en
     bacterias y eucariotas.

   Heurísticas que este archivo declara, porque esos artículos no
   imprimen el entero como corte único de laboratorio:
   - Longitud del péptido Sec: 15–45 aa. 15 y 45 no avisan. Tat: 20–50
     aa. Fuera de rango es W-SEC-LEN.
   - Región n: al menos 1 aa y carga neta (K+R−D−E) ≥ 1. Carga 0 avisa.
   - Región h: 7–15 aa. 7 y 15 no avisan. Hidrofobicidad media
     Kyte-Doolittle redondeada a 2 decimales ≥ 1,00. 1,00 no avisa.
   - Región c: 3–10 aa hasta el corte. Fuera de eso, el corte es ambiguo.
   - (−3,−1): A/G/S/C en ambas posiciones. Cualquier otra letra avisa.
   - Prolina en −3, −1 o +1 bloquea o desvía el corte.
   - Carga negativa (D/E) dentro de la región h.
   - Motivo Tat: R-R, y el consenso S/T-R-R-x-F-L-K cuando está escrito.
   - `W-SEC-STOP`: un `*` en aminoácidos, o `TAA`/`TAG`/`TGA` al traducir
     el ADN, no se borra en silencio. Un stop interno o prematuro avisa.
   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`), para que un
   residuo IEEE-754 no avise y luego imprima el propio umbral.

   Límites: heurísticas locales basadas en reglas de consenso
   publicadas. NO es un predictor entrenado tipo red neuronal (SignalP
   u otro). No predice eficiencia de secreción ni rendimiento. Sin red.
   No reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioSignalPeptide = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LEN_MIN_SEC = 15;
  const LEN_MAX_SEC = 45;
  const LEN_MIN_TAT = 20;
  const LEN_MAX_TAT = 50;
  const H_LEN_MIN = 7;
  const H_LEN_MAX = 15;
  const H_HYDRO_MIN = 1.0;
  const N_CHARGE_MIN = 1;
  const C_LEN_MIN = 3;
  const C_LEN_MAX = 10;
  const N_START_MAX = 8;

  const KD = {
    A: 1.8, R: -4.5, N: -3.5, D: -3.5, C: 2.5, E: -3.5, Q: -3.5, G: -0.4,
    H: -3.2, I: 4.5, L: 3.8, K: -3.9, M: 1.9, F: 2.8, P: -1.6, S: -0.8,
    T: -0.7, W: -0.9, Y: -1.3, V: 4.2,
  };

  const SMALL_CUT = { A: true, G: true, S: true, C: true };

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

  const NAMED = {
    pelb: { aa: 'MKYLLPTAAAGLLLLAAQPAMA', host: 'ecoli', path: 'sec' },
    ompa: { aa: 'MKKTAIAIAVALAGFATVAQA', host: 'ecoli', path: 'sec' },
    phoa: { aa: 'MKQSTIALALLPLLFTPVTKA', host: 'ecoli', path: 'sec' },
    dsba: { aa: 'MKKIWLALAGLVLAFSASA', host: 'ecoli', path: 'sec' },
    male: { aa: 'MKIKTGARILALSALTTMMFSASALA', host: 'ecoli', path: 'sec' },
    stii: { aa: 'MKKNIAFLLASMFVFSIATNAYA', host: 'ecoli', path: 'sec' },
    lpp: { aa: 'MKATKLVLGAVILGSTLLAG', host: 'ecoli', path: 'sec' },
    tora: { aa: 'MNNNDLFQASRRRFLAQLGGLTVAGMLGPSLLTPRRATA', host: 'ecoli', path: 'tat' },
    sufi: { aa: 'MSLSRRQFIQASGIALCAGAVPLKASA', host: 'ecoli', path: 'tat' },
    amye: { aa: 'MFAKRFKTSLLPLFAGFLLLFHLVLAGPAAASA', host: 'bacillus', path: 'sec' },
    apre: { aa: 'MRSKKLWISLLFALTLIFTMAFSNMSVQA', host: 'bacillus', path: 'sec' },
    npre: { aa: 'MGLGKKLSVAVAASFMSLTISLPGVQA', host: 'bacillus', path: 'sec' },
    sacb: { aa: 'MNIKKFAKQATVLTFTTALLAGGATQAFA', host: 'bacillus', path: 'sec' },
    alpha_factor: { aa: 'MRFPSIFTAVLFAASSALAAPVNTTTEDETAQIPAEAVIGYSDLEGDFDVAVLPFSNSTNNGLLFINTTIASIAAKEEGVSLEKR', host: 'yeast', path: 'sec' },
    mfa1: { aa: 'MRFPSIFTAVLFAASSALAAPVNTTTEDETAQIPAEAVIGYSDLEGDFDVAVLPFSNSTNNGLLFINTTIASIAAKEEGVSLEKR', host: 'yeast', path: 'sec' },
    suc2: { aa: 'MLLQAFLFLLAGFAAKISA', host: 'yeast', path: 'sec' },
    pho5: { aa: 'MFKSVVYSILAASLANA', host: 'yeast', path: 'sec' },
    igk: { aa: 'METDTLLLWVLLLWVPGSTG', host: 'mammal', path: 'sec' },
    tpa: { aa: 'MDAMKRGLCCVLLLCGAVFVSP', host: 'mammal', path: 'sec' },
    albumin: { aa: 'MKWVTFISLLFLFSSAYS', host: 'mammal', path: 'sec' },
    il2: { aa: 'MYRMQLLSCIALSLALVTNS', host: 'mammal', path: 'sec' },
  };

  const PROTEASES = [
    { name: 'TEV', motif: 'ENLYFQG' },
    { name: 'trombin', motif: 'LVPRGS' },
    { name: 'Xa', motif: 'IEGR' },
    { name: 'HRV3C', motif: 'LEVLFQGP' },
  ];

  const VON1983 = 'von Heijne G. 1983. Eur. J. Biochem. 133(1):17-21. doi:10.1111/j.1432-1033.1983.tb07424.x: patrones de secuencia del sitio de corte de los péptidos señal.';
  const VON1990 = 'von Heijne G. 1990. J. Membr. Biol. 115(3):195-201. doi:10.1007/BF01868635: la regla (−3,−1) pide residuos pequeños en −3 y −1 para la peptidasa señal I.';
  const KYTE = 'Kyte J, Doolittle RF. 1982. J. Mol. Biol. 157(1):105-132. doi:10.1016/0022-2836(82)90515-0: escala de hidropatía usada para medir la región h.';
  const BERKS1996 = 'Berks BC. 1996. Mol. Microbiol. 22(3):393-404. doi:10.1046/j.1365-2958.1996.00114.x: el sistema Tat reconoce un motivo de doble arginina.';
  const BERKS2003 = 'Berks BC, Palmer T, Sargent F. 2003. Curr. Opin. Microbiol. 6(2):187-193. doi:10.1016/S1369-5274(03)00035-3: Tat transporta proteínas plegadas y cofactores; Sec transporta cadenas desplegadas.';
  const CHOO = 'Choo KH, Ranganathan S. 2008. BMC Bioinformatics 9:S15. doi:10.1186/1471-2105-9-S12-S15: revisión de la arquitectura n/h/c de los péptidos señal.';
  const OWJI = 'Owji H, Nezafat N, Negahdaripour M, Hajiebrahimi A, Ghasemi Y. 2018. Eur. J. Cell Biol. 97(6):422-441. doi:10.1016/j.ejcb.2018.06.003: revisión de péptidos señal en bacterias y eucariotas.';
  const HEURISTIC = 'Es heurístico: longitud Sec 15–45 aa y Tat 20–50 aa (15, 45, 20 y 50 no avisan); región n con carga neta K+R−D−E ≥ 1 (carga 0 avisa); región h de 7–15 aa (7 y 15 no avisan) con hidrofobicidad media Kyte-Doolittle redondeada a 2 decimales ≥ 1,00 (1,00 no avisa); región c de 3–10 aa; (−3,−1) = A/G/S/C; prolina en −3, −1 o +1; D/E en la región h. Esos enteros no los imprimen von Heijne 1983/1990, Kyte & Doolittle 1982, Berks 1996, Berks, Palmer & Sargent 2003, Choo & Ranganathan 2008 ni Owji et al. 2018 como umbral único. Cada corte compara el valor REDONDEADO con el límite.';
  const LIMIT = 'Heurísticas locales basadas en reglas de consenso publicadas. No es un predictor entrenado tipo red neuronal. No predice eficiencia de secreción ni rendimiento. Sin red. No reescribe la secuencia.';

  const CITE = {
    von1983: VON1983,
    von1990: VON1990,
    kyte: KYTE,
    berks1996: BERKS1996,
    berks2003: BERKS2003,
    choo: CHOO,
    owji: OWJI,
    heuristic: HEURISTIC,
    limit: LIMIT,
  };

  const PEPTIDE_KEYS = { peptide: true, signal: true };
  const CARGO_KEYS = { protein: true, cargo: true, mature: true };
  const PATH_KEYS = { pathway: true, route: true };
  const HOST_KEYS = { host: true, organism: true };
  const TAG_KEYS = { tag: true, n_tag: true, tag_pos: true, terminus: true };
  const FOLD_KEYS = { folded: true, folding: true, cofactor: true, cofactors: true };
  const PROT_KEYS = { protease: true, protease_site: true };

  const FIELD_KEYS = {
    peptide: true, signal: true, protein: true, cargo: true, mature: true,
    pathway: true, route: true, host: true, organism: true,
    tag: true, n_tag: true, tag_pos: true, terminus: true,
    folded: true, folding: true, cofactor: true, cofactors: true,
    protease: true, protease_site: true,
  };

  const OPEN_KEYS = {
    peptide: true, signal: true, protein: true, cargo: true, mature: true,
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
    while (i < body.length && body[i] !== '\n' && body[i] !== ',' && body[i] !== ';' && body[i] !== '}' && body[i] !== '{') {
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

  function round2(value) {
    return Math.round(Number(value) * 100) / 100;
  }

  function format2(value) {
    const rounded = round2(value);
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded)).replace('.', ',');
    return rounded.toFixed(2).replace('.', ',');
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

  function namedPeptide(token) {
    const key = foldHost(token).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (NAMED[key]) return { name: key, aa: NAMED[key].aa, host: NAMED[key].host, path: NAMED[key].path };
    const compact = key.replace(/_/g, '');
    const names = Object.keys(NAMED);
    for (let i = 0; i < names.length; i += 1) {
      if (names[i].replace(/_/g, '') === compact) {
        return { name: names[i], aa: NAMED[names[i]].aa, host: NAMED[names[i]].host, path: NAMED[names[i]].path };
      }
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
    const pref = /^(dna|aa|protein)\s*:\s*/i.exec(compact);
    if (!pref) return { prefix: '', body: compact };
    return { prefix: pref[1].toLowerCase(), body: compact.slice(pref[0].length).trim() };
  }

  function translateDna(dna) {
    const source = String(dna || '');
    let aa = '';
    for (let i = 0; i + 3 <= source.length; i += 3) {
      const codon = source.slice(i, i + 3);
      aa += Object.prototype.hasOwnProperty.call(CODON, codon) ? CODON[codon] : 'X';
    }
    return { aa: aa, remainder: source.length % 3 };
  }

  function resolveLiteral(raw, catalog) {
    const token = cleanToken(raw);
    const namedSeq = lookupSequence(token, catalog);
    const namedPep = namedSeq == null ? namedPeptide(token) : null;
    const source = namedSeq != null ? namedSeq : (namedPep ? namedPep.aa : token);
    const ref = namedSeq != null ? token : (namedPep ? namedPep.name : '');
    const stripped = stripPrefix(source);
    if (!declaredContent(stripped.body)) {
      return {
        raw: token, empty: true, kind: '', dna: '', aa: '', bad: [], ref: ref,
        compact: '', named: namedPep, prefix: stripped.prefix,
      };
    }
    const compact = compactSeq(stripped.body);
    const prefix = stripped.prefix;
    const dnaOnly = compact.length > 0 && /^[ACGTU]+$/.test(compact);
    const aaOnly = compact.length > 0 && /^[ACDEFGHIKLMNPQRSTVWY*]+$/.test(compact);
    const bad = [];
    function collectBad(alphabet) {
      for (let i = 0; i < compact.length; i += 1) {
        const ch = compact.charAt(i);
        if (!alphabet.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
      }
    }
    if (prefix === 'dna' || (!prefix && dnaOnly && compact.length >= 6 && !namedPep)) {
      collectBad(/[ACGTU]/);
      const dna = bad.length ? '' : compact.replace(/U/g, 'T');
      const translation = dna ? translateDna(dna) : { aa: '', remainder: 0 };
      return {
        raw: token, empty: false, kind: 'dna', dna: dna, aa: translation.aa,
        bad: bad, ref: ref, compact: compact, named: namedPep, prefix: prefix,
        remainder: translation.remainder, startCodon: dna ? dna.slice(0, 3) : '',
        stopAt: translation.aa.indexOf('*'),
      };
    }
    collectBad(/[ACDEFGHIKLMNPQRSTVWY*]/);
    const aa = bad.length ? '' : compact;
    return {
      raw: token, empty: false, kind: aaOnly || namedPep || prefix === 'aa' || prefix === 'protein' ? 'aa' : (bad.length ? 'bad' : 'aa'),
      dna: '', aa: aa, bad: bad, ref: ref, compact: compact, named: namedPep, prefix: prefix,
      remainder: 0, startCodon: '',
      stopAt: aa.indexOf('*'),
    };
  }

  function beforeStop(aa) {
    const seq = String(aa || '');
    const at = seq.indexOf('*');
    return at < 0 ? seq : seq.slice(0, at);
  }

  function meanHydro(peptide) {
    const seq = String(peptide || '');
    if (!seq.length) return 0;
    let sum = 0;
    for (let i = 0; i < seq.length; i += 1) {
      const ch = seq.charAt(i);
      sum += Object.prototype.hasOwnProperty.call(KD, ch) ? KD[ch] : 0;
    }
    return sum / seq.length;
  }

  function netCharge(peptide) {
    const seq = String(peptide || '');
    let charge = 0;
    for (let i = 0; i < seq.length; i += 1) {
      const ch = seq.charAt(i);
      if (ch === 'K' || ch === 'R') charge += 1;
      else if (ch === 'D' || ch === 'E') charge -= 1;
    }
    return charge;
  }

  function considerWindow(seq, start, len, best, requireC) {
    const end = start + len;
    if (end > seq.length) return best;
    const cLen = seq.length - end;
    if (cLen < 1) return best;
    if (requireC && (cLen < C_LEN_MIN || cLen > C_LEN_MAX)) return best;
    const hydro = meanHydro(seq.slice(start, end));
    const rounded = round2(hydro);
    if (
      !best
      || rounded > best.score + 1e-12
      || (Math.abs(rounded - best.score) < 1e-12 && len > best.hLen)
    ) {
      return {
        n: seq.slice(0, start),
        h: seq.slice(start, end),
        c: seq.slice(end),
        nLen: start,
        hLen: len,
        cLen: cLen,
        hydro: hydro,
        hydroRounded: rounded,
        nCharge: netCharge(seq.slice(0, start)),
        score: rounded,
      };
    }
    return best;
  }

  function bestHydroWindow(signal, minLen, maxLen) {
    const seq = String(signal || '');
    let best = null;
    const maxStart = Math.min(N_START_MAX, Math.max(1, seq.length - minLen));
    for (let start = 1; start <= maxStart; start += 1) {
      for (let len = minLen; len <= maxLen; len += 1) {
        best = considerWindow(seq, start, len, best, false);
      }
    }
    return best;
  }

  function findArchitecture(signal) {
    const seq = String(signal || '');
    if (seq.length < H_LEN_MIN + 2) return null;
    let best = null;
    const maxStart = Math.min(N_START_MAX, Math.max(1, seq.length - H_LEN_MIN - 1));
    for (let start = 1; start <= maxStart; start += 1) {
      for (let len = H_LEN_MIN; len <= H_LEN_MAX; len += 1) {
        best = considerWindow(seq, start, len, best, true);
      }
    }
    if (best) return best;
    for (let start = 1; start <= maxStart; start += 1) {
      for (let len = H_LEN_MIN; len <= H_LEN_MAX; len += 1) {
        best = considerWindow(seq, start, len, best, false);
      }
    }
    return best;
  }

  function cleavageOf(signal, cargoAa) {
    const pep = String(signal || '');
    const mature = String(cargoAa || '');
    const minus3 = pep.length >= 3 ? pep.charAt(pep.length - 3) : '';
    const minus1 = pep.length >= 1 ? pep.charAt(pep.length - 1) : '';
    const plus1 = mature ? mature.charAt(0) : '';
    const ok = !!(SMALL_CUT[minus3] && SMALL_CUT[minus1]);
    let alt = 0;
    const window = pep.slice(Math.max(0, pep.length - 8));
    for (let i = 2; i < window.length - 1; i += 1) {
      if (SMALL_CUT[window.charAt(i - 2)] && SMALL_CUT[window.charAt(i)]) alt += 1;
    }
    return {
      minus3: minus3,
      minus1: minus1,
      plus1: plus1,
      ok: ok,
      ambiguous: ok && alt > 0,
      site: pep.length,
    };
  }

  function tatMotif(signal) {
    const seq = String(signal || '');
    const rr = seq.indexOf('RR');
    const consensus = /[ST]RR.[FL][LMIV]/.exec(seq);
    const strict = /[ST]RR.[FL]LK/.exec(seq);
    return {
      rr: rr >= 0,
      rrAt: rr >= 0 ? rr + 1 : 0,
      consensus: !!(strict || consensus),
      strict: !!strict,
    };
  }

  function pathwayOf(raw) {
    const t = foldHost(raw).toLowerCase().replace(/[_-]+/g, ' ').trim();
    if (!t) return '';
    if (/\btat\b|\btwin arginine\b|\bdoble arginina\b/.test(t)) return 'tat';
    if (/\bsec\b|\bspi\b|\bpeptidasa\b|\bsignal peptidase\b/.test(t)) return 'sec';
    return t;
  }

  function hostClass(host) {
    const t = foldHost(host).toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    if (/\b(bacillus|subtilis|b subtilis)\b/.test(t)) return 'bacillus';
    if (/\b(bacteria|bacterias|e coli|escherichia|pseudomonas|salmonella|vibrio|lactococcus|corynebacterium|streptomyces|gram)\b/.test(t)) {
      return 'ecoli';
    }
    if (/\b(levadura|levaduras|yeast|yeasts|cerevisiae|pastoris|saccharomyces|pichia|komagataella)\b/.test(t)) {
      return 'yeast';
    }
    if (/\b(mamifero|mamiferos|mammal|mammals|mammalian|human|humans|humano|humanos|mouse|raton|cho|hek|hek293[a-z0-9]*|hela|u2os|a549|jurkat|mcf ?7|huh7|k562|homo sapiens|mus musculus)\b/.test(t)) {
      return 'mammal';
    }
    if (/\b(planta|plantas|plant|plants|arabidopsis|nicotiana|thaliana|benthamiana)\b/.test(t)) {
      return 'plant';
    }
    return 'other';
  }

  function foldNeedsTat(raw) {
    const t = foldHost(raw).toLowerCase();
    if (!t) return false;
    return /\b(folded|plegado|plegada|citoplasm|cytoplasm|cofactor|fes|molybd|molibd|nad|fad|tat)\b/.test(t)
      || t === 'yes' || t === 'si' || t === 'true' || t === '1';
  }

  function foldNeedsSec(raw) {
    const t = foldHost(raw).toLowerCase();
    return /\b(unfolded|desplegad|sec only|solo sec)\b/.test(t);
  }

  function isHisTag(raw) {
    const t = foldHost(raw).toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!t) return false;
    if (/hhhhhh/.test(t)) return true;
    return /^(his|histag|his6|6xhis|hexahis|polyhis|polihis|n?his6|6his)$/.test(t) || /his6|6xhis|hhhhhh/.test(t);
  }

  function tagIsNterm(tag, tagPos, nTag, peptideAa, cargoAa) {
    if (nTag) return true;
    const pos = foldHost(tagPos).toLowerCase();
    if (/\b(n|nterm|n terminal|nterminal|amino)\b/.test(pos)) return true;
    if (/\b(c|cterm|c terminal|cterminal|carbox)\b/.test(pos)) return false;
    const seq = String(peptideAa || cargoAa || '');
    if (/^M?H{6,}/.test(seq)) return true;
    return isHisTag(tag) && !pos;
  }

  function proteaseHits(seq) {
    const hits = [];
    const source = String(seq || '');
    PROTEASES.forEach(function (item) {
      const at = source.indexOf(item.motif);
      if (at >= 0) hits.push({ name: item.name, motif: item.motif, at: at + 1 });
    });
    return hits;
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(secretion|signal_peptide|signal|export)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const fields = readFields(body);
      let host = '';
      let pathway = '';
      let tag = '';
      let nTag = '';
      let tagPos = '';
      let folded = '';
      let protease = '';
      let peptide = null;
      let cargo = null;
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !host) {
          host = foldHost(cleanToken(field.raw));
          return;
        }
        if (PATH_KEYS[field.key] && !pathway) {
          pathway = pathwayOf(field.raw);
          return;
        }
        if (field.key === 'n_tag' && !nTag) {
          nTag = cleanToken(field.raw);
          return;
        }
        if ((field.key === 'tag_pos' || field.key === 'terminus') && !tagPos) {
          tagPos = cleanToken(field.raw);
          return;
        }
        if (field.key === 'tag' && !tag) {
          tag = cleanToken(field.raw);
          return;
        }
        if (FOLD_KEYS[field.key] && !folded) {
          folded = cleanToken(field.raw);
          return;
        }
        if (PROT_KEYS[field.key] && !protease) {
          protease = cleanToken(field.raw);
          return;
        }
        if (PEPTIDE_KEYS[field.key] && !peptide) {
          const resolved = resolveLiteral(field.raw, catalog);
          if (resolved.empty) return;
          peptide = {
            key: field.key,
            raw: field.raw,
            kind: resolved.kind,
            dna: resolved.dna,
            aa: resolved.aa,
            compact: resolved.compact,
            bad: resolved.bad,
            ref: resolved.ref,
            named: resolved.named,
            remainder: resolved.remainder,
            startCodon: resolved.startCodon,
            line: lineOf(source, braceAt + field.offset),
          };
          return;
        }
        if (CARGO_KEYS[field.key] && !cargo) {
          const resolved = resolveLiteral(field.raw, catalog);
          if (resolved.empty) return;
          cargo = {
            key: field.key,
            raw: field.raw,
            kind: resolved.kind,
            dna: resolved.dna,
            aa: resolved.aa,
            compact: resolved.compact,
            bad: resolved.bad,
            ref: resolved.ref,
            named: resolved.named,
            remainder: resolved.remainder,
            startCodon: resolved.startCodon,
            line: lineOf(source, braceAt + field.offset),
          };
        }
      });
      if (!peptide && !cargo) continue;
      designs.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        host: host,
        pathway: pathway,
        tag: tag,
        nTag: nTag,
        tagPos: tagPos,
        folded: folded,
        protease: protease,
        peptide: peptide,
        cargo: cargo,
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

  function signalOf(design) {
    if (design.peptide && design.peptide.aa) return beforeStop(design.peptide.aa);
    if (design.cargo && design.cargo.aa) {
      const mature = beforeStop(design.cargo.aa);
      const arch = findArchitecture(mature.slice(0, 50));
      if (arch) return mature.slice(0, arch.nLen + arch.hLen + arch.cLen);
    }
    return '';
  }

  function problemsOf(design) {
    const out = [];
    const peptide = design.peptide;
    const cargo = design.cargo;
    const hostKind = hostClass(design.host);
    let path = design.pathway;
    if (!path && peptide && peptide.named && peptide.named.path) path = peptide.named.path;

    function charsOf(item) {
      if (!item || !item.bad || !item.bad.length) return;
      out.push(diagnostic(
        'W-SEC-CHARS',
        'warning',
        'W-SEC-CHARS: ' + seqWhere(item) + ' de ' + designWhere(design) + ' contiene caracteres fuera del alfabeto esperado (' + item.bad.join(', ') + '). No se inventa arquitectura, hidrofobicidad ni sitio de corte sobre letras ambiguas. ' + LIMIT,
        item.line,
      ));
    }
    charsOf(peptide);
    charsOf(cargo);

    const pepAa = peptide && peptide.aa ? beforeStop(peptide.aa) : '';
    const cargoAa = cargo && cargo.aa ? beforeStop(cargo.aa) : '';
    const signal = pepAa || signalOf(design);

    function stopOf(item) {
      if (!item || !item.aa || (item.bad && item.bad.length)) return;
      const at = item.aa.indexOf('*');
      if (at < 0) return;
      out.push(diagnostic(
        'W-SEC-STOP',
        'warning',
        'W-SEC-STOP: ' + seqWhere(item) + ' de ' + designWhere(design) + ' contiene un codón de parada (TAA/TAG/TGA, o * en aminoácidos) en la posición ' + (at + 1) + '. No se borra el stop en silencio. ' + LIMIT,
        item.line,
        { stopAt: at + 1 },
      ));
    }
    stopOf(peptide);
    stopOf(cargo);
    const tat = tatMotif(signal);
    if (!path) path = tat.rr ? 'tat' : 'sec';
    const isTat = path === 'tat';

    if (peptide && peptide.kind === 'dna') {
      if (peptide.remainder) {
        out.push(diagnostic(
          'W-SEC-START',
          'warning',
          'W-SEC-START: ' + seqWhere(peptide) + ' de ' + designWhere(design) + ' mide ' + peptide.dna.length + ' nt, que no es múltiplo de 3: el péptido señal queda fuera de marco. ' + LIMIT,
          peptide.line,
        ));
      }
      if (peptide.startCodon && peptide.startCodon !== 'ATG') {
        out.push(diagnostic(
          'W-SEC-START',
          'warning',
          'W-SEC-START: ' + seqWhere(peptide) + ' de ' + designWhere(design) + ' no empieza en el codón 1 (ATG); el primer triplete es ' + peptide.startCodon + '. El péptido señal tiene que abrir el marco. ' + LIMIT,
          peptide.line,
        ));
      }
    } else if (peptide && peptide.aa && peptide.aa.charAt(0) !== 'M' && !peptide.bad.length) {
      out.push(diagnostic(
        'W-SEC-START',
        'warning',
        'W-SEC-START: ' + seqWhere(peptide) + ' de ' + designWhere(design) + ' no empieza por metionina; el péptido señal tiene que ocupar el codón 1. ' + LIMIT,
        peptide.line,
      ));
    }

    if (cargo && cargo.kind === 'dna' && cargo.remainder) {
      out.push(diagnostic(
        'W-SEC-START',
        'warning',
        'W-SEC-START: ' + seqWhere(cargo) + ' de ' + designWhere(design) + ' mide ' + cargo.dna.length + ' nt, que no es múltiplo de 3. ' + LIMIT,
        cargo.line,
      ));
    }

    if (signal && !(peptide && peptide.bad && peptide.bad.length)) {
      const len = signal.length;
      const minLen = isTat ? LEN_MIN_TAT : LEN_MIN_SEC;
      const maxLen = isTat ? LEN_MAX_TAT : LEN_MAX_SEC;
      const roundedLen = Math.round(len);
      if (roundedLen < minLen || roundedLen > maxLen) {
        out.push(diagnostic(
          'W-SEC-LEN',
          'warning',
          'W-SEC-LEN: el péptido señal de ' + designWhere(design) + ' mide ' + roundedLen + ' aa, fuera del rango ' + minLen + '–' + maxLen + ' aa declarado para la ruta ' + (isTat ? 'Tat' : 'Sec') + '. ' + minLen + ' y ' + maxLen + ' no avisan. ' + CHOO + ' ' + OWJI + ' ' + HEURISTIC,
          peptide ? peptide.line : design.line,
          { length: roundedLen, min: minLen, max: maxLen },
        ));
      }
    }

    const arch = signal ? findArchitecture(signal) : null;
    if (signal && !isTat && !(peptide && peptide.bad && peptide.bad.length)) {
      if (!arch) {
        out.push(diagnostic(
          'W-SEC-AMBIG',
          'warning',
          'W-SEC-AMBIG: no se reconoce la arquitectura n/h/c del péptido señal de ' + designWhere(design) + '. ' + CHOO + ' ' + LIMIT,
          peptide ? peptide.line : design.line,
        ));
      } else {
        const nChargeRounded = Math.round(arch.nCharge);
        if (nChargeRounded < N_CHARGE_MIN) {
          out.push(diagnostic(
            'W-SEC-NCHARGE',
            'warning',
            'W-SEC-NCHARGE: la región n (' + arch.n + ', ' + arch.nLen + ' aa) de ' + designWhere(design) + ' tiene carga neta ' + nChargeRounded + '; el consenso pide carga positiva (K/R). ' + CHOO + ' ' + HEURISTIC,
            peptide ? peptide.line : design.line,
            { nCharge: nChargeRounded },
          ));
        }
        const shortCore = bestHydroWindow(signal, 4, H_LEN_MIN - 1);
        const shortCoreWins = shortCore
          && shortCore.hydroRounded >= H_HYDRO_MIN
          && arch.hydroRounded < H_HYDRO_MIN;
        if (arch.hLen < H_LEN_MIN || arch.hLen > H_LEN_MAX || shortCoreWins) {
          out.push(diagnostic(
            'W-SEC-HLEN',
            'warning',
            'W-SEC-HLEN: la región h de ' + designWhere(design) + ' mide ' + (shortCoreWins ? shortCore.hLen : arch.hLen) + ' aa, fuera de 7–15. 7 y 15 no avisan. ' + CHOO + ' ' + HEURISTIC,
            peptide ? peptide.line : design.line,
          ));
        }
        const hydroRounded = round2(arch.hydro);
        if (hydroRounded < H_HYDRO_MIN) {
          out.push(diagnostic(
            'W-SEC-HHYDRO',
            'warning',
            'W-SEC-HHYDRO: la región h (' + arch.h + ') de ' + designWhere(design) + ' tiene hidrofobicidad media Kyte-Doolittle ' + format2(hydroRounded) + ', por debajo de 1,00. 1,00 no avisa. ' + KYTE + ' ' + HEURISTIC,
            peptide ? peptide.line : design.line,
            { hydro: hydroRounded },
          ));
        }
        if (/[DE]/.test(arch.h)) {
          out.push(diagnostic(
            'W-SEC-HCHARGE',
            'warning',
            'W-SEC-HCHARGE: la región h de ' + designWhere(design) + ' lleva una carga negativa (D/E), que rompe el núcleo hidrofóbico. ' + CHOO + ' ' + HEURISTIC,
            peptide ? peptide.line : design.line,
          ));
        }
        if (arch.cLen < C_LEN_MIN) {
          out.push(diagnostic(
            'W-SEC-AMBIG',
            'warning',
            'W-SEC-AMBIG: la región c de ' + designWhere(design) + ' mide ' + arch.cLen + ' aa; el corte queda ambiguo (se esperan al menos 3 aa). ' + VON1990 + ' ' + HEURISTIC,
            peptide ? peptide.line : design.line,
          ));
        }
      }

      const cut = cleavageOf(signal, cargoAa && pepAa ? cargoAa : '');
      if (!cut.ok) {
        out.push(diagnostic(
          'W-SEC-CLEAVE',
          'warning',
          'W-SEC-CLEAVE: el sitio de corte de ' + designWhere(design) + ' tiene −3 = ' + (cut.minus3 || '?') + ' y −1 = ' + (cut.minus1 || '?') + '; la regla (−3,−1) pide A/G/S/C. ' + VON1983 + ' ' + VON1990 + ' ' + HEURISTIC,
          peptide ? peptide.line : design.line,
          { minus3: cut.minus3, minus1: cut.minus1 },
        ));
      } else if (cut.ambiguous) {
        out.push(diagnostic(
          'W-SEC-AMBIG',
          'warning',
          'W-SEC-AMBIG: hay más de un sitio (−3,−1) compatible en los últimos residuos de ' + designWhere(design) + '; el corte queda ambiguo. ' + VON1990,
          peptide ? peptide.line : design.line,
        ));
      }
      const proAt = [];
      if (cut.minus3 === 'P') proAt.push('−3');
      if (cut.minus1 === 'P') proAt.push('−1');
      if (cut.plus1 === 'P') proAt.push('+1');
      if (proAt.length) {
        out.push(diagnostic(
          'W-SEC-PRO',
          'warning',
          'W-SEC-PRO: hay prolina en ' + proAt.join(', ') + ' del sitio de corte de ' + designWhere(design) + '; la prolina cerca del corte bloquea o desvía la peptidasa señal I. ' + VON1990,
          peptide ? peptide.line : design.line,
        ));
      }
    }

    if (isTat && signal && !(peptide && peptide.bad && peptide.bad.length)) {
      if (!tat.rr) {
        out.push(diagnostic(
          'W-SEC-TAT',
          'warning',
          'W-SEC-TAT: la ruta Tat de ' + designWhere(design) + ' no muestra el motivo de doble arginina (consenso S/T-R-R-x-F-L-K). ' + BERKS1996 + ' ' + BERKS2003,
          peptide ? peptide.line : design.line,
        ));
      } else if (!tat.consensus) {
        out.push(diagnostic(
          'W-SEC-TAT',
          'warning',
          'W-SEC-TAT: hay R-R en la posición ' + tat.rrAt + ' de ' + designWhere(design) + ', pero no el consenso S/T-R-R-x-F-L-K. ' + BERKS1996,
          peptide ? peptide.line : design.line,
        ));
      }
    }

    if (foldNeedsTat(design.folded) && path === 'sec') {
      out.push(diagnostic(
        'W-SEC-PATH',
        'warning',
        'W-SEC-PATH: ' + designWhere(design) + ' declara plegado citoplásmico o un cofactor que exige Tat, pero la ruta escrita es Sec. ' + BERKS2003,
        design.line,
      ));
    }
    if (foldNeedsSec(design.folded) && path === 'tat') {
      out.push(diagnostic(
        'W-SEC-PATH',
        'warning',
        'W-SEC-PATH: ' + designWhere(design) + ' declara una cadena desplegada propia de Sec, pero la ruta escrita es Tat. ' + BERKS2003,
        design.line,
      ));
    }
    if (design.pathway === 'sec' && tat.rr && foldNeedsTat(design.folded) === false && design.folded) {
      /* already handled */
    }
    if (design.pathway === 'tat' && signal && !tat.rr) {
      /* W-SEC-TAT already emitted */
    }
    const namedTat = !!(peptide && peptide.named && peptide.named.path === 'tat');
    const tatLike = namedTat || !!(tat.consensus || /[ST]RR.[FL][LMIV]/.test(signal));
    const alreadyPath = out.some(function (item) { return item.code === 'W-SEC-PATH'; });
    if (design.pathway === 'sec' && tatLike && !alreadyPath) {
      out.push(diagnostic(
        'W-SEC-PATH',
        'warning',
        'W-SEC-PATH: ' + designWhere(design) + ' declara ruta Sec, pero el péptido es Tat (nombre canónico o consenso de doble arginina [ST]RR.[FL][LMIV]). Tat y Sec no son intercambiables. ' + BERKS1996 + ' ' + BERKS2003,
        design.line,
      ));
    }

    const his = isHisTag(design.tag) || isHisTag(design.nTag) || /^M?H{6,}/.test(signal) || /^M?H{6,}/.test(cargoAa);
    if (his && tagIsNterm(design.tag, design.tagPos, design.nTag, signal, cargoAa)) {
      out.push(diagnostic(
        'W-SEC-TAG',
        'warning',
        'W-SEC-TAG: una etiqueta de histidina N-terminal tapa el péptido señal de ' + designWhere(design) + '. El péptido tiene que quedar en el extremo N; una His-tag C-terminal no lo tapa. ' + OWJI,
        design.line,
      ));
    }

    const protHits = proteaseHits(signal);
    if (design.protease && signal && signal.indexOf(compactSeq(design.protease)) >= 0) {
      protHits.push({ name: design.protease, motif: compactSeq(design.protease), at: signal.indexOf(compactSeq(design.protease)) + 1 });
    }
    if (protHits.length) {
      out.push(diagnostic(
        'W-SEC-PROTEASE',
        'warning',
        'W-SEC-PROTEASE: hay un sitio de proteasa (' + protHits[0].name + ', ' + protHits[0].motif + ') dentro del péptido señal de ' + designWhere(design) + '; un corte interno impide que el péptido llegue intacto a la membrana. ' + OWJI,
        peptide ? peptide.line : design.line,
      ));
    }
    if (design.protease && /^M?H{6,}/.test(signal) === false && /n.?term|antes|before/.test(foldHost(design.protease).toLowerCase())) {
      out.push(diagnostic(
        'W-SEC-PROTEASE',
        'warning',
        'W-SEC-PROTEASE: el sitio de proteasa de ' + designWhere(design) + ' está declarado delante del péptido señal. ' + OWJI,
        design.line,
      ));
    }

    const namedHost = peptide && peptide.named ? peptide.named.host : '';
    if (namedHost && hostKind && hostKind !== 'other' && namedHost !== hostKind) {
      const usual = namedHost === 'ecoli' ? 'E. coli' : namedHost === 'bacillus' ? 'Bacillus subtilis' : namedHost === 'yeast' ? 'levadura' : namedHost === 'plant' ? 'planta' : 'mamífero';
      out.push(diagnostic(
        'W-SEC-HOST',
        'warning',
        'W-SEC-HOST: el péptido ' + peptide.named.name + ' de ' + designWhere(design) + ' se usa fuera de su huésped habitual (' + usual + '); el huésped declarado es ' + design.host + '. ' + OWJI + ' ' + CHOO,
        design.line,
        { peptideHost: namedHost, hostClass: hostKind },
      ));
    }

    const cutInfo = signal ? cleavageOf(signal, cargoAa && pepAa ? cargoAa : '') : null;
    const hydroNote = arch ? format2(round2(arch.hydro)) : 'no evaluable';
    const nNote = arch ? String(arch.nLen) : '?';
    const hNote = arch ? String(arch.hLen) : '?';
    const cNote = arch ? String(arch.cLen) : '?';
    const chargeNote = arch ? String(Math.round(arch.nCharge)) : '?';
    const cutNote = cutInfo
      ? ('corte predicho tras el residuo ' + cutInfo.site + ' (−3 = ' + (cutInfo.minus3 || '?') + ', −1 = ' + (cutInfo.minus1 || '?') + ')')
      : 'corte no evaluable';
    const hostNote = design.host
      ? ' Huésped declarado (plegado): ' + design.host + (hostKind ? ' (clase ' + hostKind + ')' : '') + '.'
      : ' Sin huésped declarado.';
    out.push(diagnostic(
      'I-SEC',
      'info',
      'I-SEC: ' + designWhere(design) + '. Péptido ' + (signal ? signal.length : 0) + ' aa; regiones n/h/c ' + nNote + '/' + hNote + '/' + cNote + '; hidrofobicidad media de h ' + hydroNote + '; carga neta de n ' + chargeNote + '; ' + cutNote + '; ruta ' + (path || 'no declarada') + '.' + hostNote + ' ' + LIMIT + ' ' + HEURISTIC + ' ' + VON1983 + ' ' + VON1990 + ' ' + KYTE + ' ' + BERKS1996 + ' ' + BERKS2003 + ' ' + CHOO + ' ' + OWJI,
      design.line,
      { length: signal ? signal.length : 0, path: path, hostClass: hostKind },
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

  function hasDeclaredSignal(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredSignal: hasDeclaredSignal,
    hostClass: hostClass,
    meanHydro: meanHydro,
    netCharge: netCharge,
    findArchitecture: findArchitecture,
    cleavageOf: cleavageOf,
    tatMotif: tatMotif,
    round2: round2,
    LEN_MIN_SEC: LEN_MIN_SEC,
    LEN_MAX_SEC: LEN_MAX_SEC,
    LEN_MIN_TAT: LEN_MIN_TAT,
    LEN_MAX_TAT: LEN_MAX_TAT,
    H_LEN_MIN: H_LEN_MIN,
    H_LEN_MAX: H_LEN_MAX,
    H_HYDRO_MIN: H_HYDRO_MIN,
    N_CHARGE_MIN: N_CHARGE_MIN,
    KD: KD,
    VON1983: VON1983,
    VON1990: VON1990,
    KYTE: KYTE,
    BERKS1996: BERKS1996,
    BERKS2003: BERKS2003,
    CHOO: CHOO,
    OWJI: OWJI,
    HEURISTIC: HEURISTIC,
    LIMIT: LIMIT,
    CITE: CITE,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
  };
});
