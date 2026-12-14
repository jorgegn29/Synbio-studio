/* Induction-state audit.
   A promoter sequence can be fine and the culture still silent, mixed, or
   impossible to turn off. This module reads the promoters, the host
   genotype, the carbon source, and the inducer already written in the
   file. It does not score spacer or hairpin geometry, does not rewrite a
   sequence, does not choose a dose, and does not write a lock or an export.

   What is cited is the qualitative result named in each marker. No fold,
   no millimolar cutoff, and no percent is taken from those papers and
   compared with a number in the file. A written dose is reported as
   unread. Anything tagged heuristic is a name alias or a refusal to
   invent an allele, not a measurement. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.InductionLogicCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;

  const CITE = {
    zubay: 'Zubay G, Schwartz D, Beckwith J. 1970. PNAS 66:104-110. doi:10.1073/pnas.66.1.104: CAP-cAMP activa los promotores sensibles a catabolito, entre ellos lac.',
    silverstone: 'Silverstone AE, Arditti RR, Magasanik B. 1970. PNAS 66:773-779. doi:10.1073/pnas.66.3.773: el mutante UV5 del promotor lac ya no exige CAP para una expresión alta.',
    deboer: 'de Boer HA, Comstock LJ, Vasser M. 1983. PNAS 80:21-25. doi:10.1073/pnas.80.1.21: tac es un híbrido de los promotores trp y lac.',
    amann: 'Amann E, Brosius J, Ptashne M. 1983. Gene 25:167-178. doi:10.1016/0378-1119(83)90222-6: regulan el promotor tac con el alelo lacIq.',
    muller: 'Müller-Hill B, Crapo L, Gilbert W. 1968. PNAS 59:1259-1264. doi:10.1073/pnas.59.4.1259: lacIq sobreproduce el represor. Este módulo no usa un factor numérico de ese artículo.',
    studier1986: 'Studier FW, Moffatt BA. 1986. J. Mol. Biol. 189:113-130. doi:10.1016/0022-2836(86)90385-2: el lisógeno DE3 lleva el gen 1 de T7 bajo el promotor lacUV5.',
    studier1990: 'Studier FW, Rosenberg AH, Dunn JJ, Dubendorff JW. 1990. Methods Enzymol. 185:60-89. doi:10.1016/0076-6879(90)85008-C: pLysS y pLysE aportan lisozima T7 y bajan la expresión basal. Este módulo no calcula esa basal.',
    guzman: 'Guzman LM, Belin D, Carson MJ, Beckwith J. 1995. J. Bacteriol. 177:4121-4130. doi:10.1128/jb.177.14.4121-4130.1995: la glucosa baja la expresión de PBAD por represión catabólica, y AraC participa en la activación.',
    siegele: 'Siegele DA, Hu JC. 1997. PNAS 94:8168-8172. doi:10.1073/pnas.94.15.8168: a concentraciones subsaturantes de arabinosa, PBAD da poblaciones mixtas.',
    khlebnikov: 'Khlebnikov A, Datsenko KA, Skaug T, Wanner BL, Keasling JD. 2001. Microbiology 147:3241-3247. doi:10.1099/00221287-147-12-3241: la cepa BW27783, con araE constitutivo y sin el consumo silvestre de arabinosa, homogeneiza PBAD.',
    englesberg: 'Englesberg E, Anderson RL, Weinberg R, Lee N, Hoffee P, Huttenhauer G, Boyer H. 1962. J. Bacteriol. 84:137-146. doi:10.1128/jb.84.1.137-146.1962: los mutantes araD son sensibles a arabinosa cuando la vía anterior produce el intermedio. Este módulo no calcula una concentración.',
    lutz: 'Lutz R, Bujard H. 1997. Nucleic Acids Res. 25:1203-1210. doi:10.1093/nar/25.6.1203: TetR reprime el operador tet en trans y la anhidrotetraciclina lo libera; lac y tet no comparten señal.',
    woodcock: 'Woodcock DM, Crowther PJ, Doherty J, Jefferson S, DeCruz E, Noyer-Weidner M, Smith SS, Michael MZ, Graham MW. 1989. Nucleic Acids Res. 17:3469-3478. doi:10.1093/nar/17.9.3469: DH5α lleva Δ(lacZYA-argF)U169, que elimina lacI.',
    grant: 'Grant SG, Jessee J, Bloom FR, Hanahan D. 1990. PNAS 87:4645-4649. doi:10.1073/pnas.87.12.4645: DH10B lleva ΔlacX74, araD139 y Δ(ara-leu)7697.',
    yanisch: 'Yanisch-Perron C, Vieira J, Messing J. 1985. Gene 33:103-119. doi:10.1016/0378-1119(85)90120-9: JM109 lleva Δ(lac-proAB) y un episoma F con lacIq.',
    blattner: 'Blattner FR et al. 1997. Science 277:1453-1462. doi:10.1126/science.277.5331.1453: publican el genoma de MG1655.',
    nehlin: 'Nehlin JO, Carlberg M, Ronne H. 1991. EMBO J. 10:3373-3377. doi:10.1002/j.1460-2075.1991.tb04901.x: MIG1 media la represión por glucosa de los genes GAL en S. cerevisiae.',
  };

  const HEURISTICS = {
    'mg1655-wildtype': 'Es heurístico leer MG1655 como K-12 con lacI cromosómico y sin lacIq, sin DE3 y sin ΔaraBAD. ' + CITE.blattner + ' Este módulo no realinea ese genoma. El genotipo escrito en el archivo manda.',
    'top10-as-dh10b': 'Es heurístico leer TOP10 como el genotipo DH10B de Grant et al. 1990. El nombre comercial no añade alelos. ' + CITE.grant,
    'trc-with-tac': 'Es heurístico agrupar trc con tac: los dos son híbridos trp-lac abiertos por IPTG. El artículo de tac es de Boer et al. 1983. No se afirma que trc tenga la misma respuesta a glucosa.',
    't7lac-lacIq': 'Es heurístico pedir lacIq para un token T7lac. El nombre se lee como promotor T7 con operador lac. Amann et al. 1983 lo muestran para tac, no para ese token. No es una medida de expresión basal.',
    'bba-r0010': 'Es heurístico leer BBa_R0010 como el promotor lac salvaje. No es un alineamiento de su secuencia. La biología citada es la del promotor lac.',
    'bba-r0040': 'Es heurístico leer BBa_R0040 como un promotor con operador tet. No es un alineamiento. La biología citada es la de Lutz y Bujard 1997.',
    'carbon-from-medium': 'Es heurístico leer la glucosa desde el texto del medio cuando no hay una clave carbon. La presencia de la palabra basta. El porcentaje escrito no se compara.',
    'de3-without-bl21': 'Es heurístico aceptar un DE3 que no nombra a BL21 como fuente de la ARN polimerasa T7. Studier y Moffatt 1986 construyen el lisógeno en BL21. No se niega otro fondo.',
    'dose-not-judged': 'Hay una dosis escrita. No se compara con ningún umbral.',
    'chromosomal-tetR': 'Es heurístico no suponer un tetR cromosómico en E. coli. TetR llega con Tn10, no con el cromosoma de K-12.',
  };

  /* Rule 5 already errors on promoter token pT7 when organism is one of
     these and the organism string does not contain BL21 or DE3. This
     module stays quiet in that exact case so the same gap is not marked
     twice. BL21 without DE3 is not in that rule: the organism regex there
     treats every BL21 string as if it carried the polymerase. */
  const RULE5_HOSTS = {
    E_coli: 1,
    'E. coli': 1,
    E_coli_: 1,
    P_putida: 1,
    V_natriegens: 1,
    S_typhimurium: 1,
    B_subtilis: 1,
    C_glutamicum: 1,
    L_lactis: 1,
    S_cerevisiae: 1,
    P_pastoris: 1,
    CHO: 1,
    HEK293: 1,
    A_thaliana: 1,
    N_benthamiana: 1,
  };

  const PROMOTERS = {
    plac: { family: 'lac' },
    lacp: { family: 'lac' },
    bbar0010: { family: 'lac', heuristic: 'bba-r0010' },
    lacuv5: { family: 'lacUV5' },
    placuv5: { family: 'lacUV5' },
    ptac: { family: 'tac' },
    tac: { family: 'tac' },
    ptrc: { family: 'tac', heuristic: 'trc-with-tac' },
    trc: { family: 'tac', heuristic: 'trc-with-tac' },
    pt7: { family: 't7' },
    t7: { family: 't7' },
    t7promoter: { family: 't7' },
    t7prom: { family: 't7' },
    t7lac: { family: 't7lac' },
    pt7lac: { family: 't7lac' },
    pbad: { family: 'pbad' },
    arabad: { family: 'pbad' },
    para: { family: 'pbad' },
    parabad: { family: 'pbad' },
    ptet: { family: 'tet' },
    bbar0040: { family: 'tet', heuristic: 'bba-r0040' },
    plteto1: { family: 'tet' },
    plteto: { family: 'tet' },
    pgal1: { family: 'gal' },
    gal1: { family: 'gal' },
    pgal10: { family: 'gal' },
    gal10: { family: 'gal' },
  };

  const GENE_RES = [
    [/lacI\s*\^\s*q/i, 'lacIq'],
    [/\blacIq\b/i, 'lacIq'],
    [/\blacI\b/i, 'lacI'],
    [/\baraC\b/i, 'araC'],
    [/\btetR\b/i, 'tetR'],
    [/\bpLysS\b/i, 'pLysS'],
    [/\bpLysE\b/i, 'pLysE'],
    [/\blysS\b/i, 'lysS'],
    [/\blysY\b/i, 'lysY'],
    [/T7\s*_?\s*RNAP/i, 't7rnap'],
    [/gene\s*1\s*_?\s*T7/i, 't7rnap'],
    [/\bT7\s+lysozyme\b/i, 'lysozyme'],
    [/\blysozyme\b/i, 'lysozyme'],
  ];

  const CONTEXT_KEYS = {
    strain: 1, genotype: 1, organism: 1, host: 1, codon_host: 1,
    inducer: 1, inducers: 1, carbon: 1, carbon_source: 1,
    medium: 1, growth_medium: 1, expression: 1, state: 1,
    uniform: 1, homogeneous: 1, orthogonal: 1,
  };

  const INDUCER_MAP = {
    iptg: 'iptg',
    lactosa: 'iptg',
    lactose: 'iptg',
    alolactosa: 'iptg',
    allolactose: 'iptg',
    allolactosa: 'iptg',
    arabinosa: 'ara',
    arabinose: 'ara',
    larabinosa: 'ara',
    larabinose: 'ara',
    atc: 'tet',
    anhidrotetraciclina: 'tet',
    anhydrotetracycline: 'tet',
    tetraciclina: 'tet',
    tetracycline: 'tet',
    galactosa: 'gal',
    galactose: 'gal',
    temperatura: 'thermal',
    temperature: 'thermal',
  };

  const SIGNAL_NAME = {
    iptg: 'IPTG, lactosa o alolactosa',
    ara: 'L-arabinosa',
    tet: 'anhidrotetraciclina o tetraciclina',
    gal: 'galactosa',
    thermal: 'un cambio de temperatura',
  };

  const ON = { on: 1, induced: 1, open: 1, alto: 1, high: 1, yes: 1, si: 1, true: 1 };
  const OFF = { off: 1, uninduced: 1, closed: 1, no: 1, false: 1, repressed: 1, apagado: 1 };

  function blank() {
    return {
      version: VERSION,
      promoters: [],
      genes: [],
      host: null,
      carbon: null,
      inducers: [],
      unknownInducers: [],
      state: null,
      diagnostics: [],
      heuristics: [],
    };
  }

  function soft(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[Δδ]/g, 'del')
      .replace(/\^/g, '');
  }

  function flat(value) {
    return soft(value).replace(/α/g, 'a').replace(/alpha/g, 'a').replace(/alfa/g, 'a').replace(/[^a-z0-9]+/g, '');
  }

  function hasWord(text, word) {
    return new RegExp('(^|[^a-z])' + word + '([^a-z]|$)').test(text);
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

  function classifyPromoter(name) {
    const id = flat(name);
    const row = PROMOTERS[id];
    if (!row) return null;
    return { name: String(name), id: id, family: row.family, heuristic: row.heuristic || null };
  }

  function cardFromFlat(token) {
    if (!token) return null;
    if (token.includes('bw27783')) return 'bw27783';
    if (token.includes('jm109')) return 'jm109';
    if (token.includes('dh10b')) return 'dh10b';
    if (token.includes('top10')) return 'top10';
    if (token.includes('dh5a')) return 'dh5a';
    if (token.includes('mg1655')) return 'mg1655';
    if (token.includes('bl21') && token.includes('de3')) return 'bl21de3';
    if (token.includes('bl21')) return 'bl21';
    if (token.includes('de3')) return 'de3only';
    return null;
  }

  function emptyAlleles() {
    return {
      cardId: null,
      cite: null,
      heuristic: null,
      lacI: 'unstated',
      lacIq: false,
      de3: false,
      araD: false,
      araDeletion: false,
      araC: 'unstated',
      tetR: 'unstated',
      homogeneousAra: false,
      constitutiveAraE: false,
      conflict: false,
      cards: [],
    };
  }

  function applyCard(alleles, id) {
    const card = STRAINS[id];
    if (!card) return alleles;
    alleles.cardId = card.id;
    alleles.cite = card.cite;
    alleles.heuristic = card.heuristic;
    alleles.lacI = card.lacI;
    alleles.lacIq = card.lacIq;
    alleles.de3 = card.de3;
    alleles.araD = card.araD;
    alleles.araDeletion = card.araDeletion;
    alleles.araC = card.araC;
    alleles.homogeneousAra = card.homogeneousAra;
    alleles.cards.push(id);
    return alleles;
  }

  function applyGenotype(alleles, genotype) {
    const s = soft(genotype);
    const f = flat(genotype);
    if (!f) return alleles;
    if (f.includes('laciq')) {
      alleles.lacIq = true;
      alleles.lacI = 'present';
    }
    const lacDeleted = f.includes('dellaci') || f.includes('lacx74') || f.includes('laczyaargf') || f.includes('lacproab') || /laci\s*-/.test(s);
    if (lacDeleted && !alleles.lacIq) alleles.lacI = 'absent';
    if (/(^|[^a-z0-9])de3([^a-z0-9]|$)/.test(s)) alleles.de3 = true;
    if (f.includes('arad139') || /arad\s*-/.test(s)) alleles.araD = true;
    if (f.includes('delarabad') || f.includes('delaraleu') || f.includes('araleu7697') || /arabad\s*-/.test(s)) alleles.araDeletion = true;
    if (f.includes('delarac') || /arac\s*-/.test(s)) alleles.araC = 'absent';
    if (f.includes('deltetr') || /tetr\s*-/.test(s)) alleles.tetR = 'absent';
    if (/tetr\s*\+/.test(s)) alleles.tetR = 'present';
    if (f.includes('pcarae') || f.includes('araeconstitut')) alleles.constitutiveAraE = true;
    if (alleles.araDeletion && alleles.constitutiveAraE) alleles.homogeneousAra = true;
    if (f.includes('bw27783')) alleles.homogeneousAra = true;
    return alleles;
  }

  function resolveHost(parts) {
    const fields = [];
    ['strain', 'organism', 'host', 'codon_host'].forEach(function (key) {
      const value = parts[key];
      if (value) fields.push({ key: key, value: String(value) });
    });
    const ids = [];
    fields.forEach(function (field) {
      const id = cardFromFlat(flat(field.value));
      if (id && ids.indexOf(id) < 0) ids.push(id);
    });
    const alleles = emptyAlleles();
    if (ids.length > 1) {
      alleles.conflict = true;
      alleles.cards = ids.slice();
    } else if (ids.length === 1) {
      applyCard(alleles, ids[0]);
    }
    applyGenotype(alleles, parts.genotype || '');
    const blob = fields.map(function (field) { return field.value; }).join(' ');
    alleles.kind = hostKind(flat(blob + ' ' + (parts.genotype || '')));
    alleles.declared = fields.length > 0 || !!(parts.genotype && String(parts.genotype).trim());
    alleles.organismValues = fields.filter(function (field) { return field.key === 'organism'; }).map(function (field) { return field.value; });
    alleles.token = fields.map(function (field) { return field.value; }).join(' | ');
    return alleles;
  }

  function hostKind(token) {
    if (!token) return 'unknown';
    if (/cerevisiae|pastoris|komagataella|yeast|levadur/.test(token)) return 'yeast';
    if (/coli|k12|mg1655|bl21|dh5|dh10|top10|jm109|bw27783|w3110/.test(token)) return 'ecoli';
    return 'other';
  }

  const STRAINS = {
    dh5a: {
      id: 'DH5α', cite: CITE.woodcock, heuristic: null,
      lacI: 'absent', lacIq: false, de3: false, araD: false, araDeletion: false, araC: 'unstated', homogeneousAra: false,
    },
    dh10b: {
      id: 'DH10B', cite: CITE.grant, heuristic: null,
      lacI: 'absent', lacIq: false, de3: false, araD: true, araDeletion: true, araC: 'unstated', homogeneousAra: false,
    },
    top10: {
      id: 'TOP10', cite: CITE.grant, heuristic: 'top10-as-dh10b',
      lacI: 'absent', lacIq: false, de3: false, araD: true, araDeletion: true, araC: 'unstated', homogeneousAra: false,
    },
    jm109: {
      id: 'JM109', cite: CITE.yanisch, heuristic: null,
      lacI: 'present', lacIq: true, de3: false, araD: false, araDeletion: false, araC: 'unstated', homogeneousAra: false,
    },
    mg1655: {
      id: 'MG1655', cite: CITE.blattner, heuristic: 'mg1655-wildtype',
      lacI: 'present', lacIq: false, de3: false, araD: false, araDeletion: false, araC: 'unstated', homogeneousAra: false,
    },
    bl21: {
      id: 'BL21', cite: CITE.studier1986, heuristic: null,
      lacI: 'unstated', lacIq: false, de3: false, araD: false, araDeletion: false, araC: 'unstated', homogeneousAra: false,
    },
    bl21de3: {
      id: 'BL21(DE3)', cite: CITE.studier1986, heuristic: null,
      lacI: 'unstated', lacIq: false, de3: true, araD: false, araDeletion: false, araC: 'unstated', homogeneousAra: false,
    },
    bw27783: {
      id: 'BW27783', cite: CITE.khlebnikov, heuristic: null,
      lacI: 'unstated', lacIq: false, de3: false, araD: false, araDeletion: true, araC: 'unstated', homogeneousAra: true,
    },
    de3only: {
      id: 'DE3', cite: CITE.studier1986, heuristic: 'de3-without-bl21',
      lacI: 'unstated', lacIq: false, de3: true, araD: false, araDeletion: false, araC: 'unstated', homogeneousAra: false,
    },
  };

  function stripValue(value) {
    return String(value || '').trim().replace(/^["']+|["']+$/g, '').replace(/[,;]+$/g, '').trim();
  }

  function singleToken(value) {
    const clean = stripValue(value).replace(/[()]+$/g, '').trim();
    if (!clean || /\s/.test(clean)) return null;
    return clean;
  }

  function addPromoter(bucket, name, line) {
    const found = classifyPromoter(name);
    if (!found) return;
    const key = found.id + '@' + line;
    if (bucket.seen[key]) return;
    bucket.seen[key] = 1;
    bucket.promoters.push({ name: found.name, id: found.id, family: found.family, heuristic: found.heuristic, line: line });
  }

  function addGene(bucket, id, line) {
    if (!bucket.genes[id]) bucket.genes[id] = line;
  }

  function scanGenes(bucket, text, line) {
    GENE_RES.forEach(function (pair) {
      if (pair[0].test(text)) addGene(bucket, pair[1], line);
    });
  }

  function splitInducers(value) {
    return String(value || '').split(/\s*(?:,|\/|\+|\band\b|\by\b)\s*/i).map(function (part) {
      return part.trim();
    }).filter(Boolean);
  }

  function mapState(value) {
    const token = flat(value);
    if (!token) return null;
    if (ON[token] || token === 'encendido' || token === '1') return 'on';
    if (OFF[token] || token === '0') return 'off';
    return 'unknown';
  }

  function mapFlag(value) {
    const token = flat(value);
    if (!token) return null;
    if (token === 'yes' || token === 'true' || token === 'si' || token === '1' || token === 'homogeneo' || token === 'homogenea') return true;
    if (token === 'no' || token === 'false' || token === '0') return false;
    return 'unknown';
  }

  function readCarbon(text) {
    const folded = soft(text);
    const glucose = hasWord(folded, 'glucose') || hasWord(folded, 'glucosa') || hasWord(folded, 'dextrose') || hasWord(folded, 'dextrosa');
    const glycerol = hasWord(folded, 'glycerol') || hasWord(folded, 'glicerol');
    const galactose = hasWord(folded, 'galactose') || hasWord(folded, 'galactosa');
    if (glucose) return { id: 'glucose', glycerol: glycerol, galactose: galactose };
    if (galactose) return { id: 'galactose', glycerol: glycerol, galactose: true };
    if (glycerol) return { id: 'glycerol', glycerol: true, galactose: false };
    if (String(text || '').trim()) return { id: 'other', glycerol: false, galactose: false };
    return null;
  }

  function parseSource(text) {
    const bucket = { promoters: [], genes: {}, seen: {}, lines: [] };
    const model = {
      hostParts: {},
      genotype: '',
      inducerRaw: [],
      carbonRaw: '',
      mediumRaw: '',
      states: [],
      uniform: null,
      orthogonal: false,
      dose: false,
      inductionBlock: false,
      strainDeclared: false,
      unknownStrain: false,
    };
    uncomment(text).split('\n').forEach(function (line, index) {
      const trimmed = line.trim();
      const lineNo = index + 1;
      if (!trimmed || /^import\b/i.test(trimmed)) return;
      if (/^induction\b/i.test(trimmed)) model.inductionBlock = true;

      const keyed = trimmed.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);
      let skipGenes = false;
      if (keyed) {
        const key = keyed[1].toLowerCase();
        const value = keyed[2].trim();
        if (key === 'strain' || key === 'organism' || key === 'host' || key === 'codon_host') {
          model.hostParts[key] = stripValue(value);
          if (key === 'strain') model.strainDeclared = true;
          skipGenes = true;
        } else if (key === 'genotype') {
          model.genotype += ' ' + value;
          skipGenes = true;
        } else if (key === 'inducer' || key === 'inducers') {
          model.inducerRaw.push(value);
        } else if (key === 'carbon' || key === 'carbon_source') {
          model.carbonRaw += ' ' + value;
        } else if (key === 'medium' || key === 'growth_medium') {
          model.mediumRaw += ' ' + value;
          skipGenes = true;
        } else if (key === 'state' || key === 'expression') {
          const token = singleToken(value);
          const mapped = token ? mapState(token) : null;
          if (mapped) model.states.push(mapped);
        } else if (key === 'uniform' || key === 'homogeneous') {
          const flag = mapFlag(value);
          if (flag === 'unknown') model.uniform = 'unknown';
          else if (model.uniform !== true) model.uniform = flag;
        } else if (key === 'orthogonal') {
          if (mapFlag(value) === true) model.orthogonal = true;
        } else if (key === 'dose' || key.indexOf('dose') === 0) {
          model.dose = true;
        }
        if (CONTEXT_KEYS[key]) skipGenes = true;
        const token = singleToken(value);
        if (token) addPromoter(bucket, token, lineNo);
      }

      const promoted = trimmed.match(/(?:^|\s)promoter\s*:\s*["']?([A-Za-z_][\w-]*)/i)
        || trimmed.match(/(?:^|\s)promoter\s+["']?([A-Za-z_][\w-]*)/i);
      if (promoted) addPromoter(bucket, promoted[1], lineNo);

      const equals = trimmed.match(/=\s*["']?([A-Za-z_][\w-]*)["']?/);
      if (equals) {
        addPromoter(bucket, equals[1], lineNo);
        if (!skipGenes) scanGenes(bucket, equals[1], lineNo);
      }

      if (trimmed.indexOf('->') >= 0 || trimmed.indexOf('~>') >= 0) {
        trimmed.split(/->|~>/).forEach(function (part) {
          const token = part.trim().split(/\s+/)[0];
          if (!token) return;
          const clean = token.replace(/^[("']+|[)"',;]+$/g, '');
          addPromoter(bucket, clean, lineNo);
          if (!skipGenes) scanGenes(bucket, clean, lineNo);
        });
      }

      if (!skipGenes) scanGenes(bucket, trimmed, lineNo);
    });

    const genes = Object.keys(bucket.genes).map(function (id) {
      return { id: id, line: bucket.genes[id] };
    });
    return {
      promoters: bucket.promoters,
      genes: genes,
      geneSet: bucket.genes,
      hostParts: model.hostParts,
      genotype: model.genotype.trim(),
      inducerRaw: model.inducerRaw,
      carbonRaw: model.carbonRaw.trim(),
      mediumRaw: model.mediumRaw.trim(),
      states: model.states,
      uniform: model.uniform,
      orthogonal: model.orthogonal,
      dose: model.dose,
      inductionBlock: model.inductionBlock,
      strainDeclared: model.strainDeclared,
    };
  }

  function normalize(input) {
    const src = input || {};
    const promoters = [];
    const seen = {};
    const list = Array.isArray(src.promoters) ? src.promoters : [];
    list.forEach(function (item, index) {
      const name = typeof item === 'string' ? item : item.name;
      const line = typeof item === 'string' ? index + 1 : (item.line || index + 1);
      const found = classifyPromoter(name);
      if (!found) return;
      const key = found.id + '@' + line;
      if (seen[key]) return;
      seen[key] = 1;
      promoters.push({ name: found.name, id: found.id, family: found.family, heuristic: found.heuristic, line: line });
    });
    const geneSet = {};
    const genes = [];
    (Array.isArray(src.genes) ? src.genes : []).forEach(function (gene, index) {
      const name = typeof gene === 'string' ? gene : gene.name;
      const line = typeof gene === 'string' ? index + 1 : (gene.line || 1);
      let id = null;
      GENE_RES.forEach(function (pair) {
        if (!id && pair[0].test(String(name))) id = pair[1];
      });
      if (!id) return;
      if (!geneSet[id]) {
        geneSet[id] = line;
        genes.push({ id: id, line: line });
      }
    });
    const inducerRaw = [];
    if (Array.isArray(src.inducers)) inducerRaw.push(src.inducers.join(', '));
    else if (src.inducer) inducerRaw.push(String(src.inducer));
    else if (src.inducers) inducerRaw.push(String(src.inducers));
    const states = [];
    if (src.state) {
      const mapped = mapState(src.state);
      if (mapped) states.push(mapped);
    }
    if (src.expression) {
      const mapped = mapState(src.expression);
      if (mapped) states.push(mapped);
    }
    let uniform = null;
    if (src.uniform != null) uniform = src.uniform === true ? true : src.uniform === false ? false : mapFlag(src.uniform);
    if (src.homogeneous != null && uniform !== true) {
      const flag = src.homogeneous === true ? true : mapFlag(src.homogeneous);
      if (flag === true) uniform = true;
    }
    return {
      promoters: promoters,
      genes: genes,
      geneSet: geneSet,
      hostParts: {
        strain: src.strain || '',
        organism: src.organism || '',
        host: src.host || '',
        codon_host: src.codon_host || src.codonHost || '',
      },
      genotype: src.genotype || '',
      inducerRaw: inducerRaw,
      carbonRaw: src.carbon || src.carbon_source || '',
      mediumRaw: src.medium || src.growth_medium || '',
      states: states,
      uniform: uniform,
      orthogonal: src.orthogonal === true || mapFlag(src.orthogonal) === true,
      dose: !!(src.dose || src.dose_mM || src.dose_mm),
      inductionBlock: !!src.induction,
      strainDeclared: !!src.strain,
    };
  }

  function collectInducers(rawList) {
    const known = [];
    const unknown = [];
    const seen = {};
    rawList.forEach(function (raw) {
      splitInducers(raw).forEach(function (part) {
        const token = stripValue(part);
        if (!token) return;
        const id = INDUCER_MAP[flat(token)];
        if (!id) {
          if (unknown.indexOf(token) < 0) unknown.push(token);
          return;
        }
        if (!seen[id]) {
          seen[id] = 1;
          known.push(id);
        }
      });
    });
    return { known: known, unknown: unknown };
  }

  function contextOpen(parsed, host) {
    if (parsed.inductionBlock) return true;
    if (parsed.carbonRaw || parsed.mediumRaw) return true;
    if (parsed.inducerRaw.length) return true;
    if (parsed.states.length) return true;
    if (parsed.uniform != null) return true;
    if (parsed.orthogonal) return true;
    if (parsed.dose) return true;
    if (parsed.genotype) return true;
    if (host.cardId || host.conflict) return true;
    if (parsed.strainDeclared) return true;
    const t7 = parsed.promoters.some(function (item) { return item.family === 't7' || item.family === 't7lac'; });
    if (t7 && host.declared) return true;
    return false;
  }

  function rule5Owns(promoter, host) {
    if (promoter.id !== 'pt7') return false;
    return host.organismValues.some(function (value) {
      const cleaned = stripValue(value);
      if (/bl21|de3/i.test(cleaned)) return false;
      const underscored = cleaned.replace(/[." ]/g, '_');
      return !!(RULE5_HOSTS[cleaned] || RULE5_HOSTS[underscored]);
    });
  }

  function firstOf(promoters, family) {
    for (let i = 0; i < promoters.length; i += 1) {
      if (promoters[i].family === family) return promoters[i];
    }
    return null;
  }

  function familiesOf(promoters) {
    const out = [];
    promoters.forEach(function (item) {
      if (out.indexOf(item.family) < 0) out.push(item.family);
    });
    return out;
  }

  function signalOf(family, host) {
    if (family === 'lac' || family === 'lacUV5' || family === 'tac' || family === 't7lac') return 'iptg';
    if (family === 't7') return host.de3 ? 'iptg' : null;
    if (family === 'pbad') return 'ara';
    if (family === 'tet') return 'tet';
    if (family === 'gal') return 'gal';
    return null;
  }

  function judge(parsed) {
    const host = resolveHost({
      strain: parsed.hostParts.strain,
      organism: parsed.hostParts.organism,
      host: parsed.hostParts.host,
      codon_host: parsed.hostParts.codon_host,
      genotype: parsed.genotype,
    });
    const carbonFromKey = readCarbon(parsed.carbonRaw);
    const carbonFromMedium = readCarbon(parsed.mediumRaw);
    let carbon = carbonFromKey && carbonFromKey.id !== 'other' ? carbonFromKey : null;
    let carbonHeuristic = null;
    if (!carbon && carbonFromMedium && carbonFromMedium.id !== 'other') {
      carbon = carbonFromMedium;
      carbonHeuristic = 'carbon-from-medium';
    }
    const inducers = collectInducers(parsed.inducerRaw);
    const report = blank();
    report.promoters = parsed.promoters.map(function (item) {
      return { name: item.name, family: item.family, line: item.line, heuristic: item.heuristic };
    });
    report.genes = parsed.genes.map(function (item) { return item.id; });
    report.host = {
      id: host.cardId,
      kind: host.kind,
      conflict: host.conflict,
      lacI: host.lacI,
      lacIq: host.lacIq,
      de3: host.de3,
      araD: host.araD,
      araDeletion: host.araDeletion,
      araC: host.araC,
      homogeneousAra: host.homogeneousAra,
      declared: host.declared,
      token: host.token,
    };
    report.carbon = carbon ? carbon.id : null;
    report.inducers = inducers.known.slice();
    report.unknownInducers = inducers.unknown.slice();
    const open = contextOpen(parsed, host);
    if (!parsed.promoters.length || !open) return report;

    const diagnostics = [];
    const heuristics = [];
    function note(id) {
      if (id && heuristics.indexOf(id) < 0) heuristics.push(id);
    }
    function add(code, severity, line, message) {
      diagnostics.push({ code: code, severity: severity, line: line || 1, message: message });
    }
    if (carbonHeuristic) note(carbonHeuristic);
    if (parsed.dose) note('dose-not-judged');
    if (host.heuristic) note(host.heuristic);
    parsed.promoters.forEach(function (item) { if (item.heuristic) note(item.heuristic); });

    const lineOf = parsed.promoters[0].line;
    if (host.conflict) {
      add('I-IND-HOST', 'info', lineOf, 'I-IND-HOST: el archivo nombra más de una cepa de la tabla (' + host.cards.join(', ') + '). No se mezclan sus alelos y no se emite un fallo a partir de esa mezcla.');
    } else if (parsed.strainDeclared && !host.cardId) {
      add('I-IND-HOST', 'info', lineOf, 'I-IND-HOST: la cepa «' + parsed.hostParts.strain + '» no está en la tabla. No se le asignan alelos.');
    }
    if (host.heuristic === 'top10-as-dh10b') {
      add('I-IND-ALIAS', 'info', lineOf, 'I-IND-ALIAS: TOP10 se lee como el genotipo DH10B. ' + HEURISTICS['top10-as-dh10b']);
    }
    if (parsed.dose) {
      add('I-IND-DOSE', 'info', lineOf, 'I-IND-DOSE: hay una dosis escrita. Este módulo no la compara con ningún umbral.');
    }
    if (inducers.unknown.length) {
      add('I-IND-UNKNOWN', 'info', lineOf, 'I-IND-UNKNOWN: «' + inducers.unknown.join(', ') + '» no está en la tabla de señales. No se da por buena ni por mala.');
    }

    let state = null;
    if (parsed.states.indexOf('on') >= 0 && parsed.states.indexOf('off') >= 0) {
      add('I-IND-STATE', 'info', lineOf, 'I-IND-STATE: el archivo pide a la vez el estado encendido y el apagado. No se juzga la señal.');
    } else if (parsed.states.indexOf('unknown') >= 0) {
      add('I-IND-STATE', 'info', lineOf, 'I-IND-STATE: el estado escrito no es encendido ni apagado. No se juzga la señal.');
    } else if (parsed.states.indexOf('on') >= 0) state = 'on';
    else if (parsed.states.indexOf('off') >= 0) state = 'off';
    report.state = state;

    const genes = parsed.geneSet;
    const lysozyme = !!(genes.pLysS || genes.pLysE || genes.lysS || genes.lysY || genes.lysozyme);
    const t7gene = !!genes.t7rnap;
    const lacGene = !!(genes.lacI || genes.lacIq);
    const lacIq = !!(host.lacIq || genes.lacIq);
    const lacKnownAbsent = !lacGene && host.lacI === 'absent' && !host.conflict;
    const families = familiesOf(parsed.promoters);

    const t7s = parsed.promoters.filter(function (item) {
      return (item.family === 't7' || item.family === 't7lac') && !rule5Owns(item, host);
    });
    if (t7s.length && !host.de3 && !t7gene && host.declared && !host.conflict) {
      const item = t7s[0];
      add('E-IND-T7', 'error', item.line, 'E-IND-T7: el promotor ' + item.name + ' (línea ' + item.line + ') no tiene ARN polimerasa T7 declarada. ' + CITE.studier1986 + ' Este huésped no declara DE3 ni un gen de esa polimerasa. La ARN polimerasa del huésped no se da por suficiente. No es un diagnóstico de la secuencia del promotor y no reescribe el diseño.');
    }
    const anyT7 = families.indexOf('t7') >= 0 || families.indexOf('t7lac') >= 0;
    if (anyT7 && host.de3 && !lysozyme && !host.conflict) {
      const item = firstOf(parsed.promoters, 't7lac') || firstOf(parsed.promoters, 't7');
      add('W-IND-T7-BASAL', 'warning', item.line, 'W-IND-T7-BASAL: hay DE3 y no hay lisozima T7 (pLysS, pLysE, lysS o lysY). ' + CITE.studier1990 + ' No es un error.');
    }

    const needsLacI = parsed.promoters.filter(function (item) {
      return item.family === 'lac' || item.family === 'lacUV5' || item.family === 'tac' || item.family === 't7lac';
    });
    if (needsLacI.length && lacKnownAbsent) {
      const item = needsLacI[0];
      add('W-IND-LACI', 'warning', item.line, 'W-IND-LACI: ' + item.name + ' necesita LacI para el estado apagado y este huésped no lo tiene. ' + (host.cite || CITE.woodcock) + ' El archivo no declara un gen lacI ni lacIq. No se afirma que la transcripción sea cero: el estado reprimido no está en el diseño.');
    }
    const needsIq = parsed.promoters.filter(function (item) {
      return item.family === 'tac' || item.family === 't7lac';
    });
    if (needsIq.length && !lacIq && !lacKnownAbsent && !host.conflict) {
      const item = needsIq[0];
      note(item.family === 't7lac' ? 't7lac-lacIq' : null);
      const extra = item.family === 't7lac' ? ' ' + HEURISTICS['t7lac-lacIq'] : '';
      add('W-IND-LACIQ', 'warning', item.line, 'W-IND-LACIQ: ' + item.name + ' lleva operador lac y no hay lacIq. ' + CITE.muller + ' ' + CITE.amann + extra + ' Un gen lacI sin q no cuenta como lacIq. No se calcula la expresión basal.');
    }

    const tets = parsed.promoters.filter(function (item) { return item.family === 'tet'; });
    if (tets.length && !genes.tetR && host.tetR !== 'present') {
      note('chromosomal-tetR');
      add('W-IND-TETR', 'warning', tets[0].line, 'W-IND-TETR: ' + tets[0].name + ' no tiene TetR en el diseño. ' + CITE.lutz + ' ' + HEURISTICS['chromosomal-tetR'] + ' No se predice la tasa de transcripción.');
    }

    const bads = parsed.promoters.filter(function (item) { return item.family === 'pbad'; });
    if (bads.length && host.araC === 'absent' && !genes.araC && !host.conflict) {
      add('W-IND-ARAC', 'warning', bads[0].line, 'W-IND-ARAC: PBAD y el genotipo declara araC ausente, sin un gen araC en el diseño. ' + CITE.guzman + ' No se asume araC cromosómico cuando el archivo lo borra.');
    }

    const glucose = carbon && carbon.id === 'glucose';
    const carbonNote = carbonHeuristic ? ' La glucosa se leyó del texto del medio. ' + HEURISTICS['carbon-from-medium'] : '';
    const lacs = parsed.promoters.filter(function (item) { return item.family === 'lac'; });
    if (lacs.length && glucose) {
      add('W-IND-LAC-GLUCOSE', 'warning', lacs[0].line, 'W-IND-LAC-GLUCOSE: ' + lacs[0].name + ' es el promotor lac salvaje y el carbono declarado es glucosa. ' + CITE.zubay + ' No se aplica a lacUV5. No se calcula un factor de represión.' + carbonNote);
    }
    const uv5 = parsed.promoters.filter(function (item) { return item.family === 'lacUV5'; });
    if (uv5.length && glucose) {
      add('I-IND-LACUV5', 'info', uv5[0].line, 'I-IND-LACUV5: hay glucosa y ' + uv5[0].name + ' se lee como lacUV5. ' + CITE.silverstone + ' No se emite el aviso del lac salvaje. No se predice el nivel.');
    }
    const tacs = parsed.promoters.filter(function (item) { return item.family === 'tac'; });
    if (tacs.length && glucose) {
      const trc = tacs.some(function (item) { return item.heuristic === 'trc-with-tac'; });
      add('I-IND-TAC-GLUCOSE', 'info', tacs[0].line, 'I-IND-TAC-GLUCOSE: hay glucosa y ' + tacs[0].name + '. ' + CITE.deboer + ' Este módulo no le aplica el aviso del lac salvaje y tampoco afirma que ignore la glucosa.' + (trc ? ' ' + HEURISTICS['trc-with-tac'] : '') + carbonNote);
    }
    if (bads.length && glucose) {
      add('W-IND-BAD-GLUCOSE', 'warning', bads[0].line, 'W-IND-BAD-GLUCOSE: ' + bads[0].name + ' es PBAD y el carbono declarado es glucosa. ' + CITE.guzman + ' No se calcula un factor.' + carbonNote);
    }
    const gals = parsed.promoters.filter(function (item) { return item.family === 'gal'; });
    if (gals.length && glucose && host.kind === 'yeast') {
      add('W-IND-GAL-GLUCOSE', 'warning', gals[0].line, 'W-IND-GAL-GLUCOSE: ' + gals[0].name + ' está en un huésped de levadura declarado y el carbono es glucosa. ' + CITE.nehlin + ' No se calcula un factor.' + carbonNote);
    } else if (gals.length && glucose && host.kind !== 'ecoli' && host.kind !== 'other') {
      add('I-IND-GAL', 'info', gals[0].line, 'I-IND-GAL: hay ' + gals[0].name + ' y glucosa, y el huésped no está declarado como levadura. El aviso de MIG1 no se aplica. ' + CITE.nehlin);
    }
    if (!glucose && carbon && carbon.id !== 'other' && (lacs.length || bads.length || gals.length)) {
      add('I-IND-CARBON', 'info', (lacs[0] || bads[0] || gals[0]).line, 'I-IND-CARBON: el carbono declarado no es glucosa. No se emite el aviso de glucosa y no se certifica que el medio sea neutro.');
    }

    if (bads.length && !host.homogeneousAra && !host.conflict) {
      const inducing = state === 'on' || inducers.known.indexOf('ara') >= 0;
      const missing = host.constitutiveAraE ? 'una deleción de la vía araBAD' : (host.araDeletion ? 'un transporte araE constitutivo (Pc-araE)' : 'araE constitutivo y una vía ara que no consuma arabinosa como el silvestre, o el nombre BW27783');
      if (parsed.uniform === true) {
        add('W-IND-BAD-MIXED', 'warning', bads[0].line, 'W-IND-BAD-MIXED: se pidió inducción homogénea de ' + bads[0].name + ' y el huésped no declara el genotipo de Khlebnikov et al. Falta ' + missing + '. ' + CITE.khlebnikov + ' ' + CITE.siegele + ' No se calcula la fracción inducida.');
      } else if (inducing) {
        add('I-IND-BAD-MIXED', 'info', bads[0].line, 'I-IND-BAD-MIXED: ' + bads[0].name + ' se quiere inducir y el archivo no declara el genotipo homogéneo de Khlebnikov et al. Falta ' + missing + '. ' + CITE.siegele + ' ' + CITE.khlebnikov + ' No se pidió homogeneidad, así que esto no es un fallo, y no se calcula la fracción inducida.');
      }
    }
    const wantsAra = state === 'on' || inducers.known.indexOf('ara') >= 0;
    if (bads.length && wantsAra && host.araD && !host.araDeletion && !host.conflict) {
      add('W-IND-ARAD', 'warning', bads[0].line, 'W-IND-ARAD: hay arabinosa, o el estado encendido de PBAD, y un genotipo araD sin deleción de araBAD ni del intervalo ara-leu. ' + CITE.englesberg + ' Si el archivo también trae esa deleción, este aviso no se emite.');
    }

    if (state === 'on' || state === 'off') {
      families.forEach(function (family) {
        const signal = signalOf(family, host);
        if (!signal) return;
        const item = firstOf(parsed.promoters, family);
        const present = inducers.known.indexOf(signal) >= 0;
        const cite = signal === 'ara' ? CITE.guzman : signal === 'tet' ? CITE.lutz : signal === 'gal' ? CITE.nehlin : signal === 'iptg' && (family === 't7' || family === 't7lac') ? CITE.studier1986 : CITE.amann;
        if (state === 'on' && !present) {
          add('E-IND-SIGNAL', 'error', item.line, 'E-IND-SIGNAL: el estado pedido es encendido y ' + item.name + ' no tiene su señal (' + SIGNAL_NAME[signal] + ') entre los inductores. ' + cite + ' No se juzga la dosis.');
        } else if (state === 'off' && present) {
          add('W-IND-OFF', 'warning', item.line, 'W-IND-OFF: el estado pedido es apagado y la señal de ' + item.name + ' (' + SIGNAL_NAME[signal] + ') está entre los inductores. ' + cite);
        }
      });
    }

    const groups = {};
    parsed.promoters.forEach(function (item) {
      const signal = signalOf(item.family, host);
      if (!signal) return;
      if (!groups[signal]) groups[signal] = [];
      if (groups[signal].indexOf(item.family) < 0) groups[signal].push(item.family);
    });
    Object.keys(groups).forEach(function (signal) {
      if (groups[signal].length < 2) return;
      const names = groups[signal].map(function (family) { return firstOf(parsed.promoters, family).name; });
      const item = firstOf(parsed.promoters, groups[signal][0]);
      const de3note = host.de3 && (groups[signal].indexOf('t7') >= 0 || groups[signal].indexOf('t7lac') >= 0)
        ? ' ' + CITE.studier1986 + ' Con DE3, IPTG abre también la polimerasa T7.'
        : '';
      add('W-IND-COUPLED', 'warning', item.line, 'W-IND-COUPLED: ' + names.join(' y ') + ' comparten la señal ' + SIGNAL_NAME[signal] + '. No son entradas independientes. ' + CITE.lutz + de3note);
    });

    diagnostics.sort(function (a, b) {
      if (a.line !== b.line) return a.line - b.line;
      if (a.code < b.code) return -1;
      if (a.code > b.code) return 1;
      return 0;
    });
    report.diagnostics = diagnostics;
    report.heuristics = heuristics;
    return report;
  }

  function evaluate(input) {
    if (typeof input === 'string') return evaluateSource(input);
    try {
      return judge(normalize(input || {}));
    } catch (error) {
      const report = blank();
      report.diagnostics.push({ code: 'I-IND', severity: 'info', line: 1, message: 'I-IND: ' + error.message });
      return report;
    }
  }

  function evaluateSource(text) {
    if (text == null || typeof text !== 'string') return blank();
    try {
      return judge(parseSource(text));
    } catch (error) {
      const report = blank();
      report.diagnostics.push({ code: 'I-IND', severity: 'info', line: 1, message: 'I-IND: ' + error.message });
      return report;
    }
  }

  return {
    VERSION: VERSION,
    CITE: CITE,
    HEURISTICS: HEURISTICS,
    STRAINS: STRAINS,
    classifyPromoter: classifyPromoter,
    resolveHost: resolveHost,
    cardFromFlat: cardFromFlat,
    evaluate: evaluate,
    evaluateSource: evaluateSource,
  };
});
