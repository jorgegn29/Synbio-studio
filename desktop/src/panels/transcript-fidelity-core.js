/* Auditoría local de fidelidad del pre-ARNm nuclear eucariota.
   Un casete sintético puede ganar sitios de empalme crípticos o
   señales de procesamiento de ARN al optimizar codones, al añadir
   etiquetas de epítopo o al transcribir el esqueleto del plásmido.
   La regla 38 IvtMrna cubre la transcripción in vitro T7/SP6. La
   regla 44 InteinSplicing cubre el empalme de inteínas en proteína.
   Ninguna mira el procesamiento nuclear del transcrito eucariota.
   Este módulo es una heurística local, determinista y sin red.
   No porta SpliceAI, MaxEntScan ni otra herramienta. No reescribe
   el diseño: una sugerencia sinónima, si existe, solo aparece en
   el diagnóstico.

   Apertura:
   - bloque explícito `transcript_fidelity`, `mrna_fidelity` o
     `eukaryotic_cassette` (con o sin nombre);
   - huésped eucariota declarado (HEK293, CHO, HeLa, human,
     mammalian, mouse, yeast, S. cerevisiae, Pichia, plant) junto
     con un casete (promotor y CDS/secuencia, o campo `cassette:`);
   - huésped procariota (E. coli, B. subtilis, P. putida, TX-TL)
     que declara un intrón espliceosomal.
   Un `cds`, `sequence`, `orf` o `host` genérico, solo, no abre
   la regla. Un huésped procariota sin intrón declarado y sin
   bloque explícito permanece inactivo (NOT_HOST).

   Campos leídos en los bloques explícitos, o en el casete cuando
   la puerta de huésped ya abrió:
   - secuencia: `sequence:`, `cds:`, `orf:`, `dna:`, `rna:`,
     `transcript:`, `cassette:`, `insert:`
   - 5'UTR: `utr5:`, `five_utr:`, `5utr:`
   - 3'UTR / poli(A): `utr3:`, `three_utr:`, `polya:`, `poly_a:`
   - intrón: `intron:`, `introns:`, `spliceosomal_intron:`,
     `intron_start:` / `intron_end:`
   - huésped: `host:`, `organism:`, `chassis:`, `strain:`
   Un valor puede ir entre comillas o desnudo, con prefijo `dna:`
   o `rna:`, o nombrar un `sequence nombre = "..."` del mismo
   archivo. El catálogo se resuelve PRIMERO; un valor vacío o solo
   con separadores no cuenta como secuencia. Los comentarios se
   anulan primero. La llave `{` puede ir en la línea siguiente.
   T y U se aceptan por igual. Los nombres se pliegan con
   normalize('NFD').

   Heurísticas declaradas, porque los artículos no imprimen cada
   entero como corte único:
   - Donante fuerte: MAG|GTRAGT. En levadura también GTATGT.
     Un GT aislado no puntúa.
   - Aceptor fuerte: tracto de pirimidinas (≥ 8 nt con ≥ 6 C/T
     en los 12 nt previos al AG), punto de ramificación YURAY
     (mamífero/planta) o TACTAAC (levadura) 18–40 nt antes del
     AG, y YAG|G. Un AG aislado no puntúa.
   - Intrón críptico: donante y aceptor fuertes a 60–5000 nt,
     excluyendo coordenadas de un intrón declarado. 60 y 5000
     entran. Se informa si la escisión cambia el marco, borra
     un tramo interno en marco o salta un codón de parada.
   - Poliadenilación prematura: AATAAA/ATTAAA interno en CDS o
     5'UTR, fuera de la región terminal junto a una 3'UTR/poli(A)
     declarada. Un hexámero aislado es aviso. El error exige un
     elemento aguas abajo de verdad en los 30 nt siguientes:
     un motivo GU-rico tipo TGTGTT / GTGTGT / TGTGTG, una
     carrera de 6 T, o TTTT junto a GTGT/TGTG. Seis T sueltas
     o un GT/TG cualquiera no bastan. En levadura no se aplican
     las señales de mamífero a ciegas: hace falta UAUAUA (u
     otro elemento de eficiencia UA) cerca del hexámero, o el
     hexámero queda en silencio.
   - Kozak del ATG principal: fuerte = purina en −3 y G en +4;
     moderado = una de las dos; débil = ninguna.
   - uORF: ATG en la 5'UTR. Un uORF solapante fuera de marco
     con Kozak fuerte o moderado avisa más que un uORF corto
     o débil.
   - Sugerencia sinónima: un cambio de 1 base dentro del CDS
     con marco conocido que quite el motivo, conserve la
     proteína, no cree otra pareja críptica ni un codón de
     parada, y se verifica reescaneando. Solo en el diagnóstico.

   Literatura:
   - Anderson R, Ausler C, Jain A. 2026. EMBO J. 45(8):2420-2432.
     doi:10.1038/s44318-026-00733-z. La optimización de codones,
     las etiquetas V5/HA y el esqueleto (ColE1, AmpR) pueden
     introducir promotores, uORF y sitios de empalme crípticos
     en transgenes de mamífero.
   - Shapiro MB, Senapathy P. 1987. Nucleic Acids Res.
     15(17):7155-7174. doi:10.1093/nar/15.17.7155. Consenso
     MAG|GTRAGT del donante y del aceptor eucariota.
   - Proudfoot NJ, Brownlee GG. 1976. Nature 263:211-214.
     doi:10.1038/263211a0. AAUAAA como señal de poliadenilación.
   - Tian B, Graber JH. 2012. Wiley Interdiscip Rev RNA
     3:385-396. doi:10.1002/wrna.116. El hexámero y el elemento
     GU/U-rico aguas abajo forman la PAS de mamífero; en
     levadura las señales son más degeneradas (UAUAUA, etc.).
   - Kozak M. 1986. Cell 44(2):283-292.
     doi:10.1016/0092-8674(86)90762-2. Purina en −3, G en +4
     y AUG upstream.
   - Kozak M. 1987. Nucleic Acids Res. 15(20):8125-8148.
     doi:10.1093/nar/15.20.8125. Consenso GCCRCCAUGG.
   - Calvo SE, Pagliarini DJ, Mootha VK. 2009. Proc. Natl.
     Acad. Sci. USA 106:7507-7512. doi:10.1073/pnas.0810916106.
     Los uORF reducen la expresión de la CDS principal.

   Diagnósticos (source TranscriptFidelity):
   - E-RNA: pareja críptica con cambio de marco o salto de
     parada; PAS interna con elemento aguas abajo; intrón
     espliceosomal declarado en huésped procariota.
   - W-RNA: deleción interna en marco; hexámero PAS aislado;
     Kozak débil del ATG principal; uORF; secuencia ausente
     o carácter inválido.
   - I-RNA: resumen cuando el casete no dispara error ni aviso.

   Límites: heurística de consenso, sin MaxEntScan ni SpliceAI,
   sin validación en laboratorio húmedo, sin red. No reescribe
   la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioTranscriptFidelity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_INTRON = 60;
  const MAX_INTRON = 5000;
  const PY_WINDOW = 12;
  const PY_MIN = 6;
  const BRANCH_MIN = 18;
  const BRANCH_MAX = 40;
  const DSE_WINDOW = 30;
  const TERMINAL_SLACK = 40;
  const MIN_SEQ = 30;

  const ANDERSON = 'Anderson R, Ausler C, Jain A. 2026. EMBO J. 45(8):2420-2432. doi:10.1038/s44318-026-00733-z: la optimización de codones, las etiquetas V5/HA y el esqueleto del plásmido pueden introducir sitios de empalme y señales de procesamiento crípticos.';
  const SHAPIRO = 'Shapiro MB, Senapathy P. 1987. Nucleic Acids Res. 15(17):7155-7174. doi:10.1093/nar/15.17.7155: el consenso del donante eucariota es MAG|GTRAGT.';
  const PROUDFOOT = 'Proudfoot NJ, Brownlee GG. 1976. Nature 263:211-214. doi:10.1038/263211a0: AAUAAA es la señal de poliadenilación.';
  const TIAN = 'Tian B, Graber JH. 2012. Wiley Interdiscip Rev RNA 3:385-396. doi:10.1002/wrna.116: el hexámero y el elemento GU/U-rico aguas abajo forman la PAS de mamífero; en levadura las señales son más degeneradas.';
  const KOZAK86 = 'Kozak M. 1986. Cell 44(2):283-292. doi:10.1016/0092-8674(86)90762-2: una purina en −3 y G en +4 modulan el inicio; un AUG upstream puede desviar el rastreo.';
  const KOZAK87 = 'Kozak M. 1987. Nucleic Acids Res. 15(20):8125-8148. doi:10.1093/nar/15.20.8125: el consenso de vertebrados es GCCRCCAUGG.';
  const CALVO = 'Calvo SE, Pagliarini DJ, Mootha VK. 2009. Proc. Natl. Acad. Sci. USA 106:7507-7512. doi:10.1073/pnas.0810916106: los uORF reducen la traducción de la CDS principal.';
  const LIMIT = 'Heurística local de consenso, sin MaxEntScan ni SpliceAI, sin validación en laboratorio húmedo, sin red. No reescribe la secuencia.';

  const CITE = {
    anderson: ANDERSON,
    shapiro: SHAPIRO,
    proudfoot: PROUDFOOT,
    tian: TIAN,
    kozak86: KOZAK86,
    kozak87: KOZAK87,
    calvo: CALVO,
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

  const BASES = 'ACGT';

  const FIELD_KEYS = {
    sequence: true, cds: true, orf: true, dna: true, rna: true,
    transcript: true, cassette: true, insert: true, seq: true,
    utr5: true, five_utr: true, '5utr': true, utr_5: true,
    utr3: true, three_utr: true, '3utr': true, utr_3: true,
    polya: true, poly_a: true, polya_signal: true,
    intron: true, introns: true, spliceosomal_intron: true,
    intron_start: true, intron_end: true, intron_coords: true,
    host: true, organism: true, chassis: true, strain: true,
    promoter: true, name: true,
  };

  const SEQ_KEYS = {
    sequence: true, cds: true, orf: true, dna: true, rna: true,
    transcript: true, cassette: true, insert: true, seq: true,
  };

  function emptyReport() {
    return { designs: [], diagnostics: [], activation: 'silent' };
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
    return String(raw || '').replace(/[\s\-]+/g, '').toUpperCase().replace(/U/g, 'T');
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

  function resolveSeq(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const body = stripPrefix(source);
    if (!declaredContent(body)) {
      return { raw: token, empty: true, dna: '', bad: [], ref: named != null ? token : '' };
    }
    const compact = compactSeq(body);
    const bad = [];
    for (let i = 0; i < compact.length; i += 1) {
      const ch = compact.charAt(i);
      if (BASES.indexOf(ch) < 0 && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return {
      raw: token,
      empty: false,
      dna: bad.length ? '' : compact,
      compact: compact,
      bad: bad,
      ref: named != null ? token : '',
    };
  }

  function hostClass(token) {
    const t = blobOf(token);
    if (!t) return 'unknown';
    if (/\b(tx tl|txtl|cell free|cellfree)\b/.test(t)) return 'prokaryote';
    if (/\b(e coli|escherichia|ecoli|b subtilis|bacillus subtilis|p putida|pseudomonas putida|bacteria|bacterial)\b/.test(t)) {
      return 'prokaryote';
    }
    if (/\b(s cerevisiae|saccharomyces|pichia|komagataella|yeast|levadura|levaduras)\b/.test(t)) return 'yeast';
    if (/\b(hek293|hek|cho|hela|human|humano|humana|mammal|mammalian|mamifero|mamiferos|mouse|murine|mus musculus)\b/.test(t)) {
      return 'mammal';
    }
    if (/\b(plant|planta|plantas|arabidopsis|nicotiana|benthamiana)\b/.test(t)) return 'plant';
    return 'unknown';
  }

  function isEukaryote(kind) {
    return kind === 'yeast' || kind === 'mammal' || kind === 'plant';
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

  function parseCoords(raw) {
    const text = String(raw || '');
    const ranges = [];
    const re = /(\d+)\s*(?:\.\.|-|\.\.\.|:)\s*(\d+)/g;
    let match;
    while ((match = re.exec(text))) {
      const a = Number(match[1]);
      const b = Number(match[2]);
      if (!isFinite(a) || !isFinite(b)) continue;
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      ranges.push({ start: start, end: end });
    }
    return ranges;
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

  function hasPromoter(source) {
    return /^\s*promoter\s*:/im.test(source) || /^\s*promoter\s+[A-Za-z0-9_.:-]+/im.test(source);
  }

  function hasCassetteField(source) {
    return /^\s*cassette\s*[:=]/im.test(source);
  }

  function quotedDnaList(source) {
    const found = [];
    const re = /"([ACGTUacgtu\s\-]+)"/g;
    let match;
    while ((match = re.exec(source))) {
      const dna = compactSeq(match[1]);
      if (dna.length >= MIN_SEQ && /^[ACGT]+$/.test(dna)) found.push(dna);
    }
    return found;
  }

  function fileSequences(source, catalog) {
    const out = [];
    catalog.forEach(function (value) {
      const dna = compactSeq(stripPrefix(value));
      if (dna.length >= MIN_SEQ && /^[ACGT]+$/.test(dna)) out.push(dna);
    });
    quotedDnaList(source).forEach(function (dna) {
      if (out.indexOf(dna) < 0) out.push(dna);
    });
    const fieldRe = /^\s*(cds|orf|sequence|dna|rna|transcript|cassette)\s*[:=]\s*(["']?)([^"'\n]+)\2/gim;
    let match;
    while ((match = fieldRe.exec(source))) {
      const resolved = resolveSeq(match[3], catalog);
      if (match[1].toLowerCase() === 'cassette' && !usableCassetteSeq(resolved)) continue;
      if (!resolved.empty && resolved.dna && resolved.dna.length >= MIN_SEQ) {
        if (out.indexOf(resolved.dna) < 0) out.push(resolved.dna);
      }
    }
    return out;
  }

  function usableCassetteSeq(resolved) {
    if (!resolved || resolved.empty) return false;
    if (resolved.bad && resolved.bad.length) return false;
    return !!(resolved.dna && resolved.dna.length >= MIN_SEQ && /^[ACGT]+$/.test(resolved.dna));
  }

  function hasDeclaredIntron(source) {
    if (/\b(?:spliceosomal_intron|intron_coords)\s*[:=]/i.test(source)) return true;
    if (/\bintrons?\s*[:=]\s*["']?\d+/i.test(source)) return true;
    if (/\bintron_start\s*[:=]/i.test(source) && /\bintron_end\s*[:=]/i.test(source)) return true;
    return false;
  }

  function explicitBlocks(source) {
    const designs = [];
    const open = /^\s*(transcript_fidelity|mrna_fidelity|eukaryotic_cassette)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      designs.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        body: source.slice(braceAt, end),
        explicit: true,
      });
      open.lastIndex = end;
    }
    return designs;
  }

  function fillDesign(design, catalog, fileHostToken) {
    const fields = readFields(design.body || '');
    design.host = design.host || '';
    design.promoter = design.promoter || '';
    design.sequence = design.sequence || null;
    design.utr5 = design.utr5 || null;
    design.utr3 = design.utr3 || null;
    design.polya = design.polya || '';
    design.introns = design.introns || [];
    design.intronDeclared = !!design.intronDeclared;
    let intronStart = null;
    let intronEnd = null;
    fields.forEach(function (field) {
      if ((field.key === 'host' || field.key === 'organism' || field.key === 'chassis' || field.key === 'strain') && !design.host) {
        design.host = cleanToken(field.raw);
        return;
      }
      if (field.key === 'promoter' && !design.promoter) {
        design.promoter = cleanToken(field.raw);
        return;
      }
      if (SEQ_KEYS[field.key] && !design.sequence) {
        const resolved = resolveSeq(field.raw, catalog);
        if (field.key === 'cassette' && !usableCassetteSeq(resolved)) return;
        if (!resolved.empty) design.sequence = resolved;
        return;
      }
      if ((field.key === 'utr5' || field.key === 'five_utr' || field.key === '5utr' || field.key === 'utr_5') && !design.utr5) {
        const resolved = resolveSeq(field.raw, catalog);
        if (!resolved.empty) design.utr5 = resolved;
        return;
      }
      if ((field.key === 'utr3' || field.key === 'three_utr' || field.key === '3utr' || field.key === 'utr_3') && !design.utr3) {
        const resolved = resolveSeq(field.raw, catalog);
        if (!resolved.empty) design.utr3 = resolved;
        return;
      }
      if ((field.key === 'polya' || field.key === 'poly_a' || field.key === 'polya_signal') && !design.polya) {
        design.polya = cleanToken(field.raw);
        return;
      }
      if (field.key === 'intron' || field.key === 'introns' || field.key === 'spliceosomal_intron' || field.key === 'intron_coords') {
        design.intronDeclared = true;
        parseCoords(field.raw).forEach(function (range) { design.introns.push(range); });
        return;
      }
      if (field.key === 'intron_start') {
        design.intronDeclared = true;
        intronStart = Number(String(field.raw).replace(/[^\d]/g, ''));
        return;
      }
      if (field.key === 'intron_end') {
        design.intronDeclared = true;
        intronEnd = Number(String(field.raw).replace(/[^\d]/g, ''));
      }
    });
    if (intronStart != null && intronEnd != null && isFinite(intronStart) && isFinite(intronEnd)) {
      design.introns.push({ start: Math.min(intronStart, intronEnd), end: Math.max(intronStart, intronEnd) });
    }
    if (!design.host) design.host = fileHostToken || '';
    design.hostKind = hostClass(design.host);
    return design;
  }

  function activationOf(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const hostToken = fileHost(source);
    const kind = hostClass(hostToken);
    const blocks = explicitBlocks(source);
    const intron = hasDeclaredIntron(source);
    const seqs = fileSequences(source, catalog);
    const cassette = (hasPromoter(source) || hasCassetteField(source) || blocks.length > 0) && seqs.length > 0;
    if (blocks.length) {
      return { status: 'EXECUTED', reason: 'explicit', hostKind: kind, hostToken: hostToken };
    }
    if (kind === 'prokaryote' && intron) {
      return { status: 'EXECUTED', reason: 'prokaryote-intron', hostKind: kind, hostToken: hostToken };
    }
    if (kind === 'prokaryote' && !intron) {
      return { status: 'NOT_HOST', reason: 'prokaryote', hostKind: kind, hostToken: hostToken };
    }
    if (isEukaryote(kind) && cassette) {
      return { status: 'EXECUTED', reason: 'eukaryote-cassette', hostKind: kind, hostToken: hostToken };
    }
    return { status: 'MISSING', reason: 'undeclared', hostKind: kind, hostToken: hostToken };
  }

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const hostToken = fileHost(source);
    const gate = activationOf(text);
    const designs = [];
    if (gate.status !== 'EXECUTED') {
      return { designs: designs, source: source, activation: gate };
    }
    const blocks = explicitBlocks(source);
    if (blocks.length) {
      blocks.forEach(function (block) {
        designs.push(fillDesign(block, catalog, hostToken));
      });
    } else {
      const seqs = fileSequences(source, catalog);
      const design = fillDesign({
        kind: gate.reason === 'prokaryote-intron' ? 'prokaryote_intron' : 'eukaryotic_cassette',
        name: '',
        line: 1,
        body: source,
        explicit: false,
        host: hostToken,
      }, catalog, hostToken);
      if (!design.sequence && seqs.length) {
        design.sequence = { raw: '', empty: false, dna: seqs[0], compact: seqs[0], bad: [], ref: '' };
      }
      if (hasDeclaredIntron(source)) {
        design.intronDeclared = true;
        parseCoords(source).forEach(function (range) { design.introns.push(range); });
      }
      designs.push(design);
    }
    return { designs: designs, source: source, activation: gate };
  }

  function coveredByIntron(introns, start, end) {
    for (let i = 0; i < (introns || []).length; i += 1) {
      const range = introns[i];
      const a = range.start;
      const b = range.end;
      if (start >= a && end <= b) return true;
      if (start + 1 >= a && end <= b) return true;
    }
    return false;
  }

  function isStrongDonor(dna, gtAt, yeast) {
    if (gtAt < 3 || gtAt + 6 > dna.length) return false;
    const mag = dna.slice(gtAt - 3, gtAt);
    const donor = dna.slice(gtAt, gtAt + 6);
    if (!/^[AC]AG$/.test(mag)) return false;
    if (/^GT[AG]AGT$/.test(donor)) return true;
    if (yeast && donor === 'GTATGT') return true;
    return false;
  }

  function pyrimidineTract(dna, agAt) {
    const from = Math.max(0, agAt - PY_WINDOW);
    const tract = dna.slice(from, agAt);
    if (tract.length < 8) return false;
    let py = 0;
    for (let i = 0; i < tract.length; i += 1) {
      if (tract.charAt(i) === 'C' || tract.charAt(i) === 'T') py += 1;
    }
    return py >= PY_MIN;
  }

  function branchPoint(dna, agAt, yeast) {
    const from = Math.max(0, agAt - BRANCH_MAX);
    const to = Math.max(0, agAt - BRANCH_MIN);
    if (to <= from) return -1;
    const window = dna.slice(from, agAt);
    if (yeast) {
      const at = window.indexOf('TACTAAC');
      if (at >= 0) {
        const abs = from + at;
        const dist = agAt - abs;
        if (dist >= BRANCH_MIN && dist <= BRANCH_MAX) return abs;
      }
    }
    for (let i = from; i <= to; i += 1) {
      const motif = dna.slice(i, i + 5);
      if (/^[CT]T[AG]A[CT]$/.test(motif)) return i;
    }
    return -1;
  }

  function isStrongAcceptor(dna, agAt, yeast) {
    if (agAt < 1 || agAt + 3 > dna.length) return false;
    const yag = dna.slice(agAt - 1, agAt + 2);
    const after = dna.charAt(agAt + 2);
    if (!/^[CT]AG$/.test(yag)) return false;
    if (after !== 'G') return false;
    if (!pyrimidineTract(dna, agAt - 1)) return false;
    if (branchPoint(dna, agAt, yeast) < 0) return false;
    return true;
  }

  function findDonors(dna, yeast) {
    const hits = [];
    for (let i = 3; i + 6 <= dna.length; i += 1) {
      if (isStrongDonor(dna, i, yeast)) hits.push(i);
    }
    return hits;
  }

  function findAcceptors(dna, yeast) {
    const hits = [];
    for (let i = 1; i + 3 <= dna.length; i += 1) {
      if (isStrongAcceptor(dna, i, yeast)) hits.push(i);
    }
    return hits;
  }

  function translate(dna) {
    let aa = '';
    for (let i = 0; i + 2 < dna.length; i += 3) {
      const codon = dna.slice(i, i + 3);
      aa += Object.prototype.hasOwnProperty.call(CODON, codon) ? CODON[codon] : 'X';
    }
    return aa;
  }

  function cdsFrame(dna) {
    const at = dna.indexOf('ATG');
    if (at < 0) return null;
    return at;
  }

  function excisionEffect(dna, donorAt, acceptorAt, frame) {
    const excised = (acceptorAt + 2) - donorAt;
    const stopSkip = frame != null && (function () {
      const cds = dna.slice(frame);
      for (let i = 0; i + 2 < cds.length; i += 3) {
        const codon = cds.slice(i, i + 3);
        if (codon === 'TAA' || codon === 'TAG' || codon === 'TGA') {
          const abs = frame + i;
          if (abs >= donorAt && abs < acceptorAt + 2) return true;
          return false;
        }
      }
      return false;
    }());
    if (stopSkip) return { kind: 'stop-skip', excised: excised };
    if (excised % 3 !== 0) return { kind: 'frameshift', excised: excised };
    return { kind: 'in-frame', excised: excised };
  }

  function scanCryptic(dna, yeast, introns) {
    const donors = findDonors(dna, yeast);
    const acceptors = findAcceptors(dna, yeast);
    const pairs = [];
    donors.forEach(function (donorAt) {
      acceptors.forEach(function (acceptorAt) {
        if (acceptorAt <= donorAt) return;
        const intronLen = acceptorAt - donorAt + 2;
        const rounded = Math.round(intronLen);
        if (rounded < MIN_INTRON || rounded > MAX_INTRON) return;
        if (coveredByIntron(introns, donorAt + 1, acceptorAt + 2)) return;
        pairs.push({
          donorAt: donorAt,
          acceptorAt: acceptorAt,
          intronLen: intronLen,
          donor: dna.slice(donorAt - 3, donorAt + 6),
          acceptor: dna.slice(Math.max(0, acceptorAt - 1), acceptorAt + 3),
        });
      });
    });
    pairs.sort(function (a, b) {
      if (a.donorAt !== b.donorAt) return a.donorAt - b.donorAt;
      return a.acceptorAt - b.acceptorAt;
    });
    return pairs;
  }

  function downstreamElement(dna, after) {
    const window = dna.slice(after, after + DSE_WINDOW);
    if (window.length < 10) return false;
    if (/TGTGTT|GTGTGT|TGTGTG|GTGTTT|TTTGTG/.test(window)) return true;
    if (/T{6,}/.test(window)) return true;
    if (/T{4,}/.test(window) && /GTGT|TGTG/.test(window)) return true;
    return false;
  }

  function yeastEfficiency(dna, at) {
    const from = Math.max(0, at - 40);
    const window = dna.slice(from, at);
    return /TATATA|TACATA|TAGTAT|TATGTA/.test(window);
  }

  function findPas(dna, yeast, terminalFrom) {
    const hits = [];
    const re = /AATAAA|ATTAAA/g;
    let match;
    while ((match = re.exec(dna))) {
      const at = match.index;
      if (terminalFrom != null && at >= terminalFrom) continue;
      if (yeast && !yeastEfficiency(dna, at)) continue;
      hits.push({
        at: at,
        hexamer: match[0],
        dse: downstreamElement(dna, at + 6),
      });
    }
    return hits;
  }

  function kozakClass(seq, atgAt) {
    const minus3 = atgAt >= 3 ? seq.charAt(atgAt - 3) : '';
    const plus4 = atgAt + 3 < seq.length ? seq.charAt(atgAt + 3) : '';
    const purine = minus3 === 'A' || minus3 === 'G';
    const gPlus = plus4 === 'G';
    if (purine && gPlus) return 'strong';
    if (purine || gPlus) return 'moderate';
    return 'weak';
  }

  function findUorfs(utr, cds) {
    const leader = compactSeq(utr || '');
    const coding = compactSeq(cds || '');
    const mainAt = coding.indexOf('ATG');
    const joined = leader + coding;
    const mainAbs = leader.length + (mainAt < 0 ? 0 : mainAt);
    const hits = [];
    for (let i = 0; i + 2 < leader.length; i += 1) {
      if (leader.slice(i, i + 3) !== 'ATG') continue;
      let stopAt = -1;
      for (let j = i + 3; j + 2 < joined.length; j += 3) {
        const codon = joined.slice(j, j + 3);
        if (codon === 'TAA' || codon === 'TAG' || codon === 'TGA') {
          stopAt = j;
          break;
        }
      }
      const kozak = kozakClass(joined, i);
      const overlaps = stopAt < 0 || stopAt >= mainAbs;
      const outOfFrame = mainAt >= 0 && ((leader.length + mainAt - i) % 3 !== 0);
      const lengthAa = stopAt < 0 ? Math.floor((joined.length - i) / 3) : Math.floor((stopAt - i) / 3);
      hits.push({
        at: i,
        kozak: kozak,
        overlaps: overlaps,
        outOfFrame: outOfFrame,
        lengthAa: lengthAa,
        short: lengthAa > 0 && lengthAa < 10,
      });
    }
    return { hits: hits, mainAt: mainAbs, mainKozak: mainAt < 0 ? '' : kozakClass(joined, mainAbs), joined: joined };
  }

  function synonymousChoices(codon) {
    const aa = CODON[codon];
    if (!aa || aa === '*') return [];
    const out = [];
    Object.keys(CODON).forEach(function (other) {
      if (other !== codon && CODON[other] === aa) out.push(other);
    });
    return out;
  }

  function applyCodon(dna, codonAt, nextCodon) {
    return dna.slice(0, codonAt) + nextCodon + dna.slice(codonAt + 3);
  }

  function motifGone(dna, yeast, pair) {
    const again = scanCryptic(dna, yeast, []);
    return !again.some(function (item) {
      return item.donorAt === pair.donorAt || item.acceptorAt === pair.acceptorAt
        || (item.donor === pair.donor && item.acceptor === pair.acceptor);
    });
  }

  function suggestSynonymous(dna, yeast, pair, frame) {
    if (frame == null) return null;
    const protein = translate(dna.slice(frame));
    const positions = [];
    for (let i = pair.donorAt - 3; i < pair.donorAt + 6; i += 1) positions.push(i);
    for (let i = pair.acceptorAt - 1; i < pair.acceptorAt + 3; i += 1) positions.push(i);
    for (let p = 0; p < positions.length; p += 1) {
      const abs = positions[p];
      if (abs < frame) continue;
      const codonAt = frame + Math.floor((abs - frame) / 3) * 3;
      if (codonAt + 3 > dna.length) continue;
      const codon = dna.slice(codonAt, codonAt + 3);
      const choices = synonymousChoices(codon);
      for (let c = 0; c < choices.length; c += 1) {
        const next = choices[c];
        let diffs = 0;
        let diffAt = -1;
        for (let k = 0; k < 3; k += 1) {
          if (codon.charAt(k) !== next.charAt(k)) {
            diffs += 1;
            diffAt = k;
          }
        }
        if (diffs !== 1) continue;
        if (codonAt + diffAt !== abs && positions.indexOf(codonAt + diffAt) < 0) continue;
        const edited = applyCodon(dna, codonAt, next);
        if (translate(edited.slice(frame)) !== protein) continue;
        if (/TAA|TAG|TGA/.test(next) && CODON[next] === '*') continue;
        const rescanned = scanCryptic(edited, yeast, []);
        if (rescanned.length) continue;
        if (!motifGone(edited, yeast, pair) && rescanned.length) continue;
        return {
          position: codonAt + diffAt + 1,
          from: dna.charAt(codonAt + diffAt),
          to: next.charAt(diffAt),
          codonFrom: codon,
          codonTo: next,
        };
      }
    }
    return null;
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line || 1;
    const yeast = design.hostKind === 'yeast';
    const where = designWhere(design);

    if (design.hostKind === 'prokaryote' && design.intronDeclared) {
      out.push(diagnostic(
        'E-RNA',
        'error',
        'E-RNA: el ' + where + ' declara un intrón espliceosomal en un huésped procariota ('
          + (design.host || 'procariota') + '). El espliceosoma nuclear no opera en ese huésped. '
          + LIMIT,
        line,
      ));
    }

    if (!design.sequence || design.sequence.empty || !design.sequence.dna) {
      if (design.sequence && design.sequence.bad && design.sequence.bad.length) {
        out.push(diagnostic(
          'W-RNA',
          'warning',
          'W-RNA: la secuencia del ' + where + ' tiene un carácter fuera de A/C/G/T/U. ' + LIMIT,
          line,
        ));
      } else {
        out.push(diagnostic(
          'W-RNA',
          'warning',
          'W-RNA: el ' + where + ' no declara una secuencia de CDS, casete o transcrito con contenido. ' + LIMIT,
          line,
        ));
      }
      return out;
    }

    if (design.sequence.bad && design.sequence.bad.length) {
      out.push(diagnostic(
        'W-RNA',
        'warning',
        'W-RNA: la secuencia del ' + where + ' tiene un carácter fuera de A/C/G/T/U. ' + LIMIT,
        line,
      ));
      return out;
    }

    const dna = design.sequence.dna;
    const frame = cdsFrame(dna);
    const utr5 = design.utr5 && design.utr5.dna ? design.utr5.dna : (frame > 0 ? dna.slice(0, frame) : '');
    const cds = frame != null ? dna.slice(frame) : dna;
    const utr3 = design.utr3 && design.utr3.dna ? design.utr3.dna : '';
    let terminalFrom = null;
    if (utr3 || design.polya) {
      terminalFrom = Math.max(0, dna.length - Math.max(TERMINAL_SLACK, utr3.length));
    }

    const pairs = scanCryptic(dna, yeast, design.introns);
    pairs.forEach(function (pair) {
      const effect = excisionEffect(dna, pair.donorAt, pair.acceptorAt, frame);
      const suggestion = frame != null ? suggestSynonymous(dna, yeast, pair, frame) : null;
      const sugText = suggestion
        ? ' Sugerencia sinónima de solo lectura: cambiar ' + suggestion.from + '→' + suggestion.to
          + ' en la posición ' + suggestion.position + ' (1-indexed), codón '
          + suggestion.codonFrom + '→' + suggestion.codonTo
          + '; la proteína se conserva y el reescaneo no ve otra pareja críptica.'
        : '';
      if (effect.kind === 'frameshift' || effect.kind === 'stop-skip') {
        const why = effect.kind === 'frameshift'
          ? 'la escisión cambia el marco (' + effect.excised + ' nt)'
          : 'la escisión salta un codón de parada';
        out.push(diagnostic(
          'E-RNA',
          'error',
          'E-RNA: pareja críptica donante–aceptor en el ' + where + ' (donante '
            + pair.donor + ' en ' + (pair.donorAt + 1) + ', aceptor ' + pair.acceptor
            + ' en ' + (pair.acceptorAt + 1) + ', intrón ' + pair.intronLen + ' nt): '
            + why + '.' + sugText + ' ' + SHAPIRO + ' ' + ANDERSON + ' ' + LIMIT,
          line,
          { suggestion: suggestion, pair: pair, effect: effect.kind },
        ));
      } else {
        out.push(diagnostic(
          'W-RNA',
          'warning',
          'W-RNA: pareja críptica donante–aceptor en el ' + where + ' (donante '
            + pair.donor + ' en ' + (pair.donorAt + 1) + ', aceptor ' + pair.acceptor
            + ' en ' + (pair.acceptorAt + 1) + ', intrón ' + pair.intronLen
            + ' nt): deleción interna en marco (' + effect.excised + ' nt).'
            + sugText + ' ' + SHAPIRO + ' ' + ANDERSON + ' ' + LIMIT,
          line,
          { suggestion: suggestion, pair: pair, effect: effect.kind },
        ));
      }
    });

    const pasSeq = (utr5 || '') + cds;
    const pasHits = findPas(pasSeq, yeast, terminalFrom != null ? Math.max(0, terminalFrom - (frame > 0 && !design.utr5 ? 0 : 0)) : null);
    pasHits.forEach(function (hit) {
      if (hit.at >= cds.length + (utr5 ? utr5.length : 0) - 3 && terminalFrom != null) return;
      if (hit.dse) {
        out.push(diagnostic(
          'E-RNA',
          'error',
          'E-RNA: señal de poliadenilación interna ' + hit.hexamer + ' en la posición '
            + (hit.at + 1) + ' del ' + where + ' con un elemento GU/U-rico aguas abajo. '
            + TIAN + ' ' + PROUDFOOT + ' ' + LIMIT,
          line,
        ));
      } else {
        out.push(diagnostic(
          'W-RNA',
          'warning',
          'W-RNA: hexámero de poliadenilación ' + hit.hexamer + ' aislado en la posición '
            + (hit.at + 1) + ' del ' + where + ', sin elemento GU/U-rico aguas abajo. '
            + TIAN + ' ' + PROUDFOOT + ' ' + LIMIT,
          line,
        ));
      }
    });

    if (utr5 || frame != null) {
      const u = findUorfs(utr5, cds);
      if (u.mainKozak === 'weak') {
        out.push(diagnostic(
          'W-RNA',
          'warning',
          'W-RNA: el ATG principal del ' + where + ' tiene contexto Kozak débil (ni purina en −3 ni G en +4). '
            + KOZAK86 + ' ' + KOZAK87 + ' ' + LIMIT,
          line,
        ));
      }
      u.hits.forEach(function (hit) {
        if (hit.overlaps && hit.outOfFrame && (hit.kozak === 'strong' || hit.kozak === 'moderate')) {
          out.push(diagnostic(
            'W-RNA',
            'warning',
            'W-RNA: uORF solapante fuera de marco en la 5\'UTR del ' + where
              + ' (ATG en ' + (hit.at + 1) + ', Kozak ' + hit.kozak + '). '
              + CALVO + ' ' + KOZAK86 + ' ' + LIMIT,
            line,
          ));
        } else if (hit.short || hit.kozak === 'weak') {
          out.push(diagnostic(
            'I-RNA',
            'info',
            'I-RNA: uORF corto o de Kozak débil en la 5\'UTR del ' + where
              + ' (ATG en ' + (hit.at + 1) + '). ' + CALVO + ' ' + LIMIT,
            line,
          ));
        } else {
          out.push(diagnostic(
            'W-RNA',
            'warning',
            'W-RNA: uORF en la 5\'UTR del ' + where + ' (ATG en ' + (hit.at + 1)
              + ', Kozak ' + hit.kozak + '). ' + CALVO + ' ' + LIMIT,
            line,
          ));
        }
      });
    }

    const serious = out.filter(function (item) { return item.severity !== 'info'; });
    if (!serious.length) {
      out.push(diagnostic(
        'I-RNA',
        'info',
        'I-RNA: el ' + where + ' no muestra un empalme críptico emparejado, una PAS interna de riesgo ni un Kozak principal débil. '
          + LIMIT + ' ' + ANDERSON + ' ' + SHAPIRO + ' ' + TIAN + ' ' + KOZAK86,
        line,
      ));
    }
    return out;
  }

  function evaluateSource(text) {
    const parsed = parseSource(text);
    if (parsed.activation.status !== 'EXECUTED') {
      return { designs: [], diagnostics: [], activation: parsed.activation.status };
    }
    const diagnostics = [];
    parsed.designs.forEach(function (design) {
      problemsOf(design).forEach(function (item) { diagnostics.push(item); });
    });
    return { designs: parsed.designs, diagnostics: diagnostics, activation: 'EXECUTED' };
  }

  function hasDeclaredTranscriptFidelity(text) {
    return activationOf(text).status === 'EXECUTED';
  }

  function coverageStatus(text) {
    return activationOf(text).status;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredTranscriptFidelity: hasDeclaredTranscriptFidelity,
    coverageStatus: coverageStatus,
    activationOf: activationOf,
    hostClass: hostClass,
    scanCryptic: scanCryptic,
    isStrongDonor: isStrongDonor,
    isStrongAcceptor: isStrongAcceptor,
    suggestSynonymous: suggestSynonymous,
    kozakClass: kozakClass,
    FIELD_KEYS: FIELD_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
    MIN_INTRON: MIN_INTRON,
    MAX_INTRON: MAX_INTRON,
    ANDERSON: ANDERSON,
    SHAPIRO: SHAPIRO,
    PROUDFOOT: PROUDFOOT,
    TIAN: TIAN,
    KOZAK86: KOZAK86,
    KOZAK87: KOZAK87,
    CALVO: CALVO,
  };
});
