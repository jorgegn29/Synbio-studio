/* Protocol clock.
   The written timeline can be impossible before anyone is at the bench.
   This module reads one protocol block. Each step may carry a duration,
   a temperature, an optional start clock, and whether it admits a pause.
   It reports critical windows, stretches with no safe stop, an overnight
   outside the cited 12-16 h window, a missing inactivation or cleanup
   the protocol itself declared, and the critical path.

   It is not a calendar and not a LIMS. It does not read instrument
   limits or stock quantities from bench-capability-core, and it does
   not compare a shift in that manifest. It does not read tube custody,
   ampicillin decay, or satellite colonies from reagent-stability-core:
   the 16 h below is QIAGEN's published end of a 12-16 h culture at
   37°C, not that module's heuristic for Studier. It does not read the
   reporter maturation clock, chassis nutrition, the plate DOE audit,
   or calibration age. It does not rewrite a sequence and it does not
   write a lock or an export.

   A figure below is copied from the citation next to it. A cutoff this
   module chose is named in HEURISTICS and the diagnostic says so.
   Cited pulses are not fused into a range they do not state. 1e-6 s
   in near() is floating-point slack, not a biological tolerance.

   Grammar, one key per line, comments with // or slash-star:

     protocol Name {
       start: 09:00
       strain: DH5alpha
       tube: Falcon 2059
       step shock {
         type: heat_shock
         duration: 45 s
         temperature: 42 C
         pause: no
         hands: yes
       }
       step rest {
         type: ice_rest
         duration: 2 min
         temperature: ice
         after: shock
         incompatible: EcoRI
       }
     }

   Without after, a step depends on the previous step in source order.
   Without pause: yes, the step does not admit a pause. A bare number
   is not read as seconds or as hours.

   The `{` that opens the protocol may be on a later line. Blank lines,
   and one name on its own line, may sit between `protocol` and that
   brace. A comment between them is already whitespace before this scan.
   Text after that `{` on the same line is inside the block (`{ step shock {`).
   A `{` that shares its line with another block is not this brace.
   The brace that opens a step may already sit on the next line. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ProtocolClockCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const CHAIN_S = 4 * 3600;
  const DAWN_END_S = 6 * 3600;
  const DAY_S = 24 * 3600;
  const OVERNIGHT_MIN_S = 12 * 3600;
  const OVERNIGHT_MAX_S = 16 * 3600;
  const KAN_MIN_S = 30 * 60;
  const PULSES = Object.freeze({
    froger: 45,
    neb: 30,
    nebBl21: 10,
    hanahan2059: 90,
    hanahan2070: 210,
  });

  const CITE = {
    hanahan: 'Hanahan D. 1983. J. Mol. Biol. 166:557-580. doi:10.1016/S0022-2836(83)80284-8: tras añadir el ADN, 30 min en hielo; pulso sin agitar a 42°C durante 90 s en tubos de polipropileno de 17 mm × 100 mm (Falcon 2059). En un tubo de 50 ml (Falcon 2070) el pulso que da como óptimo es 210 s, y dice que otro tubo hay que recalibrarlo. Después, hielo de 1 a 2 min, 800 μl de SOC y 37°C a 225 rpm durante 1 h para expresar la resistencia. 90 s, 210 s y 1-2 min no se funden aquí con los pulsos de otros protocolos.',
    froger: 'Froger A, Hall JE. 2007. J. Vis. Exp. (6):253. doi:10.3791/253: tras una incubación corta en hielo, la mezcla se pone a 42°C durante 45 s y se devuelve al hielo. Se añade SOC y se incuba a 37°C durante 30 min con agitación. El resumen no da la duración del reposo en hielo ni escribe un intervalo de 30-45 s.',
    neb: 'NEB, Chemical Transformation Tips: choque a 42°C durante 30 s exactamente, y 10 s exactamente para BL21 (NEB C2530). Hielo 5 min en el protocolo de alta eficiencia y 2 min en el de 5 min. Se añaden 950 μl de SOC y se incuba a 37°C durante 60 min. La misma nota dice que SOC da el doble de eficiencia que LB y que acortar el outgrowth cuesta un factor 2 cada 15 min: son frases de esa nota, no cortes de este módulo. La selección con un antibiótico distinto de la ampicilina puede exigir outgrowth antes de sembrar.',
    pope: 'Pope B, Kent HM. 1996. Nucleic Acids Res. 24:536-537. doi:10.1093/nar/24.3.536: su protocolo estándar recupera 30-60 min en medio sin antibiótico. Sembrar kanamicina sin esa recuperación dio de media un 30% de las colonias del protocolo estándar. Ampicilina, tetraciclina y cloranfenicol no mostraron ventaja de ese outgrowth en la siembra directa. El 30% es su medida. 30-60 min es el rango que escriben, no un umbral nuevo, y este módulo no predice un porcentaje.',
    qiagen: 'QIAGEN, QIAprep Miniprep Handbook: incubar 12-16 h a 37°C con agitación enérgica. Crecer más de 16 h no se recomienda porque las células empiezan a lisarse y el rendimiento de ADN plasmídico puede bajar. QIAwave Plasmid Miniprep Kit Handbook: un cultivo sobrecrecido contiene células lisadas y ADN degradado; no crecer más de 12-16 h. QIAGEN Plasmid Purification Handbook: cosechar hacia las 12-16 h, en la transición de la fase logarítmica a la estacionaria, a una densidad de unas 3-4×10^9 células/ml. Esa densidad no se compara aquí. La guía Working with DNA: cosechar antes puede bajar el rendimiento por una densidad menor; cosechar tarde puede bajar calidad y rendimiento por degradación. La frase de ese manual sobre pérdida del plásmido va con el inóculo desde un stock o una placa vieja, no con el corte de 16 h.',
  };

  const HEURISTICS = {
    'chain-4h': 'Es heurístico tomar 4 h como tramo largo sin pausa declarada. Ninguno de los protocolos citados define ese corte. No es un turno del manifiesto de banco ni una suma de stock.',
    'dawn-6': 'Es heurístico llamar madrugada al intervalo desde las 00:00 inclusive hasta las 06:00 exclusive. No está en Hanahan, en Froger y Hall, en NEB ni en QIAGEN.',
    'plasmid-loss': 'Es heurístico nombrar la pérdida del plásmido como consecuencia de pasar de 16 h. QIAGEN escribe lisis y un rendimiento menor, no una tasa de pérdida segregacional. Este módulo no calcula esa tasa.',
    'cam-may': 'Es heurístico aplicar al cloranfenicol la nota de NEB de que un antibiótico distinto de la ampicilina puede exigir outgrowth. Pope y Kent no vieron esa ventaja para el cloranfenicol en su siembra directa.',
    'carb-as-amp': 'Es heurístico tratar la carbenicilina como la ampicilina a la hora de no exigir recuperación. Pope y Kent midieron ampicilina, no carbenicilina. No se copia la estabilidad del tubo ni se cuenta una colonia.',
    'bl21-de3': 'Es heurístico no copiar los 10 s de NEB C2530 (BL21) a un token BL21(DE3). Esa ficha nombra BL21, no DE3.',
    'no-unit': 'Es heurístico no leer un número sin unidad como segundos ni como horas. Las citas escriben la unidad.',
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

  function numberOf(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const text = soft(value).replace(',', '.');
    const match = text.match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  }

  function near(a, b) {
    return Math.abs(a - b) <= 1e-6;
  }

  function inClosed(value, lo, hi) {
    return value >= lo - 1e-6 && value <= hi + 1e-6;
  }

  function blank() {
    return {
      version: VERSION,
      applicable: false,
      steps: [],
      totalSeconds: null,
      criticalSeconds: null,
      handsSeconds: null,
      incubationSeconds: null,
      diagnostics: [],
      heuristics: [],
    };
  }

  function pretty(seconds) {
    if (seconds == null || !Number.isFinite(seconds)) return 'sin duración';
    const sign = seconds < 0 ? '-' : '';
    let left = Math.abs(seconds);
    const nearest = Math.round(left);
    if (Math.abs(left - nearest) <= 1e-6) left = nearest;
    const h = Math.floor(left / 3600);
    const m = Math.floor((left % 3600) / 60);
    const sec = left - h * 3600 - m * 60;
    const parts = [];
    if (h) parts.push(h + ' h');
    if (m) parts.push(m + ' min');
    if (sec > 1e-6 || !parts.length) {
      const shown = Math.abs(sec - Math.round(sec)) <= 1e-6
        ? String(Math.round(sec))
        : String(Math.round(sec * 1000) / 1000);
      parts.push(shown + ' s');
    }
    return sign + parts.join(' ');
  }

  function formatClock(totalSeconds) {
    let t = totalSeconds % DAY_S;
    if (t < 0) t += DAY_S;
    t = Math.round(t);
    if (t === DAY_S) t = 0;
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    const hh = String(h).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    if (s === 0) return hh + ':' + mm;
    return hh + ':' + mm + ':' + String(s).padStart(2, '0');
  }

  function durationOf(value) {
    if (value == null || String(value).trim() === '') return { seconds: null, bad: 'missing' };
    const text = soft(value);
    const n = numberOf(text);
    if (n == null) return { seconds: null, bad: 'unparsed', raw: String(value).trim() };
    const rest = text.replace(/-?\d+(?:[.,]\d+)?/, ' ');
    let seconds = null;
    if (/\b(s|sec|secs|second|seconds|seg|segs|segundo|segundos)\b/.test(rest)) seconds = n;
    else if (/\b(min|mins|minute|minutes|minuto|minutos)\b/.test(rest)) seconds = n * 60;
    else if (/\b(h|hr|hrs|hour|hours|hora|horas)\b/.test(rest)) seconds = n * 3600;
    else if (/\b(d|day|days|dia|dias)\b/.test(rest)) seconds = n * 86400;
    else return { seconds: null, bad: 'unitless', raw: String(value).trim() };
    if (seconds < 0) return { seconds: null, bad: 'negative', raw: String(value).trim() };
    return { seconds: seconds, bad: '', raw: String(value).trim() };
  }

  function temperatureOf(value) {
    if (value == null || String(value).trim() === '') return null;
    const text = soft(value);
    if (/\b(ice|hielo)\b/.test(text)) return { c: 0, ice: true, raw: String(value).trim() };
    const n = numberOf(text);
    if (n == null) return { c: null, ice: false, raw: String(value).trim() };
    return { c: n, ice: false, raw: String(value).trim() };
  }

  function clockSeconds(value) {
    const match = String(value == null ? '' : value).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = match[3] ? Number(match[3]) : 0;
    if (h > 23 || m > 59 || s > 59) return null;
    return h * 3600 + m * 60 + s;
  }

  function flag(value) {
    if (value === true || value === false) return value;
    const text = soft(value).trim();
    if (!text) return null;
    if (/^(yes|true|si|y|1)$/.test(text)) return true;
    if (/^(no|false|n|0)$/.test(text)) return false;
    return null;
  }

  function canonicalType(value) {
    const raw = soft(value).trim();
    if (!raw) return '';
    if (raw === 'o/n' || raw === 'o.n' || raw === 'on') return 'overnight';
    const text = raw.replace(/[^a-z0-9]+/g, '');
    const map = {
      heatshock: 'heat_shock',
      choque: 'heat_shock',
      choquetermico: 'heat_shock',
      thermalshock: 'heat_shock',
      icerest: 'ice_rest',
      reposohielo: 'ice_rest',
      ice: 'ice',
      hielo: 'ice',
      recovery: 'recovery',
      recuperacion: 'recovery',
      outgrowth: 'recovery',
      soc: 'recovery',
      overnight: 'overnight',
      noche: 'overnight',
      cultivo: 'culture',
      culture: 'culture',
      incubate: 'incubate',
      incubation: 'incubate',
      incubacion: 'incubate',
      plate: 'plate',
      placa: 'plate',
      plating: 'plate',
      sembrar: 'plate',
      inactivate: 'inactivate',
      inactivation: 'inactivate',
      heatinactivation: 'inactivate',
      inactivacion: 'inactivate',
      cleanup: 'cleanup',
      purify: 'cleanup',
      purification: 'cleanup',
      limpieza: 'cleanup',
      column: 'cleanup',
      columna: 'cleanup',
      pause: 'pause',
      pausa: 'pause',
      hold: 'pause',
      stop: 'pause',
      safestop: 'pause',
      ligate: 'ligation',
      ligation: 'ligation',
      ligacion: 'ligation',
      restriction: 'restriction',
      digest: 'restriction',
      digestion: 'restriction',
      restrictasa: 'restriction',
      phosphatase: 'phosphatase',
      fosfatasa: 'phosphatase',
      dpni: 'dpni',
      hands: 'hands',
      manos: 'hands',
      pipette: 'hands',
      pipet: 'hands',
      mix: 'hands',
      transfer: 'hands',
    };
    return map[text] || '';
  }

  function selectionKind(value) {
    const raw = ' ' + soft(value) + ' ';
    if (!soft(value).trim()) return '';
    if (/\b(chloramphenicol|cloranfenicol|cam|cm|cat|camr|cmr)\b/.test(raw)) return 'cam';
    if (/\b(kanamycin|kanamicina|kan|neomycin|neomicina|kanr|nptii)\b/.test(raw)) return 'kan';
    if (/\b(carbenicillin|carbenicilina|carb)\b/.test(raw)) return 'carb';
    if (/\b(ampicillin|ampicilina|amp|bla|ampr)\b/.test(raw)) return 'amp';
    if (/betalactam/.test(soft(value).replace(/[^a-z0-9]+/g, ''))) return 'amp';
    return '';
  }

  function mediumKind(value) {
    const flat = soft(value).replace(/[^a-z0-9]+/g, '');
    if (!flat) return '';
    if (flat === 'soc' || flat.indexOf('soc') === 0) return 'soc';
    if (flat === 'sob' || (flat.indexOf('sob') === 0 && flat.indexOf('soc') !== 0)) return 'sob';
    if (flat === 'lb' || flat.indexOf('luria') >= 0 || flat.indexOf('lb') === 0) return 'lb';
    return 'other';
  }

  function bl21Kind(value) {
    const flat = soft(value).replace(/[^a-z0-9]+/g, '');
    if (!flat || flat.indexOf('bl21') < 0) return '';
    if (flat.indexOf('de3') >= 0) return 'de3';
    return 'bl21';
  }

  function tubeKind(value) {
    const text = soft(value);
    if (!text.trim()) return '';
    if (/2070|50\s*ml/.test(text)) return '2070';
    if (/2059|17\s*mm/.test(text)) return '2059';
    return 'other';
  }

  function listOf(value) {
    if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
    const text = String(value == null ? '' : value).trim();
    if (!text) return [];
    return text.split(',').map((item) => item.trim()).filter(Boolean);
  }

  function enzymeClassOf(step) {
    const blob = ' ' + soft(step.enzyme) + ' ' + soft(step.typeRaw) + ' ';
    if (/\bdpni\b/.test(blob) || step.typeNorm === 'dpni') return 'dpni';
    if (/\b(ligase|ligasa)\b/.test(blob) || step.typeNorm === 'ligation') return 'ligase';
    if (/\b(phosphatase|fosfatasa|cip|rsap|sap)\b/.test(blob) || /antarctic/.test(soft(step.enzyme)) || step.typeNorm === 'phosphatase') return 'phosphatase';
    if (/\b(restriction|restrictasa|digest|digestion|ecori|bamhi|hindiii|xbai|xhoi|noti|bsai|bsmbi|bbsi)\b/.test(blob) || step.typeNorm === 'restriction') return 'restriction';
    return '';
  }

  function genericClass(token) {
    const want = soft(token).trim();
    const flat = want.replace(/[^a-z0-9]+/g, '');
    const padded = ' ' + want + ' ';
    if (flat === 'dpni' || /\bdpni\b/.test(padded)) return 'dpni';
    if (/^(ligase|ligasa|ligation|ligacion)$/.test(flat)) return 'ligase';
    if (/^(phosphatase|fosfatasa|cip|rsap|sap)$/.test(flat)) return 'phosphatase';
    if (/^(restriction|restrictasa|digest|digestion)$/.test(flat)) return 'restriction';
    return '';
  }

  function tokenMatches(step, token) {
    const want = soft(token).trim();
    if (!want) return false;
    const flat = want.replace(/[^a-z0-9]+/g, '');
    if (soft(step.id).replace(/[^a-z0-9]+/g, '') === flat) return true;
    if (step.enzyme && soft(step.enzyme).replace(/[^a-z0-9]+/g, '') === flat) return true;
    const cls = genericClass(token);
    return Boolean(cls) && cls === enzymeClassOf(step);
  }

  function blankStep(line, id) {
    return {
      id: id || '',
      line: line || 1,
      typeRaw: '',
      typeNorm: '',
      durationRaw: '',
      seconds: null,
      bad: 'missing',
      temperature: null,
      startRaw: '',
      startSeconds: null,
      pause: null,
      hands: null,
      enzyme: '',
      incompatible: [],
      selection: '',
      medium: '',
      after: [],
      overnight: false,
      strain: '',
      tube: '',
    };
  }

  function applyKey(step, key, value) {
    if (key === 'type' || key === 'tipo' || key === 'kind') step.typeRaw = value;
    else if (key === 'duration' || key === 'duracion' || key === 'time') step.durationRaw = value;
    else if (key === 'duration_s' || key === 'seconds') step.durationRaw = value + ' s';
    else if (key === 'duration_min' || key === 'minutes') step.durationRaw = value + ' min';
    else if (key === 'duration_h' || key === 'hours') step.durationRaw = value + ' h';
    else if (key === 'temperature' || key === 'temperature_c' || key === 'temp' || key === 'temperatura') step.temperature = value;
    else if (key === 'start' || key === 'inicio' || key === 'at') step.startRaw = value;
    else if (key === 'pause' || key === 'pausa' || key === 'hold') step.pause = value;
    else if (key === 'incubation' || key === 'incubacion') {
      const on = flag(value);
      if (on === true) step.hands = false;
      else if (on === false) step.hands = true;
    } else if (key === 'hands' || key === 'manos') step.hands = value;
    else if (key === 'enzyme' || key === 'enzima') step.enzyme = value;
    else if (key === 'incompatible' || key === 'requires_inactive' || key === 'after_inactive') step.incompatible = value;
    else if (key === 'selection' || key === 'select' || key === 'antibiotic' || key === 'marker') step.selection = value;
    else if (key === 'medium' || key === 'medio' || key === 'broth') step.medium = value;
    else if (key === 'after' || key === 'despues' || key === 'depends') step.after = value;
    else if (key === 'overnight' || key === 'noche') step.overnight = value;
    else if (key === 'strain' || key === 'cepa') step.strain = value;
    else if (key === 'tube' || key === 'tubo') step.tube = value;
  }

  function finishStep(step, fallbackStrain, fallbackTube) {
    const clock = durationOf(step.durationRaw);
    step.seconds = clock.seconds;
    step.bad = clock.bad;
    step.durationRaw = clock.raw || String(step.durationRaw || '').trim();
    step.typeNorm = canonicalType(step.typeRaw);
    step.temperature = temperatureOf(step.temperature);
    step.startSeconds = clockSeconds(step.startRaw);
    step.pause = flag(step.pause);
    if (step.hands != null && typeof step.hands !== 'boolean') {
      const handsKey = soft(step.hands);
      if (/incub/.test(handsKey) && flag(step.hands) !== true) step.hands = false;
      else step.hands = flag(step.hands);
    }
    step.incompatible = listOf(step.incompatible);
    step.after = listOf(step.after);
    step.selection = String(step.selection || '').trim();
    step.medium = String(step.medium || '').trim();
    step.enzyme = String(step.enzyme || '').trim();
    step.overnight = flag(step.overnight) === true;
    step.strain = String(step.strain || fallbackStrain || '').trim();
    step.tube = String(step.tube || fallbackTube || '').trim();
    if (!step.id) step.id = 'paso@' + step.line;
    return step;
  }

  function parseSource(text) {
    const steps = [];
    const lines = uncomment(text).split('\n');
    let opened = false;
    let rel = 0;
    let inBlock = false;
    let item = null;
    let strain = '';
    let tube = '';
    let start = '';
    let protocolLine = 1;
    let pending = '';
    let pendingLine = 1;
    function openProtocol(at) {
      inBlock = true;
      opened = true;
      pending = '';
      rel = 1;
      protocolLine = at;
      strain = '';
      tube = '';
      start = '';
    }
    function closeItem() {
      if (!item) return;
      steps.push(finishStep(item, strain, tube));
      item = null;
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
      const header = trimmed.match(/^step\b(?:\s+([^{]+?))?\s*\{?\s*$/i);
      const keyed = trimmed.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);
      if (header && rel === 1) {
        closeItem();
        item = blankStep(lineNo, stripValue(header[1] || ''));
      } else if (keyed && item && rel >= 2) {
        applyKey(item, keyed[1].toLowerCase(), stripValue(keyed[2]));
      } else if (keyed && rel === 1 && !item) {
        const key = keyed[1].toLowerCase();
        const value = stripValue(keyed[2]);
        if (key === 'strain' || key === 'cepa') strain = value;
        else if (key === 'tube' || key === 'tubo') tube = value;
        else if (key === 'start' || key === 'inicio' || key === 'at') start = value;
      }
      const delta = braceDelta(text);
      const next = rel + delta;
      if (item && delta < 0 && next <= 1) closeItem();
      rel = next;
      if (rel <= 0) {
        closeItem();
        inBlock = false;
        rel = 0;
      }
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
            openProtocol(pendingLine);
            resumeAfterBrace(line, lineNo);
            return;
          }
          const extended = pending + '\n' + trimmed;
          if (/^protocol(?:\s+[A-Za-z_][\w]*)?\s*$/.test(extended)) {
            pending = extended;
            return;
          }
          pending = '';
        }
        if (/^protocol(?:\s+[A-Za-z_][\w]*)?\s*\{/.test(trimmed)) {
          openProtocol(lineNo);
          resumeAfterBrace(line, lineNo);
          return;
        }
        if (/^protocol(?:\s+[A-Za-z_][\w]*)?\s*$/.test(trimmed)) {
          pending = trimmed;
          pendingLine = lineNo;
        }
        return;
      }
      readInside(line, lineNo);
    });
    if (inBlock) closeItem();
    return { opened: opened, start: start, strain: strain, tube: tube, line: protocolLine, steps: steps };
  }

  function fromObject(input) {
    const src = input && input.protocol && typeof input.protocol === 'object' ? input.protocol : input;
    const list = src && Array.isArray(src.steps) ? src.steps : null;
    if (!list) return { opened: false, start: '', strain: '', tube: '', line: 1, steps: [] };
    const strain = src.strain || src.cepa || '';
    const tube = src.tube || src.tubo || '';
    const start = src.start || src.inicio || '';
    const steps = list.map(function (raw, index) {
      const step = blankStep(index + 1, '');
      if (!raw || typeof raw !== 'object') return finishStep(step, strain, tube);
      if (raw.line) step.line = raw.line;
      if (raw.id || raw.name) step.id = String(raw.id || raw.name);
      Object.keys(raw).forEach(function (key) {
        if (raw[key] == null || key === 'id' || key === 'name' || key === 'line') return;
        const value = Array.isArray(raw[key]) ? raw[key].join(', ') : raw[key];
        applyKey(step, key.toLowerCase(), typeof value === 'string' ? value : String(value));
      });
      return finishStep(step, strain, tube);
    });
    const seen = new Map();
    steps.forEach(function (step) {
      const count = seen.get(step.id) || 0;
      seen.set(step.id, count + 1);
      if (count > 0) step.id = step.id + '~' + (count + 1);
    });
    return { opened: true, start: String(start || ''), strain: String(strain || ''), tube: String(tube || ''), line: 1, steps: steps };
  }

  function admitsPause(step) {
    if (step.pause === true) return true;
    return step.typeNorm === 'pause';
  }

  function isCleanup(step) {
    return step.typeNorm === 'inactivate' || step.typeNorm === 'cleanup';
  }

  function isIce(step) {
    return step.typeNorm === 'ice' || step.typeNorm === 'ice_rest';
  }

  function bucket(step) {
    if (step.hands === true) return 'hands';
    if (step.hands === false) return 'incubation';
    if (step.typeNorm === 'overnight' || step.typeNorm === 'recovery' || step.typeNorm === 'incubate' || step.typeNorm === 'culture') return 'incubation';
    if (step.typeNorm === 'hands') return 'hands';
    return '';
  }

  function isOvernight(step) {
    return step.typeNorm === 'overnight' || (step.typeNorm === 'culture' && step.overnight);
  }

  function graphOf(steps) {
    const index = new Map();
    steps.forEach(function (step, i) {
      if (!index.has(step.id)) index.set(step.id, i);
    });
    const preds = steps.map(function (step, i) {
      if (step.after.length) {
        return step.after.map(function (id) { return index.has(id) ? index.get(id) : -1; }).filter(function (at) { return at >= 0 && at !== i; });
      }
      return i > 0 ? [i - 1] : [];
    });
    const succs = steps.map(function () { return []; });
    preds.forEach(function (list, i) {
      list.forEach(function (p) { succs[p].push(i); });
    });
    return { preds: preds, succs: succs };
  }

  function hasCycle(preds) {
    const color = preds.map(function () { return 0; });
    function visit(i) {
      if (color[i] === 1) return true;
      if (color[i] === 2) return false;
      color[i] = 1;
      for (let k = 0; k < preds[i].length; k += 1) {
        if (visit(preds[i][k])) return true;
      }
      color[i] = 2;
      return false;
    }
    for (let i = 0; i < preds.length; i += 1) {
      if (visit(i)) return true;
    }
    return false;
  }

  function ancestorsOf(index, preds) {
    const seen = new Set();
    const stack = [];
    preds[index].forEach(function (p) {
      if (!seen.has(p)) {
        seen.add(p);
        stack.push(p);
      }
    });
    while (stack.length) {
      const i = stack.pop();
      preds[i].forEach(function (p) {
        if (!seen.has(p)) {
          seen.add(p);
          stack.push(p);
        }
      });
    }
    return seen;
  }

  function reachesWithoutCleanup(from, target, steps, succs) {
    const seen = new Set();
    const stack = [from];
    while (stack.length) {
      const i = stack.pop();
      if (i === target) return true;
      if (seen.has(i)) continue;
      seen.add(i);
      if (i !== from && isCleanup(steps[i])) continue;
      succs[i].forEach(function (j) { stack.push(j); });
    }
    return false;
  }

  function shockHits(step) {
    if (step.seconds == null) return [];
    const strain = bl21Kind(step.strain);
    const tube = tubeKind(step.tube);
    const hits = [];
    if (near(step.seconds, PULSES.froger)) hits.push('froger');
    if (near(step.seconds, PULSES.neb)) hits.push('neb');
    if (near(step.seconds, PULSES.hanahan2059)) hits.push('hanahan2059');
    if (near(step.seconds, PULSES.hanahan2070)) hits.push('hanahan2070');
    if (near(step.seconds, PULSES.nebBl21) && strain === 'bl21') hits.push('nebBl21');
    if (tube === '2070' && hits.length === 1 && hits[0] === 'hanahan2059') return [];
    if (tube === '2059' && hits.length === 1 && hits[0] === 'hanahan2070') return [];
    if (near(step.seconds, PULSES.nebBl21) && strain !== 'bl21') return [];
    return hits;
  }

  function judge(parsed) {
    if (!parsed || !parsed.opened) return blank();
    const steps = parsed.steps || [];
    const diagnostics = [];
    const heuristics = [];
    function note(id) {
      if (id && heuristics.indexOf(id) < 0) heuristics.push(id);
    }
    function add(code, severity, line, message) {
      diagnostics.push({ code: code, severity: severity, line: line || 1, message: code + ': ' + message });
    }

    const graph = graphOf(steps);
    const cycle = hasCycle(graph.preds);
    let cursor = clockSeconds(parsed.start);
    steps.forEach(function (step) {
      if (step.startSeconds != null) cursor = step.startSeconds;
      step.anchor = cursor;
      if (cursor != null && step.seconds != null) cursor = cursor + step.seconds;
      else cursor = null;
    });

    steps.forEach(function (step) {
      if (!step.typeNorm) {
        const shown = step.typeRaw ? '«' + step.typeRaw + '»' : 'vacío';
        add('I-CLOCK-TYPE', 'info', step.line, step.id + ': el tipo ' + shown + ' no está en la lista de este reloj. Es informativo y no es un error.');
      }
      if (step.bad === 'negative') {
        add('W-CLOCK-TYPE', 'warning', step.line, step.id + ': la duración «' + step.durationRaw + '» es negativa. No es un tiempo.');
      }
      if (step.bad) {
        const why = step.bad === 'unitless'
          ? ' «' + step.durationRaw + '» no trae unidad. ' + HEURISTICS['no-unit']
          : step.bad === 'negative'
            ? ' La duración negativa no entra en la suma.'
            : step.bad === 'unparsed'
              ? ' «' + step.durationRaw + '» no se lee como una duración.'
              : ' No hay duración declarada.';
        if (step.bad === 'unitless') note('no-unit');
        add('W-CLOCK-GAP', 'warning', step.line, step.id + ':' + why + ' El tiempo total y el camino crítico no se calculan. No se publica una suma parcial.');
      }
      if (isIce(step) && step.temperature && !step.temperature.ice && step.temperature.c !== 0) {
        const shown = step.temperature.c == null ? '«' + step.temperature.raw + '»' : step.temperature.c + '°C';
        add('W-CLOCK-TYPE', 'warning', step.line, step.id + ': el reposo en hielo está declarado a ' + shown + '. Hanahan lo deja en hielo 1-2 min y Froger y Hall lo devuelven al hielo. Esa temperatura no es hielo. ' + CITE.hanahan + ' ' + CITE.froger);
      }
      if (step.typeNorm === 'recovery' && step.temperature && !step.temperature.ice && step.temperature.c != null && !near(step.temperature.c, 37)) {
        add('W-CLOCK-TYPE', 'warning', step.line, step.id + ': la recuperación está a ' + step.temperature.c + '°C, no a 37°C. Hanahan, Froger y Hall, y NEB incuban esa recuperación a 37°C. ' + CITE.hanahan + ' ' + CITE.froger + ' ' + CITE.neb);
      }
    });

    steps.forEach(function (step, i) {
      if (step.typeNorm !== 'heat_shock') return;
      const temp = step.temperature;
      if (!temp) {
        add('W-CLOCK-SHOCK', 'warning', step.line, step.id + ': el choque térmico no declara temperatura, así que no se puede comprobar que sea el pulso a 42°C. ' + CITE.hanahan + ' ' + CITE.froger + ' ' + CITE.neb);
      } else if (temp.c == null || !near(temp.c, 42)) {
        const shown = temp.c == null ? '«' + temp.raw + '»' : temp.c + '°C';
        add('E-CLOCK-SHOCK', 'error', step.line, step.id + ': el choque térmico está a ' + shown + ', no a 42°C. Hanahan, Froger y Hall, y la nota de NEB usan 42°C. ' + CITE.hanahan + ' ' + CITE.froger + ' ' + CITE.neb);
      } else if (step.seconds == null) {
        add('W-CLOCK-SHOCK', 'warning', step.line, step.id + ': el choque está a 42°C y no tiene una duración comparable con los pulsos citados: 45 s (Froger y Hall), 30 s (NEB), 90 s (Hanahan, Falcon 2059), 210 s (Hanahan, Falcon 2070) y 10 s solo para BL21 (NEB C2530). No forman un intervalo de 30-45 s. ' + CITE.froger + ' ' + CITE.hanahan + ' ' + CITE.neb);
      } else if (!shockHits(step).length) {
        const strain = bl21Kind(step.strain);
        const tube = tubeKind(step.tube);
        let extra = '';
        if (near(step.seconds, PULSES.nebBl21) && strain === 'de3') {
          note('bl21-de3');
          extra = ' ' + HEURISTICS['bl21-de3'];
        } else if (near(step.seconds, PULSES.nebBl21)) {
          extra = ' 10 s es el pulso de NEB C2530 para BL21, y este paso no declara esa cepa. No se copia a otra cepa.';
        } else if (tube === '2070' && near(step.seconds, PULSES.hanahan2059)) {
          extra = ' 90 s es el pulso de Hanahan para el Falcon 2059. Para el tubo de 50 ml (Falcon 2070) escribe 210 s.';
        } else if (tube === '2059' && near(step.seconds, PULSES.hanahan2070)) {
          extra = ' 210 s es el pulso de Hanahan para el Falcon 2070. Para el Falcon 2059 escribe 90 s.';
        } else {
          extra = ' Hanahan dice que otro tubo hay que recalibrarlo; este módulo no inventa ese tiempo.';
        }
        add('W-CLOCK-SHOCK', 'warning', step.line, step.id + ': la duración «' + (step.durationRaw || pretty(step.seconds)) + '» a 42°C no es 45 s (Froger y Hall), ni 30 s (NEB), ni 90 s (Hanahan, Falcon 2059), ni 210 s (Hanahan, Falcon 2070), ni 10 s de BL21 (NEB C2530). Esos pulsos no forman un intervalo de 30-45 s.' + extra + ' ' + CITE.froger + ' ' + CITE.hanahan + ' ' + CITE.neb);
      }

      const next = graph.succs[i];
      const iced = next.filter(function (at) { return isIce(steps[at]); });
      if (!next.length || iced.length !== next.length) {
        add('E-CLOCK-ICE', 'error', step.line, step.id + ': después del choque no hay un reposo en hielo. Hanahan deja la mezcla en hielo 1-2 min antes del SOC. Froger y Hall la devuelven al hielo antes del SOC y no publican la duración de ese reposo. ' + CITE.hanahan + ' ' + CITE.froger);
      }
      iced.forEach(function (at) {
        const rest = steps[at];
        if (rest.seconds == null) return;
        if (inClosed(rest.seconds, 60, 120) || near(rest.seconds, 300)) return;
        add('W-CLOCK-ICE', 'warning', rest.line, rest.id + ': el reposo posterior dura «' + (rest.durationRaw || pretty(rest.seconds)) + '», que no es el 1-2 min de Hanahan ni los 5 min de hielo del protocolo de alta eficiencia de NEB. Esos dos valores no se estiran a un intervalo de 1-5 min. Froger y Hall exigen volver al hielo y no publican la duración, así que este aviso no dice que ellos prohíban este tiempo. ' + CITE.hanahan + ' ' + CITE.neb + ' ' + CITE.froger);
      });
    });

    steps.forEach(function (step, i) {
      if (!isOvernight(step)) return;
      const temp = step.temperature;
      if (!temp || temp.c == null) {
        add('I-CLOCK-OVERNIGHT', 'info', step.line, step.id + ': el cultivo de noche no declara temperatura. La ventana de 12-16 h de QIAGEN es a 37°C y no se aplica. ' + CITE.qiagen);
        return;
      }
      if (!near(temp.c, 37)) {
        add('I-CLOCK-OVERNIGHT', 'info', step.line, step.id + ': el cultivo de noche está a ' + temp.c + '°C. La ventana de 12-16 h de QIAGEN es a 37°C y no se aplica a esta temperatura. ' + CITE.qiagen);
        return;
      }
      if (step.seconds == null) {
        add('I-CLOCK-OVERNIGHT', 'info', step.line, step.id + ': el cultivo de noche está a 37°C y no tiene una duración comparable con las 12-16 h de QIAGEN. ' + CITE.qiagen);
        return;
      }
      if (step.seconds > OVERNIGHT_MAX_S + 1e-6) {
        note('plasmid-loss');
        add('W-CLOCK-OVERNIGHT', 'warning', step.line, step.id + ': cultivo de noche de «' + (step.durationRaw || pretty(step.seconds)) + '» a 37°C, por encima de las 12-16 h. QIAGEN dice que pasar de 16 h no se recomienda porque las células empiezan a lisarse y el rendimiento de plásmido puede bajar, y que un cultivo sobrecrecido tiene células lisadas y ADN degradado. No dan una cifra y este módulo no predice un rendimiento. El sobrecrecimiento es esa consecuencia. ' + HEURISTICS['plasmid-loss'] + ' ' + CITE.qiagen);
      } else if (step.seconds < OVERNIGHT_MIN_S - 1e-6) {
        add('W-CLOCK-OVERNIGHT', 'warning', step.line, step.id + ': cultivo de noche de «' + (step.durationRaw || pretty(step.seconds)) + '» a 37°C, por debajo de las 12-16 h. QIAGEN asocia esa ventana con la cosecha y dice que cosechar antes puede bajar el rendimiento por una densidad celular menor. No es sobrecrecimiento y no es una predicción de rendimiento. ' + CITE.qiagen);
      }
    });

    steps.forEach(function (step, i) {
      if (step.typeNorm !== 'plate') return;
      const kind = selectionKind(step.selection);
      if (!kind) return;
      const anc = ancestorsOf(i, graph.preds);
      const recoveries = [];
      anc.forEach(function (at) {
        if (steps[at].typeNorm === 'recovery') recoveries.push(steps[at]);
      });
      if (kind === 'kan') {
        if (!recoveries.length) {
          add('W-CLOCK-RECOVERY', 'warning', step.line, step.id + ': la placa es kanamicina y no hay un paso de recuperación antes de sembrar. Pope y Kent vieron que sembrar kanamicina sin la recuperación de su protocolo estándar (30-60 min) daba de media un 30% de las colonias. Ese 30% es su medida, no una predicción de este módulo. La kanamicina necesita esa expresión previa; la ampicilina, no, en esa siembra. ' + CITE.pope);
        } else if (!recoveries.some(function (item) { return item.seconds != null && item.seconds >= KAN_MIN_S - 1e-6; })) {
          const written = recoveries[0].durationRaw || pretty(recoveries[0].seconds);
          add('W-CLOCK-RECOVERY', 'warning', step.line, step.id + ': la recuperación antes de la kanamicina dura «' + written + '», por debajo de los 30-60 min del protocolo estándar de Pope y Kent. 30 min es el extremo que ellos escriben, no un umbral nuevo. ' + CITE.pope);
        }
      } else if (kind === 'cam') {
        if (!recoveries.length) {
          note('cam-may');
          add('W-CLOCK-RECOVERY', 'warning', step.line, step.id + ': la placa es cloranfenicol y no hay un paso de recuperación antes de sembrar. ' + HEURISTICS['cam-may'] + ' ' + CITE.neb + ' ' + CITE.pope);
        }
      } else if ((kind === 'amp' || kind === 'carb') && !recoveries.length) {
        const carb = kind === 'carb';
        if (carb) note('carb-as-amp');
        add('I-CLOCK-AMP', 'info', step.line, step.id + ': la placa es ' + (carb ? 'carbenicilina' : 'ampicilina') + ' y no hay recuperación antes de sembrar. NEB dice que un antibiótico distinto de la ampicilina puede exigir outgrowth. Pope y Kent no vieron ventaja del outgrowth para la ampicilina. Hanahan sí incuba 60 min para expresar la resistencia, sin separar el marcador. Este aviso no es un fallo.' + (carb ? ' ' + HEURISTICS['carb-as-amp'] : '') + ' ' + CITE.neb + ' ' + CITE.pope + ' ' + CITE.hanahan);
      }
    });

    steps.forEach(function (step) {
      if (step.typeNorm !== 'recovery' || !step.medium) return;
      if (mediumKind(step.medium) === 'soc') return;
      add('I-CLOCK-SOC', 'info', step.line, step.id + ': la recuperación está en «' + step.medium + '», no en SOC. Hanahan y Froger añaden SOC. NEB escribe que SOC da el doble de eficiencia de transformación que LB; ese factor no se usa aquí como corte. ' + CITE.hanahan + ' ' + CITE.froger + ' ' + CITE.neb);
    });

    steps.forEach(function (step, i) {
      step.incompatible.forEach(function (token) {
        const upstream = [];
        for (let k = 0; k < steps.length; k += 1) {
          if (k === i) continue;
          if (!tokenMatches(steps[k], token)) continue;
          if (!ancestorsOf(i, graph.preds).has(k)) continue;
          upstream.push(k);
        }
        const judged = upstream.filter(function (at) {
          const cls = enzymeClassOf(steps[at]);
          return cls === 'ligase' || cls === 'restriction' || cls === 'phosphatase' || cls === 'dpni';
        });
        if (!judged.length) {
          add('I-CLOCK-ENZYME', 'info', step.line, step.id + ': incompatible «' + token + '» no es una ligasa, una restrictasa, una fosfatasa ni DpnI aguas arriba, o no hay un paso anterior con esa enzima. Esta regla solo juzga esas cuatro, y solo si el protocolo declara la incompatibilidad. Es informativo y no es un error.');
          return;
        }
        judged.forEach(function (at) {
          if (reachesWithoutCleanup(at, i, steps, graph.succs)) {
            add('E-CLOCK-ENZYME', 'error', step.line, step.id + ': declara incompatible con «' + token + '» (' + steps[at].id + ') y entre los dos no hay un paso de inactivación térmica ni de limpieza en todos los caminos. La incompatibilidad es la que el protocolo escribe. Este módulo no predice actividad residual ni una vida media.');
          }
        });
      });
    });

    let stretch = [];
    function closeStretch() {
      if (!stretch.length) return;
      const pending = stretch;
      stretch = [];
      if (pending.some(function (step) { return step.seconds == null; })) return;
      const sum = pending.reduce(function (acc, step) { return acc + step.seconds; }, 0);
      const names = pending.map(function (step) { return step.id; }).join(', ');
      const line = pending[0].line;
      if (sum >= CHAIN_S - 1e-6) {
        note('chain-4h');
        add('W-CLOCK-CHAIN', 'warning', line, names + ': tramo de ' + pretty(sum) + ' sin ninguna pausa declarada. ' + HEURISTICS['chain-4h']);
      }
      const last = pending[pending.length - 1];
      if (last.anchor == null) return;
      const end = last.anchor + last.seconds;
      const mod = ((end % DAY_S) + DAY_S) % DAY_S;
      if (mod < DAWN_END_S) {
        note('dawn-6');
        add('W-CLOCK-DAWN', 'warning', line, names + ': el tramo continuo termina a las ' + formatClock(end) + '. ' + HEURISTICS['dawn-6']);
      }
    }
    steps.forEach(function (step) {
      if (admitsPause(step)) closeStretch();
      else stretch.push(step);
    });
    closeStretch();

    const timed = steps.length > 0 && steps.every(function (step) { return step.seconds != null; });
    let totalSeconds = null;
    let criticalSeconds = null;
    let handsSeconds = null;
    let incubationSeconds = null;
    if (cycle) {
      add('W-CLOCK-GAP', 'warning', parsed.line || 1, 'hay un ciclo en after y el camino crítico no se calcula. No se publica una suma.');
    } else if (timed) {
      totalSeconds = steps.reduce(function (acc, step) { return acc + step.seconds; }, 0);
      const memo = new Array(steps.length);
      function longest(i) {
        if (memo[i] != null) return memo[i];
        let best = 0;
        graph.preds[i].forEach(function (p) {
          const len = longest(p);
          if (len > best) best = len;
        });
        memo[i] = best + steps[i].seconds;
        return memo[i];
      }
      criticalSeconds = 0;
      for (let i = 0; i < steps.length; i += 1) {
        const len = longest(i);
        if (len > criticalSeconds) criticalSeconds = len;
      }
      handsSeconds = 0;
      incubationSeconds = 0;
      let openSeconds = 0;
      const openIds = [];
      steps.forEach(function (step) {
        const kind = bucket(step);
        if (kind === 'hands') handsSeconds += step.seconds;
        else if (kind === 'incubation') incubationSeconds += step.seconds;
        else {
          openSeconds += step.seconds;
          openIds.push(step.id);
        }
      });
      const parallel = criticalSeconds + 1e-6 < totalSeconds;
      add('I-CLOCK-PATH', 'info', parsed.line || 1, 'Tiempo total ' + pretty(totalSeconds) + '. Manos ' + pretty(handsSeconds) + '. Incubación ' + pretty(incubationSeconds) + '.' + (openSeconds > 0 ? ' Sin clasificar ' + pretty(openSeconds) + '.' : '') + ' Camino crítico ' + pretty(criticalSeconds) + '.' + (parallel ? ' El camino crítico es más corto que la suma porque hay ramas en paralelo.' : ''));
      if (openIds.length) {
        add('I-CLOCK-HANDS', 'info', steps.find(function (step) { return openIds.indexOf(step.id) >= 0; }).line, 'Estos pasos tienen duración y no declaran si son tiempo de manos o de incubación: ' + openIds.join(', ') + '. Entran en el total y en el camino crítico, y no en ninguno de los dos sumandos. No se adivina el reparto.');
      }
    }

    return {
      version: VERSION,
      applicable: true,
      steps: steps.map(function (step) {
        return { id: step.id, type: step.typeNorm, line: step.line, seconds: step.seconds };
      }),
      totalSeconds: totalSeconds,
      criticalSeconds: criticalSeconds,
      handsSeconds: handsSeconds,
      incubationSeconds: incubationSeconds,
      diagnostics: diagnostics,
      heuristics: heuristics,
    };
  }

  function evaluate(input) {
    if (typeof input === 'string') return judge(parseSource(input));
    if (input == null || typeof input !== 'object') return blank();
    return judge(fromObject(input));
  }

  function evaluateSource(text) {
    return evaluate(text);
  }

  return {
    VERSION: VERSION,
    CITE: CITE,
    HEURISTICS: HEURISTICS,
    PULSES: PULSES,
    CHAIN_S: CHAIN_S,
    DAWN_END_S: DAWN_END_S,
    OVERNIGHT_MIN_S: OVERNIGHT_MIN_S,
    OVERNIGHT_MAX_S: OVERNIGHT_MAX_S,
    evaluate: evaluate,
    evaluateSource: evaluateSource,
    parseSource: parseSource,
  };
});
