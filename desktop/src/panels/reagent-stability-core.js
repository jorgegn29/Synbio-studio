/* Reagent stability and custody budget.
   A protocol can be written correctly and still fail because the tube no
   longer does what the design assumes. This module reads one reagents
   block: lot, expiry, protocol date, storage temperature, freeze-thaw
   count, solvent, sterilisation, working concentration, chassis, culture
   duration, and whether a photosensitive stock is shielded from light.
   It does not score sequence geometry, does not read bench stock
   quantities (bench-capability-core) and does not read calibration age
   (absolute-units-core). It does not rewrite a sequence and does not
   write a lock or an export.

   A biological figure below is copied from the citation next to it.
   A cutoff this module chose is named in HEURISTICS and the diagnostic
   says so. No figure is invented to fill a gap.

   The `{` that opens the reagents block may be on a later line. Blank
   lines between `reagents` and that brace are skipped. A comment
   between them is already whitespace before this scan. Text after
   that `{` on the same line is inside the block (`{ reagent amp {`).
   A `{` that shares its line with another block is not this brace.
   The brace that opens a reagent may already sit on the next line. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReagentStabilityCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;

  /* 16 h is not a half-life. It is this module's reading of a culture
     that has gone past "barely turbid". Studier et al. do not publish 16.
     -70°C is not in the Inoue abstract; liquid nitrogen is. The bound
     marks a storage warmer than a −70°C freezer. 16 freeze-thaw cycles
     is the number Cordsmeier and Hahn ran, not a failure threshold. */
  const OVERNIGHT_H = 16;
  const COMPETENT_WARMER_THAN = -70;
  const DNA_CYCLES_ASSAYED = 16;

  const CITE = {
    sambrook: 'Sambrook J, Russell DW. 2001. Molecular Cloning: A Laboratory Manual, 3rd ed. Cold Spring Harbor Laboratory Press. Tabla A2-1: ampicilina 50 mg/ml en agua, −20°C, 20 μg/ml (plásmido stringent) y 50 μg/ml (relaxed); carbenicilina 50 mg/ml en agua, −20°C, 20 y 60 μg/ml; cloranfenicol 34 mg/ml en etanol, −20°C, 25 y 170 μg/ml; kanamicina 10 mg/ml en agua, −20°C, 10 y 50 μg/ml; estreptomicina 10 mg/ml en agua, −20°C, 10 y 50 μg/ml; tetraciclina 5 mg/ml en etanol, −20°C, 10 y 50 μg/ml. Los stocks en agua se filtran a 0,22 μm. Los disueltos en etanol no necesitan esterilizarse y la nota de la tetraciclina pide recipiente opaco. El magnesio antagoniza la tetraciclina. A1.27: IPTG al 20% (p/v, 0,8 M) se disuelve en agua, se filtra a 0,22 μm y se guarda a −20°C. STE es Tris-Cl 10 mM pH 8,0, NaCl 0,1 M y EDTA 1 mM pH 8,0.',
    studier: 'Studier FW, Rosenberg AH, Dunn JJ, Dubendorff JW. 1990. Methods Enzymol. 185:60-89. doi:10.1016/0076-6879(90)85008-C: la β-lactamasa secretada destruye la ampicilina del medio. Con un plásmido tipo pBR322 y 20 μg/ml, la selección se pierde cuando el cultivo apenas se enturbia, alrededor de 10^7 células/ml. 200 μg/ml solo lo retrasa. Una dilución de 200 a 1000 veces de un cultivo saturado todavía puede destruir la ampicilina nueva. No dan una vida media en horas ni miden carbenicilina. No cuentan colonias satélite.',
    inoue: 'Inoue H, Nojima H, Okayama H. 1990. Gene 96:23-28. doi:10.1016/0378-1119(90)90336-P: células DH5, JM109 y HB101 preparadas por su método, 1-3×10^9 ufc/μg de pBR322, conservan la competencia en nitrógeno líquido al menos 40 días. El resumen no dice −20°C ni −80°C. 40 días y esa eficiencia no son cortes de este módulo.',
    hanahan: 'Hanahan D. 1983. J. Mol. Biol. 166:557-580. doi:10.1016/S0022-2836(83)80284-8: el método de células competentes. Este módulo no toma de ese artículo una temperatura de congelador ni un número de ciclos.',
    promega: 'Promega Technical Bulletin TB095: células competentes preparadas por un procedimiento modificado de Hanahan, guardar siempre a −70°C y no volver a congelar un alícuota descongelado. No es un porcentaje medido en Hanahan 1983.',
    neb: 'NEB, Packaging, Shipping and Delivery: la mayoría de las enzimas se guardan en glicerol tamponado al 50% y permanecen líquidas a −20°C. Ciclos repetidos de congelación-descongelación pueden hacer perder actividad. No publican un número de ciclos. El 50% es su formulación, no un ensayo de este módulo.',
    lindahl: 'Lindahl T, Nyberg B. 1972. Biochemistry 11:3610-3618. doi:10.1021/bi00769a018: la depurinación del ADN nativo es hidrólisis ácida del enlace N-glucosídico; la tasa sube al bajar el pH. No publican una vida del ADN guardado en agua de laboratorio.',
    cordsmeier: 'Cordsmeier L, Hahn MB. 2022. ChemBioChem 23:e202200391. doi:10.1002/cbic.202200391: 16 ciclos de congelación-descongelación no degradaron el plásmido pUC19 de 2686 bp en agua desionizada, en NaCl, en PBS pH 7,4 ni a pH 6. El Fe2+ sí. 16 es el tamaño del ensayo, no un umbral de fallo.',
    sigma: 'Sigma-Aldrich, ficha de producto R3501: la rifampicina sólida, desecada, a −20°C y protegida de la luz, es estable al menos dos años. Es la ficha del sólido, no una vida en LB a 37°C.',
  };

  const HEURISTICS = {
    'overnight-16': 'Es heurístico tratar ' + OVERNIGHT_H + ' h como un cultivo que ya pasó de apenas turbio. Studier no publican ' + OVERNIGHT_H + ' h ni una vida media. 20 μg/ml, 10^7 células/ml, 200 μg/ml y la dilución 200-1000 son de ese capítulo y no son cortes de duración.',
    'carb-more-stable': 'Es heurístico no copiar el aviso de la ampicilina a la carbenicilina y no asignarle un factor de estabilidad. Studier 1990 no la midieron. Este módulo no inventa una vida en horas a 37°C.',
    'warmer-than-frozen': 'Es heurístico avisar si la temperatura declarada es mayor que ' + COMPETENT_WARMER_THAN + '°C. Inoue conservan en nitrógeno líquido. El resumen no dice −70°C ni −20°C, y este módulo no mide la eficiencia a −20°C.',
    'do-not-refreeze': 'Es heurístico leer «no volver a congelar» como más de un ciclo. TB095 no publica un entero ni un porcentaje. Hanahan 1983 tampoco aporta aquí ese entero.',
    'repeated-thaw': 'Es heurístico leer «repeated» como más de un ciclo. NEB no publican el entero. El 50% de glicerol es la formulación que citan para que el stock siga líquido a −20°C.',
    'dna-past-16': 'Es heurístico avisar por encima de ' + DNA_CYCLES_ASSAYED + ' ciclos. Cordsmeier y Hahn no vieron degradación del plásmido en ese ensayo, tampoco en agua, y no publican un umbral de fallo.',
    'water-ph': 'Es heurístico tratar el agua sin tamponar como más ácida que el Tris pH 8 del STE. Lindahl y Nyberg midieron tampones, no el pH de este lote. No hay un número de días en este aviso.',
    'rif-sheet': 'Es heurístico aplicar la protección de la luz y los −20°C de la ficha del sólido a un stock en disolución. Sigma no da una vida de la rifampicina en medio a 37°C.',
    'medium-rt': 'Es heurístico avisar un medio declarado a 20°C o más. Sambrook no publican la vida de un LB a temperatura ambiente. No es una cuenta de colonias.',
    'room-is-25': 'Es heurístico leer «ambiente» o «room» como 25°C. No es una medida del laboratorio.',
    'unitless-ug': 'Es heurístico leer un número sin unidad como μg/ml. La Tabla A2-1 está en μg/ml.',
    'unitless-h': 'Es heurístico leer duration sin unidad como horas.',
    'ecoli-table-only': 'Es heurístico no aplicar la Tabla A2-1 a un chasis que no es E. coli. Esa tabla es de plásmidos en el manual de clonación. No se inventa el rango del otro chasis.',
    'autoclave-cells': 'Es heurístico marcar el autoclave de células competentes o de una enzima. Inoue congelan y NEB guardan a −20°C. Ninguno de los dos escribe el autoclave del stock.',
    'no-row': 'Es heurístico no inventar disolvente, temperatura de ficha ni rango cuando el reactivo no tiene fila. La ausencia de fila no es un fallo del tubo.',
  };

  const DOSE = {
    ampicillin: { min: 20, max: 50 },
    carbenicillin: { min: 20, max: 60 },
    chloramphenicol: { min: 25, max: 170 },
    kanamycin: { min: 10, max: 50 },
    streptomycin: { min: 10, max: 50 },
    tetracycline: { min: 10, max: 50 },
  };

  const SOLVENT = {
    ampicillin: 'water',
    carbenicillin: 'water',
    kanamycin: 'water',
    streptomycin: 'water',
    chloramphenicol: 'ethanol',
    tetracycline: 'ethanol',
  };

  const SOLVENT_LABEL = {
    water: 'agua',
    ethanol: 'etanol',
    glycerol: 'glicerol',
    te: 'Tris-EDTA',
  };

  function soft(value) {
    return String(value == null ? '' : value)
      .replace(/[−–—]/g, '-')
      .replace(/[μµ]/g, 'u')
      .replace(/°/g, ' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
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

  function stripValue(value) {
    return String(value || '').replace(/^["'\s]+|["'\s,;]+$/g, '').trim();
  }

  function blankReagent(line, name) {
    return {
      name: name || '',
      kind: '',
      lot: '',
      expiry: '',
      protocolDate: '',
      storage: '',
      freeze: '',
      solvent: '',
      sterilize: '',
      concentration: '',
      chassis: '',
      duration: '',
      durationNamed: false,
      light: '',
      magnesium: '',
      line: line || 1,
    };
  }

  function blankReport() {
    return {
      version: VERSION,
      applicable: false,
      reagents: [],
      diagnostics: [],
      heuristics: [],
    };
  }

  function braceDelta(line) {
    let delta = 0;
    let quote = null;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '{') delta += 1;
      else if (ch === '}') delta -= 1;
    }
    return delta;
  }

  function applyKey(target, key, value) {
    if (key === 'kind' || key === 'type') target.kind = value;
    else if (key === 'lot' || key === 'lote' || key === 'batch') target.lot = value;
    else if (key === 'expiry' || key === 'expires' || key === 'expiration' || key === 'caducidad') target.expiry = value;
    else if (key === 'protocol_date' || key === 'fecha') target.protocolDate = value;
    else if (key === 'storage_c' || key === 'storage' || key === 'temperature_c' || key === 'temperature') target.storage = value;
    else if (key === 'freeze_thaw' || key === 'freeze' || key === 'cycles' || key === 'ciclos') target.freeze = value;
    else if (key === 'solvent' || key === 'disolvente') target.solvent = value;
    else if (key === 'sterilize' || key === 'sterilization' || key === 'esteril') target.sterilize = value;
    else if (key === 'concentration' || key === 'working_concentration' || key === 'dose' || key === 'concentracion') target.concentration = value;
    else if (key === 'chassis' || key === 'host' || key === 'organism') target.chassis = value;
    else if (key === 'duration_h' || key === 'hours') {
      target.duration = value;
      target.durationNamed = true;
    } else if (key === 'duration' || key === 'duracion') target.duration = value;
    else if (key === 'light' || key === 'luz') target.light = value;
    else if (key === 'magnesium' || key === 'magnesio') target.magnesium = value;
  }

  function isDefaultKey(key) {
    return key === 'protocol_date' || key === 'fecha' || key === 'chassis' || key === 'host'
      || key === 'organism' || key === 'duration_h' || key === 'duration' || key === 'hours' || key === 'duracion';
  }

  function parseSource(text) {
    const reagents = [];
    const lines = uncomment(text).split('\n');
    let rel = 0;
    let inBlock = false;
    let item = null;
    let implicit = null;
    let blockHadItem = false;
    let defaults = blankReagent(1, '');
    let pending = '';
    let pendingLine = 1;
    function openReagents(at) {
      inBlock = true;
      pending = '';
      rel = 1;
      blockHadItem = false;
      implicit = null;
      defaults = blankReagent(at, '');
    }
    function finishItem() {
      if (!item) return;
      reagents.push(mergeReagent(defaults, item));
      blockHadItem = true;
      item = null;
    }
    function finishBlock() {
      finishItem();
      if (implicit && !blockHadItem) {
        reagents.push(mergeReagent(defaults, implicit));
        blockHadItem = true;
      }
      implicit = null;
      defaults = blankReagent(1, '');
      inBlock = false;
      rel = 0;
      blockHadItem = false;
    }
    function afterOpeningBrace(text) {
      let quote = null;
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') return text.slice(i + 1);
      }
      return '';
    }
    function readInside(text, lineNo) {
      const trimmed = text.trim();
      const header = trimmed.match(/^reagent\b(?:\s+([^{]+?))?\s*\{?\s*$/i);
      const keyed = trimmed.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);
      const openingNested = header && rel === 1;
      if (openingNested) {
        finishItem();
        const name = stripValue(header[1] || '');
        item = blankReagent(lineNo, name);
      } else if (keyed && item && rel >= 2) {
        applyKey(item, keyed[1].toLowerCase(), stripValue(keyed[2]));
      } else if (keyed && rel === 1 && !item) {
        const key = keyed[1].toLowerCase();
        const value = stripValue(keyed[2]);
        if (isDefaultKey(key)) applyKey(defaults, key, value);
        else {
          if (!implicit) implicit = blankReagent(lineNo, '');
          applyKey(implicit, key, value);
          implicit.line = implicit.line || lineNo;
        }
      }
      const delta = braceDelta(text);
      const next = rel + delta;
      if (item && delta < 0 && next <= 1) finishItem();
      rel = next;
      if (rel <= 0) finishBlock();
    }
    function resumeAfterBrace(rawLine, lineNo) {
      const rest = afterOpeningBrace(rawLine);
      if (rest.trim()) readInside(rest, lineNo);
    }
    lines.forEach(function (line, index) {
      const lineNo = index + 1;
      const trimmed = line.trim();
      if (!inBlock) {
        if (pending) {
          if (!trimmed) return;
          if (trimmed.charAt(0) === '{') {
            openReagents(pendingLine);
            resumeAfterBrace(line, lineNo);
            return;
          }
          pending = '';
        }
        if (/^reagents\s*\{/.test(trimmed)) {
          openReagents(lineNo);
          resumeAfterBrace(line, lineNo);
          return;
        }
        if (/^reagents\s*$/.test(trimmed)) {
          pending = trimmed;
          pendingLine = lineNo;
        }
        return;
      }
      readInside(line, lineNo);
    });
    if (inBlock) finishBlock();
    return { reagents: reagents };
  }

  function mergeReagent(defaults, item) {
    const out = blankReagent(item.line, item.name);
    const keys = ['kind', 'lot', 'expiry', 'protocolDate', 'storage', 'freeze', 'solvent', 'sterilize', 'concentration', 'chassis', 'duration', 'light', 'magnesium'];
    keys.forEach(function (key) {
      out[key] = item[key] !== '' && item[key] != null ? item[key] : defaults[key];
    });
    out.durationNamed = item.durationNamed || (item.duration === '' && defaults.durationNamed);
    out.name = item.name || item.kind || defaults.kind || 'reactivo';
    out.line = item.line || defaults.line || 1;
    return out;
  }

  function fromObject(input) {
    const src = input || {};
    const own = src.kind || src.type || src.lot || src.lote || src.solvent || src.expiry || src.storage_c != null || src.storage != null;
    const list = Array.isArray(src.reagents) ? src.reagents : (own ? [src] : []);
    const defaults = blankReagent(1, '');
    if (!Array.isArray(src.reagents)) {
      /* a single reagent object carries its own fields */
    } else {
      if (src.protocol_date) defaults.protocolDate = String(src.protocol_date);
      if (src.chassis || src.host) defaults.chassis = String(src.chassis || src.host);
      if (src.duration_h != null) {
        defaults.duration = src.duration_h;
        defaults.durationNamed = true;
      } else if (src.duration != null) defaults.duration = src.duration;
    }
    const reagents = list.map(function (raw, index) {
      const item = blankReagent(index + 1, raw && (raw.name || raw.kind) || '');
      if (!raw || typeof raw !== 'object') return item;
      Object.keys(raw).forEach(function (key) {
        if (raw[key] == null) return;
        applyKey(item, key.toLowerCase(), typeof raw[key] === 'string' ? raw[key] : String(raw[key]));
      });
      if (!item.name) item.name = item.kind || 'reactivo';
      return Array.isArray(src.reagents) ? mergeReagent(defaults, item) : item;
    });
    return { reagents: reagents };
  }

  function numberOf(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const text = soft(value).replace(',', '.');
    const match = text.match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  }

  function parseIso(value) {
    const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date.getTime();
  }

  function storageOf(value) {
    const text = soft(value);
    if (!String(value == null ? '' : value).trim()) return null;
    if (/\b(rt|room|ambiente|ambient)\b/.test(text)) return { c: 25, room: true };
    const c = numberOf(text);
    if (c == null) return null;
    return { c: c, room: false };
  }

  function solventKind(value) {
    const text = ' ' + soft(value) + ' ';
    if (!soft(value).trim()) return '';
    if (/\b(glycerol|glicerol|glicerina)\b/.test(text)) return 'glycerol';
    if (/\b(ethanol|etanol|etoh)\b/.test(text)) return 'ethanol';
    if (/\b(methanol|metanol|meoh)\b/.test(text)) return 'methanol';
    if (/\bdmso\b/.test(text)) return 'dmso';
    if (/\b(te|ste|tris|trisedta)\b/.test(text)) return 'te';
    if (/\b(water|h2o|agua|ddh2o|milliq)\b/.test(text)) return 'water';
    return 'other';
  }

  function sterilizeKind(value) {
    const text = soft(value);
    if (!text.trim()) return '';
    const negated = /\b(no|not|sin|without)\b[^.]{0,24}autoclave/.test(text);
    if (/autoclave|autocl/.test(text) && !negated && !/filter|filtro/.test(text)) return 'autoclave';
    if (/filter|filtro|0\.22|022/.test(text)) return 'filter';
    if (/autoclave|autocl/.test(text) && !negated) return 'autoclave';
    return 'other';
  }

  function lightShielded(value) {
    const text = soft(value);
    if (!text.trim()) return null;
    if (/\b(no|not|sin|without)\b[^.]{0,24}(dark|foil|protected|amber|opaco|oscuro|proteg)/.test(text)) return false;
    if (/\b(dark|foil|protected|amber|opaco|oscuro|proteg)/.test(text)) return true;
    if (/\b(light|luz|ambient|ambiente|bench|clear|transparente)/.test(text)) return false;
    return false;
  }

  function classify(kind, name) {
    const text = ' ' + soft(kind) + ' ' + soft(name) + ' ';
    if (/\biptg\b/.test(text)) return 'iptg';
    if (/\b(carbenicillin|carbenicilina|carb)\b/.test(text)) return 'carbenicillin';
    if (/\b(ampicillin|ampicilina|amp)\b/.test(text)) return 'ampicillin';
    if (/\b(chloramphenicol|cloranfenicol|cam)\b/.test(text)) return 'chloramphenicol';
    if (/\b(kanamycin|kanamicina|kan)\b/.test(text)) return 'kanamycin';
    if (/\b(streptomycin|estreptomicina)\b/.test(text)) return 'streptomycin';
    if (/\b(tetracycline|tetraciclina|tet)\b/.test(text)) return 'tetracycline';
    if (/\b(rifampicin|rifampicina|rifampin|rif)\b/.test(text)) return 'rifampicin';
    if (/\b(competent|competentes|competencia)\b/.test(text)) return 'competent';
    if (/\b(enzyme|enzima|restriction|restrictasa|ligase|ligasa|polymerase|polimerasa|taq)\b/.test(text)) return 'enzyme';
    if (/\b(dna|adn|plasmid|plasmido|oligo|primer)\b/.test(text)) return 'dna';
    if (/\b(medium|medio|lb|luria|agar|plate|placa|broth|caldo)\b/.test(text)) return 'medium';
    return '';
  }

  function chassisKind(value) {
    const text = soft(value).replace(/[^a-z0-9]+/g, '');
    if (!text) return '';
    if (/cerevis|yeast|levadur|pombe|pastoris/.test(text)) return 'yeast';
    if (/subtilis/.test(text)) return 'subtilis';
    if (/coli|bl21|dh5|mg1655|w3110|top10|jm109|k12/.test(text)) return 'ecoli';
    if (/cho|hek|mammal|mamif/.test(text)) return 'mammal';
    return 'other';
  }

  function concentrationOf(value) {
    if (value == null || String(value).trim() === '') return null;
    const text = soft(value);
    const n = numberOf(text);
    if (n == null) return null;
    if (/\bmg\s*\/\s*ml\b|\bmgml\b/.test(text)) return { ug: n * 1000, unitless: false };
    if (/\bng\s*\/\s*ml\b/.test(text)) return { ug: n / 1000, unitless: false };
    if (/\bug\s*\/\s*ml\b|\bugml\b|\bmcg\b/.test(text)) return { ug: n, unitless: false };
    return { ug: n, unitless: true };
  }

  function hoursOf(reagent) {
    if (reagent.duration == null || String(reagent.duration).trim() === '') return null;
    const text = soft(reagent.duration);
    const n = numberOf(text);
    if (n == null) return null;
    if (/\b(d|day|days|dia|dias)\b/.test(text)) return { h: n * 24, unitless: false };
    if (/\b(h|hr|hrs|hour|hours|hora|horas)\b/.test(text)) return { h: n, unitless: false };
    if (reagent.durationNamed) return { h: n, unitless: false };
    return { h: n, unitless: true };
  }

  function magnesiumOn(value) {
    const text = soft(value);
    if (!text.trim()) return false;
    if (/\b(no|not|sin|without|absent|false|0)\b/.test(text)) return false;
    return true;
  }

  function judge(parsed) {
    const reagents = parsed.reagents || [];
    if (!reagents.length) return blankReport();
    const diagnostics = [];
    const heuristics = [];
    function note(id) {
      if (id && heuristics.indexOf(id) < 0) heuristics.push(id);
    }
    function add(code, severity, line, message) {
      diagnostics.push({ code: code, severity: severity, line: line || 1, message: code + ': ' + message });
    }

    reagents.forEach(function (reagent) {
      const cls = classify(reagent.kind, reagent.name);
      const label = reagent.name || reagent.kind || 'reactivo';
      const line = reagent.line || 1;
      if (!cls) {
        add('I-STAB-KIND', 'info', line, label + ' no tiene fila en la ficha. ' + HEURISTICS['no-row']);
        note('no-row');
      }

      const lot = String(reagent.lot || '').trim();
      const expiryRaw = String(reagent.expiry || '').trim();
      const protocolRaw = String(reagent.protocolDate || '').trim();
      const expiry = expiryRaw ? parseIso(expiryRaw) : null;
      const protocol = protocolRaw ? parseIso(protocolRaw) : null;
      if (!lot && !expiryRaw) {
        add('W-STAB-TRACE', 'warning', line, label + ' no trae lote ni fecha de caducidad. La trazabilidad del tubo no se puede comprobar. No es un ensayo de actividad.');
      } else if (!lot) {
        add('W-STAB-TRACE', 'warning', line, label + ' no trae lote. La caducidad no identifica el tubo.');
      } else if (!expiryRaw) {
        add('W-STAB-TRACE', 'warning', line, label + ' no trae fecha de caducidad. El lote solo no dice si el tubo sigue en fecha.');
      } else if (expiry == null) {
        add('W-STAB-TRACE', 'warning', line, label + ': la caducidad «' + expiryRaw + '» no está en AAAA-MM-DD y no se compara.');
      }
      if (expiry != null && protocol != null && expiry < protocol) {
        add('E-STAB-EXPIRED', 'error', line, label + ': la caducidad ' + expiryRaw + ' es anterior a la fecha del protocolo ' + protocolRaw + '. Es una comparación de las dos fechas escritas, no una vida media.');
      } else if (expiry != null && !protocolRaw) {
        add('I-STAB-DATE', 'info', line, label + ' tiene lote y caducidad, y no tiene fecha de protocolo. No se compara.');
      } else if (expiry != null && protocolRaw && protocol == null) {
        add('I-STAB-DATE', 'info', line, label + ': la fecha de protocolo «' + protocolRaw + '» no está en AAAA-MM-DD y no se compara.');
      }

      const storage = storageOf(reagent.storage);
      const solvent = solventKind(reagent.solvent);
      const heat = sterilizeKind(reagent.sterilize);
      if (storage && storage.room) note('room-is-25');
      const roomNote = storage && storage.room ? ' ' + HEURISTICS['room-is-25'] : '';

      if (cls === 'competent' && storage && storage.c > COMPETENT_WARMER_THAN) {
        note('warmer-than-frozen');
        add('W-STAB-TEMP', 'warning', line, label + ' está declarado a ' + storage.c + '°C. Inoue, Nojima y Okayama conservan la competencia en nitrógeno líquido al menos 40 días. ' + storage.c + '°C no es esa conservación.' + roomNote + ' ' + HEURISTICS['warmer-than-frozen'] + ' ' + CITE.inoue);
      }
      if (cls === 'enzyme') {
        if (storage && storage.c > -20) {
          add('W-STAB-TEMP', 'warning', line, label + ' está declarado a ' + storage.c + '°C. NEB recomienda −20°C para la mayoría de las enzimas, en glicerol al 50%.' + roomNote + ' ' + CITE.neb);
        } else if (storage && solvent && solvent !== 'glycerol') {
          note('repeated-thaw');
          add('W-STAB-TEMP', 'warning', line, label + ' a ' + storage.c + '°C no está en glicerol. NEB guarda la mayoría de las enzimas en glicerol al 50% para que sigan líquidas a −20°C. ' + HEURISTICS['repeated-thaw'] + ' ' + CITE.neb);
        }
      }
      if (DOSE[cls] && storage && storage.c > -20) {
        add('W-STAB-TEMP', 'warning', line, label + ': el stock está a ' + storage.c + '°C. La Tabla A2-1 guarda este antibiótico a −20°C.' + roomNote + ' ' + CITE.sambrook);
      }
      if (cls === 'iptg' && storage && storage.c > -20) {
        add('W-STAB-TEMP', 'warning', line, label + ' está a ' + storage.c + '°C. Sambrook guarda los alícuotas de IPTG a −20°C.' + roomNote + ' ' + CITE.sambrook);
      }
      if (cls === 'rifampicin' && storage && storage.c > -20) {
        note('rif-sheet');
        add('W-STAB-TEMP', 'warning', line, label + ' está a ' + storage.c + '°C. ' + HEURISTICS['rif-sheet'] + roomNote + ' ' + CITE.sigma);
      }
      if (cls === 'medium' && storage && storage.c >= 20) {
        note('medium-rt');
        add('W-STAB-TEMP', 'warning', line, label + ' está declarado a ' + storage.c + '°C. ' + HEURISTICS['medium-rt'] + roomNote + ' ' + CITE.sambrook);
      }

      const cycles = reagent.freeze === '' || reagent.freeze == null ? null : numberOf(reagent.freeze);
      if (cycles != null && cycles >= 2 && cls === 'competent') {
        note('do-not-refreeze');
        add('W-STAB-FREEZE', 'warning', line, label + ': ' + cycles + ' ciclos de congelación-descongelación. ' + HEURISTICS['do-not-refreeze'] + ' ' + CITE.promega + ' ' + CITE.hanahan);
      }
      if (cycles != null && cycles >= 2 && cls === 'enzyme') {
        note('repeated-thaw');
        add('W-STAB-FREEZE', 'warning', line, label + ': ' + cycles + ' ciclos de congelación-descongelación. ' + HEURISTICS['repeated-thaw'] + ' ' + CITE.neb);
      }
      if (cycles != null && cycles > DNA_CYCLES_ASSAYED && cls === 'dna') {
        note('dna-past-16');
        add('W-STAB-FREEZE', 'warning', line, label + ': ' + cycles + ' ciclos, por encima de los ' + DNA_CYCLES_ASSAYED + ' ensayados con pUC19 (2686 bp). ' + HEURISTICS['dna-past-16'] + ' ' + CITE.cordsmeier);
      } else if (cycles != null && cycles >= 1 && cycles <= DNA_CYCLES_ASSAYED && cls === 'dna') {
        add('I-STAB-FREEZE', 'info', line, label + ': ' + cycles + ' ciclos. Cordsmeier y Hahn no vieron degradación del pUC19 de 2686 bp en ' + DNA_CYCLES_ASSAYED + ' ciclos, tampoco en agua. ' + CITE.cordsmeier + ' No es un certificado de este lote.');
      }

      const clock = hoursOf(reagent);
      if (clock && clock.unitless) note('unitless-h');
      const hourNote = clock && clock.unitless ? ' ' + HEURISTICS['unitless-h'] : '';
      if (clock && cls === 'ampicillin' && clock.h >= OVERNIGHT_H) {
        note('overnight-16');
        add('W-STAB-BETA', 'warning', line, label + ': duración declarada ' + clock.h + ' h con ampicilina.' + hourNote + ' ' + HEURISTICS['overnight-16'] + ' ' + CITE.studier + ' La colonia satélite es esa misma enzima secretada vista en una placa; este módulo no cuenta colonias.');
      }
      if (clock && cls === 'carbenicillin' && clock.h >= OVERNIGHT_H) {
        note('carb-more-stable');
        add('I-STAB-BETA', 'info', line, label + ': duración declarada ' + clock.h + ' h con carbenicilina.' + hourNote + ' ' + HEURISTICS['carb-more-stable'] + ' ' + CITE.studier);
      }

      if (cls === 'dna' && solvent === 'water') {
        note('water-ph');
        add('W-STAB-DNA', 'warning', line, label + ' está en agua, no en Tris-EDTA. ' + HEURISTICS['water-ph'] + ' ' + CITE.lindahl + ' ' + CITE.sambrook);
      } else if (cls === 'dna' && solvent && solvent !== 'te') {
        add('W-STAB-SOLVENT', 'warning', line, label + ': el disolvente no es el Tris-EDTA del STE (Tris-Cl 10 mM pH 8,0 y EDTA 1 mM). ' + CITE.sambrook);
      } else if (cls === 'dna' && !solvent) {
        add('W-STAB-SOLVENT', 'warning', line, label + ' no declara disolvente. No se decide entre agua y Tris-EDTA. ' + CITE.sambrook + ' ' + CITE.lindahl);
      }

      if (SOLVENT[cls]) {
        const expected = SOLVENT[cls];
        if (!solvent) {
          add('W-STAB-SOLVENT', 'warning', line, label + ' no declara disolvente. La Tabla A2-1 lo disuelve en ' + SOLVENT_LABEL[expected] + '. ' + CITE.sambrook);
        } else if (solvent !== expected) {
          add('W-STAB-SOLVENT', 'warning', line, label + ': disolvente «' + String(reagent.solvent).trim() + '», no ' + SOLVENT_LABEL[expected] + ', que es el de la Tabla A2-1. ' + CITE.sambrook);
        }
      }
      if (cls === 'iptg') {
        if (!solvent) {
          add('W-STAB-SOLVENT', 'warning', line, label + ' no declara disolvente. Sambrook disuelve el IPTG en agua. ' + CITE.sambrook);
        } else if (solvent !== 'water') {
          add('W-STAB-SOLVENT', 'warning', line, label + ': IPTG en «' + String(reagent.solvent).trim() + '». Sambrook lo disuelve en agua. ' + CITE.sambrook);
        }
      }
      if (cls === 'enzyme' && !solvent) {
        add('W-STAB-SOLVENT', 'warning', line, label + ' no declara disolvente. NEB usa glicerol al 50%. ' + CITE.neb);
      }

      const aqueous = SOLVENT[cls] === 'water' || cls === 'iptg';
      if ((SOLVENT[cls] || cls === 'iptg') && heat === 'autoclave') {
        const how = cls === 'iptg'
          ? 'Sambrook filtra el IPTG (stock 20% p/v, 0,8 M) a 0,22 μm y no lo autoclava.'
          : 'La Tabla A2-1 filtra a 0,22 μm los stocks en agua; los disueltos en etanol no se esterilizan. El autoclave no es ninguno de los dos.';
        add('W-STAB-HEAT', 'warning', line, label + ' declara autoclave. ' + how + ' ' + CITE.sambrook);
      } else if ((cls === 'competent' || cls === 'enzyme') && heat === 'autoclave') {
        note('autoclave-cells');
        add('W-STAB-HEAT', 'warning', line, label + ' declara autoclave. ' + HEURISTICS['autoclave-cells'] + ' ' + (cls === 'competent' ? CITE.inoue : CITE.neb));
      } else if (aqueous && !heat) {
        add('I-STAB-HEAT', 'info', line, label + ' es un stock acuoso y no declara filtro ni autoclave. La Tabla A2-1 pide 0,22 μm. No se supone que se haya autoclavado. ' + CITE.sambrook);
      }

      const dose = concentrationOf(reagent.concentration);
      const host = chassisKind(reagent.chassis);
      if (dose && dose.unitless) note('unitless-ug');
      const unitNote = dose && dose.unitless ? ' ' + HEURISTICS['unitless-ug'] : '';
      if (dose && DOSE[cls]) {
        const row = DOSE[cls];
        if (!host) {
          add('I-STAB-DOSE', 'info', line, label + ': hay ' + dose.ug + ' y no hay chasis. No se compara con la Tabla A2-1.' + unitNote + ' ' + CITE.sambrook);
        } else if (host !== 'ecoli') {
          note('ecoli-table-only');
          add('I-STAB-DOSE', 'info', line, label + ': ' + dose.ug + ' μg/ml en un chasis que no es E. coli. ' + HEURISTICS['ecoli-table-only'] + unitNote + ' ' + CITE.sambrook);
        } else if (dose.ug < row.min || dose.ug > row.max) {
          add('W-STAB-DOSE', 'warning', line, label + ': ' + dose.ug + ' μg/ml queda fuera de ' + row.min + '-' + row.max + ' μg/ml. Esas dos cifras son las columnas stringent y relaxed de la Tabla A2-1, no un hábito posterior.' + unitNote + ' ' + CITE.sambrook);
        } else if (dose.unitless) {
          add('I-STAB-DOSE', 'info', line, label + ': el número se lee como ' + dose.ug + ' μg/ml y cae dentro de ' + row.min + '-' + row.max + '. ' + HEURISTICS['unitless-ug'] + ' ' + CITE.sambrook);
        }
      } else if (dose && cls === 'iptg') {
        add('I-STAB-DOSE', 'info', line, label + ': hay una concentración escrita. El 0,8 M de A1.27 es el stock, no un rango de trabajo. No se compara.' + unitNote + ' ' + CITE.sambrook);
      } else if (dose && (cls === 'rifampicin' || cls === '')) {
        note('no-row');
        add('I-STAB-DOSE', 'info', line, label + ': no tiene fila de concentración en la Tabla A2-1. No se inventa un rango.' + unitNote + ' ' + HEURISTICS['no-row']);
      }

      if (cls === 'tetracycline') {
        const shielded = lightShielded(reagent.light);
        if (shielded !== true) {
          add('W-STAB-LIGHT', 'warning', line, label + ' no declara recipiente opaco. La nota de la tetraciclina en la Tabla A2-1 pide guardarla así. ' + CITE.sambrook);
        }
        if (magnesiumOn(reagent.magnesium)) {
          add('I-STAB-MG', 'info', line, label + ': hay magnesio declarado. La nota de la Tabla A2-1 dice que el magnesio antagoniza la tetraciclina y recomienda un medio sin esas sales, por ejemplo LB. No es una curva de este módulo. ' + CITE.sambrook);
        }
      }
      if (cls === 'rifampicin' && lightShielded(reagent.light) !== true) {
        note('rif-sheet');
        add('W-STAB-LIGHT', 'warning', line, label + ' no declara protección de la luz. ' + HEURISTICS['rif-sheet'] + ' ' + CITE.sigma);
      }
    });

    return {
      version: VERSION,
      applicable: true,
      reagents: reagents.map(function (reagent) {
        return { name: reagent.name, kind: classify(reagent.kind, reagent.name) || reagent.kind, line: reagent.line };
      }),
      diagnostics: diagnostics,
      heuristics: heuristics,
    };
  }

  function evaluate(input) {
    if (typeof input === 'string') return judge(parseSource(input));
    if (input == null || typeof input !== 'object') return blankReport();
    return judge(fromObject(input));
  }

  function evaluateSource(text) {
    return evaluate(text);
  }

  return {
    VERSION: VERSION,
    CITE: CITE,
    HEURISTICS: HEURISTICS,
    DOSE: DOSE,
    OVERNIGHT_H: OVERNIGHT_H,
    COMPETENT_WARMER_THAN: COMPETENT_WARMER_THAN,
    DNA_CYCLES_ASSAYED: DNA_CYCLES_ASSAYED,
    evaluate: evaluate,
    evaluateSource: evaluateSource,
    parseSource: parseSource,
  };
});
