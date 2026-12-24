/* Auditoría local de empalme y autoescisión de inteínas. Las
   inteínas se usan como etiquetas de purificación autoescindibles
   y para empalmar proteínas (split inteins). El fallo típico es
   de junta: el residuo inmediatamente anterior o posterior decide
   si hay empalme, escisión lateral o ninguna reacción. La regla
   41 NDegron cubre proteasas exógenas (TEV, HRV 3C, etc.), no
   inteínas. Este módulo audita el bloque intein, intein_splicing,
   self_cleavage o split_intein. No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o
   sin él:
   - inteína: `intein:`, `intein_name:`, `name:`, `system:`, `type:`
   - modo: `mode:`, `reaction:`, `mechanism:`
   - secuencia de la inteína: `sequence:`, `protein:`, `intein_seq:`,
     `aa:`, `cds:`, `dna:`, `orf:`
   - N-exteína: `n_extein:`, `n_extein_seq:`, `nextein:`
   - C-exteína: `c_extein:`, `c_extein_seq:`, `cextein:`
   - junta +1: `plus1:`, `plus_1:`, `residue_plus1:`,
     `c_extein_residue:`, `junction:`
   - junta −1: `minus1:`, `minus_1:`, `residue_minus1:`,
     `n_extein_residue:`
   - split: `n_intein:`, `c_intein:`, `fragment:`, `split:`
   - condiciones: `inducer:`, `buffer:`, `cleavage:`, `thiol:`,
     `ph:`, `temp:`, `temperature:`
   Una línea suelta, un `gene`, un `cleavage` de proteasa o un
   `sequence nombre = "..."` de archivo no abren la regla. Los
   comentarios se anulan primero. La llave `{` puede ir en la
   línea siguiente, con una línea en blanco o un comentario de
   línea o de bloque entre el encabezado y la llave. Un valor
   puede ir entre comillas o desnudo, con prefijo `dna:`, `rna:`,
   `protein:` o `aa:`, o puede nombrar un `sequence nombre = "..."`
   del mismo archivo. El catálogo se resuelve PRIMERO; después, un
   valor vacío o solo con separadores (`"+"`, `","`, `"|"`,
   espacios) no abre la regla. Hace falta al menos una inteína,
   un modo, una secuencia, una exteína, una junta, un fragmento
   split, un inductor o una temperatura con contenido. Los nombres
   se pliegan con normalize('NFD') para aceptar `GyrA`, `DnaB`,
   `DnaE`, `Npu` y nombres con guiones. El clasificador usa tokens
   y regex, nunca igualdad exacta de la cadena entera. Un valor
   desnudo de varias palabras (`intein: Mxe GyrA`, `host: E. coli`)
   no se trunca: el corte se ancla en `^[ \t]+(?:<claves>)\s*[:=]`.

   Tabla interna fija (sin red), con modo y condiciones declaradas:
   - Mxe GyrA: mini-inteína usada para generar un tioéster
     C-terminal de la diana por escisión inducida por tioles
     (DTT, MESNA, β-mercaptoetanol). El residuo C-terminal de la
     inteína nativa es Asn. La junta importa; P en +1 avisa.
   - Ssp DnaB: inteína de empalme / mini-inteína. La escisión
     inducible publicada se dispara con pH o temperatura. El
     primer residuo de la inteína es típicamente Cys, o Ser/Ala
     según la variante. El residuo −1 condiciona la junta.
   - Npu DnaE y Ssp DnaE: split inteins de empalme. El primer
     residuo del C-exteín debe ser Cys, Ser o Thr.
   - Mtu RecA: inteína de empalme clásica.
   Alias: GyrA, DnaB, DnaE, Npu, RecA, nombres con guiones.
   `Ssp` solo, sin DnaB ni DnaE, no se inventa.

   Literatura primaria y revisiones usadas de verdad:
   - Paulus H. 2000. Annu. Rev. Biochem. 69:447-496.
     doi:10.1146/annurev.biochem.69.1.447. El empalme proteico
     escinde la inteína y religa las exteínas; no pide cofactores
     ni enzimas auxiliares. El primer residuo del C-exteín suele
     ser Cys, Ser o Thr porque aporta el nucleófilo del segundo
     paso.
   - Evans TC Jr, Benner J, Xu MQ. 1998. Protein Sci. 7(11):2256-2264.
     doi:10.1002/pro.5560071103. Un elemento de empalme modificado
     genera un tioéster C-terminal; el ataque del tiol induce la
     escisión.
   - Evans TC Jr, Benner J, Xu MQ. 1999. J. Biol. Chem.
     274(26):18359-18363. doi:10.1074/jbc.274.26.18359. Mini-inteínas
     Ssp DnaB y Mxe GyrA modificadas para corte C- y N-terminal,
     respectivamente, en el sistema de dos inteínas.
   - Wu H, Xu MQ, Liu XQ. 1998. Biochim. Biophys. Acta
     1387(1-2):422-432. doi:10.1016/S0167-4838(98)00157-5. La
     inteína DnaB de Synechocystis empalma; un mini-inteín de
     154 aa y un split 106+48 conservan el empalme.
   - Iwai H, Züger S, Jin J, Tam PH. 2006. FEBS Lett.
     580(7):1853-1858. doi:10.1016/j.febslet.2006.02.045. Npu DnaE
     hace trans-splicing eficiente; Cys+1 del C-exteín es el
     nucleófilo.
   - Zettler J, Schütz V, Mootz HD. 2009. FEBS Lett.
     583(5):909-914. doi:10.1016/j.febslet.2009.02.003. Npu DnaE
     empalma con una tasa extraordinariamente alta; mutar Cys+1
     a Ser casi abolió el empalme en ese ensayo.

   Heurísticas que este archivo declara:
   - Tabla fija de cinco entradas (GyrA, DnaB, Npu DnaE, Ssp DnaE,
     Mtu RecA) más el alias genérico DnaE, sin consulta externa.
   - En empalme, +1 distinto de C/S/T avisa; P se describe como
     bloqueo. No hay tabla de cinéticas.
   - En GyrA, P en +1 avisa. Otros residuos lentos no se listan:
     no se inventa una tabla de cinéticas. Es heurística de junta.
   - En DnaB, −1 = P avisa como heurística de junta; no se asigna
     una tasa a cada aminoácido.
   - Si se aporta la secuencia de la inteína y el último residuo
     no es N, avisa: la ciclación de Asn es el paso habitual de
     la escisión C-terminal.
   - Inductor: solo se juzga si el bloque declara `inducer:`,
     `buffer:`, `cleavage:` o `thiol:`. La omisión no avisa.
   - Temperatura: solo si `temp:` / `temperature:` está y el
     valor redondeado es < 4 °C o > 42 °C. 4 y 42 no cruzan.
   - Sin estructura 3D ni cinética de empalme o escisión.

   Diagnósticos:
   - W-INT-UNKNOWN: inteína declarada fuera de la tabla.
   - W-INT-JUNCTION: residuo de junta incompatible.
   - W-INT-INDUCER: inductor declarado incompatible o ausente
     cuando el bloque habló de condiciones.
   - W-INT-SPLIT: split intein con un solo fragmento.
   - W-INT-REDOX: tampón oxidante declarado con un mecanismo
     que depende de Cys catalítica y tiol.
   - W-INT-TEMP: temperatura declarada absurda (< 4 °C o > 42 °C).
   - W-INT-CHARS: carácter fuera del alfabeto proteico.
   - I-INT: resumen cuando la junta y el modo son coherentes.

   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`).

   Límites: tabla fija, sin estructura 3D ni cinética, heurística
   de junta, sin red. No reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioInteinSplicing = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TEMP_MIN = 4;
  const TEMP_MAX = 42;

  const PAULUS = 'Paulus H. 2000. Annu. Rev. Biochem. 69:447-496. doi:10.1146/annurev.biochem.69.1.447: el empalme proteico escinde la inteína y religa las exteínas; el primer residuo del C-exteín suele ser Cys, Ser o Thr.';
  const EVANS98 = 'Evans TC Jr, Benner J, Xu MQ. 1998. Protein Sci. 7(11):2256-2264. doi:10.1002/pro.5560071103: un elemento de empalme modificado genera un tioéster C-terminal por escisión inducida por tiol.';
  const EVANS99 = 'Evans TC Jr, Benner J, Xu MQ. 1999. J. Biol. Chem. 274(26):18359-18363. doi:10.1074/jbc.274.26.18359: mini-inteínas Ssp DnaB y Mxe GyrA modificadas para corte C- y N-terminal en el sistema de dos inteínas.';
  const WU98 = 'Wu H, Xu MQ, Liu XQ. 1998. Biochim. Biophys. Acta 1387(1-2):422-432. doi:10.1016/S0167-4838(98)00157-5: la inteína DnaB de Synechocystis empalma; el mini-inteín y el split conservan el empalme.';
  const IWAI = 'Iwai H, Züger S, Jin J, Tam PH. 2006. FEBS Lett. 580(7):1853-1858. doi:10.1016/j.febslet.2006.02.045: Npu DnaE hace trans-splicing eficiente; Cys+1 del C-exteín es el nucleófilo.';
  const ZETTLER = 'Zettler J, Schütz V, Mootz HD. 2009. FEBS Lett. 583(5):909-914. doi:10.1016/j.febslet.2009.02.003: Npu DnaE empalma con una tasa extraordinariamente alta; mutar Cys+1 a Ser casi abolió el empalme en ese ensayo.';
  const LIMIT = 'Tabla fija, sin estructura 3D ni cinética, heurística de junta, sin red. No reescribe la secuencia.';

  const CITE = {
    paulus: PAULUS,
    evans1998: EVANS98,
    evans1999: EVANS99,
    wu1998: WU98,
    iwai: IWAI,
    zettler: ZETTLER,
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
  const SPLICE_PLUS = 'CST';

  const INTEINS = [
    {
      id: 'Mxe GyrA',
      mode: 'c_cleavage',
      split: false,
      thiol: true,
      phTemp: false,
      firstOk: '',
      lastAsn: true,
    },
    {
      id: 'Ssp DnaB',
      mode: 'n_cleavage',
      split: false,
      thiol: false,
      phTemp: true,
      firstOk: 'CSA',
      lastAsn: true,
    },
    {
      id: 'Npu DnaE',
      mode: 'splicing',
      split: true,
      thiol: false,
      phTemp: false,
      firstOk: '',
      lastAsn: true,
    },
    {
      id: 'Ssp DnaE',
      mode: 'splicing',
      split: true,
      thiol: false,
      phTemp: false,
      firstOk: '',
      lastAsn: true,
    },
    {
      id: 'DnaE',
      mode: 'splicing',
      split: true,
      thiol: false,
      phTemp: false,
      firstOk: '',
      lastAsn: true,
    },
    {
      id: 'Mtu RecA',
      mode: 'splicing',
      split: false,
      thiol: false,
      phTemp: false,
      firstOk: '',
      lastAsn: true,
    },
  ];

  const INT_KEYS = { intein: true, intein_name: true, name: true, system: true, type: true };
  const MODE_KEYS = { mode: true, reaction: true, mechanism: true };
  const SEQ_KEYS = {
    sequence: true, protein: true, intein_seq: true, aa: true,
    cds: true, dna: true, orf: true,
  };
  const NEX_KEYS = { n_extein: true, n_extein_seq: true, nextein: true };
  const CEX_KEYS = { c_extein: true, c_extein_seq: true, cextein: true };
  const PLUS_KEYS = {
    plus1: true, plus_1: true, residue_plus1: true,
    c_extein_residue: true, junction: true,
  };
  const MINUS_KEYS = {
    minus1: true, minus_1: true, residue_minus1: true, n_extein_residue: true,
  };
  const NINT_KEYS = { n_intein: true, intein_n: true, intn: true };
  const CINT_KEYS = { c_intein: true, intein_c: true, intc: true };
  const FRAG_KEYS = { fragment: true, fragments: true };
  const SPLIT_KEYS = { split: true };
  const IND_KEYS = { inducer: true, buffer: true, cleavage: true, thiol: true };
  const TEMP_KEYS = { temp: true, temperature: true };
  const PH_KEYS = { ph: true };
  const HOST_KEYS = { host: true, organism: true, strain: true, chassis: true };

  const FIELD_KEYS = {
    intein: true, intein_name: true, name: true, system: true, type: true,
    mode: true, reaction: true, mechanism: true,
    sequence: true, protein: true, intein_seq: true, aa: true,
    cds: true, dna: true, orf: true,
    n_extein: true, n_extein_seq: true, nextein: true,
    c_extein: true, c_extein_seq: true, cextein: true,
    plus1: true, plus_1: true, residue_plus1: true,
    c_extein_residue: true, junction: true,
    minus1: true, minus_1: true, residue_minus1: true, n_extein_residue: true,
    n_intein: true, intein_n: true, intn: true,
    c_intein: true, intein_c: true, intc: true,
    fragment: true, fragments: true, split: true,
    inducer: true, buffer: true, cleavage: true, thiol: true,
    ph: true, temp: true, temperature: true,
    host: true, organism: true, strain: true, chassis: true,
  };

  const OPEN_KEYS = {
    intein: true, intein_name: true, name: true, system: true, type: true,
    mode: true, reaction: true, mechanism: true,
    sequence: true, protein: true, intein_seq: true, aa: true,
    cds: true, dna: true, orf: true,
    n_extein: true, n_extein_seq: true, nextein: true,
    c_extein: true, c_extein_seq: true, cextein: true,
    plus1: true, plus_1: true, residue_plus1: true,
    c_extein_residue: true, junction: true,
    minus1: true, minus_1: true, residue_minus1: true, n_extein_residue: true,
    n_intein: true, intein_n: true, intn: true,
    c_intein: true, intein_c: true, intc: true,
    fragment: true, fragments: true, split: true,
    inducer: true, buffer: true, cleavage: true, thiol: true,
    temp: true, temperature: true,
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
    if (key === 'protein' || key === 'aa' || key === 'intein_seq') return false;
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

  function parseNumber(raw) {
    const token = foldHost(raw).replace(/,/g, '');
    const match = /(-?[0-9]+(?:\.[0-9]+)?)/.exec(token);
    if (!match) return null;
    const n = Number(match[1]);
    return isFinite(n) ? n : null;
  }

  function parseTemp(raw) {
    const n = parseNumber(raw);
    return n == null ? null : Math.round(n);
  }

  function truthyFlag(raw) {
    const t = blobOf(raw);
    if (!t) return false;
    if (/^(true|yes|si|on|1)$/.test(t)) return true;
    return false;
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

  function firstResidue(resolved) {
    if (!resolved || resolved.empty) return '';
    const protein = resolved.protein || '';
    return protein ? protein.charAt(0) : '';
  }

  function lastResidue(resolved) {
    if (!resolved || resolved.empty) return '';
    const protein = resolved.protein || '';
    return protein ? protein.charAt(protein.length - 1) : '';
  }

  function residueToken(raw) {
    const token = compactSeq(stripPrefix(cleanToken(raw)).body);
    if (!token) return '';
    return token.charAt(0);
  }

  function inteinOf(token) {
    const t = blobOf(token);
    if (!t) return null;
    const gyr = /\b(gyra|gyr a)\b/.test(t);
    const dnab = /\b(dnab|dna b)\b/.test(t);
    const dnae = /\b(dnae|dna e)\b/.test(t);
    const reca = /\b(reca|rec a)\b/.test(t);
    const npu = /\bnpu\b/.test(t);
    const ssp = /\bssp\b/.test(t);
    const mxe = /\bmxe\b/.test(t);
    const mtu = /\b(mtu|m tuberculosis|mycobacterium tuberculosis)\b/.test(t);
    if (gyr || (mxe && !dnab && !dnae && !reca)) {
      return INTEINS[0];
    }
    if (dnab) return INTEINS[1];
    if (npu && !dnab) return INTEINS[2];
    if (dnae && ssp) return INTEINS[3];
    if (dnae) return INTEINS[4];
    if (reca || (mtu && reca)) return INTEINS[5];
    return null;
  }

  function modeOf(token, info, kind) {
    const t = blobOf(token);
    if (/\b(splicing|splice|empalme|trans splicing|transsplicing)\b/.test(t)) return 'splicing';
    if (/\b(n cleavage|n terminal|nterminal|n escision|escision n)\b/.test(t)) return 'n_cleavage';
    if (/\b(c cleavage|c terminal|cterminal|c escision|escision c)\b/.test(t)) return 'c_cleavage';
    if (/\b(cleavage|escision|self cleavage|autocleavage)\b/.test(t)) {
      if (info && info.mode === 'n_cleavage') return 'n_cleavage';
      if (info && info.mode === 'c_cleavage') return 'c_cleavage';
      return 'c_cleavage';
    }
    if (info && info.mode) return info.mode;
    if (kind === 'split_intein' || kind === 'intein_splicing') return 'splicing';
    if (kind === 'self_cleavage') return 'c_cleavage';
    return 'splicing';
  }

  function fragmentSide(token) {
    const t = blobOf(token);
    if (!t) return '';
    if (/\b(n|n intein|nintein|n terminal|nint)\b/.test(t) && !/\bc\b/.test(t)) return 'n';
    if (/\b(c|c intein|cintein|c terminal|cint)\b/.test(t) && !/\bn\b/.test(t)) return 'c';
    if (/^n$/.test(t) || t === 'n intein') return 'n';
    if (/^c$/.test(t) || t === 'c intein') return 'c';
    return '';
  }

  function conditionBlob(design) {
    return [design.inducer, design.buffer, design.cleavage, design.thiol, design.ph].filter(Boolean).join(' ');
  }

  function hasConditionFields(design) {
    return !!(design.inducerDeclared || design.bufferDeclared || design.cleavageDeclared || design.thiolDeclared);
  }

  function thiolBlob(blob) {
    const t = blobOf(blob);
    if (!t) return false;
    return /\b(dtt|mesna|bme|thiol|tiol|mercaptoethanol|beta mercaptoethanol|2 mercaptoethanol)\b/.test(t);
  }

  function phTempBlob(blob) {
    const t = blobOf(blob);
    if (!t) return false;
    if (/\b(ph|temperatura|temperature|temp)\b/.test(t)) return true;
    if (/\bph\s*[0-9]/.test(t) || /(?:^|\s)[0-9]+(?:\.[0-9]+)?\s*c\b/.test(t)) return true;
    return false;
  }

  function oxidizingBlob(blob) {
    const t = blobOf(blob);
    if (!t) return false;
    return /\b(oxidizing|oxidante|oxidized|oxidado|oxidative|oxidativo|gssg|peroxide|peroxido|h2o2)\b/.test(t);
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(intein_splicing|self_cleavage|split_intein|intein)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        intein: '',
        inteinInfo: null,
        mode: '',
        sequence: null,
        nExtein: null,
        cExtein: null,
        plus1: '',
        minus1: '',
        nIntein: null,
        cIntein: null,
        fragment: '',
        splitFlag: false,
        splitDeclared: false,
        inducer: '',
        inducerDeclared: false,
        buffer: '',
        bufferDeclared: false,
        cleavage: '',
        cleavageDeclared: false,
        thiol: '',
        thiolDeclared: false,
        ph: '',
        temp: null,
        host: '',
      };
      let opened = false;
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !design.host) {
          design.host = cleanToken(field.raw);
          return;
        }
        if (INT_KEYS[field.key] && !design.intein) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.intein = token;
          opened = true;
          return;
        }
        if (MODE_KEYS[field.key] && !design.mode) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.mode = token;
          opened = true;
          return;
        }
        if (PLUS_KEYS[field.key] && !design.plus1) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.plus1 = token;
          opened = true;
          return;
        }
        if (MINUS_KEYS[field.key] && !design.minus1) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.minus1 = token;
          opened = true;
          return;
        }
        if (FRAG_KEYS[field.key] && !design.fragment) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.fragment = token;
          opened = true;
          return;
        }
        if (SPLIT_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          design.splitDeclared = true;
          design.splitFlag = truthyFlag(token) || /\b(split|true|yes|si)\b/.test(blobOf(token));
          if (declaredContent(token) || design.splitFlag) opened = true;
          return;
        }
        if (IND_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          if (field.key === 'inducer') {
            design.inducerDeclared = true;
            design.inducer = token;
          } else if (field.key === 'buffer') {
            design.bufferDeclared = true;
            design.buffer = token;
          } else if (field.key === 'cleavage') {
            design.cleavageDeclared = true;
            design.cleavage = token;
          } else if (field.key === 'thiol') {
            design.thiolDeclared = true;
            design.thiol = token || 'true';
          }
          if (declaredContent(token) || field.key === 'thiol') opened = true;
          return;
        }
        if (PH_KEYS[field.key] && !design.ph) {
          design.ph = cleanToken(field.raw);
          return;
        }
        if (TEMP_KEYS[field.key] && design.temp == null) {
          const temp = parseTemp(field.raw);
          if (temp == null) return;
          design.temp = temp;
          opened = true;
          return;
        }
        if (NINT_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (resolved.empty) return;
          design.nIntein = resolved;
          opened = true;
          return;
        }
        if (CINT_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (resolved.empty) return;
          design.cIntein = resolved;
          opened = true;
          return;
        }
        if (NEX_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (resolved.empty) return;
          design.nExtein = resolved;
          opened = true;
          return;
        }
        if (CEX_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog, field.key);
          if (resolved.empty) return;
          design.cExtein = resolved;
          opened = true;
          return;
        }
        if (!SEQ_KEYS[field.key]) return;
        const resolved = resolveSeq(field.raw, catalog, field.key);
        if (resolved.empty) return;
        if (!design.sequence) design.sequence = resolved;
        opened = true;
      });
      design.inteinInfo = inteinOf(design.intein);
      design.modeKind = modeOf(design.mode, design.inteinInfo, design.kind);
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function resolvePlus1(design) {
    if (design.plus1) {
      const aa = residueToken(design.plus1);
      if (aa) return aa;
    }
    if (design.cExtein) {
      const aa = firstResidue(design.cExtein);
      if (aa) return aa;
    }
    return '';
  }

  function resolveMinus1(design) {
    if (design.minus1) {
      const token = compactSeq(stripPrefix(cleanToken(design.minus1)).body);
      if (token) return token.charAt(token.length - 1);
    }
    if (design.nExtein) {
      const aa = lastResidue(design.nExtein);
      if (aa) return aa;
    }
    return '';
  }

  function isSplitDesign(design) {
    if (design.splitFlag || design.kind === 'split_intein') return true;
    if (design.inteinInfo && design.inteinInfo.split) return true;
    return false;
  }

  function splitIncomplete(design) {
    if (!isSplitDesign(design)) return false;
    const side = fragmentSide(design.fragment);
    const hasN = !!(design.nIntein && !design.nIntein.empty);
    const hasC = !!(design.cIntein && !design.cIntein.empty);
    if (hasN && hasC) return false;
    if (side === 'n' || side === 'c') return true;
    if (hasN && !hasC) return true;
    if (hasC && !hasN) return true;
    if (design.splitDeclared && design.splitFlag && !hasN && !hasC && !design.fragment) return true;
    if (design.kind === 'split_intein' && (design.fragment || design.splitDeclared) && !hasN && !hasC) return true;
    return false;
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const info = design.inteinInfo;
    const mode = design.modeKind;
    const plus1 = resolvePlus1(design);
    const minus1 = resolveMinus1(design);
    const seqs = [design.sequence, design.nExtein, design.cExtein, design.nIntein, design.cIntein];

    seqs.forEach(function (seq) {
      if (seq && seq.bad && seq.bad.length) {
        out.push(diagnostic(
          'W-INT-CHARS',
          'warning',
          'W-INT-CHARS: una secuencia del ' + designWhere(design) + ' trae caracteres fuera del alfabeto ('
            + seq.bad.join(', ') + '). ' + LIMIT,
          line,
        ));
      }
    });

    if (design.intein && !info) {
      out.push(diagnostic(
        'W-INT-UNKNOWN',
        'warning',
        'W-INT-UNKNOWN: la inteína «' + design.intein + '» del ' + designWhere(design)
          + ' no está en la tabla local fija (Mxe GyrA, Ssp DnaB, Npu DnaE, Ssp DnaE, Mtu RecA). No se inventa el modo. '
          + LIMIT,
        line,
      ));
    }

    const junctionNotes = [];
    if (mode === 'splicing' && plus1) {
      if (plus1 === 'P') {
        junctionNotes.push('+1 = P bloquea el empalme');
      } else if (SPLICE_PLUS.indexOf(plus1) < 0) {
        junctionNotes.push('+1 = ' + plus1 + ' no es C, S ni T; el empalme se reduce o se impide');
      }
    }
    if ((mode === 'c_cleavage' || (info && info.id === 'Mxe GyrA' && mode !== 'splicing')) && plus1 === 'P') {
      junctionNotes.push('+1 = P es una junta desfavorable para la escisión tipo GyrA (heurística de junta, sin tabla de cinéticas)');
    }
    if (info && info.lastAsn && design.sequence && !design.sequence.empty && design.sequence.protein) {
      const last = lastResidue(design.sequence);
      if (last && last !== 'N') {
        junctionNotes.push('el residuo C-terminal de la inteína es ' + last + ', no N; la ciclación de Asn es el paso habitual de la escisión C-terminal');
      }
    }
    if (info && info.firstOk && design.sequence && !design.sequence.empty && design.sequence.protein) {
      const first = firstResidue(design.sequence);
      if (first && info.firstOk.indexOf(first) < 0) {
        junctionNotes.push('el primer residuo de la inteína es ' + first + ', no C/S/A típicos de DnaB');
      }
    }
    if ((mode === 'n_cleavage' || (info && info.id === 'Ssp DnaB')) && minus1 === 'P') {
      junctionNotes.push('−1 = P condiciona de forma desfavorable la junta de DnaB (heurística de junta)');
    }
    if (junctionNotes.length) {
      out.push(diagnostic(
        'W-INT-JUNCTION',
        'warning',
        'W-INT-JUNCTION: el ' + designWhere(design) + ' tiene una junta incompatible. '
          + junctionNotes.join('. ') + '. '
          + (mode === 'splicing' ? PAULUS + ' ' + IWAI : LIMIT),
        line,
        { plus1: plus1, minus1: minus1, mode: mode },
      ));
    }

    if (hasConditionFields(design)) {
      const blob = conditionBlob(design);
      const thiol = thiolBlob(blob) || truthyFlag(design.thiol);
      const phTemp = phTempBlob(blob) || !!design.ph || design.temp != null;
      if (info && info.thiol && !thiol) {
        out.push(diagnostic(
          'W-INT-INDUCER',
          'warning',
          'W-INT-INDUCER: el ' + designWhere(design)
            + ' declara condiciones de escisión de GyrA sin un tiol (DTT, MESNA, BME o thiol). '
            + EVANS98 + ' ' + EVANS99,
          line,
        ));
      } else if (info && info.phTemp && thiol && !phTemp) {
        out.push(diagnostic(
          'W-INT-INDUCER',
          'warning',
          'W-INT-INDUCER: el ' + designWhere(design)
            + ' declara un inductor de DnaB sin condición de pH o temperatura. '
            + WU98 + ' ' + EVANS99,
          line,
        ));
      } else if (info && info.phTemp && declaredContent(blob) && !phTemp && !thiol) {
        out.push(diagnostic(
          'W-INT-INDUCER',
          'warning',
          'W-INT-INDUCER: el ' + designWhere(design)
            + ' declara condiciones de DnaB incompatibles con la inducción por pH o temperatura. '
            + LIMIT,
          line,
        ));
      }
    }

    if (splitIncomplete(design) && (!design.intein || info)) {
      out.push(diagnostic(
        'W-INT-SPLIT',
        'warning',
        'W-INT-SPLIT: el ' + designWhere(design)
          + ' es un split intein y declara solo un fragmento. Hace falta la pareja N y C (`n_intein` y `c_intein`, o `fragment` con pareja). '
          + (info ? IWAI + ' ' + ZETTLER : LIMIT),
        line,
      ));
    }

    if (info && info.thiol && design.bufferDeclared && oxidizingBlob(design.buffer)) {
      out.push(diagnostic(
        'W-INT-REDOX',
        'warning',
        'W-INT-REDOX: el ' + designWhere(design)
          + ' usa un mecanismo de Cys catalítica más tiol y declara un tampón oxidante. El tiol se oxida y la escisión se compromete. '
          + EVANS98,
        line,
      ));
    }

    if (design.temp != null) {
      const temp = Math.round(design.temp);
      if (temp < TEMP_MIN || temp > TEMP_MAX) {
        out.push(diagnostic(
          'W-INT-TEMP',
          'warning',
          'W-INT-TEMP: la temperatura del ' + designWhere(design) + ' es ' + temp
            + ' °C, fuera de la ventana conservadora ' + TEMP_MIN + '–' + TEMP_MAX
            + ' °C para una reacción de inteína. ' + LIMIT,
          line,
          { temp: temp },
        ));
      }
    }

    const warnings = out.filter(function (item) { return item.severity !== 'info'; });
    if (!warnings.length) {
      out.push(diagnostic(
        'I-INT',
        'info',
        'I-INT: el ' + designWhere(design)
          + '. Inteína: ' + (info ? info.id : (design.intein || 'no declarada'))
          + '. Modo: ' + mode
          + '. +1: ' + (plus1 || 'no resuelto')
          + '. Junta y modo coherentes. ' + LIMIT + ' '
          + PAULUS + ' ' + EVANS98 + ' ' + EVANS99 + ' ' + WU98 + ' ' + IWAI + ' ' + ZETTLER,
        line,
        { intein: info ? info.id : '', mode: mode, plus1: plus1 },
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

  function hasDeclaredIntein(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredIntein: hasDeclaredIntein,
    inteinOf: inteinOf,
    modeOf: modeOf,
    translateDna: translateDna,
    resolveSeq: resolveSeq,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    INTEINS: INTEINS,
    CITE: CITE,
    PAULUS: PAULUS,
    EVANS98: EVANS98,
    EVANS99: EVANS99,
    WU98: WU98,
    IWAI: IWAI,
    ZETTLER: ZETTLER,
    LIMIT: LIMIT,
    TEMP_MIN: TEMP_MIN,
    TEMP_MAX: TEMP_MAX,
    SPLICE_PLUS: SPLICE_PLUS,
  };
});
