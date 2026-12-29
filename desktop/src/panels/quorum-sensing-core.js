/* Auditoría local de quorum sensing y comunicación celular declarada.
   Es una comprobación de coherencia de un diseño declarado:
   sintasa, señal, receptor y promotor. No predice concentraciones,
   no calcula vidas medias y no valida en laboratorio húmedo.
   Heurística local, sin red.

   Apertura:
   - bloque explícito `quorum_sensing`, `cell_signaling`,
     `cell_communication` o `qs` (con o sin nombre) que declare
     contenido real en campos reconocidos.
   Un bloque vacío, un bloque comentado, un `gene`, un `circuit`
   o un diseño general no la abren.

   Campos leídos:
   - sintasa: `synthase:`, `luxI:`, `lasI:`, `rhlI:`, `sender:`
   - receptor: `receptor:`, `luxR:`, `lasR:`, `sdiA:`
   - señal: `signal:`, `ahl:`, `hsl:`, `autoinducer:`
   - inductor externo: `external_signal:`, `exogenous:`, `inducer:`
   - promotor: `promoter:`, `qs_promoter:`
   - promotor de la sintasa: `synthase_promoter:`
   - huésped: `host:`, `organism:`, `chassis:`, `strain:`
   - consorcio: `consortium:`, bloques `population`
   - degradador: `degrader:`, `aiiA:`, `intent:`
   - pH, medio, formato, incubación, umbral, sistema peptídico

   Un valor puede ir entre comillas o desnudo. Los comentarios
   se anulan primero. La llave `{` puede ir en la línea siguiente.
   Un valor desnudo se corta en `^[ \t]+(?:<claves>)\s*[:=]`.
   El cierre ignora `}` dentro de comillas. Los nombres de gen
   se reconocen sin distinguir mayúsculas; un sufijo numérico
   como LuxR3 cuenta como LuxR. Piezas desconocidas no son error.

   Pares canónicos:
   - LuxI/LuxR: 3-oxo-C6-HSL
   - LasI/LasR: 3-oxo-C12-HSL
   - RhlI/RhlR: C4-HSL
   - TraI/TraR: 3-oxo-C8-HSL
   - CinI/CinR: 3-OH-C14:1-HSL (CinI produce sobre todo esa
     AHL C14 hidroxilada e insaturada, u otras C14 relacionadas)
   - EsaI/EsaR: 3-oxo-C6-HSL; EsaR reprime sin ligando y se
     desreprime con él. LuxR y EsaR comparten señal, no lógica.
   - BjaI/BjaR: isovaleryl-HSL (IV-HSL). pC-HSL es la señal
     de RpaI/RpaR, no de BjaI.

   Comprobaciones, solo cuando el dato necesario está declarado:
   - E-QS-PAIR: sintasa, señal y receptor de sistemas distintos.
   - W-QS-CROSS: dos canales con cadena acilo a ≤2 carbonos y
     la misma modificación oxo/hidroxi. Riesgo posible, no certeza.
   - E-QS-HOST / W-QS-HOST: QS endógeno, SdiA, AHL en Gram-positivo
     o levadura sin piezas heterólogas, péptido agr/ComX en
     Gram-negativo. SdiA no es error. Un huésped desconocido no
     produce error.
   - W-QS-LACTONOLYSIS: pH ≥ 7,5 combinado con cadena corta o
     incubación larga. Una cadena corta a pH neutro no avisa sola.
   - W-QS-DEGRADER: AiiA, AttM, PvdQ, AhlD. Si el diseño declara
     limpieza intencional de la señal, queda en info o en silencio.
   - W-QS-FEEDBACK: sintasa bajo su propio promotor activado.
     Suele ser intencional. Una activación mutua no es error
     de topología.
   - W-QS-THRESHOLD / W-QS-DIFFUSION: AHL de cadena ≥ C12 en
     medio sólido o en consorcio, solo si esos datos están
     declarados.
   - I-QS: resumen cuando no hay errores ni avisos.

   Literatura:
   - Fuqua WC, Winans SC, Greenberg EP. 1994. J Bacteriol
     176:269-275. doi:10.1128/jb.176.2.269-275.1994.
   - Pearson JP et al. 1994. Proc Natl Acad Sci USA 91:197-201.
     LasI/LasR y 3-oxo-C12-HSL; RhlI/RhlR y C4-HSL.
   - Lithgow JK et al. 2000. Mol Microbiol 37:81-97.
     CinI produce sobre todo 3-OH-C14:1-HSL.
   - Minogue TD et al. 2002. Mol Microbiol 44:1625-1635.
     EsaR reprime sin 3-oxo-C6-HSL.
   - Lindemann A et al. 2011. Proc Natl Acad Sci USA 108:16765-16770.
     BjaI produce isovaleryl-HSL.
   - Schaefer AL et al. 2008. J Bacteriol 190:3498-3507.
     RpaI produce p-coumaroyl-HSL.
   - Yates EA et al. 2002. Infect Immun 70:5635-5646.
     La lactonólisis de AHL aumenta con pH alcalino y es más
     rápida en cadenas cortas.
   - Dong YH et al. 2000. Proc Natl Acad Sci USA 97:3526-3531.
     AiiA hidroliza AHL.

   Diagnósticos (source QuorumSensing):
   - E-QS-PAIR, E-QS-HOST
   - W-QS-CROSS, W-QS-HOST, W-QS-LACTONOLYSIS, W-QS-DEGRADER,
     W-QS-FEEDBACK, W-QS-THRESHOLD, W-QS-DIFFUSION
   - I-QS, I-QS-HOST, I-QS-FEEDBACK, I-QS-DEGRADER, I-QS-ESAR

   Límites: no predice concentraciones, no calcula vidas medias,
   no diseña circuitos. Heurística local, sin red, sin validación
   en laboratorio húmedo. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynBioQuorumSensing = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FUQUA = 'Fuqua WC, Winans SC, Greenberg EP. 1994. J Bacteriol 176:269-275. doi:10.1128/jb.176.2.269-275.1994: LuxI/LuxR y la señal 3-oxo-C6-HSL.';
  const PEARSON = 'Pearson JP et al. 1994. Proc Natl Acad Sci USA 91:197-201: LasI/LasR usa 3-oxo-C12-HSL y RhlI/RhlR usa C4-HSL.';
  const LITHGOW = 'Lithgow JK et al. 2000. Mol Microbiol 37:81-97: CinI produce sobre todo 3-OH-C14:1-HSL, una AHL C14 hidroxilada e insaturada.';
  const MINOGUE = 'Minogue TD et al. 2002. Mol Microbiol 44:1625-1635: EsaR reprime sin 3-oxo-C6-HSL y se desreprime con el ligando; LuxR activa con la misma señal.';
  const LINDEMANN = 'Lindemann A et al. 2011. Proc Natl Acad Sci USA 108:16765-16770: BjaI produce isovaleryl-HSL (IV-HSL), no p-coumaroyl-HSL.';
  const SCHAEFER = 'Schaefer AL et al. 2008. J Bacteriol 190:3498-3507: RpaI produce p-coumaroyl-HSL; esa señal no es la de BjaI.';
  const YATES = 'Yates EA et al. 2002. Infect Immun 70:5635-5646: la lactonólisis de AHL aumenta a pH alcalino y es más rápida en cadenas cortas. Esta auditoría no inventa vidas medias.';
  const DONG = 'Dong YH et al. 2000. Proc Natl Acad Sci USA 97:3526-3531: AiiA hidroliza AHL.';
  const LIMIT = 'Límites: no predice concentraciones, no calcula vidas medias, no diseña circuitos. Heurística local, sin red, sin validación en laboratorio húmedo.';

  const CITE = {
    fuqua: FUQUA,
    pearson: PEARSON,
    lithgow: LITHGOW,
    minogue: MINOGUE,
    lindemann: LINDEMANN,
    schaefer: SCHAEFER,
    yates: YATES,
    dong: DONG,
    limit: LIMIT,
  };

  const FIELD_KEYS = {
    synthase: true, luxi: true, lasi: true, rhli: true, trai: true, cini: true, esai: true, bjai: true,
    sender: true, synthase_b: true, synthase2: true,
    receptor: true, luxr: true, lasr: true, rhlr: true, trar: true, cinr: true, esar: true, bjar: true,
    sdia: true, receiver: true, receptor_b: true, receptor2: true,
    signal: true, ahl: true, hsl: true, autoinducer: true, signal_b: true, signal2: true,
    external_signal: true, exogenous: true, inducer: true, external: true,
    promoter: true, qs_promoter: true, synthase_promoter: true, promoter_b: true,
    host: true, organism: true, chassis: true, strain: true,
    consortium: true, populations: true, role: true, population: true,
    degrader: true, aiia: true, attm: true, pvdq: true, ahld: true, intent: true, clearing: true,
    ph: true, medium: true, media: true, format: true, agar: true,
    incubation: true, duration: true, time: true, protocol: true,
    threshold: true, od_threshold: true, density: true,
    system: true, peptide: true, agr: true, comx: true,
    repressor: true, feedback: true, channel: true, channel_b: true,
    name: true, note: true,
  };

  const OPEN_KEYS = {
    synthase: true, luxi: true, lasi: true, rhli: true, trai: true, cini: true, esai: true, bjai: true,
    sender: true, synthase_b: true, synthase2: true,
    receptor: true, luxr: true, lasr: true, rhlr: true, trar: true, cinr: true, esar: true, bjar: true,
    sdia: true, receiver: true, receptor_b: true, receptor2: true,
    signal: true, ahl: true, hsl: true, autoinducer: true, signal_b: true, signal2: true,
    external_signal: true, exogenous: true, inducer: true, external: true,
    promoter: true, qs_promoter: true, synthase_promoter: true, promoter_b: true,
    host: true, organism: true, chassis: true, strain: true,
    consortium: true, populations: true, role: true,
    degrader: true, aiia: true, attm: true, pvdq: true, ahld: true, intent: true, clearing: true,
    ph: true, medium: true, media: true, format: true,
    incubation: true, duration: true, time: true,
    threshold: true, od_threshold: true, density: true,
    system: true, peptide: true, agr: true, comx: true,
    repressor: true, feedback: true, channel: true, channel_b: true,
  };

  const SYSTEMS = [
    { id: 'lux', synthase: 'luxi', receptor: 'luxr', signal: 'oxo6', chain: 6, mod: 'oxo', logic: 'activator', label: 'LuxI/LuxR', signalLabel: '3-oxo-C6-HSL' },
    { id: 'las', synthase: 'lasi', receptor: 'lasr', signal: 'oxo12', chain: 12, mod: 'oxo', logic: 'activator', label: 'LasI/LasR', signalLabel: '3-oxo-C12-HSL' },
    { id: 'rhl', synthase: 'rhli', receptor: 'rhlr', signal: 'c4', chain: 4, mod: 'plain', logic: 'activator', label: 'RhlI/RhlR', signalLabel: 'C4-HSL' },
    { id: 'tra', synthase: 'trai', receptor: 'trar', signal: 'oxo8', chain: 8, mod: 'oxo', logic: 'activator', label: 'TraI/TraR', signalLabel: '3-oxo-C8-HSL' },
    { id: 'cin', synthase: 'cini', receptor: 'cinr', signal: 'oh14', chain: 14, mod: 'hydroxy', logic: 'activator', label: 'CinI/CinR', signalLabel: '3-OH-C14:1-HSL' },
    { id: 'esa', synthase: 'esai', receptor: 'esar', signal: 'oxo6', chain: 6, mod: 'oxo', logic: 'repressor', label: 'EsaI/EsaR', signalLabel: '3-oxo-C6-HSL' },
    { id: 'bja', synthase: 'bjai', receptor: 'bjar', signal: 'iv', chain: 5, mod: 'branched', logic: 'activator', label: 'BjaI/BjaR', signalLabel: 'isovaleryl-HSL' },
    { id: 'rpa', synthase: 'rpai', receptor: 'rpar', signal: 'pc', chain: 0, mod: 'aryl', logic: 'activator', label: 'RpaI/RpaR', signalLabel: 'pC-HSL' },
  ];

  const DEGRADERS = { aiia: true, attm: true, pvdq: true, ahld: true };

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
    return String(raw || '').replace(/[|+\s,;\-\/^:]+/g, '');
  }

  function nameTokens(raw) {
    const folded = String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/α/g, 'a')
      .replace(/β/g, 'b');
    return folded.split(/[^a-z0-9]+/).filter(Boolean);
  }

  function compactName(raw) {
    return nameTokens(raw).join('');
  }

  function geneKey(raw) {
    return compactName(raw).replace(/\d+$/g, '');
  }

  function hasToken(tokens, name) {
    for (let i = 0; i < tokens.length; i += 1) {
      if (tokens[i] === name) return true;
    }
    return false;
  }

  function hasAny(tokens, names) {
    for (let i = 0; i < names.length; i += 1) {
      if (hasToken(tokens, names[i])) return true;
    }
    return false;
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
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      i = bareValueEnd(body, i);
      const raw = body.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function stripNestedPopulations(body) {
    let out = '';
    let i = 0;
    const nested = [];
    while (i < body.length) {
      const slice = body.slice(i);
      const match = /^\s*population(?:\s+([A-Za-z_][\w]*))?\s*\{/i.exec(slice);
      if (match && (i === 0 || /[\n{;]/.test(body[i - 1]) || /\s/.test(body[i]))) {
        const braceAt = i + match[0].lastIndexOf('{');
        const end = blockEnd(body, braceAt);
        nested.push({
          name: match[1] || '',
          body: body.slice(braceAt, end),
        });
        out += body.slice(i, i).replace(/[^\n]/g, ' ');
        for (let k = i; k < end; k += 1) out += body[k] === '\n' ? '\n' : ' ';
        i = end;
        continue;
      }
      out += body[i];
      i += 1;
    }
    return { body: out, nested: nested };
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

  function truthy(raw) {
    const token = String(raw || '').trim().toLowerCase();
    return token === 'true' || token === 'yes' || token === '1' || token === 'si' || token === 'sí' || token === 'on';
  }

  function parseNumber(raw) {
    const text = String(raw || '').trim().replace(',', '.');
    const match = /-?\d+(?:\.\d+)?/.exec(text);
    if (!match) return null;
    const value = Number(match[0]);
    return isFinite(value) ? value : null;
  }

  function parseHours(raw) {
    const text = String(raw || '').trim().toLowerCase();
    if (!text) return null;
    if (/overnight|noche|o\/n/.test(text)) return 16;
    const value = parseNumber(text);
    if (value == null) return null;
    if (/\bmin/.test(text)) return value / 60;
    if (/\bd(ay|ias|ías)?\b/.test(text)) return value * 24;
    return value;
  }

  function parsePh(raw) {
    const text = String(raw || '');
    const labeled = /pH\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i.exec(text);
    if (labeled) return Number(labeled[1].replace(',', '.'));
    return parseNumber(text);
  }

  function classifySignal(raw) {
    const compact = compactName(raw).replace(/hsl|ahl/g, '');
    const text = String(raw || '').toLowerCase();
    if (!declaredContent(raw)) return null;
    if (/isovaleryl|ivhsl|\biv\b|branched/.test(text) || compact === 'iv' || compact.indexOf('isovaleryl') >= 0) {
      return { id: 'iv', chain: 5, mod: 'branched', label: 'isovaleryl-HSL', known: true };
    }
    if (/p-?coumaroyl|pchsl|\bpc\b/.test(text) || compact === 'pc' || compact.indexOf('coumaroyl') >= 0) {
      return { id: 'pc', chain: 0, mod: 'aryl', label: 'pC-HSL', known: true };
    }
    if (/3-?oh-?c14|3ohc14|ohc14|c14:1|hydroxyc14/.test(compact) || /3-oh-c14|c14:1/.test(text)) {
      return { id: 'oh14', chain: 14, mod: 'hydroxy', label: '3-OH-C14:1-HSL', known: true };
    }
    const oxo = /3-?oxo|3o|oxo/.test(compact) || /3-oxo|oxo-c/.test(text);
    const hydroxy = /3-?oh|hydroxy/.test(compact) || /3-oh|hydroxy/.test(text);
    const chainMatch = /c\s*(\d{1,2})/i.exec(String(raw || '')) || /(?:oxo|oh)?c(\d{1,2})/.exec(compact);
    if (chainMatch) {
      const chain = Number(chainMatch[1]);
      if (chain >= 4 && chain <= 18) {
        const mod = oxo ? 'oxo' : hydroxy ? 'hydroxy' : 'plain';
        const id = (oxo ? 'oxo' : hydroxy ? 'oh' : 'c') + chain;
        return { id: id, chain: chain, mod: mod, label: String(raw).trim(), known: true };
      }
    }
    if (/^(true|yes|1|si|sí)$/i.test(String(raw || '').trim())) {
      return { id: 'declared', chain: null, mod: '', label: 'señal externa declarada', known: false, externalFlag: true };
    }
    return { id: compact || 'unknown', chain: null, mod: '', label: String(raw).trim(), known: false };
  }

  function systemOfGene(raw) {
    const key = geneKey(raw);
    if (!key) return null;
    for (let i = 0; i < SYSTEMS.length; i += 1) {
      if (SYSTEMS[i].synthase === key || SYSTEMS[i].receptor === key) return SYSTEMS[i];
    }
    if (key === 'sdia') return { id: 'sdia', synthase: '', receptor: 'sdia', signal: '', chain: null, mod: '', logic: 'orphan', label: 'SdiA', signalLabel: '' };
    return null;
  }

  function systemOfSignal(signal) {
    if (!signal || !signal.known) return null;
    for (let i = 0; i < SYSTEMS.length; i += 1) {
      if (SYSTEMS[i].signal === signal.id) return SYSTEMS[i];
      if (SYSTEMS[i].chain === signal.chain && SYSTEMS[i].mod === signal.mod && signal.chain) return SYSTEMS[i];
    }
    return null;
  }

  function signalsCompatible(a, b) {
    if (!a || !b) return true;
    if (!a.known || !b.known) return true;
    if (a.id === b.id) return true;
    if (a.chain && b.chain && a.chain === b.chain && a.mod === b.mod) return true;
    if ((a.id === 'oxo6' && b.chain === 6 && b.mod === 'oxo') || (b.id === 'oxo6' && a.chain === 6 && a.mod === 'oxo')) return true;
    return false;
  }

  function hostInfo(raw) {
    const tokens = nameTokens(raw);
    const compact = tokens.join('');
    if (!tokens.length) return { kind: '', gram: '', known: false, endogenous: '', sdia: false };
    const ecoli = hasAny(tokens, ['escherichia', 'ecoli', 'k12', 'bl21', 'dh5a', 'dh5alpha', 'mg1655', 'top10', 'dh10b', 'jm109'])
      || (hasToken(tokens, 'e') && hasToken(tokens, 'coli'));
    if (ecoli) return { kind: 'ecoli', gram: 'neg', known: true, endogenous: '', sdia: true };
    if (hasAny(tokens, ['aeruginosa', 'pao1', 'pa14']) || compact.indexOf('paeruginosa') >= 0 || (hasToken(tokens, 'p') && hasToken(tokens, 'aeruginosa'))) {
      return { kind: 'paeruginosa', gram: 'neg', known: true, endogenous: 'las/rhl', sdia: false };
    }
    if (hasAny(tokens, ['fischeri', 'aliivibrio']) || compact.indexOf('vfischeri') >= 0 || (hasToken(tokens, 'v') && hasToken(tokens, 'fischeri'))) {
      return { kind: 'vfischeri', gram: 'neg', known: true, endogenous: 'lux', sdia: false };
    }
    if (hasAny(tokens, ['tumefaciens', 'agrobacterium', 'rhizobium']) && (hasAny(tokens, ['tumefaciens', 'agrobacterium']) || compact.indexOf('atumefaciens') >= 0)) {
      return { kind: 'atumefaciens', gram: 'neg', known: true, endogenous: 'tra', sdia: false };
    }
    if (hasAny(tokens, ['subtilis', 'bacillus', 'staphylococcus', 'aureus', 'lactococcus', 'lactis', 'streptomyces', 'glutamicum', 'listeria', 'enterococcus'])
      || compact.indexOf('bsubtilis') >= 0) {
      return { kind: 'grampos', gram: 'pos', known: true, endogenous: 'peptide', sdia: false };
    }
    if (hasAny(tokens, ['cerevisiae', 'saccharomyces', 'pastoris', 'komagataella', 'pombe', 'yeast', 'scerevisiae'])
      || (hasToken(tokens, 's') && hasToken(tokens, 'cerevisiae'))) {
      return { kind: 'yeast', gram: '', known: true, endogenous: '', sdia: false };
    }
    if (hasAny(tokens, ['putida', 'vibrio', 'pseudomonas', 'salmonella', 'rhizobium', 'sinorhizobium'])) {
      return { kind: 'gramneg', gram: 'neg', known: true, endogenous: '', sdia: false };
    }
    return { kind: 'unknown', gram: '', known: false, endogenous: '', sdia: false };
  }

  function isSolid(raw) {
    return /agar|solid|placa|plate|colony|colonia/i.test(String(raw || ''));
  }

  function isClearingIntent(raw) {
    return /clear|quench|degrad|limpia|silence|intentional|intencional|signal_clearing/i.test(String(raw || ''));
  }

  function isPeptideSystem(raw) {
    return /^(agr|comx|com|peptide|aip)$/i.test(geneKey(raw)) || /\b(agr|comx|aip)\b/i.test(String(raw || ''));
  }

  function promoterKey(raw) {
    return compactName(raw).replace(/^p/, '');
  }

  function collectDocumentContext(source) {
    const ctx = { ph: null, medium: '', format: '', hours: null };
    const phField = /(?:^|[\n{;])\s*(?:pH|ph)\s*[:=]\s*([^\n;]+)/i.exec(source);
    if (phField) ctx.ph = parsePh(phField[1]);
    const mediumField = /(?:^|[\n{;])\s*(?:medium|media|growth_medium|medio)\s*[:=]\s*([^\n;]+)/i.exec(source);
    if (mediumField) {
      ctx.medium = cleanToken(mediumField[1]);
      if (ctx.ph == null) ctx.ph = parsePh(ctx.medium);
      if (isSolid(ctx.medium)) ctx.format = 'solid';
    }
    const formatField = /(?:^|[\n{;])\s*format\s*[:=]\s*([^\n;]+)/i.exec(source);
    if (formatField && isSolid(formatField[1])) ctx.format = 'solid';
    const durations = [];
    const durationRe = /(?:^|[\n{;])\s*(?:duration|incubation|time)\s*[:=]\s*([^\n;]+)/gi;
    let match;
    while ((match = durationRe.exec(source))) {
      const hours = parseHours(match[1]);
      if (hours != null) durations.push(hours);
    }
    if (durations.length) ctx.hours = Math.max.apply(null, durations);
    return ctx;
  }

  function emptyChannel() {
    return {
      synthases: [],
      receptors: [],
      signals: [],
      promoters: [],
      synthasePromoters: [],
      hosts: [],
      degraders: [],
      roles: [],
      intents: [],
      systems: [],
      external: false,
      consortium: false,
      ph: null,
      medium: '',
      format: '',
      hours: null,
      threshold: '',
    };
  }

  function applyField(channel, field) {
    const value = cleanToken(field.raw);
    if (!declaredContent(value) && field.key !== 'external_signal' && field.key !== 'consortium') return false;
    const key = field.key;
    if (key === 'synthase' || key === 'luxi' || key === 'lasi' || key === 'rhli' || key === 'trai' || key === 'cini' || key === 'esai' || key === 'bjai' || key === 'sender' || key === 'synthase_b' || key === 'synthase2') {
      channel.synthases.push(value);
      return true;
    }
    if (key === 'receptor' || key === 'luxr' || key === 'lasr' || key === 'rhlr' || key === 'trar' || key === 'cinr' || key === 'esar' || key === 'bjar' || key === 'sdia' || key === 'receiver' || key === 'receptor_b' || key === 'receptor2') {
      channel.receptors.push(value);
      return true;
    }
    if (key === 'signal' || key === 'ahl' || key === 'hsl' || key === 'autoinducer' || key === 'signal_b' || key === 'signal2') {
      channel.signals.push(value);
      return true;
    }
    if (key === 'external_signal' || key === 'exogenous' || key === 'inducer' || key === 'external') {
      channel.external = true;
      if (declaredContent(value) && !/^(true|yes|1|si|sí)$/i.test(value)) channel.signals.push(value);
      return true;
    }
    if (key === 'promoter' || key === 'qs_promoter' || key === 'promoter_b') {
      channel.promoters.push(value);
      return true;
    }
    if (key === 'synthase_promoter') {
      channel.synthasePromoters.push(value);
      return true;
    }
    if (key === 'host' || key === 'organism' || key === 'chassis' || key === 'strain') {
      channel.hosts.push(value);
      return true;
    }
    if (key === 'degrader' || key === 'aiia' || key === 'attm' || key === 'pvdq' || key === 'ahld') {
      channel.degraders.push(key === 'degrader' ? value : key);
      return true;
    }
    if (key === 'intent' || key === 'clearing') {
      channel.intents.push(value || key);
      return true;
    }
    if (key === 'role') {
      channel.roles.push(value);
      return true;
    }
    if (key === 'consortium' || key === 'populations') {
      channel.consortium = truthy(value) || declaredContent(value);
      return true;
    }
    if (key === 'ph') {
      channel.ph = parsePh(value);
      return channel.ph != null;
    }
    if (key === 'medium' || key === 'media') {
      channel.medium = value;
      if (channel.ph == null) channel.ph = parsePh(value);
      if (isSolid(value)) channel.format = 'solid';
      return true;
    }
    if (key === 'format' || key === 'agar') {
      channel.format = value;
      return true;
    }
    if (key === 'incubation' || key === 'duration' || key === 'time') {
      channel.hours = parseHours(value);
      return channel.hours != null || declaredContent(value);
    }
    if (key === 'threshold' || key === 'od_threshold' || key === 'density') {
      channel.threshold = value;
      return true;
    }
    if (key === 'system' || key === 'peptide' || key === 'agr' || key === 'comx') {
      channel.systems.push(key === 'system' || key === 'peptide' ? value : key);
      return true;
    }
    if (key === 'feedback' || key === 'repressor' || key === 'channel' || key === 'channel_b' || key === 'note') {
      return declaredContent(value);
    }
    return false;
  }

  function mergeChannel(target, extra) {
    ['synthases', 'receptors', 'signals', 'promoters', 'synthasePromoters', 'hosts', 'degraders', 'roles', 'intents', 'systems'].forEach(function (key) {
      extra[key].forEach(function (item) { target[key].push(item); });
    });
    if (extra.external) target.external = true;
    if (extra.consortium) target.consortium = true;
    if (target.ph == null && extra.ph != null) target.ph = extra.ph;
    if (!target.medium && extra.medium) target.medium = extra.medium;
    if (!target.format && extra.format) target.format = extra.format;
    if (target.hours == null && extra.hours != null) target.hours = extra.hours;
    if (!target.threshold && extra.threshold) target.threshold = extra.threshold;
  }

  function channelFromBody(body) {
    const split = stripNestedPopulations(body);
    const channel = emptyChannel();
    let opened = false;
    readFields(split.body).forEach(function (field) {
      if (applyField(channel, field) && OPEN_KEYS[field.key]) opened = true;
    });
    const populations = [];
    split.nested.forEach(function (nested) {
      const pop = emptyChannel();
      let popOpened = false;
      readFields(nested.body).forEach(function (field) {
        if (applyField(pop, field) && OPEN_KEYS[field.key]) popOpened = true;
      });
      if (nested.name) pop.roles.push(nested.name);
      if (popOpened) {
        opened = true;
        populations.push(pop);
        mergeChannel(channel, pop);
      }
    });
    if (populations.length > 1) channel.consortium = true;
    return { channel: channel, populations: populations, opened: opened };
  }

  function parseSource(text) {
    const source = uncomment(text);
    const designs = [];
    const open = /^\s*(quorum_sensing|cell_signaling|cell_communication|qs)(?:\s+([A-Za-z_][\w]*))?\s*\{/gim;
    let match;
    while ((match = open.exec(source))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      const end = blockEnd(source, braceAt);
      const body = source.slice(braceAt, end);
      open.lastIndex = end;
      const parsed = channelFromBody(body);
      if (!parsed.opened) continue;
      designs.push({
        kind: match[1].toLowerCase(),
        name: match[2] || '',
        line: lineOf(source, match.index),
        channel: parsed.channel,
        populations: parsed.populations,
        body: body,
      });
    }
    return { designs: designs, source: source, context: collectDocumentContext(source) };
  }

  function uniqueKnownSystems(names, role) {
    const found = [];
    names.forEach(function (name) {
      const sys = systemOfGene(name);
      if (!sys) return;
      if (role === 'synthase' && sys.synthase && geneKey(name) !== sys.synthase) return;
      if (role === 'receptor' && sys.receptor && geneKey(name) !== sys.receptor && sys.id !== 'sdia') return;
      if (!found.some(function (item) { return item.id === sys.id; })) found.push(sys);
    });
    return found;
  }

  function problemsOf(design, context) {
    const out = [];
    const line = design.line;
    const where = designWhere(design);
    const channel = design.channel;
    const ph = channel.ph != null ? channel.ph : context.ph;
    const hours = channel.hours != null ? channel.hours : context.hours;
    const medium = channel.medium || context.medium;
    const format = channel.format || context.format || (isSolid(medium) ? 'solid' : '');
    const signals = channel.signals.map(classifySignal).filter(Boolean);
    const synthaseSystems = uniqueKnownSystems(channel.synthases, 'synthase');
    const receptorSystems = uniqueKnownSystems(channel.receptors, 'receptor');
    const hasSdiA = channel.receptors.some(function (name) { return geneKey(name) === 'sdia'; });
    const hosts = channel.hosts.map(hostInfo);
    const knownHosts = hosts.filter(function (item) { return item.known; });
    const senderOnly = channel.roles.some(function (role) { return /sender|emitter|producer/i.test(role); })
      && !channel.receptors.length;
    const receiverOnly = (channel.roles.some(function (role) { return /receiver|responder/i.test(role); })
      || (!channel.synthases.length && channel.receptors.length))
      && !channel.synthases.length;
    const splitOk = design.populations.length >= 2 || channel.consortium || senderOnly || receiverOnly || channel.external;

    function pairMismatch(left, right, reason) {
      out.push(diagnostic(
        'E-QS-PAIR',
        'error',
        'E-QS-PAIR: el ' + where + ' declara ' + reason + '. ' + FUQUA + ' ' + LIMIT,
        line,
      ));
    }

    const secondarySynth = uniqueKnownSystems(channel.synthases.filter(function (_, index) {
      return index > 0;
    }), 'synthase');
    const primarySynth = uniqueKnownSystems(channel.synthases.slice(0, 1), 'synthase');
    const primaryRec = uniqueKnownSystems(channel.receptors.slice(0, 1), 'receptor');
    const pairedSynth = channel.synthases.length > 1 && channel.receptors.length > 1 ? primarySynth : synthaseSystems;
    const pairedRec = channel.synthases.length > 1 && channel.receptors.length > 1 ? primaryRec : receptorSystems;
    void secondarySynth;

    if (!splitOk) {
      pairedSynth.forEach(function (syn) {
        pairedRec.forEach(function (rec) {
          if (syn.id === rec.id) return;
          if (syn.signal && rec.signal && syn.signal === rec.signal) return;
          pairMismatch(syn, rec, syn.label.split('/')[0] + ' con ' + rec.label.split('/')[1] + ', que no forman el mismo canal');
        });
      });
      if (channel.synthases.length > 1 && channel.receptors.length > 1) {
        const synB = uniqueKnownSystems(channel.synthases.slice(1), 'synthase');
        const recB = uniqueKnownSystems(channel.receptors.slice(1), 'receptor');
        synB.forEach(function (syn) {
          recB.forEach(function (rec) {
            if (syn.id === rec.id) return;
            if (syn.signal && rec.signal && syn.signal === rec.signal) return;
            pairMismatch(syn, rec, syn.label.split('/')[0] + ' con ' + rec.label.split('/')[1] + ', que no forman el mismo canal');
          });
        });
      }
    } else {
      design.populations.forEach(function (pop) {
        const syn = uniqueKnownSystems(pop.synthases, 'synthase');
        const rec = uniqueKnownSystems(pop.receptors, 'receptor');
        syn.forEach(function (s) {
          rec.forEach(function (r) {
            if (s.id !== r.id && !(s.signal && r.signal && s.signal === r.signal)) {
              pairMismatch(s, r, s.label.split('/')[0] + ' con ' + r.label.split('/')[1] + ' en la misma población');
            }
          });
        });
      });
    }

    const multiChannel = channel.synthases.length > 1 || channel.receptors.length > 1 || signals.length > 1;
    if (!multiChannel) {
      signals.forEach(function (signal) {
        if (!signal.known) return;
        synthaseSystems.forEach(function (syn) {
          const expected = classifySignal(syn.signalLabel);
          if (expected && !signalsCompatible(signal, expected) && syn.signal !== signal.id) {
            if (!(syn.chain === signal.chain && syn.mod === signal.mod)) {
              pairMismatch(syn, signal, syn.label.split('/')[0] + ' con la señal ' + signal.label + ', distinta de ' + syn.signalLabel);
            }
          }
        });
        receptorSystems.forEach(function (rec) {
          if (rec.id === 'sdia') return;
          const expected = classifySignal(rec.signalLabel);
          if (expected && rec.signal && rec.signal !== signal.id && !(rec.chain === signal.chain && rec.mod === signal.mod)) {
            pairMismatch(rec, signal, rec.label.split('/')[1] + ' con la señal ' + signal.label + ', distinta de ' + rec.signalLabel);
          }
        });
      });
    } else {
      const primarySignal = signals[0];
      const secondarySignal = signals[1];
      if (primarySignal && primarySignal.known && primarySynth[0]) {
        const expected = classifySignal(primarySynth[0].signalLabel);
        if (expected && !signalsCompatible(primarySignal, expected)) {
          pairMismatch(primarySynth[0], primarySignal, primarySynth[0].label.split('/')[0] + ' con la señal ' + primarySignal.label + ', distinta de ' + primarySynth[0].signalLabel);
        }
      }
      if (secondarySignal && secondarySignal.known) {
        const synB = uniqueKnownSystems(channel.synthases.slice(1), 'synthase')[0];
        if (synB) {
          const expected = classifySignal(synB.signalLabel);
          if (expected && !signalsCompatible(secondarySignal, expected)) {
            pairMismatch(synB, secondarySignal, synB.label.split('/')[0] + ' con la señal ' + secondarySignal.label + ', distinta de ' + synB.signalLabel);
          }
        }
      }
    }

    const esaDeclared = channel.receptors.some(function (name) { return geneKey(name) === 'esar'; })
      || channel.synthases.some(function (name) { return geneKey(name) === 'esai'; });
    if (esaDeclared) {
      out.push(diagnostic(
        'I-QS-ESAR',
        'info',
        'I-QS-ESAR: EsaR del ' + where + ' es un receptor LuxR-like que reprime sin ligando y se desreprime con 3-oxo-C6-HSL. LuxR usa la misma señal y activa. ' + MINOGUE + ' ' + LIMIT,
        line,
      ));
    }

    const channels = [];
    function addChannel(sys, signal) {
      const chain = signal && signal.chain != null ? signal.chain : (sys ? sys.chain : null);
      const mod = signal && signal.mod ? signal.mod : (sys ? sys.mod : '');
      if (chain == null && !sys) return;
      channels.push({ chain: chain, mod: mod, label: sys ? sys.label : (signal ? signal.label : '') });
    }
    synthaseSystems.forEach(function (sys) { addChannel(sys, classifySignal(sys.signalLabel)); });
    signals.forEach(function (signal) { if (signal.known) addChannel(systemOfSignal(signal), signal); });
    const seenCross = {};
    for (let i = 0; i < channels.length; i += 1) {
      for (let j = i + 1; j < channels.length; j += 1) {
        const a = channels[i];
        const b = channels[j];
        if (a.chain == null || b.chain == null) continue;
        if (a.chain === b.chain && a.mod === b.mod) continue;
        if (Math.abs(a.chain - b.chain) <= 2 && a.mod && a.mod === b.mod) {
          const key = [a.label, b.label].sort().join('|');
          if (seenCross[key]) continue;
          seenCross[key] = true;
          out.push(diagnostic(
            'W-QS-CROSS',
            'warning',
            'W-QS-CROSS: el ' + where + ' declara canales de longitud de cadena parecida ('
              + a.label + ' y ' + b.label + '). El crosstalk es un riesgo posible, no una certeza. ' + LIMIT,
            line,
          ));
        }
      }
    }

    knownHosts.forEach(function (host) {
      if (hasSdiA || (host.sdia && !channel.receptors.length && (channel.synthases.length || signals.length || channel.external))) {
        out.push(diagnostic(
          'I-QS-HOST',
          'info',
          'I-QS-HOST: E. coli del ' + where + ' puede llevar SdiA, un receptor huérfano tipo LuxR que detecta AHL ajenas. No es un error. ' + LIMIT,
          line,
        ));
      }
      if (host.endogenous === 'las/rhl' || host.endogenous === 'lux' || host.endogenous === 'tra') {
        out.push(diagnostic(
          'W-QS-HOST',
          'warning',
          'W-QS-HOST: el huésped del ' + where + ' tiene quorum sensing endógeno (' + host.endogenous
            + '). El circuito declarado puede oír o producir señales del propio huésped. ' + LIMIT,
          line,
        ));
      }
      const peptide = channel.systems.some(isPeptideSystem) || channel.synthases.some(isPeptideSystem) || channel.receptors.some(isPeptideSystem);
      if (peptide && host.gram === 'neg') {
        out.push(diagnostic(
          'W-QS-HOST',
          'warning',
          'W-QS-HOST: el ' + where + ' declara un sistema peptídico agr/ComX en un Gram-negativo. Esos péptidos son propios de Gram-positivos. ' + LIMIT,
          line,
        ));
      }
      if ((host.kind === 'grampos' || host.kind === 'yeast') && !peptide) {
        const hasSynth = channel.synthases.length > 0;
        const hasRec = channel.receptors.length > 0;
        const hasExternal = channel.external || signals.length > 0;
        if ((!hasSynth || !hasRec) && !hasExternal) {
          out.push(diagnostic(
            'W-QS-HOST',
            'warning',
            'W-QS-HOST: un sistema AHL en Gram-positivo o levadura del ' + where
              + ' necesita sintasa y receptor heterólogos, o una señal externa declarada. Falta alguna pieza. ' + LIMIT,
            line,
          ));
        } else if ((!hasSynth || !hasRec) && hasExternal && !hasRec) {
          out.push(diagnostic(
            'W-QS-HOST',
            'warning',
            'W-QS-HOST: el ' + where + ' declara señal AHL en Gram-positivo o levadura sin receptor heterólogo. ' + LIMIT,
            line,
          ));
        }
      }
    });

    if (hasSdiA && !knownHosts.some(function (host) { return host.sdia; })) {
      out.push(diagnostic(
        'I-QS-HOST',
        'info',
        'I-QS-HOST: SdiA del ' + where + ' es un receptor huérfano tipo LuxR. No es un error. ' + LIMIT,
        line,
      ));
    }

    const shortChain = signals.some(function (signal) { return signal.chain != null && signal.chain <= 6; })
      || synthaseSystems.some(function (sys) { return sys.chain <= 6; });
    const longIncubation = hours != null && hours >= 8;
    if (ph != null && ph >= 7.5 && (shortChain || longIncubation)) {
      out.push(diagnostic(
        'W-QS-LACTONOLYSIS',
        'warning',
        'W-QS-LACTONOLYSIS: el ' + where + ' declara pH ' + ph
          + (shortChain ? ' con una AHL de cadena corta' : '')
          + (longIncubation ? ' e incubación larga' : '')
          + '. A pH ≥ 7,5 la lactonólisis es más probable; no se estima una vida media. ' + YATES + ' ' + LIMIT,
        line,
      ));
    }

    const degraders = channel.degraders.filter(function (name) { return DEGRADERS[geneKey(name)]; });
    const clearing = channel.intents.some(isClearingIntent);
    if (degraders.length) {
      if (clearing) {
        out.push(diagnostic(
          'I-QS-DEGRADER',
          'info',
          'I-QS-DEGRADER: el ' + where + ' declara ' + degraders.join(', ')
            + ' como limpieza intencional de la señal. ' + DONG + ' ' + LIMIT,
          line,
        ));
      } else {
        out.push(diagnostic(
          'W-QS-DEGRADER',
          'warning',
          'W-QS-DEGRADER: el ' + where + ' incluye ' + degraders.join(', ')
            + ', que pueden hidrolizar AHL y apagar el canal. ' + DONG + ' ' + LIMIT,
          line,
        ));
      }
    }

    const qsPromoters = channel.promoters.map(promoterKey);
    const synPromoters = channel.synthasePromoters.map(promoterKey);
    const autoFeedback = synPromoters.length > 0 && (
      qsPromoters.some(function (prom) { return synPromoters.indexOf(prom) >= 0; })
      || synPromoters.some(function (prom) { return /lux|las|rhl|tra|cin|esa|bja/.test(prom); })
    );
    if (autoFeedback) {
      out.push(diagnostic(
        'W-QS-FEEDBACK',
        'warning',
        'W-QS-FEEDBACK: el ' + where + ' pone la sintasa bajo un promotor activado por la misma señal. Eso puede dar biestabilidad o un interruptor, y a menudo es intencional. ' + LIMIT,
        line,
      ));
    } else if (design.populations.length >= 2) {
      const mutual = design.populations.filter(function (pop) { return pop.synthases.length && pop.receptors.length; }).length >= 2;
      if (mutual && !channel.intents.some(function (item) { return /repress/i.test(item); })) {
        out.push(diagnostic(
          'W-QS-FEEDBACK',
          'warning',
          'W-QS-FEEDBACK: el ' + where + ' declara activación mutua sin un represor. No es un error de topología; el diseño puede comportarse como un lazo de realimentación positiva. ' + LIMIT,
          line,
        ));
      }
    }

    const longChain = signals.some(function (signal) { return signal.chain != null && signal.chain >= 12; })
      || synthaseSystems.some(function (sys) { return sys.chain >= 12; });
    const solid = isSolid(format) || isSolid(medium);
    if (longChain && (solid || channel.consortium) && (format || medium || channel.consortium)) {
      out.push(diagnostic(
        'W-QS-DIFFUSION',
        'warning',
        'W-QS-DIFFUSION: el ' + where + ' usa una AHL de cadena ≥ C12'
          + (solid ? ' en medio sólido' : '')
          + (channel.consortium ? ' en un consorcio' : '')
          + '. La difusión de esas señales es más lenta. ' + LIMIT,
        line,
      ));
    }
    if (channel.threshold && (channel.consortium || solid || channel.hosts.length)) {
      out.push(diagnostic(
        'W-QS-THRESHOLD',
        'warning',
        'W-QS-THRESHOLD: el ' + where + ' declara un umbral («' + channel.threshold
          + '»). En consorcio o en medio sólido el umbral de quorum puede no alcanzarse igual que en cultivo líquido denso. ' + LIMIT,
        line,
      ));
    }

    const blocking = out.filter(function (item) { return item.severity === 'error' || item.severity === 'warning'; });
    if (!blocking.length) {
      out.push(diagnostic(
        'I-QS',
        'info',
        'I-QS: el quorum sensing del ' + where
          + ' pasa las comprobaciones locales de declaración. '
          + LIMIT + ' ' + FUQUA,
        line,
      ));
    }
    return out;
  }

  function evaluateSource(text) {
    try {
      const parsed = parseSource(text);
      if (!parsed.designs.length) return emptyReport();
      const diagnostics = [];
      parsed.designs.forEach(function (design) {
        problemsOf(design, parsed.context).forEach(function (item) { diagnostics.push(item); });
      });
      return { designs: parsed.designs, diagnostics: diagnostics };
    } catch (error) {
      return {
        designs: [],
        diagnostics: [diagnostic('I-QS', 'info', 'I-QS: ' + (error && error.message ? error.message : 'entrada no interpretable') + '. ' + LIMIT, 1)],
      };
    }
  }

  function hasDeclaredQuorumSensing(text) {
    try {
      return parseSource(text).designs.length > 0;
    } catch (_) {
      return false;
    }
  }

  return {
    evaluateSource: evaluateSource,
    parseSource: parseSource,
    hasDeclaredQuorumSensing: hasDeclaredQuorumSensing,
    FIELD_KEYS: FIELD_KEYS,
    OPEN_KEYS: OPEN_KEYS,
    CITE: CITE,
    LIMIT: LIMIT,
  };
});
