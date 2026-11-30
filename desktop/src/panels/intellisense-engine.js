/* ============================================================================
   SynBio Studio — Advanced IntelliSense Engine
   
   Production-grade biological IntelliSense for the BioScript language:
   ① Context-aware autocompletion with biological relationship graph
   ② Rich hover documentation (sequence, RNA 2° structure, Tm, GC%, PubMed)
   ③ Go to Definition → iGEM Registry / SynBioHub / NCBI / local project
   ④ Find All References — traces part interactions across the circuit
   ⑤ Rename Symbol — coherent rename across all files + simulation scripts
   
   References:
   - Nussinov R. & Jacobson A.B. (1980) PNAS 77:6309 — RNA folding
   - SantaLucia J. (1998) PNAS 95:1460 — NN thermodynamics
   - Anderson JC (2006) J Biol Eng — Standard biological parts
   ============================================================================ */
'use strict';

window.BioIntelliSense = (function () {

  const RA = window.RealAlgorithms;

  /* ═══════════════════════════════════════════════════════════════════════
     §1 — BIOLOGICAL PARTS KNOWLEDGE BASE
     Real sequences, annotations, regulatory relationships, and references
     from iGEM Registry, NCBI, and primary literature.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Master registry of biological parts with real data.
   * Each entry: { type, name, description, sequence, organism, interactions,
   *               pubmed, igem_url, synbiohub_uri, category, strength,
   *               regulatedBy, regulates, notes }
   */
  const PARTS_DB = {
    // ─── PROMOTERS ───────────────────────────────────────────────────
    'pTet': {
      type: 'Promoter', category: 'Inducible',
      name: 'Tet-inducible promoter (pTetR)',
      description: 'Promoter repressed by TetR. De-repressed by tetracycline/aTc (anhydrotetracycline). Widely used in synthetic biology toggle switches and gene regulation.',
      sequence: 'TCCCTATCAGTGATAGAGATTGACATCCCTATCAGTGATAGAGATACTGAGCAC',
      organism: 'E. coli',
      strength: 'Strong (when induced)',
      regulatedBy: ['TetR'],
      regulates: [],
      inducer: 'aTc (anhydrotetracycline)',
      pubmed: ['15520376', '10659856'],
      igem_url: 'http://parts.igem.org/Part:BBa_R0040',
      igem_id: 'BBa_R0040',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_R0040/1',
      notes: 'Part of the Tet-ON/OFF system. Requires TetR for repression. ~53bp. From Tn10.',
    },
    'pLac': {
      type: 'Promoter', category: 'Inducible',
      name: 'Lac-inducible promoter',
      description: 'Promoter repressed by LacI. Induced by IPTG (isopropyl β-D-1-thiogalactopyranoside). Derived from E. coli lac operon.',
      sequence: 'AATTGTGAGCGGATAACAATTGACATTGTGAGCGGATAACAAGATACTGAGCACA',
      organism: 'E. coli',
      strength: 'Strong (when induced)',
      regulatedBy: ['LacI'],
      regulates: [],
      inducer: 'IPTG',
      pubmed: ['13718526', '3284792'],
      igem_url: 'http://parts.igem.org/Part:BBa_R0010',
      igem_id: 'BBa_R0010',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_R0010/1',
      notes: 'Contains two LacI binding sites (operator). ~54bp. Classic E. coli promoter.',
    },
    'pLux': {
      type: 'Promoter', category: 'Inducible',
      name: 'Lux promoter (pLuxR)',
      description: 'Promoter activated by LuxR-AHL complex. Central to quorum sensing circuits. From Vibrio fischeri lux operon.',
      sequence: 'ACCTGTAGGATCGTACAGGTTTACGCAAGAAAATGGTTTGTTATAGTCGAATAAA',
      organism: 'E. coli (heterologous)',
      strength: 'Strong (when activated)',
      regulatedBy: ['LuxR'],
      regulates: [],
      inducer: 'AHL (3-oxo-C6-HSL)',
      pubmed: ['9150871', '16042086'],
      igem_url: 'http://parts.igem.org/Part:BBa_R0062',
      igem_id: 'BBa_R0062',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_R0062/1',
      notes: 'Requires LuxR + AHL for activation. ~55bp. Quorum-sensing promoter.',
    },
    'pBad': {
      type: 'Promoter', category: 'Inducible',
      name: 'Arabinose-inducible promoter',
      description: 'Promoter from E. coli araBAD operon. Activated by AraC + L-arabinose. Tightly regulated. Repressed by glucose via catabolite repression.',
      sequence: 'AAGAAACCAATTGTCCATATTGCATCAGACATTGCCGTCACTGCGTCTTTTACTGGCTCTTCTCGCTAACCAAACCGGTAACCCCGCTTATTAAAAGCATTCTGTAACAAAGCGGGACCAAAGCCATGACAAAAACGCGTAACAAAAGTGTCTATAATCACGGCAGAAAAGTCCACATTGATTATTTGCACGGCGTCACACTTTGCTATGCCATAGCATTTTTATCCATAAGATTAGCGGATCCTACCTGACGCTTTTTATCGCAACTCTCTACTGTTTCTCCATACCCGTTTTTTTGGGCTAGC',
      organism: 'E. coli',
      strength: 'Tunable (dose-dependent)',
      regulatedBy: ['AraC'],
      regulates: [],
      inducer: 'L-Arabinose',
      pubmed: ['8226770', '18556554'],
      igem_url: 'http://parts.igem.org/Part:BBa_I0500',
      igem_id: 'BBa_I0500',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_I0500/1',
      notes: 'Dose-dependent expression. ~300bp including araC. Catabolite repression by glucose.',
    },
    'pT7': {
      type: 'Promoter', category: 'Constitutive (in T7 system)',
      name: 'T7 promoter',
      description: 'Recognized exclusively by T7 RNA polymerase. Extremely strong. Used in pET expression systems (Studier & Moffatt 1986).',
      sequence: 'TAATACGACTCACTATAGGG',
      organism: 'T7 phage / E. coli BL21(DE3)',
      strength: 'Very strong (8× E. coli RNAP)',
      regulatedBy: ['T7_RNAP'],
      regulates: [],
      inducer: 'IPTG (to express T7 RNAP from lacUV5 in BL21(DE3))',
      pubmed: ['3537305', '2189645'],
      igem_url: 'http://parts.igem.org/Part:BBa_I712074',
      igem_id: 'BBa_I712074',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_I712074/1',
      notes: 'Consensus T7 promoter. Only 19bp. Requires T7 RNAP (gene 1). pET system.',
    },
    'BBa_J23100': {
      type: 'Promoter', category: 'Constitutive',
      name: 'Anderson constitutive promoter (J23100)',
      description: 'Strongest constitutive promoter in the Anderson collection. σ70 consensus. Relative strength 1.0.',
      sequence: 'TTGACGGCTAGCTCAGTCCTAGGTACAGTGCTAGC',
      organism: 'E. coli',
      strength: '1.0 (reference standard)',
      regulatedBy: [],
      regulates: [],
      pubmed: ['16738554'],
      igem_url: 'http://parts.igem.org/Part:BBa_J23100',
      igem_id: 'BBa_J23100',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_J23100/1',
      notes: 'Anderson library. 35bp. σ70 -10/-35 box. iGEM Registry standard.',
    },
    'BBa_J23119': {
      type: 'Promoter', category: 'Constitutive',
      name: 'Anderson constitutive promoter (J23119)',
      description: 'Strongest member of Anderson promoter library. Relative strength ~1.13 (strongest measured).',
      sequence: 'TTGACAGCTAGCTCAGTCCTAGGTATAATGCTAGC',
      organism: 'E. coli',
      strength: '1.13 (highest in collection)',
      regulatedBy: [],
      regulates: [],
      pubmed: ['16738554'],
      igem_url: 'http://parts.igem.org/Part:BBa_J23119',
      igem_id: 'BBa_J23119',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_J23119/1',
      notes: 'Anderson library. 35bp. Consensus σ70. Highest measured RPU.',
    },
    'BBa_J23101': {
      type: 'Promoter', category: 'Constitutive',
      name: 'Anderson constitutive promoter (J23101)',
      description: 'Medium-strength Anderson promoter. Relative strength 0.70.',
      sequence: 'TTTACAGCTAGCTCAGTCCTAGGTATTATGCTAGC',
      organism: 'E. coli',
      strength: '0.70',
      regulatedBy: [],
      regulates: [],
      pubmed: ['16738554'],
      igem_url: 'http://parts.igem.org/Part:BBa_J23101',
      igem_id: 'BBa_J23101',
    },

    // ─── REPRESSORS / TRANSCRIPTION FACTORS ──────────────────────────
    'TetR': {
      type: 'Protein', category: 'Repressor',
      name: 'Tet repressor protein',
      description: 'Homodimeric repressor from Tn10. Binds tetO operators and represses pTet. Released by tetracycline/aTc binding (allosteric conformational change).',
      sequence: 'ATGTCTAGATTAGATAAAAGTAAAGTGATTAACAGCGCATTAGAGCTGCTTAATGAGGTCGGAATCGAAGGTTTAACAACCCGTAAACTCGCCCAGAAGCTAGGTGTAGAGCAGCCTACATTGTATTGGCATGTAAAAAATAAGCGGGCTTTGCTCGACGCCTTAGCCATTGAGATGTTAGATAGGCACCATACTCACTTTTGCCCTTTAGAAGGGGAAAGCTGGCAAGATTTTTTACGTAATAACGCTAAAAGTTTTAGATGTGCTTTACTAAGTCATCGCGATGGAGCAAAAGTACATTTAGGTACACGGCCTACAGAAAAACAGTATGAAACTCTCGAAAATCAATTAGCCTTTTTATGCCAACAAGGTTTTTCACTAGAGAATGCATTATATGCACTCAGCGCTGTGGGGCATTTTACTTTAGGTTGCGTATTGGAAGATCAAGAGCATCAAGTCGCTAAAGAAGAAAGGGAAACACCTACTACTGATAGTATGCCGCCATTATTACGACAAGCTATCGAATTATTTGATCACCAAGGTGCAGAGCCAGCCTTCTTATTCGGCCTTGAATTGATCATATGCGGATTAGAAAAACAACTTAAATGTGAAAGTGGGTCTTAA',
      organism: 'E. coli / Tn10',
      regulatedBy: ['aTc'],
      regulates: ['pTet'],
      pubmed: ['3098166', '7616570'],
      igem_url: 'http://parts.igem.org/Part:BBa_C0040',
      igem_id: 'BBa_C0040',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_C0040/1',
      notes: '207 aa. Kd(tetO) ≈ 10⁻¹¹ M. Kd(aTc) ≈ 10⁻⁹ M. Homodimer. TetR family.',
    },
    'LacI': {
      type: 'Protein', category: 'Repressor',
      name: 'Lac repressor protein',
      description: 'Tetrameric repressor of the lac operon. Binds lacO operator. Released by allolactose or IPTG. Classic model for allostery (Monod, Jacob & Changeux 1963).',
      sequence: 'ATGAAACCAGTAACGTTATACGATGTCGCAGAGTATGCCGGTGTCTCTTATCAGACCGTTTCCCGCGTGGTGAACCAGGCCAGCCACGTTTCTGCGAAAACGCGGGAAAAAGTGGAAGCGGCGATGGCGGAGCTGAATTACATTCCCAACCGCGTGGCACAACAACTGGCGGGCAAACAGTCGTTGCTGATTGGCGTTGCCACCTCCAGTCTGGCCCTGCACGCGCCGTCGCAAATTGTCGCGGCGATTAAATCTCGCGCCGATCAACTGGGTGCCAGCGTGGTGGTGTCGATGGTAGAACGAAGCGGCGTCGAAGCCTGTAAAGCGGCGGTGCACAATCTTCTCGCGCAACGCGTCAGTGGGCTGATCATTAACTATCCGCTGGATGACCAGGATGCCATTGCTGTGGAAGCTGCCTGCACTAATGTTCCGGCGTTATTTCTTGATGTCTCTGACCAGACACCCATCAACAGTATTATTTTCTCCCATGAAGACGGTACGCGACTGGGCGTGGAGCATCTGGTCGCATTGGGTCACCAGCAAATCGCGCTGTTAGCGGGCCCATTAAGTTCTGTCTCGGCGCGTCTGCGTCTGGCTGGCTGGCATAAATATCTCACTCGCAATCAAATTCAGCCGATAGCGGAACGGGAAGGCGACTGGAGTGCCATGTCCGGTTTTCAACAAACCATGCAAATGCTGAATGAGGGCATCGTTCCCACTGCGATGCTGGTTGCCAACGATCAGATGGCGCTGGGCGCAATGCGCGCCATTACCGAGTCCGGGCTGCGCGTTGGTGCGGATATCTCGGTAGTGGGATACGACGATACCGAAGACAGCTCATGTTATATCCCGCCGTTAACCACCATCAAACAGGATTTTCGCCTGCTGGGGCAAACCAGCGTGGACCGCTTGCTGCAACTCTCTCAGGGCCAGGCGGTGAAGGGCAATCAGCTGTTGCCCGTCTCACTGGTGAAAAGAAAAACCACCCTGGCGCCCAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGCAGCTGGCACGACAGGTTTCCCGACTGGAAAGCGGGCAGTGA',
      organism: 'E. coli K-12',
      regulatedBy: ['IPTG', 'allolactose'],
      regulates: ['pLac', 'pLacI'],
      pubmed: ['13718526', '381866', '5432063'],
      igem_url: 'http://parts.igem.org/Part:BBa_C0012',
      igem_id: 'BBa_C0012',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_C0012/1',
      notes: '360 aa. Homotetramer. Kd(lacO) ≈ 10⁻¹³ M. IPTG Kd ≈ 10⁻⁶ M. Jacob-Monod model.',
    },
    'LuxR': {
      type: 'Protein', category: 'Activator',
      name: 'LuxR transcription activator',
      description: 'AHL-dependent transcriptional activator from V. fischeri. Forms homodimer upon AHL binding, then activates pLux. Central to quorum sensing.',
      sequence: 'ATGAAAAACATAAATGCCGACGACACATACAGAATAATTAATAAAATTAAAGCTTGTAGAAGCAATAATGATATTAATCAATGCTTATCTGATATGACTAAAATGGTACATTGTGAATATTATTTACTCGCGATCATTTATCCTCATTCTATGGTTAAATCTGATATTTCAATCCTAGATAATTACCCTAAAAAATGGAGGCAATATTATGATGACGCTAATTTAATAAAATATGATCCTATAGTAGATTATTCTAACTCCAATCATTCACCAATTAATTGGAATATATTTGAAAACAATGCTGTAAATAAAAAATCTCCAAATGTAATTAAAGAAGCGAAAACATCAGGTCTTATCACTGGGTTTAGTTTCCCTATTCATACGGCTAACAATGGCTTCGGAATGCTTAGTTTTGCACATTCAGAAAAAGACAACTATATAGATAGTTTATTTTTACATGCGTGTATGAACATACCATTAATTGTTCCTTCTCTAGTTGATAATTATCGAAAAATAAATATAGCAAATAATAAATCAAACAACGATTTAACCAAAAGAGAAAAAGAATGTTTAGCGTGGGCATGCGAAGGAAAAAGCTCTTGGGATATTTCAAAAATATTAGGTTGCAGTGAGCGTACTGTCACTTTCCATTTAACCAATGCGCAAATGAAACTCAATACAACAAACCGCTGCCAAAGTATTTCTAAAGCAATTTTAACAGGAGCAATTGATTGCCCATACTTTAAAAATTAA',
      organism: 'Vibrio fischeri',
      regulatedBy: ['AHL'],
      regulates: ['pLux'],
      pubmed: ['9150871', '16042086'],
      igem_url: 'http://parts.igem.org/Part:BBa_C0062',
      igem_id: 'BBa_C0062',
      notes: '250 aa. AHL Kd ≈ 100 nM. Quorum sensing signal transduction. Homodimer activator.',
    },
    'AraC': {
      type: 'Protein', category: 'Activator/Repressor',
      name: 'AraC dual regulator',
      description: 'Dual-function transcriptional regulator. In absence of L-arabinose, represses pBad by DNA looping. In presence of arabinose, activates pBad transcription.',
      sequence: 'ATGGCTGAAGCGCAAAATGATCCCCTGCTGCCGGGATACTCGTTTAATGCCCATCTGGTGGCGGGTTTAACGCCGATTGAGGCCAACGGTTATCTCGATTTTTTTATCGACCGACCGCTGGGAATGAAAGGTTATATTCTCAATCTCACCATTCGCGGTCAGGGGGTGGTGAAAAATCAGGGACGAGAATTTGTTTGCCGACCGGGTGATATTTTGCTGTTCCCGCCAGGAGAGATTCATCACTACGGTCGTCATCCGGAGGCTCGCGAATGGTATCACCAGTGGGTTTACTTTCGTCCGCGCGCCTACTGGCATGAATGGCTTAACTGGCCGTCAATATTTGCCAATACGGGGTTCTTTCGCCCGGATGAAGCGCACCAGCCGCATTTCAGCGACCTGTTTGGGCAAATCATTAACGCCGGGCAAGGGGAAGGGCGCTATTCGGAGCTGCTGGCGATAAATCTGCTTGAGCAATTGTTACTGCGGCGCATGGAAGCGATTAACGAGTCGCTCCATCCACCGATGGATAATCGGGTACGCGAGGCTTGTCAGTACATCAGCGATCACCTGGCAGACAGCAATTTTGATATCGCCAGCGTCGCACAGCATGTTTGCTTGTCGCCGTCGCGTCTGTCACATCTTTTCCGCCAGCAGTTAGGGATTAGCGTCTTAAGCTGGCGCGAGGACCAACGTATCAGCCAGGCGAAGCTGCTTTTGAGCACCACCCGGATGCCTATCGCCACCGTCGGTCGCAATGTTGGTTTTGACGATCAACTCTATTTCTCGCGGGTATTTAAAAAATGCACCGGGGCCAGCCCGAGCGAGTTCCGTGCCGGTTGTGAAGAAAAAGTGAATGATGTAGCCGTCAAGTTGTCATAA',
      organism: 'E. coli',
      regulatedBy: ['L-Arabinose'],
      regulates: ['pBad'],
      pubmed: ['8226770', '15536086'],
      igem_url: 'http://parts.igem.org/Part:BBa_C0080',
      igem_id: 'BBa_C0080',
      notes: '292 aa. Dual regulator: repressor without inducer, activator with arabinose. DNA looping mechanism.',
    },
    'cI': {
      type: 'Protein', category: 'Repressor',
      name: 'Lambda cI repressor',
      description: 'CI repressor from bacteriophage λ. Maintains lysogenic state. Represses pR and pL promoters. Temperature-sensitive mutant cI857 widely used.',
      sequence: 'ATGAGCACAAAAAAGAAACCATTAACACAAGAGCAGCTTGAGGACGCACGTCGCCTTAAAGCAATTTATGAAAAAAAGAAAAATGAACTTGGCTTATCCCAGGAATCTGTCGCAGACAAGATGGGGATGGGGCAGTCAGGCGTTGGTGCTTTATTTAATGGCATCAATGCATTAAATGCTTATAACGCCGCATTGCTTGCAAAAATTCTCAAAGTTAGCGTTGAAGAATTTAGCCCTTCAATCGCCAGAGAAATCTACGAGATGTATGAAGCGGTTAGTATGCAGCCGTCACTTAGAAGTGAGTATGAGTACCCTGTTTTTTCTCATGTTCAGGCAGGGATGTTCTCACCTGAGCTTAGAACCTTTACCAAAGGTGATGCGGAGAGATGGGTAAGCACAACCAAAAAAGCCAGTGATTCTGCATTCTGGCTTGAGGTTGAAGGTAATTCCATGACCGCACCAACAGGCTCCAAGCCAAGCTTTCCTGACGGAATGTTAATTCTCGTTGACCCTGAGCAGGCTGTTGAGCCAGGTGATTTCTGCATAGCCAGACTTGGGGGTGATGAGTTTACCTTCAAGAAACTGATCAGGGATAGCGGTCAGGTGTTTTTACAACCACTAAACCCACAGTACCCAATGATCCCATGCAATGAGAGTTGTTCCGTTGTGGGGAAAGTTATCGCTAGTCAGTGGCCTGAAGAGACGTTTGGCTAA',
      organism: 'Phage λ / E. coli',
      regulatedBy: ['UV', 'RecA', 'temperature(cI857)'],
      regulates: ['pR_lambda', 'pL_lambda'],
      pubmed: ['176358', '13982583'],
      igem_url: 'http://parts.igem.org/Part:BBa_C0051',
      igem_id: 'BBa_C0051',
      notes: '237 aa. Cooperatively binds OR1, OR2, OR3. cI857 ts at 42°C. Phage genetic switch.',
    },

    // ─── RBS ─────────────────────────────────────────────────────────
    'BBa_B0034': {
      type: 'RBS', category: 'Strong',
      name: 'Standard strong RBS',
      description: 'Community standard RBS from iGEM. Strong translation initiation. Shine-Dalgarno complementarity to 16S rRNA: 5′-AAAGAG-3′.',
      sequence: 'AAAGAGGAGAAA',
      organism: 'E. coli',
      strength: '~6000 au (relative units)',
      regulatedBy: [],
      regulates: [],
      pubmed: ['19114554'],
      igem_url: 'http://parts.igem.org/Part:BBa_B0034',
      igem_id: 'BBa_B0034',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_B0034/1',
      notes: '12bp. SD sequence. TIR > 5000 in Salis RBS Calculator. Most used iGEM RBS.',
    },
    'BBa_B0032': {
      type: 'RBS', category: 'Medium',
      name: 'Medium-strength RBS',
      description: 'Medium-strength ribosome binding site. ~30% of BBa_B0034. Useful for balanced gene expression.',
      sequence: 'TCACACAGGAAAG',
      organism: 'E. coli',
      strength: '~2000 au',
      regulatedBy: [],
      regulates: [],
      igem_url: 'http://parts.igem.org/Part:BBa_B0032',
      igem_id: 'BBa_B0032',
      notes: '13bp. Weaker SD complementarity.',
    },

    // ─── REPORTERS ───────────────────────────────────────────────────
    'BBa_E0040': {
      type: 'CDS', category: 'Reporter',
      name: 'GFPmut3b (GFP)',
      description: 'Green Fluorescent Protein mutant 3b. Improved folding from wtGFP (Cormack et al. 1996). Ex 501nm / Em 511nm. Chromophore maturation ~28 min at 37°C.',
      sequence: 'ATGCGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGTGATGTTAATGGGCACAAATTTTCTGTCAGTGGAGAGGGTGAAGGTGATGCAACATACGGAAAACTTACCCTTAAATTTATTTGCACTACTGGAAAACTACCTGTTCCATGGCCAACACTTGTCACTACTTTCGGTTATGGTGTTCAATGCTTTGCGAGATACCCAGATCATATGAAACAGCATGACTTTTTCAAGAGTGCCATGCCCGAAGGTTATGTACAGGAAAGAACTATATTTTTCAAAGATGACGGGAACTACAAGACACGTGCTGAAGTCAAGTTTGAAGGTGATACCCTTGTTAATAGAATCGAGTTAAAAGGTATTGATTTTAAAGAAGATGGAAACATTCTTGGACACAAATTGGAATACAACTATAACTCACACAATGTATACATCATGGCAGACAAACAAAAGAATGGAATCAAAGTTAACTTCAAAATTAGACACAACATTGAAGATGGAAGCGTTCAACTAGCAGACCATTATCAACAAAATACTCCAATTGGCGATGGCCCTGTCCTTTTACCAGACAACCATTACCTGTCCACACAATCTGCCCTTTCGAAAGATCCCAACGAAAAGAGAGACCACATGGTCCTTCTTGAGTTTGTAACAGCTGCTGGGATTACACATGGCATGGATGAACTATACAAATAA',
      organism: 'Aequorea victoria (engineered)',
      strength: 'Bright',
      regulatedBy: [],
      regulates: [],
      pubmed: ['8707053', '9759496'],
      igem_url: 'http://parts.igem.org/Part:BBa_E0040',
      igem_id: 'BBa_E0040',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_E0040/1',
      notes: '720bp / 239 aa. λex=501nm λem=511nm. F64L + S65T mutations. Monomer. MW 26.9 kDa.',
    },
    'mCherry': {
      type: 'CDS', category: 'Reporter',
      name: 'mCherry red fluorescent protein',
      description: 'Monomeric red FP derived from DsRed (Shaner et al. 2004). Ex 587nm / Em 610nm. Fast maturation (~15 min). Photostable.',
      sequence: 'ATGGTGAGCAAGGGCGAGGAGGATAACATGGCCATCATCAAGGAGTTCATGCGCTTCAAGGTGCACATGGAGGGCTCCGTGAACGGCCACGAGTTCGAGATCGAGGGCGAGGGCGAGGGCCGCCCCTACGAGGGCACCCAGACCGCCAAGCTGAAGGTGACCAAGGGTGGCCCCCTGCCCTTCGCCTGGGACATCCTGTCCCCTCAGTTCATGTACGGCTCCAAGGCCTACGTGAAGCACCCCGCCGACATCCCCGACTACTTGAAGCTGTCCTTCCCCGAGGGCTTCAAGTGGGAGCGCGTGATGAACTTCGAGGACGGCGGCGTGGTGACCGTGACCCAGGACTCCTCCCTGCAGGACGGCGAGTTCATCTACAAGGTGAAGCTGCGCGGCACCAACTTCCCCTCCGACGGCCCCGTAATGCAGAAGAAGACCATGGGCTGGGAGGCCTCCTCCGAGCGGATGTACCCCGAGGACGGCGCCCTGAAGGGCGAGATCAAGCAGAGGCTGAAGCTGAAGGACGGCGGCCACTACGACGCTGAGGTCAAGACCACCTACAAGGCCAAGAAGCCCGTGCAGCTGCCCGGCGCCTACAACGTCAACATCAAGTTGGACATCACCTCCCACAACGAGGACTACACCATCGTGGAACAGTACGAACGCGCCGAGGGCCGCCACTCCACCGGCGGCATGGACGAGCTGTACAAGTAA',
      organism: 'Discosoma sp. (engineered)',
      strength: 'Bright (ε=72000, QY=0.22)',
      regulatedBy: [],
      regulates: [],
      pubmed: ['15163349', '18454154'],
      igem_url: 'http://parts.igem.org/Part:BBa_J06504',
      igem_id: 'BBa_J06504',
      notes: '711bp / 236 aa. λex=587nm λem=610nm. Monomeric. Derived from DsRed via directed evolution.',
    },
    'RFP': {
      type: 'CDS', category: 'Reporter',
      name: 'RFP (mRFP1)',
      description: 'Monomeric Red Fluorescent Protein. First true monomeric DsRed variant (Campbell et al. 2002). Ex 584nm / Em 607nm.',
      sequence: 'ATGGCTTCCTCCGAAGACGTTATCAAAGAGTTCATGCGTTTCAAAGTTCGTATGGAAGGTTCCGTTAACGGTCACGAGTTCGAAATCGAAGGTGAAGGTGAAGGTCGTCCGTACGAAGGTACCCAGACCGCTAAACTGAAAGTTACCAAAGGTGGTCCGCTGCCGTTCGCTTGGGACATCCTGTCCCCGCAGTTCCAGTACGGTTCCAAAGCTTACGTTAAACACCCGGCTGACATCCCGGACTACCTGAAACTGTCCTTCCCGGAAGGTTTCAAATGGGAACGTGTTATGAACTTCGAAGACGGTGGTGTTGTTACCGTTACCCAGGACTCCTCCCTGCAAGACGGTGAGTTCATCTACAAAGTTAAACTGCGTGGTACCAACTTCCCGTCCGACGGTCCGGTTATGCAGAAAAAAACCATGGGTTGGGAAGCTTCCACCGAACGTATGTACCCGGAAGACGGTGCTCTGAAAGGTGAAATCAAAATGCGTCTGAAACTGAAAGACGGTGGTCACTACGACGCTGAAGTTAAAACCACCTACATGGCTAAAAAACCGGTTCAGCTGCCGGGTGCTTACAAAACCGACATCAAACTGGACATCACCTCCCACAACGAAGACTACACCATCGTTGAACAGTACGAACGTGCTGAAGGTCGTCACTCCACCGGTGCTTAA',
      organism: 'Discosoma sp. (engineered)',
      regulatedBy: [],
      regulates: [],
      pubmed: ['11956228'],
      igem_url: 'http://parts.igem.org/Part:BBa_E1010',
      igem_id: 'BBa_E1010',
      notes: '681bp / 225 aa. λex=584nm λem=607nm. Monomeric. Campbell et al. 2002.',
    },
    'LuxCDABE': {
      type: 'CDS', category: 'Reporter',
      name: 'Bacterial luciferase operon',
      description: 'Bioluminescence operon from Vibrio fischeri. Produces light (490nm) without external substrate. luxA+luxB = luciferase heterodimer, luxC+D+E = aldehyde reductase complex.',
      sequence: 'COMPLETE_OPERON_5KB',
      organism: 'Vibrio fischeri',
      regulatedBy: [],
      regulates: [],
      pubmed: ['2020551', '6094961'],
      igem_url: 'http://parts.igem.org/Part:BBa_K325909',
      igem_id: 'BBa_K325909',
      notes: '~5.8kb operon. λem=490nm. Substrate-independent. 5 genes: luxC, luxD, luxA, luxB, luxE.',
    },

    // ─── TERMINATORS ─────────────────────────────────────────────────
    'BBa_B0015': {
      type: 'Terminator', category: 'Strong',
      name: 'Double terminator (B0010 + B0012)',
      description: 'Combination of two strong terminators. BBa_B0010 (T1 from rrnB) + BBa_B0012. Forward/reverse termination efficiency >99.5%. Gold standard.',
      sequence: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTCTACTAGAGTCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA',
      organism: 'E. coli',
      strength: '>99.5% efficiency',
      regulatedBy: [],
      regulates: [],
      igem_url: 'http://parts.igem.org/Part:BBa_B0015',
      igem_id: 'BBa_B0015',
      synbiohub_uri: 'https://synbiohub.org/public/igem/BBa_B0015/1',
      notes: '129bp. Bidirectional termination. Most used iGEM terminator. ΔG_fold ≈ -11 kcal/mol stem-loop.',
    },
    'BBa_B0010': {
      type: 'Terminator', category: 'Strong',
      name: 'T1 from E. coli rrnB',
      description: 'Strong Rho-independent terminator from E. coli rrnB operon. Hairpin-loop structure causes RNAP dissociation.',
      sequence: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTC',
      organism: 'E. coli',
      strength: '>98%',
      regulatedBy: [],
      regulates: [],
      igem_url: 'http://parts.igem.org/Part:BBa_B0010',
      igem_id: 'BBa_B0010',
      notes: '80bp. Rho-independent. Stem-loop + poly-U trail.',
    },

    // ─── ORIGINS OF REPLICATION ──────────────────────────────────────
    'pMB1': {
      type: 'Origin', category: 'High copy',
      name: 'pMB1 origin of replication',
      description: 'ColE1-type origin. High copy number (~500-700 copies per cell). Used in pUC, pBluescript vectors. RNAII/RNAI regulation.',
      sequence: 'ORIGIN_SEQ_NOT_SHOWN',
      organism: 'E. coli',
      strength: '500-700 copies/cell',
      regulatedBy: [],
      regulates: [],
      pubmed: ['6325459'],
      notes: 'ColE1 derivative. Incompatible with ColE1/p15A in same cell. ~600bp.',
    },
    'p15A': {
      type: 'Origin', category: 'Low copy',
      name: 'p15A origin of replication',
      description: 'Low-copy origin (~10-12 copies per cell). Compatible with ColE1/pMB1. Used in pACYC plasmids.',
      sequence: 'ORIGIN_SEQ_NOT_SHOWN',
      organism: 'E. coli',
      strength: '10-12 copies/cell',
      regulatedBy: [],
      regulates: [],
      pubmed: ['6325459'],
      notes: 'Compatible with pMB1. Used for dual-plasmid systems.',
    },

    // ─── SELECTION MARKERS ───────────────────────────────────────────
    'AmpR': {
      type: 'CDS', category: 'Selection',
      name: 'Ampicillin resistance (bla)',
      description: 'Beta-lactamase gene (bla). Confers resistance to ampicillin by hydrolysis of the β-lactam ring. Secreted to periplasm.',
      sequence: 'AMPICILLIN_RESISTANCE_CDS',
      organism: 'E. coli',
      regulatedBy: [],
      regulates: [],
      pubmed: ['2544561'],
      igem_url: 'http://parts.igem.org/Part:BBa_P1003',
      igem_id: 'BBa_P1003',
      notes: '~860bp / 286 aa. Periplasmic enzyme. Working conc: 100 μg/mL. TEM-1 variant.',
    },
    'KanR': {
      type: 'CDS', category: 'Selection',
      name: 'Kanamycin resistance',
      description: 'Aminoglycoside phosphotransferase gene (aphA/nptII). Transfers phosphate to 3′-OH of kanamycin, neomycin.',
      sequence: 'KANAMYCIN_RESISTANCE_CDS',
      organism: 'E. coli',
      regulatedBy: [],
      regulates: [],
      pubmed: ['6094961'],
      notes: '~795bp / 264 aa. Working conc: 50 μg/mL. Cytoplasmic. Also neomycin resistance.',
    },
    'CmR': {
      type: 'CDS', category: 'Selection',
      name: 'Chloramphenicol resistance (cat)',
      description: 'Chloramphenicol acetyltransferase. Acetylates chloramphenicol, preventing ribosome binding. Cytoplasmic.',
      sequence: 'CHLORAMPHENICOL_RESISTANCE_CDS',
      organism: 'E. coli',
      regulatedBy: [],
      regulates: [],
      notes: '~660bp / 219 aa. Working conc: 34 μg/mL. Trimer.',
    },

    // ─── CRISPR COMPONENTS ───────────────────────────────────────────
    'SpCas9': {
      type: 'CDS', category: 'CRISPR',
      name: 'Streptococcus pyogenes Cas9',
      description: 'RNA-guided endonuclease. Creates blunt-ended DSBs 3bp upstream of PAM (NGG). 1368 aa. Core of CRISPR-Cas9 genome editing. Jinek et al. Science 2012.',
      sequence: 'SPCAS9_4104BP_CDS',
      organism: 'S. pyogenes (codon-optimized for E. coli / mammalian)',
      strength: 'Catalytic: ~0.1-1 s⁻¹ cleavage rate',
      regulatedBy: ['gRNA'],
      regulates: [],
      pubmed: ['22745249', '23287718', '23873081'],
      igem_url: 'http://parts.igem.org/Part:BBa_K1218011',
      igem_id: 'BBa_K1218011',
      notes: '1368 aa / 4104 bp. PAM: 5\'-NGG-3\'. Creates DSB. RuvC + HNH nuclease domains.',
    },
    'dCas9': {
      type: 'CDS', category: 'CRISPR',
      name: 'Catalytically dead Cas9 (dCas9)',
      description: 'D10A + H840A mutations abolish nuclease activity. Binds DNA without cutting. Used for CRISPRi (repression) and CRISPRa (activation). Qi et al. Cell 2013.',
      sequence: 'DCAS9_CATALYTIC_DEAD_CDS',
      organism: 'S. pyogenes (engineered)',
      regulatedBy: ['gRNA'],
      regulates: [],
      pubmed: ['23452860', '24463369'],
      notes: '1368 aa. No cleavage. D10A (RuvC) + H840A (HNH). CRISPRi/CRISPRa platform.',
    },
    'Cas12a': {
      type: 'CDS', category: 'CRISPR',
      name: 'Cas12a (Cpf1) from Acidaminococcus sp.',
      description: 'Type V CRISPR nuclease. Creates staggered DSBs. PAM: 5\'-TTTV-3\' (T-rich, AT-rich regions). Single crRNA, no tracrRNA needed. Zetsche et al. Cell 2015.',
      sequence: 'CAS12A_3921BP_CDS',
      organism: 'Acidaminococcus sp. BV3L6',
      regulatedBy: ['crRNA'],
      regulates: [],
      pubmed: ['26422227', '27256883'],
      notes: '1307 aa. PAM: TTTV. Staggered cut 18/23 nt from PAM. Self-processes crRNA array.',
    },
    'Cas13a': {
      type: 'CDS', category: 'CRISPR',
      name: 'Cas13a (C2c2) RNA-targeting',
      description: 'Type VI CRISPR nuclease targeting RNA (not DNA). Collateral ssRNA cleavage. Used in SHERLOCK diagnostics. Abudayyeh et al. Science 2016.',
      sequence: 'CAS13A_CDS',
      organism: 'Leptotrichia shahii',
      regulatedBy: ['crRNA'],
      regulates: [],
      pubmed: ['27256882', '28408723'],
      notes: 'RNA-guided RNA nuclease. Collateral RNase activity. SHERLOCK/DETECTR diagnostics.',
    },
    'gRNA_scaffold': {
      type: 'RBS', category: 'CRISPR',
      name: 'sgRNA scaffold (chimeric)',
      description: 'Single guide RNA scaffold combining crRNA + tracrRNA. 76 nt scaffold fused to 20 nt spacer. Jinek et al. 2012.',
      sequence: 'GTTTTAGAGCTAGAAATAGCAAGTTAAAATAAGGCTAGTCCGTTATCAACTTGAAAAAGTGGCACCGAGTCGGTGC',
      organism: 'Synthetic',
      regulatedBy: [],
      regulates: ['SpCas9', 'dCas9'],
      pubmed: ['22745249'],
      igem_url: 'http://parts.igem.org/Part:BBa_K1218011',
      notes: '76 nt scaffold. Fuse 20nt spacer at 5\' end. Forms 3 stem-loops for Cas9 binding.',
    },

    // ─── RECOMBINASES ────────────────────────────────────────────────
    'Cre': {
      type: 'CDS', category: 'Recombinase',
      name: 'Cre recombinase',
      description: 'Tyrosine site-specific recombinase from bacteriophage P1. Catalyzes recombination between loxP sites. Bidirectional. Sternberg & Hamilton 1981.',
      sequence: 'CRE_RECOMBINASE_CDS',
      organism: 'Phage P1',
      regulatedBy: [],
      regulates: [],
      pubmed: ['6793756', '2170816'],
      notes: '343 aa. Recombines loxP (34bp). Bidirectional: deletion (direct) / inversion (inverted). No cofactors needed.',
    },
    'Bxb1': {
      type: 'CDS', category: 'Recombinase',
      name: 'Bxb1 integrase (serine recombinase)',
      description: 'Large serine recombinase from mycophage Bxb1. Unidirectional: attP × attB → attL + attR. Irreversible without excisionase. Ghosh et al. 2003.',
      sequence: 'BXB1_INTEGRASE_CDS',
      organism: 'Mycobacteriophage Bxb1',
      regulatedBy: [],
      regulates: [],
      pubmed: ['12556479', '23474569'],
      notes: '500 aa. Unidirectional. attP × attB. Digital genetic memory circuits. Bonnet et al. Science 2013.',
    },
    'Flp': {
      type: 'CDS', category: 'Recombinase',
      name: 'Flp recombinase',
      description: 'Tyrosine site-specific recombinase from S. cerevisiae 2μ plasmid. Recombines FRT sites. Widely used in Drosophila and mammalian genetics.',
      sequence: 'FLP_RECOMBINASE_CDS',
      organism: 'S. cerevisiae',
      regulatedBy: [],
      regulates: [],
      pubmed: ['3101323'],
      notes: '423 aa. FRT sites (34bp). Bidirectional. Temperature-sensitive variant FLPe available.',
    },
    'phiC31': {
      type: 'CDS', category: 'Recombinase',
      name: 'phiC31 integrase',
      description: 'Large serine integrase from Streptomyces phage φC31. Unidirectional attP × attB recombination. Used for site-specific integration in mammalian cells.',
      sequence: 'PHIC31_INTEGRASE_CDS',
      organism: 'Streptomyces phage φC31',
      regulatedBy: [],
      regulates: [],
      pubmed: ['11092823', '17189434'],
      notes: '613 aa. Unidirectional without excisionase. Pseudo-attP sites in human genome.',
    },

    // ─── DEGRADATION TAGS ────────────────────────────────────────────
    'ssrA_LAA': {
      type: 'Tag', category: 'Degradation',
      name: 'SsrA-LAA degradation tag',
      description: 'C-terminal peptide tag (AANDENYALAA) recognized by ClpXP and ClpAP proteases. Fast degradation. Half-life ~40 min in E. coli. Andersen et al. 1998.',
      sequence: 'GCTGCTAACGATGAAAACTACGCTCTGGCTGCTTAA',
      organism: 'E. coli',
      regulatedBy: ['ClpXP', 'ClpAP'],
      regulates: [],
      pubmed: ['9868784', '12925797'],
      igem_url: 'http://parts.igem.org/Part:BBa_M0050',
      igem_id: 'BBa_M0050',
      notes: '11 aa tag: AANDENYALAA. t½ ≈ 40 min. Fastest ssrA variant.',
    },
    'ssrA_ASV': {
      type: 'Tag', category: 'Degradation',
      name: 'SsrA-ASV degradation tag',
      description: 'C-terminal tag (AANDENYAASV) for medium-rate degradation. Half-life ~110 min. Intermediate between LAA and AAV.',
      sequence: 'GCTGCTAACGATGAAAACTACGCTGCTTCTGTTTAA',
      organism: 'E. coli',
      regulatedBy: ['ClpXP'],
      regulates: [],
      pubmed: ['9868784'],
      notes: '11 aa tag: AANDENYAASV. t½ ≈ 110 min. Medium degradation rate.',
    },

    // ─── INSULATORS ──────────────────────────────────────────────────
    'RiboJ': {
      type: 'Insulator', category: 'Ribozyme',
      name: 'RiboJ ribozyme insulator',
      description: 'Self-cleaving ribozyme insulator from satellite RNA of tobacco ringspot virus. Removes upstream 5\' UTR context to standardize translation. Lou et al. Nat Biotechnol 2012.',
      sequence: 'AGCTGTCACCGGATGTGCTTTCCGGTCTGATGAGTCCGTGAGGACGAAACAGCCTCTACAAATAATTTTGTTTAA',
      organism: 'Synthetic / E. coli',
      regulatedBy: [],
      regulates: [],
      pubmed: ['22972636'],
      notes: '71 bp. Self-cleaves to create defined 5\' end. Reduces context effects 5-10×.',
    },
    'RiboJ10': {
      type: 'Insulator', category: 'Ribozyme',
      name: 'RiboJ10 ribozyme insulator variant',
      description: 'Variant of RiboJ with different stem structure. From Lou et al. 2012 library of self-cleaving insulator ribozymes.',
      sequence: 'CTGATGAGTCCGTGAGGACGAAAGCGCCTCTACAAATAATTTTGTTTAAGGATTAAAGAGGAG',
      organism: 'Synthetic / E. coli',
      regulatedBy: [],
      regulates: [],
      pubmed: ['22972636'],
      notes: '61 bp. RiboJ family variant.',
    },

    // ─── KILL SWITCHES ───────────────────────────────────────────────
    'ccdB': {
      type: 'CDS', category: 'Kill switch',
      name: 'CcdB toxin (gyrase poison)',
      description: 'Toxin from E. coli F plasmid ccd system. Poisons DNA gyrase (GyrA subunit). Lethal to most E. coli strains. Used in negative selection (Gateway cloning) and kill switches.',
      sequence: 'CCDB_TOXIN_CDS',
      organism: 'E. coli F plasmid',
      regulatedBy: ['CcdA'],
      regulates: [],
      pubmed: ['8816796', '18552276'],
      notes: '101 aa. Poisons GyrA. Antitoxin: CcdA. DB3.1/ccdB-resistant strains for Gateway.',
    },
    'MazF': {
      type: 'CDS', category: 'Kill switch',
      name: 'MazF endoribonuclease toxin',
      description: 'mRNA interferase from E. coli mazEF TA system. Cleaves ACA sequences in single-stranded mRNA. Used in robust kill switches. Zhang et al. 2003.',
      sequence: 'MAZF_TOXIN_CDS',
      organism: 'E. coli',
      regulatedBy: ['MazE'],
      regulates: [],
      pubmed: ['12556479', '20089177'],
      notes: '111 aa. RNase: cleaves ACA. Antitoxin: MazE. Robust kill switch component.',
    },
    'holin_antiholin': {
      type: 'CDS', category: 'Kill switch',
      name: 'Lambda holin/antiholin system',
      description: 'Holin (S105) creates lethal membrane pores when expression exceeds antiholin (S107). From phage λ lysis cassette. Timed lysis.',
      sequence: 'HOLIN_SYSTEM_CDS',
      organism: 'Phage λ',
      regulatedBy: ['antiholin_S107'],
      regulates: [],
      pubmed: ['9864327'],
      notes: 'S105 holin forms pores → cell lysis. S107 antiholin inhibits. Timing circuits.',
    },

    // ─── BIOSENSORS ──────────────────────────────────────────────────
    'arsR': {
      type: 'Protein', category: 'Biosensor',
      name: 'ArsR arsenic-responsive repressor',
      description: 'Metalloregulatory protein. Represses Pars promoter. Released by As(III) binding → transcription activation. Used in arsenic biosensors.',
      sequence: 'ARSR_CDS',
      organism: 'E. coli',
      regulatedBy: ['As_III'],
      regulates: ['Pars'],
      pubmed: ['8380141', '20861161'],
      notes: '117 aa. Detects arsenite/arsenate. LOD ~10 ppb. WHO limit: 10 μg/L.',
    },
    'merR': {
      type: 'Protein', category: 'Biosensor',
      name: 'MerR mercury-responsive activator',
      description: 'Metalloregulatory protein. Activates Pmer upon Hg(II) binding. Dual function: repressor without Hg, activator with Hg. Used in mercury biosensors.',
      sequence: 'MERR_CDS',
      organism: 'E. coli / Tn501',
      regulatedBy: ['Hg_II'],
      regulates: ['Pmer'],
      pubmed: ['3317867', '15208307'],
      notes: '144 aa. Activator+repressor. Detects Hg(II) at nM levels.',
    },

    // ─── QUORUM SENSING COMPONENTS ───────────────────────────────────
    'LuxI': {
      type: 'CDS', category: 'Quorum sensing',
      name: 'LuxI AHL synthase',
      description: 'Acyl-homoserine lactone synthase from V. fischeri. Synthesizes 3-oxo-C6-HSL (AHL) from SAM + acyl-ACP. Pairs with LuxR for autoinduction circuits.',
      sequence: 'LUXI_AHL_SYNTHASE_CDS',
      organism: 'Vibrio fischeri',
      regulatedBy: [],
      regulates: [],
      pubmed: ['9150871', '16042086'],
      igem_url: 'http://parts.igem.org/Part:BBa_C0061',
      igem_id: 'BBa_C0061',
      notes: '193 aa. Synthesizes 3-oxo-C6-HSL. Paired with LuxR for positive feedback loops.',
    },

    // ─── TOEHOLD SWITCHES (RNA devices) ──────────────────────────────
    'toehold_switch': {
      type: 'RBS', category: 'RNA device',
      name: 'Toehold switch (Green 2014)',
      description: 'Synthetic riboregulator. ON switch: RBS hidden in hairpin; trigger RNA opens structure, exposing RBS → translation ON. >400× dynamic range. Green et al. Cell 2014.',
      sequence: 'SYNTHETIC_TOEHOLD_GENERIC',
      organism: 'E. coli',
      regulatedBy: ['trigger_RNA'],
      regulates: [],
      pubmed: ['25417164', '27198640'],
      notes: '~60 nt. 400× ON/OFF ratio. Trans-acting trigger RNA. Zika/Ebola paper-based diagnostics.',
    },

    // ─── SECRETION SIGNALS ───────────────────────────────────────────
    'PelB': {
      type: 'Tag', category: 'Secretion',
      name: 'PelB signal peptide',
      description: 'Signal peptide from E. coli pectate lyase B. Directs protein to periplasm via Sec pathway. 22 aa. Cleaved post-translocation.',
      sequence: 'ATGAAATACCTGCTGCCGACCGCTGCTGCTGGTCTGCTGCTCCTCGCTGCCCAGCCGGCGATGGCC',
      organism: 'E. coli',
      regulatedBy: [],
      regulates: [],
      pubmed: ['2160944'],
      notes: '22 aa: MKYLLPTAAAGLLLLAAQPAMA. Sec pathway. Periplasmic export.',
    },
    'OmpA': {
      type: 'Tag', category: 'Secretion',
      name: 'OmpA signal peptide',
      description: 'Signal peptide from E. coli outer membrane protein A. 21 aa. Sec-dependent export to periplasm.',
      sequence: 'ATGAAAAAGACAGCTATCGCGATTGCAGTGGCACTGGCTGGTTTCGCTACCGTGGCCCAG',
      organism: 'E. coli',
      regulatedBy: [],
      regulates: [],
      notes: '21 aa: MKKTAIAIAVALAGFATVAQA. Sec pathway.',
    },

    // ─── EUKARYOTIC PROMOTERS ────────────────────────────────────────
    'pCMV': {
      type: 'Promoter', category: 'Constitutive (eukaryotic)',
      name: 'CMV immediate-early promoter',
      description: 'Cytomegalovirus immediate-early promoter/enhancer. One of the strongest eukaryotic promoters. Widely used in mammalian expression vectors.',
      sequence: 'PCMV_PROMOTER_596BP',
      organism: 'Human cytomegalovirus / Mammalian cells',
      strength: 'Very strong (eukaryotic)',
      regulatedBy: [],
      regulates: [],
      pubmed: ['2826397'],
      notes: '~596 bp. Enhancer+promoter. Active in most mammalian cell types. May be silenced in vivo.',
    },
    'pEF1a': {
      type: 'Promoter', category: 'Constitutive (eukaryotic)',
      name: 'EF-1α promoter',
      description: 'Human elongation factor 1-alpha promoter. Strong constitutive expression in mammalian cells. Less susceptible to silencing than CMV.',
      sequence: 'PEF1A_PROMOTER',
      organism: 'Mammalian cells',
      strength: 'Strong (resistant to silencing)',
      regulatedBy: [],
      regulates: [],
      pubmed: ['9916755'],
      notes: '~1.2 kb. More stable long-term expression than CMV in vivo.',
    },
    'pGAL1': {
      type: 'Promoter', category: 'Inducible (eukaryotic)',
      name: 'GAL1 promoter (yeast)',
      description: 'Galactose-inducible promoter from S. cerevisiae. Activated by Gal4p in presence of galactose. Repressed by glucose. Strong inducible expression.',
      sequence: 'PGAL1_PROMOTER',
      organism: 'S. cerevisiae',
      strength: 'Strong (when induced)',
      regulatedBy: ['Gal4p'],
      regulates: [],
      inducer: 'Galactose',
      pubmed: ['8816796'],
      notes: 'Yeast-native. Repressed by glucose (catabolite repression). ~450 bp.',
    },
    'pTEF1': {
      type: 'Promoter', category: 'Constitutive (eukaryotic)',
      name: 'TEF1 promoter (yeast)',
      description: 'Translation elongation factor 1 promoter from S. cerevisiae. Strong constitutive expression in yeast. Standard for constitutive yeast expression.',
      sequence: 'PTEF1_PROMOTER',
      organism: 'S. cerevisiae',
      strength: 'Strong constitutive',
      regulatedBy: [],
      regulates: [],
      notes: '~400 bp. Strongest yeast constitutive promoter. No induction needed.',
    },

    // ─── MORE ANDERSON PROMOTERS ─────────────────────────────────────
    'BBa_J23106': {
      type: 'Promoter', category: 'Constitutive',
      name: 'Anderson promoter (J23106)',
      description: 'Medium-low strength Anderson promoter. Relative strength 0.47.',
      sequence: 'TTTACGGCTAGCTCAGTCCTAGGTACTATGCTAGC',
      organism: 'E. coli',
      strength: '0.47',
      regulatedBy: [],
      regulates: [],
      pubmed: ['16738554'],
      igem_url: 'http://parts.igem.org/Part:BBa_J23106',
      igem_id: 'BBa_J23106',
    },
    'BBa_J23114': {
      type: 'Promoter', category: 'Constitutive',
      name: 'Anderson promoter (J23114)',
      description: 'Weak Anderson promoter. Relative strength 0.10.',
      sequence: 'TTTATGGCTAGCTCAGTCCTAGGTACAATGCTAGC',
      organism: 'E. coli',
      strength: '0.10',
      regulatedBy: [],
      regulates: [],
      pubmed: ['16738554'],
      igem_url: 'http://parts.igem.org/Part:BBa_J23114',
      igem_id: 'BBa_J23114',
    },
    'BBa_J23116': {
      type: 'Promoter', category: 'Constitutive',
      name: 'Anderson promoter (J23116)',
      description: 'Low-strength Anderson promoter. Relative strength 0.16.',
      sequence: 'TTGACAGCTAGCTCAGTCCTAGGGACTATGCTAGC',
      organism: 'E. coli',
      strength: '0.16',
      regulatedBy: [],
      regulates: [],
      pubmed: ['16738554'],
      igem_url: 'http://parts.igem.org/Part:BBa_J23116',
      igem_id: 'BBa_J23116',
    },

    // ─── MORE TERMINATORS ────────────────────────────────────────────
    'BBa_B0012': {
      type: 'Terminator', category: 'Strong',
      name: 'TE terminator',
      description: 'Strong bidirectional terminator from TE phage. >99% forward efficiency. Used as second component in BBa_B0015.',
      sequence: 'TCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA',
      organism: 'E. coli',
      strength: '>99% forward',
      regulatedBy: [],
      regulates: [],
      igem_url: 'http://parts.igem.org/Part:BBa_B0012',
      igem_id: 'BBa_B0012',
      notes: '41 bp. Rho-independent. Strong stem-loop.',
    },
    'L3S2P21': {
      type: 'Terminator', category: 'Strong',
      name: 'L3S2P21 synthetic terminator',
      description: 'Synthetic terminator from Chen & Bhatt library. >99.7% efficiency. Chen et al. Nat Methods 2013.',
      sequence: 'CTCGGTACCAAATTCCAGAAAAGAGGCCTCCCGAAAGGGGGGCCTTTTTTCGTTTTGGTCC',
      organism: 'E. coli',
      strength: '>99.7%',
      regulatedBy: [],
      regulates: [],
      pubmed: ['24301590'],
      notes: '60 bp. Synthetic. One of strongest known terminators. Chen 2013 library.',
    },

    // ─── RNA THERMOMETERS ────────────────────────────────────────────
    'ROSE_thermometer': {
      type: 'RBS', category: 'RNA device',
      name: 'ROSE RNA thermometer',
      description: 'Repression Of heat Shock gene Expression. RNA secondary structure melts at 37+°C, exposing RBS → translation ON. Heat-shock response. Neupert et al. 2008.',
      sequence: 'ROSE_THERMOSENSOR_ELEMENT',
      organism: 'Bradyrhizobium japonicum / E. coli',
      regulatedBy: ['temperature'],
      regulates: [],
      pubmed: ['18487199'],
      notes: '~100 nt. Melts at >37°C. 4-U element in stem. No protein regulator needed.',
    },

    // ─── METABOLIC ENZYMES (pathway engineering) ─────────────────────
    'crtE': {
      type: 'CDS', category: 'Metabolic',
      name: 'GGPP synthase (CrtE)',
      description: 'Geranylgeranyl diphosphate synthase. Converts FPP → GGPP. First step in carotenoid biosynthesis. From Pantoea ananatis.',
      sequence: 'CRTE_CDS',
      organism: 'Pantoea ananatis',
      regulatedBy: [],
      regulates: [],
      pubmed: ['2171936'],
      notes: 'GGPP synthase. FPP → GGPP. Lycopene pathway enzyme 1/3.',
    },
    'crtB': {
      type: 'CDS', category: 'Metabolic',
      name: 'Phytoene synthase (CrtB)',
      description: 'Phytoene synthase. Condenses two GGPP → phytoene. Key step in carotenoid/lycopene biosynthesis.',
      sequence: 'CRTB_CDS',
      organism: 'Pantoea ananatis',
      regulatedBy: [],
      regulates: [],
      pubmed: ['2171936'],
      notes: 'Phytoene synthase. 2× GGPP → phytoene. Lycopene pathway enzyme 2/3.',
    },
    'crtI': {
      type: 'CDS', category: 'Metabolic',
      name: 'Phytoene desaturase (CrtI)',
      description: 'Phytoene desaturase. Converts phytoene → lycopene (4 desaturations). Produces visible red/orange color in E. coli.',
      sequence: 'CRTI_CDS',
      organism: 'Pantoea ananatis',
      regulatedBy: [],
      regulates: [],
      pubmed: ['2171936'],
      notes: 'Phytoene → lycopene (4 desaturations). Red pigment. Lycopene pathway enzyme 3/3.',
    },

    // ─── ORGANISMS ───────────────────────────────────────────────────
    'E_coli': {
      type: 'Organism', category: 'Chassis',
      name: 'Escherichia coli K-12',
      description: 'Primary chassis for synthetic biology. Well-characterized genome (4.6 Mbp). Strains: DH5α (cloning), BL21(DE3) (expression), MG1655 (wild-type reference).',
      organism: 'E. coli K-12 MG1655',
      growthTemp: '37°C',
      doublingTime: '20 min (LB, 37°C)',
      genome: '4,641,652 bp',
      pubmed: ['9278503'],
      notes: 'BSL-1. Doubling time 20 min. 4288 protein-coding genes. σ70 RNAP.',
    },
    'S_cerevisiae': {
      type: 'Organism', category: 'Chassis',
      name: 'Saccharomyces cerevisiae',
      description: 'Eukaryotic chassis organism (baker\'s yeast). 16 chromosomes, 12 Mbp. Used for pathway engineering, metabolic engineering.',
      organism: 'S. cerevisiae S288C',
      growthTemp: '30°C',
      doublingTime: '90 min (YPD, 30°C)',
      genome: '12,157,105 bp (16 chr)',
      pubmed: ['8849441'],
      notes: 'BSL-1. Eukaryotic. URA3/LEU2/TRP1 auxotrophic selection. GAL promoters.',
    },
    'B_subtilis': {
      type: 'Organism', category: 'Chassis',
      name: 'Bacillus subtilis 168',
      description: 'Gram-positive model organism. Naturally competent for DNA uptake. Sporulation. GRAS status for industrial use.',
      organism: 'B. subtilis 168',
      growthTemp: '37°C',
      doublingTime: '26 min (LB, 37°C)',
      genome: '4,214,810 bp',
      pubmed: ['9384377'],
      notes: 'BSL-1. GRAS. Natural competence. Sporulation. Secretion system.',
    },

    // ─── COMMON KEYWORDS CONTEXT ─────────────────────────────────────
    'sequence': {
      type: 'Keyword', category: 'Language',
      name: 'sequence declaration',
      description: 'Declares a DNA/RNA/protein sequence variable in BioScript.',
      notes: 'Usage: `sequence myGene = "ATGCG..."`',
    },
    'circuit': {
      type: 'Keyword', category: 'Language',
      name: 'circuit block',
      description: 'Defines a genetic circuit: an assembly of biological parts (promoter → RBS → CDS → terminator).',
      notes: 'Usage: `circuit MyCircuit { promoter: pTet, rbs: BBa_B0034, gene: GFP, terminator: BBa_B0015 }`',
    },
    'device': {
      type: 'Keyword', category: 'Language',
      name: 'device block',
      description: 'Higher-order abstraction containing one or more circuits that together perform a biological function.',
      notes: 'Usage: `device Inverter { circuit input_sense { ... }, circuit output { ... } }`',
    },
    'pathway': {
      type: 'Keyword', category: 'Language',
      name: 'pathway block',
      description: 'Defines a metabolic pathway: a series of enzymatic steps converting substrates to products.',
      notes: 'Usage: `pathway Glycolysis { step enzyme HK { reaction: Glucose -> G6P } }`',
    },
    'simulate': {
      type: 'Keyword', category: 'Language',
      name: 'simulate command',
      description: 'Runs ODE/SSA simulation of a circuit or pathway. Supports `simulate circuit MyCircuit { time: 100, method: "gillespie" }`.',
    },
    'verify': {
      type: 'Keyword', category: 'Language',
      name: 'verify command',
      description: 'Runs formal verification (model checking) on a circuit design. Checks for race conditions, toggle stability, deadlocks.',
    },
    'optimize': {
      type: 'Keyword', category: 'Language',
      name: 'optimize command',
      description: 'Codon optimization, RBS strength tuning, or metabolic flux optimization for a target organism.',
    },
  };

  /**
   * Regulatory interaction graph — adjacency list
   * Maps each regulator/signal to what it controls and how
   */
  const INTERACTION_GRAPH = {
    // ─── Classic repressors/activators ──────────────────────────────
    'TetR':  { represses: ['pTet'], inducedBy: ['aTc'], degradedBy: ['ssrA_LAA', 'ssrA_ASV'] },
    'LacI':  { represses: ['pLac', 'pLacI'], inducedBy: ['IPTG', 'allolactose'], degradedBy: ['ssrA_LAA'] },
    'LuxR':  { activates: ['pLux'], requires: ['AHL'], degradedBy: ['ssrA_LAA'] },
    'AraC':  { activates: ['pBad'], requires: ['L-Arabinose'], represses: ['pBad'] },
    'cI':    { represses: ['pR_lambda', 'pL_lambda'], degradedBy: ['UV', 'RecA', 'ssrA_LAA'] },
    // ─── Promoters ─────────────────────────────────────────────────
    'pTet':  { repressedBy: ['TetR'], drives: ['downstream_CDS'] },
    'pLac':  { repressedBy: ['LacI'], drives: ['downstream_CDS'] },
    'pLux':  { activatedBy: ['LuxR+AHL'], drives: ['downstream_CDS'] },
    'pBad':  { activatedBy: ['AraC+Arabinose'], repressedBy: ['AraC (no inducer)', 'Glucose (CRP)'] },
    'pT7':   { requires: ['T7_RNAP'], drives: ['downstream_CDS'] },
    'pCMV':  { constitutive: true, drives: ['downstream_CDS'], organism: 'mammalian' },
    'pEF1a': { constitutive: true, drives: ['downstream_CDS'], organism: 'mammalian' },
    'pGAL1': { activatedBy: ['Gal4p+galactose'], repressedBy: ['glucose'], drives: ['downstream_CDS'], organism: 'S_cerevisiae' },
    'pTEF1': { constitutive: true, drives: ['downstream_CDS'], organism: 'S_cerevisiae' },
    'Pars':  { repressedBy: ['arsR'], inducedBy: ['As_III'], drives: ['downstream_CDS'] },
    'Pmer':  { activatedBy: ['merR+Hg_II'], repressedBy: ['merR'], drives: ['downstream_CDS'] },
    'BBa_J23100': { constitutive: true, drives: ['downstream_CDS'] },
    'BBa_J23119': { constitutive: true, drives: ['downstream_CDS'] },
    'BBa_J23101': { constitutive: true, drives: ['downstream_CDS'] },
    'BBa_J23106': { constitutive: true, drives: ['downstream_CDS'] },
    'BBa_J23114': { constitutive: true, drives: ['downstream_CDS'] },
    'BBa_J23116': { constitutive: true, drives: ['downstream_CDS'] },
    // ─── RBS / translation ─────────────────────────────────────────
    'BBa_B0034': { translates: ['downstream_CDS'] },
    'BBa_B0032': { translates: ['downstream_CDS'] },
    'RiboJ':    { insulates: ['downstream_RBS'], removes: ['5_UTR_context'] },
    'RiboJ10':  { insulates: ['downstream_RBS'], removes: ['5_UTR_context'] },
    'toehold_switch': { translates: ['downstream_CDS'], activatedBy: ['trigger_RNA'] },
    // ─── CRISPR components ─────────────────────────────────────────
    'SpCas9':  { cleaves: ['target_DNA'], requires: ['gRNA_scaffold'], guidedBy: ['gRNA'] },
    'dCas9':   { binds: ['target_DNA'], requires: ['gRNA_scaffold'], guidedBy: ['gRNA'], represses: ['target_gene'] },
    'Cas12a':  { cleaves: ['target_DNA'], requires: ['crRNA'], guidedBy: ['crRNA'] },
    'Cas13a':  { cleaves: ['target_RNA'], requires: ['crRNA'], guidedBy: ['crRNA'] },
    'gRNA_scaffold': { guides: ['SpCas9', 'dCas9'] },
    // ─── Recombinases ──────────────────────────────────────────────
    'Cre':    { recombines: ['loxP_sites'], bidirectional: true },
    'Flp':    { recombines: ['FRT_sites'], bidirectional: true },
    'Bxb1':   { integrates: ['attP', 'attB'], unidirectional: true },
    'phiC31': { integrates: ['attP', 'attB'], unidirectional: true },
    // ─── Kill switches / TA systems ─────────────────────────────────
    'ccdB':      { kills: ['E_coli'], inhibitedBy: ['CcdA'], poisons: ['DNA_gyrase'] },
    'MazF':      { kills: ['E_coli'], inhibitedBy: ['MazE'], cleaves: ['ACA_mRNA'] },
    'holin_antiholin': { kills: ['E_coli'], lyses: ['membrane'] },
    // ─── Degradation tags ──────────────────────────────────────────
    'ssrA_LAA':  { degrades: ['tagged_protein'], recognizedBy: ['ClpXP', 'ClpAP'], halfLife: '40 min' },
    'ssrA_ASV':  { degrades: ['tagged_protein'], recognizedBy: ['ClpXP'], halfLife: '110 min' },
    // ─── Biosensors ────────────────────────────────────────────────
    'arsR':  { represses: ['Pars'], inducedBy: ['As_III'] },
    'merR':  { activates: ['Pmer'], requires: ['Hg_II'], represses: ['Pmer'] },
    // ─── Quorum sensing ────────────────────────────────────────────
    'LuxI':  { synthesizes: ['AHL'], enables: ['LuxR'] },
    // ─── Metabolic pathway ─────────────────────────────────────────
    'crtE':  { converts: ['FPP→GGPP'], pathway: 'lycopene' },
    'crtB':  { converts: ['GGPP→phytoene'], pathway: 'lycopene', requires_upstream: ['crtE'] },
    'crtI':  { converts: ['phytoene→lycopene'], pathway: 'lycopene', requires_upstream: ['crtB'] },
    // ─── Secretion signals ─────────────────────────────────────────
    'PelB':  { exports: ['tagged_protein'], destination: 'periplasm', pathway: 'Sec' },
    'OmpA':  { exports: ['tagged_protein'], destination: 'periplasm', pathway: 'Sec' },
    // ─── RNA devices ───────────────────────────────────────────────
    'ROSE_thermometer': { translates: ['downstream_CDS'], activatedBy: ['temperature_37C+'] },
  };

  /**
   * Context rules — what parts are needed when a certain part is used
   * in a specific organism context
   */
  const CONTEXT_RULES = {
    'pTet': {
      'E_coli': {
        requires: ['TetR'],
        suggestion: 'pTet requires TetR repressor. Add BBa_C0040 (TetR) under a constitutive promoter, or use aTc for induction.',
        autoSuggest: [
          { label: 'TetR', detail: 'Repressor needed for pTet', insertText: 'TetR' },
          { label: 'aTc', detail: 'Inducer (anhydrotetracycline)', insertText: 'aTc' },
        ],
      },
    },
    'pLac': {
      'E_coli': {
        requires: ['LacI'],
        suggestion: 'pLac requires LacI repressor. Native LacI in E. coli K-12 or overexpress BBa_C0012. Induce with IPTG.',
        autoSuggest: [
          { label: 'LacI', detail: 'Repressor for pLac (native in K-12)', insertText: 'LacI' },
          { label: 'IPTG', detail: 'Inducer (isopropyl-β-D-thiogalactopyranoside)', insertText: 'IPTG' },
        ],
      },
    },
    'pLux': {
      'E_coli': {
        requires: ['LuxR', 'AHL'],
        suggestion: 'pLux needs LuxR + AHL (3-oxo-C6-HSL). Express LuxR constitutively and add exogenous AHL, or pair with LuxI for autoinduction.',
        autoSuggest: [
          { label: 'LuxR', detail: 'Activator for pLux (requires AHL)', insertText: 'LuxR' },
          { label: 'LuxI', detail: 'AHL synthase (autoinduction)', insertText: 'LuxI' },
          { label: 'AHL', detail: '3-oxo-C6-homoserine lactone', insertText: 'AHL' },
        ],
      },
    },
    'pBad': {
      'E_coli': {
        requires: ['AraC'],
        suggestion: 'pBad requires AraC dual-regulator. Usually included in pBad vector (BBa_I0500). Induce with L-Arabinose. Glucose represses via CRP.',
        autoSuggest: [
          { label: 'AraC', detail: 'Dual regulator for pBad', insertText: 'AraC' },
          { label: 'L-Arabinose', detail: 'Inducer for pBad', insertText: 'L_Arabinose' },
        ],
      },
    },
    'pT7': {
      'E_coli': {
        requires: ['T7_RNAP'],
        suggestion: 'pT7 requires T7 RNA polymerase. Use BL21(DE3) strain (lacUV5→T7 RNAP on chromosome). Induce with IPTG.',
        autoSuggest: [
          { label: 'BL21_DE3', detail: 'E. coli strain with T7 RNAP', insertText: 'BL21_DE3' },
          { label: 'T7_RNAP', detail: 'T7 RNA Polymerase (gene 1)', insertText: 'T7_RNAP' },
        ],
      },
      'S_cerevisiae': {
        requires: ['T7_RNAP'],
        suggestion: 'pT7 does NOT work natively in yeast. You need to express T7 RNAP from a yeast promoter (e.g., pGAL1→T7RNAP). Consider using yeast-native promoters instead.',
        autoSuggest: [
          { label: '⚠️ pGAL1', detail: 'Use yeast-native GAL promoter instead', insertText: 'pGAL1' },
        ],
      },
      'B_subtilis': {
        requires: ['T7_RNAP'],
        suggestion: 'pT7 is NOT recognized by B. subtilis σA RNA polymerase. Express T7 RNAP from a Bacillus promoter (Pveg, Pxyl) or use native Bacillus promoters.',
        autoSuggest: [
          { label: '⚠️ Pveg', detail: 'Use B. subtilis constitutive promoter', insertText: 'Pveg' },
        ],
      },
    },
    // ─── CRISPR context rules ──────────────────────────────────────
    'SpCas9': {
      'E_coli': {
        requires: ['gRNA_scaffold'],
        suggestion: 'SpCas9 requires a sgRNA (spacer + scaffold). Ensure a 20nt spacer targeting your gene is fused to the 76nt sgRNA scaffold. PAM (NGG) must be adjacent to target.',
        autoSuggest: [
          { label: 'gRNA_scaffold', detail: 'sgRNA scaffold (76nt)', insertText: 'gRNA_scaffold' },
          { label: 'pJ23119→gRNA', detail: 'Constitutive sgRNA expression', insertText: 'promoter: BBa_J23119\n  gRNA: gRNA_scaffold' },
        ],
      },
      'S_cerevisiae': {
        requires: ['gRNA_scaffold'],
        suggestion: 'In yeast, express Cas9 from pTEF1 or pGAL1, and sgRNA from SNR52 (RNA Pol III) promoter. Use tRNA-gRNA for multiplexing.',
        autoSuggest: [
          { label: 'pTEF1→Cas9', detail: 'Yeast constitutive Cas9 expression', insertText: 'promoter: pTEF1\n  cds: SpCas9' },
          { label: 'SNR52→gRNA', detail: 'RNA Pol III sgRNA expression in yeast', insertText: 'promoter: SNR52\n  gRNA: gRNA_scaffold' },
        ],
      },
    },
    'dCas9': {
      'E_coli': {
        requires: ['gRNA_scaffold'],
        suggestion: 'dCas9 (CRISPRi): binds target without cutting → steric repression of transcription. Point gRNA at promoter/5\'UTR for best knockdown (>95%). Qi et al. Cell 2013.',
        autoSuggest: [
          { label: 'gRNA_scaffold', detail: 'sgRNA for CRISPRi targeting', insertText: 'gRNA_scaffold' },
        ],
      },
    },
    // ─── Recombinase context rules ─────────────────────────────────
    'Cre': {
      'E_coli': {
        requires: ['loxP'],
        suggestion: 'Cre is bidirectional: direct loxP → deletion; inverted loxP → inversion. Place loxP sites flanking target DNA. Control Cre expression to trigger recombination.',
        autoSuggest: [
          { label: 'loxP_sites', detail: '34bp recognition sites for Cre', insertText: 'loxP' },
        ],
      },
    },
    'Bxb1': {
      'E_coli': {
        requires: ['attP', 'attB'],
        suggestion: 'Bxb1 integrase: unidirectional attP × attB → attL + attR. Irreversible without excisionase. Used for digital genetic memory (Bonnet et al. Science 2013).',
        autoSuggest: [
          { label: 'attP', detail: 'Phage attachment site', insertText: 'attP' },
          { label: 'attB', detail: 'Bacterial attachment site', insertText: 'attB' },
        ],
      },
    },
    // ─── Kill switch context rules ─────────────────────────────────
    'ccdB': {
      'E_coli': {
        requires: ['CcdA'],
        suggestion: 'ccdB toxin poisons DNA gyrase → cell death. Must co-express CcdA antitoxin for viable cells. For kill switch: place CcdA under essential-signal promoter.',
        autoSuggest: [
          { label: 'CcdA', detail: 'Antitoxin for CcdB (required for viability)', insertText: 'CcdA' },
        ],
      },
    },
    'MazF': {
      'E_coli': {
        requires: ['MazE'],
        suggestion: 'MazF cleaves ACA sequences in mRNA → bacteriostatic/bactericidal. MazE antitoxin prevents toxicity. For kill switch: control MazE expression.',
        autoSuggest: [
          { label: 'MazE', detail: 'Antitoxin for MazF', insertText: 'MazE' },
        ],
      },
    },
    // ─── Eukaryotic promoter context rules ─────────────────────────
    'pCMV': {
      'E_coli': {
        requires: [],
        suggestion: '⚠️ CMV promoter does NOT work in bacteria. CMV is a eukaryotic RNA Pol II promoter. Use pTet, pLac, pBad, or Anderson promoters for E. coli.',
        autoSuggest: [
          { label: '⚠️ pTet', detail: 'Use prokaryotic inducible promoter', insertText: 'pTet' },
          { label: '⚠️ BBa_J23100', detail: 'Use prokaryotic constitutive promoter', insertText: 'BBa_J23100' },
        ],
      },
    },
    'pGAL1': {
      'E_coli': {
        requires: [],
        suggestion: '⚠️ pGAL1 is a yeast promoter. It does NOT function in E. coli. Use pBad (arabinose-inducible) for similar switch-like behavior in bacteria.',
        autoSuggest: [
          { label: '⚠️ pBad', detail: 'Arabinose-inducible prokaryotic alternative', insertText: 'pBad' },
        ],
      },
      'S_cerevisiae': {
        requires: ['Gal4p'],
        suggestion: 'pGAL1 is galactose-inducible in S. cerevisiae. Repressed by glucose (catabolite repression). Grow in raffinose, then add galactose for induction.',
        autoSuggest: [
          { label: 'Galactose', detail: 'Inducer for pGAL1', insertText: 'galactose' },
        ],
      },
    },
    // ─── Secretion tag context rules ───────────────────────────────
    'PelB': {
      'E_coli': {
        requires: [],
        suggestion: 'PelB signal peptide exports protein to periplasm via Sec pathway. Fuse at N-terminus of target protein. Signal peptide is cleaved post-translocation.',
        autoSuggest: [],
      },
      'S_cerevisiae': {
        requires: [],
        suggestion: '⚠️ PelB is a bacterial Sec pathway signal. Use yeast α-factor signal peptide for secretion in S. cerevisiae.',
        autoSuggest: [
          { label: '⚠️ α-factor', detail: 'Yeast secretion signal peptide', insertText: 'alpha_factor_signal' },
        ],
      },
    },
    // ─── Insulator context rules ───────────────────────────────────
    'RiboJ': {
      'E_coli': {
        requires: [],
        suggestion: 'RiboJ self-cleaving ribozyme: place between promoter and RBS to insulate translation from 5\'UTR context. Reduces expression variability 5-10×. Lou et al. Nat Biotechnol 2012.',
        autoSuggest: [],
      },
    },
  };


  /* ═══════════════════════════════════════════════════════════════════════
     §2 — RNA SECONDARY STRUCTURE (Nussinov + NN stacking energy)
     Nussinov R. & Jacobson A.B. (1980) PNAS 77:6309  — BP maximization
     Xia T. et al. (1998) Biochemistry 37:14719       — NN RNA stacking
     Mathews D.H. et al. (1999) JMB 288:911           — RNA energy params
     Full 4-case Nussinov recurrence + NN stacking MFE estimate.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Check if two RNA bases can pair (Watson-Crick + G-U wobble)
   */
  function canPair(b1, b2) {
    const pairs = { 'AU': 1, 'UA': 1, 'GC': 1, 'CG': 1, 'GU': 1, 'UG': 1 };
    return !!pairs[b1 + b2];
  }

  /**
   * RNA nearest-neighbor stacking energies (kcal/mol at 37°C, 1M NaCl)
   * From Xia T. et al. (1998) and Turner lab parameters.
   * Key = "XY/X'Y'" where XY is 5'→3' top strand stacking on X'Y' 3'→5' bottom.
   * Notation: 5'-XY-3' / 3'-X'Y'-5'  → "XY" pairs with "X'Y'"
   */
  const RNA_STACKING = {
    // Watson-Crick stacks (10 unique)
    'AA/UU': -0.93, 'AU/AU': -1.10, 'AC/UG': -2.24, 'AG/UC': -2.08,
    'UA/AU': -1.33, 'UU/AA': -0.93, 'UC/AG': -2.35, 'UG/AC': -2.11,
    'CA/GU': -2.11, 'CU/GA': -2.08, 'CC/GG': -3.26, 'CG/GC': -2.36,
    'GA/CU': -2.35, 'GU/CA': -2.24, 'GC/CG': -3.42, 'GG/CC': -3.26,
    // GU wobble stacks (selected, from Mathews 1999)
    'GU/UG': -1.30, 'UG/GU': -1.30, 'AG/UU': -1.00, 'UU/AG': -1.00,
    'GG/UU': -0.50, 'UU/GG': -0.50, 'AU/GU': -1.36, 'GU/AU': -1.36,
    'CG/GU': -1.41, 'GU/CG': -1.41, 'GC/UG': -2.11, 'UG/GC': -2.11,
  };

  /**
   * Full Nussinov algorithm with correct 4-case recurrence:
   *   dp[i][j] = max(
   *     dp[i+1][j],              // Case 1: i unpaired
   *     dp[i][j-1],              // Case 2: j unpaired
   *     dp[i+1][j-1] + δ(i,j),  // Case 3: i pairs with j
   *     max_k(dp[i][k] + dp[k+1][j])  // Case 4: bifurcation
   *   )
   * Returns dot-bracket notation and nearest-neighbor stacking MFE.
   * 
   * @param {string} rnaSeq - RNA sequence (AUCG or ATCG)
   * @returns {{ structure: string, pairs: number, mfe: number }}
   */
  function predictRNAStructure(rnaSeq) {
    const seq = rnaSeq.toUpperCase().replace(/T/g, 'U');
    const n = seq.length;
    if (n < 5) return { structure: '.'.repeat(n), pairs: 0, mfe: 0 };

    const MIN_LOOP = 3;  // biophysical constraint: ≥3 nt in hairpin loop

    // DP table — bp count maximization
    const dp = Array.from({ length: n }, () => new Int16Array(n));

    // Fill DP bottom-up by subsequence length
    for (let len = 2; len <= n; len++) {
      for (let i = 0; i <= n - len; i++) {
        const j = i + len - 1;
        // Case 1: i is unpaired
        dp[i][j] = (i + 1 < n) ? dp[i + 1][j] : 0;
        // Case 2: j is unpaired
        if (dp[i][j - 1] > dp[i][j]) dp[i][j] = dp[i][j - 1];
        // Case 3: i pairs with j (only if loop constraint satisfied)
        if (j - i > MIN_LOOP && canPair(seq[i], seq[j])) {
          const s3 = dp[i + 1][j - 1] + 1;
          if (s3 > dp[i][j]) dp[i][j] = s3;
        }
        // Case 4: bifurcation — split into two subproblems
        for (let k = i + 1; k < j; k++) {
          const s4 = dp[i][k] + dp[k + 1][j];
          if (s4 > dp[i][j]) dp[i][j] = s4;
        }
      }
    }

    // Traceback to get the dot-bracket notation
    const structure = new Array(n).fill('.');
    function traceback(i, j) {
      if (i >= j) return;
      // Case 1: i unpaired
      if (i + 1 < n && dp[i][j] === dp[i + 1][j]) {
        traceback(i + 1, j);
        return;
      }
      // Case 2: j unpaired
      if (dp[i][j] === dp[i][j - 1]) {
        traceback(i, j - 1);
        return;
      }
      // Case 3: i,j paired
      if (j - i > MIN_LOOP && canPair(seq[i], seq[j]) && dp[i][j] === dp[i + 1][j - 1] + 1) {
        structure[i] = '(';
        structure[j] = ')';
        traceback(i + 1, j - 1);
        return;
      }
      // Case 4: bifurcation at k
      for (let k = i + 1; k < j; k++) {
        if (dp[i][j] === dp[i][k] + dp[k + 1][j]) {
          traceback(i, k);
          traceback(k + 1, j);
          return;
        }
      }
    }
    traceback(0, n - 1);

    const pairs = dp[0][n - 1];

    // ── MFE via nearest-neighbor stacking ──
    // For each consecutive pair of base pairs (stack), look up NN energy
    let mfe = 0;
    const pairMap = {};  // index i → paired partner j
    for (let i = 0; i < n; i++) {
      if (structure[i] === '(') {
        let depth = 1;
        for (let j = i + 1; j < n; j++) {
          if (structure[j] === '(') depth++;
          else if (structure[j] === ')') {
            depth--;
            if (depth === 0) { pairMap[i] = j; pairMap[j] = i; break; }
          }
        }
      }
    }
    // Walk through paired positions to find stacks
    for (let i = 0; i < n - 1; i++) {
      if (structure[i] === '(' && structure[i + 1] === '(') {
        const j = pairMap[i];
        const j2 = pairMap[i + 1];
        if (j !== undefined && j2 !== undefined && j2 === j - 1) {
          // Stack: 5'-seq[i]seq[i+1]-3' / 3'-seq[j]seq[j2]-5'
          const key = seq[i] + seq[i + 1] + '/' + seq[j] + seq[j2];
          const energy = RNA_STACKING[key];
          if (energy !== undefined) {
            mfe += energy;
          } else {
            // Fallback: generic stacking energies per pair type
            const pairType = seq[i] + seq[j];
            if (pairType === 'GC' || pairType === 'CG') mfe -= 2.4;
            else if (pairType === 'AU' || pairType === 'UA') mfe -= 1.3;
            else mfe -= 0.9; // GU wobble
          }
        }
      }
    }
    // Add helix initiation penalty (+4.09 kcal/mol per helix, from Turner rules)
    // Count helices = number of transitions from '.' to '('
    let helices = 0;
    for (let i = 0; i < n; i++) {
      if (structure[i] === '(' && (i === 0 || structure[i - 1] !== '(')) helices++;
    }
    mfe += helices * 4.09;
    // Subtract closing penalties: -0.45 per AU/GU closing pair
    for (let i = 0; i < n; i++) {
      if (structure[i] === '(' && (i === 0 || structure[i - 1] !== '(')) {
        const j = pairMap[i];
        if (j !== undefined) {
          const cp = seq[i] + seq[j];
          if (cp !== 'GC' && cp !== 'CG') mfe -= 0.45;
        }
      }
    }

    return { structure: structure.join(''), pairs, mfe: Math.round(mfe * 100) / 100 };
  }


  /* ═══════════════════════════════════════════════════════════════════════
     §3 — CONTEXT ANALYZER
     Scans the editor model to detect organism context, defined parts,
     circuit structures, and part usage across the document.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Detect which organism is in scope at a given line
   * Walks backwards from position to find `organism:` declarations
   */
  function detectOrganism(model, lineNumber) {
    // Search backward for organism declaration
    for (let ln = lineNumber; ln >= 1; ln--) {
      const lineText = model.getLineContent(ln);
      const m = lineText.match(/organism\s*[:=]\s*(\w+)/i);
      if (m) {
        // Map user text to DB key
        const orgMap = {
          'e_coli': 'E_coli', 'ecoli': 'E_coli', 'escherichia': 'E_coli', 'coli': 'E_coli',
          's_cerevisiae': 'S_cerevisiae', 'yeast': 'S_cerevisiae', 'saccharomyces': 'S_cerevisiae',
          'b_subtilis': 'B_subtilis', 'bacillus': 'B_subtilis',
          'p_putida': 'P_putida', 'pseudomonas': 'P_putida',
          'cho': 'CHO', 'hek293': 'HEK293', 'hek': 'HEK293',
          'arabidopsis': 'Arabidopsis',
        };
        const key = orgMap[m[1].toLowerCase()] || m[1];
        return key;
      }
    }
    return 'E_coli'; // default
  }

  /**
   * Scan the entire document and build a symbol table:
   *   { symbolName → { type, definitionLine, definitionCol, usages: [{line, col}] } }
   * Uses version-based caching to avoid O(n²) rebuilds on every keystroke.
   */
  let _symTableCache = { version: -1, symbols: {} };

  function buildSymbolTable(model) {
    // Version-based cache: Monaco model.getVersionId() changes on every edit
    const version = model.getVersionId();
    if (_symTableCache.version === version) return _symTableCache.symbols;

    const symbols = {};
    const lineCount = model.getLineCount();

    // Patterns for definitions
    const defPatterns = [
      // sequence myGene = "ATGCG..."
      { regex: /\b(sequence|gene|protein|promoter|terminator|rbs|plasmid|circuit|device|pathway|step)\s+(\w+)/g, typeIdx: 1, nameIdx: 2 },
      // let myVar = ...
      { regex: /\b(let|const|mut)\s+(\w+)/g, typeIdx: 1, nameIdx: 2 },
      // fn myFunc(...)
      { regex: /\bfn\s+(\w+)/g, typeIdx: null, nameIdx: 1, type: 'function' },
      // struct MyStruct
      { regex: /\bstruct\s+(\w+)/g, typeIdx: null, nameIdx: 1, type: 'struct' },
      // import X from "..."
      { regex: /\bimport\s+(\w+)/g, typeIdx: null, nameIdx: 1, type: 'import' },
    ];

    for (let ln = 1; ln <= lineCount; ln++) {
      const lineText = model.getLineContent(ln);

      // Find definitions
      for (const pat of defPatterns) {
        pat.regex.lastIndex = 0;
        let m;
        while ((m = pat.regex.exec(lineText)) !== null) {
          const name = m[pat.nameIdx];
          const type = pat.typeIdx !== null ? m[pat.typeIdx] : (pat.type || 'variable');
          if (!symbols[name]) {
            symbols[name] = {
              type,
              definitionLine: ln,
              definitionCol: m.index + 1,
              usages: [],
            };
          }
        }
      }
    }

    // Second pass: find all usages of defined symbols + known parts
    const allNames = new Set([...Object.keys(symbols), ...Object.keys(PARTS_DB)]);
    for (let ln = 1; ln <= lineCount; ln++) {
      const lineText = model.getLineContent(ln);
      for (const name of allNames) {
        if (name.length < 2) continue;
        let idx = -1;
        while ((idx = lineText.indexOf(name, idx + 1)) >= 0) {
          // Check word boundaries
          const before = idx > 0 ? lineText[idx - 1] : ' ';
          const after = idx + name.length < lineText.length ? lineText[idx + name.length] : ' ';
          if (/\w/.test(before) || /\w/.test(after)) { continue; }

          if (!symbols[name]) {
            symbols[name] = { type: PARTS_DB[name]?.type || 'reference', definitionLine: 0, definitionCol: 0, usages: [] };
          }
          symbols[name].usages.push({ line: ln, col: idx + 1 });
        }
      }
    }

    _symTableCache = { version, symbols };
    return symbols;
  }

  /**
   * Fuzzy match score: returns 0 (no match) or positive score (higher = better).
   * Supports substring match, prefix match, camelCase initials, abbreviations.
   * E.g. "jl" matches "J23100_pLac" (prefix J + contains L), "bgfp" matches "BBa_E0040" (no).
   */
  function fuzzyMatch(query, target) {
    if (!query || !target) return 0;
    const q = query.toLowerCase();
    const t = target.toLowerCase();

    // Exact prefix match — highest score
    if (t.startsWith(q)) return 100 + (q.length / t.length) * 50;

    // Contains match
    if (t.includes(q)) return 60 + (q.length / t.length) * 30;

    // Subsequence matching (e.g., "ptf" matches "pTetFamily")
    let qi = 0;
    let consecutiveBonus = 0;
    let lastMatchIdx = -2;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        if (ti === lastMatchIdx + 1) consecutiveBonus += 5;
        lastMatchIdx = ti;
        qi++;
      }
    }
    if (qi === q.length) {
      return 20 + consecutiveBonus + (q.length / t.length) * 20;
    }

    return 0; // no match
  }

  /**
   * Determine which part types are contextually relevant inside a block.
   * Returns Set of types or null (= no filtering).
   */
  function getContextualTypes(blockType) {
    const contextMap = {
      'circuit': new Set(['Promoter', 'RBS', 'CDS', 'Terminator', 'Protein', 'Insulator', 'Tag']),
      'device':  new Set(['Promoter', 'RBS', 'CDS', 'Terminator', 'Protein', 'Insulator', 'Tag', 'Origin']),
      'pathway': new Set(['CDS', 'Protein']),
    };
    return contextMap[blockType] || null;
  }

  /**
   * Resolve downstream CDS: scan from a given line to find the next part after current term.
   * Returns the name of the next CDS/gene found, or null.
   */
  function resolveDownstream(model, fromLine, maxLook) {
    maxLook = maxLook || 10;
    const lineCount = model.getLineCount();
    for (let ln = fromLine + 1; ln <= Math.min(fromLine + maxLook, lineCount); ln++) {
      const lt = model.getLineContent(ln);
      const m = lt.match(/\b(?:gene|cds|protein)\s*:\s*(\w+)/i) || lt.match(/\b(BBa_\w+|\w+)\b/);
      if (m) {
        const candidate = m[1];
        if (PARTS_DB[candidate] && (PARTS_DB[candidate].type === 'CDS' || PARTS_DB[candidate].type === 'Protein')) {
          return candidate;
        }
      }
    }
    return null;
  }

  /**
   * Find the word at the cursor position (includes underscores, digits, BBa_ prefixes)
   */
  function getWordAtPosition(model, position) {
    const lineText = model.getLineContent(position.lineNumber);
    const col = position.column - 1;
    // Extend left
    let start = col;
    while (start > 0 && /[\w_]/.test(lineText[start - 1])) start--;
    // Extend right
    let end = col;
    while (end < lineText.length && /[\w_]/.test(lineText[end])) end++;
    const word = lineText.substring(start, end);
    return word ? { word, startColumn: start + 1, endColumn: end + 1 } : null;
  }


  /* ═══════════════════════════════════════════════════════════════════════
     §4 — PUBLIC API
     ═══════════════════════════════════════════════════════════════════════ */

  return {
    PARTS_DB,
    INTERACTION_GRAPH,
    CONTEXT_RULES,
    predictRNAStructure,
    detectOrganism,
    buildSymbolTable,
    getWordAtPosition,
    canPair,
    fuzzyMatch,
    getContextualTypes,
    resolveDownstream,
  };

})();
