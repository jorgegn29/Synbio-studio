/* Chassis nutrition budget.
   A promoter can be on and the culture still dead. This module reads the
   strain, the genotype, the medium, the supplements, and the auxotrophic
   markers already written in the file. It asks whether every cited
   requirement is present, and whether a marker can select on that medium.
   It does not score sequence geometry, does not rewrite a sequence, and
   does not write a lock or an export.

   Absolute requirements are only the ones a paper states for that strain,
   or alleles the file itself writes. A rich broth is not an assay: treating
   tryptone or yeast extract as a source of amino acids and thiamine is
   marked heuristic. Doses are not compared. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChassisNutritionCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;

  const CITE = {
    demerec: 'Demerec M, Adelberg EA, Clark AJ, Hartman PE. 1966. Genetics 54:61-76. doi:10.1093/genetics/54.1.61: thi, leu, pro, his, ura, met, lys, trp y bio nombran el requisito. Este módulo usa esa lectura del símbolo. No toma una concentración de ese artículo.',
    anderson: 'Anderson EH. 1946. PNAS 32:120-128. doi:10.1073/pnas.32.5.120: el medio de amonio es sales, dextrosa y NH4Cl, sin asparagina. No lista aminoácidos ni tiamina.',
    cowie: 'Cowie DB, Bolton ET, Sands MK. 1950. J. Bacteriol. 60:233-248. doi:10.1128/jb.60.3.233-248.1950: la nota del medio M-9 de Anderson lista sales, NH4Cl y glucosa. No lista aminoácidos ni tiamina. Este módulo no compara los gramos de esa nota con los de recetas posteriores.',
    bertani: 'Bertani G. 1951. J. Bacteriol. 62:293-300. doi:10.1128/jb.62.3.293-300.1951: LB es triptona, extracto de levadura, NaCl y glucosa. Es un caldo indefinido. Este módulo no mide tiamina ni aminoácidos en un lote.',
    hanahan: 'Hanahan D. 1983. J. Mol. Biol. 166:557-580. doi:10.1016/S0022-2836(83)80284-8: SOB y SOC se preparan con triptona y extracto de levadura. Agruparlos con LB es heurístico para vitaminas y aminoácidos.',
    sherman: 'Sherman F. 2002. Methods Enzymol. 350:3-41. doi:10.1016/S0076-6879(02)50954-X: SD es la base sin aminoácidos más dextrosa. La tabla de vitaminas incluye biotina (20 μg/L) y tiamina (400 μg/L). SC es SD más los suplementos de la Tabla VIII (entre ellos histidina, leucina, metionina, lisina, triptófano y uracilo). No lista prolina. Este módulo no compara esas cantidades con una dosis escrita.',
    brachmann: 'Brachmann CB, Davies A, Cost GJ, Caputo E, Li J, Hieter P, Boeke JD. 1998. Yeast 14:115-132. doi:10.1002/(SICI)1097-0061(19980130)14:2<115::AID-YEA204>3.0.CO;2-2: BY4741 es MATa his3Δ1 leu2Δ0 met15Δ0 ura3Δ0. BY4742 es MATα his3Δ1 leu2Δ0 lys2Δ0 ura3Δ0. BY4743 es el diploide his3Δ1/his3Δ1 leu2Δ0/leu2Δ0 LYS2/lys2Δ0 met15Δ0/MET15 ura3Δ0/ura3Δ0.',
    mortimer: 'Mortimer RK, Johnston JR. 1986. Genetics 113:35-43. doi:10.1093/genetics/113.1.35: S288C solo requiere biotina, una fuente de nitrógeno, glucosa, sales y oligoelementos. gal2 de S288C viene de EM93. Este módulo no decide si gal2 impide el crecimiento aerobio.',
    jensen: 'Jensen KF. 1993. J. Bacteriol. 175:3401-3407. doi:10.1128/jb.175.11.3401-3407.1993: MG1655 y W3110 crecen en medio mínimo sin uracilo, un 10-15% más lentos, por un corrimiento en rph que baja pyrE. Con uracilo esa estimulación desaparece en el experimento. 20 μg/ml es la concentración de su tabla, no un umbral de este módulo.',
    durfee: 'Durfee T, Nelson R, Baldwin S, Plunkett G, Burland V, Mau B, Petrosino JF, Qin X, Muzny DM, Ayele M, Gibbs RA, Csörgő B, Pósfai G, Weinstock GM, Blattner FR. 2008. J. Bacteriol. 190:2597-2606. doi:10.1128/JB.01695-07: DH10B es auxótrofo estricto solo para leucina, por la deleción de leuLABCD dentro de Δ(ara-leu)7697. Con leucina en MOPS y 0,1% de glucosa midieron 76 min de duplicación, y 69 min para MG1655. Esos tiempos no se comparan aquí. ΔlacX74 está en la misma tabla.',
    yanisch: 'Yanisch-Perron C, Vieira J, Messing J. 1985. Gene 33:103-119. doi:10.1016/0378-1119(85)90120-9: JM109 es recA1 endA1 gyrA96 thi hsdR17 supE44 relA1 Δ(lac-proAB) [F´ traD36 proAB lacIqZΔM15]. La construcción se seleccionó en prolina. thi no está en el F´.',
    studier: 'Studier FW. 2005. Protein Expr. Purif. 41:207-234. doi:10.1016/j.pep.2005.01.016: llama prototrófico a BL21(DE3). DE3 no añade un requisito nutricional. Este módulo no convierte el token gal de otras fichas en un fallo.',
    woodcock: 'Woodcock DM, Crowther PJ, Doherty J, Jefferson S, DeCruz E, Noyer-Weidner M, Smith SS, Michael MZ, Graham MW. 1989. Nucleic Acids Res. 17:3469-3478. doi:10.1093/nar/17.9.3469: comparan tolerancia a la metilación de citosina. Las fichas de DH5α citan ese artículo para thi-1 y Δ(lacZYA-argF)U169. No es una curva de crecimiento en M9.',
    legrain: 'Legrain C, Halleux P, Stalon V, Glansdorff N. 1972. Eur. J. Biochem. 27:93-102. doi:10.1111/j.1432-1033.1972.tb01814.x: en E. coli K-12 cualquiera de argF o argI produce una ornitina carbamoiltransferasa funcional. Borrar solo argF no es una auxotrofía de arginina. Bachmann BJ. 1990. Microbiol. Rev. 54:130-197. doi:10.1128/mr.54.2.130-197.1990 los lista como genes duplicados.',
    jacob: 'Jacob F, Monod J. 1961. J. Mol. Biol. 3:318-356. doi:10.1016/S0022-2836(61)80072-7: lacZ y lacY son necesarios para usar lactosa. Un error de carbono aquí es esa consecuencia de la deleción, no una curva de crecimiento de este módulo.',
    neidhardt: 'Neidhardt FC, Bloch PL, Smith DF. 1974. J. Bacteriol. 119:736-747. doi:10.1128/jb.119.3.736-747.1974: describen un medio definido para enterobacterias. Tratar MOPS como M9, sin aminoácidos y sin tiamina salvo suplemento, es heurístico: este módulo no copia su tabla de micronutrientes.',
  };

  const HEURISTICS = {
    'dh5a-name': 'Es heurístico cargar thi-1 y Δ(lacZYA-argF)U169 desde el nombre DH5α. Woodcock et al. 1989 miden tolerancia a la metilación, no el crecimiento en M9. El genotipo escrito sustituye esta ficha.',
    'top10-alias': 'Es heurístico leer TOP10 como DH10B. Durfee et al. 2008 secuenciaron DH10B, no TOP10. La leucina y ΔlacX74 se copian de esa ficha y el mensaje lo dice.',
    'rich-broth': 'Es heurístico tratar un caldo de triptona, peptona o extracto de levadura como fuente de aminoácidos, uracilo, tiamina y biotina. Bertani no midió esas moléculas en un lote. Una clave omit lo anula.',
    'sob-soc': 'Es heurístico agrupar SOB y SOC con LB para aminoácidos y tiamina. Hanahan los construye con triptona y extracto de levadura. No es un análisis del lote.',
    'yt-tb': 'Es heurístico agrupar 2×YT y Terrific Broth con LB. El nombre dice triptona y extracto. No hay una medida de vitaminas en este módulo.',
    'mops-as-m9': 'Es heurístico tratar MOPS como M9: sin aminoácidos y sin tiamina salvo suplemento. Neidhardt, Bloch y Smith describen un medio definido. Su tabla de micronutrientes no se copia.',
    'sd-dropout-ambiguous': 'Es heurístico no interpretar SD-Ura. Unos laboratorios lo usan como SC menos uracilo y otros como SD más uracilo. Hay que escribir SC-Ura o supplement.',
    'f-prime-assumed': 'Es heurístico mantener el F´ proAB de JM109 cuando el archivo no escribe F-. Yanisch-Perron lo incluyen en la cepa. F- en el genotipo lo quita.',
    'dose-not-compared': 'Una dosis escrita no se compara. Sherman publica 20 μg/L de biotina y 400 μg/L de tiamina en la base, y otras cantidades en SC. Jensen usó 20 μg/ml de uracilo. Durfee midió 76 min y 69 min. Ninguno de esos números es un corte.',
    'marker-not-expression': 'Es heurístico leer el token del marcador como el gen que complementa. No se comprueba que se exprese ni que sea el alelo de esa especie.',
    'yeast-marker-not-ecoli': 'Es heurístico no aplicar LEU2, URA3, HIS3, TRP1, LYS2 o MET15 de levadura a E. coli. No es una medida de que nunca complementen.',
    'ecoli-marker-not-yeast': 'Es heurístico no aplicar leuABCD o proAB de E. coli a levadura.',
  };

  const LABEL = {
    thiamine: 'tiamina',
    leucine: 'leucina',
    proline: 'prolina',
    histidine: 'histidina',
    uracil: 'uracilo',
    methionine: 'metionina',
    lysine: 'lisina',
    tryptophan: 'triptófano',
    biotin: 'biotina',
  };

  const TRACKED = Object.keys(LABEL);

  const WORD = {
    thiamine: ['thiamine', 'thiamin', 'tiamina', 'vitaminb1', 'vitb1', 'thi'],
    leucine: ['leucine', 'leucina', 'leu'],
    proline: ['proline', 'prolina', 'pro'],
    histidine: ['histidine', 'histidina', 'his'],
    uracil: ['uracil', 'uracilo', 'ura'],
    methionine: ['methionine', 'metionina', 'met'],
    lysine: ['lysine', 'lisina', 'lys'],
    tryptophan: ['tryptophan', 'triptofano', 'trp'],
    biotin: ['biotin', 'biotina', 'bio'],
  };

  function card(id, organism, aliases, requirements, extra) {
    const info = extra || {};
    return {
      id: id,
      organism: organism,
      aliases: aliases,
      requirements: requirements,
      lac: !!info.lac,
      gal2: !!info.gal2,
      argfOnly: !!info.argfOnly,
      episome: info.episome || [],
      hetero: info.hetero || null,
      prototroph: !!info.prototroph,
      limitation: info.limitation || null,
      heuristic: info.heuristic || null,
      cite: info.cite,
    };
  }

  function need(nutrient, allele, cite, heuristic) {
    return { nutrient: nutrient, allele: allele, cite: cite, heuristic: heuristic || null, absolute: true };
  }

  const STRAIN_LIST = [
    card('DH5a', 'ecoli', ['dh5alpha', 'dh5a'], [
      need('thiamine', 'thi-1', CITE.woodcock, 'dh5a-name'),
    ], { lac: true, argfOnly: true, heuristic: 'dh5a-name', cite: CITE.woodcock }),
    card('DH10B', 'ecoli', ['dh10b'], [
      need('leucine', 'Δ(ara-leu)7697 / leuLABCD', CITE.durfee, null),
    ], { lac: true, cite: CITE.durfee }),
    card('TOP10', 'ecoli', ['top10'], [
      need('leucine', 'Δ(ara-leu)7697, copiado de DH10B', CITE.durfee, 'top10-alias'),
    ], { lac: true, heuristic: 'top10-alias', cite: CITE.durfee }),
    card('BL21', 'ecoli', ['bl21de3', 'bl21ai', 'bl21'], [], {
      prototroph: true, cite: CITE.studier,
    }),
    card('MG1655', 'ecoli', ['mg1655'], [], {
      limitation: { nutrient: 'uracil', allele: 'rph-1', cite: CITE.jensen },
      cite: CITE.jensen,
    }),
    card('W3110', 'ecoli', ['w3110'], [], {
      limitation: { nutrient: 'uracil', allele: 'rph-1', cite: CITE.jensen },
      cite: CITE.jensen,
    }),
    card('JM109', 'ecoli', ['jm109'], [
      need('thiamine', 'thi', CITE.yanisch, null),
      need('proline', 'Δ(lac-proAB)', CITE.yanisch, null),
    ], { lac: true, episome: ['proline'], cite: CITE.yanisch }),
    card('BY4741', 'yeast', ['by4741'], [
      need('histidine', 'his3Δ1', CITE.brachmann, null),
      need('leucine', 'leu2Δ0', CITE.brachmann, null),
      need('methionine', 'met15Δ0', CITE.brachmann, null),
      need('uracil', 'ura3Δ0', CITE.brachmann, null),
    ], { cite: CITE.brachmann }),
    card('BY4742', 'yeast', ['by4742'], [
      need('histidine', 'his3Δ1', CITE.brachmann, null),
      need('leucine', 'leu2Δ0', CITE.brachmann, null),
      need('lysine', 'lys2Δ0', CITE.brachmann, null),
      need('uracil', 'ura3Δ0', CITE.brachmann, null),
    ], { cite: CITE.brachmann }),
    card('BY4743', 'yeast', ['by4743'], [
      need('histidine', 'his3Δ1/his3Δ1', CITE.brachmann, null),
      need('leucine', 'leu2Δ0/leu2Δ0', CITE.brachmann, null),
      need('uracil', 'ura3Δ0/ura3Δ0', CITE.brachmann, null),
    ], {
      cite: CITE.brachmann,
      hetero: 'met15Δ0/MET15 y LYS2/lys2Δ0 no son requisitos: queda una copia silvestre.',
    }),
    card('S288C', 'yeast', ['s288c'], [
      need('biotin', 'requisito de biotina', CITE.mortimer, null),
    ], { gal2: true, cite: CITE.mortimer }),
  ];

  const STRAINS = {};
  STRAIN_LIST.forEach(function (item) { STRAINS[item.id] = item; });

  const MARKERS = [
    { id: 'leu2', nutrient: 'leucine', host: 'yeast' },
    { id: 'ura3', nutrient: 'uracil', host: 'yeast' },
    { id: 'his3', nutrient: 'histidine', host: 'yeast' },
    { id: 'trp1', nutrient: 'tryptophan', host: 'yeast' },
    { id: 'lys2', nutrient: 'lysine', host: 'yeast' },
    { id: 'met15', nutrient: 'methionine', host: 'yeast' },
    { id: 'met17', nutrient: 'methionine', host: 'yeast' },
    { id: 'leuabcd', nutrient: 'leucine', host: 'ecoli' },
    { id: 'leub', nutrient: 'leucine', host: 'ecoli' },
    { id: 'proab', nutrient: 'proline', host: 'ecoli' },
    { id: 'leucine', nutrient: 'leucine', host: 'any' },
    { id: 'leucina', nutrient: 'leucine', host: 'any' },
    { id: 'thiamine', nutrient: 'thiamine', host: 'any' },
    { id: 'tiamina', nutrient: 'thiamine', host: 'any' },
    { id: 'uracil', nutrient: 'uracil', host: 'any' },
    { id: 'uracilo', nutrient: 'uracil', host: 'any' },
    { id: 'histidine', nutrient: 'histidine', host: 'any' },
    { id: 'histidina', nutrient: 'histidine', host: 'any' },
    { id: 'methionine', nutrient: 'methionine', host: 'any' },
    { id: 'metionina', nutrient: 'methionine', host: 'any' },
    { id: 'lysine', nutrient: 'lysine', host: 'any' },
    { id: 'lisina', nutrient: 'lysine', host: 'any' },
    { id: 'tryptophan', nutrient: 'tryptophan', host: 'any' },
    { id: 'triptofano', nutrient: 'tryptophan', host: 'any' },
    { id: 'proline', nutrient: 'proline', host: 'any' },
    { id: 'prolina', nutrient: 'proline', host: 'any' },
    { id: 'biotin', nutrient: 'biotin', host: 'any' },
    { id: 'biotina', nutrient: 'biotin', host: 'any' },
  ];

  function soft(value) {
    return String(value || '')
      .replace(/Δ/g, 'delta')
      .replace(/α/g, 'alpha')
      .replace(/[μµ]/g, 'u')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function fold(value) {
    return soft(value).replace(/[^a-z0-9]+/g, '');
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

  function blankParsed() {
    return {
      strain: '',
      organism: '',
      genotype: '',
      medium: '',
      carbon: '',
      supplements: '',
      omits: '',
      selects: '',
      markers: [],
      fplasmid: '',
      line: { strain: 1, genotype: 1, medium: 1, supplement: 1, select: 1, marker: 1 },
      dose: false,
    };
  }

  function parseSource(text) {
    const parsed = blankParsed();
    uncomment(text).split('\n').forEach(function (line, index) {
      const trimmed = line.trim();
      const keyed = trimmed.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);
      if (!keyed) return;
      const key = keyed[1].toLowerCase();
      const value = stripValue(keyed[2]);
      if (!value && key !== 'nutrition') return;
      const lineNo = index + 1;
      if (key === 'strain') {
        parsed.strain = value;
        parsed.line.strain = lineNo;
      } else if (key === 'organism' || key === 'host' || key === 'codon_host') {
        if (!parsed.organism) parsed.organism = value;
      } else if (key === 'genotype') {
        parsed.genotype += ' ' + value;
        parsed.line.genotype = lineNo;
      } else if (key === 'medium' || key === 'growth_medium') {
        parsed.medium += ' ' + value;
        parsed.line.medium = lineNo;
      } else if (key === 'carbon' || key === 'carbon_source') {
        parsed.carbon += ' ' + value;
      } else if (key === 'supplement' || key === 'supplements') {
        parsed.supplements += ', ' + value;
        parsed.line.supplement = lineNo;
      } else if (key === 'omit' || key === 'omits') {
        parsed.omits += ', ' + value;
      } else if (key === 'select' || key === 'selection') {
        parsed.selects += ', ' + value;
        parsed.line.select = lineNo;
      } else if (key === 'marker' || key === 'resistance' || key === 'auxotroph') {
        parsed.markers.push({ token: value, line: lineNo });
        parsed.line.marker = lineNo;
      } else if (key === 'f_plasmid' || key === 'fplasmid') {
        parsed.fplasmid = value;
      }
      if (/\d/.test(value) && (key === 'supplement' || key === 'supplements' || key === 'medium' || key === 'growth_medium')) {
        parsed.dose = true;
      }
    });
    parsed.genotype = parsed.genotype.trim();
    parsed.medium = parsed.medium.trim();
    parsed.carbon = parsed.carbon.trim();
    return parsed;
  }

  function fromObject(input) {
    const src = input || {};
    const parsed = blankParsed();
    parsed.strain = src.strain || '';
    parsed.organism = src.organism || src.host || '';
    parsed.genotype = src.genotype || '';
    parsed.medium = src.medium || src.growth_medium || '';
    parsed.carbon = src.carbon || src.carbon_source || '';
    parsed.supplements = Array.isArray(src.supplement) ? src.supplement.join(', ') : (src.supplement || src.supplements || '');
    parsed.omits = Array.isArray(src.omit) ? src.omit.join(', ') : (src.omit || '');
    parsed.selects = src.select || src.selection || '';
    parsed.fplasmid = src.f_plasmid || src.fplasmid || '';
    const markers = Array.isArray(src.marker) ? src.marker : (src.marker ? [src.marker] : []);
    parsed.markers = markers.map(function (token, index) {
      return { token: String(token), line: index + 1 };
    });
    parsed.dose = !!(src.dose);
    return parsed;
  }

  function findStrain(strainText, organismText) {
    const folded = fold(strainText);
    const ordered = STRAIN_LIST.slice().sort(function (a, b) {
      return b.aliases[0].length - a.aliases[0].length;
    });
    if (folded) {
      for (let i = 0; i < ordered.length; i += 1) {
        const item = ordered[i];
        for (let j = 0; j < item.aliases.length; j += 1) {
          if (folded.indexOf(item.aliases[j]) >= 0) return item;
        }
      }
    }
    return null;
  }

  function hostKind(strain, organismText) {
    if (strain) return strain.organism;
    const folded = fold(organismText);
    if (/cerevisiae|pombe|yeast|levadura/.test(folded)) return 'yeast';
    if (/coli|bl21|mg1655|w3110/.test(folded)) return 'ecoli';
    return '';
  }

  function scanGenotype(genotype) {
    const text = soft(genotype);
    const found = {
      add: {},
      remove: {},
      lac: false,
      gal2: false,
      argf: false,
      argi: false,
      fMinus: false,
      fPrime: false,
    };
    if (!text.trim()) return found;
    if (/thi\s*\+/.test(text)) found.remove.thiamine = true;
    else if (/thi(?:\s*-\s*1|\s*1|\s*-|\b)/.test(text)) found.add.thiamine = 'thi';
    const raw = String(genotype || '');
    const heteroMet = /MET15/.test(raw) && /met15/i.test(raw);
    const heteroLys = /LYS2/.test(raw) && /lys2/i.test(raw);
    if (/leu(?:b)?\s*\+/.test(text)) found.remove.leucine = true;
    else if (/leu(?:b\s*-?\s*6|2\s*(?:delta|d))/.test(text) || /delta\s*\(\s*ara\s*-?\s*leu\s*\)\s*7697/.test(text) || /delta\s*\(\s*ara\s*,\s*leu\s*\)\s*7697/.test(text)) {
      found.add.leucine = 'alelo leu del genotipo';
    }
    if (/his3\s*(?:delta|d|-)/.test(text)) found.add.histidine = 'his3';
    if (/ura3\s*(?:delta|d|-)/.test(text)) found.add.uracil = 'ura3';
    if (/met1[57]\s*(?:delta|d|-)/.test(text) && !heteroMet) found.add.methionine = 'met15/met17';
    if (/lys2\s*(?:delta|d|-)/.test(text) && !heteroLys) found.add.lysine = 'lys2';
    if (/trp1\s*(?:delta|d|-)/.test(text)) found.add.tryptophan = 'trp1';
    if (/bio1|bio6/.test(text)) found.add.biotin = 'bio1/bio6';
    if (/pro(?:ab)?\s*\+/.test(text) && !/delta\s*\(\s*lac\s*-?\s*proab\s*\)/.test(text)) found.remove.proline = true;
    if (/delta\s*\(\s*lac\s*-?\s*proab\s*\)/.test(text)) {
      found.add.proline = 'Δ(lac-proAB)';
      found.lac = true;
    }
    if (/lacx74|delta\s*lac|lacz/.test(text)) found.lac = true;
    if (/gal2/.test(text)) found.gal2 = true;
    if (/argf/.test(text)) found.argf = true;
    if (/argi(?:\s*-|delta|\s*d)/.test(text) || /delta\s*\(?\s*argi/.test(text)) found.argi = true;
    if (/rph\s*\+/.test(text)) found.remove.uracilLimitation = true;
    else if (/rph(?:\s*-\s*1|\s*1|\b)/.test(text)) found.add.uracilLimitation = 'rph-1';
    if (/\bf\s*-/.test(text) && !/f\s*'|f´|f prime/.test(text)) found.fMinus = true;
    if (/f\s*'|f´|f prime/.test(text) && /proab/.test(text)) found.fPrime = true;
    return found;
  }

  function lookupNutrient(id) {
    if (!id) return null;
    const keys = Object.keys(WORD);
    for (let i = 0; i < keys.length; i += 1) {
      if (WORD[keys[i]].indexOf(id) >= 0) return keys[i];
    }
    const marker = MARKERS.filter(function (item) { return item.id === id; })[0];
    return marker ? marker.nutrient : null;
  }

  function nutrientFromWord(token) {
    const id = fold(token);
    const direct = lookupNutrient(id);
    if (direct) return direct;
    if (id.charAt(0) === 'l') return lookupNutrient(id.slice(1));
    return null;
  }

  function splitList(value) {
    return soft(value).split(/,|;|\/|\band\b|\by\b/).map(function (part) {
      return part.trim();
    }).filter(Boolean);
  }

  function collectNutrients(value) {
    const found = [];
    splitList(value).forEach(function (part) {
      const word = part.split(/\s+/)[0];
      const nutrient = nutrientFromWord(word) || nutrientFromWord(part);
      if (nutrient && found.indexOf(nutrient) < 0) found.push(nutrient);
    });
    return found;
  }

  function carbonsOf(carbonText, mediumText) {
    const blob = soft(carbonText + ' ' + mediumText);
    const found = {};
    if (/\b(glucose|glucosa|dextrose|dextrosa)\b/.test(blob)) found.glucose = true;
    if (/\b(galactose|galactosa)\b/.test(blob)) found.galactose = true;
    if (/\b(glycerol|glicerol|glicerina)\b/.test(blob)) found.glycerol = true;
    if (/\b(lactose|lactosa)\b/.test(blob)) found.lactose = true;
    return found;
  }

  function classifyMedium(raw) {
    const text = soft(raw);
    if (!text.trim()) return null;
    if (/\bsd\s*-\s*[a-z]/.test(text)) {
      return { id: 'sd-ambiguous', kind: 'ambiguous', supplies: [], heuristic: 'sd-dropout-ambiguous', cite: CITE.sherman };
    }
    const dropout = text.match(/\b(?:sc|synthetic complete|completo sintetico)\b([^a-z0-9].*)?/);
    if (dropout) {
      const supplies = {
        thiamine: true, histidine: true, leucine: true, uracil: true,
        methionine: true, lysine: true, tryptophan: true, biotin: true,
      };
      const tail = dropout[1] || '';
      const cuts = tail.match(/-\s*([a-z]+)/g) || [];
      let unknownCut = false;
      cuts.forEach(function (cut) {
        const nutrient = nutrientFromWord(cut.replace(/^-/, ''));
        if (!nutrient) unknownCut = true;
        else delete supplies[nutrient];
      });
      if (unknownCut) {
        return { id: 'sc-unknown-cut', kind: 'unknown', supplies: [], heuristic: null, cite: CITE.sherman };
      }
      return { id: cuts.length ? 'sc-dropout' : 'sc', kind: 'defined', supplies: supplies, heuristic: null, cite: CITE.sherman };
    }
    if (/\b(sd|ynb|synthetic dextrose|sintetico minimo)\b/.test(text)) {
      return {
        id: 'sd', kind: 'defined', cite: CITE.sherman, heuristic: null,
        supplies: { thiamine: true, biotin: true },
      };
    }
    if (/\bm-?9\b/.test(text)) {
      return { id: 'm9', kind: 'defined', supplies: {}, heuristic: null, cite: CITE.anderson + ' ' + CITE.cowie };
    }
    if (/\bmops\b/.test(text)) {
      return { id: 'mops', kind: 'defined', supplies: {}, heuristic: 'mops-as-m9', cite: CITE.neidhardt };
    }
    if (/\b(lb|luria|lennox|lysogeny)\b/.test(text)) {
      return { id: 'lb', kind: 'rich', supplies: allSupplies(), heuristic: 'rich-broth', cite: CITE.bertani };
    }
    if (/\b(soc|sob)\b/.test(text)) {
      return { id: 'soc', kind: 'rich', supplies: allSupplies(), heuristic: 'sob-soc', cite: CITE.hanahan };
    }
    if (/\b(ypd|yepd)\b/.test(text)) {
      return { id: 'ypd', kind: 'rich', supplies: allSupplies(), heuristic: 'rich-broth', cite: CITE.sherman };
    }
    if (/\b(2\s*x\s*yt|2xyt)\b/.test(text) || /\bterrific\b/.test(text) || /\btb\b/.test(text)) {
      return { id: 'rich-named', kind: 'rich', supplies: allSupplies(), heuristic: 'yt-tb', cite: CITE.bertani };
    }
    return { id: 'unknown', kind: 'unknown', supplies: [], heuristic: null, cite: null };
  }

  function allSupplies() {
    const supplies = {};
    TRACKED.forEach(function (nutrient) { supplies[nutrient] = true; });
    return supplies;
  }

  function markerSupply(markers, organism) {
    const supplies = {};
    const ignored = [];
    markers.forEach(function (marker) {
      const id = fold(marker.token.split(/[\s,;/]+/)[0]);
      const hit = MARKERS.filter(function (item) { return item.id === id; })[0];
      if (!hit) return;
      if (hit.host !== 'any' && organism && hit.host !== organism) {
        ignored.push({ token: marker.token, nutrient: hit.nutrient, line: marker.line, host: hit.host });
        return;
      }
      if (!organism && hit.host !== 'any') {
        ignored.push({ token: marker.token, nutrient: hit.nutrient, line: marker.line, host: hit.host });
        return;
      }
      supplies[hit.nutrient] = { token: marker.token, line: marker.line };
    });
    return { supplies: supplies, ignored: ignored };
  }

  function judge(parsed) {
    const strain = findStrain(parsed.strain, parsed.organism);
    const organism = hostKind(strain, parsed.organism || parsed.strain);
    const geno = scanGenotype(parsed.genotype);
    const medium = classifyMedium(parsed.medium);
    const carbons = carbonsOf(parsed.carbon, parsed.medium);
    const supplements = collectNutrients(parsed.supplements);
    const omits = collectNutrients(parsed.omits);
    const selects = collectNutrients(parsed.selects);
    const marked = markerSupply(parsed.markers, organism);
    const heuristics = [];
    function note(id) {
      if (id && heuristics.indexOf(id) < 0) heuristics.push(id);
    }
    if (parsed.dose) note('dose-not-compared');
    if (strain && strain.heuristic) note(strain.heuristic);
    if (medium && medium.heuristic) note(medium.heuristic);

    const requirements = [];
    const seen = {};
    function pushNeed(item, line) {
      if (!item || seen[item.nutrient]) return;
      if (geno.remove[item.nutrient]) return;
      seen[item.nutrient] = 1;
      requirements.push({
        nutrient: item.nutrient,
        allele: item.allele,
        cite: item.cite,
        heuristic: item.heuristic,
        absolute: item.absolute !== false,
        line: line,
      });
      if (item.heuristic) note(item.heuristic);
    }

    if (strain) {
      strain.requirements.forEach(function (item) { pushNeed(item, parsed.line.strain); });
    }
    Object.keys(geno.add).forEach(function (nutrient) {
      if (nutrient === 'uracilLimitation') return;
      pushNeed({
        nutrient: nutrient,
        allele: geno.add[nutrient],
        cite: CITE.demerec,
        heuristic: null,
        absolute: true,
      }, parsed.line.genotype);
    });

    let limitation = strain ? strain.limitation : null;
    if (geno.remove.uracilLimitation) limitation = null;
    if (geno.add.uracilLimitation) {
      limitation = { nutrient: 'uracil', allele: geno.add.uracilLimitation, cite: CITE.jensen };
    }

    let episome = strain ? strain.episome.slice() : [];
    if (geno.fMinus || /absent|no|minus|perdido|curado|cured/i.test(parsed.fplasmid)) episome = [];
    if (geno.fPrime && episome.indexOf('proline') < 0) episome.push('proline');
    const assumedEpisome = strain && strain.episome.length && !geno.fMinus && !geno.fPrime && !parsed.fplasmid;
    if (assumedEpisome) note('f-prime-assumed');

    const lac = (strain && strain.lac) || geno.lac;
    const gal2 = (strain && strain.gal2) || geno.gal2;
    const argfOnly = ((strain && strain.argfOnly) || geno.argf) && !geno.argi;

    function omitted(nutrient) {
      return omits.indexOf(nutrient) >= 0;
    }

    function sourceOf(nutrient) {
      if (omitted(nutrient)) return null;
      if (supplements.indexOf(nutrient) >= 0) return { kind: 'supplement', cite: null };
      if (marked.supplies[nutrient]) return { kind: 'marker', cite: null, token: marked.supplies[nutrient].token, line: marked.supplies[nutrient].line };
      if (episome.indexOf(nutrient) >= 0) return { kind: 'episome', cite: CITE.yanisch };
      if (medium && medium.supplies && medium.supplies[nutrient]) {
        return { kind: medium.kind === 'rich' ? 'rich' : 'recipe', cite: medium.cite, heuristic: medium.heuristic };
      }
      return null;
    }

    const diagnostics = [];
    function add(code, severity, line, message) {
      diagnostics.push({ code: code, severity: severity, line: line || 1, message: code + ': ' + message });
    }

    const namedSomething = !!(parsed.strain || parsed.genotype || parsed.medium || parsed.supplements || parsed.selects || parsed.markers.length);
    if (!namedSomething) {
      return {
        version: VERSION,
        strain: null,
        medium: null,
        requirements: [],
        diagnostics: [],
        heuristics: [],
        applicable: false,
      };
    }

    if (!strain && !Object.keys(geno.add).length && !limitation) {
      add('I-NUT-UNKNOWN', 'info', parsed.line.strain, 'la cepa no está en la ficha. No se inventa una auxotrofía. ' + CITE.demerec);
    }

    if (strain && strain.heuristic === 'top10-alias') {
      add('I-NUT-ALIAS', 'info', parsed.line.strain, 'TOP10 se lee como DH10B. ' + HEURISTICS['top10-alias']);
    }

    if (argfOnly) {
      add('I-NUT-ARGF', 'info', parsed.line.strain, 'Δ(lacZYA-argF) no pide arginina: argI sigue codificando la ornitina carbamoiltransferasa. ' + CITE.legrain);
    }

    if (strain && strain.hetero) {
      add('I-NUT-HETERO', 'info', parsed.line.strain, strain.hetero + ' ' + CITE.brachmann);
    }

    if (!medium) {
      add('I-NUT-NOMEDIUM', 'info', parsed.line.strain, 'sin medio no se juzga el hueco. No se supone LB ni M9.');
    } else if (medium.kind === 'unknown' || medium.kind === 'ambiguous') {
      const why = medium.kind === 'ambiguous'
        ? HEURISTICS['sd-dropout-ambiguous']
        : 'el medio no está en la tabla. No se declara un hueco sobre una composición que no se leyó.';
      add('W-NUT-MEDIUM', 'warning', parsed.line.medium, why + (medium.cite ? ' ' + medium.cite : ''));
    }

    const canGap = medium && (medium.kind === 'defined' || medium.kind === 'rich');

    requirements.forEach(function (item) {
      const supply = sourceOf(item.nutrient);
      const name = LABEL[item.nutrient];
      if (!supply) {
        if (!canGap) return;
        const heuristic = item.heuristic ? ' ' + HEURISTICS[item.heuristic] : '';
        add('E-NUT-GAP', 'error', item.line, name + ' falta para ' + item.allele + '.' + heuristic + ' ' + item.cite + ' No es una curva de crecimiento de este módulo.');
        return;
      }
      if (supply.kind === 'rich') {
        note(supply.heuristic || 'rich-broth');
        add('I-NUT-RICH', 'info', parsed.line.medium, name + ' se da por presente en el caldo. ' + HEURISTICS[supply.heuristic || 'rich-broth'] + ' ' + (supply.cite || ''));
        return;
      }
      if (supply.kind === 'recipe') {
        add('I-NUT-COVER', 'info', parsed.line.medium, name + ' está en la receta citada, no como supuesto de un caldo. ' + (supply.cite || item.cite));
        return;
      }
      if (supply.kind === 'marker') {
        note('marker-not-expression');
        add('I-NUT-COVER', 'info', supply.line, name + ' la cubre el marcador ' + supply.token + '. ' + HEURISTICS['marker-not-expression']);
        return;
      }
      if (supply.kind === 'supplement') {
        add('I-NUT-COVER', 'info', parsed.line.supplement, name + ' está en supplement. La dosis no se compara. ' + HEURISTICS['dose-not-compared']);
        return;
      }
      if (supply.kind === 'episome') {
        const assumed = assumedEpisome ? ' ' + HEURISTICS['f-prime-assumed'] : '';
        add('I-NUT-COVER', 'info', parsed.line.strain, name + ' la cubre el F´ proAB.' + assumed + ' ' + CITE.yanisch);
      }
    });

    if (limitation && canGap && !sourceOf(limitation.nutrient) && (medium.kind === 'defined' || omitted(limitation.nutrient))) {
      add('W-NUT-RPH', 'warning', parsed.line.genotype || parsed.line.strain, 'rph-1 (' + limitation.allele + ') deja a la cepa más lenta en mínimo sin uracilo. Siguen creciendo. ' + CITE.jensen + ' ' + HEURISTICS['dose-not-compared']);
    }

    marked.ignored.forEach(function (item) {
      const key = item.host === 'yeast' ? 'yeast-marker-not-ecoli' : 'ecoli-marker-not-yeast';
      note(key);
      add('I-NUT-MARKER', 'info', item.line, 'el marcador ' + item.token + ' no se aplica a este huésped. ' + HEURISTICS[key]);
    });

    selects.forEach(function (nutrient) {
      const required = requirements.some(function (item) { return item.nutrient === nutrient; });
      const supply = sourceOf(nutrient);
      if (!required) {
        add('W-NUT-ORPHAN', 'warning', parsed.line.select, 'la selección por ' + LABEL[nutrient] + ' no corresponde a un requisito de esta ficha. El marcador no selecciona. No es la coexistencia de dos plásmidos.');
        return;
      }
      if (supply && (supply.kind === 'rich' || supply.kind === 'recipe' || supply.kind === 'supplement')) {
        add('W-NUT-SELECT', 'warning', parsed.line.select, 'la selección por ' + LABEL[nutrient] + ' no distingue: el medio ya lo trae. No calcula colonias.');
      }
    });

    const usable = carbons.glucose || carbons.glycerol || carbons.galactose;
    if (lac && carbons.lactose && !usable) {
      add('E-NUT-CARBON', 'error', parsed.line.medium, 'la lactosa es el único carbono declarado y la cepa tiene una deleción lac. ' + CITE.jacob + ' ' + (strain && strain.lac ? strain.cite : CITE.durfee));
    }
    if (gal2 && carbons.galactose) {
      add('I-NUT-GAL2', 'info', parsed.line.medium, 'gal2 está en la genealogía. No se marca como fallo de crecimiento. ' + CITE.mortimer);
    }
    if (medium && (medium.id === 'm9' || medium.id === 'mops') && !carbons.glucose && !carbons.glycerol && !carbons.galactose && !carbons.lactose) {
      add('W-NUT-CARBON', 'warning', parsed.line.medium, 'M9 o MOPS sin carbono declarado. La nota de Cowie lista glucosa aparte de las sales. ' + CITE.cowie);
    }

    const severe = diagnostics.some(function (item) {
      return item.severity === 'error' || item.severity === 'warning';
    });
    if (!severe && strain && strain.prototroph && (!medium || medium.kind === 'defined' || medium.kind === 'rich')) {
      add('I-NUT-OK', 'info', parsed.line.strain, 'la ficha no trae una auxotrofía absoluta. ' + strain.cite + ' No es un certificado de crecimiento.');
    }

    return {
      version: VERSION,
      applicable: true,
      strain: strain ? { id: strain.id, organism: strain.organism, heuristic: strain.heuristic } : null,
      medium: medium ? { id: medium.id, kind: medium.kind, heuristic: medium.heuristic } : null,
      organism: organism,
      requirements: requirements.map(function (item) { return item.nutrient; }),
      carbons: Object.keys(carbons),
      diagnostics: diagnostics,
      heuristics: heuristics,
    };
  }

  function evaluate(input) {
    if (typeof input === 'string' || input == null) return judge(parseSource(input));
    return judge(fromObject(input));
  }

  function evaluateSource(text) {
    return evaluate(text);
  }

  return {
    VERSION: VERSION,
    CITE: CITE,
    HEURISTICS: HEURISTICS,
    STRAINS: STRAINS,
    LABEL: LABEL,
    evaluate: evaluate,
    evaluateSource: evaluateSource,
    parseSource: parseSource,
  };
});
