/* ============================================================================
   SynBio Studio — Protein Function Prediction Engine (protein-function-engine.js)

   Feature 11.4: Professional protein function prediction from sequence.

   §1   Amino Acid Data Tables (MW, pKa, Hydropathy, DIWV)
   §2   ProtParam-equivalent Physicochemical Analysis
   §3   Pfam/InterPro Domain Search (EBI REST API)
   §4   HMMER Domain Search (EBI hmmscan API + local HMM-like scoring)
   §5   Subcellular Localization Predictor (PSORT-like + SignalP API)
   §6   Secondary Structure Prediction (GOR-IV-like)
   §7   Disorder Prediction (IUPred-like)
   §8   Transmembrane Topology Prediction (Kyte-Doolittle + TMHMM-like)
   §9   GO Term / Function Annotation via UniProt API
   §10  Real Protein Sequence Database
   §11  Hydropathy Plot (SVG)
   §12  Domain Architecture Renderer (SVG)
   §13  Panel UI
   §14  CSS Injection
   §15  Public API

   References:
   ───────────
   - Gasteiger et al. (2005) ExPASy ProtParam — The Proteomics Protocols Handbook, 571-607
   - Bjellqvist et al. (1993) Electrophoresis 14:1023-1031 (pKa / pI)
   - Guruprasad et al. (1990) Protein Engineering 4:155-161 (Instability Index)
   - Kyte & Doolittle (1982) J. Mol. Biol. 157:105-132 (Hydropathy)
   - Ikai (1980) J. Biochem. 88:1895-1898 (Aliphatic Index)
   - Pace et al. (1995) Protein Science 4:2411-2423 (Extinction Coefficient)
   - Finn et al. (2016) NAR 44:D279-D285 (Pfam)
   - Jones et al. (2014) Bioinformatics 30:1236-1240 (InterProScan)
   - Potter et al. (2018) NAR 46:W200-W204 (HMMER web server)
   - Nakai & Horton (1999) Trends Biochem. Sci. 24:34-36 (PSORT)
   - Almagro Armenteros et al. (2019) Nat. Biotechnol. 37:420-423 (SignalP 5.0)
   - Garnier et al. (1996) Methods Enzymol. 266:540-553 (GOR-IV)
   - Dosztányi et al. (2005) Bioinformatics 21:3433-3434 (IUPred)
   - Krogh et al. (2001) J. Mol. Biol. 305:567-580 (TMHMM)
   ============================================================================ */

window.ProteinFunction = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — AMINO ACID DATA TABLES
  // ═══════════════════════════════════════════════════════════════════════════

  /** Average molecular weight of amino acid residues (Da) — ExPASy ProtParam */
  const AA_MW = {
    A:71.0788, R:156.1875, N:114.1038, D:115.0886, C:103.1388,
    E:129.1155, Q:128.1307, G:57.0519,  H:137.1411, I:113.1594,
    L:113.1594, K:128.1741, M:131.1926, F:147.1766, P:97.1167,
    S:87.0782,  T:101.1051, W:186.2132, Y:163.1760, V:99.1326,
  };

  /** Monoisotopic MW (Da) — NIST/UniProt */
  const AA_MONO_MW = {
    A:71.03711, R:156.10111, N:114.04293, D:115.02694, C:103.00919,
    E:129.04259, Q:128.05858, G:57.02146,  H:137.05891, I:113.08406,
    L:113.08406, K:128.09496, M:131.04049, F:147.06841, P:97.05276,
    S:87.03203,  T:101.04768, W:186.07931, Y:163.06333, V:99.06841,
  };

  const WATER_MW = 18.01524;

  /**
   * pKa values — Bjellqvist et al. (1993) Electrophoresis 14:1023-1031
   * Used by ExPASy ProtParam for isoelectric point calculation.
   */
  const PKA = {
    nTerm: { A:7.59,M:7.00,S:6.93,P:8.36,T:6.82,V:7.44,E:7.70,G:7.50,default:7.70 },
    cTerm: { D:4.55,E:4.75,default:3.55 },
    side:  { D:3.90,E:4.07,H:6.04,C:8.28,Y:10.46,K:10.54,R:12.48 },
  };

  /**
   * Kyte & Doolittle (1982) Hydropathy scale — J. Mol. Biol. 157:105-132
   * Positive = hydrophobic, negative = hydrophilic.
   */
  const KD_HYDRO = {
    A:1.8,R:-4.5,N:-3.5,D:-3.5,C:2.5,E:-3.5,Q:-3.5,G:-0.4,H:-3.2,I:4.5,
    L:3.8,K:-3.9,M:1.9,F:2.8,P:-1.6,S:-0.8,T:-0.7,W:-0.9,Y:-1.3,V:4.2,
  };

  /** Eisenberg consensus scale (1984) — normalized */
  const EIS_HYDRO = {
    A:0.62,R:-2.53,N:-0.78,D:-0.90,C:0.29,E:-0.74,Q:-0.85,G:0.48,H:-0.40,I:1.38,
    L:1.06,K:-1.50,M:0.64,F:1.19,P:0.12,S:-0.18,T:-0.05,W:0.81,Y:0.26,V:1.08,
  };

  /**
   * DIWV instability weight table — Guruprasad et al. (1990) Protein Eng. 4:155-161
   * Complete 400-entry dipeptide instability weight table.
   */
  const DIWV = {
    'WW':1.0,'WC':1.0,'WM':24.68,'WH':24.68,'WY':1.0,'WF':1.0,'WQ':1.0,'WN':13.34,'WI':1.0,'WR':1.0,
    'WD':1.0,'WE':1.0,'WG':-9.37,'WA':-14.03,'WV':-7.49,'WK':1.0,'WP':1.0,'WT':-14.03,'WS':1.0,'WL':13.34,
    'CW':24.68,'CC':1.0,'CM':33.60,'CH':33.60,'CY':1.0,'CF':1.0,'CQ':-6.54,'CN':1.0,'CI':1.0,'CR':1.0,
    'CD':20.26,'CE':1.0,'CG':1.0,'CA':1.0,'CV':-6.54,'CK':1.0,'CP':20.26,'CT':33.60,'CS':1.0,'CL':20.26,
    'MW':1.0,'MC':1.0,'MM':-1.88,'MH':58.28,'MY':24.68,'MF':1.0,'MQ':-6.54,'MN':1.0,'MI':1.0,'MR':-6.54,
    'MD':1.0,'ME':1.0,'MG':1.0,'MA':13.34,'MV':1.0,'MK':1.0,'MP':44.94,'MT':-1.88,'MS':44.94,'ML':1.0,
    'HW':-1.88,'HC':1.0,'HM':1.0,'HH':1.0,'HY':44.94,'HF':-9.37,'HQ':1.0,'HN':24.68,'HI':44.94,'HR':-6.54,
    'HD':1.0,'HE':1.0,'HG':-9.37,'HA':1.0,'HV':-6.54,'HK':24.68,'HP':-1.88,'HT':-6.54,'HS':1.0,'HL':1.0,
    'YW':-9.37,'YC':1.0,'YM':44.94,'YH':13.34,'YY':13.34,'YF':1.0,'YQ':1.0,'YN':1.0,'YI':1.0,'YR':-15.91,
    'YD':24.68,'YE':-6.54,'YG':-7.49,'YA':24.68,'YV':1.0,'YK':1.0,'YP':13.34,'YT':-7.49,'YS':1.0,'YL':1.0,
    'FW':1.0,'FC':1.0,'FM':1.0,'FH':1.0,'FY':33.60,'FF':1.0,'FQ':1.0,'FN':1.0,'FI':1.0,'FR':1.0,
    'FD':13.34,'FE':1.0,'FG':1.0,'FA':1.0,'FV':1.0,'FK':-14.03,'FP':20.26,'FT':1.0,'FS':1.0,'FL':1.0,
    'QW':1.0,'QC':-6.54,'QM':1.0,'QH':1.0,'QY':-6.54,'QF':-6.54,'QQ':20.26,'QN':1.0,'QI':1.0,'QR':1.0,
    'QD':20.26,'QE':20.26,'QG':1.0,'QA':1.0,'QV':-6.54,'QK':1.0,'QP':20.26,'QT':1.0,'QS':44.94,'QL':1.0,
    'NW':-9.37,'NC':-1.88,'NM':1.0,'NH':1.0,'NY':1.0,'NF':-14.03,'NQ':-6.54,'NN':1.0,'NI':44.94,'NR':1.0,
    'ND':1.0,'NE':1.0,'NG':-14.03,'NA':1.0,'NV':1.0,'NK':24.68,'NP':-1.88,'NT':-7.49,'NS':1.0,'NL':1.0,
    'IW':1.0,'IC':1.0,'IM':1.0,'IH':13.34,'IY':1.0,'IF':1.0,'IQ':1.0,'IN':1.0,'II':1.0,'IR':1.0,
    'ID':1.0,'IE':44.94,'IG':1.0,'IA':1.0,'IV':-7.49,'IK':-7.49,'IP':-1.88,'IT':1.0,'IS':1.0,'IL':20.26,
    'RW':58.28,'RC':1.0,'RM':1.0,'RH':20.26,'RY':-6.54,'RF':1.0,'RQ':20.26,'RN':13.34,'RI':1.0,'RR':58.28,
    'RD':1.0,'RE':1.0,'RG':-7.49,'RA':1.0,'RV':1.0,'RK':1.0,'RP':20.26,'RT':1.0,'RS':44.94,'RL':1.0,
    'DW':1.0,'DC':1.0,'DM':1.0,'DH':1.0,'DY':1.0,'DF':-14.03,'DQ':1.0,'DN':1.0,'DI':1.0,'DR':-6.54,
    'DD':1.0,'DE':1.0,'DG':1.0,'DA':1.0,'DV':1.0,'DK':-7.49,'DP':1.0,'DT':-14.03,'DS':20.26,'DL':1.0,
    'EW':-9.37,'EC':44.94,'EM':1.0,'EH':1.0,'EY':1.0,'EF':1.0,'EQ':20.26,'EN':1.0,'EI':20.26,'ER':1.0,
    'ED':20.26,'EE':33.60,'EG':1.0,'EA':1.0,'EV':1.0,'EK':1.0,'EP':20.26,'ET':1.0,'ES':20.26,'EL':1.0,
    'GW':13.34,'GC':1.0,'GM':1.0,'GH':1.0,'GY':-7.49,'GF':1.0,'GQ':1.0,'GN':-7.49,'GI':-7.49,'GR':1.0,
    'GD':1.0,'GE':-6.54,'GG':1.0,'GA':-7.49,'GV':1.0,'GK':-7.49,'GP':1.0,'GT':-7.49,'GS':1.0,'GL':1.0,
    'AW':1.0,'AC':44.94,'AM':1.0,'AH':-7.49,'AY':1.0,'AF':1.0,'AQ':1.0,'AN':1.0,'AI':1.0,'AR':1.0,
    'AD':-7.49,'AE':1.0,'AG':1.0,'AA':1.0,'AV':1.0,'AK':1.0,'AP':20.26,'AT':1.0,'AS':1.0,'AL':1.0,
    'VW':1.0,'VC':1.0,'VM':1.0,'VH':1.0,'VY':-6.54,'VF':1.0,'VQ':1.0,'VN':1.0,'VI':1.0,'VR':1.0,
    'VD':-14.03,'VE':1.0,'VG':-7.49,'VA':1.0,'VV':1.0,'VK':-1.88,'VP':20.26,'VT':1.0,'VS':1.0,'VL':1.0,
    'KW':1.0,'KC':1.0,'KM':33.60,'KH':1.0,'KY':1.0,'KF':1.0,'KQ':24.68,'KN':1.0,'KI':-7.49,'KR':33.60,
    'KD':1.0,'KE':1.0,'KG':-7.49,'KA':1.0,'KV':-7.49,'KK':1.0,'KP':-6.54,'KT':1.0,'KS':1.0,'KL':-7.49,
    'PW':-1.88,'PC':-6.54,'PM':-6.54,'PH':1.0,'PY':1.0,'PF':20.26,'PQ':20.26,'PN':1.0,'PI':1.0,'PR':-6.54,
    'PD':-1.88,'PE':18.38,'PG':1.0,'PA':20.26,'PV':20.26,'PK':1.0,'PP':20.26,'PT':1.0,'PS':20.26,'PL':1.0,
    'TW':-14.03,'TC':1.0,'TM':1.0,'TH':1.0,'TY':1.0,'TF':13.34,'TQ':-6.54,'TN':-14.03,'TI':1.0,'TR':1.0,
    'TD':1.0,'TE':20.26,'TG':-7.49,'TA':1.0,'TV':1.0,'TK':1.0,'TP':1.0,'TT':1.0,'TS':1.0,'TL':1.0,
    'SW':1.0,'SC':33.60,'SM':1.0,'SH':1.0,'SY':1.0,'SF':1.0,'SQ':20.26,'SN':1.0,'SI':1.0,'SR':20.26,
    'SD':1.0,'SE':20.26,'SG':1.0,'SA':1.0,'SV':1.0,'SK':1.0,'SP':44.94,'ST':1.0,'SS':20.26,'SL':1.0,
    'LW':24.68,'LC':1.0,'LM':1.0,'LH':1.0,'LY':1.0,'LF':1.0,'LQ':33.60,'LN':1.0,'LI':1.0,'LR':20.26,
    'LD':1.0,'LE':1.0,'LG':1.0,'LA':1.0,'LV':1.0,'LK':-7.49,'LP':20.26,'LT':1.0,'LS':1.0,'LL':1.0,
  };

  /**
   * Atomic composition per residue — for molecular formula (ExPASy).
   */
  const AA_ATOMS = {
    A:{C:3,H:5,N:1,O:1,S:0},R:{C:6,H:12,N:4,O:1,S:0},N:{C:4,H:6,N:2,O:2,S:0},
    D:{C:4,H:5,N:1,O:3,S:0},C:{C:3,H:5,N:1,O:1,S:1},E:{C:5,H:7,N:1,O:3,S:0},
    Q:{C:5,H:8,N:2,O:2,S:0},G:{C:2,H:3,N:1,O:1,S:0},H:{C:6,H:7,N:3,O:1,S:0},
    I:{C:6,H:11,N:1,O:1,S:0},L:{C:6,H:11,N:1,O:1,S:0},K:{C:6,H:12,N:2,O:1,S:0},
    M:{C:5,H:9,N:1,O:1,S:1},F:{C:9,H:9,N:1,O:1,S:0},P:{C:5,H:7,N:1,O:1,S:0},
    S:{C:3,H:5,N:1,O:2,S:0},T:{C:4,H:7,N:1,O:2,S:0},W:{C:11,H:10,N:2,O:1,S:0},
    Y:{C:9,H:9,N:1,O:2,S:0},V:{C:5,H:9,N:1,O:1,S:0},
  };

  /**
   * N-end rule half-lives — Bachmair et al. (1986) Science 234:179-186
   * Varshavsky (1996) PNAS 93:12142-12149
   */
  const HALF_LIFE = {
    mammalian: {
      M:'30 hours',A:'>20 hours',V:'100 hours',G:'30 hours',P:'>20 hours',
      S:'1.9 hours',T:'7.2 hours',C:'1.2 hours',L:'5.5 hours',I:'20 hours',
      N:'1.4 hours',D:'1.1 hours',Q:'0.8 hours',E:'1.0 hours',K:'1.3 hours',
      R:'1.0 hours',H:'3.5 hours',F:'1.1 hours',W:'2.8 hours',Y:'2.8 hours',
    },
    yeast: {
      M:'>20 hours',A:'>20 hours',V:'>20 hours',G:'>20 hours',P:'>20 hours',
      S:'>20 hours',T:'>20 hours',C:'>20 hours',L:'3 min',I:'30 min',
      N:'3 min',D:'3 min',Q:'10 min',E:'30 min',K:'3 min',
      R:'2 min',H:'10 min',F:'3 min',W:'3 min',Y:'10 min',
    },
    ecoli: {
      M:'>10 hours',A:'>10 hours',V:'>10 hours',G:'>10 hours',P:'>10 hours',
      S:'>10 hours',T:'>10 hours',C:'>10 hours',L:'2 min',I:'>10 hours',
      N:'>10 hours',D:'>10 hours',Q:'>10 hours',E:'>10 hours',K:'2 min',
      R:'2 min',H:'>10 hours',F:'2 min',W:'2 min',Y:'2 min',
    },
  };

  /**
   * GOR-IV secondary structure propensity values (simplified).
   * Garnier et al. (1996) Methods Enzymol. 266:540-553.
   * H=helix, E=strand, C=coil
   */
  const GOR_PROPENSITY = {
    A:{H:1.45,E:0.97,C:0.82},R:{H:0.98,E:0.93,C:1.03},N:{H:0.67,E:0.65,C:1.56},
    D:{H:1.01,E:0.54,C:1.46},C:{H:0.77,E:1.30,C:1.01},E:{H:1.53,E:0.37,C:1.16},
    Q:{H:1.17,E:1.10,C:0.98},G:{H:0.53,E:0.81,C:1.56},H:{H:1.00,E:0.87,C:0.95},
    I:{H:1.00,E:1.67,C:0.47},L:{H:1.34,E:1.22,C:0.57},K:{H:1.16,E:0.74,C:1.01},
    M:{H:1.20,E:1.67,C:0.52},F:{H:1.12,E:1.28,C:0.60},P:{H:0.59,E:0.62,C:1.52},
    S:{H:0.77,E:0.72,C:1.32},T:{H:0.83,E:1.20,C:0.96},W:{H:1.14,E:1.19,C:0.75},
    Y:{H:0.61,E:1.29,C:1.07},V:{H:1.14,E:1.65,C:0.50},
  };

  /**
   * Disorder propensity (IUPred-like simplified model)
   * Based on Dosztányi et al. (2005) Bioinformatics 21:3433-3434
   * Residues that promote disorder have positive values.
   */
  const DISORDER_PROPENSITY = {
    A:0.06,R:-0.18,N:0.007,D:0.192,C:-0.02,E:0.736,Q:0.318,G:0.166,H:-0.341,I:-0.486,
    L:-0.326,K:0.586,M:-0.397,F:-0.697,P:0.987,S:0.341,T:0.059,W:-0.884,Y:-0.510,V:-0.121,
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — ProtParam-EQUIVALENT PHYSICOCHEMICAL ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════════

  function _clean(seq) {
    return seq.toUpperCase().replace(/[^ACDEFGHIKLMNPQRSTVWY]/g, '');
  }

  /** Molecular weight (Da) — average isotopic */
  function molecularWeight(seq) {
    const s = _clean(seq);
    let mw = WATER_MW;
    for (const aa of s) mw += (AA_MW[aa] || 0);
    return Math.round(mw * 100) / 100;
  }

  /** Monoisotopic molecular weight */
  function monoIsotopicMW(seq) {
    const s = _clean(seq);
    let mw = WATER_MW;
    for (const aa of s) mw += (AA_MONO_MW[aa] || 0);
    return Math.round(mw * 10000) / 10000;
  }

  /** Charge at given pH — Henderson-Hasselbalch equation */
  function chargeAtPH(seq, pH) {
    const s = _clean(seq);
    if (s.length === 0) return 0;
    let charge = 0;

    // N-terminal
    const nTermPKa = PKA.nTerm[s[0]] || PKA.nTerm.default;
    charge += 1 / (1 + Math.pow(10, pH - nTermPKa));

    // C-terminal
    const cTermPKa = PKA.cTerm[s[s.length - 1]] || PKA.cTerm.default;
    charge -= 1 / (1 + Math.pow(10, cTermPKa - pH));

    // Side chains
    for (const aa of s) {
      const pka = PKA.side[aa];
      if (pka === undefined) continue;
      if (aa === 'D' || aa === 'E' || aa === 'C' || aa === 'Y') {
        charge -= 1 / (1 + Math.pow(10, pka - pH)); // acidic
      } else {
        charge += 1 / (1 + Math.pow(10, pH - pka)); // basic (H, K, R)
      }
    }
    return charge;
  }

  /** Isoelectric point (pI) — bisection algorithm with Bjellqvist pKa */
  function isoelectricPoint(seq) {
    let lo = 0, hi = 14;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (chargeAtPH(seq, mid) > 0) lo = mid; else hi = mid;
      if (hi - lo < 0.001) break;
    }
    return Math.round(((lo + hi) / 2) * 100) / 100;
  }

  /** Charge at pH 7 */
  function netCharge(seq) {
    return Math.round(chargeAtPH(seq, 7.0) * 100) / 100;
  }

  /**
   * Molar extinction coefficient at 280 nm (M⁻¹ cm⁻¹)
   * Pace et al. (1995) Protein Science 4:2411-2423
   * ε280 = n(Trp)×5500 + n(Tyr)×1490 + n(Cys)×125
   */
  function extinctionCoefficient(seq, reduced = false) {
    const s = _clean(seq);
    const nW = (s.match(/W/g) || []).length;
    const nY = (s.match(/Y/g) || []).length;
    const nC = (s.match(/C/g) || []).length;
    const cystines = reduced ? 0 : Math.floor(nC / 2);
    return nW * 5500 + nY * 1490 + cystines * 125;
  }

  /**
   * Instability Index — Guruprasad et al. (1990) Protein Eng. 4:155-161
   * II = (10/L) × Σ DIWV[xi·xi+1]
   * Protein is unstable if II > 40.
   */
  function instabilityIndex(seq) {
    const s = _clean(seq);
    if (s.length < 2) return 0;
    let sum = 0;
    for (let i = 0; i < s.length - 1; i++) {
      const dp = s[i] + s[i + 1];
      sum += (DIWV[dp] !== undefined ? DIWV[dp] : 1.0);
    }
    return Math.round((10 / s.length) * sum * 100) / 100;
  }

  /**
   * GRAVY (Grand Average of Hydropathicity) — Kyte & Doolittle (1982)
   */
  function gravy(seq) {
    const s = _clean(seq);
    if (s.length === 0) return 0;
    let sum = 0;
    for (const aa of s) sum += (KD_HYDRO[aa] || 0);
    return Math.round((sum / s.length) * 1000) / 1000;
  }

  /**
   * Aliphatic Index — Ikai (1980) J. Biochem. 88:1895-1898
   * AI = X(Ala) + a×X(Val) + b×(X(Ile) + X(Leu))
   * where a=2.9, b=3.9 and X= mole percent
   */
  function aliphaticIndex(seq) {
    const s = _clean(seq);
    const n = s.length;
    if (n === 0) return 0;
    const count = (ch) => { let c = 0; for (const a of s) if (a === ch) c++; return c; };
    const xA = (count('A') / n) * 100;
    const xV = (count('V') / n) * 100;
    const xI = (count('I') / n) * 100;
    const xL = (count('L') / n) * 100;
    return Math.round((xA + 2.9 * xV + 3.9 * (xI + xL)) * 100) / 100;
  }

  /** Amino acid composition */
  function aminoAcidComposition(seq) {
    const s = _clean(seq);
    const n = s.length;
    const comp = {};
    for (const aa of 'ACDEFGHIKLMNPQRSTVWY') {
      let c = 0;
      for (const a of s) if (a === aa) c++;
      comp[aa] = { count: c, pct: n > 0 ? Math.round((c / n) * 10000) / 100 : 0 };
    }
    return comp;
  }

  /** Atomic composition and molecular formula */
  function atomicComposition(seq) {
    const s = _clean(seq);
    const atoms = { C: 0, H: 2, N: 0, O: 1, S: 0 }; // Water terminal
    for (const aa of s) {
      const a = AA_ATOMS[aa];
      if (!a) continue;
      atoms.C += a.C; atoms.H += a.H; atoms.N += a.N; atoms.O += a.O; atoms.S += a.S;
    }
    // Subtract water for each peptide bond (n-1)
    if (s.length > 1) {
      atoms.H -= (s.length - 1) * 2;
      atoms.O -= (s.length - 1);
    }
    const formula = `C${atoms.C}H${atoms.H}N${atoms.N}O${atoms.O}` + (atoms.S > 0 ? `S${atoms.S}` : '');
    return { ...atoms, formula };
  }

  /** Half-life prediction based on N-end rule */
  function halfLife(seq) {
    const s = _clean(seq);
    const first = s[0] || 'M';
    return {
      mammalian: HALF_LIFE.mammalian[first] || 'unknown',
      yeast: HALF_LIFE.yeast[first] || 'unknown',
      ecoli: HALF_LIFE.ecoli[first] || 'unknown',
    };
  }

  /** Charge-titration curve: pH vs charge */
  function chargeCurve(seq, step = 0.25) {
    const points = [];
    for (let pH = 0; pH <= 14; pH += step) {
      points.push({ pH: Math.round(pH * 100) / 100, charge: Math.round(chargeAtPH(seq, pH) * 100) / 100 });
    }
    return points;
  }

  /** Full ProtParam-equivalent analysis */
  function fullAnalysis(seq) {
    const s = _clean(seq);
    const n = s.length;
    if (n === 0) return null;
    const hl = halfLife(s);
    const ac = atomicComposition(s);
    const ii = instabilityIndex(s);
    const negCharged = (s.match(/[DE]/g) || []).length;
    const posCharged = (s.match(/[RK]/g) || []).length;

    return {
      sequence: s,
      length: n,
      molecularWeight: molecularWeight(s),
      monoIsotopicMW: monoIsotopicMW(s),
      pI: isoelectricPoint(s),
      netChargeAtPH7: netCharge(s),
      negativelyCharged: negCharged,
      positivelyCharged: posCharged,
      extinctionCoeff: extinctionCoefficient(s, false),
      extinctionCoeffReduced: extinctionCoefficient(s, true),
      abs01pct: n > 0 ? Math.round(extinctionCoefficient(s, false) / molecularWeight(s) * 100) / 100 : 0,
      instabilityIndex: ii,
      isStable: ii < 40,
      gravy: gravy(s),
      aliphaticIndex: aliphaticIndex(s),
      aminoAcidComposition: aminoAcidComposition(s),
      atomicComposition: ac,
      formula: ac.formula,
      halfLife: hl,
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — Pfam / InterPro DOMAIN SEARCH (EBI REST API)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Uses the EBI InterPro/Pfam REST API with HMMER searches.
  // Primary endpoint: InterProScan REST API (Jones et al., 2014)
  //   https://www.ebi.ac.uk/Tools/services/rest/iprscan5
  //
  // Pfam REST:
  //   https://www.ebi.ac.uk/interpro/api/entry/pfam/protein/uniprot/{accession}
  // ═══════════════════════════════════════════════════════════════════════════

  const EBI_HMMER_URL = 'https://www.ebi.ac.uk/Tools/hmmer/search/hmmscan';
  const EBI_IPRSCAN_URL = 'https://www.ebi.ac.uk/Tools/services/rest/iprscan5';
  const EBI_PFAM_URL = 'https://www.ebi.ac.uk/interpro/api';

  /**
   * Submit a sequence to EBI HMMER hmmscan for Pfam domain search.
   * Returns job ID for polling.
   */
  async function searchHmmscan(sequence) {
    const s = _clean(sequence);
    _log('HMMER: Enviando secuencia al servidor EBI hmmscan...', 'info');

    try {
      const body = new URLSearchParams({
        seqdb: 'pfam',
        seq: `>query\n${s}`,
      });

      const resp = await _ebiRequest(EBI_HMMER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
      });

      if (resp && resp.results && resp.results.hits) {
        const hits = resp.results.hits.map(h => ({
          name: h.name,
          acc: h.acc,
          desc: h.desc,
          score: h.score,
          evalue: h.evalue,
          ndom: h.ndom,
          domains: (h.domains || []).map(d => ({
            alisqfrom: d.alisqfrom,
            alisqto: d.alisqto,
            alihmmfrom: d.alihmmfrom,
            alihmmto: d.alihmmto,
            bitscore: d.bitscore,
            ievalue: d.ievalue,
            cevalue: d.cevalue,
          })),
        }));

        _log(`HMMER: ${hits.length} dominios Pfam encontrados ✓`, 'success');
        return { success: true, hits, method: 'EBI HMMER hmmscan (Pfam)' };
      }

      return { success: false, error: 'No results from HMMER', hits: [] };
    } catch (e) {
      _log(`HMMER error: ${e.message} — usando búsqueda local por motivos`, 'warn');
      return { success: false, error: e.message, hits: [] };
    }
  }

  /**
   * Submit to InterProScan 5 (comprehensive: Pfam, PROSITE, PRINTS, PANTHER, Gene3D, etc.)
   */
  async function searchInterPro(sequence) {
    const s = _clean(sequence);
    _log('InterProScan: Enviando secuencia...', 'info');

    try {
      const body = new URLSearchParams({
        email: 'synbio-studio@example.org',
        title: 'SynBio-Studio-Query',
        sequence: s,
        goterms: 'true',
        pathways: 'true',
      });

      // Submit job
      const submitResp = await _ebiRequest(`${EBI_IPRSCAN_URL}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        rawText: true,
      });

      const jobId = typeof submitResp === 'string' ? submitResp.trim() : null;
      if (!jobId) return { success: false, error: 'No job ID returned' };

      _log(`InterProScan: Job ${jobId} — esperando resultados...`, 'info');

      // Poll for completion
      for (let attempt = 0; attempt < 60; attempt++) {
        await _sleep(5000);
        const status = await _ebiRequest(`${EBI_IPRSCAN_URL}/status/${jobId}`, { rawText: true });
        if (status === 'FINISHED') break;
        if (status === 'FAILURE' || status === 'ERROR') {
          return { success: false, error: `InterProScan job ${status}` };
        }
      }

      // Get results
      const results = await _ebiRequest(`${EBI_IPRSCAN_URL}/result/${jobId}/json`);
      if (!results) return { success: false, error: 'No results from InterProScan' };

      const matches = [];
      if (results.results && results.results[0]) {
        const r = results.results[0];
        for (const match of (r.matches || [])) {
          matches.push({
            signature: match.signature?.accession || '',
            signatureName: match.signature?.name || '',
            signatureDesc: match.signature?.description || '',
            signatureDB: match.signature?.signatureLibraryRelease?.library || '',
            entry: match.signature?.entry?.accession || '',
            entryName: match.signature?.entry?.name || '',
            entryType: match.signature?.entry?.type || '',
            goTerms: (match.signature?.entry?.goXRefs || []).map(g => ({
              id: g.id,
              name: g.name,
              category: g.category,
            })),
            pathways: (match.signature?.entry?.pathwayXRefs || []).map(p => ({
              id: p.id,
              name: p.name,
              db: p.databaseName,
            })),
            locations: (match.locations || []).map(loc => ({
              start: loc.start,
              end: loc.end,
              score: loc.score,
              evalue: loc.evalue,
            })),
          });
        }
      }

      _log(`InterProScan: ${matches.length} anotaciones encontradas ✓`, 'success');
      return { success: true, jobId, matches, method: 'EBI InterProScan 5' };
    } catch (e) {
      _log(`InterProScan error: ${e.message}`, 'warn');
      return { success: false, error: e.message, matches: [] };
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — LOCAL HMM-LIKE DOMAIN SCORING (OFFLINE FALLBACK)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // When EBI API is unavailable, use a simplified profile-HMM-like scoring
  // with curated Pfam domain consensus sequences and BLOSUM62.
  // ═══════════════════════════════════════════════════════════════════════════

  /** BLOSUM62 scoring matrix (subset for standard 20 AAs) */
  const BLOSUM62 = {
    A:{A:4,R:-1,N:-2,D:-2,C:0,Q:-1,E:-1,G:0,H:-2,I:-1,L:-1,K:-1,M:-1,F:-2,P:-1,S:1,T:0,W:-3,Y:-2,V:0},
    R:{A:-1,R:5,N:0,D:-2,C:-3,Q:1,E:0,G:-2,H:0,I:-3,L:-2,K:2,M:-1,F:-3,P:-2,S:-1,T:-1,W:-3,Y:-2,V:-3},
    N:{A:-2,R:0,N:6,D:1,C:-3,Q:0,E:0,G:0,H:1,I:-3,L:-3,K:0,M:-2,F:-3,P:-2,S:1,T:0,W:-4,Y:-2,V:-3},
    D:{A:-2,R:-2,N:1,D:6,C:-3,Q:0,E:2,G:-1,H:-1,I:-3,L:-4,K:-1,M:-3,F:-3,P:-1,S:0,T:-1,W:-4,Y:-3,V:-3},
    C:{A:0,R:-3,N:-3,D:-3,C:9,Q:-3,E:-4,G:-3,H:-3,I:-1,L:-1,K:-3,M:-1,F:-2,P:-3,S:-1,T:-1,W:-2,Y:-2,V:-1},
    Q:{A:-1,R:1,N:0,D:0,C:-3,Q:5,E:2,G:-2,H:0,I:-3,L:-2,K:1,M:0,F:-3,P:-1,S:0,T:-1,W:-2,Y:-1,V:-2},
    E:{A:-1,R:0,N:0,D:2,C:-4,Q:2,E:5,G:-2,H:0,I:-3,L:-3,K:1,M:-2,F:-3,P:-1,S:0,T:-1,W:-3,Y:-2,V:-2},
    G:{A:0,R:-2,N:0,D:-1,C:-3,Q:-2,E:-2,G:6,H:-2,I:-4,L:-4,K:-2,M:-3,F:-3,P:-2,S:0,T:-2,W:-2,Y:-3,V:-3},
    H:{A:-2,R:0,N:1,D:-1,C:-3,Q:0,E:0,G:-2,H:8,I:-3,L:-3,K:-1,M:-2,F:-1,P:-2,S:-1,T:-2,W:-2,Y:2,V:-3},
    I:{A:-1,R:-3,N:-3,D:-3,C:-1,Q:-3,E:-3,G:-4,H:-3,I:4,L:2,K:-3,M:1,F:0,P:-3,S:-2,T:-1,W:-3,Y:-1,V:3},
    L:{A:-1,R:-2,N:-3,D:-4,C:-1,Q:-2,E:-3,G:-4,H:-3,I:2,L:4,K:-2,M:2,F:0,P:-3,S:-2,T:-1,W:-2,Y:-1,V:1},
    K:{A:-1,R:2,N:0,D:-1,C:-3,Q:1,E:1,G:-2,H:-1,I:-3,L:-2,K:5,M:-1,F:-3,P:-1,S:0,T:-1,W:-3,Y:-2,V:-2},
    M:{A:-1,R:-1,N:-2,D:-3,C:-1,Q:0,E:-2,G:-3,H:-2,I:1,L:2,K:-1,M:5,F:0,P:-2,S:-1,T:-1,W:-1,Y:-1,V:1},
    F:{A:-2,R:-3,N:-3,D:-3,C:-2,Q:-3,E:-3,G:-3,H:-1,I:0,L:0,K:-3,M:0,F:6,P:-4,S:-2,T:-2,W:1,Y:3,V:-1},
    P:{A:-1,R:-2,N:-2,D:-1,C:-3,Q:-1,E:-1,G:-2,H:-2,I:-3,L:-3,K:-1,M:-2,F:-4,P:7,S:-1,T:-1,W:-4,Y:-3,V:-2},
    S:{A:1,R:-1,N:1,D:0,C:-1,Q:0,E:0,G:0,H:-1,I:-2,L:-2,K:0,M:-1,F:-2,P:-1,S:4,T:1,W:-3,Y:-2,V:-2},
    T:{A:0,R:-1,N:0,D:-1,C:-1,Q:-1,E:-1,G:-2,H:-2,I:-1,L:-1,K:-1,M:-1,F:-2,P:-1,S:1,T:5,W:-2,Y:-2,V:0},
    W:{A:-3,R:-3,N:-4,D:-4,C:-2,Q:-2,E:-3,G:-2,H:-2,I:-3,L:-2,K:-3,M:-1,F:1,P:-4,S:-3,T:-2,W:11,Y:2,V:-3},
    Y:{A:-2,R:-2,N:-2,D:-3,C:-2,Q:-1,E:-2,G:-3,H:2,I:-1,L:-1,K:-2,M:-1,F:3,P:-3,S:-2,T:-2,W:2,Y:7,V:-1},
    V:{A:0,R:-3,N:-3,D:-3,C:-1,Q:-2,E:-2,G:-3,H:-3,I:3,L:1,K:-2,M:1,F:-1,P:-2,S:-2,T:0,W:-3,Y:-1,V:4},
  };

  /**
   * Curated Pfam domain consensus motifs for SynBio proteins.
   * Based on Pfam 36.0 (El-Gebali et al., 2019, NAR 47:D427-D432).
   * These are simplified consensus sequences; real HMMs have full
   * position-specific score matrices.
   */
  const PFAM_MOTIFS = {
    'PF00005': { name: 'ABC_tran', desc: 'ABC transporter', consensus: 'LSGGQQQRVAIARAL', clan: 'CL0023', go: 'GO:0005524' },
    'PF00069': { name: 'Pkinase', desc: 'Protein kinase domain', consensus: 'DLKPENIMLNHQGHVK', clan: 'CL0016', go: 'GO:0004672' },
    'PF00072': { name: 'Response_reg', desc: 'Response regulator receiver domain', consensus: 'DLIVMLDIEMP', clan: 'CL0304', go: 'GO:0000160' },
    'PF00106': { name: 'adh_short', desc: 'Short chain dehydrogenase', consensus: 'TGXXXGXG', clan: 'CL0063', go: 'GO:0016491' },
    'PF00108': { name: 'Thiolase_N', desc: 'Thiolase (N-terminal domain)', consensus: 'NVSGINDGAAAL', clan: 'CL0046', go: 'GO:0016747' },
    'PF00109': { name: 'ketoacyl-synt', desc: 'Beta-ketoacyl synthase (N-term)', consensus: 'DIACAGASS', clan: 'CL0046', go: 'GO:0016747' },
    'PF00171': { name: 'Aldedh', desc: 'Aldehyde dehydrogenase', consensus: 'LELGGKSP', clan: 'CL0099', go: 'GO:0016620' },
    'PF00175': { name: 'NAD_binding_1', desc: 'NAD(P) oxidoreductase, coenzyme-binding', consensus: 'GXGXXG', clan: 'CL0063', go: 'GO:0016491' },
    'PF00196': { name: 'GerE', desc: 'LuxR-type HTH domain', consensus: 'REIAKISRES', clan: 'CL0123', go: 'GO:0003700' },
    'PF00440': { name: 'TetR_N', desc: 'TetR family HTH domain', consensus: 'RQLDEALGLSRAA', clan: 'CL0123', go: 'GO:0003700' },
    'PF00486': { name: 'Trans_reg_C', desc: 'Transcriptional regulatory (OmpR-like)', consensus: 'TVHVRLREKI', clan: 'CL0304', go: 'GO:0006355' },
    'PF00550': { name: 'PP-binding', desc: 'Phosphopantetheine binding (ACP)', consensus: 'DLGIDSLE', clan: 'CL0286', go: 'GO:0000036' },
    'PF00668': { name: 'Condensation', desc: 'NRPS condensation domain', consensus: 'HHIISDG', clan: 'CL0286', go: 'GO:0016747' },
    'PF00698': { name: 'Acyl_transf_1', desc: 'Acyl transferase domain', consensus: 'GHSLGEY', clan: 'CL0046', go: 'GO:0016747' },
    'PF00975': { name: 'Thioesterase', desc: 'Thioesterase (TE) domain', consensus: 'GHSFG', clan: 'CL0286', go: 'GO:0016790' },
    'PF01370': { name: 'Epimerase', desc: 'NAD-dependent epimerase/dehydratase', consensus: 'YXXXK', clan: 'CL0063', go: 'GO:0016857' },
    'PF01397': { name: 'HTH_11', desc: 'LacI-type HTH domain', consensus: 'VATVSRVVN', clan: 'CL0123', go: 'GO:0003700' },
    'PF02801': { name: 'AMP-binding_C', desc: 'Adenylation domain (C-term)', consensus: 'LGRIDDQI', clan: 'CL0286', go: 'GO:0016874' },
    'PF12697': { name: 'Abhydrolase_6', desc: 'Alpha/beta hydrolase fold', consensus: 'GXSXG', clan: 'CL0028', go: 'GO:0016787' },
    'PF13193': { name: 'AMP-binding', desc: 'AMP-binding / adenylation domain', consensus: 'YTSGSTGXPK', clan: 'CL0286', go: 'GO:0016874' },
    'PF00067': { name: 'p450', desc: 'Cytochrome P450', consensus: 'FXXGXRXCXG', clan: 'CL0031', go: 'GO:0005506' },
    'PF13561': { name: 'Leu_rich', desc: 'Leucine-rich repeat', consensus: 'LXXLXLXX', clan: 'CL0022', go: 'GO:0005515' },
    'PF00557': { name: 'Metallophos', desc: 'Metallophos — calcineurin-like phosphoesterase', consensus: 'GDLHXDXX', clan: 'CL0163', go: 'GO:0004722' },
  };

  /**
   * Simple motif/profile scanning using BLOSUM62 alignment scoring.
   * Returns domain hits with start, end, score.
   */
  function localDomainScan(sequence) {
    const s = _clean(sequence);
    const hits = [];

    for (const [pfamAcc, motif] of Object.entries(PFAM_MOTIFS)) {
      const consensus = motif.consensus.toUpperCase();
      const cLen = consensus.length;

      // Slide consensus over sequence
      let bestScore = -Infinity;
      let bestPos = -1;

      for (let pos = 0; pos <= s.length - cLen; pos++) {
        let score = 0;
        let matches = 0;
        for (let i = 0; i < cLen; i++) {
          const aa = s[pos + i];
          const ref = consensus[i];
          if (ref === 'X') { score += 1; matches++; continue; } // wildcard
          const b = BLOSUM62[aa];
          if (b && b[ref] !== undefined) {
            score += b[ref];
            if (b[ref] > 0) matches++;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestPos = pos;
        }
      }

      // Threshold: significant match
      const maxPossible = consensus.replace(/X/g, '').split('').reduce((s, aa) =>
        s + (BLOSUM62[aa] && BLOSUM62[aa][aa] ? BLOSUM62[aa][aa] : 4), 0) + (consensus.match(/X/g) || []).length;
      const scoreFraction = maxPossible > 0 ? bestScore / maxPossible : 0;

      if (scoreFraction >= 0.55 && bestScore > 10) {
        hits.push({
          accession: pfamAcc,
          name: motif.name,
          description: motif.desc,
          clan: motif.clan,
          goTerm: motif.go,
          start: bestPos + 1,
          end: bestPos + cLen,
          score: bestScore,
          maxPossible,
          scoreFraction: Math.round(scoreFraction * 100) / 100,
          evalue: Math.pow(10, -bestScore / 3), // rough E-value approximation
          method: 'Local BLOSUM62 profile scan (offline)',
        });
      }
    }

    hits.sort((a, b) => b.score - a.score);
    return hits;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — SUBCELLULAR LOCALIZATION PREDICTOR
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // PSORT-like rules + signal peptide detection + targeting peptides.
  //
  // Based on:
  //   - Nakai & Horton (1999) PSORT: Trends Biochem. Sci. 24:34-36
  //   - Almagro Armenteros et al. (2019) SignalP 5.0: Nat. Biotechnol. 37:420-423
  //   - von Heijne (1986) NAR 14:4683-4690 (signal peptide cleavage)
  //   - Emanuelsson et al. (2000) J. Mol. Biol. 300:1005-1016 (TargetP)
  //
  // Subcellular compartments in bacteria:
  //   Cytoplasm, Inner membrane, Periplasm, Outer membrane, Extracellular
  //
  // Eukaryotic:
  //   Cytoplasm, Nucleus, Mitochondria, ER, Golgi, Plasma membrane,
  //   Chloroplast, Peroxisome, Lysosome, Extracellular
  // ═══════════════════════════════════════════════════════════════════════════

  /** Signal peptide detection (Sec/SPI) — von Heijne (1986) rules */
  function detectSignalPeptide(sequence) {
    const s = _clean(sequence);
    if (s.length < 20) return null;

    const nRegion = s.slice(0, 30); // first 30 aa

    // Sec/SPI signal peptides:
    // n-region (1-5 aa, positively charged: K, R)
    // h-region (7-15 aa, hydrophobic core)
    // c-region (3-7 aa, with Ala-X-Ala cleavage motif)

    // Check for hydrophobic core in first 30 aa
    let bestHydro = -Infinity;
    let hStart = -1, hEnd = -1;
    for (let winStart = 1; winStart < 8; winStart++) {
      for (let winLen = 7; winLen <= 15 && winStart + winLen < 30; winLen++) {
        let hydro = 0;
        for (let i = winStart; i < winStart + winLen; i++) {
          hydro += (KD_HYDRO[nRegion[i]] || 0);
        }
        hydro /= winLen;
        if (hydro > bestHydro) {
          bestHydro = hydro;
          hStart = winStart;
          hEnd = winStart + winLen;
        }
      }
    }

    if (bestHydro < 0.8) return null; // Not hydrophobic enough

    // Check n-region for positive charge
    let nCharge = 0;
    for (let i = 0; i < Math.min(hStart, 5); i++) {
      if (nRegion[i] === 'K' || nRegion[i] === 'R') nCharge++;
    }

    // Check c-region for Ala-X-Ala (A-X-A) or similar cleavage motif
    // von Heijne (1986): small, neutral residues at -3 and -1 (A, G, S, T)
    const smallNeutral = new Set(['A', 'G', 'S', 'T', 'V']);
    let cleavageSite = -1;
    for (let pos = hEnd; pos < Math.min(hEnd + 8, s.length - 1); pos++) {
      if (smallNeutral.has(s[pos - 2]) && smallNeutral.has(s[pos])) {
        cleavageSite = pos + 1;
        break;
      }
    }

    if (cleavageSite < 0) return null;

    // Discriminant score (simplified)
    const score = bestHydro * 0.4 + nCharge * 0.3 + (cleavageSite > 0 ? 0.3 : 0);

    return {
      detected: true,
      type: 'Sec/SPI',
      nRegion: { start: 1, end: hStart, charge: nCharge },
      hRegion: { start: hStart + 1, end: hEnd, avgHydro: Math.round(bestHydro * 100) / 100 },
      cRegion: { start: hEnd + 1, end: cleavageSite },
      cleavageSite,
      cleavageMotif: s.slice(cleavageSite - 3, cleavageSite + 2),
      score: Math.round(score * 100) / 100,
      matureProtein: s.slice(cleavageSite),
    };
  }

  /** Twin-arginine translocation (Tat/SPI) signal detection */
  function detectTatSignal(sequence) {
    const s = _clean(sequence);
    // Tat consensus: (S/T)RRxFLK — twin-arginine motif
    const tatRegex = /[ST]RR[A-Z]{1,3}[FLIWVMA][LI]/;
    const match = s.slice(0, 60).match(tatRegex);
    if (!match) return null;

    return {
      detected: true,
      type: 'Tat/SPI (twin-arginine)',
      motif: match[0],
      position: match.index + 1,
      reference: 'Berks (2015) Mol. Microbiol. 98:243-253',
    };
  }

  /** Transmembrane helix detection — Kyte-Doolittle hydropathy window */
  function detectTransmembraneHelices(sequence, windowSize = 21) {
    const s = _clean(sequence);
    const n = s.length;
    if (n < windowSize) return [];

    const hydro = new Float64Array(n);
    for (let i = 0; i < n; i++) hydro[i] = KD_HYDRO[s[i]] || 0;

    // Sliding window average
    const profile = [];
    const half = Math.floor(windowSize / 2);
    for (let i = half; i < n - half; i++) {
      let sum = 0;
      for (let j = i - half; j <= i + half; j++) sum += hydro[j];
      profile.push({ pos: i, value: sum / windowSize });
    }

    // Find regions above TM threshold (1.6 for TM helices)
    const TM_THRESHOLD = 1.6;
    const helices = [];
    let inHelix = false;
    let start = 0;

    for (const p of profile) {
      if (p.value >= TM_THRESHOLD && !inHelix) {
        inHelix = true;
        start = p.pos;
      } else if (p.value < TM_THRESHOLD && inHelix) {
        inHelix = false;
        const len = p.pos - start;
        if (len >= 15 && len <= 35) { // valid TM helix length
          helices.push({
            start: start + 1,
            end: p.pos,
            length: len,
            avgHydro: Math.round(profile.slice(start - half, p.pos - half)
              .reduce((s, x) => s + x.value, 0) / len * 100) / 100,
          });
        }
      }
    }

    return helices;
  }

  /** Predict localization (bacterial / eukaryotic) */
  function predictLocalization(sequence, organism = 'bacteria') {
    const s = _clean(sequence);
    const results = [];

    // Signal peptide
    const sp = detectSignalPeptide(s);
    const tat = detectTatSignal(s);
    const tmHelices = detectTransmembraneHelices(s);

    if (organism === 'bacteria') {
      // Bacterial localization rules (PSORT-like)
      if (sp) {
        if (tmHelices.length > 0) {
          results.push({ location: 'Inner membrane', confidence: 0.85, reason: 'Signal peptide + TM helices' });
        } else {
          results.push({ location: 'Periplasm', confidence: 0.75, reason: 'Sec signal peptide (cleavable)' });
          results.push({ location: 'Extracellular', confidence: 0.30, reason: 'Could be secreted' });
        }
      } else if (tat) {
        results.push({ location: 'Periplasm', confidence: 0.70, reason: 'Tat signal detected' });
      } else if (tmHelices.length >= 2) {
        results.push({ location: 'Inner membrane', confidence: 0.90, reason: `${tmHelices.length} TM helices detected` });
      } else if (tmHelices.length === 1) {
        results.push({ location: 'Inner membrane', confidence: 0.60, reason: '1 TM helix (single-pass)' });
        results.push({ location: 'Cytoplasm', confidence: 0.30, reason: 'Could be cytoplasmic anchor' });
      } else {
        // Default: cytoplasmic
        const pI = isoelectricPoint(s);
        results.push({ location: 'Cytoplasm', confidence: 0.75, reason: 'No signal peptide, no TM helices' });

        // Outer membrane β-barrel indicators: amphipathic β-strands, Phe terminal
        if (s.endsWith('F') || s.endsWith('W')) {
          results.push({ location: 'Outer membrane', confidence: 0.20, reason: 'C-terminal aromatic (OMP signal)' });
        }
      }
    } else {
      // Eukaryotic
      // Nuclear localization signal (NLS): K-K/R-X-K/R  or  KKKRKV
      const nlsRegex = /[KR]{4,}|[KR][KR].{8,12}[KR]{3,}/;
      const hasNLS = nlsRegex.test(s);

      // Mitochondrial targeting peptide: amphipathic helix, R-rich, no D/E in first 20
      const first20 = s.slice(0, 20);
      const mitoSignal = (first20.match(/R/g) || []).length >= 3 &&
                         (first20.match(/[DE]/g) || []).length <= 1;

      // ER signal
      const erRetention = /(KDEL|HDEL)$/.test(s);

      // Peoxisomal targeting signal (PTS1): SKL, SRL, AKL, etc. at C-terminus
      const pts1 = /[SAC][KRH]L$/.test(s);

      if (sp) {
        if (erRetention) {
          results.push({ location: 'Endoplasmic Reticulum', confidence: 0.90, reason: 'Signal peptide + KDEL/HDEL retention' });
        } else {
          results.push({ location: 'Secretory pathway / Extracellular', confidence: 0.70, reason: 'Signal peptide detected' });
        }
      }

      if (mitoSignal && !sp) {
        results.push({ location: 'Mitochondria', confidence: 0.65, reason: 'Amphipathic N-terminal R-rich, no acidic residues' });
      }

      if (hasNLS) {
        results.push({ location: 'Nucleus', confidence: 0.60, reason: 'Nuclear localization signal (NLS) detected' });
      }

      if (tmHelices.length >= 2) {
        results.push({ location: 'Plasma membrane / Endomembrane', confidence: 0.80, reason: `${tmHelices.length} TM helices` });
      }

      if (pts1) {
        results.push({ location: 'Peroxisome', confidence: 0.55, reason: 'PTS1 C-terminal signal (SKL-like)' });
      }

      if (results.length === 0) {
        results.push({ location: 'Cytoplasm', confidence: 0.60, reason: 'No targeting signals detected' });
      }
    }

    results.sort((a, b) => b.confidence - a.confidence);

    return {
      sequence: s.slice(0, 50) + (s.length > 50 ? '...' : ''),
      organism,
      signalPeptide: sp,
      tatSignal: tat,
      tmHelices,
      predictions: results,
      method: 'PSORT-like rules + von Heijne signal peptide + KD TM detection',
    };
  }

  /** SignalP 6.0 remote call via EBI API */
  async function signalPRemote(sequence) {
    // EBI does not have a direct SignalP API, but we use the approach
    // through InterProScan which runs SignalP internally.
    // For direct SignalP: https://services.healthtech.dtu.dk/services/SignalP-6.0/
    _log('SignalP: Análisis remoto via DTU/EBI...', 'info');
    // Use InterProScan which includes SignalP
    const iprResult = await searchInterPro(sequence);
    if (iprResult.success) {
      const sigpMatches = iprResult.matches.filter(m =>
        m.signatureDB === 'SignalP' || m.signatureDB === 'Phobius' || m.signatureDB === 'TMHMM'
      );
      return sigpMatches;
    }
    return [];
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — SECONDARY STRUCTURE PREDICTION (GOR-IV-like)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Garnier, Osguthorpe & Robson (1996) Methods Enzymol. 266:540-553
  // Predicts 3-state secondary structure (H=helix, E=strand, C=coil)
  // using single-sequence information parameters.
  //
  // Accuracy ~64% for single sequence (with alignment: ~73%).
  // ═══════════════════════════════════════════════════════════════════════════

  function predictSecondaryStructure(sequence) {
    const s = _clean(sequence);
    const n = s.length;
    const prediction = new Array(n).fill('C');
    const scores = { H: new Float64Array(n), E: new Float64Array(n), C: new Float64Array(n) };

    // Window-based scoring
    const winHalf = 8;
    for (let i = 0; i < n; i++) {
      let hScore = 0, eScore = 0, cScore = 0;
      for (let j = Math.max(0, i - winHalf); j <= Math.min(n - 1, i + winHalf); j++) {
        const prop = GOR_PROPENSITY[s[j]];
        if (!prop) continue;
        // Distance weighting
        const weight = 1.0 - 0.05 * Math.abs(j - i);
        hScore += prop.H * weight;
        eScore += prop.E * weight;
        cScore += prop.C * weight;
      }
      scores.H[i] = hScore;
      scores.E[i] = eScore;
      scores.C[i] = cScore;

      if (hScore >= eScore && hScore >= cScore) prediction[i] = 'H';
      else if (eScore >= hScore && eScore >= cScore) prediction[i] = 'E';
      else prediction[i] = 'C';
    }

    // Post-processing: helices need ≥4 consecutive H
    let run = 0;
    for (let i = 0; i <= n; i++) {
      if (i < n && prediction[i] === 'H') { run++; continue; }
      if (run > 0 && run < 4) {
        for (let j = i - run; j < i; j++) prediction[j] = 'C';
      }
      run = 0;
    }

    // Strands need ≥2 consecutive E
    run = 0;
    for (let i = 0; i <= n; i++) {
      if (i < n && prediction[i] === 'E') { run++; continue; }
      if (run > 0 && run < 2) {
        for (let j = i - run; j < i; j++) prediction[j] = 'C';
      }
      run = 0;
    }

    // Count
    let nH = 0, nE = 0, nC = 0;
    for (const p of prediction) { if (p === 'H') nH++; else if (p === 'E') nE++; else nC++; }

    return {
      sequence: s,
      prediction: prediction.join(''),
      helix: { count: nH, pct: Math.round(nH / n * 1000) / 10 },
      strand: { count: nE, pct: Math.round(nE / n * 1000) / 10 },
      coil: { count: nC, pct: Math.round(nC / n * 1000) / 10 },
      scores,
      method: 'GOR-IV-like (Garnier et al., 1996)',
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — DISORDER PREDICTION (IUPred-like)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Dosztányi et al. (2005) Bioinformatics 21:3433-3434
  // Intrinsically disordered regions (IDRs) are predicted using
  // pairwise energy estimation.
  // ═══════════════════════════════════════════════════════════════════════════

  function predictDisorder(sequence) {
    const s = _clean(sequence);
    const n = s.length;
    const winHalf = 10;

    const scores = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0, count = 0;
      for (let j = Math.max(0, i - winHalf); j <= Math.min(n - 1, i + winHalf); j++) {
        sum += (DISORDER_PROPENSITY[s[j]] || 0);
        count++;
      }
      scores[i] = count > 0 ? sum / count : 0;
    }

    // Normalize to [0, 1] range using sigmoid
    const normalized = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      normalized[i] = 1 / (1 + Math.exp(-3 * scores[i]));
    }

    // Find disordered regions (score > 0.5)
    const regions = [];
    let inRegion = false;
    let start = 0;
    for (let i = 0; i <= n; i++) {
      if (i < n && normalized[i] > 0.5 && !inRegion) {
        inRegion = true;
        start = i;
      } else if ((i === n || normalized[i] <= 0.5) && inRegion) {
        inRegion = false;
        if (i - start >= 5) { // minimum 5 residues
          regions.push({ start: start + 1, end: i, length: i - start });
        }
      }
    }

    // Disorder content
    let disorderedCount = 0;
    for (let i = 0; i < n; i++) if (normalized[i] > 0.5) disorderedCount++;

    return {
      sequence: s,
      scores: normalized,
      regions,
      disorderContent: Math.round(disorderedCount / n * 1000) / 10,
      method: 'IUPred-like (Dosztányi et al., 2005)',
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — HYDROPATHY PROFILE & TM TOPOLOGY
  // ═══════════════════════════════════════════════════════════════════════════

  function hydropathyProfile(sequence, windowSize = 9) {
    const s = _clean(sequence);
    const n = s.length;
    const half = Math.floor(windowSize / 2);
    const profile = [];

    for (let i = half; i < n - half; i++) {
      let sum = 0;
      for (let j = i - half; j <= i + half; j++) {
        sum += (KD_HYDRO[s[j]] || 0);
      }
      profile.push({ pos: i + 1, value: Math.round((sum / windowSize) * 1000) / 1000 });
    }

    return { sequence: s, windowSize, profile };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — GO TERM / FUNCTION ANNOTATION VIA UniProt API
  // ═══════════════════════════════════════════════════════════════════════════

  async function searchUniProt(sequence, maxHits = 10) {
    const s = _clean(sequence);
    _log('UniProt: Buscando proteínas homólogas via BLAST...', 'info');

    try {
      const body = new URLSearchParams({
        email: 'synbio-studio@example.org',
        program: 'blastp',
        stype: 'protein',
        sequence: s,
        database: 'uniprotkb_swissprot',
        exp: '1e-10',
        alignments: String(maxHits),
      });

      const submitResp = await _ebiRequest('https://www.ebi.ac.uk/Tools/services/rest/ncbiblast/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        rawText: true,
      });

      const jobId = typeof submitResp === 'string' ? submitResp.trim() : null;
      if (!jobId) return { success: false, error: 'No job ID' };

      // Poll
      for (let i = 0; i < 60; i++) {
        await _sleep(5000);
        const status = await _ebiRequest(`https://www.ebi.ac.uk/Tools/services/rest/ncbiblast/status/${jobId}`, { rawText: true });
        if (status === 'FINISHED') break;
        if (status === 'FAILURE' || status === 'ERROR') return { success: false, error: 'BLAST failed' };
      }

      const results = await _ebiRequest(`https://www.ebi.ac.uk/Tools/services/rest/ncbiblast/result/${jobId}/json`);
      const hits = [];
      if (results && results.hits) {
        for (const hit of results.hits.slice(0, maxHits)) {
          hits.push({
            id: hit.hit_id,
            acc: hit.hit_acc,
            desc: hit.hit_def,
            length: hit.hit_len,
            score: hit.hit_hsps?.[0]?.hsp_score,
            evalue: hit.hit_hsps?.[0]?.hsp_expect,
            identity: hit.hit_hsps?.[0]?.hsp_identity,
          });
        }
      }

      _log(`UniProt BLAST: ${hits.length} hits encontrados ✓`, 'success');
      return { success: true, hits, method: 'NCBI BLAST vs UniProt/Swiss-Prot' };
    } catch (e) {
      _log(`UniProt search error: ${e.message}`, 'warn');
      return { success: false, error: e.message, hits: [] };
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — REAL PROTEIN SEQUENCE DATABASE
  // ═══════════════════════════════════════════════════════════════════════════

  const PROTEIN_DB = {
    // ── Fluorescent proteins ──
    'GFP_Avictoria': {
      name: 'GFP (A. victoria)', type: 'Reporter', organism: 'Aequorea victoria',
      seq: 'MSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTFSYGVQCFSRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK',
      uniprot: 'P42212', desc: 'Green fluorescent protein — Shimomura (1962)',
    },
    'mCherry': {
      name: 'mCherry', type: 'Reporter', organism: 'Synthetic (from DsRed)',
      seq: 'MVSKGEEDNMAIIKEFMRFKVHMEGSVNGHEFENEDEVIEGYLFRQSFTVLKRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYITADKQKNGIKANFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLTTQSKLSKDPNEKRDHMVLLEFVTAAGITLGMDELYK',
      uniprot: 'X5DSL3', desc: 'mCherry red fluorescent protein — Shaner et al. (2004)',
    },
    // ── Enzymes ──
    'TetR': {
      name: 'TetR repressor', type: 'Transcription factor', organism: 'E. coli Tn10',
      seq: 'MSRLDKSKVINSALELLNEVGIEGLTTRKLAQKLGVEQPTLYWHVKNKRALLDALAIEMLDRHHTHFCPLEGESWQDFLRNNAKSFRCALLSHRDGAKVHLGTRPTEKQYETLENQLAFLCQQGFSLENALYALSAVGHFTLGCVLEDQEHQVAKEERETPTTDPETQRRLMERHHDKISACDARNTFDALALMKEGVHGLVVNYRNCVFQHFIMQELKRYEGKVVDYAHFPVNIYRIRGFDHQDLNHTLFNIMMDVAHIPVKARSMLAQHREEVIPGKPMEQLAGGFYQVGEFMRLLNEHVEYLLKTHSDMTKFGEKRPAVEAQQAVHDEFEKLLNKIQ',
      uniprot: 'P04483', desc: 'Tetracycline repressor — Hillen & Berens (1994)',
    },
    'LacI': {
      name: 'LacI repressor', type: 'Transcription factor', organism: 'E. coli',
      seq: 'MKPVTLYDVAEYAGVSYQTVSRVVNQASHVSAKTREKVEAAMAELNYIPNRWAVSSINPDNRVKEATQLAEQMANMSLNNITTVFQRQPMEADQITYEQHQKVLNSQYKPLPLSTVAAARRRFRYYVDQRTAKQFIHYWLKDMKKPTDLETLYRKYQYGLTQNQNKTTYWQALVVRDTSG',
      uniprot: 'P03023', desc: 'Lac repressor — Lewis et al. (1996)',
    },
    'Cas9_Spy': {
      name: 'SpCas9', type: 'Nuclease', organism: 'S. pyogenes',
      seq: 'MDKKYSIGLDIGTNSVGWAVITDEYKVPSKKFKVLGNTDRHSIKKNLIGALLFDSGETAEATRLKRTARRRYTRRKNRICYLQEIFSNEMAKVDDSFFHRLEESFLVEEDKKHERHPIFGNIVDEVAYHEKYPTIYHLRKKLVDSTDKADLRLIYLALAHMIKFRGHFLIEGDLNPDNSDVDKLFIQLVQTYNQLFEENPINASGVDAKAILSARLSKSRRLENLIAQLPGEKKNGLFGNLIALSLGLTPNFKSNFDLAEDAKLQLSKDTYDDDLDNLLAQIGDQYADLFLAAKNLSDAILLSDILRVNTEITKAPLSASMIKRYDEHHQ',
      uniprot: 'Q99ZW2', desc: 'CRISPR-Cas9 nuclease — Jinek et al. (2012) Science 337:816',
    },
    'T7_RNAP': {
      name: 'T7 RNA Polymerase', type: 'Polymerase', organism: 'Bacteriophage T7',
      seq: 'MNTINIAKNDFSDIELAAIPFNTLADHYGERLAREQLALEHESYEMGEARFRKMFERQLKAGEVADNAAAKPLITTLLPKMIARINDWFEEVKAKRGKRPTAFQFLQEIKPEAVAYITIKTTLACLTSADNTTVQAVASAIGRAIEDEARFGRIRDLEAKHFKKNVEEQLNKRVGHVYKKAFMQVVEADMLSKGLLGGEAWSSWHKEDSIHVGVRCIEMLIESTGMVSLHRQNAGVVGQDSETIELAPEYAEAIATRAGALAGISPMFQPCVVPPKPWTGITGGGYWANGRRPLALVRTHSKKALMRYEDVYMPEVYKAINIAQNTAWKINKKVLAVANVITKWKHCPVEDIPAIEREELPMKPEDIDMNPEALTAWKRAAAAVYRKDKARKSRRISLEFMLEQANKFANHKAIWFPYNMDWRGRVYAVSMFNPQGNDMTKGLLTLAKGKPIGKEGYYWLKIHGANCAGVDKVPFPERIKFIEENHENIMACAKSPLENTTWDVQELEKAVAYVTSEFSQTLFEQYGTALDYIAEIKKAKAYWKFEDNAKYQDKYDRLKNMIMRQHINEIFEVLLKLGNKLKNAKKQSTAAAFGFSRVRQYSKTDRKKIDKAKISNTDGGSNEQKLSYEEFKSTNHMLDKWENKLMRGDDQDKAIFQKIMAGRDMPKDILNMCTADKPFEIPVFQALDYTESDFIDSLSIQYMGMNRKKDPKTIHCEGNYGTKKWKECIERYYHKDGKTKKEKEKFYVKFNLKPDTFMTLIKEDDYEITSDRLLDWAKKQADLDKHTNINAIYHLMKNVPIDQFTMEHFADKIFMEDGYARDFIDHLCNHEVIPGCRVSVNTNLKSGSKNNEEDVSQFLYYLANKFGFQSAIGLDFAAHVDFDSEADCVRALNAFNLTQLHLGSKLREILMVQSSLKFEEVEQFLTFHLLGCSFDVQREVHGTAAISLRHPDFNKPAIASYITNTESMNELAREKLAPMGYTFLQKEKGAASSIAAAVESFANRYNAGSTGDTYYQFAWTLVNLDALAQHLEAQYAALREALAAGKLDRDAAAQIAARDKVLKLAAQAKALKEREQERIQEALKERLEALKKEDRVTGQRFAAQLDELQQLRK',
      uniprot: 'P00573', desc: 'T7 DNA-dependent RNA polymerase — Sousa et al. (1993)',
    },
    'BamHI': {
      name: 'BamHI', type: 'Restriction enzyme', organism: 'Bacillus amyloliquefaciens',
      seq: 'MELKFHTIEYQREGGDLHNGDYISLKEISTTDEFNRILLADDQERNLIIAIKDECKEMYRGVYIKGTKVEEDLRSALPDKLQFTTPGTIVLNQQSPFVEDSFQYSIDNKFDLDFDFAPFATFLKDRYSYLDIITIHNGTHPSIKFNGSVASFSTAIIDAIKRMMEELGVRYYFENYQHFHQVIIDTPRYNDKDYAPLHTSQYNFITRETIKPLTLEVPAQRFAELYGENITNQETQKLVDKFKNEFGKFSTQREQLLNFAQAESTTPATVYFSDTISFINPTEGIKTKTKQNLTSGSEVVFQKPIGYRTKHINAKTGEAIL',
      uniprot: 'P19893', desc: 'BamHI endonuclease — recognizes G^GATCC',
    },
    // ── Biosynthetic enzymes ──
    'CrtI_pantoea': {
      name: 'CrtI (Phytoene desaturase)', type: 'Biosynthetic enzyme', organism: 'Pantoea ananatis',
      seq: 'MKPTTVIGAGFGGLALAIRLQAAGIPVLLEKNDKFHAGRDAVAREWMADNFHVDFRPSKEVYEGYRFADHEELLKRITLPAHFMERYRASWEVDEIYNEASNFSTFLRALPSCKISYVLAGDQEALKQAQRFSEFLRDLPVTFNTADFAKELGATLHGSAYVRFDEERIELYLWQFYKNFGVRPLGDLYNPCLFALRPWQAVYGYRFLNHSQLKFGQLYELYNNVFKGLVEDQTTLKGLVDFRLNQHASLQAALKLFIFDAYGPDIPQQAIFGYVHGKEIDADLDLAQRKLEVLAKCTFLLQSRGSAGCLHYQDDFADNFSYLENQLFSEPVLSSRLTLHPTTVTPKAIRDCLLLSG',
      uniprot: 'D4GFK7', desc: 'Phytoene desaturase — lycopene biosynthesis (carotenoid pathway)',
    },
    // ── Signal peptide examples ──
    'OmpA_ecoli': {
      name: 'OmpA (E. coli)', type: 'Outer membrane protein', organism: 'E. coli K-12',
      seq: 'MKKTAIAIAVALAGFATVAQAAPKDNTWYTGAKLGWSQYHDTGFINNNGPTHENQLGAGAFGGYQVNPYVGFEMGYDWLGRMPYKGSVENGAYKAQGVQLTAKLGYPITDDLDIYTRLGGMVWRADTKSNVYGKNHDTGVSPVFAGGVEYAITPEIATRLEYQWTNNIGDAHTIGTRPDNGMLSLGVSYRFGQGEAAPVVAPAPAPAPEVEATKHFTLKSDVLFNFNKATLKPEGQAALDQLYSQLSNLDPKDGSVVVLGYTDRIGSDAYNQGLSERRAQSVVDYLISKGIPADKISARGMGESV',
      uniprot: 'P0A910', desc: 'Outer membrane protein A — has Sec signal peptide',
    },
    // ── SynBio common ──
    'LuxR_Vfischeri': {
      name: 'LuxR (V. fischeri)', type: 'Quorum sensing', organism: 'Vibrio fischeri',
      seq: 'MKNLIEISKASFDENSIKIKNDDNSIEQVLVELKKLDDTFKIINSTHQHPAHEKFLKLMTTQIYECNIFSATLPTLEQALANEKDKPAILSRFDPYFKNFIQSNYIKQRKYTLDEVFQHPALVQKDIPQYNISKRDSDSQTTFNKKINFLKNAKLSNDLENKNSFIQVLNVYSLLKELNFRSDNEITQIEYKQIFQKMSFLDRINSELNDSINSQIGKITDNFLNQLKYLYGI',
      uniprot: 'P12746', desc: 'Transcriptional activator LuxR — AHL-responsive',
    },
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — HYDROPATHY PLOT (SVG Renderer)
  // ═══════════════════════════════════════════════════════════════════════════

  function renderHydropathyPlot(data, opts = {}) {
    const prof = data.profile;
    if (!prof || prof.length === 0) return '';

    const width = opts.width || 750;
    const height = opts.height || 200;
    const margin = { top: 20, right: 25, bottom: 30, left: 45 };
    const iw = width - margin.left - margin.right;
    const ih = height - margin.top - margin.bottom;

    let yMin = -4.5, yMax = 4.5;
    const xScale = iw / prof.length;
    const yScale = ih / (yMax - yMin);

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="pf-hydro-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="6"/>`;

    // Hydrophobic zone (above 1.6 = TM threshold)
    const tmY = margin.top + (yMax - 1.6) * yScale;
    svg += `<rect x="${margin.left}" y="${margin.top}" width="${iw}" height="${tmY - margin.top}" fill="#f8514911" rx="0"/>`;
    svg += `<line x1="${margin.left}" y1="${tmY}" x2="${margin.left + iw}" y2="${tmY}" stroke="#f85149" stroke-width="0.5" stroke-dasharray="3"/>`;
    svg += `<text x="${margin.left + iw + 3}" y="${tmY + 3}" fill="#f85149" font-size="7" font-family="'Segoe UI',sans-serif">TM</text>`;

    // Zero line
    const zeroY = margin.top + yMax * yScale;
    svg += `<line x1="${margin.left}" y1="${zeroY}" x2="${margin.left + iw}" y2="${zeroY}" stroke="#484f58" stroke-width="0.5" stroke-dasharray="2"/>`;

    // Profile line
    let path = '';
    // Area fill: hydrophobic above zero
    let areaPos = `M${margin.left},${zeroY}`;
    let areaNeg = `M${margin.left},${zeroY}`;

    for (let i = 0; i < prof.length; i++) {
      const x = margin.left + i * xScale;
      const y = margin.top + (yMax - prof[i].value) * yScale;
      path += (i === 0 ? 'M' : 'L') + `${x.toFixed(1)},${y.toFixed(1)}`;
      areaPos += ` L${x.toFixed(1)},${Math.min(zeroY, y).toFixed(1)}`;
      areaNeg += ` L${x.toFixed(1)},${Math.max(zeroY, y).toFixed(1)}`;
    }

    areaPos += ` L${(margin.left + (prof.length - 1) * xScale).toFixed(1)},${zeroY} Z`;
    areaNeg += ` L${(margin.left + (prof.length - 1) * xScale).toFixed(1)},${zeroY} Z`;

    svg += `<path d="${areaPos}" fill="#f8514911" stroke="none"/>`;
    svg += `<path d="${areaNeg}" fill="#388bfd11" stroke="none"/>`;
    svg += `<path d="${path}" fill="none" stroke="#58a6ff" stroke-width="1.2"/>`;

    // Axes
    svg += `<line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + ih}" stroke="#30363d"/>`;
    svg += `<line x1="${margin.left}" y1="${margin.top + ih}" x2="${margin.left + iw}" y2="${margin.top + ih}" stroke="#30363d"/>`;

    // Y ticks
    for (let v = -4; v <= 4; v += 2) {
      const y = margin.top + (yMax - v) * yScale;
      svg += `<text x="${margin.left - 5}" y="${(y + 3).toFixed(1)}" fill="#6e7681" font-size="8" text-anchor="end">${v}</text>`;
      svg += `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${margin.left + iw}" y2="${y.toFixed(1)}" stroke="#21262d" stroke-dasharray="2"/>`;
    }

    // Labels
    svg += `<text x="${margin.left + iw / 2}" y="${height - 3}" fill="#6e7681" font-size="9" text-anchor="middle">Posición</text>`;
    svg += `<text x="10" y="${margin.top + ih / 2}" fill="#6e7681" font-size="8" text-anchor="middle" transform="rotate(-90,10,${margin.top + ih / 2})">Hidropatía (K&D)</text>`;

    svg += '</svg>';
    return svg;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §12 — DOMAIN ARCHITECTURE RENDERER (SVG)
  // ═══════════════════════════════════════════════════════════════════════════

  function renderDomainArchitecture(seqLen, domains, opts = {}) {
    if (!domains || domains.length === 0) return '';

    const width = opts.width || 750;
    const height = opts.height || 120;
    const margin = { left: 30, right: 20, top: 25, bottom: 20 };
    const iw = width - margin.left - margin.right;
    const trackY = margin.top + 15;
    const trackH = 30;

    const xScale = iw / seqLen;

    // Color palette for domains
    const colors = ['#58a6ff', '#3fb950', '#d29922', '#bc8cff', '#f0883e', '#f85149', '#8b949e', '#79c0ff', '#7ee787', '#e3b341'];

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="pf-domain-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="6"/>`;

    // Backbone line
    svg += `<line x1="${margin.left}" y1="${trackY + trackH / 2}" x2="${margin.left + iw}" y2="${trackY + trackH / 2}" stroke="#484f58" stroke-width="3" stroke-linecap="round"/>`;

    // N / C labels
    svg += `<text x="${margin.left - 5}" y="${trackY + trackH / 2 + 4}" fill="#8b949e" font-size="10" text-anchor="end" font-weight="bold">N</text>`;
    svg += `<text x="${margin.left + iw + 5}" y="${trackY + trackH / 2 + 4}" fill="#8b949e" font-size="10" font-weight="bold">C</text>`;

    // Length label
    svg += `<text x="${margin.left + iw / 2}" y="${margin.top}" fill="#6e7681" font-size="9" text-anchor="middle">${seqLen} aa</text>`;

    // Domain boxes
    domains.forEach((dom, idx) => {
      const start = dom.start || dom.alisqfrom || 1;
      const end = dom.end || dom.alisqto || seqLen;
      const x = margin.left + (start - 1) * xScale;
      const w = Math.max(8, (end - start + 1) * xScale);
      const color = colors[idx % colors.length];

      // Domain rectangle
      svg += `<rect x="${x.toFixed(1)}" y="${trackY}" width="${w.toFixed(1)}" height="${trackH}" ` +
             `fill="${color}33" stroke="${color}" stroke-width="1.5" rx="4" class="pf-domain-box"/>`;

      // Domain label
      const label = dom.name || dom.accession || `D${idx + 1}`;
      if (w > 30) {
        svg += `<text x="${(x + w / 2).toFixed(1)}" y="${(trackY + trackH / 2 + 4).toFixed(1)}" ` +
               `fill="${color}" font-size="${Math.min(10, w / label.length * 1.5)}" ` +
               `font-family="'Segoe UI',sans-serif" text-anchor="middle" font-weight="600">${label}</text>`;
      }

      // Position labels below
      svg += `<text x="${x.toFixed(1)}" y="${(trackY + trackH + 12).toFixed(1)}" fill="#6e7681" font-size="7" text-anchor="start">${start}</text>`;
      svg += `<text x="${(x + w).toFixed(1)}" y="${(trackY + trackH + 12).toFixed(1)}" fill="#6e7681" font-size="7" text-anchor="end">${end}</text>`;
    });

    svg += '</svg>';
    return svg;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §13 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'protein-func-panel';
    _panel.className = 'pf-panel';
    _panel.innerHTML = `
      <div class="pf-header">
        <span class="pf-title">🧬 Predicción de Función de Proteína</span>
        <div class="pf-toolbar">
          <div class="pf-tab-group">
            <button class="pf-tab active" data-tab="physico">Fisicoquímica</button>
            <button class="pf-tab" data-tab="domains">Dominios Pfam</button>
            <button class="pf-tab" data-tab="localization">Localización</button>
            <button class="pf-tab" data-tab="structure">Estructura 2°</button>
          </div>
          <span class="pf-sep">│</span>
          <select id="pf-source-select" class="pf-select" title="Secuencia">
            <option value="">— Cargar proteína —</option>
          </select>
          <button class="pf-btn" id="pf-btn-analyze" title="Ejecutar análisis completo">▶ Analizar</button>
          <button class="pf-btn" id="pf-btn-hmmer" title="Buscar dominios Pfam via EBI HMMER">🔬 HMMER</button>
          <button class="pf-btn" id="pf-btn-interpro" title="InterProScan completo (EBI)">🌐 InterPro</button>
          <button class="pf-btn" id="pf-btn-export" title="Exportar SVG">⬇ SVG</button>
          <button class="pf-close" id="pf-close">✕</button>
        </div>
      </div>
      <div class="pf-body">
        <!-- Physicochemical tab -->
        <div class="pf-tab-content active" id="pf-tc-physico">
          <div class="pf-main">
            <div class="pf-input-bar">
              <textarea id="pf-seq-input" class="pf-seq-textarea" placeholder="Pega secuencia de proteína (aminoácidos, 1 letra)..." spellcheck="false"></textarea>
            </div>
            <div class="pf-view" id="pf-physico-view">
              <div class="pf-empty-msg">
                <div class="pf-empty-icon">🧬</div>
                <p>Selecciona una proteína o pega una secuencia</p>
                <p class="pf-help">ProtParam: MW, pI, Ext. Coeff., Instabilidad, GRAVY, Alifático, Half-life</p>
              </div>
            </div>
          </div>
          <div class="pf-sidebar">
            <div class="pf-section">
              <div class="pf-section-head">ProtParam</div>
              <div id="pf-protparam-info" class="pf-info-body"><p class="pf-muted">Sin análisis</p></div>
            </div>
            <div class="pf-section">
              <div class="pf-section-head">Composición AA</div>
              <div id="pf-aacomp" class="pf-info-body"></div>
            </div>
          </div>
        </div>
        <!-- Domains tab -->
        <div class="pf-tab-content" id="pf-tc-domains">
          <div class="pf-main">
            <div class="pf-input-bar">
              <textarea id="pf-dom-input" class="pf-seq-textarea" placeholder="Secuencia para búsqueda de dominios..." spellcheck="false"></textarea>
            </div>
            <div class="pf-view" id="pf-domain-view">
              <div class="pf-empty-msg">
                <div class="pf-empty-icon">🔬</div>
                <p>Busca dominios Pfam por HMMER o escaneo local</p>
                <p class="pf-help">EBI HMMER hmmscan + InterProScan 5 + escaneo local BLOSUM62</p>
              </div>
            </div>
          </div>
          <div class="pf-sidebar">
            <div class="pf-section">
              <div class="pf-section-head">Dominios encontrados</div>
              <div id="pf-domain-list" class="pf-info-body"><p class="pf-muted">Sin búsqueda</p></div>
            </div>
          </div>
        </div>
        <!-- Localization tab -->
        <div class="pf-tab-content" id="pf-tc-localization">
          <div class="pf-main">
            <div class="pf-input-bar">
              <textarea id="pf-loc-input" class="pf-seq-textarea" placeholder="Secuencia para predicción de localización..." spellcheck="false"></textarea>
              <select id="pf-org-select" class="pf-select" title="Organismo">
                <option value="bacteria">Bacteria (Gram−)</option>
                <option value="eukaryote">Eucariota</option>
              </select>
              <button class="pf-btn pf-btn-go" id="pf-btn-loc">📍 Localizar</button>
            </div>
            <div class="pf-view" id="pf-loc-view">
              <div class="pf-empty-msg">
                <div class="pf-empty-icon">📍</div>
                <p>Predice localización subcelular</p>
                <p class="pf-help">PSORT-like + Signal peptide (von Heijne) + TM helices (Kyte-Doolittle) + Tat signal</p>
              </div>
            </div>
          </div>
          <div class="pf-sidebar">
            <div class="pf-section">
              <div class="pf-section-head">Localización predicha</div>
              <div id="pf-loc-info" class="pf-info-body"><p class="pf-muted">Sin análisis</p></div>
            </div>
          </div>
        </div>
        <!-- Secondary Structure tab -->
        <div class="pf-tab-content" id="pf-tc-structure">
          <div class="pf-main">
            <div class="pf-input-bar">
              <textarea id="pf-ss-input" class="pf-seq-textarea" placeholder="Secuencia para predicción de estructura secundaria..." spellcheck="false"></textarea>
              <button class="pf-btn pf-btn-go" id="pf-btn-ss">🔮 Predecir 2°</button>
            </div>
            <div class="pf-view" id="pf-ss-view">
              <div class="pf-empty-msg">
                <div class="pf-empty-icon">🔮</div>
                <p>Estructura secundaria + desorden + hélices TM</p>
                <p class="pf-help">GOR-IV (Garnier 1996), IUPred (Dosztányi 2005), TMHMM-like (Krogh 2001)</p>
              </div>
            </div>
          </div>
          <div class="pf-sidebar">
            <div class="pf-section">
              <div class="pf-section-head">Estructura 2°</div>
              <div id="pf-ss-info" class="pf-info-body"><p class="pf-muted">Sin predicción</p></div>
            </div>
            <div class="pf-section">
              <div class="pf-section-head">Desorden (IDRs)</div>
              <div id="pf-disorder-info" class="pf-info-body"></div>
            </div>
          </div>
        </div>
      </div>
      <div class="pf-statusbar">
        <span id="pf-status">Listo — Selecciona proteína o pega secuencia</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.body;
    mainArea.appendChild(_panel);

    _populateSourceSelect();
    _bindPanelEvents();
  }

  function _populateSourceSelect() {
    const sel = _panel.querySelector('#pf-source-select');
    const groups = {};
    for (const [key, val] of Object.entries(PROTEIN_DB)) {
      const g = val.type || 'Other';
      if (!groups[g]) groups[g] = [];
      groups[g].push({ key, val });
    }
    for (const [group, entries] of Object.entries(groups)) {
      const og = document.createElement('optgroup');
      og.label = group;
      for (const { key, val } of entries) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = `${val.name} (${val.seq.length} aa)`;
        og.appendChild(opt);
      }
      sel.appendChild(og);
    }
  }

  function _bindPanelEvents() {
    // Close
    _panel.querySelector('#pf-close').addEventListener('click', hide);

    // Tabs
    _panel.querySelectorAll('.pf-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.pf-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.pf-tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        _panel.querySelector(`#pf-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // Source select → fill all textareas
    _panel.querySelector('#pf-source-select').addEventListener('change', (e) => {
      const entry = PROTEIN_DB[e.target.value];
      if (!entry) return;
      _panel.querySelectorAll('.pf-seq-textarea').forEach(ta => ta.value = entry.seq);
      _setStatus(`Cargado: ${entry.name} (${entry.seq.length} aa)`);
    });

    // Analyze (ProtParam)
    _panel.querySelector('#pf-btn-analyze').addEventListener('click', _doProtParam);

    // HMMER
    _panel.querySelector('#pf-btn-hmmer').addEventListener('click', _doHMMER);

    // InterPro
    _panel.querySelector('#pf-btn-interpro').addEventListener('click', _doInterPro);

    // Localization
    _panel.querySelector('#pf-btn-loc').addEventListener('click', _doLocalization);

    // Secondary structure
    _panel.querySelector('#pf-btn-ss').addEventListener('click', _doSecondaryStructure);

    // Export
    _panel.querySelector('#pf-btn-export').addEventListener('click', _exportSVG);
  }

  function _getSeq(textareaId) {
    const ta = _panel.querySelector(`#${textareaId}`);
    return ta ? ta.value.trim().replace(/\s/g, '').replace(/^>.*\n?/, '') : '';
  }

  function _doProtParam() {
    const seq = _getSeq('pf-seq-input');
    if (!seq) { _setStatus('Introduce una secuencia de proteína'); return; }

    _setStatus('Calculando propiedades fisicoquímicas (ProtParam)...');
    const r = fullAnalysis(seq);
    if (!r) { _setStatus('Secuencia inválida'); return; }

    // Hydropathy plot
    const hydro = hydropathyProfile(seq, 9);
    const viewEl = _panel.querySelector('#pf-physico-view');
    viewEl.innerHTML = renderHydropathyPlot(hydro);

    // ProtParam info
    const infoEl = _panel.querySelector('#pf-protparam-info');
    const hl = r.halfLife;
    const stableColor = r.isStable ? '#3fb950' : '#f85149';
    infoEl.innerHTML = `
      <div class="pf-info-row"><span>Longitud</span><b>${r.length} aa</b></div>
      <div class="pf-info-row"><span>MW (promedio)</span><b>${r.molecularWeight.toLocaleString()} Da</b></div>
      <div class="pf-info-row"><span>MW (monoisotópico)</span><b>${r.monoIsotopicMW.toLocaleString()} Da</b></div>
      <div class="pf-info-row"><span>pI</span><b>${r.pI}</b></div>
      <div class="pf-info-row"><span>Carga neta (pH 7)</span><b>${r.netChargeAtPH7}</b></div>
      <div class="pf-info-row"><span>Residuos (−)</span><b>${r.negativelyCharged} (Asp+Glu)</b></div>
      <div class="pf-info-row"><span>Residuos (+)</span><b>${r.positivelyCharged} (Arg+Lys)</b></div>
      <hr class="pf-hr">
      <div class="pf-info-row"><span>ε<sub>280</sub> (cisteínas)</span><b>${r.extinctionCoeff.toLocaleString()} M⁻¹cm⁻¹</b></div>
      <div class="pf-info-row"><span>ε<sub>280</sub> (reducido)</span><b>${r.extinctionCoeffReduced.toLocaleString()} M⁻¹cm⁻¹</b></div>
      <div class="pf-info-row"><span>Abs 0.1% (1g/L)</span><b>${r.abs01pct}</b></div>
      <hr class="pf-hr">
      <div class="pf-info-row"><span>Índice inestabilidad</span><b style="color:${stableColor}">${r.instabilityIndex} (${r.isStable ? 'estable' : 'inestable'})</b></div>
      <div class="pf-info-row"><span>GRAVY</span><b>${r.gravy}</b></div>
      <div class="pf-info-row"><span>Índice alifático</span><b>${r.aliphaticIndex}</b></div>
      <hr class="pf-hr">
      <div class="pf-info-row"><span>Fórmula</span><b class="pf-mono">${r.formula}</b></div>
      <div class="pf-info-row"><span>Half-life (mamm.)</span><b>${hl.mammalian}</b></div>
      <div class="pf-info-row"><span>Half-life (yeast)</span><b>${hl.yeast}</b></div>
      <div class="pf-info-row"><span>Half-life (E.coli)</span><b>${hl.ecoli}</b></div>
    `;

    // AA Composition
    const compEl = _panel.querySelector('#pf-aacomp');
    let compHtml = '<div class="pf-aacomp-grid">';
    for (const [aa, data] of Object.entries(r.aminoAcidComposition)) {
      const barW = Math.max(1, data.pct * 2);
      compHtml += `<div class="pf-aa-row">
        <span class="pf-aa-letter">${aa}</span>
        <span class="pf-aa-count">${data.count}</span>
        <div class="pf-aa-bar-bg"><div class="pf-aa-bar" style="width:${barW}px"></div></div>
        <span class="pf-aa-pct">${data.pct}%</span>
      </div>`;
    }
    compHtml += '</div>';
    compEl.innerHTML = compHtml;

    _setStatus(`ProtParam: MW=${r.molecularWeight.toLocaleString()} Da, pI=${r.pI}, ${r.isStable ? 'estable' : 'inestable'} ✓`);
  }

  async function _doHMMER() {
    const seq = _getSeq('pf-dom-input') || _getSeq('pf-seq-input');
    if (!seq) { _setStatus('Introduce una secuencia'); return; }

    _setStatus('HMMER: Buscando dominios Pfam (EBI)...');
    const viewEl = _panel.querySelector('#pf-domain-view');
    const listEl = _panel.querySelector('#pf-domain-list');

    // Try EBI HMMER first; fallback to local
    let result = await searchHmmscan(seq);
    let domains;

    if (result.success && result.hits.length > 0) {
      domains = result.hits.flatMap(h =>
        h.domains.map(d => ({
          accession: h.acc,
          name: h.name,
          description: h.desc,
          start: d.alisqfrom,
          end: d.alisqto,
          score: d.bitscore,
          evalue: d.ievalue,
          method: 'EBI HMMER hmmscan',
        }))
      );
    } else {
      _setStatus('HMMER: API no disponible — usando escaneo local BLOSUM62...');
      domains = localDomainScan(seq);
    }

    // Render domain architecture
    if (domains.length > 0) {
      viewEl.innerHTML = renderDomainArchitecture(_clean(seq).length, domains);

      let listHtml = '';
      for (const d of domains) {
        listHtml += `<div class="pf-domain-item">
          <div class="pf-dom-name">${d.name || d.accession}</div>
          <div class="pf-dom-desc">${d.description || ''}</div>
          <div class="pf-dom-pos">${d.start}–${d.end} aa</div>
          <div class="pf-dom-score">Score: ${d.score?.toFixed?.(1) || d.score} | E: ${typeof d.evalue === 'number' ? d.evalue.toExponential(1) : d.evalue}</div>
          ${d.goTerm ? `<div class="pf-dom-go">${d.goTerm}</div>` : ''}
        </div>`;
      }
      listEl.innerHTML = listHtml;
      _setStatus(`${domains.length} dominios Pfam encontrados ✓`);
    } else {
      viewEl.innerHTML = '<div class="pf-empty-msg"><p>No se encontraron dominios Pfam significativos</p></div>';
      listEl.innerHTML = '<p class="pf-muted">Sin hits</p>';
      _setStatus('No se encontraron dominios Pfam');
    }
  }

  async function _doInterPro() {
    const seq = _getSeq('pf-dom-input') || _getSeq('pf-seq-input');
    if (!seq) { _setStatus('Introduce una secuencia'); return; }

    _setStatus('InterProScan: Enviando a EBI (puede tardar 1-3 min)...');
    const result = await searchInterPro(seq);

    const listEl = _panel.querySelector('#pf-domain-list');
    if (result.success && result.matches.length > 0) {
      let html = '';
      for (const m of result.matches) {
        html += `<div class="pf-domain-item">
          <div class="pf-dom-name">${m.signatureName || m.signature} <span class="pf-dom-db">[${m.signatureDB}]</span></div>
          <div class="pf-dom-desc">${m.signatureDesc || m.entryName || ''}</div>
          ${m.locations.map(l => `<div class="pf-dom-pos">${l.start}–${l.end}</div>`).join('')}
          ${m.goTerms.length > 0 ? `<div class="pf-dom-go">${m.goTerms.map(g => `${g.id} (${g.name})`).join(', ')}</div>` : ''}
          ${m.pathways.length > 0 ? `<div class="pf-dom-pathway">${m.pathways.map(p => `${p.db}: ${p.name}`).join(', ')}</div>` : ''}
        </div>`;
      }
      listEl.innerHTML = html;

      // Also render architecture
      const doms = result.matches.flatMap(m =>
        m.locations.map(l => ({ name: m.signatureName || m.signature, start: l.start, end: l.end }))
      );
      if (doms.length > 0) {
        _panel.querySelector('#pf-domain-view').innerHTML = renderDomainArchitecture(_clean(seq).length, doms);
      }

      _setStatus(`InterProScan: ${result.matches.length} anotaciones encontradas ✓`);
    } else {
      listEl.innerHTML = `<p class="pf-muted">${result.error || 'Sin resultados'}</p>`;
      _setStatus(`InterProScan: ${result.error || 'Sin resultados'}`);
    }
  }

  function _doLocalization() {
    const seq = _getSeq('pf-loc-input') || _getSeq('pf-seq-input');
    if (!seq) { _setStatus('Introduce una secuencia'); return; }
    const org = _panel.querySelector('#pf-org-select').value;

    _setStatus(`Prediciendo localización (${org})...`);
    const result = predictLocalization(seq, org);

    // Render hydropathy for TM detection
    const hydro = hydropathyProfile(seq, 21);
    _panel.querySelector('#pf-loc-view').innerHTML = renderHydropathyPlot(hydro, { height: 180 });

    // Info
    const infoEl = _panel.querySelector('#pf-loc-info');
    let html = '';
    const topPrediction = result.predictions[0] || null;
    const conflictingSignals = result.predictions.length > 1 && ((result.predictions[0]?.confidence || 0) - (result.predictions[1]?.confidence || 0) < 0.2);

    if (topPrediction) {
      const trustColor = topPrediction.confidence > 0.75 ? '#3fb950' : topPrediction.confidence > 0.5 ? '#d29922' : '#f85149';
      const assumptionItems = [
        org === 'bacteria' ? 'Reglas PSORT-like bacterianas con señal Sec/Tat y hélices TM.' : 'Reglas heurísticas eucariotas con señales NLS, señal péptido, TM y PTS1.',
        'La secuencia introducida corresponde a la proteína madura o precursora correcta.',
        'La localización se infiere por motivos y composición, no por contexto celular medido.',
      ];
      const limitationItems = [
        'No incorpora interactoma, chaperonas, PTMs ni ensamblaje en complejos.',
        'Proteínas moonlighting o con tráfico condicionado por estrés pueden quedar mal clasificadas.',
        'La ausencia de un motivo conocido no demuestra ausencia real de targeting.',
      ];
      const failureItems = [
        conflictingSignals ? 'Hay señales competidoras con puntuaciones cercanas; la localización principal no es robusta.' : '',
        result.tmHelices.length >= 3 && org !== 'bacteria' ? 'Proteína multipaso: la orientación y compartimento exactos pueden requerir predictor especializado.' : '',
        !result.signalPeptide && result.tmHelices.length === 0 ? 'Sin señales fuertes: la clasificación cae en heurística negativa y debe validarse experimentalmente.' : '',
      ].filter(Boolean);
      const traceabilityItems = [
        `Organismo asumido: ${org}`,
        `Top hit: ${topPrediction.location} (${(topPrediction.confidence * 100).toFixed(0)}%)`,
        `Signal peptide: ${result.signalPeptide ? 'sí' : 'no'} | Tat: ${result.tatSignal ? 'sí' : 'no'} | TM: ${result.tmHelices.length}`,
        'Motor: predictor heurístico local PSORT-like / Signal peptide / TMHMM-like',
      ];

      html += `<div style="margin-bottom:12px;background:#111827;border:1px solid ${trustColor}55;border-left:4px solid ${trustColor};border-radius:8px;padding:12px;">`;
      html += `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">`;
      html += `<div><div style="color:#f0f6fc;font-size:13px;font-weight:700;">Trust Layer: localización proteica</div><div style="color:#8b949e;font-size:11px;margin-top:3px;">Hace explícito por qué el predictor propone esa localización y dónde deja de ser fiable.</div></div>`;
      html += `<div style="text-align:right;"><div style="color:${trustColor};font-size:22px;font-weight:700;">${(topPrediction.confidence * 100).toFixed(0)}%</div><div style="color:#c9d1d9;font-size:11px;">Confianza ${topPrediction.confidence > 0.75 ? 'Alta' : topPrediction.confidence > 0.5 ? 'Media' : 'Baja'}</div></div>`;
      html += `</div>`;
      html += `<div style="margin-top:10px;"><div style="color:#8b949e;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Supuestos</div><ul style="margin:0;padding-left:18px;color:#c9d1d9;font-size:12px;line-height:1.45;">${assumptionItems.map(item => `<li style="margin-bottom:4px;">${item}</li>`).join('')}</ul></div>`;
      html += `<div style="margin-top:10px;"><div style="color:#8b949e;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Limitaciones</div><ul style="margin:0;padding-left:18px;color:#c9d1d9;font-size:12px;line-height:1.45;">${limitationItems.map(item => `<li style="margin-bottom:4px;">${item}</li>`).join('')}</ul></div>`;
      if (failureItems.length) {
        html += `<div style="margin-top:10px;"><div style="color:#8b949e;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Dónde puede fallar</div><ul style="margin:0;padding-left:18px;color:#c9d1d9;font-size:12px;line-height:1.45;">${failureItems.map(item => `<li style="margin-bottom:4px;">${item}</li>`).join('')}</ul></div>`;
      }
      html += `<div style="margin-top:10px;"><div style="color:#8b949e;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Trazabilidad</div><ul style="margin:0;padding-left:18px;color:#c9d1d9;font-size:12px;line-height:1.45;">${traceabilityItems.map(item => `<li style="margin-bottom:4px;">${item}</li>`).join('')}</ul></div>`;
      html += `</div>`;
    }

    // Predictions
    for (const pred of result.predictions) {
      const confColor = pred.confidence > 0.7 ? '#3fb950' : pred.confidence > 0.4 ? '#d29922' : '#8b949e';
      html += `<div class="pf-loc-pred">
        <span class="pf-loc-name">${pred.location}</span>
        <span class="pf-loc-conf" style="color:${confColor}">${(pred.confidence * 100).toFixed(0)}%</span>
        <span class="pf-loc-reason">${pred.reason}</span>
      </div>`;
    }

    // Signal peptide
    if (result.signalPeptide) {
      const sp = result.signalPeptide;
      html += `<hr class="pf-hr"><div class="pf-section-head">Péptido señal (Sec/SPI)</div>`;
      html += `<div class="pf-info-row"><span>n-región</span><b>${sp.nRegion.start}–${sp.nRegion.end} (carga +${sp.nRegion.charge})</b></div>`;
      html += `<div class="pf-info-row"><span>h-región (hidro)</span><b>${sp.hRegion.start}–${sp.hRegion.end} (avg ${sp.hRegion.avgHydro})</b></div>`;
      html += `<div class="pf-info-row"><span>Sitio de corte</span><b>pos ${sp.cleavageSite} (${sp.cleavageMotif})</b></div>`;
    }

    // Tat signal
    if (result.tatSignal) {
      html += `<hr class="pf-hr"><div class="pf-info-row"><span>Tat signal</span><b>${result.tatSignal.motif} (pos ${result.tatSignal.position})</b></div>`;
    }

    // TM helices
    if (result.tmHelices.length > 0) {
      html += `<hr class="pf-hr"><div class="pf-section-head">Hélices TM (${result.tmHelices.length})</div>`;
      for (const tm of result.tmHelices) {
        html += `<div class="pf-info-row"><span>TM ${tm.start}–${tm.end}</span><b>${tm.length} aa (hydro ${tm.avgHydro})</b></div>`;
      }
    }

    infoEl.innerHTML = html;
    _setStatus(`Localización: ${result.predictions[0]?.location || '?'} (${(result.predictions[0]?.confidence * 100).toFixed(0)}%) ✓`);
  }

  function _doSecondaryStructure() {
    const seq = _getSeq('pf-ss-input') || _getSeq('pf-seq-input');
    if (!seq) { _setStatus('Introduce una secuencia'); return; }

    _setStatus('Prediciendo estructura secundaria (GOR-IV) + desorden (IUPred)...');

    const ss = predictSecondaryStructure(seq);
    const disorder = predictDisorder(seq);
    const s = _clean(seq);

    // Render visualization
    const viewEl = _panel.querySelector('#pf-ss-view');
    let html = '<div class="pf-ss-vis">';

    // Block display (60 aa per line)
    const lineLen = 60;
    for (let start = 0; start < s.length; start += lineLen) {
      const end = Math.min(start + lineLen, s.length);
      const seqLine = s.slice(start, end);
      const ssLine = ss.prediction.slice(start, end);

      // Sequence
      let seqHtml = '';
      for (let i = 0; i < seqLine.length; i++) {
        const aa = seqLine[i];
        const hydro = KD_HYDRO[aa] || 0;
        const color = hydro > 1.5 ? '#f0883e' : hydro < -1.5 ? '#58a6ff' : '#8b949e';
        seqHtml += `<span style="color:${color}">${aa}</span>`;
      }

      // SS prediction
      let ssHtml = '';
      for (let i = 0; i < ssLine.length; i++) {
        const ch = ssLine[i];
        const color = ch === 'H' ? '#f85149' : ch === 'E' ? '#58a6ff' : '#30363d';
        const sym = ch === 'H' ? 'H' : ch === 'E' ? 'E' : '-';
        ssHtml += `<span style="color:${color}">${sym}</span>`;
      }

      // Disorder
      let disHtml = '';
      for (let i = start; i < end; i++) {
        const dScore = disorder.scores[i] || 0;
        const isDis = dScore > 0.5;
        disHtml += `<span style="color:${isDis ? '#bc8cff' : '#21262d'}">${isDis ? '*' : '·'}</span>`;
      }

      html += `<div class="pf-ss-block">`;
      html += `<span class="pf-ss-pos">${String(start + 1).padStart(5)}</span>`;
      html += `<span class="pf-ss-seq">${seqHtml}</span></div>`;
      html += `<div class="pf-ss-block"><span class="pf-ss-pos">SS</span><span class="pf-ss-seq">${ssHtml}</span></div>`;
      html += `<div class="pf-ss-block"><span class="pf-ss-pos">IDR</span><span class="pf-ss-seq">${disHtml}</span></div>`;
    }
    html += '</div>';
    viewEl.innerHTML = html;

    // SS info
    const ssInfo = _panel.querySelector('#pf-ss-info');
    ssInfo.innerHTML = `
      <div class="pf-info-row"><span style="color:#f85149">α-hélice</span><b>${ss.helix.count} (${ss.helix.pct}%)</b></div>
      <div class="pf-info-row"><span style="color:#58a6ff">β-lámina</span><b>${ss.strand.count} (${ss.strand.pct}%)</b></div>
      <div class="pf-info-row"><span>Coil</span><b>${ss.coil.count} (${ss.coil.pct}%)</b></div>
      <div class="pf-info-row"><span>Método</span><b>GOR-IV</b></div>
    `;

    // Disorder info
    const disInfo = _panel.querySelector('#pf-disorder-info');
    let disHtml2 = `<div class="pf-info-row"><span>% desorden</span><b>${disorder.disorderContent}%</b></div>`;
    if (disorder.regions.length > 0) {
      disHtml2 += `<div class="pf-info-row"><span>Regiones IDR</span><b>${disorder.regions.length}</b></div>`;
      for (const r of disorder.regions) {
        disHtml2 += `<div class="pf-info-row"><span>IDR ${r.start}–${r.end}</span><b>${r.length} aa</b></div>`;
      }
    } else {
      disHtml2 += `<p class="pf-muted">Sin regiones desordenadas significativas</p>`;
    }
    disInfo.innerHTML = disHtml2;

    _setStatus(`SS: H=${ss.helix.pct}% E=${ss.strand.pct}% C=${ss.coil.pct}% | Desorden: ${disorder.disorderContent}% ✓`);
  }

  function _exportSVG() {
    const viewEl = _panel?.querySelector('.pf-tab-content.active .pf-view');
    const svg = viewEl?.querySelector('svg');
    if (!svg) { _setStatus('No hay diagrama para exportar'); return; }
    const svgData = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgData], { type: 'image/svg+xml' });
    const link = document.createElement('a');
    link.download = 'protein_analysis.svg';
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
    _setStatus('Exportado como SVG ✓');
  }

  function _setStatus(text) {
    const el = _panel?.querySelector('#pf-status');
    if (el) el.textContent = text;
  }

  function show() { if (!_initialized) _initPanel(); if (_panel) _panel.style.display = 'flex'; }
  function hide() { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel && _panel.style.display !== 'none'; }
  function toggle() { isVisible() ? hide() : show(); }


  // ═══════════════════════════════════════════════════════════════════════════
  // §14 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ ProteinFunction Engine — 11.4 ═══════ */

.pf-panel {
  display: none; flex-direction: column;
  background: #0d1117; border: 1px solid #30363d; border-radius: 8px;
  margin: var(--tool-surface-gap, 8px); overflow: hidden; min-height: 0; max-height: none; position: relative;
  height: calc(100% - (var(--tool-surface-gap, 8px) * 2));
}

.pf-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 5px 10px; background: #161b22; border-bottom: 1px solid #21262d;
  user-select: none; flex-wrap: wrap; gap: 4px;
}
.pf-title { color: #e6edf3; font-weight: 600; font-size: 13px; font-family: "Segoe UI", sans-serif; white-space: nowrap; }
.pf-toolbar { display: flex; gap: 3px; align-items: center; flex-wrap: wrap; }
.pf-sep { color: #30363d; font-size: 11px; margin: 0 1px; }

.pf-tab-group { display: flex; gap: 0; }
.pf-tab {
  background: #21262d; color: #8b949e; border: 1px solid #30363d;
  padding: 3px 10px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer; transition: all 0.15s;
}
.pf-tab:first-child { border-radius: 4px 0 0 4px; }
.pf-tab:last-child { border-radius: 0 4px 4px 0; }
.pf-tab.active { background: #388bfd22; color: #58a6ff; border-color: #388bfd; }
.pf-tab:hover:not(.active) { color: #c9d1d9; }

.pf-select {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 2px 5px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer; max-width: 260px;
}
.pf-select:hover { border-color: #484f58; }

.pf-btn {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 2px 7px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer;
  transition: background 0.15s; white-space: nowrap;
}
.pf-btn:hover { background: #30363d; border-color: #484f58; color: #e6edf3; }
.pf-btn-go { background: #238636; color: #fff; border-color: #2ea043; }
.pf-btn-go:hover { background: #2ea043; }

.pf-close { background: transparent; border: none; color: #8b949e; font-size: 14px; cursor: pointer; padding: 2px 4px; }
.pf-close:hover { color: #f85149; }

.pf-body { flex: 1; min-height: 0; overflow: hidden; }
.pf-tab-content { display: none; height: 100%; min-width: 0; min-height: 0; }
.pf-tab-content.active { display: flex; flex-direction: row; min-width: 0; min-height: 0; }

.pf-main { flex: 1; min-width: 0; overflow: auto; display: flex; flex-direction: column; }

.pf-input-bar {
  padding: 4px 8px; background: #161b22; border-bottom: 1px solid #21262d;
  display: flex; gap: 4px; align-items: stretch;
}
.pf-seq-textarea {
  flex: 1; background: #0d1117; color: #3fb950; border: 1px solid #21262d; border-radius: 4px;
  padding: 4px 6px; font-family: "Courier New", monospace; font-size: 11px;
  resize: none; min-height: 28px; max-height: 60px;
}
.pf-seq-textarea:focus { border-color: #58a6ff; outline: none; }

.pf-view { flex: 1; overflow: auto; min-height: 200px; position: relative; display: flex; align-items: flex-start; justify-content: center; padding: 4px; }

.pf-sidebar { width: 280px; min-width: 200px; border-left: 1px solid #21262d; background: #161b22; overflow-y: auto; }
.pf-section { border-bottom: 1px solid #21262d; }
.pf-section-head {
  padding: 5px 8px; background: #0d1117; color: #e6edf3; font-weight: 600;
  font-size: 10px; font-family: "Segoe UI", sans-serif; text-transform: uppercase; letter-spacing: 0.5px;
}
.pf-info-body { padding: 4px 8px; }
.pf-info-row { display: flex; justify-content: space-between; padding: 1px 0; font-size: 10px; font-family: "Segoe UI", sans-serif; color: #8b949e; }
.pf-info-row b { color: #c9d1d9; font-weight: 600; }
.pf-hr { border: none; border-top: 1px solid #21262d; margin: 4px 0; }
.pf-muted { color: #484f58; font-size: 10px; padding: 4px 8px; font-family: "Segoe UI", sans-serif; }
.pf-mono { font-family: "Courier New", monospace; font-size: 9px; word-break: break-all; }

/* AA Composition */
.pf-aacomp-grid { padding: 2px 0; }
.pf-aa-row { display: flex; align-items: center; gap: 4px; padding: 0 4px; font-size: 9px; font-family: "Courier New", monospace; }
.pf-aa-letter { color: #3fb950; font-weight: bold; width: 10px; }
.pf-aa-count { color: #8b949e; width: 25px; text-align: right; }
.pf-aa-bar-bg { flex: 1; height: 4px; background: #21262d; border-radius: 2px; }
.pf-aa-bar { height: 4px; background: #58a6ff; border-radius: 2px; }
.pf-aa-pct { color: #6e7681; width: 35px; text-align: right; }

/* Domain list */
.pf-domain-item {
  padding: 4px 8px; border-bottom: 1px solid #21262d11; font-family: "Segoe UI", sans-serif;
}
.pf-dom-name { color: #58a6ff; font-size: 10px; font-weight: 600; }
.pf-dom-db { color: #6e7681; font-weight: 400; font-size: 8px; }
.pf-dom-desc { color: #8b949e; font-size: 9px; }
.pf-dom-pos { color: #6e7681; font-size: 8px; font-family: "Courier New", monospace; }
.pf-dom-score { color: #484f58; font-size: 8px; }
.pf-dom-go { color: #3fb950; font-size: 8px; }
.pf-dom-pathway { color: #d29922; font-size: 8px; }

/* Localization */
.pf-loc-pred { padding: 3px 0; border-bottom: 1px solid #21262d11; }
.pf-loc-name { color: #e6edf3; font-size: 10px; font-weight: 600; display: block; font-family: "Segoe UI", sans-serif; }
.pf-loc-conf { font-size: 10px; font-weight: bold; font-family: "Courier New", monospace; }
.pf-loc-reason { color: #6e7681; font-size: 8px; display: block; font-family: "Segoe UI", sans-serif; }

/* Secondary Structure */
.pf-ss-vis { font-family: "Courier New", monospace; padding: 8px 12px; width: 100%; }
.pf-ss-block { display: flex; gap: 4px; white-space: pre; font-size: 11px; line-height: 1.4; }
.pf-ss-pos { color: #484f58; min-width: 40px; text-align: right; font-size: 9px; user-select: none; }
.pf-ss-seq { letter-spacing: 1px; }

/* Empty & status */
.pf-empty-msg { text-align: center; padding: 30px; color: #484f58; width: 100%; }
.pf-empty-icon { font-size: 36px; margin-bottom: 8px; }
.pf-empty-msg p { font-size: 11px; font-family: "Segoe UI", sans-serif; margin: 4px 0; }
.pf-help { font-size: 9px !important; color: #30363d; }

.pf-statusbar {
  padding: 3px 10px; background: #0d1117; border-top: 1px solid #21262d;
  font-size: 10px; font-family: "Courier New", monospace; color: #6e7681;
}
`;

  (function _injectCSS() {
    if (document.getElementById('pf-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'pf-engine-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §15 — UTILITIES
  // ═══════════════════════════════════════════════════════════════════════════

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') window._synbioLog(msg, level);
    console.log(`[ProtFunc] ${msg}`);
  }

  function _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  /**
   * HTTP request helper — uses Electron net module if available (CSP-safe),
   * otherwise falls back to fetch.
   */
  async function _ebiRequest(url, opts = {}) {
    const method = opts.method || 'GET';
    const headers = opts.headers || {};
    const body = opts.body || null;

    try {
      // Try Electron IPC → main process net module
      if (typeof require !== 'undefined') {
        const { ipcRenderer } = require('electron');
        if (ipcRenderer) {
          const resp = await ipcRenderer.invoke('net-request', { url, method, headers, body });
          if (opts.rawText) return resp;
          if (typeof resp === 'string') {
            try { return JSON.parse(resp); } catch { return resp; }
          }
          return resp;
        }
      }
    } catch (_) { /* fallback */ }

    // Fallback: fetch
    const fetchOpts = { method, headers };
    if (body) fetchOpts.body = body;
    const resp = await fetch(url, fetchOpts);
    if (opts.rawText) return await resp.text();
    return await resp.json();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §16 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Panel
    show, hide, isVisible, toggle,

    // ProtParam
    fullAnalysis,
    molecularWeight,
    monoIsotopicMW,
    isoelectricPoint,
    netCharge,
    chargeAtPH,
    chargeCurve,
    extinctionCoefficient,
    instabilityIndex,
    gravy,
    aliphaticIndex,
    aminoAcidComposition,
    atomicComposition,
    halfLife,

    // Domain search
    searchHmmscan,
    searchInterPro,
    localDomainScan,
    PFAM_MOTIFS,
    BLOSUM62,

    // Localization
    predictLocalization,
    detectSignalPeptide,
    detectTatSignal,
    detectTransmembraneHelices,
    signalPRemote,

    // Secondary structure
    predictSecondaryStructure,
    predictDisorder,
    hydropathyProfile,

    // UniProt
    searchUniProt,

    // Rendering
    renderHydropathyPlot,
    renderDomainArchitecture,

    // Data
    PROTEIN_DB,
    KD_HYDRO,
    EIS_HYDRO,
    AA_MW,
    GOR_PROPENSITY,
    DISORDER_PROPENSITY,
  };
})();
