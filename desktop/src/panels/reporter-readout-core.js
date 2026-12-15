/* Reporter readout clock.
   A promoter can be on and the photon still late. This module reads one
   readout block and compares the assay clock with the maturation times
   Balleza, Kim and Cluzel measured after chloramphenicol arrest, and with
   their steady-state factor F_mat = 1 / (1 + t50 / t_gr). It does not score
   sequence geometry, does not rewrite a sequence, and does not write a
   lock or an export.

   t50 and t90 are cohort times, not the time from induction to half of
   steady-state fluorescence. The 28.5 min division time in their supplement
   is the culture of that figure, not a default. An ssrA half-life is the
   Andersen 1998 downshift of Gfpmut3*, measured while OD was not increasing.
   Adding that slope to dilution is not a result of either paper, and this
   module does not warn with that sum except on the Gfpmut3 row, where the
   protein is the one they degraded. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReporterReadoutCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const DEFAULT_CUT = 0.5;

  const CITE = {
    balleza: 'Balleza E, Kim JM, Cluzel P. 2018. Nat. Methods 15:47-51. doi:10.1038/nmeth.4509: t50 y t90 son el tiempo para que madure el 50% o el 90% de una cohorte tras parar la traducción con cloranfenicol en E. coli MG1655. F_mat = 1/(1+t50/t_gr). t_gr es el tiempo de división. En el suplemento, el cultivo de esa figura es M9 rico a 37°C con t_gr = 28.5±2 min. Ese 28.5 no es un valor por defecto de este módulo. Muchas curvas no son un solo exponencial.',
    andersen: 'Andersen JB, Sternberg C, Poulsen LK, Bjørn SP, Givskov M, Molin S. 1998. Appl. Environ. Microbiol. 64:2240-2246. doi:10.1128/AEM.64.6.2240-2246.1998: tras pasar a medio mínimo sin inductor, sin aumento de OD450 durante 4-5 h, las pendientes aproximadas en E. coli MV1190 son −0.018 min−1 (LAA y LVA, unos 40 min), −0.012 min−1 (AAV, unos 60 min) y −0.0062 min−1 (ASV, unos 110 min). Gfpmut3* no decayó; estiman más de un día y este módulo no convierte ese límite en una tasa. Dicen que esas vidas medias no son valores fijos.',
    andersenPutida: 'En P. putida KT2442 el mismo artículo da aproximadamente −0.0115 min−1 para LVA (unos 60 min) y −0.0037 min−1 para LAA, AAV y ASV (unos 190 min).',
    keiler: 'Keiler KC, Waller PRH, Sauer RT. 1996. Science 274:990-993. doi:10.1126/science.274.5287.990: el péptido ssrA de E. coli es AANDENYALAA. Este módulo no toma una vida media de ese artículo.',
  };

  const HEURISTICS = {
    'mcherry-is-mcherry-L': 'Es heurístico leer mCherry como mCherry-L. Balleza cambiaron la metionina del segundo inicio a leucina para medir una sola especie. El t50 no es una medida de la mezcla de dos proteínas.',
    'mcherry2-is-mcherry2-L': 'Es heurístico leer mCherry2 como mCherry2-L, por el mismo cambio de metionina a leucina. No es una medida de la mezcla.',
    'egfp-is-megfp': 'Es heurístico leer EGFP como mEGFP. mEGFP lleva A206K. En un fondo mGFPmut2 ese cambio no alteró la cinética; no es una medida hecha sobre EGFP.',
    'eyfp-is-meyfp': 'Es heurístico leer EYFP como mEYFP. La fila de la tabla es el monómero. No es una medida aparte del EYFP sin A206K.',
    'gfpmut2-is-mgfpmut2': 'Es heurístico leer GFPmut2 como mGFPmut2. La fila lleva la sustitución monomérica. No es una medida aparte.',
    'gfpmut3-is-mgfpmut3': 'Es heurístico leer GFPmut3 como mGFPmut3 (S65G, S72A y A206K). Andersen midieron Gfpmut3* sin tratar esa fila como otra proteína. No es un alineamiento.',
    'mg1655-only': 'Es heurístico usar la tabla de MG1655 en otro E. coli. Balleza no publican otra cepa. El nombre no añade una medida.',
    'strain-as-ecoli': 'Es heurístico leer ese nombre de cepa como E. coli. No es un genotipo ni una medida de maduración en esa cepa.',
    'ssra-is-laa': 'Es heurístico leer el token ssrA como la cola LAA. Keiler publican AANDENYALAA y Andersen miden Gfp(LAA). No es una vida media genérica del sistema ssrA.',
    'tag-not-transferred': 'Es heurístico no copiar la vida media de Gfpmut3* a otra proteína. La cola puede ser la misma y la tasa no se midió en este reporter.',
    'tag-sum': 'Es heurístico sumar la pendiente de Andersen, medida sin crecimiento, a ln(2)/tiempo de división, con k_mat = ln(2)/t50. Con pendiente 0 la suma coincide con F_mat. La suma no es un resultado de Balleza ni de Andersen.',
    'omitted-tag': 'Si la clave tag no está, no se inventa una etiqueta. La fracción de Balleza solo cuenta la dilución. Una cola escrita en otra parte del archivo no se busca.',
    'footnote-c': 'Es el estimado del propio artículo para 32°C: un 60% más que el t50 a 37°C, no una curva medida a 32°C.',
    'footnote-copy': 'Es el estimado del propio artículo: el t50 a 32°C de mRuby3 Addgene se copia del de mRuby3. No es una curva propia.',
    'cut-majority': 'El corte por defecto es 0.5. En la ecuación de Balleza, F_mat < 0.5 exactamente cuando t50 supera al tiempo de división: la proteína inmadura pasa a ser mayoría. No es un umbral que ellos hayan publicado. fraction_min lo sustituye.',
    'omitted-claim': 'Sin claim: steady no se supone que el punto de medida sea un estado estacionario.',
  };

  /* Table 1 of Balleza, Kim and Cluzel 2018, 37°C then 32°C.
     Each cell is t50, ci50, t90, ci90. A null CI is their footnote:
     the 32°C value was not measured. estimate is 'plus60' or 'copy'. */
  function cell(t50, ci50, t90, ci90, estimate) {
    return {
      t50: t50,
      ci50: ci50,
      t90: t90,
      ci90: ci90,
      estimated: estimate || null,
    };
  }

  function both(a50, aCi50, a90, aCi90, b50, bCi50, b90, bCi90, estimate) {
    return {
      t37: cell(a50, aCi50, a90, aCi90, null),
      t32: cell(b50, bCi50, b90, bCi90, estimate || null),
    };
  }

  const REPORTERS = {
    'mCerulean': both(6.6, 0.5, 24.0, 2.9, 11.3, 0.9, 50.7, 13.1),
    'SCFP1': both(50.9, 2.8, 118.5, 10.8, 81, null, 189, null, 'plus60'),
    'SCFP3A': both(6.4, 0.5, 24.2, 2.7, 10.6, 0.7, 49.0, 15.3),
    'mCerulean ME': both(7.4, 0.5, 26.9, 2.2, 12.1, 0.9, 64.6, 13.7),
    'mTurquoise': both(112.2, 7.1, 319.9, 36.6, 179, null, 512, null, 'plus60'),
    'mCerulean3': both(69.8, 3.9, 177.8, 17.8, 112, null, 284, null, 'plus60'),
    'mTurquoise2': both(33.5, 2.2, 95.1, 9.3, 58.7, 4.1, 175.7, 21.7),
    'moxCerulean3': both(100.4, 5.2, 236.9, 23.6, 159, null, 369, null, 'plus60'),
    'Sapphire': both(38.4, 2.4, 103.4, 8.4, 61, null, 165, null, 'plus60'),
    'T-Sapphire': both(156.5, 11.2, 478.2, 57.2, 250, null, 765, null, 'plus60'),
    'wtGFP': both(36.1, 2.1, 83.8, 4.9, 58, null, 134, null, 'plus60'),
    'mEGFP': both(14.5, 1.0, 42.4, 4.4, 22.3, 1.5, 62.8, 6.6),
    'mGFPmut2': both(5.6, 0.4, 28.8, 4.5, 6.8, 0.5, 20.0, 2.1),
    'mGFPmut3': both(4.1, 0.3, 15.8, 3.1, 4.5, 0.3, 16.6, 2.9),
    'mEmerald': both(11.2, 0.8, 37.5, 12.1, 17.7, 1.1, 48.4, 4.0),
    'sfGFP': both(13.6, 0.9, 39.1, 4.7, 19.4, 1.3, 56.7, 6.0),
    'moxGFP': both(17.1, 1.1, 50.7, 4.3, 35.7, 2.2, 102.8, 17.4),
    'mEYFP': both(9.0, 0.7, 30.9, 4.2, 10.6, 0.8, 34.0, 4.3),
    'mVenus NB': both(4.1, 0.3, 18.4, 6.8, 4.7, 0.4, 18.0, 3.2),
    'mVenus JBC': both(17.6, 1.3, 59.1, 6.9, 23.1, 1.7, 87.1, 12.9),
    'mYPet': both(9.7, 0.7, 33.5, 5.4, 11.9, 0.8, 37.6, 4.3),
    'mVenus ME': both(9.6, 0.7, 30.9, 2.5, 11.6, 0.8, 37.9, 5.9),
    'Venus SX': both(18.6, 1.3, 57.7, 5.2, 24.9, 1.8, 74.4, 8.1),
    'Clover': both(22.2, 1.4, 61.6, 6.8, 34.1, 2.2, 108.3, 11.3),
    'mNeonGreen': both(10.9, 0.8, 36.8, 9.2, 13.3, 0.9, 37.7, 4.0),
    'moxVenus': both(25.8, 1.8, 77.8, 9.1, 36.2, 2.7, 119.0, 13.8),
    'mClover3': both(43.5, 2.9, 112.4, 9.6, 63.5, 3.6, 176.5, 19.8),
    'DsRed-Express': both(26.1, 1.4, 70.8, 7.4, 31.2, 1.1, 85.8, 29.7),
    'TurboRFP': both(87.8, 5.3, 276.9, 33.5, 142, null, 453, null, 'plus60'),
    'TagRFP': both(42.1, 2.6, 102.8, 7.8, 51.9, 3.6, 105.0, 6.4),
    'TagRFP-T': both(42.4, 2.1, 103.2, 6.0, 55.1, 3.0, 113.6, 6.0),
    'DsRed-Express2': both(33.6, 1.8, 78.5, 6.5, 54, null, 126, null, 'plus60'),
    'mRFP1': both(21.9, 1.1, 51.4, 4.0, 35, null, 82, null, 'plus60'),
    'mRFP1*': both(23.8, 1.2, 53.8, 4.7, 32.5, 1.8, 79.2, 9.1),
    'mCherry-L': both(37.0, 1.8, 81.4, 6.0, 45.9, 3.4, 105.7, 9.5),
    'mCherry2-L': both(22.8, 1.2, 51.3, 4.1, 33.4, 2.1, 83.1, 6.0),
    'mRuby3': both(130.8, 6.8, 342.4, 37.8, 243.7, 15, 725.0, 85.9),
    'mRuby3 Addgene': both(136.5, 6.9, 354.4, 39.0, 243.7, null, 725.0, null, 'copy'),
    'mScarlet': both(132.4, 7.5, 376.2, 43.4, 212, null, 602, null, 'plus60'),
    'mScarlet-I': both(25.7, 1.5, 66.3, 6.8, 32.8, 1.8, 83.2, 8.8),
    'Katushka': both(34.0, 2.3, 92.8, 8.4, 55.9, 4.0, 154.2, 13.8),
    'mKate2': both(34.4, 1.8, 79.4, 4.7, 47.9, 2.8, 113.8, 6.5),
    'E2Crimson': both(23.4, 1.2, 56.4, 4.9, 30.8, 1.8, 79.0, 9.5),
    'Katushka9-5': both(27.4, 1.7, 76.4, 7.2, 44.5, 2.7, 114.3, 15.4),
    'mNeptune2': both(591.5, 44.8, 1982, 243, 946, null, 3171, null, 'plus60'),
    'mNeptune2.5': both(34.5, 1.8, 87.4, 6.9, 82.0, 5.4, 233.1, 26.9),
  };

  const ALIASES = {
    mcherry: { id: 'mCherry-L', heuristic: 'mcherry-is-mcherry-L' },
    mcherry2: { id: 'mCherry2-L', heuristic: 'mcherry2-is-mcherry2-L' },
    egfp: { id: 'mEGFP', heuristic: 'egfp-is-megfp' },
    eyfp: { id: 'mEYFP', heuristic: 'eyfp-is-meyfp' },
    gfpmut2: { id: 'mGFPmut2', heuristic: 'gfpmut2-is-mgfpmut2' },
    gfpmut3: { id: 'mGFPmut3', heuristic: 'gfpmut3-is-mgfpmut3' },
    gfpmut3star: { id: 'mGFPmut3', heuristic: 'gfpmut3-is-mgfpmut3' },
  };

  const AMBIGUOUS = {
    gfp: ['wtGFP', 'mEGFP', 'mGFPmut2', 'mGFPmut3', 'mEmerald', 'sfGFP', 'moxGFP'],
    yfp: ['mEYFP', 'mVenus NB', 'mVenus JBC', 'mYPet', 'mVenus ME', 'Venus SX'],
    venus: ['mVenus NB', 'mVenus JBC', 'mVenus ME', 'Venus SX'],
    mvenus: ['mVenus NB', 'mVenus JBC', 'mVenus ME'],
    cfp: ['mCerulean', 'SCFP1', 'SCFP3A', 'mCerulean ME', 'mTurquoise', 'mCerulean3', 'mTurquoise2', 'moxCerulean3'],
    rfp: ['mRFP1', 'mCherry-L', 'mScarlet-I', 'mScarlet'],
  };

  const TAGS = {
    laa: {
      peptide: 'AANDENYALAA',
      ecoli: { slope: 0.018, slopeText: '0.018', halfMin: 40 },
      putida: { slope: 0.0037, slopeText: '0.0037', halfMin: 190 },
    },
    lva: {
      peptide: 'AANDENYALVA',
      ecoli: { slope: 0.018, slopeText: '0.018', halfMin: 40 },
      putida: { slope: 0.0115, slopeText: '0.0115', halfMin: 60 },
    },
    aav: {
      peptide: 'AANDENYAAAV',
      ecoli: { slope: 0.012, slopeText: '0.012', halfMin: 60 },
      putida: { slope: 0.0037, slopeText: '0.0037', halfMin: 190 },
    },
    asv: {
      peptide: 'AANDENYAASV',
      ecoli: { slope: 0.0062, slopeText: '0.0062', halfMin: 110 },
      putida: { slope: 0.0037, slopeText: '0.0037', halfMin: 190 },
    },
  };

  const TAG_EXACT = {
    laa: 'laa', lva: 'lva', aav: 'aav', asv: 'asv',
    gfplaa: 'laa', gfplva: 'lva', gfpaav: 'aav', gfpasv: 'asv',
    ssralaa: 'laa', ssralva: 'lva', ssraaav: 'aav', ssraasv: 'asv',
    aandenyalaa: 'laa', aandenyalva: 'lva', aandenyaaav: 'aav', aandenyaasv: 'asv',
  };

  const NONE_TAG = { none: 1, no: 1, stable: 1, untagged: 1, notag: 1, sin: 1 };

  const HOST_KEYS = { organism: 1, host: 1, codon_host: 1, strain: 1 };
  const KNOWN_KEYS = {
    reporter: 1, temperature: 1, temp: 1, doubling: 1, tgr: 1, t_gr: 1, division: 1,
    measure_at: 1, measure: 1, time: 1, tag: 1, degron: 1, fraction_min: 1, fraction: 1,
    claim: 1, organism: 1, host: 1, codon_host: 1, strain: 1,
  };

  function normName(value) {
    return String(value || '').trim().toLowerCase()
      .replace(/[μµ]/g, 'u')
      .replace(/\*/g, 'star')
      .replace(/[^a-z0-9]+/g, '');
  }

  function normHost(value) {
    return String(value || '').toLowerCase()
      .replace(/α/g, 'a')
      .replace(/β/g, 'b')
      .replace(/[^a-z0-9]+/g, '');
  }

  function normTag(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function num(value) {
    const rounded = Math.round(value * 1000) / 1000;
    return String(rounded);
  }

  function below(a, b) {
    return a < b - 1e-9;
  }

  function above(a, b) {
    return a > b + 1e-9;
  }

  function fluorescentFraction(t50, tgr) {
    if (!(t50 > 0) || !(tgr > 0)) return null;
    return 1 / (1 + t50 / tgr);
  }

  function taggedFraction(t50, doublingMin, gammaPerMin) {
    if (!(t50 > 0) || !(doublingMin > 0) || !(gammaPerMin >= 0)) return null;
    const k = Math.log(2) / t50;
    const mu = Math.log(2) / doublingMin;
    return k / (k + mu + gammaPerMin);
  }

  function lookupReporter(name) {
    const key = normName(name);
    if (!key) return { status: 'unknown', query: name };
    const exactId = Object.keys(REPORTERS).find(function (id) { return normName(id) === key; });
    if (exactId) return { status: 'exact', id: exactId, row: REPORTERS[exactId], query: name };
    if (ALIASES[key]) {
      const alias = ALIASES[key];
      return {
        status: 'alias',
        id: alias.id,
        row: REPORTERS[alias.id],
        heuristic: alias.heuristic,
        query: name,
      };
    }
    if (AMBIGUOUS[key]) {
      return {
        status: 'ambiguous',
        choices: AMBIGUOUS[key].slice(),
        partial: key === 'rfp',
        query: name,
      };
    }
    return { status: 'unknown', query: name };
  }

  function classifyHost(raw) {
    const n = normHost(raw);
    if (!n) return { kind: 'unknown' };
    const putida = n.includes('pputida') || n.includes('pseudomonasputida') || n.includes('kt2440') || n.includes('kt2442');
    const mg = n.includes('mg1655');
    const ecoliName = n.includes('ecoli') || n.includes('escherichia') || n.includes('k12');
    const strains = ['bl21', 'dh5a', 'dh10b', 'top10', 'w3110', 'jm109', 'neb5a', 'mach1', 'xl1blue', 'stbl3', 'bw25113', 'mc1061', 'hb101', 'mv1190', 'c600'];
    const strain = strains.some(function (item) { return n.includes(item); });
    const otherStems = ['scerevisiae', 'spombe', 'saccharomyces', 'ppastoris', 'komagataella', 'bsubtilis', 'cglutamicum', 'vnatriegens', 'llactis', 'styphimurium', 'hek293', 'athaliana', 'nbenthamiana', 'hsapiens', 'mammal', 'mamifero', 'levadura', 'yeast'];
    const otherExact = { cho: 1, plant: 1, planta: 1 };
    const isOther = !!otherExact[n] || otherStems.some(function (item) { return n.includes(item); });
    const ecoli = mg || ecoliName || strain;
    if (putida && (ecoli || isOther)) return { kind: 'conflict' };
    if (ecoli && isOther) return { kind: 'conflict' };
    if (putida) return { kind: 'putida', mg1655: false, explicit: true };
    if (mg) return { kind: 'ecoli', mg1655: true, explicit: true };
    if (ecoliName) return { kind: 'ecoli', mg1655: false, explicit: true };
    if (strain) return { kind: 'ecoli', mg1655: false, explicit: false, heuristic: 'strain-as-ecoli' };
    if (isOther) return { kind: 'other', mg1655: false, explicit: true };
    return { kind: 'unknown' };
  }

  function columnFor(temperature) {
    if (Math.abs(temperature - 37) <= 0.5) return 37;
    if (Math.abs(temperature - 32) <= 0.5) return 32;
    return null;
  }

  function parseDuration(raw, allowZero) {
    const match = String(raw || '').trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(min|mins|minute|minutes|h|hr|hrs|hour|hours)$/i);
    if (!match) return { error: 'hace falta un número con unidad min o h' };
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return { error: 'no es un número finito' };
    const minutes = match[2].toLowerCase().charAt(0) === 'h' ? value * 60 : value;
    if (allowZero) {
      if (minutes < 0) return { error: 'el tiempo no puede ser negativo' };
    } else if (!(minutes > 0)) {
      return { error: 'el tiempo de división tiene que ser mayor que cero' };
    }
    return { minutes: minutes };
  }

  function parseTemperature(raw) {
    const match = String(raw || '').trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*(?:°\s*)?(?:c|celsius)?$/i);
    if (!match) return { error: 'la temperatura tiene que estar en °C' };
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return { error: 'la temperatura no es un número finito' };
    return { value: value };
  }

  function parseFraction(raw) {
    const match = String(raw || '').trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*(%)?$/);
    if (!match) return { error: 'fraction_min tiene que ser un número entre 0 y 1, o un porcentaje' };
    let value = Number(match[1]);
    if (match[2]) value /= 100;
    if (!(value > 0 && value <= 1)) return { error: 'fraction_min tiene que estar en (0, 1]' };
    return { value: value };
  }

  function lookupTag(raw) {
    const key = normTag(raw);
    if (!key) return { id: 'missing' };
    if (NONE_TAG[key]) return { id: 'none' };
    if (TAG_EXACT[key]) return { id: TAG_EXACT[key] };
    if (key === 'ssra' || key === 'ssratag') return { id: 'laa', heuristic: 'ssra-is-laa' };
    return { id: 'unknown', raw: raw };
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

  function stripQuotes(line) {
    return String(line || '').replace(/"([^"]*)"/g, '$1').replace(/'([^']*)'/g, '$1');
  }

  function collectBlocks(text) {
    const lines = String(text || '').split('\n');
    const blocks = [];
    for (let i = 0; i < lines.length; i += 1) {
      const head = stripQuotes(lines[i]).match(/^\s*readout\b(?:\s+([^\{]+?))?\s*(\{)?\s*$/);
      if (!head) continue;
      let open = i;
      const name = head[1] ? head[1].trim() : '';
      if (!head[2]) {
        let j = i + 1;
        while (j < lines.length && stripQuotes(lines[j]).trim() === '') j += 1;
        if (j >= lines.length || stripQuotes(lines[j]).trim() !== '{') continue;
        open = j;
      }
      const body = [];
      let closed = false;
      let k = open + 1;
      for (; k < lines.length; k += 1) {
        const raw = stripQuotes(lines[k]);
        if (raw.includes('}')) {
          const cut = raw.split('}')[0];
          if (cut.trim()) body.push({ n: k + 1, text: cut });
          closed = true;
          break;
        }
        body.push({ n: k + 1, text: raw });
      }
      blocks.push({
        name: name,
        line: i + 1,
        open: open + 1,
        end: (closed ? k : lines.length - 1) + 1,
        closed: closed,
        body: body,
      });
      i = closed ? k : lines.length;
    }
    return blocks;
  }

  function hostTokensFromText(text, blocks) {
    const lines = String(text || '').split('\n');
    const tokens = [];
    lines.forEach(function (line, index) {
      const n = index + 1;
      if (blocks.some(function (block) { return n >= block.line && n <= block.end; })) return;
      const match = stripQuotes(line).match(/^\s*(organism|host|codon_host|strain)\s*:\s*(\S.*?)\s*$/i);
      if (!match) return;
      tokens.push({ key: match[1].toLowerCase(), value: match[2].trim(), line: n });
    });
    return tokens;
  }

  function resolveHost(tokens) {
    if (!tokens.length) return { kind: 'missing' };
    const classified = tokens.map(function (token) {
      return Object.assign({ key: token.key, token: token.value, line: token.line }, classifyHost(token.value));
    });
    if (classified.some(function (item) { return item.kind === 'conflict'; })) {
      return { kind: 'conflict', tokens: classified.map(function (item) { return item.token; }) };
    }
    const primary = classified.filter(function (item) { return item.key !== 'strain'; });
    const use = primary.length ? primary : classified;
    const known = use.filter(function (item) { return item.kind !== 'unknown'; });
    if (!known.length) return { kind: 'unknown', token: use[0].token };
    const kinds = {};
    known.forEach(function (item) { kinds[item.kind] = 1; });
    if (Object.keys(kinds).length > 1) {
      return { kind: 'conflict', tokens: known.map(function (item) { return item.token; }) };
    }
    const explicit = known.some(function (item) { return item.explicit && item.kind === 'ecoli'; });
    const strainHeuristic = known.find(function (item) { return item.heuristic; });
    return {
      kind: known[0].kind,
      mg1655: known.some(function (item) { return item.mg1655; }),
      heuristic: explicit ? null : (strainHeuristic ? strainHeuristic.heuristic : null),
      token: known[0].token,
    };
  }

  function parseBlock(block) {
    if (!block.closed) return { errors: ['el bloque readout no se cierra con }'], line: block.line };
    const raw = { line: block.line, name: block.name };
    const errors = [];
    const seen = {};
    block.body.forEach(function (entry) {
      const text = entry.text;
      if (text.trim() === '') return;
      const match = text.match(/^\s*([A-Za-z_][\w]*)\s*:\s*(.*?)\s*$/);
      if (!match) {
        errors.push('no entiendo la línea ' + entry.n);
        return;
      }
      const key = match[1].toLowerCase();
      if (!KNOWN_KEYS[key]) {
        errors.push('clave desconocida ' + match[1] + ' en la línea ' + entry.n);
        return;
      }
      if (seen[key]) {
        errors.push('clave repetida ' + key + ' en la línea ' + entry.n);
        return;
      }
      seen[key] = 1;
      raw[key] = { value: match[2], line: entry.n };
    });
    if (errors.length) return { errors: errors, line: block.line };
    return { raw: raw };
  }

  function pickOne(raw, keys, label, errors) {
    const present = keys.filter(function (key) { return raw[key]; });
    if (present.length > 1) {
      errors.push('hay más de una clave para ' + label);
      return { field: null };
    }
    return { field: present.length ? raw[present[0]] : null };
  }

  function clockTimes(cellValue) {
    const t50 = cellValue.t50;
    const t90 = cellValue.t90;
    const lo50 = cellValue.ci50 == null ? null : t50 - cellValue.ci50;
    const hi50 = cellValue.ci50 == null ? null : t50 + cellValue.ci50;
    const lo90 = cellValue.ci90 == null ? null : t90 - cellValue.ci90;
    const hi90 = cellValue.ci90 == null ? null : t90 + cellValue.ci90;
    return { t50: t50, t90: t90, lo50: lo50, hi50: hi50, lo90: lo90, hi90: hi90 };
  }

  function formatCell(cellValue, column) {
    const ci50 = cellValue.ci50 == null ? '' : ' ± ' + cellValue.ci50;
    const ci90 = cellValue.ci90 == null ? '' : ' ± ' + cellValue.ci90;
    let extra = '';
    if (cellValue.estimated === 'plus60') extra = ' ' + HEURISTICS['footnote-c'];
    if (cellValue.estimated === 'copy') extra = ' ' + HEURISTICS['footnote-copy'];
    return 't50 = ' + cellValue.t50 + ci50 + ' min y t90 = ' + cellValue.t90 + ci90 + ' min a ' + column + '°C.' + extra;
  }

  function hostCaveat(host) {
    if (!host || host.kind !== 'ecoli' || host.mg1655) return '';
    return ' ' + HEURISTICS['mg1655-only'];
  }

  function strainCaveat(host) {
    if (!host || host.heuristic !== 'strain-as-ecoli') return '';
    return ' ' + HEURISTICS['strain-as-ecoli'];
  }

  function emptyReport() {
    return { version: VERSION, readouts: [], diagnostics: [] };
  }

  function add(list, code, severity, line, message) {
    list.push({ code: code, severity: severity, line: line || 1, message: message });
  }

  function evaluateState(state) {
    const diagnostics = [];
    const line = state.reporterLine || state.line;
    const host = state.host;
    const found = lookupReporter(state.reporter);
    const tag = state.tag;
    const cut = state.fractionMin == null ? DEFAULT_CUT : state.fractionMin;
    const cutText = state.fractionMin == null
      ? HEURISTICS['cut-majority']
      : 'El corte ' + num(cut) + ' lo escribió el archivo en fraction_min.';

    if (found.status === 'unknown') {
      add(diagnostics, 'I-READ-UNKNOWN', 'info', line,
        'I-READ-UNKNOWN: «' + state.reporter + '» no está en la Tabla 1. No se inventa un t50. ' + CITE.balleza);
      return { diagnostics: diagnostics };
    }
    if (found.status === 'ambiguous') {
      let list = found.choices.join(', ');
      if (state.column && host && host.kind === 'ecoli') {
        list = found.choices.map(function (id) {
          const cellValue = state.column === 32 ? REPORTERS[id].t32 : REPORTERS[id].t37;
          return id + ' t50 ' + cellValue.t50 + ' min';
        }).join('; ');
      }
      const tail = found.partial
        ? ' Esas filas son ejemplos, no el rojo entero de la tabla.'
        : ' Esas son las filas de ese nombre.';
      let tagNote = '';
      if (state.tag && state.tag.id && state.tag.id !== 'none' && state.tag.id !== 'missing') {
        tagNote = ' La etiqueta no se juzga hasta que la fila esté escrita.';
      }
      add(diagnostics, 'I-READ-AMBIGUOUS', 'info', line,
        'I-READ-AMBIGUOUS: «' + state.reporter + '» no elige una fila. ' + list + '.' + tail + tagNote + ' No se emite un aviso numérico. ' + CITE.balleza);
      return { diagnostics: diagnostics };
    }

    if (found.heuristic) {
      add(diagnostics, 'I-READ-ALIAS', 'info', line,
        'I-READ-ALIAS: «' + state.reporter + '» se lee como ' + found.id + '. ' + HEURISTICS[found.heuristic]);
    }
    if (host.heuristic === 'strain-as-ecoli') {
      add(diagnostics, 'I-READ-HOST', 'info', line,
        'I-READ-HOST: «' + host.token + '» se lee como E. coli. ' + HEURISTICS['strain-as-ecoli']);
    }

    if (host.kind === 'missing') {
      add(diagnostics, 'I-READ-HOST', 'info', line,
        'I-READ-HOST: no hay organism, host, codon_host ni strain. La tabla es de E. coli MG1655 y no se aplica. ' + CITE.balleza);
    } else if (host.kind === 'unknown') {
      add(diagnostics, 'I-READ-HOST', 'info', line,
        'I-READ-HOST: no reconozco el huésped «' + host.token + '». La tabla no se aplica. Escriba organism: E_coli o el huésped real. ' + CITE.balleza);
    } else if (host.kind === 'conflict') {
      add(diagnostics, 'I-READ-HOST', 'info', line,
        'I-READ-HOST: el archivo nombra huéspedes que no son el mismo (' + host.tokens.join(', ') + '). No se mezclan y la tabla no se aplica.');
    } else if (host.kind !== 'ecoli') {
      add(diagnostics, 'I-READ-HOST', 'info', line,
        'I-READ-HOST: el huésped no es E. coli. Los t50 de la tabla no se aplican. ' + CITE.balleza);
    }

    if (state.temperature == null) {
      add(diagnostics, 'I-READ-TEMP', 'info', line,
        'I-READ-TEMP: no hay temperature en el bloque. La tabla tiene columnas a 32°C y a 37°C (±0.5°C). No se elige una. ' + CITE.balleza);
    } else if (!state.column) {
      add(diagnostics, 'I-READ-TEMP', 'info', line,
        'I-READ-TEMP: ' + num(state.temperature) + '°C no cae en 32±0.5 ni en 37±0.5. No se extrapola un t50. ' + CITE.balleza);
    }

    const tableOn = host.kind === 'ecoli' && !!state.column;
    const cellValue = tableOn ? (state.column === 32 ? found.row.t32 : found.row.t37) : null;
    const times = cellValue ? clockTimes(cellValue) : null;

    if (tableOn && state.measureAtMin == null) {
      add(diagnostics, 'I-READ-NO-CLOCK', 'info', line,
        'I-READ-NO-CLOCK: no hay measure_at. No se compara el reloj del ensayo con t50. ' + formatCell(cellValue, state.column) + hostCaveat(host));
    } else if (tableOn) {
      const t = state.measureAtMin;
      const early = times.lo50 == null ? below(t, times.t50) : below(t, times.lo50);
      const inside50 = times.lo50 != null && !below(t, times.lo50) && !above(t, times.hi50);
      const past50 = times.lo50 == null ? !below(t, times.t50) : above(t, times.hi50);
      const before90 = times.lo90 == null ? below(t, times.t90) : below(t, times.lo90);
      const past90 = times.lo90 == null ? !below(t, times.t90) : above(t, times.hi90);
      if (early) {
        add(diagnostics, 'W-READ-EARLY', 'warning', state.measureLine || line,
          'W-READ-EARLY: measure_at = ' + num(t) + ' min queda antes de t50 de ' + found.id + '. ' + formatCell(cellValue, state.column) + ' Eso es la cohorte tras el cloranfenicol, no el tiempo desde la inducción hasta la mitad de la fluorescencia estacionaria. ' + hostCaveat(host) + ' ' + CITE.balleza);
      } else if (inside50) {
        add(diagnostics, 'I-READ-CI', 'info', state.measureLine || line,
          'I-READ-CI: measure_at = ' + num(t) + ' min cae dentro de t50 ± su intervalo del 95% para ' + found.id + '. ' + formatCell(cellValue, state.column) + ' No se convierte en aviso. ' + CITE.balleza);
      } else if (past90) {
        add(diagnostics, 'I-READ-COHORT', 'info', state.measureLine || line,
          'I-READ-COHORT: measure_at = ' + num(t) + ' min ha pasado t90 de ' + found.id + '. ' + formatCell(cellValue, state.column) + ' Haber esperado t90 no dice que la fluorescencia estacionaria sea brillante: eso es F_mat. ' + CITE.balleza);
      } else {
        add(diagnostics, 'I-READ-T90', 'info', state.measureLine || line,
          'I-READ-T90: measure_at = ' + num(t) + ' min ha pasado t50 y no ha pasado t90 de ' + found.id + '. ' + formatCell(cellValue, state.column) + hostCaveat(host) + ' ' + CITE.balleza);
        if (state.claim === 'steady') {
          add(diagnostics, 'W-READ-CLAIM', 'warning', state.claimLine || line,
            'W-READ-CLAIM: el archivo dice claim: steady y el reloj no ha llegado a t90. Llegar a t90 de la cohorte tampoco certifica el estado estacionario de un circuito. ' + CITE.balleza);
        }
      }
    }

    const tagKnown = tag && tag.id && tag.id !== 'none' && tag.id !== 'missing';
    if (!tag || tag.id === 'missing' || tag.id === 'none') {
      if (tableOn && state.doublingMin == null) {
        add(diagnostics, 'I-READ-DILUTION', 'info', line,
          'I-READ-DILUTION: no hay doubling ni t_gr. F_mat no se calcula y no se usa el t_gr = 28.5 min del suplemento. ' + HEURISTICS['omitted-tag'] + ' ' + CITE.balleza);
      } else if (tableOn) {
        const point = fluorescentFraction(times.t50, state.doublingMin);
        let optimistic = point;
        let pessimistic = point;
        if (times.lo50 != null && times.lo50 > 0) {
          optimistic = fluorescentFraction(times.lo50, state.doublingMin);
          pessimistic = fluorescentFraction(times.hi50, state.doublingMin);
        }
        const cited = formatCell(cellValue, state.column) + ' Con t_gr = ' + num(state.doublingMin) + ' min, F_mat = ' + num(point) + '. ' + cutText + hostCaveat(host) + strainCaveat(host) + ' ' + HEURISTICS['omitted-tag'];
        if (cellValue.estimated && below(point, cut)) {
          add(diagnostics, 'W-READ-FRACTION', 'warning', line,
            'W-READ-FRACTION: F_mat = ' + num(point) + ' queda bajo el corte ' + num(cut) + ' usando el t50 estimado, que no tiene intervalo. ' + cited + ' ' + CITE.balleza);
        } else if (!cellValue.estimated && below(optimistic, cut)) {
          add(diagnostics, 'W-READ-FRACTION', 'warning', line,
            'W-READ-FRACTION: aun el t50 más corto del intervalo deja F_mat = ' + num(optimistic) + ' bajo el corte ' + num(cut) + '. ' + cited + ' ' + CITE.balleza);
        } else if (!cellValue.estimated && below(pessimistic, cut) && !below(optimistic, cut)) {
          add(diagnostics, 'I-READ-FRACTION', 'info', line,
            'I-READ-FRACTION: el intervalo de t50 cruza el corte ' + num(cut) + ' (F_mat de ' + num(pessimistic) + ' a ' + num(optimistic) + '). No es un aviso. ' + cited + ' ' + CITE.balleza);
        } else {
          add(diagnostics, 'I-READ-FRACTION', 'info', line,
            'I-READ-FRACTION: F_mat = ' + num(point) + ' no queda por debajo del corte ' + num(cut) + '. ' + cited + ' ' + CITE.balleza);
        }
      }
    } else if (tag.id === 'unknown') {
      add(diagnostics, 'I-READ-TAG', 'info', state.tagLine || line,
        'I-READ-TAG: la etiqueta «' + tag.raw + '» no está en LAA, LVA, AAV ni ASV. No se inventa una vida media y no se usa F_mat, porque esa ecuación ignora la cola. ' + CITE.andersen);
    } else if (host.kind !== 'ecoli' && host.kind !== 'putida') {
      add(diagnostics, 'I-READ-TAG', 'info', state.tagLine || line,
        'I-READ-TAG: la cola ' + tag.id.toUpperCase() + ' está en la tabla de Andersen, y el huésped no es el E. coli ni el P. putida de ese artículo. No se copia la vida media. ' + CITE.andersen);
    } else {
      const rates = host.kind === 'putida' ? TAGS[tag.id].putida : TAGS[tag.id].ecoli;
      const peptide = TAGS[tag.id].peptide;
      let message = 'I-READ-TAG: Gfp(' + tag.id.toUpperCase() + '), péptido ' + peptide + ', pendiente aproximada −' + rates.slopeText + ' min−1, unos ' + rates.halfMin + ' min, en ' + (host.kind === 'putida' ? 'P. putida' : 'E. coli MV1190') + ' sin crecimiento. ';
      if (tag.heuristic) message += HEURISTICS[tag.heuristic] + ' ';
      message += CITE.keiler + ' ' + (host.kind === 'putida' ? CITE.andersenPutida : CITE.andersen) + ' ';
      if (host.kind === 'putida' || found.id !== 'mGFPmut3' || !tableOn || state.doublingMin == null) {
        message += HEURISTICS['tag-not-transferred'] + ' F_mat no se usa como aviso: ignoraría la cola. La suma de la pendiente con la dilución no se publica como fracción de este reporter.';
        add(diagnostics, 'I-READ-TAG', 'info', state.tagLine || line, message);
      } else {
        const bySlope = taggedFraction(times.t50, state.doublingMin, rates.slope);
        const byHalf = taggedFraction(times.t50, state.doublingMin, Math.log(2) / rates.halfMin);
        message += 'En mGFPmut3, la suma heurística da ' + num(bySlope) + ' con la pendiente y ' + num(byHalf) + ' con la vida media redondeada. ' + HEURISTICS['tag-sum'] + ' ' + cutText;
        if (below(bySlope, cut) && below(byHalf, cut)) {
          add(diagnostics, 'W-READ-TAG', 'warning', state.tagLine || line,
            'W-READ-TAG: las dos lecturas del mismo artículo quedan bajo el corte ' + num(cut) + '. ' + message);
        } else if (below(bySlope, cut) !== below(byHalf, cut)) {
          add(diagnostics, 'I-READ-TAG', 'info', state.tagLine || line,
            message + ' La pendiente y la vida media redondeada caen en lados distintos del corte. No se emite un aviso.');
        } else {
          add(diagnostics, 'I-READ-TAG', 'info', state.tagLine || line,
            message + ' Ninguna de las dos lecturas queda bajo el corte. No es una medida del estado estacionario.');
        }
      }
    }

    return { diagnostics: diagnostics, reporter: found.id || null };
  }

  function stateFromRaw(raw, fileHost) {
    const errors = [];
    const reporterField = raw.reporter;
    const reporter = reporterField ? reporterField.value : raw.name;
    const reporterLine = reporterField ? reporterField.line : raw.line;
    if (!reporter) errors.push('falta reporter');
    const temperaturePick = pickOne(raw, ['temperature', 'temp'], 'la temperatura', errors);
    const temperatureField = temperaturePick.field;
    let temperature = null;
    if (temperatureField) {
      const parsed = parseTemperature(temperatureField.value);
      if (parsed.error) errors.push(parsed.error + ' en la línea ' + temperatureField.line);
      else temperature = parsed.value;
    }
    const doublingPick = pickOne(raw, ['doubling', 'tgr', 't_gr', 'division'], 'el tiempo de división', errors);
    const doublingField = doublingPick.field;
    let doublingMin = null;
    if (doublingField) {
      const parsed = parseDuration(doublingField.value, false);
      if (parsed.error) errors.push(parsed.error + ' en la línea ' + doublingField.line);
      else doublingMin = parsed.minutes;
    }
    const measurePick = pickOne(raw, ['measure_at', 'measure', 'time'], 'el reloj', errors);
    const measureField = measurePick.field;
    let measureAtMin = null;
    if (measureField) {
      const parsed = parseDuration(measureField.value, true);
      if (parsed.error) errors.push(parsed.error + ' en la línea ' + measureField.line);
      else measureAtMin = parsed.minutes;
    }
    const fractionPick = pickOne(raw, ['fraction_min', 'fraction'], 'el corte', errors);
    const fractionField = fractionPick.field;
    let fractionMin = null;
    if (fractionField) {
      const parsed = parseFraction(fractionField.value);
      if (parsed.error) errors.push(parsed.error + ' en la línea ' + fractionField.line);
      else fractionMin = parsed.value;
    }
    const claimField = raw.claim;
    let claim = null;
    if (claimField) {
      const value = claimField.value.trim().toLowerCase();
      if (value !== 'steady' && value !== 'snapshot') errors.push('claim tiene que ser steady o snapshot en la línea ' + claimField.line);
      else claim = value;
    }
    const tagPick = pickOne(raw, ['tag', 'degron'], 'la etiqueta', errors);
    const tagField = tagPick.field;
    const tag = tagField ? lookupTag(tagField.value) : { id: 'missing' };
    const hostTokens = [];
    Object.keys(HOST_KEYS).forEach(function (key) {
      if (raw[key]) hostTokens.push({ key: key, value: raw[key].value, line: raw[key].line });
    });
    const host = resolveHost(hostTokens.length ? hostTokens : fileHost);
    if (errors.length) return { errors: errors, line: raw.line };
    return {
      state: {
        line: raw.line,
        reporter: reporter,
        reporterLine: reporterLine,
        temperature: temperature,
        column: temperature == null ? null : columnFor(temperature),
        doublingMin: doublingMin,
        measureAtMin: measureAtMin,
        measureLine: measureField ? measureField.line : null,
        fractionMin: fractionMin,
        claim: claim,
        claimLine: claimField ? claimField.line : null,
        tag: tag,
        tagLine: tagField ? tagField.line : null,
        host: host,
      },
    };
  }

  function evaluate(input) {
    const src = input || {};
    const raw = {
      line: src.line || 1,
      name: src.reporter || '',
    };
    if (src.reporter) raw.reporter = { value: src.reporter, line: src.line || 1 };
    if (src.temperature != null) raw.temperature = { value: String(src.temperature) + ' C', line: src.line || 1 };
    if (src.doublingMin != null) raw.doubling = { value: String(src.doublingMin) + ' min', line: src.line || 1 };
    if (src.measureAtMin != null) raw.measure_at = { value: String(src.measureAtMin) + ' min', line: src.line || 1 };
    if (src.fractionMin != null) raw.fraction_min = { value: String(src.fractionMin), line: src.line || 1 };
    if (src.claim) raw.claim = { value: src.claim, line: src.line || 1 };
    if (src.tag) raw.tag = { value: src.tag, line: src.line || 1 };
    if (src.organism) raw.organism = { value: src.organism, line: src.line || 1 };
    if (src.host) raw.host = { value: src.host, line: src.line || 1 };
    if (src.strain) raw.strain = { value: src.strain, line: src.line || 1 };
    const built = stateFromRaw(raw, []);
    if (built.errors) {
      return {
        version: VERSION,
        readouts: [],
        diagnostics: built.errors.slice(0, 8).map(function (message) {
          return { code: 'E-READ-PARSE', severity: 'error', line: built.line || 1, message: 'E-READ-PARSE: ' + message };
        }),
      };
    }
    const result = evaluateState(built.state);
    return { version: VERSION, readouts: [result], diagnostics: result.diagnostics };
  }

  function evaluateSource(text) {
    if (text == null) return emptyReport();
    const clean = uncomment(text);
    const blocks = collectBlocks(clean);
    if (!blocks.length) return emptyReport();
    const fileHost = hostTokensFromText(clean, blocks);
    const diagnostics = [];
    const readouts = [];
    blocks.forEach(function (block) {
      const parsed = parseBlock(block);
      if (parsed.errors) {
        parsed.errors.slice(0, 8).forEach(function (message) {
          add(diagnostics, 'E-READ-PARSE', 'error', parsed.line, 'E-READ-PARSE: ' + message);
        });
        return;
      }
      const built = stateFromRaw(parsed.raw, fileHost);
      if (built.errors) {
        built.errors.slice(0, 8).forEach(function (message) {
          add(diagnostics, 'E-READ-PARSE', 'error', built.line, 'E-READ-PARSE: ' + message);
        });
        return;
      }
      const result = evaluateState(built.state);
      readouts.push(result);
      result.diagnostics.forEach(function (item) { diagnostics.push(item); });
    });
    return { version: VERSION, readouts: readouts, diagnostics: diagnostics };
  }

  return {
    VERSION: VERSION,
    DEFAULT_CUT: DEFAULT_CUT,
    CITE: CITE,
    HEURISTICS: HEURISTICS,
    REPORTERS: REPORTERS,
    lookupReporter: lookupReporter,
    classifyHost: classifyHost,
    fluorescentFraction: fluorescentFraction,
    taggedFraction: taggedFraction,
    evaluate: evaluate,
    evaluateSource: evaluateSource,
  };
});
