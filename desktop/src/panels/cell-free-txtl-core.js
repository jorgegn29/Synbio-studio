/* Auditoría local de expresión libre de células (TX-TL / cell-free)
   para extractos E. coli S30 (myTXTL, S30, NEBExpress, extract),
   sistemas reconstituidos (PURE, PURExpress) y extractos eucariotas
   (wheat_germ, RRL, HeLa). Un molde lineal sin protección se degrada
   por RecBCD en S30; PURE no tiene RecBCD. Los flancos cortos dejan
   que la exonucleasa alcance el promotor. PURE solo trae T7 RNAP;
   S30 endógeno usa σ70. Un plásmido T7 sin terminador transcribe
   en círculo y agota los NTP. El lote batch se satura por encima
   de 20 nM o de 4 casetes, y más de 8 h agota energía y baja el
   pH. El DTT del tampón estándar impide los puentes disulfuro.
   Este módulo audita el bloque tx_tl, txtl, cell_free o cellfree.
   No reescribe secuencias.

   Los campos se leen solo dentro de esos bloques, con nombre o
   sin él:
   - sistema: `system:`, `extract:`, `kit:`, `platform:`
   - molde: `template:`, `topology:`, `dna_form:`, `form:`
   - secuencia: `sequence:`, `dna:`, o `template:` si es ADN
   - protección: `protection:`, `protect:`, `inhibitor:`, `gams:`,
     `chi6:`, `chi:`
   - flanco: `flank:`, `flank_bp:`
   - promotor: `promoter:`, `promoters:`
   - polimerasa: `polymerase:`, `rnap:`, `t7_rnap:`, `supplement:`
   - terminador: `terminator:`, `terminators:`, `readthrough:`
   - carga: `template_nm:`, `dna_nm:`, `conc_nm:`, `concentration:`,
     `genes:`, `cassettes:`
   - formato: `format:`, `mode:`, `reaction:`, `duration:`, `time:`
   - temperatura: `temp:`, `temperature:`
   - redox: `disulfides:`, `bonds:`, `additives:`, `iam:`,
     `iodoacetamide:`, `gssg:`, `glutathione:`, `dsbc:`,
     `disulfide_enhancer:`
   Una línea suelta, un `gene`, un `circuit` o un
   `sequence nombre = "..."` de archivo no abren la regla. Los
   comentarios se anulan primero. La llave `{` puede ir en la
   línea siguiente, con una línea en blanco o un comentario de
   línea o de bloque entre el encabezado y la llave. Un valor
   puede ir entre comillas o desnudo, con prefijo `dna:` o `rna:`,
   o puede nombrar un `sequence nombre = "..."` del mismo archivo.
   El catálogo se resuelve PRIMERO; después, un valor vacío o solo
   con separadores (`"+"`, `","`, `"|"`, espacios) no abre la
   regla. Hace falta al menos un sistema, un molde, una secuencia,
   un promotor, una protección, un flanco, una polimerasa, un
   terminador, una concentración, un recuento de genes, una
   duración, un formato, una temperatura o un dato redox con
   contenido. Los nombres se pliegan con normalize('NFD') para
   aceptar `lineal`, `circular`, `plásmido`, `diálisis`,
   `germen de trigo` y `lote`. El clasificador usa tokens y
   regex, nunca igualdad exacta de la cadena entera. Los valores
   de varias palabras (`system: E. coli S30 myTXTL`,
   `protection: GamS + Chi6`, `additives: IAM, GSSG/GSH, DsbC`)
   no se truncan: el corte de un valor desnudo se ancla en
   `^[ \t]+(?:<claves>)\s*[:=]`. `,` y `|` parten listas.

   Umbrales que este archivo declara, comparando el valor
   REDONDEADO:
   - RecBCD: molde lineal / pcr / gblock en S30 (o sistema por
     defecto) sin protección declarada (`gams`, `chi6`, `chi`,
     `recbcd_inhibitor`, `ku`, `circular`) y sin ≥ 3 sitios Chi
     (`GCTGGTGG` o `CCACCAGC`) en la secuencia. PURE / PURExpress
     no dispara este aviso: el sistema reconstituido no tiene
     RecBCD.
   - flanco: < 150 pb en S30 lineal; < 50 pb incluso con Chi6 /
     GamS. 150 y 50 no cruzan el corte.
   - carga: concentración > 20 nM en batch, o > 4 genes/casetes
     en un tubo batch. 20 nM y 4 no cruzan el corte.
   - batch: duración > 8 h sin diálisis / cecf / continuous.
     8 h no cruza el corte.
   - temperatura: S30 / PURE fuera de 22–37 °C; germen de trigo
     > 30 °C. 22, 37 y 30 no cruzan el corte.
   - redox: `disulfides: true` o `bonds:` ≥ 1 sin IAM /
     iodoacetamida, GSSG / glutatión ni DsbC (o en PURE sin
     disulfide_enhancer / DsbC).

   Literatura primaria:
   - Shimizu Y, Inoue A, Tomari Y, Suzuki T, Yokogawa T,
     Nishikawa K, Ueda T. 2001. Nat. Biotechnol. 19(8):751-755.
     doi:10.1038/90802. El sistema PURE reconstituye la
     traducción con componentes purificados y transcribe con
     T7 RNAP, no con σ70.
   - Kim DM, Swartz JR. 2004. Biotechnol. Bioeng. 85(2):122-129.
     doi:10.1002/bit.10865. El extracto reductor impide los
     puentes; IAM, glutatión y DsbC permiten uroquinasa activa.
   - Shin J, Noireaux V. 2012. ACS Synth. Biol. 1(1):29-41.
     doi:10.1021/sb200016s. Caja TX-TL de E. coli; un molde
     circular T7 sin terminador transcribe de continuo y agota
     los NTP. La diálisis alarga la reacción frente al lote.
   - Sun ZZ, Hayes CA, Shin J, Caschera F, Murray RM, Noireaux V.
     2013. J. Vis. Exp. (79):e50762. doi:10.3791/50762.
     Protocolo TX-TL de E. coli, lote y condiciones de reacción.
   - Sun ZZ, Yeung E, Hayes CA, Noireaux V, Murray RM. 2014.
     ACS Synth. Biol. 3(6):387-397. doi:10.1021/sb400131a.
     El ADN lineal se protege con GamS; los flancos cortos
     dejan que la exonucleasa alcance el promotor.
   - Siegal-Gaskins D, Tuza ZA, Kim J, Noireaux V, Murray RM.
     2014. ACS Synth. Biol. 3(6):416-425. doi:10.1021/sb400203p.
     La carga de genes y la concentración de molde saturan
     ribosomas y bajan el rendimiento.
   - Garamella J, Marshall R, Rustad M, Noireaux V. 2016.
     ACS Synth. Biol. 5(4):344-355. doi:10.1021/acssynbio.5b00296.
     myTXTL: extracto E. coli, > 2 mg/ml en batch y más en
     modo semicontinuo; la maquinaria se satura.
   - Marshall R, Maxwell CS, Collins SP, Beisel CL, Noireaux V.
     2017. Biotechnol. Bioeng. 114(9):2137-2141.
     doi:10.1002/bit.26333. Sitios χ cortos estabilizan el ADN
     lineal en TX-TL de E. coli.

   Heurísticas que este archivo declara:
   - Si no se nombra sistema, se asume extracto S30 de E. coli.
   - ≥ 3 sitios Chi (`GCTGGTGG` / `CCACCAGC`) cuentan como
     protección aunque no se declare GamS / Chi6.
   - 150 pb / 50 pb de flanco, 20 nM, 4 casetes, 8 h, 22–37 °C
     y 30 °C en germen de trigo son cortes de este archivo
     sobre rangos publicados; no son un umbral único de un
     lote concreto.
   - No modela cinética ODE de transcripción / traducción ni
     lotes concretos de extracto.

   Diagnósticos:
   - W-TXTL-RECBCD: molde lineal en S30 sin protección ni ≥ 3 Chi.
   - W-TXTL-FLANK: flanco lineal demasiado corto.
   - W-TXTL-RNAP: polimerasa incompatible con el promotor.
   - W-TXTL-TERM: plásmido T7 sin terminador.
   - W-TXTL-LOAD: concentración o número de casetes excesivo.
   - W-TXTL-BATCH: lote batch de más de 8 h.
   - W-TXTL-TEMP: temperatura fuera de la ventana útil.
   - W-TXTL-REDOX: puentes disulfuro en extracto reductor.
   - W-TXTL-CHARS: carácter fuera del alfabeto nucleotídico.
   - I-TXTL: resumen cuando la reacción TX-TL es consistente.

   Cada corte numérico compara el valor REDONDEADO con el umbral
   (`if (rounded > LIMITE)` o `if (rounded < LIMITE)`).

   Límites: no modela cinética ODE de transcripción/traducción
   ni lotes concretos de extracto; umbrales basados en rangos
   publicados de S30/PURE/wheat germ; sin red. No reescribe
   la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioCellFreeTxTl = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CHI_MIN = 3;
  const FLANK_S30 = 150;
  const FLANK_PROTECTED = 50;
  const LOAD_NM = 20;
  const LOAD_GENES = 4;
  const BATCH_HOURS = 8;
  const TEMP_MIN = 22;
  const TEMP_MAX = 37;
  const WHEAT_MAX = 30;

  const SHIMIZU = 'Shimizu Y, Inoue A, Tomari Y, Suzuki T, Yokogawa T, Nishikawa K, Ueda T. 2001. Nat. Biotechnol. 19(8):751-755. doi:10.1038/90802: PURE reconstituye la traducción con componentes purificados y transcribe con T7 RNAP.';
  const KIM = 'Kim DM, Swartz JR. 2004. Biotechnol. Bioeng. 85(2):122-129. doi:10.1002/bit.10865: el extracto reductor impide los puentes; IAM, glutatión y DsbC permiten proteína con disulfuros.';
  const SHIN = 'Shin J, Noireaux V. 2012. ACS Synth. Biol. 1(1):29-41. doi:10.1021/sb200016s: un molde circular T7 sin terminador transcribe de continuo y agota los NTP; la diálisis alarga la reacción.';
  const SUN2013 = 'Sun ZZ, Hayes CA, Shin J, Caschera F, Murray RM, Noireaux V. 2013. J. Vis. Exp. (79):e50762. doi:10.3791/50762: protocolo TX-TL de E. coli, lote y condiciones de reacción.';
  const SUN2014 = 'Sun ZZ, Yeung E, Hayes CA, Noireaux V, Murray RM. 2014. ACS Synth. Biol. 3(6):387-397. doi:10.1021/sb400131a: GamS protege el ADN lineal; un flanco corto deja que la exonucleasa alcance el promotor.';
  const SIEGAL = 'Siegal-Gaskins D, Tuza ZA, Kim J, Noireaux V, Murray RM. 2014. ACS Synth. Biol. 3(6):416-425. doi:10.1021/sb400203p: la concentración de molde y los genes simultáneos saturan ribosomas y bajan el rendimiento.';
  const GARAMELLA = 'Garamella J, Marshall R, Rustad M, Noireaux V. 2016. ACS Synth. Biol. 5(4):344-355. doi:10.1021/acssynbio.5b00296: myTXTL rinde más de 2 mg/ml en batch; la maquinaria se satura al cargar el tubo.';
  const MARSHALL = 'Marshall R, Maxwell CS, Collins SP, Beisel CL, Noireaux V. 2017. Biotechnol. Bioeng. 114(9):2137-2141. doi:10.1002/bit.26333: sitios χ cortos estabilizan el ADN lineal en TX-TL de E. coli.';
  const LIMIT = 'No modela cinética ODE de transcripción/traducción ni lotes concretos de extracto; umbrales basados en rangos publicados de S30/PURE/wheat germ. Sin red. No reescribe la secuencia.';

  const CITE = {
    shimizu: SHIMIZU,
    kim: KIM,
    shin: SHIN,
    sun2013: SUN2013,
    sun2014: SUN2014,
    siegal: SIEGAL,
    garamella: GARAMELLA,
    marshall: MARSHALL,
    limit: LIMIT,
  };

  const SYSTEM_KEYS = { system: true, extract: true, kit: true, platform: true };
  const TEMPLATE_KEYS = { template: true, topology: true, dna_form: true, form: true };
  const SEQ_KEYS = { sequence: true, dna: true, template: true };
  const PROTECT_KEYS = {
    protection: true, protect: true, inhibitor: true,
    gams: true, chi6: true, chi: true,
  };
  const FLANK_KEYS = { flank: true, flank_bp: true };
  const PROMOTER_KEYS = { promoter: true, promoters: true };
  const RNAP_KEYS = { polymerase: true, rnap: true, t7_rnap: true, supplement: true };
  const TERM_KEYS = { terminator: true, terminators: true, readthrough: true };
  const CONC_KEYS = { template_nm: true, dna_nm: true, conc_nm: true, concentration: true };
  const GENE_KEYS = { genes: true, cassettes: true };
  const TIME_KEYS = { duration: true, time: true };
  const FORMAT_KEYS = { format: true, mode: true, reaction: true };
  const TEMP_KEYS = { temp: true, temperature: true };
  const DISULFIDE_KEYS = { disulfides: true, bonds: true };
  const ADDITIVE_KEYS = {
    additives: true, redox: true, iam: true, iodoacetamide: true,
    gssg: true, glutathione: true, dsbc: true, disulfide_enhancer: true,
  };

  const FIELD_KEYS = {
    system: true, extract: true, kit: true, platform: true,
    template: true, topology: true, dna_form: true, form: true,
    sequence: true, dna: true,
    protection: true, protect: true, inhibitor: true,
    gams: true, chi6: true, chi: true,
    flank: true, flank_bp: true,
    promoter: true, promoters: true,
    polymerase: true, rnap: true, t7_rnap: true, supplement: true,
    terminator: true, terminators: true, readthrough: true,
    template_nm: true, dna_nm: true, conc_nm: true, concentration: true,
    genes: true, cassettes: true,
    duration: true, time: true,
    format: true, mode: true, reaction: true,
    temp: true, temperature: true,
    disulfides: true, bonds: true,
    additives: true, redox: true, iam: true, iodoacetamide: true,
    gssg: true, glutathione: true, dsbc: true, disulfide_enhancer: true,
    host: true, strain: true,
  };

  const OPEN_KEYS = {
    system: true, extract: true, kit: true, platform: true,
    template: true, topology: true, dna_form: true, form: true,
    sequence: true, dna: true,
    protection: true, protect: true, inhibitor: true,
    gams: true, chi6: true, chi: true,
    flank: true, flank_bp: true,
    promoter: true, promoters: true,
    polymerase: true, rnap: true, t7_rnap: true, supplement: true,
    terminator: true, terminators: true, readthrough: true,
    template_nm: true, dna_nm: true, conc_nm: true, concentration: true,
    genes: true, cassettes: true,
    duration: true, time: true,
    format: true, mode: true, reaction: true,
    temp: true, temperature: true,
    disulfides: true, bonds: true,
    additives: true, redox: true, iam: true, iodoacetamide: true,
    gssg: true, glutathione: true, dsbc: true, disulfide_enhancer: true,
  };

  const CHI_FWD = 'GCTGGTGG';
  const CHI_REV = 'CCACCAGC';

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

  function truthy(token) {
    return /^(true|yes|si|on|1)$/i.test(foldHost(token));
  }

  function falsy(token) {
    return /^(false|no|none|ninguno|off|0)$/i.test(foldHost(token));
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

  function parseDurationHours(raw) {
    const token = blobOf(raw);
    if (!token) return null;
    const n = parseNumber(raw);
    if (n == null) return null;
    if (/\b(min|mins|minute|minutes|minuto|minutos)\b/.test(token)) return n / 60;
    return n;
  }

  function parseCount(raw) {
    const token = cleanToken(raw);
    if (!declaredContent(token) && !/^[0-9]/.test(token)) return null;
    const n = parseNumber(token);
    if (n != null && /^[<>]=?\s*[0-9]/.test(foldHost(token))) return n;
    if (n != null && /^[0-9]+(?:\.[0-9]+)?$/.test(foldHost(token).replace(/\s+/g, ''))) return n;
    const parts = splitList(token);
    if (parts.length) return parts.length;
    return n;
  }

  function splitList(raw) {
    return String(raw || '')
      .split(/[,;|+]+/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return declaredContent(part); });
  }

  function looksLikeDna(raw, catalog) {
    const token = cleanToken(raw);
    const named = lookupSequence(token, catalog);
    const source = named != null ? named : token;
    const stripped = stripPrefix(source);
    if (!declaredContent(stripped.body)) return false;
    const compact = compactSeq(stripped.body);
    if (compact.length < 8) return false;
    const letters = compact.replace(/[^A-Z]/g, '');
    if (!letters.length) return false;
    const dna = letters.replace(/[^ACGTU]/g, '');
    return dna.length / letters.length >= 0.8;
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

  function countChi(dna) {
    const src = String(dna || '').toUpperCase();
    let n = 0;
    let i = 0;
    while (i <= src.length - 8) {
      const mer = src.slice(i, i + 8);
      if (mer === CHI_FWD || mer === CHI_REV) {
        n += 1;
        i += 8;
      } else {
        i += 1;
      }
    }
    return n;
  }

  function systemClass(token) {
    const t = blobOf(token);
    if (!t) return { kind: 's30', pure: false, s30: true, eukaryotic: false, wheat: false, t7Extract: false, token: '' };
    if (/\b(purexpress|pure express|pure)\b/.test(t)) {
      return { kind: 'pure', pure: true, s30: false, eukaryotic: false, wheat: false, t7Extract: true, token: t };
    }
    if (/\b(wheat germ|wheatgerm|wheat|germen de trigo|germen)\b/.test(t)) {
      return { kind: 'wheat_germ', pure: false, s30: false, eukaryotic: true, wheat: true, t7Extract: false, token: t };
    }
    if (/\b(rrl|reticulocyte|reticulocito|hela)\b/.test(t)) {
      return { kind: /\bhela\b/.test(t) ? 'hela' : 'rrl', pure: false, s30: false, eukaryotic: true, wheat: false, t7Extract: false, token: t };
    }
    const t7Extract = /\b(bl21 de3|bl21de3|de3)\b/.test(t);
    if (/\b(s30|mytxtl|my txtl|nebexpress|neb express|ecoli extract|e coli extract|extracto|extract)\b/.test(t) || t7Extract) {
      return { kind: 's30', pure: false, s30: true, eukaryotic: false, wheat: false, t7Extract: t7Extract, token: t };
    }
    return { kind: 's30', pure: false, s30: true, eukaryotic: false, wheat: false, t7Extract: t7Extract, token: t };
  }

  function topologyOf(token) {
    const t = blobOf(token);
    if (!t) return '';
    if (/\b(linear|lineal|pcr|gblock|g block)\b/.test(t)) return 'linear';
    if (/\b(circular|plasmid|plasmido)\b/.test(t)) return 'circular';
    return '';
  }

  function formatOf(token) {
    const t = blobOf(token);
    if (!t) return 'batch';
    if (/\b(dialysis|dialisis|cecf|continuous|continuo|semicontinuous|semicontinuo)\b/.test(t)) return 'cecf';
    if (/\b(batch|lote)\b/.test(t)) return 'batch';
    return 'batch';
  }

  function promoterClass(token) {
    const t = blobOf(token);
    if (!t) return '';
    if (/\b(t7|pt7|sp6|psp6|t3|pt3)\b/.test(t)) return 'phage';
    if (/\b(p70a|j23100|j23101|j23102|j23106|j23119|lac|plac|tac|ptac|trc|ptrc|sigma70|sigma 70)\b/.test(t)) return 'sigma70';
    if (/σ70/.test(String(token || ''))) return 'sigma70';
    return '';
  }

  function hasGamsOrChi6(design) {
    const blob = blobOf([design.protection, design.gams, design.chi6, design.chi].join(' '));
    if (truthy(design.gams) || truthy(design.chi6)) return true;
    return /\b(gams|gam s|chi6|chi 6)\b/.test(blob);
  }

  function hasProtection(design) {
    if (hasGamsOrChi6(design)) return true;
    if (truthy(design.chi) || truthy(design.protection)) return true;
    const blob = blobOf([design.protection, design.inhibitor, design.chi].join(' '));
    if (/\b(chi|recbcd inhibitor|recbd inhibitor|ku|circular)\b/.test(blob)) return true;
    if (design.sequence && countChi(design.sequence.dna || design.sequence.compact) >= CHI_MIN) return true;
    return false;
  }

  function hasT7Polymerase(design, sys) {
    if (sys.pure || sys.t7Extract) return true;
    if (truthy(design.t7Rnap)) return true;
    const blob = blobOf([design.polymerase, design.supplement, design.t7Rnap, design.system].join(' '));
    return /\b(t7|t7 rnap|t7rnap|polymerase t7)\b/.test(blob);
  }

  function terminatorMissing(design) {
    if (design.readthrough && (truthy(design.readthrough) || /\b(readthrough|read through|sin terminador)\b/.test(blobOf(design.readthrough)))) {
      if (!design.terminator || falsy(design.terminator)) return true;
    }
    if (!design.terminatorDeclared) return false;
    return falsy(design.terminator) || !declaredContent(design.terminator);
  }

  function additiveBlob(design) {
    return blobOf([
      design.additives, design.iam, design.gssg, design.dsbc,
      design.disulfideEnhancer, design.system,
    ].join(' '));
  }

  function hasStandardRedox(design) {
    const blob = additiveBlob(design);
    return /\b(iam|iodoacetamide|iodoacetamida|gssg|gsh|glutathione|glutation|dsbc|dsb c)\b/.test(blob)
      || truthy(design.iam) || truthy(design.gssg) || truthy(design.dsbc);
  }

  function hasPureRedox(design) {
    const blob = additiveBlob(design);
    return /\b(dsbc|dsb c|disulfide enhancer|disulfide_enhancer)\b/.test(blob)
      || truthy(design.dsbc) || truthy(design.disulfideEnhancer);
  }

  function wantsDisulfides(design) {
    if (design.disulfidesDeclared && (truthy(design.disulfides) || /\b(true|yes|si)\b/.test(blobOf(design.disulfides)))) {
      return true;
    }
    if (design.bonds != null && Math.round(design.bonds) >= 1) return true;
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

  function parseSource(text) {
    const source = uncomment(text);
    const catalog = catalogOf(source);
    const designs = [];
    const open = /^\s*(cell_free|cellfree|tx_tl|txtl)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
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
        system: '',
        topology: '',
        sequence: null,
        protection: '',
        inhibitor: '',
        gams: '',
        chi6: '',
        chi: '',
        flankBp: null,
        promoter: '',
        polymerase: '',
        supplement: '',
        t7Rnap: '',
        terminator: '',
        terminatorDeclared: false,
        readthrough: '',
        concNm: null,
        genes: null,
        durationH: null,
        format: '',
        temp: null,
        disulfides: '',
        disulfidesDeclared: false,
        bonds: null,
        additives: '',
        iam: '',
        gssg: '',
        dsbc: '',
        disulfideEnhancer: '',
      };
      let opened = false;
      fields.forEach(function (field) {
        if (SYSTEM_KEYS[field.key] && !design.system) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.system = token;
          opened = true;
          return;
        }
        if (TEMPLATE_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          const named = lookupSequence(token, catalog);
          if (named != null || looksLikeDna(field.raw, catalog) || field.key === 'sequence' || field.key === 'dna') {
            const resolved = resolveSeq(field.raw, catalog);
            if (resolved.empty) return;
            if (!design.sequence) design.sequence = resolved;
            opened = true;
            return;
          }
          if (!declaredContent(token)) return;
          const topo = topologyOf(token);
          if (topo && !design.topology) design.topology = topo;
          else if (!design.topology) design.topology = blobOf(token);
          opened = true;
          return;
        }
        if (SEQ_KEYS[field.key]) {
          const resolved = resolveSeq(field.raw, catalog);
          if (resolved.empty) return;
          if (!design.sequence) design.sequence = resolved;
          opened = true;
          return;
        }
        if (PROTECT_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token) && !truthy(token)) return;
          if (field.key === 'gams' && !design.gams) design.gams = token || 'true';
          else if (field.key === 'chi6' && !design.chi6) design.chi6 = token || 'true';
          else if (field.key === 'chi' && !design.chi) design.chi = token || 'true';
          else if (field.key === 'inhibitor' && !design.inhibitor) design.inhibitor = token;
          else if (!design.protection) design.protection = token || field.key;
          opened = true;
          return;
        }
        if (FLANK_KEYS[field.key] && design.flankBp == null) {
          const n = parseNumber(field.raw);
          if (n == null) return;
          design.flankBp = n;
          opened = true;
          return;
        }
        if (PROMOTER_KEYS[field.key] && !design.promoter) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.promoter = token;
          opened = true;
          return;
        }
        if (RNAP_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token) && !truthy(token)) return;
          if (field.key === 't7_rnap' && !design.t7Rnap) design.t7Rnap = token || 'true';
          else if (field.key === 'supplement' && !design.supplement) design.supplement = token;
          else if (!design.polymerase) design.polymerase = token;
          opened = true;
          return;
        }
        if (TERM_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          if (field.key === 'readthrough') {
            if (!declaredContent(token) && !truthy(token)) return;
            design.readthrough = token || 'true';
            opened = true;
            return;
          }
          design.terminatorDeclared = true;
          design.terminator = token;
          if (declaredContent(token) || falsy(token)) opened = true;
          return;
        }
        if (CONC_KEYS[field.key] && design.concNm == null) {
          const n = parseNumber(field.raw);
          if (n == null) return;
          design.concNm = n;
          opened = true;
          return;
        }
        if (GENE_KEYS[field.key] && design.genes == null) {
          const n = parseCount(field.raw);
          if (n == null) return;
          design.genes = n;
          opened = true;
          return;
        }
        if (TIME_KEYS[field.key] && design.durationH == null) {
          const n = parseDurationHours(field.raw);
          if (n == null) return;
          design.durationH = n;
          opened = true;
          return;
        }
        if (FORMAT_KEYS[field.key] && !design.format) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token)) return;
          design.format = token;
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
        if (DISULFIDE_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          if (field.key === 'bonds') {
            const n = parseNumber(token);
            if (n == null && !declaredContent(token)) return;
            if (n != null) design.bonds = n;
            opened = true;
            return;
          }
          if (!declaredContent(token) && !truthy(token) && !falsy(token)) return;
          design.disulfides = token;
          design.disulfidesDeclared = true;
          opened = true;
          return;
        }
        if (ADDITIVE_KEYS[field.key]) {
          const token = cleanToken(field.raw);
          if (!declaredContent(token) && !truthy(token)) return;
          if (field.key === 'iam' || field.key === 'iodoacetamide') design.iam = token || 'true';
          else if (field.key === 'gssg' || field.key === 'glutathione') design.gssg = token || 'true';
          else if (field.key === 'dsbc') design.dsbc = token || 'true';
          else if (field.key === 'disulfide_enhancer') design.disulfideEnhancer = token || 'true';
          else design.additives = design.additives ? design.additives + ' ' + token : token;
          opened = true;
        }
      });
      if (!design.topology && design.sequence && !design.sequence.empty) {
        /* sequence alone does not imply linear */
      }
      design.systemInfo = systemClass(design.system);
      design.formatKind = formatOf(design.format);
      if (!opened) continue;
      designs.push(design);
    }
    return { designs: designs, source: source };
  }

  function problemsOf(design) {
    const out = [];
    const line = design.line;
    const sys = design.systemInfo || systemClass(design.system);
    const seq = design.sequence;
    const linear = design.topology === 'linear';
    const circular = design.topology === 'circular';
    const batch = (design.formatKind || formatOf(design.format)) !== 'cecf';
    const phage = promoterClass(design.promoter) === 'phage';
    const sigma = promoterClass(design.promoter) === 'sigma70';
    const t7poly = hasT7Polymerase(design, sys);

    if (seq && seq.bad && seq.bad.length) {
      out.push(diagnostic(
        'W-TXTL-CHARS',
        'warning',
        'W-TXTL-CHARS: una secuencia del ' + designWhere(design) + ' trae caracteres fuera del alfabeto ('
          + seq.bad.join(', ') + '). ' + LIMIT,
        line,
      ));
    }

    if (linear && sys.s30 && !hasProtection(design)) {
      out.push(diagnostic(
        'W-TXTL-RECBCD',
        'warning',
        'W-TXTL-RECBCD: el molde lineal del ' + designWhere(design)
          + ' no declara protección (GamS, Chi6, χ, inhibidor RecBCD, Ku o circular) ni ≥ '
          + CHI_MIN + ' sitios Chi (GCTGGTGG / CCACCAGC). En extracto S30 RecBCD degrada el ADN lineal. '
          + MARSHALL + ' ' + SUN2014,
        line,
      ));
    }

    if (linear && sys.s30 && design.flankBp != null) {
      const flank = Math.round(design.flankBp);
      const protectedFlank = hasGamsOrChi6(design);
      const limit = protectedFlank ? FLANK_PROTECTED : FLANK_S30;
      if (flank < limit) {
        out.push(diagnostic(
          'W-TXTL-FLANK',
          'warning',
          'W-TXTL-FLANK: el flanco del ' + designWhere(design) + ' mide ' + flank
            + ' pb, por debajo de ' + limit + ' pb'
            + (protectedFlank ? ' incluso con Chi6 / GamS' : ' en extracto S30')
            + '. La exonucleasa puede llegar al promotor o al terminador. ' + SUN2014,
          line,
          { flank: flank, limit: limit },
        ));
      }
    }

    if (sys.pure && sigma) {
      out.push(diagnostic(
        'W-TXTL-RNAP',
        'warning',
        'W-TXTL-RNAP: el ' + designWhere(design)
          + ' usa PURE / PURExpress (solo T7 RNAP) con un promotor bacteriano σ70 («'
          + design.promoter + '»). ' + SHIMIZU,
        line,
      ));
    } else if (sys.s30 && phage && !t7poly) {
      out.push(diagnostic(
        'W-TXTL-RNAP',
        'warning',
        'W-TXTL-RNAP: el ' + designWhere(design)
          + ' usa extracto S30 / myTXTL (σ70 endógeno) con promotor '
          + design.promoter + ' y no declara t7_rnap: true, supplement: T7, polymerase: T7 ni extracto BL21(DE3). '
          + SHIN + ' ' + SUN2013,
        line,
      ));
    } else if (sys.eukaryotic && sigma) {
      out.push(diagnostic(
        'W-TXTL-RNAP',
        'warning',
        'W-TXTL-RNAP: el ' + designWhere(design)
          + ' usa extracto eucariota («' + (design.system || sys.kind)
          + '») con un promotor bacteriano σ70 («' + design.promoter + '»). ' + SHIMIZU,
        line,
      ));
    }

    if (circular && phage && (sys.pure || (sys.s30 && t7poly)) && terminatorMissing(design)) {
      out.push(diagnostic(
        'W-TXTL-TERM',
        'warning',
        'W-TXTL-TERM: el molde circular del ' + designWhere(design)
          + ' lleva promotor T7 y declara terminator: none / false o readthrough sin terminador. '
          + 'La transcripción circular continua agota los NTP en minutos. ' + SHIN,
        line,
      ));
    }

    if (batch && design.concNm != null && Math.round(design.concNm) > LOAD_NM) {
      out.push(diagnostic(
        'W-TXTL-LOAD',
        'warning',
        'W-TXTL-LOAD: la concentración de molde del ' + designWhere(design) + ' es '
          + Math.round(design.concNm) + ' nM, por encima de ' + LOAD_NM
          + ' nM en reacción batch. Ribosomas y polimerasa se saturan y cae el rendimiento. '
          + SIEGAL + ' ' + GARAMELLA,
        line,
        { conc: Math.round(design.concNm) },
      ));
    } else if (batch && design.genes != null && Math.round(design.genes) > LOAD_GENES) {
      out.push(diagnostic(
        'W-TXTL-LOAD',
        'warning',
        'W-TXTL-LOAD: el ' + designWhere(design) + ' declara ' + Math.round(design.genes)
          + ' genes/casetes simultáneos, por encima de ' + LOAD_GENES
          + ' en un solo tubo batch. ' + SIEGAL + ' ' + GARAMELLA,
        line,
        { genes: Math.round(design.genes) },
      ));
    }

    if (batch && design.durationH != null) {
      const hours = design.durationH;
      const minutes = Math.round(hours * 60);
      if (minutes > BATCH_HOURS * 60) {
        out.push(diagnostic(
          'W-TXTL-BATCH',
          'warning',
          'W-TXTL-BATCH: la duración del ' + designWhere(design) + ' supera '
            + BATCH_HOURS + ' h en formato batch. El lote agota energía, acumula fosfato y baja el pH. '
            + SHIN + ' ' + SUN2013,
          line,
          { hours: hours },
        ));
      }
    }

    if (design.temp != null) {
      const temp = Math.round(design.temp);
      if (sys.wheat && temp > WHEAT_MAX) {
        out.push(diagnostic(
          'W-TXTL-TEMP',
          'warning',
          'W-TXTL-TEMP: la temperatura del ' + designWhere(design) + ' es ' + temp
            + ' °C, por encima de ' + WHEAT_MAX + ' °C en germen de trigo (óptimo 25–26 °C). '
            + SUN2013,
          line,
          { temp: temp },
        ));
      } else if ((sys.s30 || sys.pure) && (temp > TEMP_MAX || temp < TEMP_MIN)) {
        out.push(diagnostic(
          'W-TXTL-TEMP',
          'warning',
          'W-TXTL-TEMP: la temperatura del ' + designWhere(design) + ' es ' + temp
            + ' °C, fuera de ' + TEMP_MIN + '–' + TEMP_MAX
            + ' °C en extracto S30 / PURE (óptimo típico 29–37 °C; > 37 °C desnaturaliza el extracto). '
            + SUN2013 + ' ' + GARAMELLA,
          line,
          { temp: temp },
        ));
      }
    }

    if (wantsDisulfides(design)) {
      const ok = sys.pure ? hasPureRedox(design) : hasStandardRedox(design);
      if (!ok) {
        out.push(diagnostic(
          'W-TXTL-REDOX',
          'warning',
          'W-TXTL-REDOX: el ' + designWhere(design)
            + ' declara puentes disulfuro en un extracto reductor estándar'
            + (sys.pure ? ' PURE sin disulfide_enhancer / DsbC' : ' sin IAM / iodoacetamida, GSSG / glutatión ni DsbC')
            + '. El DTT del tampón TX-TL impide los enlaces S–S. ' + KIM,
          line,
        ));
      }
    }

    const problems = out.filter(function (item) {
      return item.severity === 'warning' || item.severity === 'error';
    });
    if (!problems.length) {
      const chi = seq && !seq.empty ? countChi(seq.dna || seq.compact) : 0;
      out.push(diagnostic(
        'I-TXTL',
        'info',
        'I-TXTL: el ' + designWhere(design)
          + '. Sistema: ' + (sys.kind || 's30')
          + '. Molde: ' + (design.topology || 'no declarado')
          + '. Promotor: ' + (design.promoter || 'no declarado')
          + '. Formato: ' + (design.formatKind || 'batch')
          + (chi ? '. Sitios Chi: ' + chi : '')
          + '. Reacción TX-TL consistente. ' + LIMIT + ' '
          + SHIMIZU + ' ' + KIM + ' ' + SHIN + ' ' + SUN2013 + ' ' + SUN2014 + ' '
          + SIEGAL + ' ' + GARAMELLA + ' ' + MARSHALL,
        line,
        { system: sys.kind, topology: design.topology },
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

  function hasDeclaredTxTl(text) {
    return parseSource(text).designs.length > 0;
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredTxTl: hasDeclaredTxTl,
    systemClass: systemClass,
    topologyOf: topologyOf,
    formatOf: formatOf,
    promoterClass: promoterClass,
    countChi: countChi,
    resolveSeq: resolveSeq,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    SHIMIZU: SHIMIZU,
    KIM: KIM,
    SHIN: SHIN,
    SUN2013: SUN2013,
    SUN2014: SUN2014,
    SIEGAL: SIEGAL,
    GARAMELLA: GARAMELLA,
    MARSHALL: MARSHALL,
    LIMIT: LIMIT,
    CHI_MIN: CHI_MIN,
    FLANK_S30: FLANK_S30,
    FLANK_PROTECTED: FLANK_PROTECTED,
    LOAD_NM: LOAD_NM,
    LOAD_GENES: LOAD_GENES,
    BATCH_HOURS: BATCH_HOURS,
    TEMP_MIN: TEMP_MIN,
    TEMP_MAX: TEMP_MAX,
    WHEAT_MAX: WHEAT_MAX,
  };
});
