/* Auditoría local de construcciones de ARNm y de transcripción in
   vitro (IVT). Un molde rinde mal cuando el promotor de fago no está
   declarado, cuando T7 no arranca en GG/GGG, cuando SP6 no arranca en
   GA, cuando la 5'UTR es demasiado corta, cuando el AUG eucariota no
   tiene el contexto Kozak, cuando hay un AUG upstream, cuando una
   horquilla fuerte se sienta junto al cap, cuando el ORF no tiene
   inicio, parada o marco, cuando una señal críptica AAUAAA corta el
   transcrito, cuando la cola poli(A) queda fuera de 100–120 nt, o
   cuando la linearización de run-off no es única o deja un extremo 3'
   saliente. La regla 5 mira pT7 en un circuito con organismo. La
   regla 18 mira el promotor σ70. Este módulo audita el bloque mrna,
   ivt, in_vitro_transcription o transcript. No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o sin él:
   - secuencia: `sequence:`, `transcript:`, `template:`, `rna:`,
     `dna:`, `insert:`, `orf:`, `cds:`, `utr5:`, `utr3:`
   - promotor: `promoter:`, `polymerase:`, `rnap:`
   - +1: `plus1:`, `plus_1:`, `tss:`, `start_nt:`
   - 5'UTR: `utr5:`, `five_utr:`, `5utr:`, `utr_5:`
   - ORF: `orf:`, `cds:`, `coding:`
   - 3'UTR: `utr3:`, `three_utr:`, `3utr:`, `utr_3:`
   - poli(A): `polya:`, `poly_a:`, `tail:`, `polya_len:`
   - linearización: `linearization:`, `cut:`, `enzyme:`, `runoff:`,
     `restriction:`
   - huésped: `host:`, `organism:`
   - bases modificadas: `modified:`, `uridine:`, `ntp:`, `bases:`,
     `modification:`
   Una línea suelta, un `gene`, un `promoter: pT7` de circuito o un
   `sequence nombre = "..."` de archivo no abren la regla. Los
   comentarios se anulan primero. La llave `{` puede ir en la línea
   siguiente, con una línea en blanco o un comentario de línea o de
   bloque entre el encabezado y la llave, y la secuencia puede ir en
   la misma línea que la llave. El literal se lee tal cual. Un valor
   puede ir entre comillas o desnudo, con prefijo `dna:`, `rna:` o
   `protein:`, o puede nombrar un `sequence nombre = "..."` del mismo
   archivo. El catálogo se resuelve PRIMERO; después, un valor vacío
   o solo con separadores (`"+"`, `","`, `"|"`, espacios) no abre la
   regla. Hace falta al menos una secuencia con contenido. T y U se
   aceptan por igual y se normalizan a ARN (U). Los nombres de
   huésped se pliegan con normalize('NFD') para aceptar `mamíferos`,
   `plantas`, `levaduras` y `HEK293T`.

   Literatura primaria:
   - Kozak M. 1986. Cell 44(2):283-292.
     doi:10.1016/0092-8674(86)90762-2. Una purina en −3 y, en
     contexto débil, G en +4 modulan el inicio eucariota. Un AUG
     upstream fuera de marco actúa de barrera.
   - Kozak M. 1987. Nucleic Acids Res. 15(20):8125-8148.
     doi:10.1093/nar/15.20.8125. Consenso GCCRCCAUGG; las líderes
     de vertebrados suelen medir 20–100 nt; un AUG upstream aparece
     en menos del 10 % de esos ARNm.
   - Schenborn ET, Mierendorf RC Jr. 1985. Nucleic Acids Res.
     13(17):6223-6236. doi:10.1093/nar/13.17.6223. SP6 y T7
     transcriben de más un molde con extremo 3' saliente; un
     extremo romo o 5' saliente evita esa transcripción espuria.
   - Karikó K, Muramatsu H, Welsh FA, Ludwig J, Kato H, Akira S,
     Weissman D. 2008. Mol. Ther. 16(11):1833-1840.
     doi:10.1038/mt.2008.200. La pseudouridina en el ARNm IVT
     reduce la inmunogenicidad y aumenta la traducción en células
     de mamífero.
   - Trepotec Z, Geiger J, Plank C, Aneja MK, Rudolph C. 2019.
     RNA 25(4):507-518. doi:10.1261/rna.069286.118. El poli(A)120
     es la cola convencional de un molde IVT; este módulo toma
     100–120 nt como ventana recomendada.

   Heurísticas que este archivo declara, porque esos artículos no
   imprimen cada entero como corte único de laboratorio:
   - 5'UTR mínima útil: 20 nt. 20 no avisa. 19 sí. Kozak 1987
     sitúa la mayoría de las líderes de vertebrados en 20–100 nt.
   - Kozak: purina (A/G) en −3 y G en +4. Solo se aplica a un ORF
     eucariota (mamífero, planta, levadura, HEK293T). Sin huésped
     se asume eucariota, porque el ARNm IVT se traduce así.
   - Horquilla junto al cap: tallo de complementariedad local
     ≥ 8 pb con bucle 3–8 nt en los primeros 40 nt. 7 pb no avisa.
     No hay plegamiento real ni energía libre.
   - Cola poli(A): 100–120 nt. 100 y 120 no avisan.
   - T7 y T3 rinden mal sin GG o GGG en +1. SP6 prefiere GA.

   Diagnósticos:
   - W-MRNA-PROMOTER: promotor ausente o fuera de T7/SP6/T3.
   - W-MRNA-PLUS1: +1 de T7/T3 sin GG/GGG, o de SP6 sin GA.
   - W-MRNA-UTR5: 5'UTR más corta que 20 nt.
   - W-MRNA-KOZAK: ORF eucariota sin purina en −3 o sin G en +4.
   - W-MRNA-UAUG: AUG upstream o uORF fuera de marco.
   - W-MRNA-HAIRPIN: horquilla fuerte junto al cap.
   - W-MRNA-START: el ORF no empieza por AUG.
   - W-MRNA-STOP: el ORF no termina en UAA, UAG o UGA.
   - W-MRNA-FRAME: la longitud del ORF no es múltiplo de 3.
   - W-MRNA-INTERNAL-STOP: parada prematura dentro del ORF.
   - W-MRNA-POLYA-SIGNAL: AAUAAA/AATAAA críptica en el ORF o la UTR.
   - W-MRNA-POLYA-LEN: cola poli(A) declarada fuera de 100–120 nt.
   - W-MRNA-CUT: sitio de corte ausente, desconocido, ausente de
     la secuencia o no único.
   - W-MRNA-OVERHANG: el corte deja extremo 3' saliente.
   - W-MRNA-CHARS: carácter fuera de A/C/G/U/T.
   - I-MRNA: resumen, bases modificadas y límites.

   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`).

   Límites: sin plegamiento real de ARN, horquillas por heurística
   de complementariedad local, sin termodinámica ni red. No
   reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioIvtMrna = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_UTR5 = 20;
  const POLYA_MIN = 100;
  const POLYA_MAX = 120;
  const HAIRPIN_STEM = 8;
  const HAIRPIN_WINDOW = 40;
  const HAIRPIN_LOOP_MIN = 3;
  const HAIRPIN_LOOP_MAX = 8;

  const KOZAK86 = 'Kozak M. 1986. Cell 44(2):283-292. doi:10.1016/0092-8674(86)90762-2: una purina en −3 y G en +4 modulan el inicio eucariota; un AUG upstream fuera de marco actúa de barrera.';
  const KOZAK87 = 'Kozak M. 1987. Nucleic Acids Res. 15(20):8125-8148. doi:10.1093/nar/15.20.8125: el consenso de vertebrados es GCCRCCAUGG y la mayoría de las líderes miden 20–100 nt.';
  const SCHENBORN = 'Schenborn ET, Mierendorf RC Jr. 1985. Nucleic Acids Res. 13(17):6223-6236. doi:10.1093/nar/13.17.6223: SP6 y T7 transcriben de más un molde con extremo 3\' saliente; un extremo romo o 5\' saliente evita esa transcripción espuria y el ARN bicatenario.';
  const KARIKO = 'Karikó K, Muramatsu H, Welsh FA, Ludwig J, Kato H, Akira S, Weissman D. 2008. Mol. Ther. 16(11):1833-1840. doi:10.1038/mt.2008.200: la pseudouridina en el ARNm IVT reduce la inmunogenicidad y aumenta la traducción en células de mamífero.';
  const TREPOTEC = 'Trepotec Z, Geiger J, Plank C, Aneja MK, Rudolph C. 2019. RNA 25(4):507-518. doi:10.1261/rna.069286.118: el poli(A)120 es la cola convencional de un molde IVT.';
  const LIMIT = 'Sin plegamiento real de ARN: las horquillas se estiman por complementariedad local. Sin termodinámica ni red. No reescribe la secuencia.';

  const CITE = {
    kozak86: KOZAK86,
    kozak87: KOZAK87,
    schenborn: SCHENBORN,
    kariko: KARIKO,
    trepotec: TREPOTEC,
    limit: LIMIT,
  };

  const PROMOTERS = {
    t7: { name: 'T7', plus1: 'GG', consensus: 'UAAUACGACUCACUAUA' },
    t3: { name: 'T3', plus1: 'GG', consensus: 'AAUUAACCCUCACUAAA' },
    sp6: { name: 'SP6', plus1: 'GA', consensus: 'AUUUAGGUGACACUAUA' },
  };

  /* Sitio IUPAC en ADN, tipo de extremo. 3'-overhang avisa. */
  const ENZYMES = {
    ecori: { name: 'EcoRI', site: 'GAATTC', end: "5'-overhang" },
    bamhi: { name: 'BamHI', site: 'GGATCC', end: "5'-overhang" },
    hindiii: { name: 'HindIII', site: 'AAGCTT', end: "5'-overhang" },
    xbai: { name: 'XbaI', site: 'TCTAGA', end: "5'-overhang" },
    spei: { name: 'SpeI', site: 'ACTAGT', end: "5'-overhang" },
    noti: { name: 'NotI', site: 'GCGGCCGC', end: "5'-overhang" },
    xhoi: { name: 'XhoI', site: 'CTCGAG', end: "5'-overhang" },
    sali: { name: 'SalI', site: 'GTCGAC', end: "5'-overhang" },
    nhei: { name: 'NheI', site: 'GCTAGC', end: "5'-overhang" },
    bglii: { name: 'BglII', site: 'AGATCT', end: "5'-overhang" },
    ecorv: { name: 'EcoRV', site: 'GATATC', end: 'blunt' },
    smai: { name: 'SmaI', site: 'CCCGGG', end: 'blunt' },
    scai: { name: 'ScaI', site: 'AGTACT', end: 'blunt' },
    psti: { name: 'PstI', site: 'CTGCAG', end: "3'-overhang" },
    kpni: { name: 'KpnI', site: 'GGTACC', end: "3'-overhang" },
    saci: { name: 'SacI', site: 'GAGCTC', end: "3'-overhang" },
    apai: { name: 'ApaI', site: 'GGGCCC', end: "3'-overhang" },
    sphi: { name: 'SphI', site: 'GCATGC', end: "3'-overhang" },
    nsii: { name: 'NsiI', site: 'ATGCAT', end: "3'-overhang" },
    pvui: { name: 'PvuI', site: 'CGATCG', end: "3'-overhang" },
  };

  const SEQ_KEYS = {
    sequence: true, transcript: true, template: true, rna: true, dna: true,
    insert: true, orf: true, cds: true, coding: true,
    utr5: true, five_utr: true, '5utr': true, utr_5: true,
    utr3: true, three_utr: true, '3utr': true, utr_3: true,
  };
  const PROMOTER_KEYS = { promoter: true, polymerase: true, rnap: true };
  const PLUS1_KEYS = { plus1: true, plus_1: true, tss: true, start_nt: true };
  const UTR5_KEYS = { utr5: true, five_utr: true, '5utr': true, utr_5: true };
  const ORF_KEYS = { orf: true, cds: true, coding: true };
  const UTR3_KEYS = { utr3: true, three_utr: true, '3utr': true, utr_3: true };
  const POLYA_KEYS = { polya: true, poly_a: true, tail: true, polya_len: true, polya_length: true };
  const CUT_KEYS = { linearization: true, cut: true, enzyme: true, runoff: true, restriction: true };
  const HOST_KEYS = { host: true, organism: true };
  const MOD_KEYS = { modified: true, uridine: true, ntp: true, bases: true, modification: true };
  const TEMPLATE_KEYS = { template: true, dna: true };

  const FIELD_KEYS = {
    sequence: true, transcript: true, template: true, rna: true, dna: true,
    insert: true, orf: true, cds: true, coding: true,
    utr5: true, five_utr: true, '5utr': true, utr_5: true,
    utr3: true, three_utr: true, '3utr': true, utr_3: true,
    promoter: true, polymerase: true, rnap: true,
    plus1: true, plus_1: true, tss: true, start_nt: true,
    polya: true, poly_a: true, tail: true, polya_len: true, polya_length: true,
    linearization: true, cut: true, enzyme: true, runoff: true, restriction: true,
    host: true, organism: true,
    modified: true, uridine: true, ntp: true, bases: true, modification: true,
  };

  const OPEN_KEYS = {
    sequence: true, transcript: true, template: true, rna: true, dna: true,
    insert: true, orf: true, cds: true, coding: true,
    utr5: true, five_utr: true, '5utr': true, utr_5: true,
    utr3: true, three_utr: true, '3utr': true, utr_3: true,
  };

  const STOPS = { UAA: true, UAG: true, UGA: true };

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
    return String(raw || '').replace(/[|+\s,;\-]+/g, '');
  }

  function compactSeq(raw) {
    return String(raw || '').replace(/[\s\-]+/g, '').toUpperCase();
  }

  function toRna(seq) {
    return String(seq || '').replace(/T/g, 'U');
  }

  function toDna(seq) {
    return String(seq || '').replace(/U/g, 'T');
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
    const pref = /^(dna|rna|protein)\s*:\s*/i.exec(compact);
    if (!pref) return { prefix: '', body: compact };
    return { prefix: pref[1].toLowerCase(), body: compact.slice(pref[0].length).trim() };
  }

  function resolveSeq(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const ref = named != null ? token : '';
    const stripped = stripPrefix(source);
    if (!declaredContent(stripped.body)) {
      return { raw: token, empty: true, rna: '', dna: '', bad: [], ref: ref, compact: '' };
    }
    const compact = compactSeq(stripped.body);
    const rna = toRna(compact);
    const bad = [];
    for (let i = 0; i < rna.length; i += 1) {
      const ch = rna.charAt(i);
      if (!/[ACGU]/.test(ch) && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return {
      raw: token,
      empty: false,
      rna: bad.length ? '' : rna,
      dna: bad.length ? '' : toDna(rna),
      bad: bad,
      ref: ref,
      compact: compact,
    };
  }

  function declaredSeq(raw, catalog) {
    return !resolveSeq(raw, catalog).empty;
  }

  function tokensOf(blob) {
    return String(blob || '')
      .split(/[+,;|/]| y | and /i)
      .map(function (item) { return cleanToken(item); })
      .filter(function (item) { return item.length > 0; });
  }

  function canonPromoter(name) {
    const t = foldHost(name).toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (t === 't7' || t === 'pt7' || t === 't7rnap' || t === 't7polymerase') return 't7';
    if (t === 't3' || t === 'pt3' || t === 't3rnap' || t === 't3polymerase') return 't3';
    if (t === 'sp6' || t === 'psp6' || t === 'sp6rnap' || t === 'sp6polymerase') return 'sp6';
    return '';
  }

  function lookupPromoter(name) {
    const key = canonPromoter(name);
    return key ? PROMOTERS[key] : null;
  }

  function canonEnzyme(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/hfv2$/, '').replace(/hf$/, '');
  }

  function lookupEnzyme(name) {
    return ENZYMES[canonEnzyme(name)] || null;
  }

  function hostClass(token) {
    const t = foldHost(token).toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return { kind: 'eukaryote', assumed: true, token: '' };
    if (/\b(bacteria|bacterias|e coli|escherichia|bacillus|pseudomonas|salmonella|vibrio|lactococcus|corynebacterium|streptomyces)\b/.test(t)) {
      return { kind: 'prokaryote', assumed: false, token: t };
    }
    if (/\b(levadura|levaduras|yeast|yeasts|cerevisiae|pastoris|saccharomyces|pichia|komagataella)\b/.test(t)) {
      return { kind: 'eukaryote', assumed: false, token: t };
    }
    if (/\b(mamifero|mamiferos|mammal|mammals|mammalian|human|humans|humano|humanos|mouse|raton|cho|hek|hek293[a-z0-9]*|hela|u2os|a549|jurkat|homo sapiens|mus musculus)\b/.test(t)) {
      return { kind: 'eukaryote', assumed: false, token: t };
    }
    if (/\b(planta|plantas|plant|plants|arabidopsis|nicotiana|thaliana|benthamiana)\b/.test(t)) {
      return { kind: 'eukaryote', assumed: false, token: t };
    }
    return { kind: 'eukaryote', assumed: false, token: t };
  }

  function revCompRna(seq) {
    const map = { A: 'U', U: 'A', G: 'C', C: 'G', T: 'A' };
    const src = toRna(seq);
    let out = '';
    for (let i = src.length - 1; i >= 0; i -= 1) out += map[src.charAt(i)] || src.charAt(i);
    return out;
  }

  function revCompDna(seq) {
    const map = { A: 'T', T: 'A', G: 'C', C: 'G', U: 'A' };
    const src = toDna(seq);
    let out = '';
    for (let i = src.length - 1; i >= 0; i -= 1) out += map[src.charAt(i)] || src.charAt(i);
    return out;
  }

  function findDnaSites(dna, site) {
    const hits = [];
    const n = site.length;
    if (!dna || dna.length < n) return hits;
    for (let i = 0; i <= dna.length - n; i += 1) {
      if (dna.slice(i, i + n) === site) hits.push(i + 1);
    }
    const rcSite = revCompDna(site);
    if (rcSite !== site) {
      for (let i = 0; i <= dna.length - n; i += 1) {
        if (dna.slice(i, i + n) === rcSite && hits.indexOf(i + 1) < 0) hits.push(i + 1);
      }
    }
    hits.sort(function (a, b) { return a - b; });
    return hits;
  }

  function hairpinNearCap(rna) {
    const window = toRna(rna).slice(0, HAIRPIN_WINDOW);
    let best = 0;
    for (let stem = HAIRPIN_STEM; stem <= 12; stem += 1) {
      for (let loop = HAIRPIN_LOOP_MIN; loop <= HAIRPIN_LOOP_MAX; loop += 1) {
        const span = stem + loop + stem;
        if (span > window.length) continue;
        for (let i = 0; i + span <= window.length; i += 1) {
          const left = window.slice(i, i + stem);
          const right = window.slice(i + stem + loop, i + span);
          if (left === revCompRna(right) && stem > best) best = stem;
        }
      }
    }
    return best;
  }

  function polyaLength(raw) {
    const token = cleanToken(raw);
    const numbered = /^(\d+)(?:\s*(?:nt|nts|a|as))?$/i.exec(token);
    if (numbered) return Number(numbered[1]);
    const compact = toRna(compactSeq(stripPrefix(token).body));
    if (!compact) return null;
    if (/^A+$/.test(compact)) return compact.length;
    const run = /A+$/.exec(compact);
    if (run) return run[0].length;
    if (/^\d+$/.test(compact)) return Number(compact);
    return compact.length;
  }

  function modifiedNote(raw) {
    const t = foldHost(raw).toLowerCase();
    if (!t) return '';
    if (/m1\s*(psi|pseudouridine|ψ)|n1[\s-]*methylpseudouridine|1[\s-]*methylpseudouridine/.test(t) || t.indexOf('m1ψ') >= 0) {
      return 'm1Ψ';
    }
    if (/pseudouridine|pseudouridina|\bpsi\b|ψ/.test(t)) return 'pseudouridina';
    if (/\b(unmodified|sin modificar|uridina|uridine|utp)\b/.test(t)) return 'uridina sin modificar';
    return cleanToken(raw);
  }

  function firstAug(rna) {
    return toRna(rna).indexOf('AUG');
  }

  function inferParts(design) {
    let utr5 = design.utr5 && design.utr5.rna ? design.utr5.rna : '';
    let orf = design.orf && design.orf.rna ? design.orf.rna : '';
    let utr3 = design.utr3 && design.utr3.rna ? design.utr3.rna : '';
    let full = design.sequence && design.sequence.rna ? design.sequence.rna : '';
    if (!full && (utr5 || orf || utr3)) full = utr5 + orf + utr3;
    if (full && !orf) {
      const at = firstAug(full);
      if (at >= 0) {
        if (!utr5) utr5 = full.slice(0, at);
        let end = full.length;
        for (let i = at; i + 3 <= full.length; i += 3) {
          if (STOPS[full.slice(i, i + 3)]) {
            end = i + 3;
            break;
          }
        }
        orf = full.slice(at, end);
        if (!utr3) utr3 = full.slice(end);
      } else if (!utr5) {
        utr5 = full;
      }
    }
    if (!full) full = utr5 + orf + utr3;
    return { utr5: utr5, orf: orf, utr3: utr3, full: full };
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(in_vitro_transcription|transcript|mrna|ivt)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        sequence: null,
        template: null,
        utr5: null,
        orf: null,
        utr3: null,
        promoterRaw: [],
        plus1: '',
        polyaRaw: '',
        cutRaw: [],
        host: '',
        modified: '',
        seqItems: [],
      };
      let opened = false;
      fields.forEach(function (field) {
        if (HOST_KEYS[field.key] && !design.host) {
          design.host = foldHost(cleanToken(field.raw));
          return;
        }
        if (MOD_KEYS[field.key] && !design.modified) {
          design.modified = cleanToken(field.raw);
          return;
        }
        if (PLUS1_KEYS[field.key] && !design.plus1) {
          design.plus1 = toRna(compactSeq(stripPrefix(cleanToken(field.raw)).body));
          return;
        }
        if (POLYA_KEYS[field.key] && !design.polyaRaw) {
          design.polyaRaw = cleanToken(field.raw);
          return;
        }
        if (PROMOTER_KEYS[field.key]) {
          tokensOf(field.raw).forEach(function (name) {
            if (design.promoterRaw.indexOf(name) < 0) design.promoterRaw.push(name);
          });
          return;
        }
        if (CUT_KEYS[field.key]) {
          tokensOf(field.raw).forEach(function (name) {
            if (design.cutRaw.indexOf(name) < 0) design.cutRaw.push(name);
          });
          return;
        }
        if (!SEQ_KEYS[field.key]) return;
        const resolved = resolveSeq(field.raw, catalog);
        if (resolved.empty) return;
        const item = {
          key: field.key,
          raw: field.raw,
          rna: resolved.rna,
          dna: resolved.dna,
          compact: resolved.compact,
          bad: resolved.bad,
          ref: resolved.ref,
          line: lineOf(source, braceAt + field.offset),
        };
        design.seqItems.push(item);
        if (OPEN_KEYS[field.key]) opened = true;
        if (TEMPLATE_KEYS[field.key] && !design.template) design.template = item;
        if (UTR5_KEYS[field.key] && !design.utr5) design.utr5 = item;
        else if (ORF_KEYS[field.key] && !design.orf) design.orf = item;
        else if (UTR3_KEYS[field.key] && !design.utr3) design.utr3 = item;
        else if (!design.sequence && (field.key === 'sequence' || field.key === 'transcript' || field.key === 'rna' || field.key === 'insert' || field.key === 'template' || field.key === 'dna')) {
          design.sequence = item;
        }
      });
      if (!opened) continue;
      designs.push(design);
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

  function uniqueKnownPromoters(names) {
    const out = [];
    names.forEach(function (name) {
      const promoter = lookupPromoter(name);
      if (!promoter) return;
      if (!out.some(function (item) { return item.name === promoter.name; })) out.push(promoter);
    });
    return out;
  }

  function uniqueKnownEnzymes(names) {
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
    const host = hostClass(design.host);
    const parts = inferParts(design);
    const line = design.line;

    design.seqItems.forEach(function (item) {
      if (!item.bad || !item.bad.length) return;
      out.push(diagnostic(
        'W-MRNA-CHARS',
        'warning',
        'W-MRNA-CHARS: ' + seqWhere(item) + ' de ' + designWhere(design) + ' contiene caracteres fuera de A/C/G/U/T (' + item.bad.join(', ') + '). T y U se aceptan por igual. Los espacios y separadores habituales se ignoran. ' + LIMIT,
        item.line,
      ));
    });

    const unknownProm = [];
    design.promoterRaw.forEach(function (name) {
      if (!lookupPromoter(name) && unknownProm.indexOf(name) < 0) unknownProm.push(name);
    });
    const knownProm = uniqueKnownPromoters(design.promoterRaw);
    if (!design.promoterRaw.length) {
      out.push(diagnostic(
        'W-MRNA-PROMOTER',
        'warning',
        'W-MRNA-PROMOTER: ' + designWhere(design) + ' no declara un promotor T7, SP6 o T3. La IVT de run-off pide una ARN polimerasa de fago. ' + SCHENBORN,
        line,
      ));
    } else if (!knownProm.length) {
      out.push(diagnostic(
        'W-MRNA-PROMOTER',
        'warning',
        'W-MRNA-PROMOTER: ningún promotor de ' + designWhere(design) + ' se reconoció como T7, SP6 o T3 (' + unknownProm.join(', ') + '). No se inventa el consenso. ' + SCHENBORN,
        line,
      ));
    } else {
      unknownProm.forEach(function (name) {
        out.push(diagnostic(
          'W-MRNA-PROMOTER',
          'warning',
          'W-MRNA-PROMOTER: el promotor ' + name + ' de ' + designWhere(design) + ' no está en la tabla local T7/SP6/T3. No se inventa el consenso. ' + SCHENBORN,
          line,
        ));
      });
    }

    const promoter = knownProm[0] || null;
    const plus1 = design.plus1 || (parts.full ? parts.full.slice(0, 3) : '');
    if (promoter && plus1) {
      const head = plus1.slice(0, 3);
      if ((promoter.name === 'T7' || promoter.name === 'T3') && head.indexOf('GG') !== 0) {
        out.push(diagnostic(
          'W-MRNA-PLUS1',
          'warning',
          'W-MRNA-PLUS1: ' + promoter.name + ' de ' + designWhere(design) + ' arranca en «' + head + '». T7 y T3 rinden mal sin GG o GGG en +1. ' + SCHENBORN,
          line,
          { promoter: promoter.name, plus1: head },
        ));
      }
      if (promoter.name === 'SP6' && head.indexOf('GA') !== 0) {
        out.push(diagnostic(
          'W-MRNA-PLUS1',
          'warning',
          'W-MRNA-PLUS1: SP6 de ' + designWhere(design) + ' arranca en «' + head + '». SP6 prefiere GA en +1. ' + SCHENBORN,
          line,
          { promoter: 'SP6', plus1: head },
        ));
      }
    }

    const utr5Len = Math.round(parts.utr5.length);
    if (parts.utr5 || parts.orf || parts.full) {
      if (utr5Len < MIN_UTR5) {
        out.push(diagnostic(
          'W-MRNA-UTR5',
          'warning',
          'W-MRNA-UTR5: la 5\'UTR de ' + designWhere(design) + ' mide ' + utr5Len + ' nt. El mínimo útil declarado es ' + MIN_UTR5 + ' nt; 20 no avisa. ' + KOZAK87,
          design.utr5 ? design.utr5.line : line,
          { length: utr5Len },
        ));
      }
    }

    const orf = parts.orf;
    if (orf) {
      if (orf.slice(0, 3) !== 'AUG') {
        out.push(diagnostic(
          'W-MRNA-START',
          'warning',
          'W-MRNA-START: el ORF de ' + designWhere(design) + ' no empieza por AUG. ' + KOZAK86,
          design.orf ? design.orf.line : line,
        ));
      }
      const roundedOrf = Math.round(orf.length);
      if (roundedOrf % 3 !== 0) {
        out.push(diagnostic(
          'W-MRNA-FRAME',
          'warning',
          'W-MRNA-FRAME: el ORF de ' + designWhere(design) + ' mide ' + roundedOrf + ' nt, que no es múltiplo de 3. ' + KOZAK86,
          design.orf ? design.orf.line : line,
          { length: roundedOrf },
        ));
      }
      const last = orf.length >= 3 ? orf.slice(orf.length - 3) : '';
      if (!STOPS[last]) {
        out.push(diagnostic(
          'W-MRNA-STOP',
          'warning',
          'W-MRNA-STOP: el ORF de ' + designWhere(design) + ' no termina en UAA, UAG o UGA. ' + KOZAK86,
          design.orf ? design.orf.line : line,
        ));
      }
      const scanTo = STOPS[last] ? orf.length - 3 : orf.length - (orf.length % 3);
      for (let i = 3; i + 3 <= scanTo; i += 3) {
        const codon = orf.slice(i, i + 3);
        if (!STOPS[codon]) continue;
        out.push(diagnostic(
          'W-MRNA-INTERNAL-STOP',
          'warning',
          'W-MRNA-INTERNAL-STOP: el ORF de ' + designWhere(design) + ' tiene una parada prematura ' + codon + ' en la posición ' + (i + 1) + ' (1-indexed). ' + KOZAK86,
          design.orf ? design.orf.line : line,
          { codon: codon, position: i + 1 },
        ));
      }

      if (host.kind === 'eukaryote' && orf.slice(0, 3) === 'AUG') {
        const minus3 = parts.utr5.length >= 3 ? parts.utr5.charAt(parts.utr5.length - 3) : '';
        const plus4 = orf.length >= 4 ? orf.charAt(3) : '';
        const purine = minus3 === 'A' || minus3 === 'G';
        if (!purine || plus4 !== 'G') {
          const hostNote = host.assumed ? 'huésped eucariota asumido' : ('huésped ' + (design.host || host.token));
          out.push(diagnostic(
            'W-MRNA-KOZAK',
            'warning',
            'W-MRNA-KOZAK: el ORF eucariota de ' + designWhere(design) + ' tiene −3 = ' + (minus3 || 'ausente') + ' y +4 = ' + (plus4 || 'ausente') + ' (' + hostNote + '). Kozak pide purina en −3 y G en +4. ' + KOZAK86 + ' ' + KOZAK87,
            line,
            { minus3: minus3, plus4: plus4 },
          ));
        }
      }
    } else if (parts.full) {
      out.push(diagnostic(
        'W-MRNA-START',
        'warning',
        'W-MRNA-START: no hay un AUG de inicio en ' + designWhere(design) + '. ' + KOZAK86,
        line,
      ));
    }

    if (parts.utr5) {
      let from = 0;
      while (from < parts.utr5.length) {
        const at = parts.utr5.indexOf('AUG', from);
        if (at < 0) break;
        const frameNote = (at % 3 === 0) ? 'en marco con el inicio' : 'fuera de marco';
        out.push(diagnostic(
          'W-MRNA-UAUG',
          'warning',
          'W-MRNA-UAUG: hay un AUG upstream en la posición ' + (at + 1) + ' de la 5\'UTR de ' + designWhere(design) + ' (' + frameNote + '). Un uORF puede desviar el rastreo. ' + KOZAK86 + ' ' + KOZAK87,
          design.utr5 ? design.utr5.line : line,
          { position: at + 1, frame: at % 3 },
        ));
        from = at + 1;
      }
    }

    const capWindow = parts.full || parts.utr5;
    if (capWindow) {
      const stem = hairpinNearCap(capWindow);
      const roundedStem = Math.round(stem);
      if (roundedStem >= HAIRPIN_STEM) {
        out.push(diagnostic(
          'W-MRNA-HAIRPIN',
          'warning',
          'W-MRNA-HAIRPIN: hay una horquilla de complementariedad local de ' + roundedStem + ' pb junto al extremo 5\' de ' + designWhere(design) + '. El umbral declarado es ' + HAIRPIN_STEM + ' pb; 7 no avisa. No es un plegamiento termodinámico. ' + LIMIT,
          line,
          { stem: roundedStem },
        ));
      }
    }

    function scanPas(seq, label, item) {
      if (!seq) return;
      const rna = toRna(seq);
      let from = 0;
      while (from < rna.length) {
        const at = rna.indexOf('AAUAAA', from);
        if (at < 0) break;
        out.push(diagnostic(
          'W-MRNA-POLYA-SIGNAL',
          'warning',
          'W-MRNA-POLYA-SIGNAL: hay una señal críptica AAUAAA/AATAAA en la posición ' + (at + 1) + ' de ' + label + ' de ' + designWhere(design) + '. Puede cortar y poliadenilar el transcrito antes de tiempo. ' + TREPOTEC,
          item ? item.line : line,
          { position: at + 1, region: label },
        ));
        from = at + 1;
      }
    }
    scanPas(orf, 'el ORF', design.orf || design.sequence);
    scanPas(parts.utr3, 'la 3\'UTR', design.utr3 || design.sequence);

    if (design.polyaRaw) {
      const plen = polyaLength(design.polyaRaw);
      if (plen != null) {
        const rounded = Math.round(plen);
        if (rounded < POLYA_MIN || rounded > POLYA_MAX) {
          out.push(diagnostic(
            'W-MRNA-POLYA-LEN',
            'warning',
            'W-MRNA-POLYA-LEN: la cola poli(A) declarada de ' + designWhere(design) + ' mide ' + rounded + ' nt. La ventana recomendada es ' + POLYA_MIN + '–' + POLYA_MAX + ' nt; 100 y 120 no avisan. ' + TREPOTEC,
            line,
            { length: rounded },
          ));
        }
      }
    }

    const cutSeq = (design.template && design.template.dna)
      || (design.sequence && design.sequence.dna)
      || toDna(parts.full);
    const unknownCut = [];
    const rawSites = [];
    design.cutRaw.forEach(function (name) {
      if (lookupEnzyme(name)) return;
      const site = toDna(compactSeq(stripPrefix(name).body));
      if (/^[ACGT]+$/.test(site) && site.length >= 4) {
        if (rawSites.indexOf(site) < 0) rawSites.push(site);
        return;
      }
      if (unknownCut.indexOf(name) < 0) unknownCut.push(name);
    });
    const knownCut = uniqueKnownEnzymes(design.cutRaw);
    if (!design.cutRaw.length) {
      out.push(diagnostic(
        'W-MRNA-CUT',
        'warning',
        'W-MRNA-CUT: ' + designWhere(design) + ' no declara un sitio de linearización para la transcripción de run-off. ' + SCHENBORN,
        line,
      ));
    } else if (!knownCut.length && !rawSites.length) {
      out.push(diagnostic(
        'W-MRNA-CUT',
        'warning',
        'W-MRNA-CUT: ningún sitio de corte de ' + designWhere(design) + ' se reconoció (' + unknownCut.join(', ') + '). No se inventa el sitio. ' + SCHENBORN,
        line,
      ));
    } else {
      unknownCut.forEach(function (name) {
        out.push(diagnostic(
          'W-MRNA-CUT',
          'warning',
          'W-MRNA-CUT: la enzima ' + name + ' de ' + designWhere(design) + ' no está en la tabla local. No se inventa el sitio. ' + SCHENBORN,
          line,
        ));
      });
      const checks = [];
      knownCut.forEach(function (enzyme) {
        checks.push({ name: enzyme.name, site: enzyme.site, end: enzyme.end });
      });
      rawSites.forEach(function (site) {
        checks.push({ name: site, site: site, end: '' });
      });
      checks.forEach(function (item) {
        const hits = cutSeq ? findDnaSites(cutSeq, item.site) : [];
        const roundedHits = Math.round(hits.length);
        if (roundedHits !== 1) {
          const why = roundedHits === 0 ? 'no aparece' : ('aparece ' + roundedHits + ' veces');
          out.push(diagnostic(
            'W-MRNA-CUT',
            'warning',
            'W-MRNA-CUT: el sitio ' + item.name + ' (' + item.site + ') de ' + designWhere(design) + ' ' + why + ' en la secuencia. El corte de run-off tiene que ser único. ' + SCHENBORN,
            line,
            { site: item.site, count: roundedHits },
          ));
        }
        if (item.end === "3'-overhang") {
          out.push(diagnostic(
            'W-MRNA-OVERHANG',
            'warning',
            'W-MRNA-OVERHANG: ' + item.name + ' de ' + designWhere(design) + ' deja un extremo 3\' saliente. SP6 y T7 pueden transcribir de más y generar ARN bicatenario. Conviene un extremo romo o 5\' saliente. ' + SCHENBORN,
            line,
            { enzyme: item.name },
          ));
        }
      });
    }

    const recProm = knownProm.map(function (item) { return item.name; }).join(', ') || 'ninguno de T7/SP6/T3';
    const recCut = knownCut.map(function (item) { return item.name + ' ' + item.end; }).join(', ')
      || (rawSites.length ? rawSites.join(', ') : 'ninguno');
    const mod = modifiedNote(design.modified);
    const modNote = mod
      ? (' Bases modificadas declaradas: ' + mod + '.')
      : ' Sin bases modificadas declaradas: se asume uridina.';
    const hostNote = host.assumed
      ? ' Sin huésped declarado: se asume ORF eucariota para el contexto Kozak.'
      : (' Huésped declarado (plegado): ' + design.host + '.');
    const polyaNote = design.polyaRaw
      ? (' Cola poli(A) declarada: ' + Math.round(polyaLength(design.polyaRaw) || 0) + ' nt.')
      : ' Cola poli(A) no declarada.';
    out.push(diagnostic(
      'I-MRNA',
      'info',
      'I-MRNA: ' + designWhere(design) + '. Promotor: ' + recProm + '. +1: ' + (plus1 || 'no evaluable')
        + '. 5\'UTR ' + Math.round(parts.utr5.length) + ' nt; ORF ' + Math.round(parts.orf.length)
        + ' nt; 3\'UTR ' + Math.round(parts.utr3.length) + ' nt.' + polyaNote
        + ' Linearización: ' + recCut + '.' + hostNote + modNote + ' ' + LIMIT + ' '
        + KOZAK86 + ' ' + KOZAK87 + ' ' + SCHENBORN + ' ' + KARIKO + ' ' + TREPOTEC,
      line,
      { promoter: recProm, modified: mod || 'uridina' },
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

  function hasDeclaredMrna(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredMrna: hasDeclaredMrna,
    lookupPromoter: lookupPromoter,
    lookupEnzyme: lookupEnzyme,
    hostClass: hostClass,
    hairpinNearCap: hairpinNearCap,
    findDnaSites: findDnaSites,
    toRna: toRna,
    ENZYMES: ENZYMES,
    PROMOTERS: PROMOTERS,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    KOZAK86: KOZAK86,
    KOZAK87: KOZAK87,
    SCHENBORN: SCHENBORN,
    KARIKO: KARIKO,
    TREPOTEC: TREPOTEC,
    LIMIT: LIMIT,
    CITE: CITE,
    MIN_UTR5: MIN_UTR5,
    POLYA_MIN: POLYA_MIN,
    POLYA_MAX: POLYA_MAX,
    HAIRPIN_STEM: HAIRPIN_STEM,
  };
});
