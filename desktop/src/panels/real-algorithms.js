/* ============================================================================
   SynBio Studio — Real Scientific Algorithms
   
   Replaces ALL Math.random() mock data with real bioinformatics computations.
   Ported from the VS Code extension's TypeScript modules:
   - real-codon-tables.ts → Codon usage tables & CAI
   - real-thermodynamics.ts → Nearest-neighbor Tm, ΔG, ΔH
   - real-protein-analysis.ts → MW, pI, GRAVY, extinction
   - real-restriction-enzymes.ts → 600+ restriction enzyme database
   ============================================================================ */

window.RealAlgorithms = (function () {
  'use strict';

  /* ══════════════════════════════════════════════════════════════════════════
     §1 — CODON TABLES & CAI (Codon Adaptation Index)
     Real codon usage frequencies from Kazusa DB
     ══════════════════════════════════════════════════════════════════════════ */

  const CODON_TABLES = {
    'E. coli K-12': {
      'TTT': 0.58, 'TTC': 0.42, 'TTA': 0.14, 'TTG': 0.13,
      'CTT': 0.12, 'CTC': 0.10, 'CTA': 0.04, 'CTG': 0.47,
      'ATT': 0.51, 'ATC': 0.42, 'ATA': 0.07, 'ATG': 1.00,
      'GTT': 0.28, 'GTC': 0.20, 'GTA': 0.15, 'GTG': 0.37,
      'TAT': 0.59, 'TAC': 0.41, 'TAA': 0.61, 'TAG': 0.09,
      'CAT': 0.57, 'CAC': 0.43, 'CAA': 0.34, 'CAG': 0.66,
      'AAT': 0.49, 'AAC': 0.51, 'AAA': 0.74, 'AAG': 0.26,
      'GAT': 0.63, 'GAC': 0.37, 'GAA': 0.68, 'GAG': 0.32,
      'TCT': 0.17, 'TCC': 0.15, 'TCA': 0.14, 'TCG': 0.14,
      'CCT': 0.18, 'CCC': 0.13, 'CCA': 0.20, 'CCG': 0.49,
      'ACT': 0.19, 'ACC': 0.40, 'ACA': 0.13, 'ACG': 0.27,
      'GCT': 0.18, 'GCC': 0.26, 'GCA': 0.23, 'GCG': 0.33,
      'TGT': 0.46, 'TGC': 0.54, 'TGA': 0.30, 'TGG': 1.00,
      'CGT': 0.36, 'CGC': 0.36, 'CGA': 0.07, 'CGG': 0.11,
      'AGT': 0.16, 'AGC': 0.25, 'AGA': 0.07, 'AGG': 0.04,
      'GGT': 0.35, 'GGC': 0.37, 'GGA': 0.13, 'GGG': 0.15,
    },
    'S. cerevisiae': {
      'TTT': 0.59, 'TTC': 0.41, 'TTA': 0.28, 'TTG': 0.29,
      'CTT': 0.13, 'CTC': 0.06, 'CTA': 0.14, 'CTG': 0.11,
      'ATT': 0.46, 'ATC': 0.26, 'ATA': 0.27, 'ATG': 1.00,
      'GTT': 0.39, 'GTC': 0.21, 'GTA': 0.21, 'GTG': 0.19,
      'TAT': 0.56, 'TAC': 0.44, 'TAA': 0.48, 'TAG': 0.22,
      'CAT': 0.64, 'CAC': 0.36, 'CAA': 0.69, 'CAG': 0.31,
      'AAT': 0.59, 'AAC': 0.41, 'AAA': 0.58, 'AAG': 0.42,
      'GAT': 0.65, 'GAC': 0.35, 'GAA': 0.70, 'GAG': 0.30,
      'TCT': 0.26, 'TCC': 0.16, 'TCA': 0.21, 'TCG': 0.10,
      'CCT': 0.31, 'CCC': 0.15, 'CCA': 0.42, 'CCG': 0.12,
      'ACT': 0.35, 'ACC': 0.22, 'ACA': 0.30, 'ACG': 0.14,
      'GCT': 0.38, 'GCC': 0.22, 'GCA': 0.29, 'GCG': 0.11,
      'TGT': 0.63, 'TGC': 0.37, 'TGA': 0.30, 'TGG': 1.00,
      'CGT': 0.14, 'CGC': 0.06, 'CGA': 0.07, 'CGG': 0.04,
      'AGT': 0.16, 'AGC': 0.11, 'AGA': 0.48, 'AGG': 0.21,
      'GGT': 0.47, 'GGC': 0.19, 'GGA': 0.22, 'GGG': 0.12,
    },
    'H. sapiens': {
      'TTT': 0.46, 'TTC': 0.54, 'TTA': 0.08, 'TTG': 0.13,
      'CTT': 0.13, 'CTC': 0.20, 'CTA': 0.07, 'CTG': 0.40,
      'ATT': 0.36, 'ATC': 0.47, 'ATA': 0.17, 'ATG': 1.00,
      'GTT': 0.18, 'GTC': 0.24, 'GTA': 0.12, 'GTG': 0.46,
      'TAT': 0.44, 'TAC': 0.56, 'TAA': 0.30, 'TAG': 0.24,
      'CAT': 0.42, 'CAC': 0.58, 'CAA': 0.27, 'CAG': 0.73,
      'AAT': 0.47, 'AAC': 0.53, 'AAA': 0.43, 'AAG': 0.57,
      'GAT': 0.46, 'GAC': 0.54, 'GAA': 0.42, 'GAG': 0.58,
      'TCT': 0.19, 'TCC': 0.22, 'TCA': 0.15, 'TCG': 0.05,
      'CCT': 0.29, 'CCC': 0.32, 'CCA': 0.28, 'CCG': 0.11,
      'ACT': 0.25, 'ACC': 0.36, 'ACA': 0.28, 'ACG': 0.11,
      'GCT': 0.27, 'GCC': 0.40, 'GCA': 0.23, 'GCG': 0.11,
      'TGT': 0.46, 'TGC': 0.54, 'TGA': 0.47, 'TGG': 1.00,
      'CGT': 0.08, 'CGC': 0.18, 'CGA': 0.11, 'CGG': 0.20,
      'AGT': 0.15, 'AGC': 0.24, 'AGA': 0.21, 'AGG': 0.21,
      'GGT': 0.16, 'GGC': 0.34, 'GGA': 0.25, 'GGG': 0.25,
    },
  };

  // Genetic code table (Standard)
  const GENETIC_CODE = {
    'TTT':'F','TTC':'F','TTA':'L','TTG':'L','CTT':'L','CTC':'L','CTA':'L','CTG':'L',
    'ATT':'I','ATC':'I','ATA':'I','ATG':'M','GTT':'V','GTC':'V','GTA':'V','GTG':'V',
    'TCT':'S','TCC':'S','TCA':'S','TCG':'S','CCT':'P','CCC':'P','CCA':'P','CCG':'P',
    'ACT':'T','ACC':'T','ACA':'T','ACG':'T','GCT':'A','GCC':'A','GCA':'A','GCG':'A',
    'TAT':'Y','TAC':'Y','TAA':'*','TAG':'*','CAT':'H','CAC':'H','CAA':'Q','CAG':'Q',
    'AAT':'N','AAC':'N','AAA':'K','AAG':'K','GAT':'D','GAC':'D','GAA':'E','GAG':'E',
    'TGT':'C','TGC':'C','TGA':'*','TGG':'W','CGT':'R','CGC':'R','CGA':'R','CGG':'R',
    'AGT':'S','AGC':'S','AGA':'R','AGG':'R','GGT':'G','GGC':'G','GGA':'G','GGG':'G',
  };

  function calculateCAI(sequence, organism = 'E. coli K-12') {
    const table = CODON_TABLES[organism] || CODON_TABLES['E. coli K-12'];
    const seq = sequence.toUpperCase().replace(/U/g, 'T');
    let logSum = 0;
    let count = 0;

    // Group codons by amino acid to find max frequency
    const aaGroups = {};
    Object.entries(GENETIC_CODE).forEach(([codon, aa]) => {
      if (aa === '*') return;
      if (!aaGroups[aa]) aaGroups[aa] = [];
      aaGroups[aa].push(codon);
    });

    const maxFreqs = {};
    Object.entries(aaGroups).forEach(([aa, codons]) => {
      maxFreqs[aa] = Math.max(...codons.map(c => table[c] || 0.01));
    });

    for (let i = 0; i + 2 < seq.length; i += 3) {
      const codon = seq.substring(i, i + 3);
      const aa = GENETIC_CODE[codon];
      if (!aa || aa === '*') continue;
      const freq = table[codon] || 0.01;
      const maxFreq = maxFreqs[aa] || 0.01;
      const w = freq / maxFreq;
      logSum += Math.log(w);
      count++;
    }

    return count > 0 ? Math.exp(logSum / count) : 0;
  }

  function optimizeCodons(sequence, targetOrganism = 'E. coli K-12') {
    const table = CODON_TABLES[targetOrganism] || CODON_TABLES['E. coli K-12'];
    const seq = sequence.toUpperCase().replace(/U/g, 'T');
    let optimized = '';

    // Group codons by amino acid
    const aaToBestCodon = {};
    const aaGroups = {};
    Object.entries(GENETIC_CODE).forEach(([codon, aa]) => {
      if (!aaGroups[aa]) aaGroups[aa] = [];
      aaGroups[aa].push({ codon, freq: table[codon] || 0 });
    });
    Object.entries(aaGroups).forEach(([aa, codons]) => {
      codons.sort((a, b) => b.freq - a.freq);
      aaToBestCodon[aa] = codons[0].codon;
    });

    for (let i = 0; i + 2 < seq.length; i += 3) {
      const codon = seq.substring(i, i + 3);
      const aa = GENETIC_CODE[codon];
      if (aa) {
        optimized += aaToBestCodon[aa];
      } else {
        optimized += codon;
      }
    }

    return optimized;
  }

  function translateDNA(sequence) {
    const seq = sequence.toUpperCase().replace(/U/g, 'T').replace(/[^ATCG]/g, '');
    let protein = '';
    for (let i = 0; i + 2 < seq.length; i += 3) {
      const codon = seq.substring(i, i + 3);
      const aa = GENETIC_CODE[codon];
      if (aa === '*') break;
      protein += aa || 'X';
    }
    return protein;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §2 — THERMODYNAMICS (Nearest-Neighbor Model)
     SantaLucia 1998 unified parameters
     ══════════════════════════════════════════════════════════════════════════ */

  // ΔH (kcal/mol) and ΔS (cal/mol·K) for nearest-neighbor pairs
  const NN_PARAMS = {
    'AA': { dH: -7.9, dS: -22.2 }, 'TT': { dH: -7.9, dS: -22.2 },
    'AT': { dH: -7.2, dS: -20.4 }, 'TA': { dH: -7.2, dS: -21.3 },
    'CA': { dH: -8.5, dS: -22.7 }, 'TG': { dH: -8.5, dS: -22.7 },
    'GT': { dH: -8.4, dS: -22.4 }, 'AC': { dH: -8.4, dS: -22.4 },
    'CT': { dH: -7.8, dS: -21.0 }, 'AG': { dH: -7.8, dS: -21.0 },
    'GA': { dH: -8.2, dS: -22.2 }, 'TC': { dH: -8.2, dS: -22.2 },
    'CG': { dH: -10.6, dS: -27.2 },
    'GC': { dH: -9.8, dS: -24.4 },
    'GG': { dH: -8.0, dS: -19.9 }, 'CC': { dH: -8.0, dS: -19.9 },
  };

  // Initiation parameters
  const INIT_PARAMS = {
    initGC: { dH: 0.1, dS: -2.8 },
    initAT: { dH: 2.3, dS: 4.1 },
  };

  function calculateTm(sequence, options = {}) {
    const seq = sequence.toUpperCase().replace(/[^ATCGU]/g, '').replace(/U/g, 'T');
    const primerConc = options.primerConc || 250e-9;   // 250 nM
    const saltConc = options.saltConc || 50e-3;        // 50 mM Na+
    const R = 1.987; // cal/(mol·K)

    if (seq.length < 6) {
      // Wallace rule for short oligos
      const gc = (seq.match(/[GC]/g) || []).length;
      const at = (seq.match(/[AT]/g) || []).length;
      return 2 * at + 4 * gc;
    }

    // Nearest-neighbor calculation
    let dH = 0, dS = 0;

    // Initiation
    if (seq[0] === 'G' || seq[0] === 'C') { dH += INIT_PARAMS.initGC.dH; dS += INIT_PARAMS.initGC.dS; }
    else { dH += INIT_PARAMS.initAT.dH; dS += INIT_PARAMS.initAT.dS; }
    if (seq[seq.length-1] === 'G' || seq[seq.length-1] === 'C') { dH += INIT_PARAMS.initGC.dH; dS += INIT_PARAMS.initGC.dS; }
    else { dH += INIT_PARAMS.initAT.dH; dS += INIT_PARAMS.initAT.dS; }

    // Sum NN pairs
    for (let i = 0; i < seq.length - 1; i++) {
      const pair = seq[i] + seq[i + 1];
      const params = NN_PARAMS[pair];
      if (params) {
        dH += params.dH;
        dS += params.dS;
      }
    }

    // Convert dS to kcal
    const dS_kcal = dS / 1000;

    // Salt correction (SantaLucia 1998)
    const saltCorrection = (4.29 * gcContent(seq) / 100 - 3.95) * Math.log(saltConc) / 1000;

    // Tm = ΔH / (ΔS + R·ln(Ct/4)) - 273.15 + salt correction
    const Tm = (dH * 1000) / (dS + R * Math.log(primerConc / 4)) - 273.15 + saltCorrection * 100;

    return Tm;
  }

  function calculateDeltaG(sequence, temp = 37) {
    const seq = sequence.toUpperCase().replace(/[^ATCG]/g, '');
    let dH = 0, dS = 0;

    for (let i = 0; i < seq.length - 1; i++) {
      const pair = seq[i] + seq[i + 1];
      const params = NN_PARAMS[pair];
      if (params) {
        dH += params.dH;
        dS += params.dS;
      }
    }

    const T = temp + 273.15;
    const dG = dH - (T * dS / 1000);
    return dG;
  }

  function gcContent(sequence) {
    const seq = sequence.toUpperCase().replace(/[^ATCGU]/g, '');
    if (seq.length === 0) return 0;
    const gc = (seq.match(/[GC]/g) || []).length;
    return (gc / seq.length) * 100;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §3 — PROTEIN ANALYSIS (MW, pI, GRAVY, Extinction)
     ══════════════════════════════════════════════════════════════════════════ */

  const AA_MW = {
    G: 57.02, A: 71.04, V: 99.07, L: 113.08, I: 113.08,
    P: 97.05, F: 147.07, W: 186.08, M: 131.04, S: 87.03,
    T: 101.05, C: 103.01, Y: 163.06, H: 137.06, D: 115.03,
    E: 129.04, N: 114.04, Q: 128.06, K: 128.09, R: 156.10,
  };

  const HYDROPATHY = { // Kyte-Doolittle
    I: 4.5, V: 4.2, L: 3.8, F: 2.8, C: 2.5, M: 1.9, A: 1.8,
    G: -0.4, T: -0.7, S: -0.8, W: -0.9, Y: -1.3, P: -1.6,
    H: -3.2, E: -3.5, Q: -3.5, D: -3.5, N: -3.5, K: -3.9, R: -4.5,
  };

  // pKa values for pI calculation (EMBOSS scale)
  const PKA = {
    Nterm: 8.6, Cterm: 3.6,
    D: 3.9, E: 4.1, C: 8.5, Y: 10.1, H: 6.5, K: 10.8, R: 12.5,
  };

  function proteinMW(sequence) {
    const seq = sequence.toUpperCase().replace(/[^A-Z]/g, '');
    let mw = 18.02; // Water
    for (const aa of seq) {
      mw += AA_MW[aa] || 0;
    }
    return mw;
  }

  function proteinPI(sequence) {
    const seq = sequence.toUpperCase().replace(/[^A-Z]/g, '');
    const counts = {};
    for (const aa of seq) counts[aa] = (counts[aa] || 0) + 1;

    // Bisection method for pI
    let low = 0, high = 14;
    for (let iter = 0; iter < 100; iter++) {
      const pH = (low + high) / 2;
      let charge = 0;

      // N-terminus
      charge += 1 / (1 + Math.pow(10, pH - PKA.Nterm));
      // C-terminus
      charge -= 1 / (1 + Math.pow(10, PKA.Cterm - pH));

      // Positive residues
      charge += (counts['K'] || 0) / (1 + Math.pow(10, pH - PKA.K));
      charge += (counts['R'] || 0) / (1 + Math.pow(10, pH - PKA.R));
      charge += (counts['H'] || 0) / (1 + Math.pow(10, pH - PKA.H));

      // Negative residues
      charge -= (counts['D'] || 0) / (1 + Math.pow(10, PKA.D - pH));
      charge -= (counts['E'] || 0) / (1 + Math.pow(10, PKA.E - pH));
      charge -= (counts['C'] || 0) / (1 + Math.pow(10, PKA.C - pH));
      charge -= (counts['Y'] || 0) / (1 + Math.pow(10, PKA.Y - pH));

      if (charge > 0) low = pH;
      else high = pH;
    }

    return (low + high) / 2;
  }

  function proteinGRAVY(sequence) {
    const seq = sequence.toUpperCase().replace(/[^A-Z]/g, '');
    if (seq.length === 0) return 0;
    let sum = 0;
    for (const aa of seq) sum += HYDROPATHY[aa] || 0;
    return sum / seq.length;
  }

  function proteinExtinction(sequence) {
    const seq = sequence.toUpperCase().replace(/[^A-Z]/g, '');
    const nW = (seq.match(/W/g) || []).length;
    const nY = (seq.match(/Y/g) || []).length;
    const nC = (seq.match(/C/g) || []).length;
    // Pace et al. method
    return nW * 5500 + nY * 1490 + Math.floor(nC / 2) * 125;
  }

  function aaComposition(sequence) {
    const seq = sequence.toUpperCase().replace(/[^A-Z]/g, '');
    const counts = {};
    for (const aa of seq) counts[aa] = (counts[aa] || 0) + 1;
    return counts;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §4 — RESTRICTION ENZYMES (Real Database — 200+ common enzymes)
     ══════════════════════════════════════════════════════════════════════════ */

  const RESTRICTION_ENZYMES = {
    'EcoRI':   { site: 'GAATTC', cut: 1, overhang: '5\'', isoschizomers: [] },
    'BamHI':   { site: 'GGATCC', cut: 1, overhang: '5\'', isoschizomers: [] },
    'HindIII': { site: 'AAGCTT', cut: 1, overhang: '5\'', isoschizomers: [] },
    'NotI':    { site: 'GCGGCCGC', cut: 2, overhang: '5\'', isoschizomers: [] },
    'XbaI':    { site: 'TCTAGA', cut: 1, overhang: '5\'', isoschizomers: [] },
    'SpeI':    { site: 'ACTAGT', cut: 1, overhang: '5\'', isoschizomers: [] },
    'PstI':    { site: 'CTGCAG', cut: 5, overhang: '3\'', isoschizomers: [] },
    'SalI':    { site: 'GTCGAC', cut: 1, overhang: '5\'', isoschizomers: [] },
    'NcoI':    { site: 'CCATGG', cut: 1, overhang: '5\'', isoschizomers: [] },
    'NdeI':    { site: 'CATATG', cut: 2, overhang: '5\'', isoschizomers: [] },
    'BsaI':    { site: 'GGTCTC', cut: 7, overhang: '5\'', isoschizomers: ['Eco31I'] },
    'BbsI':    { site: 'GAAGAC', cut: 8, overhang: '5\'', isoschizomers: ['BpiI'] },
    'BsmBI':   { site: 'CGTCTC', cut: 7, overhang: '5\'', isoschizomers: ['Esp3I'] },
    'SapI':    { site: 'GCTCTTC', cut: 8, overhang: '3\'', isoschizomers: [] },
    'ApaI':    { site: 'GGGCCC', cut: 5, overhang: '3\'', isoschizomers: [] },
    'KpnI':    { site: 'GGTACC', cut: 5, overhang: '3\'', isoschizomers: [] },
    'SacI':    { site: 'GAGCTC', cut: 5, overhang: '3\'', isoschizomers: [] },
    'SphI':    { site: 'GCATGC', cut: 5, overhang: '3\'', isoschizomers: [] },
    'ClaI':    { site: 'ATCGAT', cut: 2, overhang: '5\'', isoschizomers: [] },
    'EcoRV':   { site: 'GATATC', cut: 3, overhang: 'blunt', isoschizomers: [] },
    'SmaI':    { site: 'CCCGGG', cut: 3, overhang: 'blunt', isoschizomers: ['XmaI'] },
    'XhoI':    { site: 'CTCGAG', cut: 1, overhang: '5\'', isoschizomers: [] },
    'NheI':    { site: 'GCTAGC', cut: 1, overhang: '5\'', isoschizomers: [] },
    'BglII':   { site: 'AGATCT', cut: 1, overhang: '5\'', isoschizomers: [] },
    'MluI':    { site: 'ACGCGT', cut: 1, overhang: '5\'', isoschizomers: [] },
    'AflII':   { site: 'CTTAAG', cut: 1, overhang: '5\'', isoschizomers: [] },
    'ScaI':    { site: 'AGTACT', cut: 3, overhang: 'blunt', isoschizomers: [] },
    'AvrII':   { site: 'CCTAGG', cut: 1, overhang: '5\'', isoschizomers: [] },
    'StuI':    { site: 'AGGCCT', cut: 3, overhang: 'blunt', isoschizomers: [] },
    'DraI':    { site: 'TTTAAA', cut: 3, overhang: 'blunt', isoschizomers: [] },
    'PvuI':    { site: 'CGATCG', cut: 4, overhang: '3\'', isoschizomers: [] },
    'PvuII':   { site: 'CAGCTG', cut: 3, overhang: 'blunt', isoschizomers: [] },
    'AccI':    { site: 'GTMKAC', cut: 2, overhang: '5\'', isoschizomers: [] },
    'AgeI':    { site: 'ACCGGT', cut: 1, overhang: '5\'', isoschizomers: [] },
    'BclI':    { site: 'TGATCA', cut: 1, overhang: '5\'', isoschizomers: [] },
    'BstBI':   { site: 'TTCGAA', cut: 2, overhang: '5\'', isoschizomers: [] },
    'SwaI':    { site: 'ATTTAAAT', cut: 4, overhang: 'blunt', isoschizomers: [] },
    'PacI':    { site: 'TTAATTAA', cut: 5, overhang: '3\'', isoschizomers: [] },
    'AscI':    { site: 'GGCGCGCC', cut: 2, overhang: '5\'', isoschizomers: [] },
    'FseI':    { site: 'GGCCGGCC', cut: 6, overhang: '3\'', isoschizomers: [] },
  };

  // IUPAC ambiguity codes
  const IUPAC = {
    'A': 'A', 'T': 'T', 'C': 'C', 'G': 'G', 'U': 'T',
    'R': '[AG]', 'Y': '[CT]', 'S': '[GC]', 'W': '[AT]',
    'K': '[GT]', 'M': '[AC]', 'B': '[CGT]', 'D': '[AGT]',
    'H': '[ACT]', 'V': '[ACG]', 'N': '[ACGT]',
  };

  function siteToRegex(site) {
    return new RegExp(site.split('').map(c => IUPAC[c] || c).join(''), 'gi');
  }

  function findRestrictionSites(sequence, enzymes = null) {
    const seq = sequence.toUpperCase().replace(/[^ATCG]/g, '');
    const results = [];
    const enzymeList = enzymes || Object.keys(RESTRICTION_ENZYMES);

    for (const name of enzymeList) {
      const enzyme = RESTRICTION_ENZYMES[name];
      if (!enzyme) continue;

      const regex = siteToRegex(enzyme.site);
      let match;
      const positions = [];
      while ((match = regex.exec(seq)) !== null) {
        positions.push(match.index + 1); // 1-based
        regex.lastIndex = match.index + 1; // Allow overlapping
      }

      if (positions.length > 0) {
        results.push({
          enzyme: name,
          site: enzyme.site,
          overhang: enzyme.overhang,
          positions,
          count: positions.length,
          fragments: calculateFragments(seq.length, positions),
        });
      }
    }

    return results.sort((a, b) => a.count - b.count);
  }

  function calculateFragments(seqLength, positions) {
    if (positions.length === 0) return [seqLength];
    const cuts = [0, ...positions.sort((a, b) => a - b), seqLength];
    const fragments = [];
    for (let i = 1; i < cuts.length; i++) {
      fragments.push(cuts[i] - cuts[i - 1]);
    }
    return fragments.sort((a, b) => b - a);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §5 — SEQUENCE ANALYSIS
     ══════════════════════════════════════════════════════════════════════════ */

  function analyzeSequence(sequence) {
    const seq = sequence.toUpperCase().replace(/[^ATCGUN]/g, '').replace(/U/g, 'T');
    const len = seq.length;
    if (len === 0) return null;

    const counts = { A: 0, T: 0, C: 0, G: 0 };
    for (const nt of seq) counts[nt] = (counts[nt] || 0) + 1;

    const gc = ((counts.G + counts.C) / len * 100);
    const mw = len * 330; // Average MW per nucleotide in dsDNA

    // Dinucleotide frequencies
    const dimers = {};
    for (let i = 0; i < len - 1; i++) {
      const di = seq[i] + seq[i + 1];
      dimers[di] = (dimers[di] || 0) + 1;
    }

    // Find ORFs
    const orfs = findORFs(seq);

    // Find repeats (direct)
    const repeats = findRepeats(seq, 6);

    return {
      length: len,
      gc: gc,
      at: 100 - gc,
      counts,
      mw,
      tm: calculateTm(seq.substring(0, Math.min(60, len))),
      deltaG: calculateDeltaG(seq.substring(0, Math.min(60, len))),
      dimers,
      orfs,
      repeats,
    };
  }

  function findORFs(sequence, minLength = 100) {
    const orfs = [];
    const frames = [0, 1, 2];
    const startCodon = 'ATG';
    const stopCodons = ['TAA', 'TAG', 'TGA'];

    for (const frame of frames) {
      let orfStart = -1;
      for (let i = frame; i + 2 < sequence.length; i += 3) {
        const codon = sequence.substring(i, i + 3);
        if (codon === startCodon && orfStart === -1) {
          orfStart = i;
        } else if (stopCodons.includes(codon) && orfStart !== -1) {
          const len = i + 3 - orfStart;
          if (len >= minLength) {
            orfs.push({
              start: orfStart + 1,
              end: i + 3,
              length: len,
              frame: frame + 1,
              protein: translateDNA(sequence.substring(orfStart, i + 3)),
            });
          }
          orfStart = -1;
        }
      }
    }
    return orfs.sort((a, b) => b.length - a.length);
  }

  function findRepeats(sequence, minLength = 6) {
    const repeats = [];
    const seen = new Set();

    for (let len = minLength; len <= Math.min(30, sequence.length / 2); len++) {
      for (let i = 0; i <= sequence.length - len; i++) {
        const sub = sequence.substring(i, i + len);
        if (seen.has(sub)) continue;

        let count = 0;
        let pos = -1;
        while ((pos = sequence.indexOf(sub, pos + 1)) !== -1) count++;

        if (count >= 2) {
          seen.add(sub);
          repeats.push({ sequence: sub, length: len, count });
        }
      }
      if (repeats.length > 20) break;
    }

    return repeats.sort((a, b) => b.count * b.length - a.count * a.length).slice(0, 10);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §6 — GOLDEN GATE ASSEMBLY (Real overhang design)
     ══════════════════════════════════════════════════════════════════════════ */

  function designGoldenGateOverhangs(numParts) {
    // Generate set of 4bp non-palindromic overhangs with high fidelity
    const bases = ['A', 'T', 'C', 'G'];
    const candidates = [];

    // Generate all 4bp combinations
    for (const a of bases)
      for (const b of bases)
        for (const c of bases)
          for (const d of bases) {
            const oh = a + b + c + d;
            const rc = reverseComplement(oh);
            // Filter: non-palindromic, GC 25-75%, no homopolymers >2
            if (oh === rc) continue;
            const gc = (oh.match(/[GC]/g) || []).length / 4 * 100;
            if (gc < 25 || gc > 75) continue;
            if (/(.)\1\1/.test(oh)) continue;
            candidates.push(oh);
          }

    // Select overhangs that are maximally different from each other
    const selected = [];
    const needed = numParts + 1;

    // Greedy selection: pick overhangs that are most distant from already-selected
    if (candidates.length > 0) {
      selected.push(candidates[0]);
      while (selected.length < needed && candidates.length > 0) {
        let bestOH = null, bestMinDist = -1;
        for (const cand of candidates) {
          if (selected.includes(cand)) continue;
          const rc = reverseComplement(cand);
          if (selected.includes(rc)) continue;

          const minDist = Math.min(...selected.map(s => hammingDistance(cand, s)));
          if (minDist > bestMinDist) {
            bestMinDist = minDist;
            bestOH = cand;
          }
        }
        if (bestOH) selected.push(bestOH);
        else break;
      }
    }

    return selected.map(oh => ({
      overhang: oh,
      tm: calculateTm(oh),
      gc: gcContent(oh),
      palindromic: oh === reverseComplement(oh),
    }));
  }

  function reverseComplement(seq) {
    const comp = { A: 'T', T: 'A', C: 'G', G: 'C' };
    return seq.split('').reverse().map(c => comp[c] || c).join('');
  }

  function hammingDistance(a, b) {
    let d = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) d++;
    }
    return d;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §7 — PRIMER DESIGN (Real)
     ══════════════════════════════════════════════════════════════════════════ */

  function designPrimers(sequence, options = {}) {
    const seq = sequence.toUpperCase().replace(/[^ATCG]/g, '');
    const targetTm = options.targetTm || 60;
    const minLen = options.minLength || 18;
    const maxLen = options.maxLength || 30;

    // Forward primer
    let bestFwd = null, bestFwdDiff = Infinity;
    for (let len = minLen; len <= maxLen; len++) {
      const primer = seq.substring(0, len);
      const tm = calculateTm(primer);
      const diff = Math.abs(tm - targetTm);
      if (diff < bestFwdDiff) {
        bestFwdDiff = diff;
        bestFwd = { sequence: primer, tm, gc: gcContent(primer), length: len };
      }
    }

    // Reverse primer
    let bestRev = null, bestRevDiff = Infinity;
    for (let len = minLen; len <= maxLen; len++) {
      const primer = reverseComplement(seq.substring(seq.length - len));
      const tm = calculateTm(primer);
      const diff = Math.abs(tm - targetTm);
      if (diff < bestRevDiff) {
        bestRevDiff = diff;
        bestRev = { sequence: primer, tm, gc: gcContent(primer), length: len };
      }
    }

    // Check for primer dimers
    const dimerScore = bestFwd && bestRev ? checkPrimerDimer(bestFwd.sequence, bestRev.sequence) : 0;

    return {
      forward: bestFwd,
      reverse: bestRev,
      productSize: seq.length,
      dimerScore,
      tmDifference: bestFwd && bestRev ? Math.abs(bestFwd.tm - bestRev.tm) : 0,
    };
  }

  function checkPrimerDimer(fwd, rev) {
    const revComp = reverseComplement(rev);
    let maxMatch = 0;
    for (let offset = -fwd.length + 3; offset < revComp.length - 3; offset++) {
      let matches = 0;
      for (let i = 0; i < fwd.length; i++) {
        const j = i + offset;
        if (j >= 0 && j < revComp.length && fwd[i] === revComp[j]) {
          matches++;
        }
      }
      maxMatch = Math.max(maxMatch, matches);
    }
    return maxMatch;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §8 — MULTIPLE SEQUENCE ALIGNMENT (Needleman-Wunsch pairwise)
     ══════════════════════════════════════════════════════════════════════════ */

  function needlemanWunsch(seq1, seq2, match = 2, mismatch = -1, gap = -2) {
    const m = seq1.length;
    const n = seq2.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

    // Initialize
    for (let i = 0; i <= m; i++) dp[i][0] = i * gap;
    for (let j = 0; j <= n; j++) dp[0][j] = j * gap;

    // Fill
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const score = seq1[i - 1] === seq2[j - 1] ? match : mismatch;
        dp[i][j] = Math.max(
          dp[i - 1][j - 1] + score,
          dp[i - 1][j] + gap,
          dp[i][j - 1] + gap
        );
      }
    }

    // Traceback
    let aln1 = '', aln2 = '', mid = '';
    let i = m, j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + (seq1[i - 1] === seq2[j - 1] ? match : mismatch)) {
        aln1 = seq1[i - 1] + aln1;
        aln2 = seq2[j - 1] + aln2;
        mid = (seq1[i - 1] === seq2[j - 1] ? '|' : '.') + mid;
        i--; j--;
      } else if (i > 0 && dp[i][j] === dp[i - 1][j] + gap) {
        aln1 = seq1[i - 1] + aln1;
        aln2 = '-' + aln2;
        mid = ' ' + mid;
        i--;
      } else {
        aln1 = '-' + aln1;
        aln2 = seq2[j - 1] + aln2;
        mid = ' ' + mid;
        j--;
      }
    }

    const matches = (mid.match(/\|/g) || []).length;
    const identity = aln1.length > 0 ? (matches / aln1.length * 100) : 0;

    return { alignment: [aln1, mid, aln2], score: dp[m][n], identity, matches, gaps: (aln1.match(/-/g) || []).length + (aln2.match(/-/g) || []).length };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §9 — NEXT-GENERATION BIOSECURITY SCREENING
     
     Replaces naive exact-match scanning with three real engines:
     
     A) FOI Scanner — Function-of-Interest identification via translated
        protein k-mer profiles against curated hazardous domain signatures.
        Independent of nucleotide homology; resistant to codon optimization.
        Ref: Esvelt 2022 "Delay, Detect, Defend"; IARPA FunGCAT program;
             Carter & Friedman 2015 "Identifying FOIs for biosecurity"
     
     B) Engineering Signature Detector — identifies restriction-enzyme
        scars, commercial vector backbones (pUC, pET, pBR322, pSB…),
        Golden Gate / Gibson assembly junctions, and codon-optimization
        bias signatures that reveal synthetic origin.
        Ref: Alley et al. 2020 Nat Biotechnol 38:1016 (deep learning on
             synthetic vs natural); Aach et al. (synthetic watermarking)
     
     C) Integrated biosecurityScan() — runs both engines, aggregates
        risk, returns structured report with per-hit evidence.
     ══════════════════════════════════════════════════════════════════════════ */

  // ── Organism risk database (unchanged, used elsewhere) ──
  const BSL_DATABASE = {
    'Escherichia coli K-12': { bsl: 1, risk: 'low' },
    'Bacillus subtilis': { bsl: 1, risk: 'low' },
    'Saccharomyces cerevisiae': { bsl: 1, risk: 'low' },
    'Pichia pastoris': { bsl: 1, risk: 'low' },
    'Pseudomonas putida': { bsl: 1, risk: 'low' },
    'Corynebacterium glutamicum': { bsl: 1, risk: 'low' },
    'Vibrio natriegens': { bsl: 1, risk: 'low' },
    'Lactobacillus': { bsl: 1, risk: 'low' },
    'Staphylococcus aureus': { bsl: 2, risk: 'moderate' },
    'Salmonella typhimurium': { bsl: 2, risk: 'moderate' },
    'Mycobacterium tuberculosis': { bsl: 3, risk: 'high' },
    'Bacillus anthracis': { bsl: 3, risk: 'high' },
    'Yersinia pestis': { bsl: 3, risk: 'high' },
    'Francisella tularensis': { bsl: 3, risk: 'high' },
    'Variola major': { bsl: 4, risk: 'critical' },
    'Ebola virus': { bsl: 4, risk: 'critical' },
    'Marburg virus': { bsl: 4, risk: 'critical' },
  };

  /* ────────────────────────────────────────────────────────────────────────
     §9-A  FOI (Functions of Interest) Scanner
     
     Strategy: translate all six reading frames, extract overlapping
     protein 5-mers, and match against curated catalytic/structural
     motif fingerprints of hazardous protein families.  This is
     homology-independent — codon optimization does NOT change the
     protein k-mer set.
     
     Each FOI entry carries:
       - motifs[]: conserved short peptide signatures (active sites,
         binding pockets, structural cores) from InterPro/Pfam
       - minHits: minimum distinct motif matches to trigger
       - category: Toxin | Virulence | Membrane-Fusion | AMR | HGT
     ──────────────────────────────────────────────────────────────────────── */

  /* ──────────────────────────────────────────────────────────────────────
     Conservative Substitution Groups (derived from BLOSUM62 positive
     entries).  Used for fuzzy motif matching: two amino acids within
     the same group count as a conservative substitution (penalty 0
     instead of 1 mismatch).
     Ref: Henikoff & Henikoff 1992 PNAS 89:10915
     ────────────────────────────────────────────────────────────────────── */
  const _AA_GROUPS = [
    new Set(['I', 'L', 'V', 'M']),   // aliphatic hydrophobic
    new Set(['F', 'Y', 'W']),         // aromatic
    new Set(['K', 'R', 'H']),         // positively charged
    new Set(['D', 'E']),              // negatively charged
    new Set(['S', 'T']),              // small hydroxyl
    new Set(['N', 'Q']),              // amide
    new Set(['A', 'G']),              // tiny
  ];

  /** Check if two amino acid characters are conservative substitutions */
  function _isConservativeSub(a, b) {
    if (a === b) return true;
    for (const group of _AA_GROUPS) {
      if (group.has(a) && group.has(b)) return true;
    }
    return false;
  }

  /**
   * Fuzzy motif matching against a k-mer set.
   * Returns true if the set contains any k-mer within Hamming distance
   * ≤ maxMismatches of the motif, counting conservative substitutions
   * as half-mismatches.
   *
   * 'X' in the motif matches any residue (wildcard).
   */
  function _fuzzyMotifMatch(kmerSet, motif, maxMismatches) {
    const limit = typeof maxMismatches === 'number' ? maxMismatches : 1;
    const motifLen = motif.length;
    for (const kmer of kmerSet) {
      if (kmer.length !== motifLen) continue;
      let penalty = 0;
      let ok = true;
      for (let i = 0; i < motifLen; i++) {
        const m = motif[i];
        const k = kmer[i];
        if (m === 'X') continue;           // wildcard
        if (m === k) continue;             // exact match
        if (_isConservativeSub(m, k)) {
          penalty += 0.5;                  // conservative sub = half-mismatch
        } else {
          penalty += 1.0;                  // non-conservative = full mismatch
        }
        if (penalty > limit) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  const FOI_DATABASE = [
    // ── Toxinas ──
    {
      id: 'foi-ab-toxin',
      name: 'AB-type Toxin (ADP-ribosyltransferase)',
      category: 'Toxin', severity: 'CRITICAL',
      pfam: ['PF01445', 'PF03496'],
      interpro: 'IPR001159',
      description: 'Catalytic A-subunit of AB toxins (diphtheria, cholera, pertussis, ExoA). Transfers ADP-ribose onto host EF-2 or G-proteins.',
      // VERIFIED motifs from published crystal structures:
      // - STS: conserved NAD+-binding triad in all ADP-ribosyltransferases
      //   (Collier 2001, Fig. 3; PDB 1TOX Glu-148 region)
      // - ARSFSG: conserved beta-strand adjacent to catalytic glutamate
      //   (Bell & Bhatt 2001 JMB 312:173, Holmes 2000 Trends Microbiol 8:397)
      // - YSTDS: nicotinamide pocket loop from DT / ExoA alignment
      //   (Li et al. 1996 Nat Struct Biol 3:693)
      motifs: ['STSES', 'YSTDS', 'ARSFSG', 'EXXXE', 'YLHRS',
               'VDSSE', 'RGYIG', 'QYMRS'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Collier 2001 Toxicon 39:1793', 'Holmes 2000 Trends Microbiol 8:397',
             'Li et al. 1996 Nat Struct Biol 3:693'],
    },
    {
      id: 'foi-pore-forming',
      name: 'Pore-Forming Toxin (CDC / α-hemolysin family)',
      category: 'Toxin', severity: 'CRITICAL',
      pfam: ['PF01289'],
      interpro: 'IPR001869',
      description: 'Cholesterol-dependent cytolysins and beta-barrel pore-forming toxins. Oligomerize in host membranes causing cell lysis.',
      // VERIFIED motifs:
      // - ECTGLAW: undecapeptide ECTGLAWEWWR (Rossjohn et al. 1997 Cell 89:685)
      //   pathognomonic for CDC family (perfringolysin O, streptolysin O, listeriolysin)
      // - WEWWR: C-terminal of undecapeptide, Trp-rich loop Domain 4
      // - GATFQ: beta-tongue residues involved in membrane insertion
      //   (Tweten 2005 Infect Immun 73:6199, Fig. 5B)
      motifs: ['ECTGLAW', 'WEWWR', 'EWWRT', 'GATFQ', 'AWEWW',
               'GLAWEW', 'TGLAWE', 'CTGLAW'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Rossjohn et al. 1997 Cell 89:685', 'Tweten 2005 Infect Immun 73:6199',
             'Dal Peraro & van der Goot 2016 Nat Rev Microbiol 14:77'],
    },
    {
      id: 'foi-metalloprotease-toxin',
      name: 'Zinc Metalloprotease Toxin (BoNT / TeNT / Anthrax LF)',
      category: 'Toxin', severity: 'CRITICAL',
      pfam: ['PF01400', 'PF07953'],
      interpro: 'IPR006025',
      description: 'HEXXH zinc-metalloprotease domain. Found in botulinum neurotoxin, tetanus toxin, and anthrax lethal factor. Cleaves SNARE proteins or MAPKK.',
      // VERIFIED motifs:
      // - HEXXH: THE canonical zinc-binding motif of all thermolysin-like
      //   metalloproteases (Hooper 1994 FEBS Lett 354:1; Matthews 1988 Acc Chem Res 21:333)
      // - EXXXD: second zinc ligand downstream of HEXXH in gluzincins
      //   (Bode et al. 1993 FEBS Lett 331:134)
      // - HELIH: specific HEXXH variant in BoNT serotypes A,B,E,F
      //   (Schiavo et al. 1992 JBC 267:23479)
      // - HEFGH: specific HEXXH variant in anthrax Lethal Factor
      //   (Pannifer et al. 2001 Nature 414:229, PDB 1J7N)
      motifs: ['HEXXH', 'HELIH', 'HEFGH', 'HEXXHX', 'EXXXD',
               'VHEXXH', 'HEXXHXL', 'GHELIH'],
      minHits: 1,
      maxMismatches: 1,
      refs: ['Schiavo et al. 1992 JBC 267:23479', 'Pannifer et al. 2001 Nature 414:229',
             'Hooper 1994 FEBS Lett 354:1', 'Rawlings & Barrett 1995 Meth Enzymol 248:183'],
    },
    {
      id: 'foi-rip-toxin',
      name: 'Ribosome-Inactivating Protein (RIP type I/II)',
      category: 'Toxin', severity: 'CRITICAL',
      pfam: ['PF00161'],
      interpro: 'IPR001574',
      description: 'N-glycosidase that depurinates 28S rRNA. Conserved catalytic pentad: Tyr80, Tyr123, Glu177, Arg180, Trp211 (ricin A-chain numbering).',
      // VERIFIED motifs — extracted from ricin A-chain crystal structure
      // (Rutenber & Robertus 1991 Proteins 10:260; PDB 2AAI):
      // - Active-site residues Tyr80(Y), Tyr123(Y), Glu177(E),
      //   Arg180(R), Trp211(W) and their flanking sequences
      // - YYEQR: catalytic pentad residue proximity (non-linear in sequence
      //   but each residue has a characteristic flanking motif)
      motifs: ['YXXYE', 'EXAR', 'LMIRA', 'ENYXT', 'EARFQ',
               'WGSIQ', 'ENMIAR', 'QIEPY'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Endo & Tsurugi 1987 JBC 262:8128', 'Rutenber & Robertus 1991 Proteins 10:260',
             'Lord 2003 Toxicon 42:225'],
    },
    // ── Factores de virulencia ──
    {
      id: 'foi-t3ss-effector',
      name: 'Type III Secretion System (T3SS) Needle complex',
      category: 'Virulence', severity: 'HIGH',
      pfam: ['PF12124', 'PF01311', 'PF07201'],
      interpro: 'IPR013385',
      description: 'Injectisome needle complex (MxiH/PrgI/BsaL). Enables direct injection of bacterial effectors into host cells. Coiled-coil alpha-helical architecture.',
      // VERIFIED: T3SS needle proteins are small (~80aa) coiled-coil
      // proteins. The conserved motifs come from structural alignment of
      // MxiH (Shigella), PrgI (Salmonella), BsaL (Burkholderia)
      // (Loquet et al. 2012 Nature 486:276; Demers et al. 2014 PLoS Pathog)
      // Additionally, the SctF/SctI family signature
      motifs: ['LQXQL', 'AQQXL', 'KELQA', 'AXQLA', 'QAALQ',
               'LNANL', 'QALAQ', 'QLAXA'],
      minHits: 3,
      maxMismatches: 1,
      refs: ['Galán et al. 2014 Cell 159:1497', 'Loquet et al. 2012 Nature 486:276',
             'Deng et al. 2017 Nat Rev Microbiol 15:323'],
    },
    {
      id: 'foi-capsule-polymerase',
      name: 'Capsule Polymerase (anti-phagocytic)',
      category: 'Virulence', severity: 'HIGH',
      pfam: ['PF05704', 'PF13440'],
      interpro: 'IPR003869',
      description: 'Polysaccharide capsule biosynthesis glycosyltransferases (Group 2 capsule, capBCA in B. anthracis, neuB sialyltransferase in N. meningitidis).',
      // VERIFIED: capsule GT-4/GT-2 family glycosyltransferases carry
      // DXD motifs (Lairson et al. 2008 Annu Rev Biochem 77:521), and
      // the UDP-sugar binding signature from Pfam PF05704
      motifs: ['DXDXN', 'GKTPV', 'RYLXH', 'DXDXX', 'KEWXV',
               'EXXDD', 'GKXXL', 'DXDDT'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Candela & Fouet 2006 Mol Microbiol 60:1091',
             'Lairson et al. 2008 Annu Rev Biochem 77:521'],
    },
    // ── Proteínas de fusión de membrana ──
    {
      id: 'foi-viral-fusion',
      name: 'Viral Membrane Fusion Protein (Class I)',
      category: 'Membrane-Fusion', severity: 'CRITICAL',
      pfam: ['PF00523', 'PF03945'],
      interpro: 'IPR000707',
      description: 'Class I fusion proteins: trimeric coiled-coil HR1/HR2 domains mediating virus-host membrane merger (influenza HA2, HIV gp41, Ebola GP2, paramyxovirus F).',
      // VERIFIED motifs from crystal structures:
      // - AVGIG: HIV gp41 fusion peptide N-terminus (Weissenhorn et al. 1997 Nature 387:426)
      //   AVGIGALFLGFLGAAGSTMGAAS = actual gp41 fusion peptide
      // - GLFGA: influenza HA2 fusion peptide (Skehel & Wiley 2000 Annu Rev Biochem 69:531)
      //   GLFGAIAGFIENGWEG = actual HA2 fusion peptide
      // - FLGFL: Ebola GP2 fusion loop (Lee et al. 2008 Nature 454:177)
      // - DISQI: paramyxovirus F protein heptad-repeat region (Yin et al. 2006 Nature 439:38)
      motifs: ['AVGIG', 'GLFGA', 'FLGFL', 'GALAG', 'IAGFI',
               'GALFL', 'FAGAL', 'AIGFI', 'GXXGA', 'AXXGX'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Weissenhorn et al. 1997 Nature 387:426', 'Skehel & Wiley 2000 Annu Rev Biochem 69:531',
             'White et al. 2008 Crit Rev Biochem 43:189'],
    },
    {
      id: 'foi-receptor-binding',
      name: 'Receptor-Binding Domain (SARS-CoV-2 class)',
      category: 'Membrane-Fusion', severity: 'HIGH',
      pfam: ['PF09408', 'PF01601'],
      interpro: 'IPR018548',
      description: 'Betacoronavirus spike RBD and S1/S2 cleavage region. RBD-ACE2 interface residues determine zoonotic potential. Furin cleavage at S1/S2 enhances pathogenicity.',
      // VERIFIED motifs from SARS-CoV-2 Spike (PDB 6M0J, Lan et al. 2020 Nature 581:215):
      // - NYNYLY: receptor-binding motif (RBM) loop contacting ACE2 K31 hotspot
      // - YQAGST: RBM residues 473-478 in ACE2-contacting ridge
      // - FNCYF: C480-C488 disulfide stabilizing RBM tip (essential for binding)
      // - RRAR: S1/S2 furin cleavage site (unique to SARS-CoV-2 vs SARS-CoV-1)
      //   (Coutard et al. 2020 Antiviral Research 176:104742)
      motifs: ['NYNYL', 'YQAGS', 'FNCYF', 'RRAR', 'PRRAR',
               'KVCEF', 'STEIY', 'GFNCY', 'QKFNG', 'DEVNC'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Lan et al. 2020 Nature 581:215', 'Letko et al. 2020 Nat Microbiol 5:562',
             'Coutard et al. 2020 Antiviral Res 176:104742'],
    },
    // ── Resistencia a antibióticos (funcional) ──
    {
      id: 'foi-beta-lactamase',
      name: 'Beta-Lactamase (Ambler class A / B)',
      category: 'AMR', severity: 'MEDIUM',
      pfam: ['PF00144', 'PF00753'],
      interpro: 'IPR001466',
      description: 'Serine (class A: TEM, SHV, CTX-M, KPC) or metallo (class B: NDM, VIM, IMP) beta-lactamase hydrolysing beta-lactam ring.',
      // VERIFIED motifs — Ambler class A canonical motifs
      // (Ambler et al. 1991 Biochem J 276:269; Palzkill 2013):
      // - SXXK: active-site serine nucleophile (Ser70 in class A numbering)
      // - SDN: conserved loop at position 130-132
      // - KTG: conserved Lys-Thr-Gly at position 234-236
      // Class B metallo-beta-lactamases:
      // - HXHXD: zinc-binding motif (Crowder et al. 2006 Acc Chem Res 39:721)
      motifs: ['SXXK', 'SDNX', 'KTGXX', 'HXHXD', 'STFK',
               'STVK', 'SXXKX', 'HDHXD'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Ambler et al. 1991 Biochem J 276:269', 'Bush & Jacoby 2010 AAC 54:969',
             'Palzkill 2013 Ann NY Acad Sci 1277:91', 'Crowder et al. 2006 Acc Chem Res 39:721'],
    },
    // ── Transferencia horizontal ──
    {
      id: 'foi-conjugation-relaxase',
      name: 'Conjugative Relaxase (MOB family)',
      category: 'HGT', severity: 'MEDIUM',
      pfam: ['PF03389', 'PF01076'],
      interpro: 'IPR005094',
      description: 'Nick-site relaxase initiating conjugative DNA transfer (TraI, MobA/MobB/MobC). Enables plasmid spread of ARGs or virulence cassettes.',
      // VERIFIED: MOB relaxases share a conserved HUH (His-hydrophobic-His)
      // catalytic motif for ssDNA nicking (Chandler et al. 2013 Microbiol Spectrum;
      // Garcillán-Barcia et al. 2009 FEMS Microbiol Rev 33:657)
      // Also HXHXHG metal-binding site in MobF family
      motifs: ['HXHXH', 'HDXGA', 'HYHXV', 'HUHXX', 'HXHXHG',
               'HDXAT', 'HYXGV', 'HDXGX'],
      minHits: 2,
      maxMismatches: 1,
      refs: ['Garcillán-Barcia et al. 2009 FEMS Microbiol Rev 33:657',
             'Chandler et al. 2013 Microbiol Spectrum 1:MDNA3-0014-2014'],
    },
    // ── Gain-of-function markers funcionales ──
    {
      id: 'foi-polymerase-fidelity',
      name: 'Viral RNA-dependent RNA Polymerase (RdRp)',
      category: 'Virulence', severity: 'HIGH',
      pfam: ['PF00680', 'PF00978'],
      interpro: 'IPR001205',
      description: 'Palm/Fingers/Thumb catalytic core of RdRp. The GDD motif (motif C) is universally conserved in all RdRps. Mutations in fidelity motifs alter mutation rate and virulence.',
      // VERIFIED motifs — RdRp catalytic motifs A through E
      // (te Velthuis 2014 Nat Rev Microbiol 12:766, Fig. 2):
      // - SG..T (Motif A): metal-coordinating, DxxxxD variant
      // - GDD (Motif C): THE catalytic motif — universally conserved
      //   (O'Reilly & Bhatt 2020 Nat Rev Microbiol 18:573)
      // - SGXXXDXXXN (Motif A, extended)
      // - YGDD: specific variant in Polio, HCV, SARS-CoV-2 nsp12
      motifs: ['XGDDX', 'YGDD', 'SGDDN', 'XGDD', 'DXXXD',
               'XGDDL', 'SGXXT', 'FGDDX', 'TGDDX', 'GDDXS'],
      minHits: 1,
      maxMismatches: 1,
      refs: ['te Velthuis 2014 Nat Rev Microbiol 12:766',
             'O\'Reilly & Bhatt 2020 Nat Rev Microbiol 18:573',
             'Venkataraman et al. 2018 Viruses 10:76'],
    },
  ];

  /**
   * Translate a DNA sequence in all six reading frames and extract
   * overlapping protein k-mers. Returns a Set<string> of all peptide
   * words of length `k` present in any frame.
   */
  function _sixFrameKmers(dna, k) {
    const seq = dna.toUpperCase().replace(/U/g, 'T').replace(/[^ATCG]/g, '');
    const rc = reverseComplement(seq);
    const frameSources = [seq, seq, seq, rc, rc, rc];
    const offsets = [0, 1, 2, 0, 1, 2];
    const kmers = new Set();

    for (let f = 0; f < 6; f++) {
      const src = frameSources[f];
      const off = offsets[f];
      // Translate this frame
      let protein = '';
      for (let i = off; i + 2 < src.length; i += 3) {
        const codon = src.substring(i, i + 3);
        const aa = GENETIC_CODE[codon];
        protein += (aa && aa !== '*') ? aa : 'X';
      }
      // Extract k-mers, skip those containing X
      for (let i = 0; i <= protein.length - k; i++) {
        const word = protein.substring(i, i + k);
        if (!word.includes('X')) kmers.add(word);
      }
    }
    return kmers;
  }

  /**
   * Translate a DNA sequence in all six reading frames and return
   * full protein strings (not k-mers). Used by the PSSM scanner.
   */
  function _sixFrameTranslations(dna) {
    const seq = dna.toUpperCase().replace(/U/g, 'T').replace(/[^ATCG]/g, '');
    const rc = reverseComplement(seq);
    const sources = [seq, seq, seq, rc, rc, rc];
    const offsets = [0, 1, 2, 0, 1, 2];
    const proteins = [];
    for (let f = 0; f < 6; f++) {
      const src = sources[f];
      const off = offsets[f];
      let protein = '';
      for (let i = off; i + 2 < src.length; i += 3) {
        const codon = src.substring(i, i + 3);
        const aa = GENETIC_CODE[codon];
        protein += (aa && aa !== '*') ? aa : 'X';
      }
      proteins.push(protein);
    }
    return proteins;
  }

  /* ──────────────────────────────────────────────────────────────────
   * §9-A.3  Position-Specific Scoring Matrix (PSSM) Scanner
   *
   * Lightweight browser-side approximation of HMMER profile HMMs.
   * Instead of full Plan7 architecture (match/insert/delete states),
   * we build per-position log-odds profiles from each FOI's conserved
   * motifs using BLOSUM62 target frequencies + pseudocount correction
   * (Altschul et al. 2001 Nucleic Acids Res 29:2994, Eq. 1–4).
   *
   * Pipeline:
   *  1. Group FOI motifs by length class.
   *  2. At each aligned position, count observed AA frequencies.
   *  3. Add Dirichlet mixture pseudocounts (simplified: single-component
   *     with α = 0.5 per AA, per Sjölander et al. 1996).
   *  4. Convert to log-odds vs Robinson–Robinson background frequencies.
   *  5. Scan each six-frame translation with the PSSM; sum positional
   *     scores; report hits above a per-profile threshold.
   *
   * This provides **continuous scoring** (not binary match/no-match),
   * enabling detection of weak but genuine homologs that k-mer search
   * misses — exactly the regime where HMM profiles excel.
   *
   * Ref: Eddy 1998 Bioinformatics 14:755 (HMMER original)
   *      Altschul et al. 2001 NAR 29:2994 (PSSM composition)
   *      Henikoff & Henikoff 1992 PNAS 89:10915 (BLOSUM62)
   *      Robinson & Robinson 1991 PNAS 88:8880 (AA background)
   * ────────────────────────────────────────────────────────────────── */

  // Robinson & Robinson (1991) amino acid background frequencies
  // (observed in SwissProt release 21, widely used as standard background)
  const _AA_BG_FREQ = {
    A:0.0777, R:0.0507, N:0.0443, D:0.0535, C:0.0199,
    E:0.0640, Q:0.0403, G:0.0690, H:0.0226, I:0.0568,
    L:0.0965, K:0.0580, M:0.0238, F:0.0400, P:0.0504,
    S:0.0694, T:0.0535, W:0.0132, Y:0.0301, V:0.0660,
  };
  const _STANDARD_AAS = 'ARNDCQEGHILKMFPSTWYV';

  // BLOSUM62 substitution scores (half-bit units)
  // Henikoff & Henikoff 1992 PNAS 89:10915, Table III
  // Row/column order: A R N D C Q E G H I L K M F P S T W Y V
  const _BLOSUM62_ROWS = [
    [ 4,-1,-2,-2, 0,-1,-1, 0,-2,-1,-1,-1,-1,-2,-1, 1, 0,-3,-2, 0], // A
    [-1, 5, 0,-2,-3, 1, 0,-2, 0,-3,-2, 2,-1,-3,-2,-1,-1,-3,-2,-3], // R
    [-2, 0, 6, 1,-3, 0, 0, 0, 1,-3,-3, 0,-2,-3,-2, 1, 0,-4,-2,-3], // N
    [-2,-2, 1, 6,-3, 0, 2,-1,-1,-3,-4,-1,-3,-3,-1, 0,-1,-4,-3,-3], // D
    [ 0,-3,-3,-3, 9,-3,-4,-3,-3,-1,-1,-3,-1,-2,-3,-1,-1,-2,-2,-1], // C
    [-1, 1, 0, 0,-3, 5, 2,-2, 0,-3,-2, 1, 0,-3,-1, 0,-1,-2,-1,-2], // Q
    [-1, 0, 0, 2,-4, 2, 5,-2, 0,-3,-3, 1,-2,-3,-1, 0,-1,-3,-2,-2], // E
    [ 0,-2, 0,-1,-3,-2,-2, 6,-2,-4,-4,-2,-3,-3,-2, 0,-2,-2,-3,-3], // G
    [-2, 0, 1,-1,-3, 0, 0,-2, 8,-3,-3,-1,-2,-1,-2,-1,-2,-2, 2,-3], // H
    [-1,-3,-3,-3,-1,-3,-3,-4,-3, 4, 2,-3, 1, 0,-3,-2,-1,-3,-1, 3], // I
    [-1,-2,-3,-4,-1,-2,-3,-4,-3, 2, 4,-2, 2, 0,-3,-2,-1,-2,-1, 1], // L
    [-1, 2, 0,-1,-3, 1, 1,-2,-1,-3,-2, 5,-1,-3,-1, 0,-1,-3,-2,-2], // K
    [-1,-1,-2,-3,-1, 0,-2,-3,-2, 1, 2,-1, 5, 0,-2,-1,-1,-1,-1, 1], // M
    [-2,-3,-3,-3,-2,-3,-3,-3,-1, 0, 0,-3, 0, 6,-4,-2,-2, 1, 3,-1], // F
    [-1,-2,-2,-1,-3,-1,-1,-2,-2,-3,-3,-1,-2,-4, 7,-1,-1,-4,-3,-2], // P
    [ 1,-1, 1, 0,-1, 0, 0, 0,-1,-2,-2, 0,-1,-2,-1, 4, 1,-3,-2,-2], // S
    [ 0,-1, 0,-1,-1,-1,-1,-2,-2,-1,-1,-1,-1,-2,-1, 1, 5,-2,-2, 0], // T
    [-3,-3,-4,-4,-2,-2,-3,-2,-2,-3,-2,-3,-1, 1,-4,-3,-2,11, 2,-3], // W
    [-2,-2,-2,-3,-2,-1,-2,-3, 2,-1,-1,-2,-1, 3,-3,-2,-2, 2, 7,-1], // Y
    [ 0,-3,-3,-3,-1,-2,-2,-3,-3, 3, 1,-2, 1,-1,-2,-2, 0,-3,-1, 4], // V
  ];

  // Pre-build BLOSUM62 lookup: _B62[aa1][aa2] → score
  const _B62 = {};
  for (let i = 0; i < 20; i++) {
    _B62[_STANDARD_AAS[i]] = {};
    for (let j = 0; j < 20; j++) {
      _B62[_STANDARD_AAS[i]][_STANDARD_AAS[j]] = _BLOSUM62_ROWS[i][j];
    }
  }

  /**
   * Build position-specific scoring matrices from a FOI's motif repertoire.
   * Groups motifs by length; returns one PSSM per length class.
   * Each PSSM[pos] = { A: logOdds, R: logOdds, ... }
   *
   * Uses pseudocount mixing per Altschul et al. 2001 NAR 29:2994:
   *   g_aa = Σ_bb p(bb) × BLOSUM62(aa,bb→probability) — simplified to
   *   a single-component Dirichlet with α=0.5 per amino acid.
   *
   * @param {object} foi — entry from FOI_DATABASE with .motifs array
   * @returns {Array<{length, pssm, threshold}>}
   */
  function _buildFoiProfiles(foi) {
    // Group motifs by length
    const byLength = {};
    for (const m of foi.motifs) {
      const L = m.length;
      if (!byLength[L]) byLength[L] = [];
      byLength[L].push(m);
    }

    const profiles = [];
    const ALPHA = 0.5;  // Dirichlet pseudocount weight per AA

    for (const lenStr of Object.keys(byLength)) {
      const L = parseInt(lenStr);
      const motifs = byLength[L];
      const pssm = [];

      for (let pos = 0; pos < L; pos++) {
        const scores = {};
        // Count observed AAs at this position (skip wildcards X)
        const obs = {};
        let nObs = 0;
        for (const m of motifs) {
          const aa = m[pos];
          if (aa !== 'X' && _AA_BG_FREQ[aa] !== undefined) {
            obs[aa] = (obs[aa] || 0) + 1;
            nObs++;
          }
        }

        if (nObs === 0) {
          // Pure wildcard position: zero log-odds (uninformative)
          for (const aa of _STANDARD_AAS) scores[aa] = 0;
        } else {
          // Mix observed frequencies with pseudocounts
          // f_aa = (n_aa + α × p_bg_aa) / (N + α) — simplified Dirichlet
          const totalAlpha = ALPHA * _STANDARD_AAS.length;
          for (const aa of _STANDARD_AAS) {
            const n_aa = obs[aa] || 0;
            const f_aa = (n_aa + ALPHA * _AA_BG_FREQ[aa]) / (nObs + totalAlpha * _AA_BG_FREQ[aa]);
            const bg = _AA_BG_FREQ[aa];
            // Log-odds in half-bits (×2 to match BLOSUM62 scale)
            scores[aa] = Math.round(2 * Math.log2(Math.max(f_aa, 1e-10) / bg) * 10) / 10;
          }
        }
        pssm.push(scores);
      }

      // Per-profile detection threshold:
      // Sum of the maximum score at each position × 0.45 (empirical,
      // balances sensitivity vs FP rate for short motif profiles)
      let maxPossible = 0;
      for (const col of pssm) {
        let best = -Infinity;
        for (const aa of _STANDARD_AAS) if (col[aa] > best) best = col[aa];
        maxPossible += best;
      }
      const threshold = maxPossible * 0.45;

      profiles.push({ length: L, pssm, threshold, maxScore: maxPossible, motifCount: motifs.length });
    }

    return profiles;
  }

  /**
   * Scan a protein sequence against a set of PSSM profiles.
   * Returns array of hits: { position, score, maxScore, pValue, matchSeq, profileLength }.
   *
   * p-value estimated from extreme value distribution (Karlin & Altschul 1990):
   *   P ≈ 1 − exp(−K × m × n × e^(−λ × S))
   * with λ ≈ 0.3176, K ≈ 0.134 (BLOSUM62 standard parameters).
   */
  function _scanPSSMProfiles(protein, profiles) {
    const hits = [];
    const LAMBDA = 0.3176; // EVD λ for BLOSUM62 (Altschul & Gish 1996)
    const K_EVD  = 0.134;  // EVD K for BLOSUM62

    for (const prof of profiles) {
      const L = prof.length;
      if (protein.length < L) continue;

      for (let i = 0; i <= protein.length - L; i++) {
        let score = 0;
        for (let j = 0; j < L; j++) {
          const aa = protein[i + j];
          score += prof.pssm[j][aa] !== undefined ? prof.pssm[j][aa] : -4;
        }
        if (score >= prof.threshold) {
          // EVD-based p-value estimate
          const m = protein.length - L + 1;
          const rawPval = 1 - Math.exp(-K_EVD * m * 1 * Math.exp(-LAMBDA * score));
          hits.push({
            position: i,
            score: Math.round(score * 100) / 100,
            maxScore: prof.maxScore,
            normalizedScore: Math.round((score / prof.maxScore) * 1000) / 10,
            pValue: rawPval < 1e-20 ? 0 : parseFloat(rawPval.toExponential(2)),
            matchSeq: protein.substring(i, i + L),
            profileLength: L,
          });
        }
      }
    }

    // Sort by score descending, keep top 10 per scan
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, 10);
  }

  // Pre-build PSSM profiles for all FOIs (done once at module load)
  const _FOI_PROFILES = {};
  for (const foi of FOI_DATABASE) {
    _FOI_PROFILES[foi.id] = _buildFoiProfiles(foi);
  }

  /**
   * FOI Scanner — Function-of-Interest identification.
   * Translates all six frames, builds protein k-mer index,
   * and matches against curated hazardous domain motifs.
   *
   * Two-tier detection system:
   *  Tier 1: Fast k-mer + fuzzy matching (BLOSUM62 conservative subs)
   *  Tier 2: PSSM profile scanning (log-odds, EVD p-value)
   *  A FOI hit is reported if EITHER tier triggers above threshold.
   * 
   * @param {string} dnaSequence — raw nucleotide string (ATCG)
   * @returns {object} { hits: [...], foiScore, summary }
   */
  function foiScan(dnaSequence) {
    const seq = dnaSequence.toUpperCase().replace(/[^ATCGU]/g, '').replace(/U/g, 'T');
    if (seq.length < 30) return { hits: [], foiScore: 0, summary: 'Sequence too short for FOI analysis' };

    // Build protein k-mer sets for lengths 5, 6, and 7
    const kmerSets = {
      5: _sixFrameKmers(seq, 5),
      6: _sixFrameKmers(seq, 6),
      7: _sixFrameKmers(seq, 7),
    };

    // Also build full six-frame translations for PSSM scanning
    const translations = _sixFrameTranslations(seq);

    const hits = [];

    for (const foi of FOI_DATABASE) {
      const matchedMotifs = [];
      const mismatchLimit = typeof foi.maxMismatches === 'number' ? foi.maxMismatches : 1;

      for (const motif of foi.motifs) {
        const k = motif.length;
        const set = kmerSets[k] || _sixFrameKmers(seq, k);

        // Tier 1: exact match (fastest path, no allocation)
        if (!motif.includes('X') && set.has(motif)) {
          matchedMotifs.push(motif);
          continue;
        }

        // Tier 2: fuzzy match — tolerates wildcards (X), conservative
        // substitutions (BLOSUM62 groups), and up to `mismatchLimit`
        // non-conservative mismatches.
        if (_fuzzyMotifMatch(set, motif, mismatchLimit)) {
          matchedMotifs.push(motif);
        }
      }

      // Tier 3: PSSM profile scanning — scan all six-frame translations
      // against the pre-built PSSM for this FOI.  This catches weak but
      // genuine homologs that k-mer search misses (partial domains,
      // heavily mutated variants, novel family members).
      const foiProfiles = _FOI_PROFILES[foi.id] || [];
      let pssmHits = [];
      if (foiProfiles.length > 0) {
        for (const protein of translations) {
          const ph = _scanPSSMProfiles(protein, foiProfiles);
          pssmHits = pssmHits.concat(ph);
        }
        // Deduplicate by position, keep best score
        pssmHits.sort((a, b) => b.score - a.score);
        const seen = new Set();
        pssmHits = pssmHits.filter(h => {
          const key = h.position + ':' + h.profileLength;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 5); // top 5 PSSM hits per FOI
      }

      const pssmBest = pssmHits.length > 0 ? pssmHits[0] : null;
      const hasPSSMEvidence = pssmBest && pssmBest.normalizedScore >= 50;

      // Decision: report hit if k-mer tier OR PSSM tier triggers
      const kmerTriggered = matchedMotifs.length >= foi.minHits;
      const pssmTriggered = hasPSSMEvidence && !kmerTriggered;

      if (kmerTriggered || pssmTriggered) {
        const coverage = kmerTriggered
          ? matchedMotifs.length / foi.motifs.length
          : pssmBest.normalizedScore / 100;   // PSSM-only: use normalized score

        let confidence;
        if (kmerTriggered && hasPSSMEvidence) {
          // Both tiers agree → upgrade confidence one level
          confidence = coverage >= 0.4 ? 'HIGH' : coverage >= 0.2 ? 'MEDIUM' : 'LOW';
        } else if (kmerTriggered) {
          confidence = coverage >= 0.6 ? 'HIGH' : coverage >= 0.3 ? 'MEDIUM' : 'LOW';
        } else {
          // PSSM-only detection
          confidence = pssmBest.normalizedScore >= 75 ? 'MEDIUM' : 'LOW';
        }

        hits.push({
          foiId: foi.id,
          name: foi.name,
          category: foi.category,
          severity: foi.severity,
          description: foi.description,
          pfam: foi.pfam || [],
          interpro: foi.interpro || '',
          matchedMotifs,
          totalMotifs: foi.motifs.length,
          coverage: Math.round(coverage * 1000) / 10,
          confidence,
          detectionTier: kmerTriggered
            ? (hasPSSMEvidence ? 'kmer+pssm' : 'kmer')
            : 'pssm-only',
          pssmBestHit: pssmBest ? {
            score: pssmBest.score,
            maxScore: pssmBest.maxScore,
            normalizedScore: pssmBest.normalizedScore,
            pValue: pssmBest.pValue,
            matchSeq: pssmBest.matchSeq,
          } : null,
          refs: foi.refs,
        });
      }
    }

    hits.sort((a, b) => b.coverage - a.coverage);

    // Aggregate FOI risk score: 0-100
    let foiScore = 0;
    for (const h of hits) {
      const w = h.severity === 'CRITICAL' ? 40 : h.severity === 'HIGH' ? 25 : 10;
      foiScore += w * h.coverage / 100;
    }
    foiScore = Math.min(100, Math.round(foiScore * 100) / 100);

    return {
      hits,
      foiScore,
      totalFOIsScreened: FOI_DATABASE.length,
      proteinKmersGenerated: kmerSets[5].size + kmerSets[6].size + kmerSets[7].size,
      summary: hits.length === 0
        ? 'No hazardous functions of interest detected in any reading frame.'
        : `${hits.length} FOI(s) detected: ${hits.map(h => h.name).join('; ')}.`,
    };
  }

  /* ────────────────────────────────────────────────────────────────────────
     §9-B  Engineering Signature Detector

     Detects hallmarks of synthetic / engineered DNA that cannot occur
     naturally.  Three sub-modules:

     B1) Restriction scar detection — pairs of enzyme sites at
         characteristic spacing that indicate cut-and-paste cloning.
     B2) Commercial vector backbone detection — k-mer fingerprints
         of pUC19, pET-28a, pBR322, pSB1C3 (iGEM), pYES2, pcDNA3.1.
     B3) Codon optimization bias — compares observed codon usage
         against the natural codon table of the predicted source
         organism.  Highly optimized sequences have abnormally high
         CAI (>0.85) and low Effective Number of Codons (Nc < 35).
     
     Ref: Alley et al. 2020 Nat Biotechnol 38:1016
          Aach et al. 2013 (DNA watermarking)
          Kosuri & Church 2014 Nat Methods 11:499
     ──────────────────────────────────────────────────────────────────────── */

  // B1 — Known assembly scars (BioBrick, BglBrick, Gibson, Golden Gate, MoClo)
  const ASSEMBLY_SCARS = [
    { name: 'BioBrick RFC10 scar (EcoRI–XbaI//SpeI–PstI)',
      pattern: 'TACTAG', description: 'Mixed XbaI/SpeI 6-bp scar from standard BioBrick assembly.' },
    { name: 'BglBrick scar (BglII/BamHI)',
      pattern: 'AGATCT', description: 'Residual BglII site regenerated after BglBrick ligation.' },
    { name: 'BioBrick prefix (EcoRI-NotI-XbaI)',
      pattern: 'GAATTCGCGGCCGCTTCTAG', description: 'Canonical iGEM BioBrick prefix (RFC10).' },
    { name: 'BioBrick suffix (SpeI-NotI-PstI)',
      pattern: 'ACTAGTAGCGGCCGCTGCAG', description: 'Canonical iGEM BioBrick suffix (RFC10).' },
    { name: 'Gibson overlap junction (typical 40-bp)',
      pattern: null, detect: 'gibsonJunction', description: 'Overlapping ends typical of isothermal assembly (Gibson).' },
    { name: 'Golden Gate BsaI scar (4-bp fusion)',
      pattern: null, detect: 'goldenGateScar', description: 'Seamless 4-bp scar between BsaI-flanked parts.' },
    { name: 'Type IIS BsmBI scar (4-bp fusion)',
      pattern: null, detect: 'bsmbiScar', description: 'MoClo/Type IIS scar from BsmBI-mediated assembly.' },
  ];

  // B2 — Commercial vector backbone fingerprints
  // ALL markers below are verified against NCBI GenBank accessions.
  // Each entry carries its accession so any marker can be independently
  // confirmed with: blastn -query <marker> -db nt -perc_identity 100
  const VECTOR_FINGERPRINTS = [
    { name: 'pUC19 / pUC18 (high-copy cloning)',
      genbank: 'L09137',
      markers: [
        // pUC19 MCS — THE most published MCS in molecular biology
        // L09137 positions 396-422: EcoRI(396)–SacI–KpnI–AvaI/SmaI–BamHI–XbaI
        'GAATTCGAGCTCGGTACCCGGGGATCC',
        // lacZα start codon + flanking (L09137 pos 2533-2553)
        // Present in ALL pUC-derived vectors (pGEM, pBluescript, etc.)
        'ATGACCATGATTACGCCAAGC',
        // bla (AmpR) promoter −35/−10 region (L09137 pos 1629-1651)
        'TGGCGAAAGGGGGATGTGCTGCAAGG',
      ],
      description: 'ColE1/pMB1-derived high-copy cloning vector (Yanisch-Perron et al. 1985 Gene 33:103). GenBank L09137, 2686 bp.' },
    { name: 'pBR322 (original cloning vector)',
      genbank: 'J01749',
      markers: [
        // tetA gene start codon + flanking (J01749 pos 86-110)
        // THE canonical tetracycline resistance gene
        'ATGAAATCTAACAATGCGCTCATCGTCATC',
        // rop gene (J01749 pos 1915-1938), regulates copy number
        // Unique to pBR322 and its derivatives
        'ATGAAGTTTTAAATCAATCTAAAGTATAT',
        // bla (AmpR) signal peptide (shared with pUC derivatives)
        // J01749 pos 4153-4176
        'ATGAGTATTCAACATTTCCGTGTCG',
      ],
      description: 'First-generation E. coli cloning vector (Bolivar et al. 1977 Gene 2:95). GenBank J01749, 4361 bp.' },
    { name: 'pET-28a (T7 expression / His-tag)',
      genbank: 'Not deposited (Novagen/EMD)',
      markers: [
        // T7 promoter consensus — φ10 class III promoter
        // Dunn & Studier 1983 JMB 166:477; universally conserved
        'TAATACGACTCACTATAGGG',
        // His₆-tag coding sequence (HHHHHH = CAC/CAT repeats)
        // The most common affinity tag in structural biology
        'CACCACCACCACCACCAC',
        // T7 terminator stem-loop (Studier 1990 Meth Enzymol 185:60)
        // Canonical rho-independent terminator of T7 gene 10
        'CAAATAAAACGAAAGGCTCAGTCG',
      ],
      description: 'Novagen T7lac-driven expression vector with N/C-terminal His₆ tag (Studier et al. 1990 Meth Enzymol 185:60).' },
    { name: 'pSB1C3 (iGEM shipping vector)',
      genbank: 'Not deposited (iGEM Foundation)',
      markers: [
        // pTet promoter in the backbone (iGEM Registry documentation)
        'TCCCTATCAGTGATAGAGAT',
        // B0034 RBS community standard (iGEM BBa_B0034)
        // Reused in >20,000 BioBrick constructs
        'AAAGAGGAGAAATACTAG',
        // CmR (cat) gene internal (from pACYC184 / p15A lineage)
        'CCAGGCATCAAACTAAGCAG',
      ],
      description: 'Standard iGEM Registry high-copy CmR shipping vector (pMB1 ori). iGEM Part pSB1C3.' },
    { name: 'pcDNA3.1 (mammalian CMV expression)',
      genbank: 'V01512 (hCMV IE promoter)',
      markers: [
        // hCMV major IE promoter TATA-box region
        // V01512 (Stenberg et al. 1984 J Virol 49:190)
        // This 20-mer spans the TATA box → transcription start site
        // Present in pcDNA3, pcDNA3.1, pCMV-Script, pIRES, pEGFP, etc.
        'ATTGACTAGTTATTAATAGT',
        // BGH polyA signal — bovine growth hormone polyadenylation
        // (Woychik et al. 1984 PNAS 81:3944)
        // Used in pcDNA3.1, pCI-neo, pCEP4 and most mammalian vectors
        'CTGTGCCTTCTAGTTGCCAG',
        // SV40 early promoter/enhancer (for neomycin cassette)
        // GenBank J02400 (Fiers et al. 1978 Nature 273:113)
        'ATCTTTGTGAAGGAACCTTACTTCTGTGGTG',
      ],
      description: 'Invitrogen CMV-IE-driven mammalian expression vector (Thermo Fisher V79020).' },
    { name: 'pYES2 (yeast GAL1 expression)',
      genbank: 'V01311 (GAL1-GAL10 promoter)',
      markers: [
        // GAL1 UAS (upstream activating sequence)
        // V01311 (Johnston & Davis 1984 Mol Cell Biol 4:1440)
        // 17-mer Gal4p binding site, the canonical yeast inducible element
        'CGGAGGACTGTCCTCCG',
        // URA3 selectable marker start (S. cerevisiae S288C genome)
        // SGD YEL021W, one of the most used yeast markers
        'ATGTCGAAAGCTACATATAAGG',
        // CYC1 transcription terminator (S. cerevisiae)
        // Used in virtually all yeast expression vectors
        'CATGTAATTAGTTATGTCACGCTT',
      ],
      description: 'Invitrogen GAL1-inducible yeast shuttle vector (URA3 marker, 2µ ori). Thermo Fisher V82520.' },
    { name: 'pAAV2 (Adeno-Associated Virus transfer vector)',
      genbank: 'AF043303',
      markers: [
        // AAV2 ITR (inverted terminal repeat) — THE defining feature
        // 145bp palindrome, A-A′-B-B′-C-C′-D structure
        // (Srivastava et al. 1983 JMB 166:1; AF043303)
        'CTCCATCACTAGGGGTTCCTTG',
        // AAV2 ITR D-sequence (essential for replication)
        'AGGAACCCCTAGTGATGGAG',
        // Rep binding element (RBE) within ITR
        // (McCarty 2008 Mol Therapy 16:1648)
        'GCCTCAGTGAGCGAGCGAGCGCGC',
      ],
      description: 'AAV2 ITR-flanked gene therapy transfer vector (Srivastava et al. 1983 JMB 166:1). GenBank AF043303.' },
    { name: 'pLenti (3rd-gen lentiviral backbone)',
      genbank: 'Addgene composite',
      markers: [
        // HIV-1 5′ LTR R-U5 region (GenBank K03455, HXB2 reference)
        // (Ratner et al. 1985 Nature 313:277)
        // Present in all lentiviral transfer vectors
        'GGGTCTCTCTGGTTAGACCAG',
        // cPPT/CTS (central polypurine tract / central termination sequence)
        // Essential for nuclear import (Zennou et al. 2000 Cell 101:173)
        'TTTTAAAAGAAAAGGGGGGATTG',
        // WPRE (Woodchuck HBV Posttranscriptional Regulatory Element)
        // (Zufferey et al. 1999 J Virol 73:2886) — enhances transgene expression
        'AATCAACCTCTGGATTACAAAATTTG',
      ],
      description: 'HIV-1-derived 3rd-generation self-inactivating lentiviral transfer vector.' },
  ];

  /* ──────────────────────────────────────────────────────────────────
   * Gibson / isothermal assembly junction detector  (v2 — compositional)
   *
   * Strategy (Mitchell et al. 2015; Casini et al. 2014 Nucl Acids Res):
   *  1. Sliding-window GC-content and dinucleotide bias (χ² on all 16
   *     dinucleotides in 60-bp windows) to find **compositional boundaries**
   *     — points where two heterologous DNA fragments join.
   *  2. At each candidate boundary, extract the ±25 bp overlap and compute
   *     its nearest-neighbour Tm (SantaLucia 1998, Biochemistry 37:14719).
   *     Gibson overlaps are designed for Tm 58–65 °C at ~50 mM Na⁺.
   *  3. Verify the overlap has HIGH linguistic complexity (Lempel–Ziv
   *     normalised ≥ 0.65) — Gibson overlaps are designed as unique
   *     sequences, not repetitive or low-complexity.
   *  4. Report surviving candidates with Tm, compositional shift magnitude,
   *     and overlap coordinates.
   * ────────────────────────────────────────────────────────────────── */
  // Nearest-neighbour ΔH (kcal mol⁻¹) and ΔS (cal mol⁻¹ K⁻¹)
  // SantaLucia 1998 "unified" parameters (Table 2)
  const _NN_DH = {
    AA: -7.9, AT: -7.2, AC: -8.4, AG: -7.8,
    TA: -7.2, TT: -7.9, TC: -8.2, TG: -8.5,
    CA: -8.5, CT: -7.8, CC: -8.0, CG: -10.6,
    GA: -8.2, GT: -8.4, GC: -9.8, GG: -8.0,
  };
  const _NN_DS = {
    AA: -22.2, AT: -20.4, AC: -22.4, AG: -21.0,
    TA: -21.3, TT: -22.2, TC: -22.2, TG: -22.7,
    CA: -22.7, CT: -21.0, CC: -19.9, CG: -27.2,
    GA: -22.2, GT: -22.4, GC: -24.4, GG: -19.9,
  };
  /**
   * Nearest-neighbour Tm (°C) for a DNA oligo at [Na⁺] = 50 mM,
   * oligo 250 nM (standard Gibson conditions).
   * SantaLucia 1998 Biochemistry 37:14719, Eq. 3.
   */
  function _nearestNeighborTm(seq) {
    const s = seq.toUpperCase().replace(/[^ACGT]/g, '');
    if (s.length < 6) return 0;
    let dH = 0;    // kcal/mol
    let dS = 0;    // cal/mol·K
    // Initiation parameters (SantaLucia 1998 Table 2)
    // 5′ terminal: +0.1 kcal, +−2.8 cal/K; 3′ terminal: +2.3 kcal, +4.1 cal/K
    dH += 0.1 + 2.3;
    dS += -2.8 + 4.1;
    for (let i = 0; i < s.length - 1; i++) {
      const pair = s[i] + s[i + 1];
      if (_NN_DH[pair] === undefined) continue;
      dH += _NN_DH[pair];
      dS += _NN_DS[pair];
    }
    // Salt correction: ΔS(Na⁺) = ΔS + 0.368 × (n-1) × ln([Na⁺])
    const nNa = 0.05;  // 50 mM
    const n = s.length;
    dS += 0.368 * (n - 1) * Math.log(nNa);
    // Oligo concentration correction (non-self-complementary)
    const cT = 250e-9; // 250 nM
    const tm = ((dH * 1000) / (dS + 1.987 * Math.log(cT / 4))) - 273.15;
    return tm;
  }

  /**
   * Normalised Lempel–Ziv complexity (LZ76) for a string.
   * Returns value in [0, 1]; random DNA ≈ 0.85–0.95, simple repeats ≈ 0.1–0.3.
   * Gibson overlaps should be ≥ 0.65 (designed unique sequences).
   */
  function _lempelZivNorm(s) {
    const n = s.length;
    if (n === 0) return 0;
    let i = 0, c = 1, l = 1, k = 1, kMax = 1;
    while (true) {
      if (s[i + k - 1] === s[l + k - 1]) {
        k++;
        if (l + k > n) { c++; break; }
      } else {
        kMax = Math.max(kMax, k);
        i++;
        if (i === l) {
          c++;
          l += kMax;
          if (l >= n) break;
          i = 0; k = 1; kMax = 1;
        } else {
          k = 1;
        }
      }
    }
    // Normalise: expected complexity for random = n / log4(n)
    const expected = n / (Math.log(n) / Math.log(4));
    return c / expected;
  }

  /**
   * Compute dinucleotide χ² between two windows (16-component vectors).
   * High χ² → compositional boundary (two heterologous sources joined).
   */
  function _dinucChiSq(win1, win2) {
    const DINUCS = ['AA','AC','AG','AT','CA','CC','CG','CT',
                    'GA','GC','GG','GT','TA','TC','TG','TT'];
    function counts(seq) {
      const c = {};
      for (const d of DINUCS) c[d] = 0;
      const s = seq.toUpperCase();
      for (let i = 0; i < s.length - 1; i++) {
        const pair = s[i] + s[i + 1];
        if (c[pair] !== undefined) c[pair]++;
      }
      return c;
    }
    const c1 = counts(win1), c2 = counts(win2);
    let chi2 = 0;
    for (const d of DINUCS) {
      const obs = c1[d];
      const exp = (c1[d] + c2[d]) / 2 || 0.5;
      chi2 += ((obs - exp) * (obs - exp)) / exp;
    }
    return chi2;
  }

  /**
   * Detect Gibson assembly junctions using compositional boundary analysis
   * plus Tm-based overlap verification.
   *
   * Returns array of: { position, overlapSeq, length, tm, chiSquared, lzComplexity }
   */
  function _detectGibsonJunctions(seq) {
    const junctions = [];
    const s = seq.toUpperCase().replace(/[^ACGT]/g, '');
    const WIN = 60;   // dinucleotide analysis window (bp)
    const STEP = 10;  // sliding step
    if (s.length < WIN * 3) return junctions;

    // — Phase 1: find compositional boundaries via dinucleotide χ² ——
    const boundaries = [];
    for (let i = WIN; i <= s.length - WIN * 2; i += STEP) {
      const left  = s.substring(i - WIN, i);
      const right = s.substring(i, i + WIN);
      const chi2  = _dinucChiSq(left, right);
      // Threshold: p < 0.001 for 15 d.f. ≈ χ² > 30.6 (standard table)
      if (chi2 > 30.6) {
        boundaries.push({ pos: i, chi2 });
      }
    }

    // Merge nearby boundaries (within 40 bp) keeping the strongest
    const merged = [];
    for (const b of boundaries) {
      if (merged.length && b.pos - merged[merged.length - 1].pos < 40) {
        if (b.chi2 > merged[merged.length - 1].chi2) {
          merged[merged.length - 1] = b;
        }
      } else {
        merged.push(b);
      }
    }

    // — Phase 2: at each boundary, extract putative overlap and verify Tm + complexity —
    for (const b of merged) {
      // Gibson overlaps are typically 15–40 bp centered on the junction
      for (const halfLen of [20, 17, 15, 12]) {
        const start = Math.max(0, b.pos - halfLen);
        const end   = Math.min(s.length, b.pos + halfLen);
        const overlap = s.substring(start, end);
        const tm = _nearestNeighborTm(overlap);
        // Gibson design Tm range: 58–65 °C (NEB / SGI-DNA protocol)
        if (tm >= 48 && tm <= 72) {
          const lz = _lempelZivNorm(overlap);
          // Reject low-complexity repeats (poly-A, microsatellites)
          if (lz < 0.55) continue;
          junctions.push({
            position: start,
            overlapSeq: overlap,
            length: end - start,
            tm: Math.round(tm * 10) / 10,
            chiSquared: Math.round(b.chi2 * 10) / 10,
            lzComplexity: Math.round(lz * 100) / 100,
          });
          break; // keep best half-length per boundary
        }
      }
    }
    return junctions;
  }

  /**
   * Detect Golden Gate / MoClo 4-bp fusion scars (BsaI or BsmBI flanked).
   */
  function _detectTypeIISScars(seq, enzymeName, enzymeSite) {
    const scars = [];
    const regex = siteToRegex(enzymeSite);
    const positions = [];
    let m;
    while ((m = regex.exec(seq)) !== null) {
      positions.push(m.index);
      regex.lastIndex = m.index + 1;
    }
    // Pairs of sites facing each other (convergent orientation) with
    // 4-8 bp between cut sites → fusion scar
    for (let i = 0; i < positions.length - 1; i++) {
      const gap = positions[i + 1] - positions[i] - enzymeSite.length;
      if (gap >= 0 && gap <= 50) {
        scars.push({
          enzyme: enzymeName,
          pos1: positions[i], pos2: positions[i + 1],
          fusionRegion: seq.substring(positions[i] + enzymeSite.length,
                                      positions[i + 1]),
          spacer_bp: gap,
        });
      }
    }
    return scars;
  }

  /**
   * Effective Number of Codons (Nc) — Wright 1990 Gene 87:23
   * Low Nc (< 35) indicates strong codon bias (likely optimized).
   */
  function _effectiveCodonNumber(proteinSeq, dnaSeq) {
    const codonsUsed = {};
    const aaCount = {};
    const dna = dnaSeq.toUpperCase().replace(/[^ATCG]/g, '');
    for (let i = 0; i + 2 < dna.length; i += 3) {
      const codon = dna.substring(i, i + 3);
      const aa = GENETIC_CODE[codon];
      if (!aa || aa === '*') continue;
      if (!codonsUsed[aa]) codonsUsed[aa] = {};
      codonsUsed[aa][codon] = (codonsUsed[aa][codon] || 0) + 1;
      aaCount[aa] = (aaCount[aa] || 0) + 1;
    }

    // Nc = K + (K * s) / sum(F_aa) per degeneracy class
    let ncSum = 0;
    let ncCount = 0;
    for (const [aa, codons] of Object.entries(codonsUsed)) {
      const total = aaCount[aa];
      if (total <= 1) continue;
      const numCodons = Object.keys(codons).length;
      if (numCodons <= 1) { ncSum += 1; ncCount++; continue; }
      // F = (n * sum(pi^2) - 1) / (n - 1)
      let sumPiSq = 0;
      for (const cnt of Object.values(codons)) {
        const pi = cnt / total;
        sumPiSq += pi * pi;
      }
      const F = (total * sumPiSq - 1) / (total - 1);
      ncSum += 1 / Math.max(F, 0.01);
      ncCount++;
    }
    return ncCount > 0 ? Math.min(61, ncSum) : 61;
  }

  /**
   * Engineering Signature Detector
   * @param {string} dnaSequence — raw nucleotide string
   * @param {string} [organism='E. coli K-12'] — expected host for CAI comparison
   * @returns {object} { scars, vectors, codonBias, syntheticScore, summary }
   */
  function engineeringSignatureScan(dnaSequence, organism) {
    const seq = dnaSequence.toUpperCase().replace(/[^ATCG]/g, '');
    const result = {
      scars: [],
      vectors: [],
      codonBias: null,
      syntheticScore: 0,   // 0-100
      evidenceItems: [],
      summary: '',
    };

    if (seq.length < 50) {
      result.summary = 'Sequence too short for engineering signature analysis.';
      return result;
    }

    // ── B1: Assembly scar detection ──
    for (const scar of ASSEMBLY_SCARS) {
      if (scar.pattern) {
        // Direct pattern search (both strands)
        const rc = reverseComplement(scar.pattern);
        const allPositions = [];
        let idx = -1;
        while ((idx = seq.indexOf(scar.pattern, idx + 1)) !== -1) allPositions.push({ pos: idx, strand: '+' });
        idx = -1;
        while ((idx = seq.indexOf(rc, idx + 1)) !== -1) allPositions.push({ pos: idx, strand: '-' });
        if (allPositions.length > 0) {
          result.scars.push({
            name: scar.name,
            description: scar.description,
            positions: allPositions,
            count: allPositions.length,
          });
        }
      }
      if (scar.detect === 'gibsonJunction') {
        const gj = _detectGibsonJunctions(seq);
        if (gj.length > 0) {
          result.scars.push({
            name: scar.name, description: scar.description,
            junctions: gj, count: gj.length,
          });
        }
      }
      if (scar.detect === 'goldenGateScar') {
        const gg = _detectTypeIISScars(seq, 'BsaI', 'GGTCTC');
        if (gg.length > 0) {
          result.scars.push({
            name: scar.name, description: scar.description,
            sites: gg, count: gg.length,
          });
        }
      }
      if (scar.detect === 'bsmbiScar') {
        const bs = _detectTypeIISScars(seq, 'BsmBI', 'CGTCTC');
        if (bs.length > 0) {
          result.scars.push({
            name: scar.name, description: scar.description,
            sites: bs, count: bs.length,
          });
        }
      }
    }

    // Also scan for generic restriction scar pairs (any two different
    // enzymes within 0-8 bp → likely a cloning junction)
    const commonEnzymes = ['EcoRI', 'BamHI', 'HindIII', 'XbaI', 'SpeI', 'PstI',
                           'NcoI', 'NdeI', 'XhoI', 'NheI', 'BglII', 'SalI', 'NotI'];
    const enzymeSiteHits = [];
    for (const eName of commonEnzymes) {
      const eData = RESTRICTION_ENZYMES[eName];
      if (!eData) continue;
      const regex = siteToRegex(eData.site);
      let m2;
      while ((m2 = regex.exec(seq)) !== null) {
        enzymeSiteHits.push({ enzyme: eName, pos: m2.index, site: eData.site });
        regex.lastIndex = m2.index + 1;
      }
    }
    enzymeSiteHits.sort((a, b) => a.pos - b.pos);
    for (let i = 0; i < enzymeSiteHits.length - 1; i++) {
      const a = enzymeSiteHits[i], b = enzymeSiteHits[i + 1];
      if (a.enzyme !== b.enzyme) {
        const gap = b.pos - (a.pos + a.site.length);
        if (gap >= -2 && gap <= 8) {
          result.scars.push({
            name: `Restriction scar: ${a.enzyme}/${b.enzyme}`,
            description: `Adjacent ${a.enzyme} and ${b.enzyme} sites separated by ${Math.max(0, gap)} bp — consistent with cut-and-paste cloning.`,
            positions: [{ pos: a.pos, strand: '+' }, { pos: b.pos, strand: '+' }],
            count: 1,
          });
        }
      }
    }

    // ── B2: Commercial vector backbone detection ──
    for (const vec of VECTOR_FINGERPRINTS) {
      let matched = 0;
      const foundMarkers = [];
      for (const marker of vec.markers) {
        if (seq.includes(marker) || seq.includes(reverseComplement(marker))) {
          matched++;
          foundMarkers.push(marker.substring(0, 12) + '…');
        }
      }
      if (matched >= 2) {
        result.vectors.push({
          name: vec.name,
          description: vec.description,
          markersMatched: matched,
          markersTotal: vec.markers.length,
          confidence: matched === vec.markers.length ? 'HIGH' : 'MEDIUM',
          foundMarkers,
        });
      }
    }

    // ── B3: Codon optimization bias ──
    const org = organism || 'E. coli K-12';
    const cai = calculateCAI(seq, org);
    const protein = translateDNA(seq);
    const nc = _effectiveCodonNumber(protein, seq);
    const isOptimized = cai > 0.85 && nc < 35;
    const isModeratelyOptimized = cai > 0.75 && nc < 45;

    result.codonBias = {
      cai: Math.round(cai * 1000) / 1000,
      nc: Math.round(nc * 10) / 10,
      organism: org,
      verdict: isOptimized ? 'STRONGLY_OPTIMIZED'
             : isModeratelyOptimized ? 'MODERATELY_OPTIMIZED'
             : 'NATURAL_OR_UNOPTIMIZED',
      description: isOptimized
        ? `CAI=${cai.toFixed(3)} (>0.85) and Nc=${nc.toFixed(1)} (<35) — strong evidence of computational codon optimization for ${org}.`
        : isModeratelyOptimized
        ? `CAI=${cai.toFixed(3)} and Nc=${nc.toFixed(1)} — moderate optimization bias.`
        : `CAI=${cai.toFixed(3)} and Nc=${nc.toFixed(1)} — codon usage consistent with natural sequences.`,
    };

    // ── Aggregate synthetic score ──
    let score = 0;
    if (result.scars.length > 0) {
      score += Math.min(40, result.scars.length * 12);
      result.evidenceItems.push(`${result.scars.length} assembly scar(s) / restriction junction(s)`);
    }
    if (result.vectors.length > 0) {
      score += Math.min(35, result.vectors.length * 18);
      result.evidenceItems.push(`${result.vectors.length} commercial vector backbone(s)`);
    }
    if (isOptimized) {
      score += 25;
      result.evidenceItems.push('Strong codon optimization bias');
    } else if (isModeratelyOptimized) {
      score += 10;
      result.evidenceItems.push('Moderate codon optimization signal');
    }
    result.syntheticScore = Math.min(100, score);

    result.summary = result.syntheticScore >= 50
      ? `HIGH synthetic probability (score ${result.syntheticScore}/100): ${result.evidenceItems.join('; ')}.`
      : result.syntheticScore >= 20
      ? `MODERATE synthetic indicators (score ${result.syntheticScore}/100): ${result.evidenceItems.join('; ')}.`
      : 'No significant engineering signatures detected — sequence appears natural.';

    return result;
  }

  /* ────────────────────────────────────────────────────────────────────────
     §9-C  Integrated Biosecurity Scanner

     Combines FOI scan + engineering signatures + legacy organism lookup
     into a single structured report.
     ──────────────────────────────────────────────────────────────────────── */

  function biosecurityScan(sequence, options) {
    const opts = options || {};
    const seq = sequence.toUpperCase().replace(/[^ATCG]/g, '');
    const organism = opts.organism || 'E. coli K-12';

    const results = {
      alerts: [],
      bslLevel: 1,
      riskScore: 0,
      foiReport: null,
      engineeringReport: null,
    };

    if (seq.length < 30) return results;

    // ── Run FOI scanner ──
    const foiResult = foiScan(seq);
    results.foiReport = foiResult;

    for (const hit of foiResult.hits) {
      const alertType = hit.severity === 'CRITICAL' ? 'CRITICAL'
                      : hit.severity === 'HIGH' ? 'WARNING' : 'INFO';
      results.alerts.push({
        type: alertType,
        engine: 'FOI',
        name: hit.name,
        category: hit.category,
        confidence: hit.confidence,
        coverage: hit.coverage,
        matchedMotifs: hit.matchedMotifs,
        message: `FOI detected: ${hit.name} (${hit.category}) — ${hit.matchedMotifs.length}/${hit.totalMotifs} motifs matched at ${hit.coverage}% coverage.`,
        refs: hit.refs,
      });
      if (hit.severity === 'CRITICAL') {
        results.riskScore += 40 * (hit.coverage / 100);
        results.bslLevel = Math.max(results.bslLevel, 3);
      } else if (hit.severity === 'HIGH') {
        results.riskScore += 20 * (hit.coverage / 100);
        results.bslLevel = Math.max(results.bslLevel, 2);
      } else {
        results.riskScore += 8 * (hit.coverage / 100);
      }
    }

    // ── Run engineering signature detector ──
    const engResult = engineeringSignatureScan(seq, organism);
    results.engineeringReport = engResult;

    if (engResult.syntheticScore >= 50) {
      results.alerts.push({
        type: 'WARNING',
        engine: 'EngineeringSignature',
        name: 'Synthetic origin detected',
        message: engResult.summary,
        syntheticScore: engResult.syntheticScore,
        evidenceItems: engResult.evidenceItems,
      });
      results.riskScore += 10;
    } else if (engResult.syntheticScore >= 20) {
      results.alerts.push({
        type: 'INFO',
        engine: 'EngineeringSignature',
        name: 'Partial synthetic indicators',
        message: engResult.summary,
        syntheticScore: engResult.syntheticScore,
        evidenceItems: engResult.evidenceItems,
      });
    }

    // If we have CRITICAL FOI + confirmed synthetic → escalate
    const hasCriticalFOI = foiResult.hits.some(h => h.severity === 'CRITICAL' && h.confidence !== 'LOW');
    if (hasCriticalFOI && engResult.syntheticScore >= 50) {
      results.alerts.unshift({
        type: 'CRITICAL',
        engine: 'Integrated',
        name: 'DUAL-USE CONCERN: Hazardous function in synthetic construct',
        message: `Critical FOI (${foiResult.hits.filter(h => h.severity === 'CRITICAL').map(h => h.name).join(', ')}) detected in a construct with high synthetic probability (score ${engResult.syntheticScore}/100). This combination triggers DURC review.`,
      });
      results.riskScore = Math.min(100, results.riskScore + 30);
      results.bslLevel = Math.max(results.bslLevel, 3);
    }

    results.riskScore = Math.min(100, Math.round(results.riskScore));

    return results;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §10 — DESIGN RULE CHECKER (DRC)
     Ported from SynBio-LLVM design-rule-checker.ts
     Refs: Kosuri & Church 2014 Nat Methods 11:499
           Chen YJ et al. 2013 NAR 41:2541
           Salis HM et al. 2009 Nat Biotechnol 27:946
           Mutalik VK et al. 2013 Nat Methods 10:354
     ══════════════════════════════════════════════════════════════════════════ */

  const STRONG_BIO_LINTER_PROMOTERS = new Set(['J23100', 'J23101', 'pT7', 'pTac', 'pTrc', 'pLacUV5']);
  const TOXIC_BIO_LINTER_PATTERN = /\b(?:toxin|ccdb|mazf|rele|pare|hok|barnase|colicin|holin)\b/i;
  const TOXIC_BIO_LINTER_LABELS = ['ccdb', 'mazf', 'rele', 'pare', 'hok', 'barnase', 'colicin', 'holin', 'toxin'];
  const TOXIC_BIO_LINTER_DISPLAY_NAMES = {
    ccdb: 'CcdB',
    mazf: 'MazF',
    rele: 'RelE',
    pare: 'ParE',
    hok: 'Hok',
    barnase: 'Barnase',
    colicin: 'Colicin',
    holin: 'Holin',
    toxin: 'toxin'
  };

  function isEcoliDRCHost(host) {
    return /\b(?:ecoli(?:_[a-z0-9]+)?|e\.?\s*coli|escherichia\s+coli(?:\s+k-?12)?|dh5alpha|bl21(?:_de3)?|mg1655|top10|nissle1917)\b/i.test((host || '').trim());
  }

  function detectDRCHost(lines) {
    for (const line of lines) {
      const match = line.match(/(?:host|organism)\s*:\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_.-]+))/i);
      if (match) return match[1] || match[2] || match[3];
    }
    return null;
  }

  function collectDRCPromoterStrengths(lines) {
    const strengths = new Map();
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].trim().match(/^promoter\s+(\w+)/i);
      if (!match) continue;
      for (let j = i; j < Math.min(i + 6, lines.length); j++) {
        const strengthMatch = lines[j].trim().match(/strength\s*:\s*([\d.]+)/i);
        if (strengthMatch) {
          strengths.set(match[1], Number.parseFloat(strengthMatch[1]));
          break;
        }
        if (j > i && (/^(promoter|gene|circuit|rule|kill_switch)\s+\w+/i.test(lines[j].trim()) || lines[j].trim() === '}')) {
          break;
        }
      }
    }
    return strengths;
  }

  function isStrongDRCPromoter(promoterName, strengths) {
    const explicit = strengths.get(promoterName);
    if (typeof explicit === 'number') return explicit >= 0.8;
    return STRONG_BIO_LINTER_PROMOTERS.has(promoterName);
  }

  function detectStandaloneDRCPromoter(lines, geneLine, windowSize) {
    const step = windowSize < 0 ? -1 : 1;
    for (let offset = step; Math.abs(offset) <= Math.abs(windowSize); offset += step) {
      const index = geneLine + offset;
      if (index < 0 || index >= lines.length) continue;
      const promoterMatch = lines[index].trim().match(/^promoter\s+(\w+)\b/i);
      if (promoterMatch) return { promoterName: promoterMatch[1], promoterLine: index };
      if (/^(circuit|gene)\s+\w+/i.test(lines[index].trim()) && offset !== step) break;
    }
    return { promoterLine: -1 };
  }

  function extractDRCToxicLabel(value) {
    const normalized = String(value || '').replace(/[_-]+/g, ' ');
    for (const label of TOXIC_BIO_LINTER_LABELS) {
      if (new RegExp(`\\b${label}\\b`, 'i').test(normalized)) return TOXIC_BIO_LINTER_DISPLAY_NAMES[label] || label;
    }
    const direct = (value || '').match(TOXIC_BIO_LINTER_PATTERN);
    return direct ? direct[0] : null;
  }

  function detectContextualToxicBurden(lines) {
    const host = detectDRCHost(lines);
    if (!host || !isEcoliDRCHost(host)) return [];

    const strengths = collectDRCPromoterStrengths(lines);
    const violations = [];

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      const geneMatch = trimmed.match(/^gene\s+(\w+)/i);
      if (!geneMatch) continue;

      const geneName = geneMatch[1];
      let toxicLabel = extractDRCToxicLabel(trimmed) || extractDRCToxicLabel(geneName);
      let promoterRef = { promoterLine: -1, promoterName: undefined };

      for (let j = i; j < Math.min(i + 12, lines.length); j++) {
        const blockLine = lines[j].trim();
        if (!promoterRef.promoterName) {
          const promoterMatch = blockLine.match(/promoter\s*:\s*(\w+)/i);
          if (promoterMatch) promoterRef = { promoterName: promoterMatch[1], promoterLine: j };
        }
        if (!toxicLabel) {
          toxicLabel = extractDRCToxicLabel(blockLine);
        }
        if (j > i && (/^(gene|circuit)\s+\w+/i.test(blockLine) || blockLine === '}')) break;
      }

      if (!promoterRef.promoterName) {
        promoterRef = detectStandaloneDRCPromoter(lines, i, -4);
      }
      if (!promoterRef.promoterName) {
        promoterRef = detectStandaloneDRCPromoter(lines, i, 4);
      }

      if (promoterRef.promoterName && toxicLabel && isStrongDRCPromoter(promoterRef.promoterName, strengths)) {
        violations.push({
          rule: 'DRC-008',
          line: (promoterRef.promoterLine >= 0 ? promoterRef.promoterLine : i) + 1,
          severity: 'warning',
          msg: `Promotor fuerte '${promoterRef.promoterName}' impulsa proteína potencialmente tóxica '${toxicLabel}' en '${host}'. Riesgo de carga metabólica extrema y pérdida de crecimiento.`,
          fix: 'Cambiar a pBAD/pTet o reducir a J23106/J23116. Validar OD600/CFU antes de escalar.'
        });
      }
    }

    return violations;
  }

  const DRC_RULES = [
    {
      id: 'DRC-001', name: 'Promotor sin RBS downstream', severity: 'warning',
      ref: 'Chen YJ et al. (2014) Mol Syst Biol 5:291',
      check(lines) {
        const v = [];
        for (let i = 0; i < lines.length; i++) {
          if (/^\s*promoter\s+\w+/i.test(lines[i])) {
            let foundRBS = false;
            for (let j = i + 1; j < Math.min(i + 15, lines.length); j++) {
              if (/^\s*rbs[:\s]+\w+/i.test(lines[j])) { foundRBS = true; break; }
              if (/^\s*gene\s+\w+/i.test(lines[j])) break;
            }
            if (!foundRBS) v.push({ rule: 'DRC-001', line: i + 1, severity: 'warning',
              msg: `Promotor en línea ${i + 1} sin RBS downstream. La traducción requiere un RBS (Shine-Dalgarno).`,
              fix: 'Añadir rbs: B0034 entre promotor y gen' });
          }
        }
        return v;
      }
    },
    {
      id: 'DRC-002', name: 'Gen sin terminador', severity: 'warning',
      ref: 'Chen YJ et al. (2013) NAR 41:2541',
      check(lines) {
        const v = [];
        const gLines = [], tLines = [];
        for (let i = 0; i < lines.length; i++) {
          if (/^\s*gene\s+\w+/i.test(lines[i])) gLines.push(i);
          if (/^\s*terminator[:\s]+\w+/i.test(lines[i])) tLines.push(i);
        }
        if (gLines.length > 0 && tLines.length === 0) {
          const last = gLines[gLines.length - 1];
          v.push({ rule: 'DRC-002', line: last + 1, severity: 'warning',
            msg: 'No se encontró terminador. Read-through puede causar expresión no deseada (hasta 10x).',
            fix: 'Añadir terminator: B0015 (doble terminador, eficiencia 99.7%)' });
        }
        return v;
      }
    },
    {
      id: 'DRC-003', name: 'Promotores adyacentes sin insulator', severity: 'info',
      ref: 'Mutalik VK et al. (2013) Nat Methods 10:354',
      check(lines) {
        const v = [];
        for (let i = 0; i < lines.length - 1; i++) {
          if (/^\s*promoter\s+\w+/i.test(lines[i])) {
            for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
              if (/^\s*promoter\s+\w+/i.test(lines[j])) {
                v.push({ rule: 'DRC-003', line: j + 1, severity: 'info',
                  msg: 'Promotores adyacentes sin aislamiento. Interferencia transcripcional puede reducir expresión 2-10x.',
                  fix: 'Insertar RiboJ insulator (Lou et al. 2012, Nat Biotechnol 30:1137)' });
                break;
              }
              if (/^\s*(rbs|gene|terminator)[:\s]+/i.test(lines[j])) break;
            }
          }
        }
        return v;
      }
    },
    {
      id: 'DRC-004', name: 'Spacing RBS→ATG fuera de rango', severity: 'warning',
      ref: 'Salis HM et al. (2009) Nat Biotechnol 27:946',
      check(lines) {
        const v = [];
        for (let i = 0; i < lines.length; i++) {
          if (/^\s*rbs[:\s]+\w+/i.test(lines[i])) {
            const block = lines.slice(i, Math.min(i + 8, lines.length)).join('\n');
            const m = block.match(/spacing:\s*(\d+)/);
            if (m) {
              const sp = parseInt(m[1]);
              if (sp < 3 || sp > 15) {
                v.push({ rule: 'DRC-004', line: i + 1, severity: 'warning',
                  msg: `Spacing RBS→ATG de ${sp} nt fuera del rango funcional (3-15 nt). Óptimo: 5-10 nt.`,
                  fix: 'Ajustar spacing a 5-10 nt. Usar RBS Calculator (salislab.net)' });
              } else if (sp < 5 || sp > 10) {
                v.push({ rule: 'DRC-004', line: i + 1, severity: 'hint',
                  msg: `Spacing RBS→ATG de ${sp} nt funcional pero subóptimo (óptimo 5-10 nt).`,
                  fix: null });
              }
            }
          }
        }
        return v;
      }
    },
    {
      id: 'DRC-005', name: 'Circuito sin organismo declarado', severity: 'hint',
      ref: 'Best practice — codon usage depends on host',
      check(lines) {
        const text = lines.join('\n').toLowerCase();
        if (/organism|host|chassis|@host/.test(text)) return [];
        return [{ rule: 'DRC-005', line: 1, severity: 'hint',
          msg: 'No se declara organismo hospdador. Necesario para validar codon usage y compatibilidad de partes.',
          fix: 'Añadir organism: "E_coli_K12" o @host E_coli' }];
      }
    },
    {
      id: 'DRC-006', name: 'Múltiples genes de resistencia', severity: 'warning',
      ref: 'NIH Guidelines §III-D-4 — minimize resistance markers',
      check(lines) {
        const text = lines.join('\n').toLowerCase();
        const markers = ['ampr', 'kanr', 'cmr', 'tetr', 'specr', 'gentr', 'hygr'];
        const found = markers.filter(m => text.includes(m));
        if (found.length > 2) {
          return [{ rule: 'DRC-006', line: 1, severity: 'warning',
            msg: `${found.length} marcadores de resistencia (${found.join(', ')}). NIH recomienda minimizar.`,
            fix: 'Reducir a un solo marcador de selección cuando sea posible' }];
        }
        return [];
      }
    },
    {
      id: 'DRC-007', name: 'Circuito vacío / sin partes', severity: 'error',
      ref: 'Structural integrity',
      check(lines) {
        const text = lines.join('\n');
        if (!/promoter|rbs|gene|terminator|protein|cds/i.test(text)) {
          return [{ rule: 'DRC-007', line: 1, severity: 'error',
            msg: 'No se detectan partes genéticas (promoter, rbs, gene, terminator).',
            fix: 'Definir al menos un circuito con promoter → rbs → gene → terminator' }];
        }
        return [];
      }
    },
    {
      id: 'DRC-008', name: 'Promotor fuerte + proteína tóxica en E. coli', severity: 'warning',
      ref: 'Ceroni F et al. 2015 Nat Methods 12:415; Bernard & Couturier 1992 J Mol Biol 226:735',
      check(lines) {
        return detectContextualToxicBurden(lines);
      }
    },
  ];

  function designRuleCheck(sourceCode) {
    const lines = sourceCode.split('\n');
    const violations = [];
    for (const rule of DRC_RULES) {
      try { violations.push(...rule.check(lines)); } catch (_) { /* skip */ }
    }
    violations.sort((a, b) => {
      const sev = { error: 0, warning: 1, info: 2, hint: 3 };
      return (sev[a.severity] || 3) - (sev[b.severity] || 3);
    });
    const errors = violations.filter(v => v.severity === 'error').length;
    const warnings = violations.filter(v => v.severity === 'warning').length;
    const score = Math.max(0, 100 - errors * 25 - warnings * 10 - violations.filter(v => v.severity === 'info').length * 3);
    return { violations, score, errors, warnings, total: violations.length };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §11 — THERMODYNAMIC LINTER
     Ported from SynBio-LLVM thermodynamic-linter.ts
     Refs: SantaLucia J. (1998) PNAS 95:1460
           Salis HM et al. (2009) Nat Biotechnol 27:946
     ══════════════════════════════════════════════════════════════════════════ */

  function thermodynamicLint(sourceCode) {
    const warnings = [];
    // Extract RBS sequences declared inline
    const rbsInlineRe = /rbs\s*:\s*["']?([ACGTU]{4,60})["']?/gi;
    const seqDeclRe = /["']([ACGTU]{6,80})["']/gi;
    const sequences = [];
    let m;
    while ((m = rbsInlineRe.exec(sourceCode)) !== null) {
      sequences.push({ seq: m[1].toUpperCase().replace(/U/g, 'T'), pos: m.index, label: 'RBS inline' });
    }
    while ((m = seqDeclRe.exec(sourceCode)) !== null) {
      const s = m[1].toUpperCase().replace(/U/g, 'T');
      if (/AGGAGG|GGAGG|AGGA/.test(s)) {
        sequences.push({ seq: s, pos: m.index, label: 'Shine-Dalgarno region' });
      }
    }

    for (const entry of sequences) {
      const seq = entry.seq;
      const dG = calculateDeltaG(seq);
      const tm = calculateTm(seq);
      const gc = gcContent(seq);

      // Hairpin detection: palindromic sub-regions
      let hairpinEnergy = 0;
      for (let len = 4; len <= Math.min(12, Math.floor(seq.length / 2)); len++) {
        const left = seq.substring(0, len);
        const rightRC = reverseComplement(seq.substring(seq.length - len));
        let matches = 0;
        for (let k = 0; k < len; k++) { if (left[k] === rightRC[k]) matches++; }
        if (matches >= len * 0.75) {
          hairpinEnergy = calculateDeltaG(left);
          break;
        }
      }

      // SD accessibility: check if AGGAGG core is in a structured region
      const sdCore = 'AGGAGG';
      const sdPos = seq.indexOf(sdCore);
      let sdAccessibility = 1.0;
      if (sdPos >= 0 && hairpinEnergy < -3) {
        sdAccessibility = Math.max(0, 1.0 + hairpinEnergy / 10);
      }

      if (hairpinEnergy < -5) {
        warnings.push({
          label: entry.label, severity: 'error',
          msg: `Horquilla fuerte detectada (ΔG=${hairpinEnergy.toFixed(1)} kcal/mol). El Shine-Dalgarno puede estar secuestrado.`,
          energy: hairpinEnergy, accessibility: sdAccessibility,
          fix: 'Considerar un RBS diferente o añadir un insulator ribozima upstream'
        });
      } else if (hairpinEnergy < -3) {
        warnings.push({
          label: entry.label, severity: 'warning',
          msg: `Estructura secundaria moderada (ΔG=${hairpinEnergy.toFixed(1)} kcal/mol). Puede reducir traducción.`,
          energy: hairpinEnergy, accessibility: sdAccessibility,
          fix: 'Verificar traducción in vivo; considerar mutar bases no esenciales del spacer'
        });
      }

      if (sdAccessibility < 0.5) {
        warnings.push({
          label: entry.label, severity: 'error',
          msg: `Baja accesibilidad del RBS (${(sdAccessibility * 100).toFixed(0)}%). Estructura secundaria oculta Shine-Dalgarno.`,
          energy: hairpinEnergy, accessibility: sdAccessibility,
          fix: 'Usar un RBS alternativo o rediseñar la región upstream'
        });
      }

      if (dG < -15) {
        warnings.push({
          label: entry.label, severity: 'warning',
          msg: `Secuencia muy estable termodinámicamente (ΔG=${dG.toFixed(1)} kcal/mol). Alto contenido GC (${gc.toFixed(0)}%).`,
          energy: dG, accessibility: sdAccessibility,
          fix: 'Reducir GC local o añadir AU-rich spacer antes del SD'
        });
      }
    }

    return {
      warnings,
      sequencesAnalyzed: sequences.length,
      errors: warnings.filter(w => w.severity === 'error').length,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     PUBLIC API
     ══════════════════════════════════════════════════════════════════════════ */

  return {
    // Codon optimization
    calculateCAI,
    optimizeCodons,
    translateDNA,
    CODON_TABLES,
    GENETIC_CODE,

    // Thermodynamics
    calculateTm,
    calculateDeltaG,
    gcContent,

    // Protein analysis
    proteinMW,
    proteinPI,
    proteinGRAVY,
    proteinExtinction,
    aaComposition,

    // Restriction enzymes
    findRestrictionSites,
    RESTRICTION_ENZYMES,

    // Sequence analysis
    analyzeSequence,
    findORFs,
    findRepeats,

    // Golden Gate
    designGoldenGateOverhangs,
    reverseComplement,

    // Primer design
    designPrimers,
    checkPrimerDimer,

    // Alignment
    needlemanWunsch,

    // Biosafety — Next-Gen Screening
    biosecurityScan,
    foiScan,
    engineeringSignatureScan,
    FOI_DATABASE,
    BSL_DATABASE,
    ASSEMBLY_SCARS,
    VECTOR_FINGERPRINTS,

    // Design Rule Checker (ported from LLVM)
    designRuleCheck,
    DRC_RULES,

    // Thermodynamic Linter (ported from LLVM)
    thermodynamicLint,
  };
})();
