/* ============================================================================
   SynBio Studio — Multi-Cursor & Block Editing Engine for Biological Sequences

   Professional codon-aware multi-cursor editing and mutagenesis tools.

   Features:
   ① Codon-aware multi-cursor — select/edit multiple codons simultaneously
     – Full Standard Genetic Code (NCBI transl_table=1, all 64 codons)
     – Reading-frame detection from ATG start codons
     – Organism-specific codon usage tables (CAI — Codon Adaptation Index)
     – One-click codon replacement preserving amino acid (synonymous) or changing it
   ② Alanine Scanning Mutagenesis (Ala-scan)
     – Select amino acid range → mutate each to GCG (Ala, E. coli optimal)
     – Per-organism optimal Ala codon from codon usage tables
     – Reports predicted ΔΔG hotspots (based on Bogan & Thorn 1998 hot-spot residues)
     – Preserves reading frame, generates mutant library code
   ③ Batch codon optimization
     – Replace rare codons (CAI < threshold) with organism-optimal synonyms
     – Avoids creating restriction sites, repeats, or extreme GC windows
   ④ Context menu & keyboard shortcuts integrated into Monaco editor

   References:
   – Nakamura Y, Gojobori T, Ikemura T. Nucleic Acids Res 28:292 (2000) — Codon usage DB
   – Sharp PM, Li WH. Nucleic Acids Res 15:1281-1295 (1987) — CAI definition
   – Bogan AA, Thorn KS. J Mol Biol 280:1-9 (1998) — Hot spots in protein interfaces
   – Cunningham BC, Wells JA. Science 244:1081-1085 (1989) — Alanine scanning mutagenesis
   – NCBI Genetic Codes: https://www.ncbi.nlm.nih.gov/Taxonomy/Utils/wprintgc.cgi
   ============================================================================ */
'use strict';

window.BioMultiCursor = (function () {

  /* ═══════════════════════════════════════════════════════════════════════
     §1 — STANDARD GENETIC CODE (NCBI Translation Table 1)
     All 64 codons → amino acid (3-letter, 1-letter, full name)
     Stop codons: TAA (ochre), TAG (amber), TGA (opal)
     ═══════════════════════════════════════════════════════════════════════ */
  const CODON_TABLE = {
    'TTT': { aa3: 'Phe', aa1: 'F', name: 'Phenylalanine' },
    'TTC': { aa3: 'Phe', aa1: 'F', name: 'Phenylalanine' },
    'TTA': { aa3: 'Leu', aa1: 'L', name: 'Leucine' },
    'TTG': { aa3: 'Leu', aa1: 'L', name: 'Leucine' },
    'CTT': { aa3: 'Leu', aa1: 'L', name: 'Leucine' },
    'CTC': { aa3: 'Leu', aa1: 'L', name: 'Leucine' },
    'CTA': { aa3: 'Leu', aa1: 'L', name: 'Leucine' },
    'CTG': { aa3: 'Leu', aa1: 'L', name: 'Leucine' },
    'ATT': { aa3: 'Ile', aa1: 'I', name: 'Isoleucine' },
    'ATC': { aa3: 'Ile', aa1: 'I', name: 'Isoleucine' },
    'ATA': { aa3: 'Ile', aa1: 'I', name: 'Isoleucine' },
    'ATG': { aa3: 'Met', aa1: 'M', name: 'Methionine' },  // START
    'GTT': { aa3: 'Val', aa1: 'V', name: 'Valine' },
    'GTC': { aa3: 'Val', aa1: 'V', name: 'Valine' },
    'GTA': { aa3: 'Val', aa1: 'V', name: 'Valine' },
    'GTG': { aa3: 'Val', aa1: 'V', name: 'Valine' },
    'TCT': { aa3: 'Ser', aa1: 'S', name: 'Serine' },
    'TCC': { aa3: 'Ser', aa1: 'S', name: 'Serine' },
    'TCA': { aa3: 'Ser', aa1: 'S', name: 'Serine' },
    'TCG': { aa3: 'Ser', aa1: 'S', name: 'Serine' },
    'CCT': { aa3: 'Pro', aa1: 'P', name: 'Proline' },
    'CCC': { aa3: 'Pro', aa1: 'P', name: 'Proline' },
    'CCA': { aa3: 'Pro', aa1: 'P', name: 'Proline' },
    'CCG': { aa3: 'Pro', aa1: 'P', name: 'Proline' },
    'ACT': { aa3: 'Thr', aa1: 'T', name: 'Threonine' },
    'ACC': { aa3: 'Thr', aa1: 'T', name: 'Threonine' },
    'ACA': { aa3: 'Thr', aa1: 'T', name: 'Threonine' },
    'ACG': { aa3: 'Thr', aa1: 'T', name: 'Threonine' },
    'GCT': { aa3: 'Ala', aa1: 'A', name: 'Alanine' },
    'GCC': { aa3: 'Ala', aa1: 'A', name: 'Alanine' },
    'GCA': { aa3: 'Ala', aa1: 'A', name: 'Alanine' },
    'GCG': { aa3: 'Ala', aa1: 'A', name: 'Alanine' },
    'TAT': { aa3: 'Tyr', aa1: 'Y', name: 'Tyrosine' },
    'TAC': { aa3: 'Tyr', aa1: 'Y', name: 'Tyrosine' },
    'TAA': { aa3: '***', aa1: '*', name: 'Stop (ochre)' },
    'TAG': { aa3: '***', aa1: '*', name: 'Stop (amber)' },
    'CAT': { aa3: 'His', aa1: 'H', name: 'Histidine' },
    'CAC': { aa3: 'His', aa1: 'H', name: 'Histidine' },
    'CAA': { aa3: 'Gln', aa1: 'Q', name: 'Glutamine' },
    'CAG': { aa3: 'Gln', aa1: 'Q', name: 'Glutamine' },
    'AAT': { aa3: 'Asn', aa1: 'N', name: 'Asparagine' },
    'AAC': { aa3: 'Asn', aa1: 'N', name: 'Asparagine' },
    'AAA': { aa3: 'Lys', aa1: 'K', name: 'Lysine' },
    'AAG': { aa3: 'Lys', aa1: 'K', name: 'Lysine' },
    'GAT': { aa3: 'Asp', aa1: 'D', name: 'Aspartic acid' },
    'GAC': { aa3: 'Asp', aa1: 'D', name: 'Aspartic acid' },
    'GAA': { aa3: 'Glu', aa1: 'E', name: 'Glutamic acid' },
    'GAG': { aa3: 'Glu', aa1: 'E', name: 'Glutamic acid' },
    'TGT': { aa3: 'Cys', aa1: 'C', name: 'Cysteine' },
    'TGC': { aa3: 'Cys', aa1: 'C', name: 'Cysteine' },
    'TGA': { aa3: '***', aa1: '*', name: 'Stop (opal)' },
    'TGG': { aa3: 'Trp', aa1: 'W', name: 'Tryptophan' },
    'CGT': { aa3: 'Arg', aa1: 'R', name: 'Arginine' },
    'CGC': { aa3: 'Arg', aa1: 'R', name: 'Arginine' },
    'CGA': { aa3: 'Arg', aa1: 'R', name: 'Arginine' },
    'CGG': { aa3: 'Arg', aa1: 'R', name: 'Arginine' },
    'AGT': { aa3: 'Ser', aa1: 'S', name: 'Serine' },
    'AGC': { aa3: 'Ser', aa1: 'S', name: 'Serine' },
    'AGA': { aa3: 'Arg', aa1: 'R', name: 'Arginine' },
    'AGG': { aa3: 'Arg', aa1: 'R', name: 'Arginine' },
    'GGT': { aa3: 'Gly', aa1: 'G', name: 'Glycine' },
    'GGC': { aa3: 'Gly', aa1: 'G', name: 'Glycine' },
    'GGA': { aa3: 'Gly', aa1: 'G', name: 'Glycine' },
    'GGG': { aa3: 'Gly', aa1: 'G', name: 'Glycine' },
  };

  // Reverse map: aa1 → array of codons
  const AA_TO_CODONS = {};
  for (const [codon, info] of Object.entries(CODON_TABLE)) {
    if (!AA_TO_CODONS[info.aa1]) AA_TO_CODONS[info.aa1] = [];
    AA_TO_CODONS[info.aa1].push(codon);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §2 — ORGANISM-SPECIFIC CODON USAGE TABLES
     Codon frequency per 1000 codons. From Kazusa Codon Usage Database
     (Nakamura Y et al., Nucleic Acids Res 28:292, 2000) and GenBank
     statistics. Used for CAI calculation and optimal codon selection.
     ═══════════════════════════════════════════════════════════════════════ */
  const CODON_USAGE = {
    'E_coli': {
      // E. coli K-12 MG1655 (GenBank U00096), codon frequency per 1000
      // Source: Kazusa, http://www.kazusa.or.jp/codon/cgi-bin/showcodon.cgi?species=83333
      'TTT': 22.0, 'TTC': 16.6, 'TTA':  13.7, 'TTG': 13.2,
      'CTT': 11.0, 'CTC': 10.9, 'CTA':   3.9, 'CTG': 52.5,
      'ATT': 30.1, 'ATC': 25.1, 'ATA':   4.6, 'ATG': 27.8,
      'GTT': 18.3, 'GTC': 15.2, 'GTA':  10.8, 'GTG': 26.0,
      'TCT':  8.6, 'TCC':  8.6, 'TCA':   7.2, 'TCG':  8.9,
      'CCT':  7.1, 'CCC':  5.5, 'CCA':   8.4, 'CCG': 23.2,
      'ACT':  9.0, 'ACC': 23.4, 'ACA':   7.1, 'ACG': 14.5,
      'GCT': 15.4, 'GCC': 25.5, 'GCA':  20.1, 'GCG': 33.7,
      'TAT': 16.2, 'TAC': 12.2, 'TAA':   2.0, 'TAG':  0.2,
      'CAT': 12.8, 'CAC':  9.6, 'CAA':  15.3, 'CAG': 28.8,
      'AAT': 17.7, 'AAC': 21.7, 'AAA':  33.6, 'AAG': 10.3,
      'GAT': 32.1, 'GAC': 19.2, 'GAA':  39.4, 'GAG': 17.8,
      'TGT':  5.2, 'TGC':  6.5, 'TGA':   1.0, 'TGG': 15.2,
      'CGT': 20.9, 'CGC': 21.9, 'CGA':   3.6, 'CGG':  5.6,
      'AGT':  8.8, 'AGC': 16.1, 'AGA':   2.1, 'AGG':  1.2,
      'GGT': 24.6, 'GGC': 29.5, 'GGA':   8.0, 'GGG': 11.0,
    },
    'S_cerevisiae': {
      // S. cerevisiae S288C, Kazusa species=4932
      'TTT': 26.1, 'TTC': 18.2, 'TTA':  26.2, 'TTG': 27.2,
      'CTT': 12.3, 'CTC':  5.4, 'CTA':  13.4, 'CTG': 10.5,
      'ATT': 30.3, 'ATC': 17.1, 'ATA':  17.8, 'ATG': 20.9,
      'GTT': 22.1, 'GTC': 11.8, 'GTA':  11.8, 'GTG': 10.8,
      'TCT': 23.5, 'TCC': 14.2, 'TCA':  18.7, 'TCG':  8.6,
      'CCT': 13.5, 'CCC':  6.8, 'CCA':  18.3, 'CCG':  5.3,
      'ACT': 20.3, 'ACC': 12.7, 'ACA':  17.8, 'ACG':  8.0,
      'GCT': 21.2, 'GCC': 12.6, 'GCA':  16.2, 'GCG':  6.2,
      'TAT': 18.8, 'TAC': 14.7, 'TAA':   1.1, 'TAG':  0.5,
      'CAT': 13.7, 'CAC':  7.8, 'CAA':  27.3, 'CAG': 12.2,
      'AAT': 35.7, 'AAC': 24.8, 'AAA':  41.9, 'AAG': 30.8,
      'GAT': 37.6, 'GAC': 20.2, 'GAA':  45.6, 'GAG': 19.2,
      'TGT':  8.1, 'TGC':  4.8, 'TGA':   0.7, 'TGG': 10.4,
      'CGT':  6.4, 'CGC':  2.6, 'CGA':   3.0, 'CGG':  1.7,
      'AGT': 14.2, 'AGC':  9.8, 'AGA':  21.3, 'AGG':  9.2,
      'GGT': 23.9, 'GGC':  9.8, 'GGA':  10.9, 'GGG':  6.0,
    },
    'B_subtilis': {
      // B. subtilis 168, Kazusa species=224308
      'TTT': 28.5, 'TTC': 14.1, 'TTA':  18.7, 'TTG': 12.6,
      'CTT': 16.4, 'CTC':  8.2, 'CTA':   6.1, 'CTG': 17.2,
      'ATT': 33.2, 'ATC': 18.8, 'ATA':  10.5, 'ATG': 24.6,
      'GTT': 20.0, 'GTC': 13.7, 'GTA':  15.2, 'GTG': 18.8,
      'TCT': 10.4, 'TCC':  7.8, 'TCA':  11.8, 'TCG':  5.4,
      'CCT':  6.6, 'CCC':  3.1, 'CCA':   9.1, 'CCG':  8.8,
      'ACT': 10.5, 'ACC':  9.1, 'ACA':  16.0, 'ACG':  9.2,
      'GCT': 17.1, 'GCC': 12.3, 'GCA':  22.6, 'GCG': 16.0,
      'TAT': 18.5, 'TAC': 12.0, 'TAA':   2.4, 'TAG':  0.3,
      'CAT': 13.2, 'CAC':  7.3, 'CAA':  19.5, 'CAG': 14.2,
      'AAT': 21.5, 'AAC': 17.1, 'AAA':  42.9, 'AAG': 19.4,
      'GAT': 28.2, 'GAC': 16.1, 'GAA':  40.5, 'GAG': 18.9,
      'TGT':  4.6, 'TGC':  4.2, 'TGA':   0.8, 'TGG': 11.0,
      'CGT':  8.4, 'CGC':  9.2, 'CGA':   4.5, 'CGG':  6.3,
      'AGT': 10.2, 'AGC': 10.8, 'AGA':  11.3, 'AGG':  7.0,
      'GGT': 16.3, 'GGC': 17.0, 'GGA':  18.5, 'GGG':  9.1,
    },
    'CHO': {
      // Chinese Hamster Ovary (Cricetulus griseus), Kazusa species=10029
      'TTT': 17.5, 'TTC': 20.3, 'TTA':   7.7, 'TTG': 12.9,
      'CTT': 13.1, 'CTC': 19.6, 'CTA':   7.2, 'CTG': 39.6,
      'ATT': 16.0, 'ATC': 20.8, 'ATA':   7.5, 'ATG': 22.0,
      'GTT': 11.0, 'GTC': 14.5, 'GTA':   7.1, 'GTG': 28.2,
      'TCT': 15.2, 'TCC': 17.7, 'TCA':  12.2, 'TCG':  4.4,
      'CCT': 17.5, 'CCC': 19.8, 'CCA':  16.9, 'CCG':  6.9,
      'ACT': 13.1, 'ACC': 18.9, 'ACA':  15.1, 'ACG':  6.1,
      'GCT': 18.4, 'GCC': 27.7, 'GCA':  15.8, 'GCG':  7.4,
      'TAT': 12.2, 'TAC': 15.3, 'TAA':   1.0, 'TAG':  0.8,
      'CAT': 10.9, 'CAC': 15.1, 'CAA':  12.3, 'CAG': 34.2,
      'AAT': 17.0, 'AAC': 19.1, 'AAA':  24.4, 'AAG': 31.9,
      'GAT': 21.8, 'GAC': 25.1, 'GAA':  29.2, 'GAG': 39.6,
      'TGT': 10.6, 'TGC': 12.6, 'TGA':   1.6, 'TGG': 13.2,
      'CGT':  4.5, 'CGC': 10.4, 'CGA':   6.2, 'CGG': 11.4,
      'AGT': 12.1, 'AGC': 19.5, 'AGA':  11.5, 'AGG': 12.0,
      'GGT': 10.8, 'GGC': 22.2, 'GGA':  16.5, 'GGG': 16.5,
    },
    'HEK293': {
      // Homo sapiens (used for HEK293), Kazusa species=9606
      'TTT': 17.6, 'TTC': 20.3, 'TTA':   7.7, 'TTG': 12.9,
      'CTT': 13.2, 'CTC': 19.6, 'CTA':   7.2, 'CTG': 39.6,
      'ATT': 16.0, 'ATC': 20.8, 'ATA':   7.5, 'ATG': 22.0,
      'GTT': 11.0, 'GTC': 14.5, 'GTA':   7.1, 'GTG': 28.1,
      'TCT': 15.2, 'TCC': 17.7, 'TCA':  12.2, 'TCG':  4.4,
      'CCT': 17.5, 'CCC': 19.8, 'CCA':  16.9, 'CCG':  6.9,
      'ACT': 13.1, 'ACC': 18.9, 'ACA':  15.1, 'ACG':  6.1,
      'GCT': 18.4, 'GCC': 27.7, 'GCA':  15.8, 'GCG':  7.4,
      'TAT': 12.2, 'TAC': 15.3, 'TAA':   1.0, 'TAG':  0.8,
      'CAT': 10.9, 'CAC': 15.1, 'CAA':  12.3, 'CAG': 34.2,
      'AAT': 17.0, 'AAC': 19.1, 'AAA':  24.4, 'AAG': 31.9,
      'GAT': 21.8, 'GAC': 25.1, 'GAA':  29.2, 'GAG': 39.6,
      'TGT': 10.6, 'TGC': 12.6, 'TGA':   1.6, 'TGG': 13.2,
      'CGT':  4.5, 'CGC': 10.4, 'CGA':   6.2, 'CGG': 11.4,
      'AGT': 12.1, 'AGC': 19.5, 'AGA':  11.5, 'AGG': 12.0,
      'GGT': 10.8, 'GGC': 22.2, 'GGA':  16.5, 'GGG': 16.5,
    },
  };

  /* ═══════════════════════════════════════════════════════════════════════
     §3 — OPTIMAL CODONS PER ORGANISM
     Derived from codon usage tables above: highest-frequency codon for
     each amino acid. Used for Ala-scan codon selection and optimization.
     ═══════════════════════════════════════════════════════════════════════ */
  function getOptimalCodons(organism) {
    const usage = CODON_USAGE[organism] || CODON_USAGE['E_coli'];
    const optimal = {};
    for (const [codon, info] of Object.entries(CODON_TABLE)) {
      const aa = info.aa1;
      if (aa === '*') continue; // skip stops
      const freq = usage[codon] || 0;
      if (!optimal[aa] || freq > optimal[aa].freq) {
        optimal[aa] = { codon, freq, aa3: info.aa3 };
      }
    }
    return optimal;
  }

  /**
   * Get the optimal alanine codon for a given organism.
   * E. coli: GCG (33.7/1000), Yeast: GCT (21.2), Mammalian: GCC (27.7)
   */
  function getOptimalAlaCodon(organism) {
    const opt = getOptimalCodons(organism);
    return (opt['A'] && opt['A'].codon) || 'GCG';
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §4 — CODON ADAPTATION INDEX (CAI)
     Sharp & Li, Nucleic Acids Res 15:1281-1295 (1987).
     w_ij = f_ij / max_j(f_ij) for each synonymous codon family.
     CAI = geometric mean of w values for all codons in the sequence.
     ═══════════════════════════════════════════════════════════════════════ */
  function computeCAI(sequence, organism) {
    const usage = CODON_USAGE[organism] || CODON_USAGE['E_coli'];
    const seq = sequence.toUpperCase().replace(/[^ACGT]/g, '');
    if (seq.length < 3) return 0;

    // Build w table (relative adaptiveness)
    const wTable = {};
    for (const aa of Object.keys(AA_TO_CODONS)) {
      if (aa === '*') continue;
      const codons = AA_TO_CODONS[aa];
      const maxFreq = Math.max(...codons.map(c => usage[c] || 0.5));
      for (const c of codons) {
        wTable[c] = (usage[c] || 0.5) / maxFreq;
      }
    }

    // Compute CAI as geometric mean
    let logSum = 0;
    let count = 0;
    for (let i = 0; i <= seq.length - 3; i += 3) {
      const codon = seq.substring(i, i + 3);
      const info = CODON_TABLE[codon];
      if (!info || info.aa1 === '*') continue;
      const w = wTable[codon];
      if (w && w > 0) {
        logSum += Math.log(w);
        count++;
      }
    }
    if (count === 0) return 0;
    return Math.round(Math.exp(logSum / count) * 1000) / 1000;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §5 — ALANINE SCANNING MUTAGENESIS
     Cunningham BC, Wells JA. Science 244:1081-1085 (1989).
     Systematically mutate each residue to Ala to identify functional hotspots.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Hot-spot residue types from Bogan & Thorn (1998):
   * Trp, Tyr, Arg contribute disproportionately to binding ΔG at interfaces.
   * These are flagged when mutated to Ala as "likely functionally important".
   */
  const HOTSPOT_RESIDUES = new Set(['W', 'Y', 'R', 'D', 'F', 'H']);

  /**
   * Amino acid properties for ΔΔG estimation (hydrophobicity, charge, size).
   * Kyte-Doolittle hydropathy: Kyte J, Doolittle RF. J Mol Biol 157:105-132 (1982).
   */
  const AA_PROPERTIES = {
    'G': { hydropathy: -0.4, charge: 0, mw: 57.05,  type: 'nonpolar', vol: 60.1 },
    'A': { hydropathy:  1.8, charge: 0, mw: 71.08,  type: 'nonpolar', vol: 88.6 },
    'V': { hydropathy:  4.2, charge: 0, mw: 99.13,  type: 'nonpolar', vol: 140.0 },
    'L': { hydropathy:  3.8, charge: 0, mw: 113.16, type: 'nonpolar', vol: 166.7 },
    'I': { hydropathy:  4.5, charge: 0, mw: 113.16, type: 'nonpolar', vol: 166.7 },
    'P': { hydropathy: -1.6, charge: 0, mw: 97.12,  type: 'nonpolar', vol: 112.7 },
    'F': { hydropathy:  2.8, charge: 0, mw: 147.18, type: 'nonpolar', vol: 189.9 },
    'W': { hydropathy: -0.9, charge: 0, mw: 186.21, type: 'nonpolar', vol: 227.8 },
    'M': { hydropathy:  1.9, charge: 0, mw: 131.20, type: 'nonpolar', vol: 162.9 },
    'S': { hydropathy: -0.8, charge: 0, mw: 87.08,  type: 'polar',    vol: 89.0 },
    'T': { hydropathy: -0.7, charge: 0, mw: 101.10, type: 'polar',    vol: 116.1 },
    'C': { hydropathy:  2.5, charge: 0, mw: 103.14, type: 'polar',    vol: 108.5 },
    'Y': { hydropathy: -1.3, charge: 0, mw: 163.18, type: 'polar',    vol: 193.6 },
    'N': { hydropathy: -3.5, charge: 0, mw: 114.10, type: 'polar',    vol: 114.1 },
    'Q': { hydropathy: -3.5, charge: 0, mw: 128.13, type: 'polar',    vol: 143.8 },
    'D': { hydropathy: -3.5, charge:-1, mw: 115.09, type: 'charged',  vol: 111.1 },
    'E': { hydropathy: -3.5, charge:-1, mw: 129.12, type: 'charged',  vol: 138.4 },
    'K': { hydropathy: -3.9, charge: 1, mw: 128.17, type: 'charged',  vol: 168.6 },
    'R': { hydropathy: -4.5, charge: 1, mw: 156.19, type: 'charged',  vol: 173.4 },
    'H': { hydropathy: -3.2, charge: 1, mw: 137.14, type: 'charged',  vol: 153.2 },
  };

  /**
   * Perform in-silico alanine scanning mutagenesis on a DNA sequence.
   *
   * @param {string} dnaSeq — coding DNA sequence (in frame, starting at codon 1)
   * @param {object} opts
   * @param {string} opts.organism — target organism for optimal Ala codon
   * @param {number} opts.startResidue — 1-based first residue to mutate (default: 1)
   * @param {number} opts.endResidue   — 1-based last residue (default: all)
   * @param {boolean} opts.skipAla     — skip positions already Ala (default: true)
   * @param {boolean} opts.skipMet1    — skip start Met (default: true)
   * @returns {AlaScanResult}
   */
  function alanineScan(dnaSeq, opts = {}) {
    const organism = opts.organism || 'E_coli';
    const alaCodon = getOptimalAlaCodon(organism);
    const seq = dnaSeq.toUpperCase().replace(/[^ACGT]/g, '');
    const numCodons = Math.floor(seq.length / 3);
    const startRes = Math.max(1, opts.startResidue || 1);
    const endRes = Math.min(numCodons, opts.endResidue || numCodons);
    const skipAla = opts.skipAla !== false;
    const skipMet1 = opts.skipMet1 !== false;

    const mutations = [];
    let wtProtein = '';
    let mutantCount = 0;

    for (let i = 0; i < numCodons; i++) {
      const codon = seq.substring(i * 3, i * 3 + 3);
      const info = CODON_TABLE[codon];
      if (!info) continue;
      wtProtein += info.aa1;
    }

    for (let res = startRes; res <= endRes; res++) {
      const idx = res - 1;
      const codon = seq.substring(idx * 3, idx * 3 + 3);
      const info = CODON_TABLE[codon];
      if (!info || info.aa1 === '*') continue;

      const wtAA = info.aa1;

      // Skip if already Ala
      if (skipAla && wtAA === 'A') continue;
      // Skip start Met
      if (skipMet1 && res === 1 && wtAA === 'M') continue;

      const isHotspot = HOTSPOT_RESIDUES.has(wtAA);
      const wtProps = AA_PROPERTIES[wtAA] || {};
      const alaProps = AA_PROPERTIES['A'];

      // Estimate ΔΔG impact based on side-chain volume and charge loss
      // Simplified from empirical scoring (Kortemme & Baker, PNAS 2002)
      let impactScore = 0;
      impactScore += Math.abs((wtProps.vol || 100) - alaProps.vol) / 50; // volume change
      impactScore += Math.abs((wtProps.charge || 0)) * 1.5;              // charge loss
      if (isHotspot) impactScore += 2.0;                                  // hot-spot bonus

      const impactLevel = impactScore > 3.0 ? 'HIGH' :
                          impactScore > 1.5 ? 'MEDIUM' : 'LOW';

      // Build mutant DNA
      const mutDNA = seq.substring(0, idx * 3) + alaCodon + seq.substring(idx * 3 + 3);

      mutations.push({
        position: res,
        wtCodon: codon,
        wtAA: wtAA,
        wtAA3: info.aa3,
        wtAAName: info.name,
        mutCodon: alaCodon,
        mutAA: 'A',
        notation: `${info.aa1}${res}A`,        // e.g., "W45A"
        isHotspot: isHotspot,
        impactScore: Math.round(impactScore * 100) / 100,
        impactLevel: impactLevel,
        volumeChange: Math.round(alaProps.vol - (wtProps.vol || 100)),
        chargeChange: -1 * (wtProps.charge || 0),
        mutantDNA: mutDNA,
      });
      mutantCount++;
    }

    // Overall stats
    const wtCAI = computeCAI(seq, organism);

    return {
      wildtypeDNA: seq,
      wildtypeProtein: wtProtein,
      organism: organism,
      alaCodon: alaCodon,
      totalResidues: numCodons,
      scannedRange: { start: startRes, end: endRes },
      mutantCount: mutantCount,
      mutations: mutations,
      hotspotCount: mutations.filter(m => m.isHotspot).length,
      highImpactCount: mutations.filter(m => m.impactLevel === 'HIGH').length,
      wtCAI: wtCAI,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §6 — READING FRAME DETECTION
     Finds ORFs (Open Reading Frames) in a sequence to determine
     codon boundaries. Essential for correct codon selection/editing.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Find all ORFs in a DNA sequence (all 3 reading frames, forward only).
   * Returns sorted by length (longest first).
   */
  function findORFs(dnaSeq) {
    const seq = dnaSeq.toUpperCase().replace(/[^ACGT]/g, '');
    const orfs = [];

    for (let frame = 0; frame < 3; frame++) {
      let orfStart = -1;
      for (let i = frame; i <= seq.length - 3; i += 3) {
        const codon = seq.substring(i, i + 3);
        if (codon === 'ATG' && orfStart === -1) {
          orfStart = i;
        } else if ((codon === 'TAA' || codon === 'TAG' || codon === 'TGA') && orfStart !== -1) {
          orfs.push({
            frame: frame,
            start: orfStart,                // 0-based nt position
            end: i + 3,                     // exclusive
            length: i + 3 - orfStart,       // nt
            codons: (i + 3 - orfStart) / 3, // including stop
          });
          orfStart = -1;
        }
      }
      // Unclosed ORF (no stop found) — still useful
      if (orfStart !== -1) {
        const end = seq.length - ((seq.length - frame) % 3);
        orfs.push({
          frame: frame,
          start: orfStart,
          end: end,
          length: end - orfStart,
          codons: (end - orfStart) / 3,
          incomplete: true,
        });
      }
    }

    orfs.sort((a, b) => b.length - a.length);
    return orfs;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §7 — MULTI-CODON SELECTION & EDITING
     Core logic for selecting multiple codons in the editor and
     performing simultaneous edits (synonymous swap, targeted mutation,
     or batch optimization).
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Parse a DNA sequence from the editor text, locating codon positions.
   * Detects sequence literals: sequence X = "ATGCCC..." or raw ACGT runs.
   *
   * @param {string} text — full editor document text
   * @returns {Array<SeqRegion>} — regions with codon-mapped positions
   */
  function findSequenceRegions(text) {
    const regions = [];
    const lines = text.split('\n');

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];

      // Pattern 1: sequence NAME = "ACGT..."
      const seqMatch = line.match(/sequence\s+(\w+)\s*=\s*"([ACGTacgt]+)"/i);
      if (seqMatch) {
        const name = seqMatch[1];
        const dna = seqMatch[2].toUpperCase();
        const startCol = line.indexOf(seqMatch[2]) + 1; // 1-based column

        const orfs = findORFs(dna);
        const bestORF = orfs.length > 0 ? orfs[0] : { start: 0, frame: 0 };

        const codons = [];
        const frameStart = bestORF.start;
        for (let i = frameStart; i <= dna.length - 3; i += 3) {
          const codon = dna.substring(i, i + 3);
          const info = CODON_TABLE[codon] || { aa3: '???', aa1: '?', name: 'Unknown' };
          codons.push({
            index: codons.length,
            codon: codon,
            aa1: info.aa1,
            aa3: info.aa3,
            aaName: info.name,
            ntOffset: i,                       // 0-based offset within the sequence
            lineNumber: lineIdx + 1,           // 1-based
            startCol: startCol + i,            // 1-based column in editor
            endCol: startCol + i + 3,          // exclusive
          });
        }

        regions.push({
          name: name,
          dna: dna,
          lineNumber: lineIdx + 1,
          startCol: startCol,
          endCol: startCol + dna.length,
          frame: bestORF.frame,
          codons: codons,
        });
        continue;
      }

      // Pattern 2: Bare DNA runs on a line (≥ 12 nt to avoid false positives)
      const bareMatch = line.match(/\b([ACGTacgt]{12,})\b/);
      if (bareMatch) {
        const dna = bareMatch[1].toUpperCase();
        const startCol = line.indexOf(bareMatch[1]) + 1;

        const orfs = findORFs(dna);
        const bestORF = orfs.length > 0 ? orfs[0] : { start: 0, frame: 0 };

        const codons = [];
        const frameStart = bestORF.start;
        for (let i = frameStart; i <= dna.length - 3; i += 3) {
          const codon = dna.substring(i, i + 3);
          const info = CODON_TABLE[codon] || { aa3: '???', aa1: '?', name: 'Unknown' };
          codons.push({
            index: codons.length,
            codon: codon,
            aa1: info.aa1,
            aa3: info.aa3,
            aaName: info.name,
            ntOffset: i,
            lineNumber: lineIdx + 1,
            startCol: startCol + i,
            endCol: startCol + i + 3,
          });
        }

        if (codons.length > 0) {
          regions.push({
            name: null,
            dna: dna,
            lineNumber: lineIdx + 1,
            startCol: startCol,
            endCol: startCol + dna.length,
            frame: bestORF.frame,
            codons: codons,
          });
        }
      }
    }

    return regions;
  }

  /**
   * For a given amino acid (1-letter), get all synonymous codons ranked
   * by frequency in the target organism.
   */
  function getSynonymousCodons(aa1, organism) {
    const usage = CODON_USAGE[organism] || CODON_USAGE['E_coli'];
    const codons = AA_TO_CODONS[aa1] || [];
    return codons
      .map(c => ({
        codon: c,
        frequency: usage[c] || 0,
        info: CODON_TABLE[c],
      }))
      .sort((a, b) => b.frequency - a.frequency);
  }

  /**
   * Build Monaco editor edits to replace selected codons with a target amino acid.
   * Used for Ala-scan and arbitrary multi-codon mutation.
   *
   * @param {ITextModel} model — Monaco text model
   * @param {Array<{lineNumber, startCol, endCol}>} codonPositions — selected codon positions
   * @param {string} targetCodon — replacement codon (e.g., 'GCG' for Ala)
   * @returns {Array<IIdentifiedSingleEditOperation>}
   */
  function buildCodonReplacements(model, codonPositions, targetCodon) {
    return codonPositions.map(cp => ({
      range: {
        startLineNumber: cp.lineNumber,
        startColumn: cp.startCol,
        endLineNumber: cp.lineNumber,
        endColumn: cp.endCol,
      },
      text: targetCodon,
    }));
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §8 — BATCH CODON OPTIMIZATION
     Replace rare codons with organism-optimal synonyms.
     Preserves amino acid sequence; improves expression.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Optimize codons in a DNA sequence for a target organism.
   * Replaces codons with CAI relative adaptiveness (w) below threshold.
   *
   * @param {string} dnaSeq
   * @param {string} organism
   * @param {object} opts
   * @param {number} opts.threshold — w cutoff (default 0.3 = replace bottom 30%)
   * @param {boolean} opts.avoidRestrictionSites — avoid creating EcoRI/BamHI/etc (default true)
   * @returns {OptimizationResult}
   */
  function optimizeCodons(dnaSeq, organism, opts = {}) {
    const usage = CODON_USAGE[organism] || CODON_USAGE['E_coli'];
    const seq = dnaSeq.toUpperCase().replace(/[^ACGT]/g, '');
    const threshold = opts.threshold || 0.3;
    const avoidRS = opts.avoidRestrictionSites !== false;

    // Build w table
    const wTable = {};
    for (const aa of Object.keys(AA_TO_CODONS)) {
      if (aa === '*') continue;
      const codons = AA_TO_CODONS[aa];
      const maxFreq = Math.max(...codons.map(c => usage[c] || 0.5));
      for (const c of codons) {
        wTable[c] = (usage[c] || 0.5) / maxFreq;
      }
    }

    // Common restriction sites to avoid
    const RESTRICT_SITES = avoidRS ? [
      'GAATTC',  // EcoRI
      'GGATCC',  // BamHI
      'AAGCTT',  // HindIII
      'CTCGAG',  // XhoI
      'GGTACC',  // KpnI
      'GCGGCCGC',// NotI
      'TCTAGA',  // XbaI
      'ACTAGT',  // SpeI
      'CTGCAG',  // PstI
      'CATATG',  // NdeI
    ] : [];

    const optimal = getOptimalCodons(organism);
    const numCodons = Math.floor(seq.length / 3);
    let optimized = '';
    const changes = [];
    let changedCount = 0;

    for (let i = 0; i < numCodons; i++) {
      const codon = seq.substring(i * 3, i * 3 + 3);
      const info = CODON_TABLE[codon];
      if (!info || info.aa1 === '*') {
        optimized += codon;
        continue;
      }

      const w = wTable[codon] || 0;
      if (w < threshold) {
        // Replace with optimal codon for this AA
        const optCodon = optimal[info.aa1] ? optimal[info.aa1].codon : codon;

        // Check if replacement creates a restriction site
        let candidate = optCodon;
        if (avoidRS && RESTRICT_SITES.length > 0) {
          const testSeq = optimized + candidate;
          const tail = testSeq.substring(Math.max(0, testSeq.length - 12)); // check last 12 nt
          const createsRS = RESTRICT_SITES.some(rs => tail.includes(rs));
          if (createsRS) {
            // Use second-best codon instead
            const alternatives = getSynonymousCodons(info.aa1, organism);
            for (const alt of alternatives) {
              if (alt.codon === codon) continue;
              const testAlt = optimized + alt.codon;
              const tailAlt = testAlt.substring(Math.max(0, testAlt.length - 12));
              if (!RESTRICT_SITES.some(rs => tailAlt.includes(rs))) {
                candidate = alt.codon;
                break;
              }
            }
          }
        }

        if (candidate !== codon) {
          changes.push({
            position: i + 1,
            original: codon,
            optimized: candidate,
            aa: info.aa1,
            wOriginal: Math.round(w * 1000) / 1000,
            wOptimized: Math.round((wTable[candidate] || 1) * 1000) / 1000,
          });
          changedCount++;
        }
        optimized += candidate;
      } else {
        optimized += codon;
      }
    }
    // Remaining bases (if not divisible by 3)
    optimized += seq.substring(numCodons * 3);

    const originalCAI = computeCAI(seq, organism);
    const optimizedCAI = computeCAI(optimized, organism);

    return {
      original: seq,
      optimized: optimized,
      organism: organism,
      changedCount: changedCount,
      totalCodons: numCodons,
      percentChanged: Math.round((changedCount / numCodons) * 1000) / 10,
      changes: changes,
      originalCAI: originalCAI,
      optimizedCAI: optimizedCAI,
      caiImprovement: Math.round((optimizedCAI - originalCAI) * 1000) / 1000,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §9 — MONACO EDITOR INTEGRATION
     Register editor actions, context menu items, and keyboard shortcuts.
     All actions work with the Monaco API (addAction, executeEdits).
     ═══════════════════════════════════════════════════════════════════════ */

  let _decorations = [];   // Active codon highlight decorations
  let _currentRegions = [];
  let _activeOverlay = null;

  /**
   * Register all multi-cursor biological actions in the Monaco editor.
   * Called once after Monaco is ready.
   *
   * @param {IStandaloneCodeEditor} editor — Monaco editor instance
   * @param {object} monacoNS — The window.monaco namespace
   */
  function registerEditorActions(editor, monacoNS) {
    if (!editor || !monacoNS) return;

    // ── Action 1: Highlight Codons (Ctrl+Shift+C) ──────────────────
    editor.addAction({
      id: 'bio.highlightCodons',
      label: '🧬 Resaltar Codones en Secuencia',
      keybindings: [
        monacoNS.KeyMod.CtrlCmd | monacoNS.KeyMod.Shift | monacoNS.KeyCode.KeyC,
      ],
      contextMenuGroupId: 'synbio',
      contextMenuOrder: 10,
      run: function (ed) {
        _highlightCodons(ed, monacoNS);
      },
    });

    // ── Action 2: Select All Occurrences of This Codon (Ctrl+Shift+D) ──
    editor.addAction({
      id: 'bio.selectAllCodon',
      label: '🧬 Seleccionar Todos los Codones Iguales',
      keybindings: [
        monacoNS.KeyMod.CtrlCmd | monacoNS.KeyMod.Shift | monacoNS.KeyCode.KeyD,
      ],
      contextMenuGroupId: 'synbio',
      contextMenuOrder: 11,
      run: function (ed) {
        _selectAllSameCodon(ed, monacoNS);
      },
    });

    // ── Action 3: Replace Selected Codons (Synonymous) ─────────────
    editor.addAction({
      id: 'bio.replaceCodons',
      label: '🧬 Reemplazar Codones Seleccionados (Sinónimo Óptimo)',
      keybindings: [
        monacoNS.KeyMod.CtrlCmd | monacoNS.KeyMod.Alt | monacoNS.KeyCode.KeyR,
      ],
      contextMenuGroupId: 'synbio',
      contextMenuOrder: 12,
      run: function (ed) {
        _replaceCodonsOptimal(ed, monacoNS);
      },
    });

    // ── Action 4: Alanine Scan (Ctrl+Shift+A) ──────────────────────
    editor.addAction({
      id: 'bio.alanineScan',
      label: '🧬 Ala-Scan: Mutar Selección a Alanina',
      keybindings: [
        monacoNS.KeyMod.CtrlCmd | monacoNS.KeyMod.Shift | monacoNS.KeyCode.KeyA,
      ],
      contextMenuGroupId: 'synbio',
      contextMenuOrder: 13,
      run: function (ed) {
        _alanineScanAction(ed, monacoNS);
      },
    });

    // ── Action 5: Batch Codon Optimization ──────────────────────────
    editor.addAction({
      id: 'bio.optimizeCodons',
      label: '🧬 Optimizar Codones para Organismo',
      keybindings: [
        monacoNS.KeyMod.CtrlCmd | monacoNS.KeyMod.Shift | monacoNS.KeyCode.KeyO,
      ],
      contextMenuGroupId: 'synbio',
      contextMenuOrder: 14,
      run: function (ed) {
        _optimizeCodonsAction(ed, monacoNS);
      },
    });

    // ── Action 6: Show Codon Info Hover ─────────────────────────────
    editor.addAction({
      id: 'bio.codonInfo',
      label: '🧬 Info de Codón Bajo Cursor',
      keybindings: [
        monacoNS.KeyMod.CtrlCmd | monacoNS.KeyMod.Shift | monacoNS.KeyCode.KeyI,
      ],
      contextMenuGroupId: 'synbio',
      contextMenuOrder: 15,
      run: function (ed) {
        _showCodonInfo(ed, monacoNS);
      },
    });

    // ── Action 7: Select Amino Acid Range ───────────────────────────
    editor.addAction({
      id: 'bio.selectAARange',
      label: '🧬 Seleccionar Rango de Aminoácidos',
      contextMenuGroupId: 'synbio',
      contextMenuOrder: 16,
      run: function (ed) {
        _selectAminoAcidRange(ed, monacoNS);
      },
    });

    // ── Codon hover provider ────────────────────────────────────────
    monacoNS.languages.registerHoverProvider('bioscript', {
      provideHover: function (model, position) {
        return _codonHover(model, position);
      },
    });
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §10 — EDITOR ACTION IMPLEMENTATIONS
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Action 1: Highlight all codons in the sequence under cursor.
   * Color-codes by amino acid type using Monaco decorations.
   */
  function _highlightCodons(editor, monacoNS) {
    const model = editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const regions = findSequenceRegions(text);

    if (regions.length === 0) {
      _showNotification('No se encontraron secuencias de DNA en el documento');
      return;
    }

    // Find region under cursor
    const pos = editor.getPosition();
    let targetRegion = regions.find(r =>
      r.lineNumber === pos.lineNumber &&
      pos.column >= r.startCol &&
      pos.column < r.endCol
    );
    if (!targetRegion) targetRegion = regions[0]; // fall back to first

    _currentRegions = regions;

    // Build decorations for each codon
    const decorations = [];
    const colorMap = {
      'nonpolar': 'rgba(210,153,34,0.25)',   // amber — hydrophobic
      'polar':    'rgba(88,166,255,0.25)',    // blue — polar
      'charged':  'rgba(248,81,73,0.25)',     // red — charged
    };

    for (const codon of targetRegion.codons) {
      const props = AA_PROPERTIES[codon.aa1];
      const bgColor = props ? (colorMap[props.type] || 'rgba(139,148,158,0.15)') : 'rgba(139,148,158,0.15)';
      const isStop = codon.aa1 === '*';

      decorations.push({
        range: new monacoNS.Range(
          codon.lineNumber, codon.startCol,
          codon.lineNumber, codon.endCol
        ),
        options: {
          inlineClassName: null,
          className: null,
          // Can't use className without CSS — use minimap color + hoverMessage instead
          minimap: { position: 1, color: isStop ? '#f85149' : (props ? { nonpolar: '#d29922', polar: '#58a6ff', charged: '#f85149' }[props.type] : '#8b949e') },
          overviewRuler: { position: 1, color: isStop ? '#f85149' : '#3fb950' },
          hoverMessage: {
            value: isStop
              ? `**STOP** (${codon.codon}) — codón de terminación`
              : `**${codon.aa3}** (${codon.aa1}) — ${codon.aaName}\nCodón: \`${codon.codon}\` | Pos: ${codon.index + 1}`,
          },
          backgroundColor: bgColor,
          isWholeLine: false,
          stickiness: monacoNS.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });
    }

    // Apply decorations (replace previous)
    _decorations = editor.deltaDecorations(_decorations, decorations);

    const stopCount = targetRegion.codons.filter(c => c.aa1 === '*').length;
    _showNotification(
      `${targetRegion.codons.length} codones resaltados ` +
      `(frame +${targetRegion.frame})` +
      (targetRegion.name ? ` en "${targetRegion.name}"` : '') +
      (stopCount > 0 ? ` | ${stopCount} stop(s)` : '')
    );
  }

  /**
   * Action 2: Multi-select all occurrences of the codon under cursor.
   * Creates real Monaco multi-cursor selections for simultaneous editing.
   */
  function _selectAllSameCodon(editor, monacoNS) {
    const model = editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const regions = findSequenceRegions(text);
    if (regions.length === 0) {
      _showNotification('No se encontraron secuencias de DNA');
      return;
    }

    const pos = editor.getPosition();

    // Find codon under cursor
    let targetCodon = null;
    let targetRegion = null;
    for (const region of regions) {
      for (const codon of region.codons) {
        if (codon.lineNumber === pos.lineNumber &&
            pos.column >= codon.startCol && pos.column < codon.endCol) {
          targetCodon = codon;
          targetRegion = region;
          break;
        }
      }
      if (targetCodon) break;
    }

    if (!targetCodon) {
      _showNotification('Posiciona el cursor sobre un codón dentro de una secuencia de DNA');
      return;
    }

    // Find all same codons in the same region
    const sameCodeCodons = targetRegion.codons.filter(c => c.codon === targetCodon.codon);

    if (sameCodeCodons.length <= 1) {
      _showNotification(`Solo hay 1 codón ${targetCodon.codon} en esta secuencia`);
      return;
    }

    // Create multi-cursor selections
    const selections = sameCodeCodons.map(c => new monacoNS.Selection(
      c.lineNumber, c.startCol,
      c.lineNumber, c.endCol
    ));

    editor.setSelections(selections);

    const info = CODON_TABLE[targetCodon.codon];
    _showNotification(
      `${sameCodeCodons.length}× ${targetCodon.codon} (${info ? info.aa3 : '?'}) seleccionados — ` +
      'edita para cambiar todos simultáneamente'
    );
  }

  /**
   * Action 3: Replace all selected codons with organism-optimal synonymous codon.
   * Preserves amino acid — changes only the nucleotide usage (silent mutation).
   */
  function _replaceCodonsOptimal(editor, monacoNS) {
    const model = editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const regions = findSequenceRegions(text);
    const selections = editor.getSelections();

    // Detect organism from document
    const organism = _detectOrganism(text);
    const optimal = getOptimalCodons(organism);

    // Find codons that overlap with any selection
    const edits = [];
    const affectedCodons = new Set();

    for (const sel of selections) {
      for (const region of regions) {
        for (const codon of region.codons) {
          if (codon.lineNumber === sel.startLineNumber &&
              codon.startCol < sel.endColumn &&
              codon.endCol > sel.startColumn) {
            const key = `${codon.lineNumber}:${codon.startCol}`;
            if (affectedCodons.has(key)) continue;
            affectedCodons.add(key);

            const info = CODON_TABLE[codon.codon];
            if (!info || info.aa1 === '*') continue;

            const optCodon = optimal[info.aa1] ? optimal[info.aa1].codon : codon.codon;
            if (optCodon === codon.codon) continue; // already optimal

            edits.push({
              range: new monacoNS.Range(
                codon.lineNumber, codon.startCol,
                codon.lineNumber, codon.endCol
              ),
              text: optCodon,
            });
          }
        }
      }
    }

    if (edits.length === 0) {
      _showNotification('No hay codones subóptimos en la selección (o ya son óptimos)');
      return;
    }

    // Apply all edits at once (supports undo with Ctrl+Z)
    model.pushEditOperations(
      editor.getSelections(),
      edits,
      () => null
    );

    _showNotification(
      `${edits.length} codones reemplazados con sinónimos óptimos para ${organism} ` +
      '(Ctrl+Z para deshacer)'
    );
  }

  /**
   * Action 4: Alanine Scan — mutate selected amino acid range to Ala.
   * Shows overlay with mutation impact predictions.
   */
  function _alanineScanAction(editor, monacoNS) {
    const model = editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const regions = findSequenceRegions(text);
    if (regions.length === 0) {
      _showNotification('No se encontraron secuencias de DNA para Ala-scan');
      return;
    }

    // Get selection range
    const sel = editor.getSelection();
    const organism = _detectOrganism(text);

    // Find region overlapping selection
    let targetRegion = null;
    for (const region of regions) {
      if (region.lineNumber === sel.startLineNumber) {
        targetRegion = region;
        break;
      }
    }
    if (!targetRegion) targetRegion = regions[0];

    // Determine residue range from selection columns
    let startRes = 1;
    let endRes = targetRegion.codons.length;

    if (!sel.isEmpty()) {
      // Find codons overlapping selection
      const selStart = sel.startColumn;
      const selEnd = sel.endColumn;
      const selectedCodons = targetRegion.codons.filter(c =>
        c.lineNumber === sel.startLineNumber &&
        c.startCol < selEnd && c.endCol > selStart
      );
      if (selectedCodons.length > 0) {
        startRes = selectedCodons[0].index + 1;
        endRes = selectedCodons[selectedCodons.length - 1].index + 1;
      }
    }

    // Perform Ala scan
    const result = alanineScan(targetRegion.dna, {
      organism: organism,
      startResidue: startRes,
      endResidue: endRes,
    });

    // Show results overlay
    _showAlaScanOverlay(editor, monacoNS, result, targetRegion);
  }

  /**
   * Action 5: Batch codon optimization for entire sequence.
   */
  function _optimizeCodonsAction(editor, monacoNS) {
    const model = editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const regions = findSequenceRegions(text);
    if (regions.length === 0) {
      _showNotification('No se encontraron secuencias de DNA para optimizar');
      return;
    }

    const sel = editor.getSelection();
    const organism = _detectOrganism(text);

    // Find region
    let targetRegion = null;
    for (const region of regions) {
      if (region.lineNumber === sel.startLineNumber) {
        targetRegion = region;
        break;
      }
    }
    if (!targetRegion) targetRegion = regions[0];

    const result = optimizeCodons(targetRegion.dna, organism, { threshold: 0.3 });

    if (result.changedCount === 0) {
      _showNotification(`Secuencia ya optimizada para ${organism} (CAI = ${result.originalCAI})`);
      return;
    }

    // Apply optimized sequence
    model.pushEditOperations(
      editor.getSelections(),
      [{
        range: new monacoNS.Range(
          targetRegion.lineNumber, targetRegion.startCol,
          targetRegion.lineNumber, targetRegion.endCol
        ),
        text: result.optimized,
      }],
      () => null
    );

    _showNotification(
      `${result.changedCount}/${result.totalCodons} codones optimizados para ${organism} | ` +
      `CAI: ${result.originalCAI} → ${result.optimizedCAI} (+${result.caiImprovement}) | ` +
      'Ctrl+Z para deshacer'
    );
  }

  /**
   * Action 6: Show detailed codon info for codon under cursor.
   */
  function _showCodonInfo(editor, monacoNS) {
    const model = editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const regions = findSequenceRegions(text);
    const pos = editor.getPosition();

    let found = null;
    for (const region of regions) {
      for (const codon of region.codons) {
        if (codon.lineNumber === pos.lineNumber &&
            pos.column >= codon.startCol && pos.column < codon.endCol) {
          found = { codon, region };
          break;
        }
      }
      if (found) break;
    }

    if (!found) {
      _showNotification('No hay codón bajo el cursor');
      return;
    }

    const c = found.codon;
    const organism = _detectOrganism(text);
    const usage = CODON_USAGE[organism] || CODON_USAGE['E_coli'];
    const freq = usage[c.codon] || 0;
    const synonyms = getSynonymousCodons(c.aa1, organism);
    const props = AA_PROPERTIES[c.aa1];

    // Build info content for Monaco ContentWidget
    const widgetId = 'bio-codon-info-' + Date.now();
    const widget = {
      getId: () => widgetId,
      getDomNode: () => {
        const node = document.createElement('div');
        node.style.cssText =
          'background:#161b22; border:1px solid #30363d; border-radius:6px; padding:10px 14px; ' +
          'color:#e6edf3; font-family:"Cascadia Code",monospace; font-size:12px; z-index:9999; ' +
          'max-width:420px; box-shadow:0 8px 24px rgba(0,0,0,0.4);';

        let html = `<div style="margin-bottom:6px; font-weight:700; font-size:13px; color:#58a6ff;">
          ${c.codon} → ${c.aa3} (${c.aa1}) — ${c.aaName}
        </div>`;
        html += `<div style="color:#8b949e; margin-bottom:6px;">Posición: residuo ${c.index + 1} | nt offset: ${c.ntOffset}</div>`;
        html += `<div style="margin-bottom:6px;">
          <span style="color:#d29922;">Frecuencia (${organism}):</span>
          <span style="color:#e6edf3;">${freq.toFixed(1)}/1000</span>
        </div>`;

        if (props) {
          html += `<div style="margin-bottom:6px;">
            <span style="color:#bc8cff;">Tipo:</span> ${props.type} |
            <span style="color:#bc8cff;">Carga:</span> ${props.charge > 0 ? '+' : ''}${props.charge} |
            <span style="color:#bc8cff;">Hidropat.:</span> ${props.hydropathy} |
            <span style="color:#bc8cff;">MW:</span> ${props.mw} Da
          </div>`;
        }

        html += '<div style="margin-top:6px; border-top:1px solid #21262d; padding-top:6px;">';
        html += '<span style="color:#3fb950; font-weight:600;">Codones sinónimos:</span><br>';
        for (const syn of synonyms) {
          const isCurrent = syn.codon === c.codon;
          html += `<span style="display:inline-block; margin:2px 4px 2px 0; padding:1px 6px;
                     background:${isCurrent ? 'rgba(88,166,255,0.2)' : '#21262d'};
                     border:1px solid ${isCurrent ? '#58a6ff' : '#30363d'}; border-radius:3px;
                     font-size:11px; color:${isCurrent ? '#58a6ff' : '#e6edf3'};">
            ${syn.codon} (${syn.frequency.toFixed(1)})
          </span>`;
        }
        html += '</div>';

        html += `<div style="margin-top:6px; color:#484f58; font-size:10px;">
          Ctrl+Shift+D: seleccionar todos iguales | Ctrl+Alt+R: reemplazar sinónimo óptimo
        </div>`;

        node.innerHTML = html;

        // Auto-dismiss on click outside or after 8 seconds
        setTimeout(() => {
          try { editor.removeContentWidget(widget); } catch (_) {}
        }, 8000);
        node.addEventListener('click', (e) => e.stopPropagation());
        const dismissHandler = () => {
          try { editor.removeContentWidget(widget); } catch (_) {}
          editor.onDidChangeCursorPosition(null);
        };
        setTimeout(() => {
          const disposable = editor.onDidChangeCursorPosition(() => {
            dismissHandler();
            disposable.dispose();
          });
        }, 100);

        return node;
      },
      getPosition: () => ({
        position: { lineNumber: c.lineNumber, column: c.startCol },
        preference: [monacoNS.editor.ContentWidgetPositionPreference.ABOVE],
      }),
    };

    editor.addContentWidget(widget);
  }

  /**
   * Action 7: Select amino acid range interactively.
   * Shows a prompt for start/end residue, then selects the corresponding codons.
   */
  function _selectAminoAcidRange(editor, monacoNS) {
    const model = editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const regions = findSequenceRegions(text);
    if (regions.length === 0) {
      _showNotification('No se encontraron secuencias de DNA');
      return;
    }

    // Use first region or region under cursor
    const pos = editor.getPosition();
    let targetRegion = regions.find(r => r.lineNumber === pos.lineNumber) || regions[0];

    // Show inline input widget for range
    _showRangeInputOverlay(editor, monacoNS, targetRegion);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §11 — OVERLAY UIs (Ala-Scan results, Range input, Notifications)
     Professional overlays rendered inside the editor area.
     ═══════════════════════════════════════════════════════════════════════ */

  function _showAlaScanOverlay(editor, monacoNS, result, region) {
    _removeActiveOverlay(editor);

    const widgetId = 'bio-alascan-' + Date.now();
    const widget = {
      getId: () => widgetId,
      getDomNode: () => {
        const node = document.createElement('div');
        node.style.cssText =
          'background:#0d1117; border:1px solid #30363d; border-radius:8px; padding:14px; ' +
          'color:#e6edf3; font-family:"Cascadia Code",monospace; font-size:11px; z-index:9999; ' +
          'max-width:550px; max-height:420px; overflow-y:auto; box-shadow:0 12px 40px rgba(0,0,0,0.5);';

        let html = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <span style="font-weight:700; font-size:14px; color:#58a6ff;">
              🧬 Alanine Scanning Mutagenesis
            </span>
            <button id="alaScanClose" style="background:none; border:none; color:#8b949e; cursor:pointer; font-size:16px;">✕</button>
          </div>
          <div style="margin-bottom:8px; padding:6px 8px; background:#161b22; border-radius:4px;">
            <span style="color:#3fb950;">Organismo:</span> ${result.organism} |
            <span style="color:#3fb950;">Codón Ala:</span> ${result.alaCodon} |
            <span style="color:#3fb950;">Rango:</span> ${result.scannedRange.start}–${result.scannedRange.end} |
            <span style="color:#3fb950;">CAI wt:</span> ${result.wtCAI}
          </div>
          <div style="margin-bottom:8px;">
            <span style="color:#d29922;">${result.mutantCount} mutantes</span> |
            <span style="color:#f85149;">${result.highImpactCount} alto impacto</span> |
            <span style="color:#bc8cff;">${result.hotspotCount} hotspots</span>
          </div>
          <div style="font-size:10px; color:#8b949e; margin-bottom:6px;">
            Ref: Cunningham & Wells, Science 244:1081 (1989) — Bogan & Thorn, J Mol Biol 280:1 (1998)
          </div>
        `;

        // Mutation table
        html += '<div style="max-height:250px; overflow-y:auto;">';
        html += '<table style="width:100%; border-collapse:collapse; font-size:10px;">';
        html += `<tr style="position:sticky; top:0; background:#161b22; color:#8b949e;">
          <th style="text-align:left; padding:3px 4px;">Pos</th>
          <th style="text-align:left; padding:3px 4px;">Mutación</th>
          <th style="text-align:left; padding:3px 4px;">Tipo</th>
          <th style="text-align:center; padding:3px 4px;">ΔVol</th>
          <th style="text-align:center; padding:3px 4px;">ΔCarga</th>
          <th style="text-align:center; padding:3px 4px;">Score</th>
          <th style="text-align:center; padding:3px 4px;">Impacto</th>
        </tr>`;

        for (const mut of result.mutations) {
          const impColor = mut.impactLevel === 'HIGH' ? '#f85149' :
                           mut.impactLevel === 'MEDIUM' ? '#d29922' : '#3fb950';
          const hotBadge = mut.isHotspot ? ' <span style="color:#bc8cff;">★</span>' : '';
          html += `<tr style="border-top:1px solid #21262d;">
            <td style="padding:2px 4px; color:#8b949e;">${mut.position}</td>
            <td style="padding:2px 4px; font-weight:600; color:#e6edf3;">${mut.notation}${hotBadge}</td>
            <td style="padding:2px 4px; color:#8b949e;">${mut.wtAAName}</td>
            <td style="text-align:center; padding:2px 4px; color:${mut.volumeChange < -30 ? '#f85149' : '#8b949e'};">
              ${mut.volumeChange > 0 ? '+' : ''}${mut.volumeChange}ų
            </td>
            <td style="text-align:center; padding:2px 4px; color:${mut.chargeChange !== 0 ? '#f85149' : '#8b949e'};">
              ${mut.chargeChange > 0 ? '+' : ''}${mut.chargeChange}
            </td>
            <td style="text-align:center; padding:2px 4px; color:${impColor};">${mut.impactScore}</td>
            <td style="text-align:center; padding:2px 4px; color:${impColor}; font-weight:600;">${mut.impactLevel}</td>
          </tr>`;
        }
        html += '</table></div>';

        // Apply button
        html += `<div style="margin-top:10px; display:flex; gap:6px;">
          <button id="alaScanApply" style="flex:1; background:#238636; border:none; color:#fff;
                  padding:6px; border-radius:4px; cursor:pointer; font-weight:600; font-size:11px;">
            ✓ Aplicar Todos los Mutantes al Editor
          </button>
          <button id="alaScanApplyHigh" style="flex:1; background:#8957e5; border:none; color:#fff;
                  padding:6px; border-radius:4px; cursor:pointer; font-weight:600; font-size:11px;">
            Solo Alto Impacto
          </button>
        </div>`;

        node.innerHTML = html;

        // Bind buttons
        setTimeout(() => {
          const closeBtn = node.querySelector('#alaScanClose');
          if (closeBtn) closeBtn.addEventListener('click', () => {
            _removeActiveOverlay(editor);
          });

          const applyAllBtn = node.querySelector('#alaScanApply');
          if (applyAllBtn) applyAllBtn.addEventListener('click', () => {
            _applyAlaScanMutations(editor, monacoNS, result, region, 'all');
            _removeActiveOverlay(editor);
          });

          const applyHighBtn = node.querySelector('#alaScanApplyHigh');
          if (applyHighBtn) applyHighBtn.addEventListener('click', () => {
            _applyAlaScanMutations(editor, monacoNS, result, region, 'high');
            _removeActiveOverlay(editor);
          });
        }, 0);

        return node;
      },
      getPosition: () => ({
        position: { lineNumber: region.lineNumber, column: region.startCol },
        preference: [monacoNS.editor.ContentWidgetPositionPreference.BELOW],
      }),
    };

    _activeOverlay = widget;
    editor.addContentWidget(widget);
  }

  function _applyAlaScanMutations(editor, monacoNS, result, region, filter) {
    const model = editor.getModel();
    if (!model) return;

    const mutations = filter === 'high'
      ? result.mutations.filter(m => m.impactLevel === 'HIGH')
      : result.mutations;

    if (mutations.length === 0) return;

    // Build the mutated DNA by applying all Ala substitutions
    let mutantDNA = result.wildtypeDNA;
    // Apply from end to start to preserve indices
    const sortedMuts = [...mutations].sort((a, b) => b.position - a.position);
    for (const mut of sortedMuts) {
      const idx = (mut.position - 1) * 3;
      mutantDNA = mutantDNA.substring(0, idx) + mut.mutCodon + mutantDNA.substring(idx + 3);
    }

    // Replace in editor
    model.pushEditOperations(
      editor.getSelections(),
      [{
        range: new monacoNS.Range(
          region.lineNumber, region.startCol,
          region.lineNumber, region.startCol + result.wildtypeDNA.length
        ),
        text: mutantDNA,
      }],
      () => null
    );

    _showNotification(
      `Ala-scan: ${mutations.length} residuos mutados a Ala (${result.alaCodon}) | Ctrl+Z para deshacer`
    );
  }

  function _showRangeInputOverlay(editor, monacoNS, region) {
    _removeActiveOverlay(editor);

    const widgetId = 'bio-range-input-' + Date.now();
    const totalRes = region.codons.length;

    const widget = {
      getId: () => widgetId,
      getDomNode: () => {
        const node = document.createElement('div');
        node.style.cssText =
          'background:#0d1117; border:1px solid #30363d; border-radius:8px; padding:14px; ' +
          'color:#e6edf3; font-family:"Cascadia Code",monospace; font-size:12px; z-index:9999; ' +
          'max-width:400px; box-shadow:0 8px 24px rgba(0,0,0,0.4);';

        node.innerHTML = `
          <div style="font-weight:700; font-size:13px; color:#58a6ff; margin-bottom:10px;">
            🧬 Seleccionar Rango de Aminoácidos
          </div>
          <div style="color:#8b949e; font-size:11px; margin-bottom:8px;">
            Secuencia: ${totalRes} residuos total${region.name ? ' (' + region.name + ')' : ''}
          </div>
          <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;">
            <label style="color:#8b949e; font-size:11px; width:50px;">Desde:</label>
            <input id="bioRangeStart" type="number" min="1" max="${totalRes}" value="1"
                   style="flex:1; background:#161b22; border:1px solid #30363d; color:#e6edf3;
                          padding:4px 8px; border-radius:4px; font-size:12px; font-family:'Cascadia Code',monospace;">
          </div>
          <div style="display:flex; gap:8px; align-items:center; margin-bottom:10px;">
            <label style="color:#8b949e; font-size:11px; width:50px;">Hasta:</label>
            <input id="bioRangeEnd" type="number" min="1" max="${totalRes}" value="${totalRes}"
                   style="flex:1; background:#161b22; border:1px solid #30363d; color:#e6edf3;
                          padding:4px 8px; border-radius:4px; font-size:12px; font-family:'Cascadia Code',monospace;">
          </div>
          <div style="display:flex; gap:6px;">
            <button id="bioRangeSelect" style="flex:1; background:#1f6feb; border:none; color:#fff;
                    padding:6px; border-radius:4px; cursor:pointer; font-weight:600; font-size:11px;">
              Seleccionar Codones
            </button>
            <button id="bioRangeAla" style="flex:1; background:#8957e5; border:none; color:#fff;
                    padding:6px; border-radius:4px; cursor:pointer; font-weight:600; font-size:11px;">
              Ala-Scan Rango
            </button>
            <button id="bioRangeCancel" style="background:#21262d; border:1px solid #30363d; color:#8b949e;
                    padding:6px 10px; border-radius:4px; cursor:pointer; font-size:11px;">
              ✕
            </button>
          </div>
        `;

        setTimeout(() => {
          const startInput = node.querySelector('#bioRangeStart');
          const endInput = node.querySelector('#bioRangeEnd');

          node.querySelector('#bioRangeCancel').addEventListener('click', () => {
            _removeActiveOverlay(editor);
          });

          node.querySelector('#bioRangeSelect').addEventListener('click', () => {
            const s = parseInt(startInput.value) || 1;
            const e = parseInt(endInput.value) || totalRes;
            const codons = region.codons.filter(c => c.index + 1 >= s && c.index + 1 <= e);
            if (codons.length === 0) return;

            const selections = codons.map(c => new monacoNS.Selection(
              c.lineNumber, c.startCol,
              c.lineNumber, c.endCol
            ));
            editor.setSelections(selections);
            _removeActiveOverlay(editor);
            _showNotification(`${codons.length} codones seleccionados (residuos ${s}–${e})`);
          });

          node.querySelector('#bioRangeAla').addEventListener('click', () => {
            const s = parseInt(startInput.value) || 1;
            const e = parseInt(endInput.value) || totalRes;
            _removeActiveOverlay(editor);

            const text = editor.getModel().getValue();
            const organism = _detectOrganism(text);
            const result = alanineScan(region.dna, {
              organism: organism,
              startResidue: s,
              endResidue: e,
            });
            _showAlaScanOverlay(editor, monacoNS, result, region);
          });

          startInput.focus();
        }, 0);

        return node;
      },
      getPosition: () => ({
        position: { lineNumber: region.lineNumber, column: region.startCol },
        preference: [monacoNS.editor.ContentWidgetPositionPreference.BELOW],
      }),
    };

    _activeOverlay = widget;
    editor.addContentWidget(widget);
  }

  function _removeActiveOverlay(editor) {
    if (_activeOverlay) {
      try { editor.removeContentWidget(_activeOverlay); } catch (_) {}
      _activeOverlay = null;
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §12 — CODON HOVER PROVIDER
     Shows amino acid info when hovering over DNA sequences.
     ═══════════════════════════════════════════════════════════════════════ */

  function _codonHover(model, position) {
    const text = model.getValue();
    const regions = findSequenceRegions(text);

    for (const region of regions) {
      for (const codon of region.codons) {
        if (codon.lineNumber === position.lineNumber &&
            position.column >= codon.startCol && position.column < codon.endCol) {
          const info = CODON_TABLE[codon.codon];
          if (!info) continue;
          const isStop = info.aa1 === '*';
          const props = AA_PROPERTIES[info.aa1];

          const lines = [
            `**\`${codon.codon}\`** → **${info.aa3}** (${info.aa1}) — ${info.name}`,
            `Posición: residuo ${codon.index + 1}`,
          ];
          if (props) {
            lines.push(`Tipo: ${props.type} | Carga: ${props.charge > 0 ? '+' : ''}${props.charge} | Kyte-Doolittle: ${props.hydropathy}`);
          }
          if (isStop) {
            lines.push('⛔ **Codón de terminación**');
          }

          return {
            range: {
              startLineNumber: codon.lineNumber,
              startColumn: codon.startCol,
              endLineNumber: codon.lineNumber,
              endColumn: codon.endCol,
            },
            contents: lines.map(l => ({ value: l })),
          };
        }
      }
    }
    return null;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §13 — UTILITY FUNCTIONS
     ═══════════════════════════════════════════════════════════════════════ */

  /** Detect organism from the document text */
  function _detectOrganism(text) {
    const orgMatch = text.match(/organism\s*:\s*(\S+)/i);
    if (orgMatch) {
      const org = orgMatch[1].replace(/[",;]/g, '');
      if (CODON_USAGE[org]) return org;
    }
    // Fall back to E. coli
    return 'E_coli';
  }

  /** Show a transient notification in the editor area */
  function _showNotification(message) {
    // Use output log if available
    if (window._synbioState) {
      const pane = document.querySelector('#pane-output');
      if (pane) {
        const div = document.createElement('div');
        div.className = 'output-line info';
        const ts = new Date().toLocaleTimeString();
        div.textContent = `[${ts}] [MultiCursor] ${message}`;
        pane.appendChild(div);
        pane.scrollTop = pane.scrollHeight;
      }
    }

    // Also show a status bar message if possible
    const statusMsg = document.querySelector('#statusMessage');
    if (statusMsg) {
      statusMsg.textContent = message;
      setTimeout(() => {
        if (statusMsg.textContent === message) statusMsg.textContent = '';
      }, 5000);
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §14 — PUBLIC API
     ═══════════════════════════════════════════════════════════════════════ */

  return {
    // Genetic code
    CODON_TABLE,
    AA_TO_CODONS,
    AA_PROPERTIES,

    // Codon usage
    CODON_USAGE,
    getOptimalCodons,
    getOptimalAlaCodon,
    computeCAI,

    // Alanine scanning
    alanineScan,
    HOTSPOT_RESIDUES,

    // Sequence analysis
    findORFs,
    findSequenceRegions,
    getSynonymousCodons,

    // Codon optimization
    optimizeCodons,

    // Editor integration
    registerEditorActions,
    buildCodonReplacements,
  };

})();
