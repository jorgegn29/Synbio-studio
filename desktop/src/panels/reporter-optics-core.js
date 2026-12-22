/* Auditoría óptica local de un panel de reporteros fluorescentes.
   Dos proteínas coexpresadas se leen mal cuando sus picos de emisión
   caen demasiado cerca, cuando el filtro declarado no cubre el pico,
   cuando el medio o el chasis autofluorescen en la misma ventana,
   cuando una fusión junta un donador y un aceptor sin declarar FRET,
   o cuando el brillo, el oxígeno, la biliverdina o la oligomericidad
   no encajan con el ensayo. La regla 23 mira el reloj de maduración
   de un bloque readout. Este módulo audita el panel óptico. No
   reescribe secuencias.

   La regla abre si el archivo declara un bloque `optics`,
   `fluorescence_panel` o `panel`, o si hay al menos dos reporteros
   fluorescentes conocidos coexpresados. Un solo `gene: GFP`, un
   `import` o un JSON de catálogo no la abren. Los comentarios se
   anulan primero. La llave `{` puede ir en la línea siguiente.

   Campos del bloque:
   - reporteros: `reporters:`, `reporter:`, `fps:`, `proteins:`
   - filtros: `filters:`, `channels:`, `ex:`, `em:`
   - ensayo: `spectral_unmixing:`, `mode:`, `intent:`, `oxygen:`,
     `biliverdin:`, `ho1:`, `medium:` / `media:`, `host:` /
     `organism:` / `chassis:`
   Fuera del bloque se recogen reporteros conocidos declarados en
   `reporter`, `readout`, `gene` / `cds` y `fusion`, más el huésped
   y el medio del archivo.

   Literatura primaria:
   - Lambert TJ. 2019. Nat. Methods 16(4):277-278.
     doi:10.1038/s41592-019-0352-8. FPbase reúne λ_ex, λ_em, ε, QY,
     brillo, oligomericidad y cofactores de las proteínas
     fluorescentes. Esta tabla es un recorte curado de esas fichas,
     no una descarga del catálogo.
   - Oliinyk OS, Tokarchuk K, Verkhusha VV, Shcherbakova DM. 2026.
     Nat. Methods. doi:10.1038/s41592-026-03316-2. Las sondas NIR
     de bacteriofitocromo (miRFP670, iRFP713) usan biliverdina.
   - Hendrikson J, Keskküla ML, Räis GM, Kivisaar M, Teras R. 2025.
     ACS Synth. Biol. 14(12):4947-4966.
     doi:10.1021/acssynbio.5c00723. P. putida autofluoresce; el
     artículo elige SYFP2 y mScarlet-I3 frente a esa ventana y
     frente al LB.
   - Lu X, Pritko DJ, Abravanel ME, et al. 2025. ACS Synth. Biol.
     14(5):1533-1548. doi:10.1021/acssynbio.4c00807. Combinar
     proteínas fluorescentes exige separarlas en el espectro; el
     unmixing espectral es el recurso cuando las bandas se acercan.
   - Inckemann R, et al. 2025. Nat. Plants 11(11):2332-2349.
     doi:10.1038/s41477-025-02126-2. En el cloroplasto de
     Chlamydomonas, mVenus y mCerulean chocan con la
     autofluorescencia; mScarlet-I interfiere menos.

   Heurísticas que este archivo declara, porque esos artículos no
   imprimen cada entero como corte único de laboratorio:
   - Solape grave: |Δλ_em| ≤ 20 nm. 20 avisa como error. 21 ya no
     es colisión grave.
   - Sangrado moderado: 20 < |Δλ_em| ≤ 40 nm.
   - Autofluorescencia: el pico de excitación o de emisión del
     reportero queda a ≤ 30 nm del pico citado del medio o del
     chasis.
   - Brillo ratiométrico: razón de brillos redondeada > 5. 5 no
     avisa.
   - Ventana de filtro sin ancho: ±15 nm alrededor del centro.

   Diagnósticos:
   - E-OPT-SPECTRAL-OVERLAP: colisión grave entre coexpresados.
   - W-OPT-BLEEDTHROUGH: sangrado moderado que pide compensación.
   - E-OPT-FILTER-COLLISION: dos reporteros en la misma banda de
     emisión declarada.
   - W-OPT-EXCITATION-MISMATCH: un pico queda fuera de la ventana
     del filtro.
   - W-OPT-MEDIA-AUTOFL: el medio (LB, TB, 2xYT, YPD; flavinas
     ~450/525 nm) pisa al reportero.
   - W-OPT-CHASSIS-AUTOFL: pioverdina, clorofila, ficobiliproteínas
     o F420 pisan al reportero.
   - W-OPT-PARASITIC-FRET: donador→aceptor dentro de una fusión
     sin `intent: fret`.
   - W-OPT-BRIGHTNESS-GAP: desequilibrio de brillo > 5× en
     `mode: ratiometric`.
   - W-OPT-COFACTOR-REQ: sonda NIR en bacteria sin biliverdina
     ni ho1.
   - E-OPT-OXYGEN-REQ: FP dependiente de O₂ con `oxygen: anaerobic`.
   - I-OPT-OLIGOMER: FP no monomérica en una fusión.

   `spectral_unmixing: true` silencia el solape y el sangrado.
   Cada corte numérico compara el valor REDONDEADO con el umbral.

   Límites: tabla curada, sin espectros completos medidos en
   instrumento, sin validación en laboratorio húmedo, sin red.
   No reescribe la secuencia. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioReporterOptics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SEVERE_EM = 20;
  const BLEED_EM = 40;
  const AUTOFL_NM = 30;
  const BRIGHTNESS_GAP = 5;
  const FILTER_HALF = 15;

  const LAMBERT = 'Lambert TJ. 2019. Nat. Methods 16(4):277-278. doi:10.1038/s41592-019-0352-8: FPbase reúne λ_ex, λ_em, ε, QY, brillo, oligomericidad y cofactores; esta tabla es un recorte curado, no una descarga.';
  const OLIINYK = 'Oliinyk OS, Tokarchuk K, Verkhusha VV, Shcherbakova DM. 2026. Nat. Methods. doi:10.1038/s41592-026-03316-2: las sondas NIR de bacteriofitocromo usan biliverdina como cofactor.';
  const HENDRIKSON = 'Hendrikson J, Keskküla ML, Räis GM, Kivisaar M, Teras R. 2025. ACS Synth. Biol. 14(12):4947-4966. doi:10.1021/acssynbio.5c00723: P. putida autofluoresce; el artículo elige un par compatible con esa ventana y con el LB.';
  const LU = 'Lu X, Pritko DJ, Abravanel ME, et al. 2025. ACS Synth. Biol. 14(5):1533-1548. doi:10.1021/acssynbio.4c00807: un panel de proteínas fluorescentes exige separar las bandas; el unmixing espectral es el recurso cuando se acercan.';
  const INCKEMANN = 'Inckemann R, et al. 2025. Nat. Plants 11(11):2332-2349. doi:10.1038/s41477-025-02126-2: en el cloroplasto, mVenus y mCerulean chocan con la autofluorescencia y mScarlet-I interfiere menos.';
  const LIMIT = 'Tabla curada, sin espectros completos medidos en instrumento ni validación en laboratorio húmedo. Sin red. No reescribe la secuencia.';

  const CITE = {
    lambert: LAMBERT,
    oliinyk: OLIINYK,
    hendrikson: HENDRIKSON,
    lu: LU,
    inckemann: INCKEMANN,
    limit: LIMIT,
  };

  /* Recorte curado de FPbase (Lambert 2019). ε en M−1 cm−1. Brillo = ε·QY. */
  function fp(id, ex, em, epsilon, qy, oligomer, oxygen, cofactor, family) {
    return {
      id: id,
      ex: ex,
      em: em,
      epsilon: epsilon,
      qy: qy,
      brightness: Math.round(epsilon * qy),
      stokes: em - ex,
      oligomer: oligomer,
      oxygen: oxygen,
      cofactor: cofactor,
      family: family,
    };
  }

  const FPS = {
    sfgfp: fp('sfGFP', 485, 510, 83300, 0.65, 'monomer', true, '', 'gfp'),
    megfp: fp('mEGFP', 488, 507, 56000, 0.60, 'monomer', true, '', 'gfp'),
    egfp: fp('EGFP', 488, 507, 56000, 0.60, 'weak-dimer', true, '', 'gfp'),
    gfp: fp('GFP', 475, 509, 56000, 0.60, 'weak-dimer', true, '', 'gfp'),
    gfpmut3: fp('GFPmut3', 501, 511, 58000, 0.51, 'weak-dimer', true, '', 'gfp'),
    mneongreen: fp('mNeonGreen', 506, 517, 116000, 0.80, 'monomer', true, '', 'gfp'),
    mvenus: fp('mVenus', 515, 528, 92200, 0.57, 'monomer', true, '', 'yfp'),
    venus: fp('Venus', 515, 528, 92200, 0.57, 'weak-dimer', true, '', 'yfp'),
    syfp2: fp('SYFP2', 515, 527, 101000, 0.68, 'monomer', true, '', 'yfp'),
    eyfp: fp('EYFP', 514, 527, 83400, 0.61, 'weak-dimer', true, '', 'yfp'),
    yfp: fp('YFP', 514, 527, 83400, 0.61, 'weak-dimer', true, '', 'yfp'),
    mcherry: fp('mCherry', 587, 610, 72000, 0.22, 'monomer', true, '', 'rfp'),
    mscarlet: fp('mScarlet', 569, 594, 100000, 0.70, 'monomer', true, '', 'rfp'),
    mscarleti: fp('mScarlet-I', 569, 593, 104000, 0.54, 'monomer', true, '', 'rfp'),
    mscarleti3: fp('mScarlet-I3', 569, 592, 104000, 0.75, 'monomer', true, '', 'rfp'),
    mrfp1: fp('mRFP1', 584, 607, 50000, 0.25, 'monomer', true, '', 'rfp'),
    rfp: fp('RFP', 584, 607, 50000, 0.25, 'monomer', true, '', 'rfp'),
    mkate2: fp('mKate2', 588, 633, 62500, 0.40, 'monomer', true, '', 'rfp'),
    mtagbfp2: fp('mTagBFP2', 399, 454, 50600, 0.64, 'monomer', true, '', 'bfp'),
    tagbfp: fp('TagBFP', 402, 457, 52000, 0.63, 'monomer', true, '', 'bfp'),
    bfp: fp('BFP', 383, 445, 31000, 0.49, 'weak-dimer', true, '', 'bfp'),
    mcerulean: fp('mCerulean', 433, 475, 43000, 0.62, 'monomer', true, '', 'cfp'),
    mturquoise2: fp('mTurquoise2', 434, 474, 30000, 0.93, 'monomer', true, '', 'cfp'),
    cfp: fp('CFP', 433, 475, 32500, 0.40, 'weak-dimer', true, '', 'cfp'),
    dsred: fp('DsRed', 558, 583, 75000, 0.79, 'tetramer', true, '', 'rfp'),
    dtomato: fp('dTomato', 554, 581, 69000, 0.69, 'dimer', true, '', 'rfp'),
    tdtomato: fp('tdTomato', 554, 581, 138000, 0.69, 'tandem-dimer', true, '', 'rfp'),
    mirfp670: fp('miRFP670', 642, 670, 87400, 0.14, 'monomer', false, 'biliverdin', 'nir'),
    irfp713: fp('iRFP713', 690, 713, 105000, 0.059, 'dimer', false, 'biliverdin', 'nir'),
    mirfp703: fp('miRFP703', 674, 703, 90900, 0.086, 'monomer', false, 'biliverdin', 'nir'),
  };

  const ALIASES = {
    sfgfp: 'sfgfp',
    megfp: 'megfp',
    egfp: 'egfp',
    gfp: 'gfp',
    gfpmut3: 'gfpmut3',
    mneongreen: 'mneongreen',
    neongreen: 'mneongreen',
    mvenus: 'mvenus',
    venus: 'venus',
    syfp2: 'syfp2',
    eyfp: 'eyfp',
    yfp: 'yfp',
    mcherry: 'mcherry',
    mscarlet: 'mscarlet',
    mscarleti: 'mscarleti',
    mscarlet1: 'mscarleti',
    mscarleti3: 'mscarleti3',
    mrfp: 'mrfp1',
    mrfp1: 'mrfp1',
    rfp: 'rfp',
    mkate2: 'mkate2',
    mkate: 'mkate2',
    mtagbfp2: 'mtagbfp2',
    mtagbfp: 'mtagbfp2',
    tagbfp: 'tagbfp',
    bfp: 'bfp',
    mcerulean: 'mcerulean',
    cerulean: 'mcerulean',
    mturquoise2: 'mturquoise2',
    mturquoise: 'mturquoise2',
    cfp: 'cfp',
    dsred: 'dsred',
    dsred2: 'dsred',
    dtomato: 'dtomato',
    tdtomato: 'tdtomato',
    mirfp670: 'mirfp670',
    irfp713: 'irfp713',
    mirfp703: 'mirfp703',
    irfp: 'irfp713',
  };

  const BLOCK_RE = /^\s*(?:fluorescence_panel|optics|panel)(?:\s+[A-Za-z_][\w]*)?\s*\{/im;
  const FUSION_RE = /^\s*fusion(?:\s+[A-Za-z_][\w]*)?\s*\{/im;
  const READOUT_RE = /^\s*readout(?:\s+[A-Za-z_][\w]*)?\s*\{/im;

  const CHANNELS = {
    fitc: { ex: 488, em: 519, half: 15 },
    gfp: { ex: 488, em: 510, half: 15 },
    tritc: { ex: 550, em: 573, half: 15 },
    cy3: { ex: 550, em: 570, half: 15 },
    txred: { ex: 595, em: 615, half: 15 },
    mcherry: { ex: 587, em: 610, half: 15 },
    cy5: { ex: 650, em: 670, half: 15 },
    dapi: { ex: 358, em: 461, half: 20 },
  };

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

  function fold(token) {
    return String(token || '')
      .replace(/[αΑ]/g, 'a')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function canon(name) {
    return fold(name).toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function lookupFp(name) {
    const key = ALIASES[canon(name)];
    return key ? FPS[key] : null;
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

  function collectBlocks(source, re) {
    const blocks = [];
    const scan = new RegExp(re.source, re.flags.indexOf('g') >= 0 ? re.flags : re.flags + 'g');
    let match;
    while ((match = scan.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      blocks.push({
        head: match[0],
        body: source.slice(braceAt + 1, end - 1),
        line: lineOf(source, match.index),
        start: match.index,
        end: end,
      });
      scan.lastIndex = end;
    }
    return blocks;
  }

  const FIELD_KEYS = 'reporters|reporter|fps|proteins|fluorescent_proteins|filters|filter|channels|channel|ex|em|excitation|emission|spectral_unmixing|unmixing|mode|intent|oxygen|o2|atmosphere|biliverdin|bv|ho1|heme_oxygenase|cofactor|medium|media|growth_medium|host|organism|chassis|strain|part|domain|segment|cds|linker|tag';

  function fieldValue(body, keys) {
    const re = new RegExp('(?:^|[\\s{;,])(?:' + keys + ')\\s*[:=]\\s*', 'i');
    const match = re.exec(body);
    if (!match) return '';
    const rest = body.slice(match.index + match[0].length);
    const quoted = rest.match(/^(["'])([^"']*)\1/);
    if (quoted) return quoted[2].trim();
    const stop = new RegExp('\\s+(?:' + FIELD_KEYS + ')\\s*[:=]', 'i');
    const cut = stop.exec(rest);
    const bare = (cut ? rest.slice(0, cut.index) : rest).split(/[;\n}]/)[0];
    return bare ? bare.trim().replace(/[,;]+$/g, '') : '';
  }

  function truthy(raw) {
    const t = canon(raw);
    return t === 'true' || t === 'yes' || t === '1' || t === 'si' || t === 'on';
  }

  function tokensOf(raw) {
    return String(raw || '').match(/[A-Za-z][A-Za-z0-9*+-]*/g) || [];
  }

  function fpsIn(raw) {
    const found = [];
    const seen = {};
    tokensOf(raw).forEach(function (token) {
      const row = lookupFp(token);
      if (!row || seen[row.id]) return;
      seen[row.id] = 1;
      found.push(row);
    });
    return found;
  }

  function addFp(list, seen, row, line, origin) {
    if (!row) return;
    const key = row.id;
    if (seen[key]) return;
    seen[key] = 1;
    list.push({ row: row, line: line, origin: origin });
  }

  function collectDeclared(source) {
    const reporters = [];
    const seen = {};
    const lineRe = /^\s*(reporter|gene|cds)\s*:\s*(.+)$/gim;
    let match;
    while ((match = lineRe.exec(source))) {
      fpsIn(match[2]).forEach(function (row) {
        addFp(reporters, seen, row, lineOf(source, match.index), match[1].toLowerCase());
      });
    }
    const namedGene = /^\s*(?:gene|cds)\s+[A-Za-z_][\w]*\s*:\s*(.+)$/gim;
    while ((match = namedGene.exec(source))) {
      fpsIn(match[1]).forEach(function (row) {
        addFp(reporters, seen, row, lineOf(source, match.index), 'gene');
      });
    }
    collectBlocks(source, READOUT_RE).forEach(function (block) {
      const raw = fieldValue(block.body, 'reporter|reporters|fp') || block.body;
      fpsIn(raw).forEach(function (row) {
        addFp(reporters, seen, row, block.line, 'readout');
      });
    });
    collectBlocks(source, FUSION_RE).forEach(function (block) {
      fpsIn(block.body).forEach(function (row) {
        addFp(reporters, seen, row, block.line, 'fusion');
      });
    });
    collectBlocks(source, BLOCK_RE).forEach(function (block) {
      const raw = [
        fieldValue(block.body, 'reporters|reporter|fps|proteins|fluorescent_proteins'),
        block.body,
      ].join(' ');
      fpsIn(raw).forEach(function (row) {
        addFp(reporters, seen, row, block.line, 'optics');
      });
    });
    return reporters;
  }

  function fileField(source, keys) {
    const re = new RegExp('(?:^|\\n)\\s*(?:' + keys + ')\\s*[:=]\\s*([^\\n]+)', 'i');
    const match = re.exec(source);
    if (!match) return '';
    return match[1].replace(/["']/g, '').trim();
  }

  function hostOf(source, blocks) {
    for (let i = 0; i < blocks.length; i += 1) {
      const local = fieldValue(blocks[i].body, 'host|organism|chassis|strain');
      if (local) return local;
    }
    return fileField(source, 'host|organism|chassis|strain');
  }

  function mediumOf(source, blocks) {
    for (let i = 0; i < blocks.length; i += 1) {
      const local = fieldValue(blocks[i].body, 'medium|media|growth_medium');
      if (local) return local;
    }
    return fileField(source, 'medium|media|growth_medium');
  }

  function flagOf(source, blocks, keys) {
    for (let i = 0; i < blocks.length; i += 1) {
      const local = fieldValue(blocks[i].body, keys);
      if (local) return local;
    }
    return fileField(source, keys);
  }

  function hostKind(token) {
    const t = fold(token).toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return 'unknown';
    if (/\b(p putida|pseudomonas putida|putida|kt2440)\b/.test(t)) return 'putida';
    if (/\b(streptomyces|scoelicolor|s coelicolor)\b/.test(t)) return 'streptomyces';
    if (/(synechocystis|synechococcus|cyanobacteria|cianobacteria|algae|alga|chlamydomonas|chloroplast|cloroplasto|nostoc|anabaena)/.test(t)) {
      return 'photo';
    }
    if (/(bacteria|e coli|escherichia|ecoli|bacillus|pseudomonas|salmonella|vibrio|lactococcus|corynebacterium)/.test(t)) {
      return 'bacteria';
    }
    if (/(hek|cho|mammal|human|yeast|cerevisiae|plant|arabidopsis)/.test(t)) return 'eukaryote';
    return 'unknown';
  }

  function mediumKind(token) {
    const t = fold(token).toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!t) return '';
    if (t.indexOf('2xyt') >= 0 || t.indexOf('2yt') >= 0) return 'rich';
    if (t === 'lb' || t.indexOf('lb') === 0 || t.indexOf('lysogeny') >= 0) return 'rich';
    if (t === 'tb' || t.indexOf('terrific') >= 0) return 'rich';
    if (t === 'ypd' || t.indexOf('ypd') === 0) return 'rich';
    return '';
  }

  function near(peak, target) {
    return Math.abs(Math.round(peak) - Math.round(target)) <= AUTOFL_NM;
  }

  function hitsAutofl(row, peaks) {
    for (let i = 0; i < peaks.length; i += 1) {
      if (near(row.ex, peaks[i]) || near(row.em, peaks[i])) return true;
    }
    return false;
  }

  function parseWindows(raw) {
    const windows = [];
    const text = String(raw || '');
    const slash = /(\d{3})\s*\/\s*(\d{1,3})/g;
    let match;
    while ((match = slash.exec(text))) {
      const center = Number(match[1]);
      const half = Math.round(Number(match[2]) / 2);
      windows.push({ lo: center - half, hi: center + half, center: center });
    }
    const range = /(\d{3})\s*[-–]\s*(\d{3})/g;
    while ((match = range.exec(text))) {
      const a = Number(match[1]);
      const b = Number(match[2]);
      windows.push({ lo: Math.min(a, b), hi: Math.max(a, b), center: Math.round((a + b) / 2) });
    }
    tokensOf(text).forEach(function (token) {
      const named = CHANNELS[canon(token)];
      if (!named) return;
      windows.push({
        lo: named.em - named.half,
        hi: named.em + named.half,
        center: named.em,
        exLo: named.ex - named.half,
        exHi: named.ex + named.half,
      });
    });
    if (!windows.length) {
      const nums = text.match(/\d{3}/g) || [];
      nums.forEach(function (item) {
        const center = Number(item);
        if (center < 350 || center > 800) return;
        windows.push({ lo: center - FILTER_HALF, hi: center + FILTER_HALF, center: center });
      });
    }
    return windows;
  }

  function inWindow(peak, win) {
    return peak >= win.lo && peak <= win.hi;
  }

  function diagnostic(code, severity, message, line) {
    return { code: code, severity: severity, line: line || 1, message: message };
  }

  function emptyReport() {
    return { reporters: [], diagnostics: [] };
  }

  function parseSource(text) {
    const source = uncomment(text);
    const blocks = collectBlocks(source, BLOCK_RE);
    const reporters = collectDeclared(source);
    return {
      source: source,
      blocks: blocks,
      reporters: reporters,
      host: hostOf(source, blocks),
      medium: mediumOf(source, blocks),
      unmixing: truthy(flagOf(source, blocks, 'spectral_unmixing|unmixing')),
      mode: canon(flagOf(source, blocks, 'mode')),
      intent: canon(flagOf(source, blocks, 'intent')),
      oxygen: canon(flagOf(source, blocks, 'oxygen|o2|atmosphere')),
      cofactor: flagOf(source, blocks, 'biliverdin|bv|ho1|heme_oxygenase|cofactor'),
    };
  }

  function hasDeclaredOptics(text) {
    const parsed = parseSource(text);
    if (parsed.blocks.length) return true;
    return parsed.reporters.length >= 2;
  }

  function pairKey(a, b) {
    return a < b ? a + '|' + b : b + '|' + a;
  }

  function fretPair(donor, acceptor) {
    if (donor.family === 'cfp' && (acceptor.family === 'yfp' || acceptor.family === 'gfp')) return true;
    if (donor.family === 'gfp' && acceptor.family === 'rfp') return true;
    if (donor.family === 'bfp' && acceptor.family === 'gfp') return true;
    return false;
  }

  function problemsOf(parsed) {
    const out = [];
    const reporters = parsed.reporters;
    const line = (parsed.blocks[0] && parsed.blocks[0].line) || (reporters[0] && reporters[0].line) || 1;
    const unmixing = parsed.unmixing;

    if (!unmixing) {
      for (let i = 0; i < reporters.length; i += 1) {
        for (let j = i + 1; j < reporters.length; j += 1) {
          const a = reporters[i].row;
          const b = reporters[j].row;
          const delta = Math.abs(Math.round(a.em) - Math.round(b.em));
          if (delta <= SEVERE_EM) {
            out.push(diagnostic(
              'E-OPT-SPECTRAL-OVERLAP',
              'error',
              'E-OPT-SPECTRAL-OVERLAP: ' + a.id + ' (em ' + a.em + ' nm) y ' + b.id
                + ' (em ' + b.em + ' nm) distan ' + delta + ' nm. Un |Δλ_em| de 20 nm o menos es una colisión grave. '
                + LAMBERT + ' ' + LU,
              reporters[i].line,
            ));
          } else if (delta <= BLEED_EM) {
            out.push(diagnostic(
              'W-OPT-BLEEDTHROUGH',
              'warning',
              'W-OPT-BLEEDTHROUGH: ' + a.id + ' (em ' + a.em + ' nm) y ' + b.id
                + ' (em ' + b.em + ' nm) distan ' + delta + ' nm. El sangrado pide compensación o unmixing. '
                + LAMBERT + ' ' + LU,
              reporters[i].line,
            ));
          }
        }
      }
    }

    parsed.blocks.forEach(function (block) {
      const filterRaw = [
        fieldValue(block.body, 'filters|filter|channels|channel'),
        fieldValue(block.body, 'em|emission'),
        fieldValue(block.body, 'ex|excitation'),
      ].filter(Boolean).join(' ');
      if (!filterRaw) return;
      const emWindows = parseWindows(
        [fieldValue(block.body, 'filters|filter|channels|channel'), fieldValue(block.body, 'em|emission')].filter(Boolean).join(' '),
      );
      const exWindows = parseWindows(fieldValue(block.body, 'ex|excitation') || fieldValue(block.body, 'filters|filter|channels|channel'));
      const local = fpsIn(block.body);
      const pool = local.length ? local : reporters.map(function (item) { return item.row; });
      if (emWindows.length) {
        for (let i = 0; i < pool.length; i += 1) {
          for (let j = i + 1; j < pool.length; j += 1) {
            const hitI = emWindows.filter(function (win) { return inWindow(pool[i].em, win); });
            const hitJ = emWindows.filter(function (win) { return inWindow(pool[j].em, win); });
            const shared = hitI.some(function (win) {
              return hitJ.some(function (other) { return other.lo === win.lo && other.hi === win.hi; });
            });
            if (shared) {
              out.push(diagnostic(
                'E-OPT-FILTER-COLLISION',
                'error',
                'E-OPT-FILTER-COLLISION: ' + pool[i].id + ' y ' + pool[j].id
                  + ' caen en la misma banda de emisión declarada. ' + LAMBERT,
                block.line,
              ));
            }
          }
        }
        pool.forEach(function (row) {
          const emHit = emWindows.some(function (win) { return inWindow(row.em, win); });
          const exHit = !exWindows.length || exWindows.some(function (win) {
            if (win.exLo != null) return row.ex >= win.exLo && row.ex <= win.exHi;
            return inWindow(row.ex, win);
          });
          if (!emHit || !exHit) {
            out.push(diagnostic(
              'W-OPT-EXCITATION-MISMATCH',
              'warning',
              'W-OPT-EXCITATION-MISMATCH: el pico de ' + row.id + ' (ex ' + row.ex
                + ' nm, em ' + row.em + ' nm) queda fuera de la ventana del filtro declarado. ' + LAMBERT,
              block.line,
            ));
          }
        });
      }
    });

    const medium = mediumKind(parsed.medium);
    if (medium === 'rich') {
      reporters.forEach(function (item) {
        if (!hitsAutofl(item.row, [450, 525])) return;
        out.push(diagnostic(
          'W-OPT-MEDIA-AUTOFL',
          'warning',
          'W-OPT-MEDIA-AUTOFL: ' + item.row.id + ' se acerca a las flavinas del medio '
            + parsed.medium + ' (~450/525 nm). ' + HENDRIKSON,
          item.line,
        ));
      });
    }

    const kind = hostKind(parsed.host);
    reporters.forEach(function (item) {
      if (kind === 'putida' && hitsAutofl(item.row, [400, 460])) {
        out.push(diagnostic(
          'W-OPT-CHASSIS-AUTOFL',
          'warning',
          'W-OPT-CHASSIS-AUTOFL: ' + item.row.id + ' se acerca a la pioverdina de P. putida (~400/460 nm). '
            + HENDRIKSON,
          item.line,
        ));
      }
      if (kind === 'photo' && hitsAutofl(item.row, [430, 665, 680, 620, 650])) {
        out.push(diagnostic(
          'W-OPT-CHASSIS-AUTOFL',
          'warning',
          'W-OPT-CHASSIS-AUTOFL: ' + item.row.id + ' se acerca a la clorofila (~430, 665/680 nm) o a las ficobiliproteínas (~620/650 nm). '
            + INCKEMANN,
          item.line,
        ));
      }
      if (kind === 'streptomyces' && hitsAutofl(item.row, [420, 470])) {
        out.push(diagnostic(
          'W-OPT-CHASSIS-AUTOFL',
          'warning',
          'W-OPT-CHASSIS-AUTOFL: ' + item.row.id + ' se acerca al cofactor F420 de Streptomyces (~420/470 nm). '
            + LAMBERT,
          item.line,
        ));
      }
    });

    collectBlocks(parsed.source, FUSION_RE).forEach(function (block) {
      const intent = canon(fieldValue(block.body, 'intent') || parsed.intent);
      const fretIntent = intent === 'fret' || /\bintent\s*[:=]\s*fret\b/i.test(block.body);
      const ordered = [];
      tokensOf(block.body).forEach(function (token) {
        const row = lookupFp(token);
        if (row) ordered.push(row);
      });
      if (!fretIntent) {
        for (let i = 0; i < ordered.length; i += 1) {
          for (let j = i + 1; j < ordered.length; j += 1) {
            if (!fretPair(ordered[i], ordered[j])) continue;
            out.push(diagnostic(
              'W-OPT-PARASITIC-FRET',
              'warning',
              'W-OPT-PARASITIC-FRET: la fusión junta ' + ordered[i].id + ' → ' + ordered[j].id
                + ' sin `intent: fret`. El donador puede ceder energía al aceptor. ' + LAMBERT,
              block.line,
            ));
          }
        }
      }
      ordered.forEach(function (row) {
        if (row.oligomer === 'monomer') return;
        out.push(diagnostic(
          'I-OPT-OLIGOMER',
          'info',
          'I-OPT-OLIGOMER: ' + row.id + ' no es monomérica (' + row.oligomer
            + ') y está en una fusión. Un oligómero puede agregar o estorbar al compañero. ' + LAMBERT,
          block.line,
        ));
      });
    });

    if (parsed.mode === 'ratiometric' && reporters.length >= 2) {
      for (let i = 0; i < reporters.length; i += 1) {
        for (let j = i + 1; j < reporters.length; j += 1) {
          const a = reporters[i].row.brightness;
          const b = reporters[j].row.brightness;
          const ratio = Math.round((Math.max(a, b) / Math.max(1, Math.min(a, b))) * 100) / 100;
          if (ratio > BRIGHTNESS_GAP) {
            out.push(diagnostic(
              'W-OPT-BRIGHTNESS-GAP',
              'warning',
              'W-OPT-BRIGHTNESS-GAP: el brillo de ' + reporters[i].row.id + ' (' + a
                + ') y ' + reporters[j].row.id + ' (' + b + ') dista ' + ratio
                + '×. En modo ratiométrico un desequilibrio mayor que 5× sesga el cociente. ' + LAMBERT,
              reporters[i].line,
            ));
          }
        }
      }
    }

    const bacterial = kind === 'bacteria' || kind === 'putida' || kind === 'streptomyces';
    const hasCofactor = /biliverdin|biliverdina|\bbv\b|ho1|heme.?oxygenase/i.test(parsed.cofactor + ' ' + parsed.source);
    reporters.forEach(function (item) {
      if (item.row.cofactor !== 'biliverdin') return;
      if (!bacterial) return;
      if (hasCofactor) return;
      out.push(diagnostic(
        'W-OPT-COFACTOR-REQ',
        'warning',
        'W-OPT-COFACTOR-REQ: ' + item.row.id + ' es una sonda NIR de bacteriofitocromo y pide biliverdina. En bacteria hace falta declarar `biliverdin` o `ho1`. '
          + OLIINYK,
        item.line,
      ));
    });

    const anaerobic = parsed.oxygen === 'anaerobic' || parsed.oxygen === 'anaerobia' || parsed.oxygen === 'anaerobio';
    if (anaerobic) {
      reporters.forEach(function (item) {
        if (!item.row.oxygen) return;
        out.push(diagnostic(
          'E-OPT-OXYGEN-REQ',
          'error',
          'E-OPT-OXYGEN-REQ: ' + item.row.id + ' madura el cromóforo con O₂ y el archivo declara `oxygen: anaerobic`. '
            + LAMBERT,
          item.line,
        ));
      });
    }

    return out;
  }

  function evaluateSource(text) {
    if (!hasDeclaredOptics(text)) return emptyReport();
    const parsed = parseSource(text);
    return { reporters: parsed.reporters, diagnostics: problemsOf(parsed) };
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredOptics: hasDeclaredOptics,
    lookupFp: lookupFp,
    hostKind: hostKind,
    mediumKind: mediumKind,
    FPS: FPS,
    CITE: CITE,
    LAMBERT: LAMBERT,
    OLIINYK: OLIINYK,
    HENDRIKSON: HENDRIKSON,
    LU: LU,
    INCKEMANN: INCKEMANN,
    LIMIT: LIMIT,
    SEVERE_EM: SEVERE_EM,
    BLEED_EM: BLEED_EM,
    AUTOFL_NM: AUTOFL_NM,
    BRIGHTNESS_GAP: BRIGHTNESS_GAP,
  };
});
