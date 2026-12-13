/* Plasmid coexistence.
   Two plasmids in one cell fail for boring, expensive reasons: they share a
   replication control system, they carry the same selection, or the origin
   does not replicate in the host. A shuttle is the opposite case, one
   molecule with two origins, and only the origin of the declared host is
   active. Homology is the wrong test. p15A and ColE1 share replication
   sequence and are compatible.

   The module reads BioScript it can see without a network and without
   rewriting it:
   - plasmid Name { origin: ... marker: ... host: ... }
   - several plasmid blocks are a co-transformation
   - origins inside one plasmid are one molecule
   - circuit, strain, cotransform, and chassis are containers
   - a container with origins and no inner plasmid is one molecule
   - organism, host, codon_host; a container host becomes the file host
     when that container closes, and a plasmid host wins for that plasmid
   - marker, resistance, selection_marker, antibiotic, replicon, rep_origin
   - let name: Origin = pUC and let name: Marker = AmpR
   Comments are blanked first. A quoted note is not a declaration.
   A header without a brace is not a plasmid. gene: TetR is not a marker.

   Numbers that appear below are measurements quoted from the papers.
   They are not thresholds. A loss rate is not computed. A pair of
   different groups is not certified compatible unless the message cites
   the co-maintenance experiment. This module does not edit a sequence,
   does not write a reproducibility signature and does not write an export. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlasmidCoexistenceCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;

  const TOMIZAWA = 'Tomizawa J, Itoh T. 1981. Proc. Natl. Acad. Sci. USA 78:6096-6100. doi:10.1073/pnas.78.10.6096: la incompatibilidad de ColE1 la determina el RNA I al unirse al transcrito cebador.';
  const BOLIVAR = 'Bolivar F, Rodriguez RL, Greene PJ, Betlach MC, Heyneker HL, Boyer HW, Crosa JH, Falkow S. 1977. Gene 2:95-113. doi:10.1016/0378-1119(77)90000-2: pBR322 lleva el replicón pMB1.';
  const YANISCH = 'Yanisch-Perron C, Vieira J, Messing J. 1985. Gene 33:103-119. doi:10.1016/0378-1119(85)90120-9: pUC18 y pUC19 derivan de pBR322.';
  const VIEIRA = 'Vieira J, Messing J. 1982. Gene 19:259-268. doi:10.1016/0378-1119(82)90015-4: pUC8 y pUC9.';
  const SHORT = 'Short JM, Fernandez JM, Sorge JA, Huse WD. 1988. Nucleic Acids Res. 16:7583-7600. doi:10.1093/nar/16.15.7583: pBluescript es un fagémido derivado de pUC.';
  const ROSENBERG = 'Rosenberg AH, Lade BN, Chui DS, Lin SW, Dunn JJ, Studier FW. 1987. Gene 56:125-135. doi:10.1016/0378-1119(87)90165-x: los vectores pET salen de pBR322.';
  const CHANG = 'Chang ACY, Cohen SN. 1978. J. Bacteriol. 134:1141-1156. doi:10.1128/jb.134.3.1141-1156.1978: pACYC184 lleva el replicón P15A, es compatible con ColE1 y, en E. coli C600, midieron 18 copias por cromosoma (Tabla 4, ±10%). Ese entero es una medida, no un umbral.';
  const BIRD = 'Bird RE. 1981. J. Bacteriol. 145:1305-1309. doi:10.1128/jb.145.3.1305-1309.1981: unos 980±43 bp de homología entre p15A y ColE1, incluida la región de replicación. La homología no decide la incompatibilidad.';
  const SELZER = 'Selzer G, Som T, Itoh T, Tomizawa J. 1983. Cell 32:119-129. doi:10.1016/0092-8674(83)90502-0: en p15A la incompatibilidad está entre 294 y 524 bp antes del origen y especifica un RNA I de unos 105 nt. Comparan p15A, ColE1, pBR322, RSF1030 y CloDF13.';
  const CHURCHWARD = 'Churchward G, Linder P, Caro L. 1983. Nucleic Acids Res. 11:5645-5659. doi:10.1093/nar/11.16.5645: el mantenimiento de pSC101 es RepA y par, no el RNA I de ColE1.';
  const HASHIMOTO = 'Hashimoto-Gotoh T, Franklin FCH, Nordheim A, Timmis KN. 1981. Gene 16:227-235. doi:10.1016/0378-1119(81)90079-2: llaman baja copia a derivados termosensibles de pSC101. No se copia un entero.';
  const ANTOINE = 'Antoine R, Locht C. 1992. Mol. Microbiol. 6:1785-1799. doi:10.1111/j.1365-2958.1992.tb01351.x: pBBR1 replica en E. coli, B. pertussis, B. bronchiseptica, V. cholerae, R. meliloti y P. putida, y el ensayo de incompatibilidad lo separa de IncP, IncQ e IncW. Dicen copia más bien alta y no dan un entero en el resumen.';
  const KOVACH = 'Kovach ME, Elzer PH, Hill DS, Robertson GT, Farris MA, Roop RM 2nd, Peterson KM. 1995. Gene 166:175-176. doi:10.1016/0378-1119(95)00584-1: pBBR1MCS conserva el replicón pBBR1.';
  const BAGDASARIAN = 'Bagdasarian M, Lurz R, Rückert B, Franklin FCH, Bagdasarian MM, Frey J, Timmis KN. 1981. Gene 16:237-247. doi:10.1016/0378-1119(81)90080-9: el sistema de clonación en P. aeruginosa y P. putida usa RSF1010, de amplio rango en Gram-negativas.';
  const DIAZ = 'Diaz R, Staudenbauer WL. 1982. Nucleic Acids Res. 10:4687-4702. doi:10.1093/nar/10.15.4687: RSF1010 replica en extractos de E. coli y de P. aeruginosa.';
  const MEYER = 'Meyer R, Hinds M, Brasch M. 1982. J. Bacteriol. 150:552-562. doi:10.1128/jb.150.2.552-562.1982: R1162 es el replicón IncQ de amplio rango. El título dice alta copia y no se copia un entero.';
  const SCHOLZ = 'Scholz P, Haring V, Wittmann-Liebold B, Ashman K, Bagdasarian M, Scherzinger E. 1989. Gene 75:271-288. doi:10.1016/0378-1119(89)90273-2: secuencia del replicón RSF1010.';
  const FIGURSKI = 'Figurski DH, Helinski DR. 1979. Proc. Natl. Acad. Sci. USA 76:1648-1652. doi:10.1073/pnas.76.4.1648: un origen de RK2 replica en E. coli si trfA se aporta en trans.';
  const DATTA = 'Datta N, Hedges RW, Shaw EJ, Sykes RB, Richmond MH. 1971. J. Bacteriol. 108:1244-1249. doi:10.1128/jb.108.3.1244-1249.1971: RP4 es un factor R de P. aeruginosa.';
  const SCHMIDHAUSER = 'Schmidhauser TJ, Helinski DR. 1985. J. Bacteriol. 164:446-455. doi:10.1128/jb.164.1.446-455.1985: un derivado de RK2 se mantiene en nueve especies Gram-negativas. Esta tabla no copia esas nueve.';
  const FRIEDMAN = 'Friedman AM, Long SR, Brown SE, Buikema WJ, Ausubel FM. 1982. Gene 18:289-296. doi:10.1016/0378-1119(82)90167-6: pLAFR1 deriva de RK2.';
  const KEGGINS = 'Keggins KM, Lovett PS, Duvall EJ. 1978. Proc. Natl. Acad. Sci. USA 75:1423-1427. doi:10.1073/pnas.75.3.1423: pUB110 se mantiene en B. subtilis a unas 50 copias por cromosoma, pasó a B. pumilus y B. licheniformis, y es compatible con pPL576, pPL10, pPL7065 y pPL2. El 50 es una medida, no un umbral. El plásmido se detectó en S. aureus.';
  const EHRLICH = 'Ehrlich SD. 1978. Proc. Natl. Acad. Sci. USA 75:1433-1436. doi:10.1073/pnas.75.3.1433: pC194 clona en B. subtilis 168. Los híbridos con pBR322 se mantienen en B. subtilis por pC194.';
  const BEGGS = 'Beggs JD. 1978. Nature 275:104-109. doi:10.1038/275104a0: el plásmido que replica en S. cerevisiae lleva el círculo 2μm además del replicón bacteriano.';
  const FUTCHER = 'Futcher AB, Cox BS. 1984. J. Bacteriol. 157:283-290. doi:10.1128/jb.157.1.283-290.1984: estabilidad de plásmidos artificiales basados en el círculo 2μm. No es el cruce de RNA I y no se calcula una tasa.';
  const CLARKE = 'Clarke L, Carbon J. 1980. Nature 287:504-509. doi:10.1038/287504a0: un centrómero de S. cerevisiae en un plásmido circular.';
  const STINCHCOMB = 'Stinchcomb DT, Struhl K, Davis RW. 1979. Nature 282:39-43. doi:10.1038/282039a0: un replicador cromosómico ARS de levadura.';
  const MYERS = 'Myers RM, Tjian R. 1980. Proc. Natl. Acad. Sci. USA 77:6491-6495. doi:10.1073/pnas.77.11.6491: el origen SV40 depende del antígeno T grande, ensayado en células de mono.';
  const MANIS = 'Manis JJ, Kline BC. 1978. Plasmid 1:492-507: genes de incompatibilidad y de número de copias del plásmido F. No se copia un entero.';
  const STALKER = 'Stalker DM, Kolter R, Helinski DR. 1979. Proc. Natl. Acad. Sci. USA 76:1150-1154. doi:10.1073/pnas.76.3.1150: origen de replicación de R6K.';
  const SUTCLIFFE = 'Sutcliffe JG. 1978. Proc. Natl. Acad. Sci. USA 75:3737-3741. doi:10.1073/pnas.75.8.3737: el gen de resistencia a ampicilina de pBR322.';
  const DATTA1965 = 'Datta N, Kontomichalou P. 1965. Nature 208:239-241. doi:10.1038/208239a0: penicilinasa de un factor R. Carbenicilina y penicilina se agrupan con bla por ser betalactámicos de esa resistencia. No hay una kcat. Es una agrupación.';
  const BECK = 'Beck E, Ludwig G, Auerswald EA, Reiss B, Schaller H. 1982. Gene 19:327-336. doi:10.1016/0378-1119(82)90023-3: nptII de Tn5, resistencia a kanamicina y neomicina.';
  const JIMENEZ = 'Jimenez A, Davies J. 1980. Nature 287:869-871. doi:10.1038/287869a0: selección con G418 en S. cerevisiae mediante un elemento de resistencia.';
  const ALTON = 'Alton NK, Vapnek D. 1979. Nature 282:864-869. doi:10.1038/282864a0: cat de Tn9, cloranfenicol.';
  const BERTRAND = 'Bertrand KP, Postle K, Wray LV Jr, Reznikoff WS. 1983. Gene 23:149-156. doi:10.1016/0378-1119(83)90046-x: control de la resistencia a tetraciclina de Tn10. TetR es el represor, no el gen de resistencia.';
  const HOLLINGSHEAD = 'Hollingshead S, Vapnek D. 1985. Plasmid 13:17-30. doi:10.1016/0147-619X(85)90052-1: aadA adenila espectinomicina y estreptomicina.';
  const GRITZ = 'Gritz L, Davies J. 1983. Gene 25:179-188. doi:10.1016/0378-1119(83)90223-8: fosfotransferasa de higromicina B.';
  const DROCOURT = 'Drocourt D, Calmels T, Reynes JP, Baron M, Tiraby G. 1990. Nucleic Acids Res. 18:4009. doi:10.1093/nar/18.13.4009: el gen ble y la resistencia a fleomicina.';
  const HORINOUCHI = 'Horinouchi S, Weisblum B. 1982. J. Bacteriol. 150:804-814. doi:10.1128/jb.150.2.804-814.1982: ermC de pE194 confiere resistencia a macrólidos, lincosamidas y estreptogramina B.';
  const WOHLLEBEN = 'Wohlleben W, Arnold W, Bissonnette L, Pelletier A, Tanguay A, Roy PH, Gamboa GC, Barry GF, Aubert E, Davies J, Kagan SA. 1989. Mol. Gen. Genet. 217:202-208: aacC1 es una acetiltransferasa de gentamicina, no la fosfotransferasa npt.';
  const ROSE = 'Rose M, Grisafi P, Botstein D. 1984. Gene 29:113-124. doi:10.1016/0378-1119(84)90174-4: URA3 de levadura. En E. coli no es una resistencia a antibiótico.';
  const ANDREADIS = 'Andreadis A, Hsu YP, Kohlhaw GB, Schimmel P. 1982. Cell 31:319-325: LEU2 de levadura.';
  const STRUHL = 'Struhl K, Davis RW. 1977. Proc. Natl. Acad. Sci. USA 74:5255-5259. doi:10.1073/pnas.74.12.5255: HIS3 de levadura expresado en E. coli. No es una resistencia a antibiótico.';
  const TSCHUMPER = 'Tschumper G, Carbon J. 1980. Gene 10:157-166. doi:10.1016/0378-1119(80)90133-x: TRP1 y un replicador cromosómico de levadura.';

  const HEURISTIC_ALIAS = {
    'pet-suffix': 'se lee como vector pET y por tanto como grupo ColE1. ' + ROSENBERG + ' El sufijo de catálogo no está en ese artículo. Es heurístico.',
    'puc-suffix': 'se lee como un pUC del grupo ColE1. ' + YANISCH + ' ' + VIEIRA + ' El número de este token no es pUC8, pUC9, pUC18 ni pUC19. Es heurístico.',
    'pacyc-suffix': 'se lee como un derivado P15A. ' + CHANG + ' El número no es pACYC177 ni pACYC184. Es heurístico.',
    'pbbr1-prefix': 'se lee como el replicón pBBR1. ' + ANTOINE + ' ' + KOVACH + ' El sufijo distinto de pBBR1MCS no está en esos artículos. Es heurístico.',
    'psc101-prefix': 'se lee como pSC101. ' + CHURCHWARD + ' ' + HASHIMOTO + ' El sufijo no es el termosensible citado. Es heurístico.',
    'plafr-suffix': 'se lee como un derivado RK2. ' + FRIEDMAN + ' El número distinto de pLAFR1 no está en ese artículo. Es heurístico.',
  };

  const NO_EUKARYOTE = ['firmicute', 'cerevisiae', 'pombe', 'mammalian', 'plant', 'insect'];
  const NO_BACTERIAL = ['ecoli', 'enteric', 'gramneg', 'cerevisiae', 'pombe', 'mammalian', 'plant', 'insect'];

  const GROUPS = {
    ColE1: {
      id: 'ColE1',
      conflict: 'error',
      yesKind: ['ecoli'],
      yesSpecies: [],
      noKind: NO_EUKARYOTE.slice(),
      basis: BOLIVAR + ' ' + YANISCH + ' ' + VIEIRA + ' ' + SHORT + ' ' + ROSENBERG + ' ' + TOMIZAWA,
      note: 'pUC, pBR322, pMB1, pBluescript y pET son un solo grupo porque comparten el control por RNA I. No se usa un número de copias.',
    },
    p15A: {
      id: 'p15A',
      conflict: 'error',
      yesKind: ['ecoli'],
      yesSpecies: [],
      noKind: NO_EUKARYOTE.slice(),
      basis: CHANG + ' ' + SELZER,
      note: CHANG + ' ' + BIRD,
    },
    pSC101: {
      id: 'pSC101',
      conflict: 'error',
      yesKind: ['ecoli'],
      yesSpecies: [],
      noKind: NO_EUKARYOTE.slice(),
      basis: CHURCHWARD + ' ' + HASHIMOTO,
      note: HASHIMOTO,
    },
    CloDF13: {
      id: 'CloDF13',
      conflict: 'error',
      yesKind: ['ecoli'],
      yesSpecies: [],
      noKind: NO_EUKARYOTE.slice(),
      basis: SELZER + ' Grupo propio: su RNA I no se trata como el de ColE1. No hay aquí un ensayo de coexistencia con ColE1.',
      note: SELZER,
    },
    RSF1030: {
      id: 'RSF1030',
      conflict: 'error',
      yesKind: ['ecoli'],
      yesSpecies: [],
      noKind: NO_EUKARYOTE.slice(),
      basis: SELZER + ' Grupo propio, por la misma razón que CloDF13.',
      note: SELZER,
    },
    IncP: {
      id: 'IncP',
      conflict: 'error',
      yesKind: [],
      yesSpecies: ['ecoli', 'aeruginosa'],
      noKind: ['firmicute', 'cerevisiae', 'pombe', 'mammalian', 'plant', 'insect'],
      basis: FIGURSKI + ' ' + DATTA + ' ' + SCHMIDHAUSER + ' ' + FRIEDMAN,
      note: SCHMIDHAUSER,
    },
    IncQ: {
      id: 'IncQ',
      conflict: 'error',
      yesKind: [],
      yesSpecies: ['ecoli', 'putida', 'aeruginosa'],
      noKind: ['firmicute', 'cerevisiae', 'pombe', 'mammalian', 'plant', 'insect'],
      basis: BAGDASARIAN + ' ' + DIAZ + ' ' + SCHOLZ + ' ' + MEYER,
      note: MEYER,
    },
    pBBR1: {
      id: 'pBBR1',
      conflict: 'error',
      yesKind: [],
      yesSpecies: ['ecoli', 'putida', 'pertussis', 'bronchiseptica', 'cholerae', 'meliloti'],
      noKind: ['firmicute', 'cerevisiae', 'pombe', 'mammalian', 'plant', 'insect'],
      basis: ANTOINE + ' ' + KOVACH,
      note: ANTOINE,
    },
    F: {
      id: 'F',
      conflict: 'error',
      yesKind: ['ecoli'],
      yesSpecies: [],
      noKind: NO_EUKARYOTE.slice(),
      basis: MANIS,
      note: MANIS,
    },
    R6K: {
      id: 'R6K',
      conflict: 'error',
      yesKind: ['ecoli'],
      yesSpecies: [],
      noKind: NO_EUKARYOTE.slice(),
      basis: STALKER,
      note: STALKER,
    },
    pUB110: {
      id: 'pUB110',
      conflict: 'error',
      yesKind: [],
      yesSpecies: ['subtilis', 'pumilus', 'licheniformis', 'aureus'],
      noKind: NO_BACTERIAL.filter(function (kind) { return kind !== 'firmicute'; }),
      basis: KEGGINS,
      note: KEGGINS,
    },
    pC194: {
      id: 'pC194',
      conflict: 'error',
      yesKind: [],
      yesSpecies: ['subtilis', 'aureus'],
      noKind: NO_BACTERIAL.filter(function (kind) { return kind !== 'firmicute'; }),
      basis: EHRLICH,
      note: EHRLICH,
    },
    '2micron': {
      id: '2micron',
      conflict: 'warning',
      yesKind: ['cerevisiae'],
      yesSpecies: [],
      noKind: ['ecoli', 'enteric', 'gramneg', 'firmicute', 'pombe', 'mammalian', 'plant', 'insect'],
      basis: BEGGS + ' ' + FUTCHER,
      note: FUTCHER,
    },
    CEN: {
      id: 'CEN',
      conflict: 'none',
      yesKind: ['cerevisiae'],
      yesSpecies: [],
      noKind: ['ecoli', 'enteric', 'gramneg', 'firmicute', 'pombe', 'mammalian', 'plant', 'insect'],
      basis: CLARKE + ' Dos centrómeros no se marcan con el RNA I de ColE1. No se certifica que coexistan.',
      note: CLARKE,
    },
    ARS: {
      id: 'ARS',
      conflict: 'none',
      yesKind: ['cerevisiae'],
      yesSpecies: [],
      noKind: ['ecoli', 'enteric', 'gramneg', 'firmicute', 'pombe', 'mammalian', 'plant', 'insect'],
      basis: STINCHCOMB + ' Un ARS no es el centrómero de Clarke y Carbon. No se emite incompatibilidad de RNA I.',
      note: STINCHCOMB,
    },
    SV40: {
      id: 'SV40',
      conflict: 'none',
      yesKind: ['mammalian'],
      yesSpecies: [],
      noKind: ['ecoli', 'enteric', 'gramneg', 'firmicute', 'cerevisiae', 'pombe', 'plant', 'insect'],
      basis: MYERS + ' Aceptar cualquier mamífero, y no solo las células de mono del artículo, es heurístico.',
      note: MYERS,
    },
  };

  const ORIGIN_ALIAS = {
    cole1: 'ColE1', pmb1: 'ColE1', pbr322: 'ColE1', puc: 'ColE1', puc8: 'ColE1', puc9: 'ColE1',
    puc18: 'ColE1', puc19: 'ColE1', pbluescript: 'ColE1', bluescript: 'ColE1', pet: 'ColE1',
    p15a: 'p15A', pacyc: 'p15A', pacyc177: 'p15A', pacyc184: 'p15A',
    psc101: 'pSC101', psc101ts: 'pSC101',
    clodf13: 'CloDF13',
    rsf1030: 'RSF1030',
    rk2: 'IncP', rp4: 'IncP', incp: 'IncP', plafr1: 'IncP',
    rsf1010: 'IncQ', incq: 'IncQ', r1162: 'IncQ',
    pbbr1: 'pBBR1', pbbr1mcs: 'pBBR1',
    minif: 'F', incfi: 'F',
    r6k: 'R6K',
    pub110: 'pUB110',
    pc194: 'pC194',
    '2um': '2micron', '2micron': '2micron', '2mu': '2micron', twomicron: '2micron', yep: '2micron',
    cen: 'CEN', cenars: 'CEN', ycp: 'CEN',
    ars: 'ARS', ars1: 'ARS', yrp: 'ARS',
    sv40: 'SV40',
  };

  const MARKER_ALIAS = {
    amp: 'bla', ampr: 'bla', bla: 'bla', tem: 'bla', tem1: 'bla', ampicillin: 'bla',
    carb: 'bla', carbr: 'bla', carbenicillin: 'bla', penicillin: 'bla', pen: 'bla',
    kan: 'aph', kanr: 'aph', km: 'aph', kmr: 'aph', aph: 'aph', npt: 'aph', nptii: 'aph',
    neo: 'aph', neor: 'aph', kanamycin: 'aph', neomycin: 'aph', g418: 'aph', geneticin: 'aph',
    cm: 'cat', cmr: 'cat', cat: 'cat', chloramphenicol: 'cat', cam: 'cat',
    tet: 'tet', teta: 'tet', tcr: 'tet', tetracycline: 'tet',
    spec: 'aadA', specr: 'aadA', aada: 'aadA', spectinomycin: 'aadA',
    strep: 'strep', strepr: 'strep', str: 'strep', strr: 'strep', streptomycin: 'strep', sm: 'strep',
    hyg: 'hyg', hygr: 'hyg', hph: 'hyg', hygromycin: 'hyg',
    zeo: 'ble', zeor: 'ble', ble: 'ble', phleo: 'ble', phleomycin: 'ble', zeocin: 'ble', bleomycin: 'ble',
    erm: 'erm', ermr: 'erm', ermc: 'erm', ery: 'erm', eryr: 'erm', erythromycin: 'erm',
    clindamycin: 'erm', lincomycin: 'erm', mls: 'erm',
    gent: 'aac', gentr: 'aac', gen: 'aac', aac: 'aac', gentamicin: 'aac', aacc1: 'aac',
    ura3: 'ura3', leu2: 'leu2', his3: 'his3', trp1: 'trp1',
  };

  const MARKER_CLASS = {
    bla: { kind: 'drug', cite: SUTCLIFFE + ' ' + DATTA1965 },
    aph: { kind: 'drug', cite: BECK + ' ' + JIMENEZ },
    cat: { kind: 'drug', cite: ALTON },
    tet: { kind: 'drug', cite: BERTRAND },
    aadA: { kind: 'drug', cite: HOLLINGSHEAD },
    strep: { kind: 'drug', cite: HOLLINGSHEAD },
    hyg: { kind: 'drug', cite: GRITZ },
    ble: { kind: 'drug', cite: DROCOURT },
    erm: { kind: 'drug', cite: HORINOUCHI },
    aac: { kind: 'drug', cite: WOHLLEBEN + ' ' + BECK },
    ura3: { kind: 'auxotrophy', cite: ROSE },
    leu2: { kind: 'auxotrophy', cite: ANDREADIS },
    his3: { kind: 'auxotrophy', cite: STRUHL },
    trp1: { kind: 'auxotrophy', cite: TSCHUMPER },
  };

  const BETA_LACTAM_EXTRA = { carb: 1, carbr: 1, carbenicillin: 1, penicillin: 1, pen: 1 };
  const KEYS = ['selection_marker', 'codon_host', 'rep_origin', 'replicon', 'antibiotic', 'resistance', 'auxotroph', 'genotype', 'organism', 'origin', 'marker', 'host', 'ori'];
  const BLOCK_KEYS = { origin: 1, ori: 1, replicon: 1, rep_origin: 1, marker: 1, resistance: 1 };
  const CONTAINERS = { strain: 1, cotransform: 1, circuit: 1, chassis: 1, device: 1, module: 1 };

  function blank() {
    return { version: VERSION, molecules: [], diagnostics: [], heuristics: [] };
  }

  function canon(value) {
    return String(value || '').replace(/[μµ]/g, 'u').toLowerCase().replace(/[^a-z0-9]+/g, '');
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

  function classifyHost(raw) {
    const token = String(raw || '').trim();
    if (!token) return null;
    const fold = token.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
    const rules = [
      [/cellfree|celulalibre|libredecelulas|reticulocyte|puresystem|txtl/, 'cellfree', 'cellfree', false],
      [/pombe/, 'pombe', 'pombe', false],
      [/cerevisiae/, 'cerevisiae', 'cerevisiae', false],
      [/yeast|levadura/, 'cerevisiae', 'cerevisiae', true],
      [/subtilis/, 'firmicute', 'subtilis', false],
      [/pumilus/, 'firmicute', 'pumilus', false],
      [/licheniformis/, 'firmicute', 'licheniformis', false],
      [/aureus/, 'firmicute', 'aureus', false],
      [/staphylococcus|bacillus|firmicute/, 'firmicute', 'firmicute', false],
      [/putida/, 'gramneg', 'putida', false],
      [/aeruginosa/, 'gramneg', 'aeruginosa', false],
      [/cholerae/, 'gramneg', 'cholerae', false],
      [/meliloti/, 'gramneg', 'meliloti', false],
      [/bronchiseptica/, 'gramneg', 'bronchiseptica', false],
      [/pertussis/, 'gramneg', 'pertussis', false],
      [/agrobacterium|tumefaciens/, 'gramneg', 'agrobacterium', false],
      [/pseudomonas|vibrio|rhizobium|bordetella/, 'gramneg', 'gramneg', false],
      [/typhimurium|styphi|salmonella/, 'enteric', 'salmonella', false],
      [/klebsiella/, 'enteric', 'klebsiella', false],
      [/enterobacter/, 'enteric', 'enterobacter', false],
      [/escherichia|ecoli|mg1655|bl21|top10|dh5|dh10b|jm109|nissle|w3110|k12/, 'ecoli', 'ecoli', false],
      [/sf9|spodoptera|drosophila|insecto|insect/, 'insect', 'insect', false],
      [/hek|cho|hela|jurkat|nih3t3|cos7|vero|mamifer|mammal|humano|human|mouse|raton|rat/, 'mammalian', 'mammalian', false],
      [/arabidopsis|nicotiana|tobacco|planta|plant/, 'plant', 'plant', false],
    ];
    for (let i = 0; i < rules.length; i += 1) {
      if (rules[i][0].test(fold)) {
        return { token: token, kind: rules[i][1], species: rules[i][2], genericYeast: rules[i][3] };
      }
    }
    return { token: token, kind: 'unknown', species: 'unknown', genericYeast: false };
  }

  function resolveOrigin(raw) {
    const token = canon(raw);
    if (!token) return null;
    if (ORIGIN_ALIAS[token]) return { token: String(raw), id: ORIGIN_ALIAS[token], heuristic: null };
    if (/^puc\d+$/.test(token)) return { token: String(raw), id: 'ColE1', heuristic: 'puc-suffix' };
    if (/^pet\d+[a-z]?$/.test(token)) return { token: String(raw), id: 'ColE1', heuristic: 'pet-suffix' };
    if (/^pacyc\d+$/.test(token)) return { token: String(raw), id: 'p15A', heuristic: 'pacyc-suffix' };
    if (/^pbbr1[a-z0-9]+$/.test(token)) return { token: String(raw), id: 'pBBR1', heuristic: 'pbbr1-prefix' };
    if (/^psc101[a-z0-9]+$/.test(token)) return { token: String(raw), id: 'pSC101', heuristic: 'psc101-prefix' };
    if (/^plafr\d+$/.test(token)) return { token: String(raw), id: 'IncP', heuristic: 'plafr-suffix' };
    return null;
  }

  function resolveMarker(raw) {
    const folded = canon(raw);
    if (!folded) return null;
    if (folded === 'tetr' || folded === 'tetrepressor' || folded === 'tetrrepressor') {
      return { token: String(raw), classId: null, reason: 'repressor', kind: null, heuristic: null };
    }
    const classId = MARKER_ALIAS[folded] || null;
    if (!classId) return { token: String(raw), classId: null, reason: 'unknown', kind: null, heuristic: null };
    return {
      token: String(raw),
      classId: classId,
      reason: 'known',
      kind: MARKER_CLASS[classId].kind,
      heuristic: BETA_LACTAM_EXTRA[folded] ? 'carbenicillin-class' : null,
    };
  }

  function judgeFit(group, host) {
    if (!host) return 'unknown-host';
    if (host.kind === 'cellfree') return 'cellfree';
    if (group.yesSpecies.indexOf(host.species) >= 0 || group.yesKind.indexOf(host.kind) >= 0) return 'yes';
    if (group.noKind.indexOf(host.kind) >= 0) return 'no';
    return 'unlisted';
  }

  function groupOf(id) {
    return GROUPS[id] || null;
  }

  function frame(kind, name, line) {
    return { kind: kind, name: name, line: line, host: null, origins: [], markers: [] };
  }

  function splitByBraces(line) {
    const parts = [];
    let buf = '';
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '{' || ch === '}') {
        if (buf.length) parts.push({ t: 'text', s: buf });
        parts.push({ t: ch });
        buf = '';
      } else buf += ch;
    }
    if (buf.length) parts.push({ t: 'text', s: buf });
    return parts;
  }

  function matchKey(line, index) {
    for (let k = 0; k < KEYS.length; k += 1) {
      const key = KEYS[k];
      if (line.slice(index, index + key.length).toLowerCase() !== key) continue;
      const next = line[index + key.length];
      if (next && /[A-Za-z0-9_]/.test(next)) continue;
      return key;
    }
    return null;
  }

  function readValue(line, index) {
    let i = index;
    while (i < line.length && /[ \t]/.test(line[i])) i += 1;
    if (line[i] === '"' || line[i] === "'") {
      const q = line[i];
      i += 1;
      let value = '';
      while (i < line.length && line[i] !== q) {
        value += line[i];
        i += 1;
      }
      return { text: value.trim(), next: Math.max(i + 1, index + 1) };
    }
    let value = '';
    while (i < line.length && !/[\s,;{}]/.test(line[i])) {
      value += line[i];
      i += 1;
    }
    return { text: value.replace(/[,;]+$/, ''), next: Math.max(i, index + 1) };
  }

  function findKeys(line) {
    const hits = [];
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === '"' || ch === "'") {
        const q = ch;
        i += 1;
        while (i < line.length && line[i] !== q) i += 1;
        i += 1;
        continue;
      }
      if (/[A-Za-z]/.test(ch) && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
        const key = matchKey(line, i);
        if (key) {
          let j = i + key.length;
          while (j < line.length && /[ \t]/.test(line[j])) j += 1;
          if (line[j] === ':' || line[j] === '=') {
            const value = readValue(line, j + 1);
            if (value.text) hits.push({ key: key, value: value.text, block: false });
            i = value.next;
            continue;
          }
          if (BLOCK_KEYS[key] && j < line.length && /[A-Za-z]/.test(line[j])) {
            const value = readValue(line, j);
            if (value.text) hits.push({ key: key, value: value.text, block: true });
            i = value.next;
            continue;
          }
        }
      }
      i += 1;
    }
    return hits;
  }

  function storeOf(stack) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].kind !== 'block') return stack[i];
    }
    return stack[0];
  }

  function applyProps(segment, target, line, auxotrophs) {
    if (/^\s*let\s+/i.test(segment)) {
      const origin = segment.match(/:\s*Origin\s*=\s*["']?([A-Za-z0-9μµ_.+-]+)/i);
      const marker = segment.match(/:\s*(?:Marker|Resistance)\s*=\s*["']?([A-Za-z0-9μµ_.+-]+)/i);
      if (origin) target.origins.push({ token: origin[1], line: line });
      if (marker) target.markers.push({ token: marker[1], line: line });
      return;
    }
    findKeys(segment).forEach(function (hit) {
      if (hit.key === 'organism' || hit.key === 'host' || hit.key === 'codon_host') {
        if (!target.host) target.host = hit.value;
        return;
      }
      if (hit.key === 'auxotroph' || hit.key === 'genotype') {
        auxotrophs.push(hit.value);
        return;
      }
      if (hit.key === 'origin' || hit.key === 'ori' || hit.key === 'replicon' || hit.key === 'rep_origin') {
        target.origins.push({ token: hit.value, line: line });
        return;
      }
      if (hit.key === 'marker' || hit.key === 'resistance' || hit.key === 'selection_marker' || hit.key === 'antibiotic') {
        target.markers.push({ token: hit.value, line: line });
      }
    });
  }

  function peekHost(stack) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].host) return stack[i].host;
    }
    return null;
  }

  function parseSource(text) {
    const src = uncomment(text);
    const lines = src.split('\n');
    const stack = [frame('file', 'archivo', 1)];
    const molecules = [];
    const auxotrophs = [];
    let pending = null;

    function emit(closed) {
      if (!closed.origins.length && !closed.markers.length) return;
      molecules.push({
        name: closed.name || 'archivo',
        line: closed.line,
        hostToken: closed.host || peekHost(stack),
        origins: closed.origins,
        markers: closed.markers,
      });
    }

    lines.forEach(function (line, index) {
      const lineNo = index + 1;
      splitByBraces(line).forEach(function (part) {
        if (part.t === '{') {
          if (pending) {
            stack.push(frame(pending.kind, pending.name, pending.line));
            pending = null;
          } else stack.push(frame('block', '', lineNo));
          return;
        }
        if (part.t === '}') {
          if (stack.length === 1) return;
          const closed = stack.pop();
          if (closed.kind === 'plasmid' || closed.kind === 'circuit' || closed.kind === 'strain' || closed.kind === 'cotransform' || closed.kind === 'chassis') {
            emit(closed);
          }
          if (closed.kind !== 'plasmid' && closed.kind !== 'block' && closed.host) stack[0].host = closed.host;
          return;
        }
        if (!part.s.trim()) return;
        const trimmed = part.s.trim();
        const head = trimmed.match(/^(plasmid|strain|cotransform|circuit|device|module|chassis)\s+([A-Za-z_][\w]*)\b/i);
        if (head && trimmed.indexOf(head[0]) === 0) {
          const word = head[1].toLowerCase();
          const kind = word === 'device' || word === 'module' ? 'circuit' : word;
          pending = { kind: kind === 'plasmid' || CONTAINERS[kind] ? kind : 'circuit', name: head[2], line: lineNo };
          if (word === 'chassis') pending.kind = 'chassis';
          applyProps(trimmed.slice(head[0].length), storeOf(stack), lineNo, auxotrophs);
          return;
        }
        if (pending) pending = null;
        applyProps(trimmed, storeOf(stack), lineNo, auxotrophs);
      });
    });

    const file = stack[0];
    if (file.origins.length || file.markers.length) {
      molecules.push({
        name: 'archivo',
        line: file.origins[0] ? file.origins[0].line : file.line,
        hostToken: file.host,
        origins: file.origins,
        markers: file.markers,
      });
    }
    return { molecules: molecules, auxotrophs: auxotrophs };
  }

  function auxFolds(list) {
    const folds = [];
    list.forEach(function (item) {
      String(item).split(/[^A-Za-z0-9]+/).forEach(function (part) {
        const folded = canon(part);
        if (folded) folds.push(folded);
      });
    });
    return folds;
  }

  function names(items) {
    return items.map(function (item) { return item.token; }).join(', ');
  }

  function rejectedNote(groupId, host) {
    if (groupId === 'ColE1' && (host.kind === 'cerevisiae' || host.kind === 'pombe')) {
      return BEGGS + ' El grupo ColE1 se ensayó en E. coli (' + TOMIZAWA + ').';
    }
    if ((groupId === 'ColE1' || groupId === 'p15A' || groupId === 'pSC101') && host.kind === 'firmicute') {
      return EHRLICH;
    }
    if (groupId === '2micron' && host.kind === 'ecoli') return BEGGS;
    if (groupId === '2micron' && host.kind === 'pombe') return BEGGS + ' El círculo 2μm no es de S. pombe.';
    if (groupId === 'CEN' && host.kind !== 'cerevisiae') return CLARKE;
    if (groupId === 'ARS' && host.kind !== 'cerevisiae') return STINCHCOMB;
    if (groupId === 'pUB110' && host.kind === 'ecoli') return KEGGINS + ' Ese artículo no ensaya la replicación de pUB110 en E. coli.';
    if (groupId === 'pC194' && host.kind === 'ecoli') return EHRLICH;
    if (groupId === 'SV40' && host.kind !== 'mammalian') return MYERS;
    if (groupId === 'IncP') return FIGURSKI + ' ' + DATTA + ' Fuera de las Gram-negativas ese replicón no está ensayado aquí.';
    if (groupId === 'IncQ') return BAGDASARIAN + ' ' + DIAZ;
    if (groupId === 'pBBR1') return ANTOINE;
    return GROUPS[groupId].basis + ' El dominio de ' + host.token + ' no es el de esos ensayos.';
  }

  function unlistedNote(groupId, host) {
    if (groupId === 'ColE1' && host.kind === 'gramneg') {
      return BAGDASARIAN + ' El grupo ColE1 no está en ese sistema. No se afirma que falle: no hay ese ensayo en la tabla.';
    }
    if (groupId === 'IncP') return SCHMIDHAUSER + ' ' + FIGURSKI + ' ' + DATTA + ' Otro género no se da por ensayado.';
    if (groupId === 'IncQ') return BAGDASARIAN + ' ' + DIAZ + ' Otro género no se da por ensayado.';
    if (groupId === 'pBBR1') return ANTOINE + ' Este huésped no está en esa lista.';
    if (groupId === 'pUB110') return KEGGINS + ' Esta especie no es B. subtilis, B. pumilus, B. licheniformis ni S. aureus.';
    if (host.kind === 'unknown') return 'No se reconoce el huésped «' + host.token + '». No se afirma que el origen falle.';
    return 'No hay un ensayo citado de ' + groupId + ' en «' + host.token + '». No se afirma que falle.';
  }

  function alternative(groupId) {
    if (groupId === 'ColE1') return 'Un origen de otro grupo, compatible con ColE1 en el ensayo de Chang y Cohen (1978), es p15A.';
    if (groupId === 'p15A') return 'ColE1 es compatible con p15A en ese mismo ensayo.';
    if (groupId === 'IncP' || groupId === 'IncQ') return 'pBBR1 se mantuvo con este grupo en el ensayo de Antoine y Locht (1992).';
    if (groupId === 'pBBR1') return 'Antoine y Locht (1992) mantuvieron pBBR1 con IncP (pLAFRII) y con IncQ (RSF1010).';
    return 'No se propone un origen de recambio: no hay en este módulo un ensayo citado de compatibilidad para este grupo.';
  }

  function pairMessage(idA, idB, nameA, nameB) {
    const key = [idA, idB].sort().join('|');
    if (key === 'ColE1|p15A') {
      return 'I-COEX-PAIR: ' + nameA + ' (' + idA + ') y ' + nameB + ' (' + idB + ') no se marcan incompatibles. '
        + CHANG + ' ' + BIRD + ' ' + SELZER
        + ' No es un certificado de estabilidad sin selección.';
    }
    if (key === 'IncP|pBBR1') {
      return 'I-COEX-PAIR: ' + nameA + ' (' + idA + ') y ' + nameB + ' (' + idB + ') no se marcan incompatibles. '
        + ANTOINE + ' El ensayo usó pLAFRII como IncP. No es un certificado de estabilidad sin selección.';
    }
    if (key === 'IncQ|pBBR1') {
      return 'I-COEX-PAIR: ' + nameA + ' (' + idA + ') y ' + nameB + ' (' + idB + ') no se marcan incompatibles. '
        + ANTOINE + ' El ensayo usó RSF1010 como IncQ. No es un certificado de estabilidad sin selección.';
    }
    return null;
  }

  function where(mol) {
    return mol.name + ' (línea ' + mol.line + ')';
  }

  function evaluateSource(text) {
    if (text == null) return blank();
    const parsed = parseSource(text);
    if (!parsed.molecules.length) return blank();
    const folds = auxFolds(parsed.auxotrophs);
    const heuristics = [];
    function noteHeuristic(id) {
      if (id && heuristics.indexOf(id) < 0) heuristics.push(id);
    }

    const molecules = parsed.molecules.map(function (raw) {
      const host = raw.hostToken ? classifyHost(raw.hostToken) : null;
      const origins = raw.origins.map(function (item) {
        const resolved = resolveOrigin(item.token);
        const group = resolved ? GROUPS[resolved.id] : null;
        if (resolved && resolved.heuristic) noteHeuristic(resolved.heuristic);
        return {
          token: item.token,
          line: item.line,
          group: resolved ? resolved.id : null,
          fit: group ? judgeFit(group, host) : null,
          heuristic: resolved ? resolved.heuristic : null,
        };
      });
      const markers = raw.markers.map(function (item) {
        const resolved = resolveMarker(item.token) || {
          token: item.token, classId: null, reason: 'unknown', kind: null, heuristic: null,
        };
        if (resolved.heuristic) noteHeuristic(resolved.heuristic);
        return {
          token: resolved.token,
          line: item.line,
          classId: resolved.classId,
          reason: resolved.reason,
          kind: resolved.kind,
          heuristic: resolved.heuristic,
        };
      });
      return { name: raw.name, line: raw.line, host: host, origins: origins, markers: markers };
    });

    const diagnostics = [];
    const seen = new Set();
    function add(code, severity, message, line) {
      const item = { code: code, severity: severity, message: message, line: line || 1 };
      const key = item.code + '\n' + item.line + '\n' + item.message;
      if (seen.has(key)) return;
      seen.add(key);
      diagnostics.push(item);
    }

    const allCellfree = molecules.every(function (mol) { return mol.host && mol.host.kind === 'cellfree'; });
    if (allCellfree) {
      add('I-COEX', 'info', 'I-COEX: el huésped se lee como extracto libre de células. La coexistencia de replicones no se juzga ahí.', molecules[0].line);
      diagnostics.sort(byDiag);
      return { version: VERSION, molecules: molecules, diagnostics: diagnostics, heuristics: heuristics };
    }

    let missingHost = false;
    molecules.forEach(function (mol) {
      mol.origins.forEach(function (origin) {
        if (!origin.group) {
          add('I-COEX', 'info', 'I-COEX: el origen «' + origin.token + '» de ' + where(mol) + ' no está en la tabla. No se le asigna grupo.', origin.line);
          return;
        }
        if (origin.heuristic && HEURISTIC_ALIAS[origin.heuristic]) {
          add('I-COEX', 'info', 'I-COEX: «' + origin.token + '» ' + HEURISTIC_ALIAS[origin.heuristic], origin.line);
        }
      });
      mol.markers.forEach(function (marker) {
        if (marker.reason === 'repressor') {
          add('I-COEX', 'info', 'I-COEX: el marcador «' + marker.token + '» de ' + where(mol) + ' se parece al represor TetR, no a tetA. ' + BERTRAND + ' No entra en la clase tet.', marker.line);
        } else if (marker.reason === 'unknown') {
          add('I-COEX', 'info', 'I-COEX: el marcador «' + marker.token + '» de ' + where(mol) + ' no está en la tabla. No se le asigna clase y no se trata como ausencia de marcador.', marker.line);
        } else if (marker.heuristic === 'carbenicillin-class') {
          add('I-COEX', 'info', 'I-COEX: «' + marker.token + '» se agrupa con bla. ' + DATTA1965 + ' ' + SUTCLIFFE, marker.line);
        }
        if (marker.kind === 'auxotrophy') {
          const declared = folds.indexOf(marker.classId) >= 0;
          const yeast = mol.host && mol.host.kind === 'cerevisiae';
          if (!yeast && !declared) {
            const cite = MARKER_CLASS[marker.classId].cite;
            if (!mol.host) {
              add('I-COEX', 'info', 'I-COEX: ' + marker.token + ' es un marcador auxótrofo y no hay huésped. ' + cite + ' No se sabe si selecciona.', marker.line);
            } else {
              add('W-COEX-SELECT', 'warning', 'W-COEX-SELECT: ' + marker.token + ' en ' + where(mol) + ' es un marcador auxótrofo. ' + cite + ' En «' + mol.host.token + '» no es una resistencia a antibiótico. Selecciona si el huésped es auxótrofo para ese gen; el diseño no lo declara.', marker.line);
            }
          }
        }
      });

      const known = mol.origins.filter(function (origin) { return origin.group; });
      const tally = {};
      known.forEach(function (origin) { tally[origin.group] = (tally[origin.group] || 0) + 1; });
      Object.keys(tally).forEach(function (id) {
        if (tally[id] > 1) {
          add('I-COEX', 'info', 'I-COEX: ' + where(mol) + ' declara más de un origen del grupo ' + id + '. Están en el mismo plásmido, así que no es una cotransformación.', mol.line);
        }
      });

      if (!mol.host) {
        if (mol.origins.length) missingHost = true;
        return;
      }
      if (mol.host.kind === 'cellfree') {
        add('I-COEX', 'info', 'I-COEX: «' + mol.host.token + '» se lee como extracto libre de células. La coexistencia de replicones de ' + where(mol) + ' no se juzga ahí.', mol.line);
        return;
      }
      if (mol.host.genericYeast) {
        noteHeuristic('generic-yeast');
        add('I-COEX', 'info', 'I-COEX: el huésped «' + mol.host.token + '» se lee como S. cerevisiae. Es heurístico: yeast o levadura no nombra la especie. S. pombe no usa el círculo 2μm. ' + BEGGS, mol.line);
      }

      const yes = known.filter(function (origin) { return origin.fit === 'yes'; });
      const no = known.filter(function (origin) { return origin.fit === 'no'; });
      const mid = known.filter(function (origin) { return origin.fit === 'unlisted'; });
      if (yes.length) {
        if (no.length || mid.length) {
          const idle = no.concat(mid);
          add('I-COEX-SHUTTLE', 'info', 'I-COEX-SHUTTLE: en «' + mol.host.token + '», ' + where(mol) + ' toma como activo ' + names(yes) + '. ' + names(idle) + ' queda fuera de ese juicio y no entra en la incompatibilidad.', yes[0].line);
        }
        yes.forEach(function (origin) {
          if (origin.group === 'SV40') {
            noteHeuristic('mammal-sv40');
            add('I-COEX', 'info', 'I-COEX: el origen SV40 de ' + where(mol) + ' se acepta en un huésped de mamífero. ' + MYERS + ' Este módulo no comprueba si la línea expresa el antígeno T. Aceptar cualquier mamífero, y no solo esas células, es heurístico.', origin.line);
          }
        });
      } else if (no.length) {
        add('E-COEX-HOST', 'error', 'E-COEX-HOST: ' + where(mol) + ' declara ' + names(no) + '. En «' + mol.host.token + '» ese origen está fuera del dominio donde se ensayó. ' + rejectedNote(no[0].group, mol.host) + ' No es una predicción de eficiencia de transformación.', no[0].line);
        mid.forEach(function (origin) {
          add('W-COEX-HOST', 'warning', 'W-COEX-HOST: ' + where(mol) + ' declara ' + origin.token + ' (' + origin.group + ') y «' + mol.host.token + '» no está en los ensayos citados. ' + unlistedNote(origin.group, mol.host), origin.line);
        });
      } else {
        mid.forEach(function (origin) {
          add('W-COEX-HOST', 'warning', 'W-COEX-HOST: ' + where(mol) + ' declara ' + origin.token + ' (' + origin.group + ') y «' + mol.host.token + '» no está en los ensayos citados. ' + unlistedNote(origin.group, mol.host), origin.line);
        });
      }
    });

    if (missingHost) {
      const first = molecules.filter(function (mol) { return !mol.host && mol.origins.length; })[0];
      add('I-COEX', 'info', 'I-COEX: hay orígenes y no hay organism, host ni codon_host. No se juzga el rango. La incompatibilidad de grupo se juzga igual, con todos los orígenes declarados activos. Un transbordador en un solo huésped usaría solo uno.', first.line);
    }

    const hostTokens = [];
    molecules.forEach(function (mol) {
      if (!mol.host) return;
      const label = mol.host.token;
      if (hostTokens.indexOf(label) < 0) hostTokens.push(label);
    });
    const hostKeys = [];
    molecules.forEach(function (mol) {
      if (!mol.host || mol.host.kind === 'cellfree') return;
      const key = mol.host.kind + '/' + mol.host.species;
      if (hostKeys.indexOf(key) < 0) hostKeys.push(key);
    });
    if (hostKeys.length > 1) {
      add('I-COEX', 'info', 'I-COEX: los plásmidos no comparten huésped (' + hostTokens.join('; ') + '). No se comparan entre sí.', molecules[0].line);
    }

    function active(mol) {
      const known = mol.origins.filter(function (origin) { return origin.group; });
      if (!mol.host) return known;
      if (mol.host.kind === 'cellfree') return [];
      return known.filter(function (origin) { return origin.fit === 'yes'; });
    }
    function sameCell(a, b) {
      if (a.host && a.host.kind === 'cellfree') return false;
      if (b.host && b.host.kind === 'cellfree') return false;
      if (!a.host || !b.host) return true;
      return a.host.kind === b.host.kind && a.host.species === b.host.species;
    }
    function uniqueGroups(list) {
      const ids = [];
      list.forEach(function (origin) {
        if (ids.indexOf(origin.group) < 0) ids.push(origin.group);
      });
      return ids;
    }
    function uniqueClasses(mol) {
      const out = [];
      const seenClass = {};
      mol.markers.forEach(function (marker) {
        if (!marker.classId || seenClass[marker.classId]) return;
        seenClass[marker.classId] = 1;
        out.push(marker);
      });
      return out;
    }

    for (let i = 0; i < molecules.length; i += 1) {
      for (let j = i + 1; j < molecules.length; j += 1) {
        const left = molecules[i];
        const right = molecules[j];
        if (!sameCell(left, right)) continue;
        const groupsA = uniqueGroups(active(left));
        const groupsB = uniqueGroups(active(right));
        const shared = groupsA.filter(function (id) { return groupsB.indexOf(id) >= 0; });
        shared.forEach(function (id) {
          const group = GROUPS[id];
          const originA = active(left).filter(function (origin) { return origin.group === id; })[0];
          const originB = active(right).filter(function (origin) { return origin.group === id; })[0];
          const line = Math.max(originA.line, originB.line);
          if (group.conflict === 'error') {
            add('E-COEX-INC', 'error', 'E-COEX-INC: ' + where(left) + ' (' + originA.token + ') y ' + where(right) + ' (' + originB.token + ') comparten el grupo ' + id + '. ' + group.basis + ' No se calcula una tasa de pérdida. ' + alternative(id), line);
          } else if (group.conflict === 'warning') {
            add('W-COEX-INC', 'warning', 'W-COEX-INC: ' + where(left) + ' (' + originA.token + ') y ' + where(right) + ' (' + originB.token + ') comparten el grupo ' + id + '. ' + group.basis + ' No se calcula una tasa de pérdida.', line);
          } else {
            add('I-COEX-SAMEWEAK', 'info', 'I-COEX-SAMEWEAK: ' + where(left) + ' y ' + where(right) + ' comparten el grupo ' + id + '. ' + group.basis, line);
          }
        });
        const tested = {};
        const uncited = [];
        groupsA.forEach(function (idA) {
          groupsB.forEach(function (idB) {
            if (idA === idB) return;
            const text = pairMessage(idA, idB, left.name, right.name);
            if (text) tested[[idA, idB].sort().join('|')] = text;
            else uncited.push(idA + ' con ' + idB);
          });
        });
        Object.keys(tested).sort().forEach(function (key) {
          const line = right.line;
          add('I-COEX-PAIR', 'info', tested[key], line);
        });
        if (uncited.length) {
          add('I-COEX-UNCITED', 'info', 'I-COEX-UNCITED: ' + where(left) + ' (' + groupsA.join(', ') + ') y ' + where(right) + ' (' + groupsB.join(', ') + ') tienen grupos distintos (' + uncited.join('; ') + ') y este módulo no tiene un ensayo citado de esa pareja. No se marca incompatibilidad y no se certifica la coexistencia.', right.line);
        }

        const classesA = uniqueClasses(left);
        const classesB = uniqueClasses(right);
        classesA.forEach(function (markerA) {
          classesB.forEach(function (markerB) {
            const pair = [markerA.classId, markerB.classId].sort().join('+');
            const line = Math.max(markerA.line, markerB.line);
            if (markerA.classId === markerB.classId) {
              add('W-COEX-MARKER', 'warning', 'W-COEX-MARKER: ' + where(left) + ' (' + markerA.token + ') y ' + where(right) + ' (' + markerB.token + ') caen en la misma clase de selección ' + markerA.classId + '. ' + MARKER_CLASS[markerA.classId].cite + ' No se puede seleccionar uno sin el otro. No es una concentración de trabajo.', line);
            } else if (pair === 'aadA+strep') {
              add('W-COEX-MARKER', 'warning', 'W-COEX-MARKER: ' + where(left) + ' declara ' + markerA.token + ' y ' + where(right) + ' declara ' + markerB.token + '. ' + HOLLINGSHEAD + ' La estreptomicina también puede ir por otra enzima. Si el gen es aadA, la selección no separa los dos plásmidos. No se afirma que estos dos tokens sean el mismo gen.', line);
            }
          });
        });
      }
    }

    const comparable = molecules.filter(function (mol, index) {
      if (mol.host && mol.host.kind === 'cellfree') return false;
      return molecules.some(function (other, otherIndex) {
        return index !== otherIndex && sameCell(mol, other);
      });
    });
    if (comparable.length >= 2) {
      comparable.forEach(function (mol) {
        if (mol.markers.length) return;
        noteHeuristic('unselected-plasmid');
        add('W-COEX-SELECT', 'warning', 'W-COEX-SELECT: ' + where(mol) + ' no declara marcador. La selección del otro plásmido no lo retiene. Es heurístico: no se calcula una tasa de pérdida y un locus de partición puede bastar sin antibiótico. Este módulo no lo mide.', mol.line);
      });
    }

    diagnostics.sort(byDiag);
    heuristics.sort();
    return { version: VERSION, molecules: molecules, diagnostics: diagnostics, heuristics: heuristics };
  }

  function byDiag(a, b) {
    return a.line - b.line || (a.code < b.code ? -1 : a.code > b.code ? 1 : (a.message < b.message ? -1 : a.message > b.message ? 1 : 0));
  }

  return {
    VERSION: VERSION,
    CHANG: CHANG,
    BIRD: BIRD,
    SELZER: SELZER,
    KEGGINS: KEGGINS,
    evaluateSource: evaluateSource,
    classifyHost: classifyHost,
    resolveOrigin: resolveOrigin,
    resolveMarker: resolveMarker,
    group: groupOf,
  };
});
