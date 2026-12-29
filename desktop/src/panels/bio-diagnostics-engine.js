/* ============================================================================
   SynBio Studio — Real-Time Biological Diagnostics Engine

   5 professional diagnostic rules running on every keystroke,
   plus a context-passport check when the source declares one:

   ① GC% out of range for synthesis providers (IDT, Twist, GenScript)
   ② Repeat sequences that block DNA synthesis (direct, inverted, homo­polymer)
   ③ Gibson Assembly overlap Tm violations (SantaLucia NN model)
   ④ Plasmid size exceeding transformation limit for the organism
   ⑤ Promoter–organism incompatibility (σ70 vs eukaryotic, T7 without DE3, etc.)
   ⑥ Context passport (W-CTX): heuristic distance from a characterized context.
      A passport instrument is also compared with the declared bench instrument ids.
      E-CAL-MISMATCH is an error when absolute MEFL or nM values must not be
      mixed: gain, unit, lot, reader, or factor differ, or the calibration is
      expired (fluorescence 1 day, absorbance 7 days, unless max_age_days is
      set). W-CAL stays an info marker when that calibration is not reliable.
      Neither changes the W-CTX score.
   ⑦ Bench feasibility (E-LAB / W-LAB): a construction plan against a declared bench.
      There is no separate rule registry; runDiagnostics calls each function.
   ⑧ Reproducibility (E-REPRO / W-REPRO): when a synbio.lock block is present,
      compare the current inputs with that lock. A readable diff of parts,
      parameters, inputs, and calibration is an info marker, REPRO-DIFF.
   ⑨ Assembly screening (E-SCR / W-SCR): when an assembly block is present,
      ask whether the verify plan distinguishes predictable misassemblies.
      Colony PCR, digests, Sanger reads, and whole-plasmid sequencing are the
      assays. A digest enzyme has to be in the declared bench stock.
   ⑩ Synthesis partition (E-SYN / W-SYN): when a synthesis block is present,
      choose orderable fragment cuts. A cut that splits a regulated signature
      across a junction is not recommended. The check screens the whole
      construct and each fragment.
   ⑪ Fragment order sheet (E-ORD-* / W-ORD-*): when a synthesis block is
      present, build one order row per fragment from that partition. E-ORD-PARTITION
      means there is no orderable partition. E-ORD-REPRO means an SBOL3 export
      was withheld. E-ORD-PROVIDER means a fragment has no accepting quote.
      W-ORD-PRICE, W-ORD-JUNCTION, and W-ORD-LENGTH are warnings. The sheet is
      not valid while any E-ORD-* marker is present.
   ⑫ Plate DOE audit (E-DOE / W-DOE): when a doe block is present, score
      how completely each factor is aliased with row, column, border ring,
      quadrant, pipetting/reading order, and plate. A measured CV and the
      replicate count give the minimum detectable fold. No CV is assumed.
   ⑬ Fragment biosafety screen (E-FSCR-* / W-FSCR-*): when a synthesis
      block is present, screen each fragment sequence on its own. E-FSCR-HIT
      means that fragment contains a regulated signature. E-FSCR-ENGINE means
      the select-agent screen could not run. E-FSCR-PARTITION means there is
      no orderable partition. W-FSCR-HOMOLOGY is a k-mer alert without an
      exact signature. W-FSCR-SHORT means the fragment is below the k-mer
      minimum and the exact comparison still ran. The report is not a
      clearance while any E-FSCR-* marker is present.
   ⑭ Evolutionary budget (E-EVO / W-EVO): when an evo block is present,
      compare the construct's functional half-life, in generations, with
      the generations the protocol spends. Presupuesto de generaciones /
      estabilidad evolutiva. E-EVO means the flow outlasts that half-life.
      W-EVO names the hotspot that concentrates the mutation offer.
   ⑮ Codon harmonization (W-HARMON-LOST / W-HARMON-NEW): when an origin
      organism is declared, compare each CDS codon with the published
      Kazusa tables. A rare origin codon that is common in the host is a
      lost pause. A common origin codon that is rare in the host is a new
      pause. The CDS is not rewritten.
   ⑯ Transcription interference (W-TXI-READTHROUGH / W-TXI-CONVERGENT /
      W-TXI-DIVERGENT): neighbouring transcription units. A weak or
      unrecognized terminator leaks into the next unit on the same strand.
      A unit with no terminator reads through completely. Convergent and
      divergent calls require a declared strand. A unit with no strand is
      forward, recorded as I-TXI on the report, and is not a marker unless
      a warning names that assumption. Plasmid, origin, or a circular
      LOCUS closes the last unit onto the first.
   ⑰ Dam/Dcm methylation (W-METH-BLOCKED / W-METH-DPNI / I-METH): a
      restriction site blocked by Dam or Dcm in a declared E. coli host,
      or DpnI asked to cut DNA from a host that does not methylate GATC.
      No enzyme is named → the same sites are I-METH, not a digest error.
      No host → at most one I-METH; blocking warnings are not emitted.
   ⑱ σ70 promoter geometry (W-SIGMA-SPACER / I-SIGMA-SPACER / I-SIGMA):
      the spacer between the -35 and -10 hexamers of a promoter sequence.
      16–18 bp is silent. 15 or 19 bp is info. Outside 15–19 bp is a
      warning, only in a declared E. coli host. No host, or a host that
      is not E. coli, is at most info. A promoter with no sequence is
      skipped. The sequence is not rewritten.
   ⑲ Intrinsic terminator geometry (W-TERM-STEM / W-TERM-UTRACT / I-TERM):
      a sequence inside a terminator block. A candidate hairpin uses the
      Kingsford 2007 Table 1 filter. A complete 15 nt tail with 3 or fewer
      T is W-TERM-UTRACT (Chen et al. 2013, synthetic library 1, TS ~ 1).
      No such hairpin is W-TERM-STEM. Both are warnings, only in a declared
      E. coli host, and neither predicts terminator strength. No host, a
      short tail, or a literal that is not pure DNA is at most info. Yeast,
      mammalian, and plant hosts stay silent. A terminator with no sequence
      is skipped. The sequence is not rewritten.
   ⑳ Plasmid coexistence (E-COEX-INC / E-COEX-HOST / W-COEX-* / I-COEX*):
      replicons and selection markers, not a sequence geometry scan.
      Two plasmid blocks are a co-transformation. Origins in one plasmid
      are one molecule, and only the origin that fits the declared host
      is active. The same incompatibility group is an error. p15A with
      ColE1 is not: Chang & Cohen 1978 measured compatibility. A pair of
      different groups without that kind of experiment is info, not a
      clearance. No loss rate is computed. The source is not rewritten.
   ㉑ Library sampling budget (E-LIB-DEPTH / W-LIB-RARE / W-LIB-PLATE /
      W-LIB-APPROX / I-LIB-STOP / I-LIB): expected coverage of a library
      block versus the probability that every variant is present. Silent
      unless a library block is opened. Not a sequence geometry scan.
      Degenerate bases are an explicit equiprobable assumption. The
      sequence is not rewritten.
   ㉒ Induction state (E-IND-T7 / E-IND-SIGNAL / W-IND-* / I-IND-*):
      promoters against the host genotype, the carbon source, and the
      inducer. Not a sequence geometry scan. Silent unless a strain,
      genotype, medium, inducer, dose, induction block, or a T7 promoter
      with a declared host is present. A written dose is not compared
      with a threshold. The sequence is not rewritten. Promoter token
      pT7 in a rule-5 organism that is not BL21 stays on rule 5.
   ㉓ Reporter readout clock (W-READ-EARLY / W-READ-FRACTION /
      W-READ-CLAIM / W-READ-TAG / I-READ-*): a readout block only.
      Cohort t50/t90 and Balleza's F_mat against the declared division
      time. Not a sequence geometry scan. An ssrA half-life stays the
      Andersen Gfpmut3* downshift and is not copied onto another protein.
      The sequence is not rewritten.
   ㉖ Reagent stability and custody (E-STAB-EXPIRED / W-STAB-* / I-STAB-*):
      a reagents block only. Lot expiry against the protocol date, storage
      temperature, freeze-thaw count, solvent, sterilisation, working
      concentration, and how long a β-lactam stays in the culture. Silent
      unless that block is opened. Not sequence geometry, not a bench
      stock quantity, and not calibration expiry. The sequence is not
      rewritten.
   ㉗ Protocol clock (E-CLOCK-* / W-CLOCK-* / I-CLOCK-*): a protocol
      block only. Critical windows, safe stops, the overnight growth
      window, a cleanup the protocol itself declared, and the critical
      path. Silent unless that block is opened. Not a calendar, not a
      LIMS, not bench stock, not tube custody, and not reporter
      maturation. The sequence is not rewritten.
   ㉙ RBS / Shine-Dalgarno geometry (W-RBS-* / I-RBS-SPACE / I-RBS):
      aligned spacing from a Shine-Dalgarno core to the start codon of
      a sequence inside an rbs block. 5 nt with ATG is silent. 2–15 nt
      except 5 is info. Below 2 or above 15 is a warning, only in a
      declared E. coli host. A missing core, a backwards core, GTG/TTG,
      a non-canonical start, a stop in the next codon, or another
      canonical codon in the spacer is a warning in that host. No host,
      or a host that is not E. coli, is at most info. Yeast, mammalian,
      and plant hosts stay silent. An rbs with no sequence is skipped.
      The sequence is not rewritten and no initiation rate is predicted.
   ㉚ CRISPR guide geometry (W-CRISPR-CHARS / W-CRISPR-PAM-IN-SPACER /
      W-CRISPR-LEN / W-CRISPR-POLY-T / W-CRISPR-GC / W-CRISPR-HAIRPIN /
      W-CRISPR-NO-TARGET / W-CRISPR-BAD-PAM / W-CRISPR-MULTI-TARGET /
      I-CRISPR-TARGET / I-CRISPR-5G / I-CRISPR): local spacer geometry
      inside an sgrna, grna, or crispr block. SpCas9 is 17–20 nt, SaCas9
      21–22 nt with NNGRRT, Cas12a 20–23 nt with a 5' TTTV. A glued PAM,
      four T under Pol III, GC under 25% or over 75%, an internal stem,
      or SpCas9 scaffold complementarity are warnings. A declared target
      is searched only inside that sequence. Genomic off-targets and ML
      scores are not computed. No spacer, no marker. The sequence is not
      rewritten.
   ㉝ Degenerate codon / site saturation (W-DEGEN-* / I-DEGEN): IUPAC
      codon mixtures inside a mutagenesis, saturation, or degenerate
      block. Exact amino-acid counts, internal stops, redundancy bias,
      overlapping triplets, N_95 sampling (Patrick 2003) and the
      combinatorial screen budget. Equimolar IUPAC bases are assumed.
      No site, no marker. The sequence is not rewritten.
   ㉞ Synthesis feasibility (W-SYNTH-* / I-SYNTH): manufacturability of
      DNA written inside a synthesis, gblock, or gene_synthesis block.
      Sliding-window GC, homopolymers, exact and tandem repeats, a
      local hairpin with a declared stem-pairing ΔG heuristic, window
      entropy and dinucleotide bias. Numeric gates compare the rounded
      value with the limit. No vendor rule sheet and no full
      thermodynamic model. No sequence, no marker. The sequence is
      not rewritten.
   ㉟ Homology arms (W-HDR-* / I-HDR): local audit of homology arms
      written inside a homology, hdr, knockin, or recombineering
      block. Host-dependent arm length, left/right asymmetry, GC,
      homopolymers, junction and inter-arm microhomology, invalid
      letters, and a declared donor that must start with the left
      arm and end with the right arm. Catalog references are resolved
      before an empty or separator-only value is judged. Numeric
      gates compare the rounded value with the limit. No genome
      alignment and no CRISPR cut-efficiency model. No arm, no
      marker. The sequence is not rewritten.
   ㊱ Signal peptide / secretion (W-SEC-* / I-SEC): local audit of
      signal peptides written inside a secretion, signal,
      signal_peptide, or export block. Sec n/h/c architecture,
      Kyte-Doolittle hydrophobicity of the h-region, the von Heijne
      (−3,−1) rule, the Tat twin-arginine motif, N-terminal His-tag
      clashes, start codon and frame, host mismatch, invalid letters
      and length. Catalog references are resolved before an empty or
      separator-only value is judged. Numeric gates compare the
      rounded value with the limit. Not a neural-network predictor
      and no secretion-efficiency model. No peptide, no marker. The
      sequence is not rewritten.
   ㊺ Transcript fidelity (E-RNA / W-RNA / I-RNA): local heuristic audit
      of eukaryotic nuclear pre-mRNA processing. Cryptic donor–acceptor
      pairs, premature polyadenylation, 5'UTR uORFs and Kozak context.
      Opens on a transcript_fidelity, mrna_fidelity or eukaryotic_cassette
      block, on a eukaryotic host plus a cassette, or on a prokaryotic
      host that declares a spliceosomal intron. Not rule 38 (IVT) and
      not rule 44 (inteins). No MaxEntScan, no SpliceAI, no sequence rewrite.
   ㊻ N-glycan sequon (W-NGLY-* / I-NGLY): local audit of Asn-X-Ser/Thr
      sequons written inside a glycosylation, n_glycan, sequon, or
      nglycosylation block. Scans the protein (translating DNA/RNA when
      prefixed or clearly nucleotide), reports valid sequon positions,
      flags N-P-S/T, a required sequon in a standard prokaryotic host,
      missing expected sites, a sequon in a declared tag when extra
      glycosylation is unwanted, Cys adjacency, and invalid letters.
      Not rule 36 (signal peptide) and not rule 45 (transcript fidelity).
      No occupancy, glycan-type, or 3D accessibility prediction. No
      sequence rewrite.
   ㊼ Toehold switch (W-TOE-* / I-TOE): local audit of a Green 2014
      riboregulator written inside a toehold, toehold_switch,
      toehold_sensor, or riboregulator_toehold block. Checks a declared
      AUG, a recognizable Shine-Dalgarno, an in-frame stop in a
      delimitable 21 nt linker, trigger complementarity of the 5' window,
      a declared toehold length other than 12 nt, and invalid letters.
      Not rule 29 (RBS spacing), not rule 19 (terminators), and not the
      riboswitch folding of rna-structure-engine.js. No free-energy
      calculation and no ON/OFF prediction. No sequence rewrite.
   ㊽ Recombinase circuit (E-REC / W-REC / I-REC): local audit of
      site-specific recombinases, serine integrases and landing pads.
      CDN algebra, strand versus intent, RDF directionality, site
      length and spacing, lox/FRT variants, and the recombinant scar.
      Opens only on a recombinase, integrase, landing_pad, rmce or
      site_recombination block with real content. Not rule 28
      (Golden Gate) and not rule 35 (homology arms). No 3D synapse
      model and no wet-lab validation. No sequence rewrite.
   ㊾ Hammerhead ribozyme (W-HHR-* / I-HHR): local audit of a declared
      hammerhead catalytic core and cleavage triplet. Checks CUGANGA
      and GAAA in the declared ribozyme strand, a declared or
      unambiguously readable cleavage triplet against NUH/NHH, declared
      stem complementarity including GU pairs, and invalid letters.
      Opens only on a hammerhead, hammerhead_ribozyme,
      ribozyme_hammerhead or hhr block with real content. Not rule 47
      (toehold switches), not rule 19 (terminators), and not the
      folding of rna-structure-engine.js. No free-energy calculation
      and no cleavage-rate prediction. No sequence rewrite.
   ㊿ Prime-editing pegRNA (W-PEG-* / I-PEG): local audit of a declared
      pegRNA. Checks PBS and RTT lengths against the windows Anzalone
      2019 tested or recommended, PBS complementarity to the declared
      binding site or the nick-proximal target, whether the RTT contains
      the declared edit, whether an edit leaves an NGG PAM recleavable,
      a declared PE3 nick, and invalid letters. Opens only on a pegrna,
      prime_editing, prime_edit or pegRNA block with real content. Not
      rule 30 (CrisprGuide spacer geometry). No efficiency calculation
      and no genomic off-target prediction. No sequence rewrite.
   51 Base-editor window (W-BE-* / I-BE): local audit of a declared
      CBE or ABE editing window. Counts protospacer position 1 as the
      PAM-distal 5' end. Checks whether the declared target base sits
      inside the window described for the declared editor, bystander
      C (CBE) or A (ABE) bases inside that window, the GC context of
      a CBE target when the 5' neighbour is declared, a declared PAM
      against a declared Cas variant, and invalid letters. Opens only
      on a base_editor, base_editing, cbe or abe block with real
      content. Not rule 30 (CrisprGuide spacer geometry) and not rule
      50 (PrimeEditingPegRna). No efficiency calculation and no
      genomic off-target prediction. No sequence rewrite.
   52 Riboswitch audit (W-RS-* / I-RS): local audit of a declared
      riboswitch. Checks a ligand class this audit does not cover, a
      declared theophylline aptamer against the Jenison 1994 motifs, a
      translational mechanism whose declared sequence platform has no
      recognizable Shine-Dalgarno, a mechanism that contradicts the
      characterized class (warning, not impossibility), and kd or
      dynamic_range that is not a positive number. Opens only on a
      riboswitch block with real content.
      `let sensor: Riboswitch = sense("HER2")` does not open it. Not
      rule 47 (toehold switches) and not the folding of
      rna-structure-engine.js. Does not predict ON/OFF, does not
      calculate Kd, and does not fold.
   53 Genetic code expansion (E-GCE-* / W-GCE-* / I-GCE-*): local
      coherence audit of a declared amber suppression or ncAA
      incorporation design. Checks the reassigned codon, in-frame
      sites, terminal stop, bacterial release-factor notes, known
      pair-host orthogonality, duplicate ncAA assignments, quadruplet
      frame, and eukaryotic NMD notes. Opens only on a
      genetic_code_expansion, amber_suppression or ncaa_incorporation
      block with real content. Short aliases gce and ncaa do not open
      it. Does not generate sequences, does not design aaRS/tRNA
      pairs, and does not predict incorporation efficiency.
   54 Diagnostic coverage (W-COV / I-COV): an inventory of the sources
      above. EJECUTADA, SILENCIADA POR FALTA DE DECLARACIÓN, NO APLICABLE
      AL HUÉSPED, or SIN DATO EVALUABLE. The index is executed / applicable.
      W-COV is below 0.8, or when a silence still has high false-green
      risk. It does not change any earlier rule. It is not a lab validation.

   All thresholds from real vendor specs & published literature.
   ============================================================================ */
'use strict';

const BioDiagnostics = (function () {

  /* ═══════════════════════════════════════════════════════════════════════
     §1 — SYNTHESIS PROVIDER SPECS  (IDT gBlocks, Twist, GenScript, …)
     Hard limits from vendor websites (accessed 2024/2025).
     ═══════════════════════════════════════════════════════════════════════ */
  const SYNTH_PROVIDERS = {
    'IDT_gBlocks': {
      name: 'IDT gBlocks',
      gc_min: 25,   // %  — gBlocks Gene Fragments spec
      gc_max: 75,   // %
      max_length: 3000,     // bp (gBlocks HiFi up to 3000 bp)
      max_homopolymer: 10,  // no runs > 10 nt of same base
      max_repeat_len: 20,   // direct/inverted repeats > 20 bp flagged
      url: 'https://www.idtdna.com/pages/products/genes-and-gene-fragments/gblocks-gene-fragments',
    },
    'Twist_Genes': {
      name: 'Twist Bioscience',
      gc_min: 25,
      gc_max: 65,   // Twist is stricter on high GC
      max_length: 5000,     // clonal genes up to 5 kbp
      max_homopolymer: 8,
      max_repeat_len: 15,
      url: 'https://www.twistbioscience.com/products/genes',
    },
    'GenScript': {
      name: 'GenScript',
      gc_min: 20,
      gc_max: 80,   // GenScript accepts wider range (premium service)
      max_length: 12000,
      max_homopolymer: 12,
      max_repeat_len: 25,
      url: 'https://www.genscript.com/gene-synthesis.html',
    },
  };

  /* ═══════════════════════════════════════════════════════════════════════
     §2 — NEAREST-NEIGHBOUR Tm MODEL  (SantaLucia 1998)
     ΔH° and ΔS° in cal/mol and cal/mol·K for DNA/DNA duplexes
     Ref: SantaLucia J. Jr., PNAS 95, 1460-1465 (1998) PMID: 9465037
     ═══════════════════════════════════════════════════════════════════════ */
  const NN_DH = { // ΔH° (cal/mol)
    'AA': -7900, 'AT': -7200, 'AG': -7800, 'AC': -8400,
    'TA': -7200, 'TT': -7900, 'TG': -8500, 'TC': -8200,
    'GA': -8200, 'GT': -8400, 'GG': -8000, 'GC': -9800,
    'CA': -8500, 'CT': -7800, 'CG': -10600, 'CC': -8000,
  };
  const NN_DS = { // ΔS° (cal/mol·K)
    'AA': -22.2, 'AT': -20.4, 'AG': -21.0, 'AC': -22.4,
    'TA': -21.3, 'TT': -22.2, 'TG': -22.7, 'TC': -22.2,
    'GA': -22.2, 'GT': -22.4, 'GG': -19.9, 'GC': -24.4,
    'CA': -22.7, 'CT': -21.0, 'CG': -27.2, 'CC': -19.9,
  };
  // Initiation parameters
  const DH_INIT = 100;   // cal/mol
  const DS_INIT = -2.8;  // cal/mol·K
  // Salt correction: ΔS_corrected = ΔS + 0.368×N×ln[Na+]
  // Default [Na+] = 50 mM (Gibson Assembly NEB buffer)
  const NA_CONC = 0.05;  // M
  const OLIGO_CONC = 250e-9; // M (250 nM, typical Gibson primer)

  /**
   * Nearest-neighbour Tm calculation (SantaLucia 1998).
   * @param {string} seq — DNA sequence (5'→3'), uppercase ACGT
   * @returns {number} Tm in °C
   */
  function calcTm_NN(seq) {
    if (!seq || seq.length < 6) return 0;
    const s = seq.toUpperCase().replace(/[^ACGT]/g, '');
    if (s.length < 6) return 0;
    let dH = DH_INIT;
    let dS = DS_INIT;
    for (let i = 0; i < s.length - 1; i++) {
      const dinuc = s[i] + s[i + 1];
      dH += (NN_DH[dinuc] || -7500);
      dS += (NN_DS[dinuc] || -21.0);
    }
    // Salt correction
    dS += 0.368 * s.length * Math.log(NA_CONC);
    // Tm = ΔH / (ΔS + R × ln(Ct/4))  where R = 1.987 cal/mol·K
    const R = 1.987;
    const Tm = dH / (dS + R * Math.log(OLIGO_CONC / 4)) - 273.15;
    return Math.round(Tm * 10) / 10;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §3 — PROMOTER–ORGANISM COMPATIBILITY DATABASE
     From published characterization data and functional genomics.
     ═══════════════════════════════════════════════════════════════════════ */

  // host_class: 'gram_neg' | 'gram_pos' | 'yeast' | 'mammalian' | 'plant'
  const ORGANISM_CLASS = {
    'E_coli':       'gram_neg',
    'E. coli':      'gram_neg',
    'P_putida':     'gram_neg',
    'V_natriegens': 'gram_neg',
    'S_typhimurium':'gram_neg',
    'B_subtilis':   'gram_pos',
    'C_glutamicum': 'gram_pos',
    'L_lactis':     'gram_pos',
    'S_cerevisiae': 'yeast',
    'P_pastoris':   'yeast',
    'CHO':          'mammalian',
    'HEK293':       'mammalian',
    'A_thaliana':   'plant',
    'N_benthamiana':'plant',
  };

  // Promoters and their compatible host classes
  // Each promoter: { hosts: [...], mechanism: '', warning: '' }
  const PROMOTER_COMPAT = {
    // Bacterial σ70 promoters — ONLY gram-negative (some in gram_pos with σA)
    'pTet':         { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, TetR repressor', requires: null },
    'pLac':         { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, LacI repressor', requires: null },
    'BBa_R0040':    { hosts: ['gram_neg'], mechanism: 'σ70 (=pTet)', requires: null },
    'pBad':         { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, AraC activator (catabolite sensitive)', requires: null },
    'BBa_J23100':   { hosts: ['gram_neg'], mechanism: 'σ70 constitutive (Anderson)', requires: null },
    'BBa_J23119':   { hosts: ['gram_neg'], mechanism: 'σ70 constitutive (Anderson)', requires: null },
    'BBa_J23101':   { hosts: ['gram_neg'], mechanism: 'σ70 constitutive (Anderson)', requires: null },
    'BBa_J23104':   { hosts: ['gram_neg'], mechanism: 'σ70 constitutive (Anderson)', requires: null },
    'BBa_J23106':   { hosts: ['gram_neg'], mechanism: 'σ70 constitutive (Anderson)', requires: null },
    'Pars':         { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, ArsR metallorepressor', requires: null },
    'Pmer':         { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, MerR Hg²⁺ activator', requires: null },
    'pR_lambda':    { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, λ cI repressor', requires: null },
    'pLux':         { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, LuxR-AHL activator', requires: null },
    'pCpcG2':       { hosts: ['gram_neg'], mechanism: 'σ70, CcaR~P activator (optogenetic)', requires: null },

    // T7 promoter — requires T7 RNAP (BL21(DE3) or T7 expression plasmid)
    'pT7':          { hosts: ['gram_neg', 'gram_pos', 'yeast', 'mammalian'], mechanism: 'T7 RNAP (orthogonal)', requires: 'T7_RNAP' },

    // Gram-positive promoters
    'Pveg':         { hosts: ['gram_pos'], mechanism: 'B. subtilis σA constitutive', requires: null },
    'Pspac':        { hosts: ['gram_pos'], mechanism: 'B. subtilis IPTG-inducible (LacI)', requires: null },
    'PxylA':        { hosts: ['gram_pos'], mechanism: 'B. subtilis xylose-inducible', requires: null },

    // Yeast promoters
    'pGAL1':        { hosts: ['yeast'], mechanism: 'Gal4 UASg activation (galactose-inducible)', requires: null },
    'pGAL10':       { hosts: ['yeast'], mechanism: 'Gal4 bidirectional (galactose)', requires: null },
    'pTEF1':        { hosts: ['yeast'], mechanism: 'Translation elongation factor constitutive', requires: null },
    'pGPD':         { hosts: ['yeast'], mechanism: 'Glyceraldehyde-3-phosphate dehydrogenase constitutive', requires: null },
    'pADH1':        { hosts: ['yeast'], mechanism: 'Alcohol dehydrogenase constitutive', requires: null },
    'pAOX1':        { hosts: ['yeast'], mechanism: 'P. pastoris methanol-inducible (strong)', requires: null },

    // Mammalian promoters
    'pCMV':         { hosts: ['mammalian'], mechanism: 'Cytomegalovirus IE enhancer/promoter (Pol II)', requires: null },
    'pEF1a':        { hosts: ['mammalian'], mechanism: 'EF-1α constitutive (Pol II, less silencing)', requires: null },
    'pCAG':         { hosts: ['mammalian'], mechanism: 'CMV enhancer + chicken β-actin promoter', requires: null },
    'pPGK':         { hosts: ['mammalian'], mechanism: 'Phosphoglycerate kinase (moderate, ubiquitous)', requires: null },
    'pUBC':         { hosts: ['mammalian'], mechanism: 'Ubiquitin C (moderate, less silencing)', requires: null },
    'pSV40':        { hosts: ['mammalian'], mechanism: 'SV40 early promoter (moderate)', requires: null },

    // Plant promoters
    'p35S':         { hosts: ['plant'], mechanism: 'CaMV 35S constitutive (strong in dicots)', requires: null },
    'pUbi':         { hosts: ['plant'], mechanism: 'Maize ubiquitin (strong in monocots)', requires: null },
    'pNOS':         { hosts: ['plant'], mechanism: 'Nopaline synthase (weak, A. tumefaciens Ti)', requires: null },
  };

  /* ═══════════════════════════════════════════════════════════════════════
     §4 — PLASMID SIZE LIMITS BY TRANSFORMATION METHOD
     Published data from transformation efficiency studies.
     ═══════════════════════════════════════════════════════════════════════ */
  const TRANSFORM_LIMITS = {
    'E_coli': {
      chemical: { max_kb: 15, method: 'CaCl₂ heat shock', note: 'Sharp efficiency drop >10 kb; essentially impossible >15 kb (Hanahan JMB 1983)', ref: 'PMID: 6345791' },
      electro:  { max_kb: 50, method: 'Electroporation', note: 'Efficiency drops ~10× per 10 kb over 10 kb; BAC libraries up to 300 kb special', ref: 'Calvin NM, Biotechniques 7, 1992' },
    },
    'B_subtilis': {
      chemical: { max_kb: 10, method: 'Natural competence (comK)', note: 'Efficiency drops severely above 8-10 kb', ref: 'Dubnau D, Microbiol Rev 1991' },
      electro:  { max_kb: 25, method: 'Electroporation', note: 'Lower efficiency than E. coli', ref: null },
    },
    'S_cerevisiae': {
      chemical: { max_kb: 20, method: 'LiAc/PEG/ssDNA', note: 'Standard Gietz protocol; efficiency drops above ~15 kb', ref: 'Gietz RD, Nat Protoc 2007' },
      electro:  { max_kb: 100, method: 'Electroporation', note: 'Can transform YACs up to 100+ kb', ref: null },
    },
    'CHO': {
      chemical: { max_kb: 15, method: 'Lipofection', note: 'Lipofectamine; severe toxicity/drop above 15 kb', ref: null },
      electro:  { max_kb: 50, method: 'Electroporation / Nucleofection', note: 'Lonza Nucleofector; up to ~50 kb for BAC', ref: null },
    },
    'HEK293': {
      chemical: { max_kb: 15, method: 'PEI / Lipofection', note: 'Polyethyleneimine; efficient up to ~15 kb', ref: null },
      electro:  { max_kb: 50, method: 'Electroporation', note: 'Similar to CHO limits', ref: null },
    },
    'P_putida': {
      chemical: { max_kb: 12, method: 'CaCl₂', note: 'Less transformable than E. coli', ref: null },
      electro:  { max_kb: 30, method: 'Electroporation', note: 'Reasonable up to ~30 kb', ref: 'Choi KH, J Microbiol Methods 2006' },
    },
  };

  /* ═══════════════════════════════════════════════════════════════════════
     §5 — COPY NUMBER DATABASE  (for size estimation)
     Replication origins and typical copy numbers per cell.
     ═══════════════════════════════════════════════════════════════════════ */
  const ORI_COPY = {
    'pMB1':  { copies: 500, range: '300-700', note: 'High-copy (pUC, pBluescript)' },
    'ColE1': { copies: 30,  range: '15-40',   note: 'Medium (pBR322, pET without boost)' },
    'p15A':  { copies: 15,  range: '10-20',   note: 'Medium-low (pACYC184, compatible)' },
    'pSC101':{ copies: 5,   range: '3-8',     note: 'Low-copy (temperature-sensitive variant available)' },
    'F_ori': { copies: 1,   range: '1-2',     note: 'Single-copy (fosmids, BAC)' },
    'pBBR1': { copies: 10,  range: '5-15',    note: 'Broad-host-range (Gram-neg)' },
    '2mu':   { copies: 60,  range: '40-80',   note: 'S. cerevisiae episomal' },
    'CEN_ARS':{ copies: 1,  range: '1-2',     note: 'S. cerevisiae centromeric' },
  };

  /* ═══════════════════════════════════════════════════════════════════════
     §6 — CORE DIAGNOSTIC FUNCTIONS
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Parse code to extract blocks (circuit/device/pathway) with line ranges.
   */
  function parseBlocks(code) {
    const blocks = [];
    const lines = code.split('\n');
    let cur = null;
    let depth = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const blockStart = line.match(/^\s*(circuit|device|pathway)\s+(\w+)\s*\{/);
      if (blockStart && depth === 0) {
        cur = {
          type: blockStart[1],
          name: blockStart[2],
          startLine: i + 1, // 1-based
          endLine: i + 1,
          organism: null,
          promoters: [],
          genes: [],
          terminators: [],
          rbs: [],
          sequences: {},       // named sequences found
          copy_number: null,
          biosafety: null,
          overlaps: [],        // Gibson overlap regions
          raw: '',
        };
        depth = 1;
      } else if (cur) {
        for (const ch of line) {
          if (ch === '{') depth++;
          if (ch === '}') depth--;
        }
        if (depth <= 0) {
          cur.endLine = i + 1;
          cur.raw = lines.slice(cur.startLine - 1, cur.endLine).join('\n');
          extractBlockDetails(cur, lines);
          blocks.push(cur);
          cur = null;
          depth = 0;
        }
      }
    }
    // If unclosed block, still add it
    if (cur) {
      cur.endLine = lines.length;
      cur.raw = lines.slice(cur.startLine - 1, cur.endLine).join('\n');
      extractBlockDetails(cur, lines);
      blocks.push(cur);
    }
    return blocks;
  }

  function extractBlockDetails(block, allLines) {
    for (let i = block.startLine - 1; i < block.endLine; i++) {
      const line = allLines[i] || '';
      const trimmed = line.replace(/\/\/.*$/, '').trim();

      // organism
      const orgM = trimmed.match(/organism\s*:\s*(\S+)/i);
      if (orgM) block.organism = orgM[1].replace(/[",;]/g, '');

      // promoter
      const promM = trimmed.match(/promoter\s*:\s*(\S+)/i);
      if (promM) block.promoters.push({ name: promM[1].replace(/[",;]/g, ''), line: i + 1 });

      // gene
      const geneM = trimmed.match(/gene\s*:\s*(\S+)/i);
      if (geneM) block.genes.push({ name: geneM[1].replace(/[",;]/g, ''), line: i + 1 });

      // terminator
      const termM = trimmed.match(/terminator\s*:\s*(\S+)/i);
      if (termM) block.terminators.push(termM[1].replace(/[",;]/g, ''));

      // rbs
      const rbsM = trimmed.match(/rbs\s*:\s*(\S+)/i);
      if (rbsM) block.rbs.push(rbsM[1].replace(/[",;]/g, ''));

      // copy_number
      const cpM = trimmed.match(/copy_number\s*:\s*(\d+)/i);
      if (cpM) block.copy_number = parseInt(cpM[1], 10);

      // biosafety
      const bslM = trimmed.match(/biosafety\s*:\s*BSL-?(\d)/i);
      if (bslM) block.biosafety = parseInt(bslM[1], 10);

      // sequence literals (quoted DNA strings)
      const seqM = trimmed.match(/(?:sequence|spacer|overlap)\s*:\s*"([ACGTacgt]{6,})"/i);
      if (seqM) {
        const key = trimmed.match(/(sequence|spacer|overlap)\s*:/i)[1];
        block.sequences[key + '_L' + (i + 1)] = { seq: seqM[1].toUpperCase(), line: i + 1 };
      }

      // Gibson overlap annotations
      const ovlM = trimmed.match(/overlap\s*:\s*"([ACGTacgt]{6,})"/i);
      if (ovlM) block.overlaps.push({ seq: ovlM[1].toUpperCase(), line: i + 1 });
    }
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 1 — GC% out of range for synthesis providers
     ───────────────────────────────────────────────────────────────────── */
  function diagGCContent(blocks) {
    const markers = [];
    for (const block of blocks) {
      for (const [key, entry] of Object.entries(block.sequences)) {
        const seq = entry.seq;
        if (seq.length < 20) continue; // too short to judge
        const gc = seq.replace(/[^GC]/g, '').length;
        const pct = (gc / seq.length) * 100;

        // Check against each provider
        for (const [provId, prov] of Object.entries(SYNTH_PROVIDERS)) {
          if (pct < prov.gc_min) {
            markers.push({
              severity: 'error',
              startLine: entry.line,
              endLine: entry.line,
              message: `GC% = ${pct.toFixed(1)}% — below ${prov.name} minimum (${prov.gc_min}%). Synthesis will fail or require manual optimization. Consider codon-optimizing GC-rich codons.`,
              source: 'SynthDiag',
              code: 'GC_LOW',
            });
            break; // report once per sequence
          }
          if (pct > prov.gc_max) {
            markers.push({
              severity: 'error',
              startLine: entry.line,
              endLine: entry.line,
              message: `GC% = ${pct.toFixed(1)}% — exceeds ${prov.name} maximum (${prov.gc_max}%). Synthesis will fail: secondary structures block polymerase. Split into <500 bp fragments or use GC-lowering codon optimization.`,
              source: 'SynthDiag',
              code: 'GC_HIGH',
            });
            break;
          }
        }
      }
    }
    return markers;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 2 — Repeat sequences that block DNA synthesis
     Direct repeats, inverted repeats, homopolymers
     ───────────────────────────────────────────────────────────────────── */
  function diagRepeats(blocks) {
    const markers = [];
    for (const block of blocks) {
      for (const [key, entry] of Object.entries(block.sequences)) {
        const seq = entry.seq;
        if (seq.length < 12) continue;

        // Homopolymer runs: AAAAAAA...
        const homoRe = /([ACGT])\1{5,}/g;
        let hm;
        while ((hm = homoRe.exec(seq)) !== null) {
          const runLen = hm[0].length;
          const base = hm[1];
          // Check against strictest provider
          const minAllowed = Math.min(...Object.values(SYNTH_PROVIDERS).map(p => p.max_homopolymer));
          if (runLen > minAllowed) {
            const pos = hm.index + 1; // 1-based position in sequence
            markers.push({
              severity: 'warning',
              startLine: entry.line,
              endLine: entry.line,
              message: `Homopolymer run: ${base}×${runLen} at position ${pos} in sequence. Max allowed ${minAllowed} nt (Twist Bioscience). Causes polymerase slippage → deletions in synthesized product. Insert silent mutations to break the run.`,
              source: 'SynthDiag',
              code: 'HOMOPOLYMER',
            });
          }
        }

        // Direct repeats ≥ 12 bp (causes recombination in E. coli, blocks synthesis)
        if (seq.length >= 24) {
          for (let winSize = 12; winSize <= Math.min(30, Math.floor(seq.length / 2)); winSize++) {
            const seen = new Map();
            for (let i = 0; i <= seq.length - winSize; i++) {
              const frag = seq.substring(i, i + winSize);
              if (seen.has(frag) && (i - seen.get(frag)) >= winSize) {
                markers.push({
                  severity: 'warning',
                  startLine: entry.line,
                  endLine: entry.line,
                  message: `Direct repeat: ${winSize} bp motif "${frag.substring(0, 12)}…" found at positions ${seen.get(frag) + 1} and ${i + 1}. Repeats >${winSize} bp cause RecA-dependent recombination in E. coli (frequency ~10⁻⁴/gen per kb of repeat). Will likely be rejected by synthesis vendor.`,
                  source: 'SynthDiag',
                  code: 'DIRECT_REPEAT',
                });
                break; // one warning per window size
              }
              if (!seen.has(frag)) seen.set(frag, i);
            }
          }
        }

        // Inverted repeats ≥ 10 bp (form hairpins → block polymerase)
        const revComp = s => s.split('').reverse().map(c => ({ A: 'T', T: 'A', G: 'C', C: 'G' })[c] || 'N').join('');
        if (seq.length >= 20) {
          for (let winSize = 10; winSize <= Math.min(20, Math.floor(seq.length / 2)); winSize++) {
            let found = false;
            for (let i = 0; i <= seq.length - winSize && !found; i++) {
              const frag = seq.substring(i, i + winSize);
              const rc = revComp(frag);
              const searchStart = i + winSize;
              const idx = seq.indexOf(rc, searchStart);
              if (idx >= searchStart) {
                const loopSize = idx - (i + winSize);
                // Hairpins with loop < 30 nt are the most problematic
                if (loopSize < 30) {
                  const stemEnergy = -1.5 * winSize; // rough ΔG estimate: ~-1.5 kcal/mol per bp
                  markers.push({
                    severity: 'warning',
                    startLine: entry.line,
                    endLine: entry.line,
                    message: `Inverted repeat / hairpin: ${winSize} bp stem, ${loopSize} nt loop at pos ${i + 1}..${idx + winSize}. Estimated ΔG ≈ ${stemEnergy} kcal/mol. Hairpins with stem ≥10 bp and ΔG < -10 kcal/mol stall sequencing & synthesis (Carr PA, Nucleic Acids Res 2004).`,
                    source: 'SynthDiag',
                    code: 'INVERTED_REPEAT',
                  });
                  found = true;
                }
              }
            }
          }
        }
      }
    }
    return markers;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 3 — Gibson Assembly overlap Tm must be 48–65 °C
     NEB recommendation: 20-40 bp overlap, Tm 48-65°C.
     Using SantaLucia NN model (§2 above).
     ───────────────────────────────────────────────────────────────────── */
  function diagGibsonOverlaps(blocks) {
    const markers = [];
    for (const block of blocks) {
      for (const ovl of block.overlaps) {
        const seq = ovl.seq;
        const len = seq.length;
        const Tm = calcTm_NN(seq);

        // Length check (NEB recommends 15-40 bp)
        if (len < 15) {
          markers.push({
            severity: 'error',
            startLine: ovl.line,
            endLine: ovl.line,
            message: `Gibson overlap too short: ${len} bp (minimum 15 bp required). NEB recommends 20-40 bp for reliable assembly. Short overlaps have low annealing efficiency → incomplete assembly.`,
            source: 'GibsonDiag',
            code: 'GIBSON_SHORT',
          });
        } else if (len > 80) {
          markers.push({
            severity: 'warning',
            startLine: ovl.line,
            endLine: ovl.line,
            message: `Gibson overlap very long: ${len} bp. Standard is 20-40 bp. Overlaps >60 bp may form secondary structures and reduce T5 exonuclease processivity.`,
            source: 'GibsonDiag',
            code: 'GIBSON_LONG',
          });
        }

        // Tm check: NEB requires 48-65°C (optimally 50-55°C)
        if (Tm > 0 && Tm < 48) {
          markers.push({
            severity: 'error',
            startLine: ovl.line,
            endLine: ovl.line,
            message: `Gibson overlap Tm = ${Tm}°C — below 48°C minimum (SantaLucia NN model, 50mM Na⁺). Assembly at 50°C requires Tm ≥ 48°C for stable annealing. Increase overlap length or GC content.`,
            source: 'GibsonDiag',
            code: 'GIBSON_TM_LOW',
          });
        } else if (Tm > 65) {
          markers.push({
            severity: 'warning',
            startLine: ovl.line,
            endLine: ovl.line,
            message: `Gibson overlap Tm = ${Tm}°C — above 65°C recommended maximum. High Tm overlaps may form stable secondary structures that persist at 50°C incubation, reducing assembly efficiency.`,
            source: 'GibsonDiag',
            code: 'GIBSON_TM_HIGH',
          });
        }

        // Also check GC content of overlap specifically
        if (seq.length >= 15) {
          const gcPct = (seq.replace(/[^GC]/g, '').length / seq.length) * 100;
          if (gcPct > 70) {
            markers.push({
              severity: 'warning',
              startLine: ovl.line,
              endLine: ovl.line,
              message: `Gibson overlap GC = ${gcPct.toFixed(0)}% — very high. May form G-quadruplexes or stable secondary structures at 50°C, reducing T5 exonuclease + Phusion polymerase activity.`,
              source: 'GibsonDiag',
              code: 'GIBSON_GC_HIGH',
            });
          }
        }
      }
    }
    return markers;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 4 — Plasmid too large for standard transformation
     ───────────────────────────────────────────────────────────────────── */
  function diagPlasmidSize(blocks) {
    const markers = [];
    for (const block of blocks) {
      // Estimate plasmid size from block content
      let estimatedBp = 0;
      let sizeSource = '';

      // Method A: explicit copy_number field tells us the vector
      if (block.copy_number) {
        // Guess vector size from copy number
        if (block.copy_number >= 300) estimatedBp = 2700;  // pUC-like (pMB1 high copy)
        else if (block.copy_number >= 15) estimatedBp = 4400; // pBR322-like (ColE1)
        else if (block.copy_number >= 3) estimatedBp = 5500;  // pSC101
        else estimatedBp = 7500; // BAC/fosmid backbone
      }

      // Method B: count parts to estimate insert size
      const partsCount = block.promoters.length + block.genes.length + block.terminators.length + block.rbs.length;
      // Average part sizes (from iGEM registry statistics):
      // Promoter ~100bp, RBS ~30bp, CDS ~900bp, Terminator ~60bp
      const insertEstimate = block.promoters.length * 100 +
                             block.rbs.length * 30 +
                             block.genes.length * 900 +
                             block.terminators.length * 60;
      estimatedBp += insertEstimate;

      // Add up literal sequence lengths
      for (const [, entry] of Object.entries(block.sequences)) {
        estimatedBp += entry.seq.length;
      }

      if (estimatedBp < 500) continue; // not enough data to judge

      const totalKb = estimatedBp / 1000;
      const org = block.organism || 'E_coli';
      const orgKey = org.replace(/[." ]/g, '_');
      const limits = TRANSFORM_LIMITS[orgKey] || TRANSFORM_LIMITS['E_coli'];

      // Check against chemical transformation (most common)
      if (limits.chemical && totalKb > limits.chemical.max_kb) {
        markers.push({
          severity: 'warning',
          startLine: block.startLine,
          endLine: block.startLine,
          message: `Estimated plasmid size ~${totalKb.toFixed(1)} kb exceeds ${limits.chemical.method} limit for ${org} (${limits.chemical.max_kb} kb). ${limits.chemical.note}. Consider: electroporation (up to ${limits.electro?.max_kb || '?'} kb), splitting into multiple plasmids, or using a BAC/fosmid vector.`,
          source: 'SizeDiag',
          code: 'PLASMID_TOO_LARGE',
        });
      }

      // Also warn if large but under chemical limit — efficiency drops
      if (limits.chemical && totalKb > limits.chemical.max_kb * 0.6 && totalKb <= limits.chemical.max_kb) {
        markers.push({
          severity: 'info',
          startLine: block.startLine,
          endLine: block.startLine,
          message: `Estimated plasmid ~${totalKb.toFixed(1)} kb — approaching ${limits.chemical.method} size limit (${limits.chemical.max_kb} kb) for ${org}. Transformation efficiency drops ~10× per 5 kb above 5 kb. Consider electroporation for higher efficiency.`,
          source: 'SizeDiag',
          code: 'PLASMID_LARGE',
        });
      }
    }
    return markers;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 5 — Promoter–organism incompatibility
     ───────────────────────────────────────────────────────────────────── */
  function diagPromoterCompat(blocks) {
    const markers = [];
    for (const block of blocks) {
      const org = block.organism;
      if (!org) continue;
      const orgKey = org.replace(/[." ]/g, '_');
      const hostClass = ORGANISM_CLASS[orgKey] || ORGANISM_CLASS[org];
      if (!hostClass) continue;  // unknown organism, skip

      for (const prom of block.promoters) {
        const compat = PROMOTER_COMPAT[prom.name];
        if (!compat) continue;  // unknown promoter, skip

        if (!compat.hosts.includes(hostClass)) {
          // Format the expected hosts nicely
          const expectedHosts = compat.hosts.map(h => {
            const examples = Object.entries(ORGANISM_CLASS)
              .filter(([, cls]) => cls === h)
              .map(([name]) => name)
              .slice(0, 3)
              .join(', ');
            return `${h} (${examples})`;
          }).join('; ');

          markers.push({
            severity: 'error',
            startLine: prom.line,
            endLine: prom.line,
            message: `Promoter "${prom.name}" is incompatible with ${org} (${hostClass}). ${prom.name} uses ${compat.mechanism} — only functional in: ${expectedHosts}. A ${hostClass} host requires a ${hostClass}-specific promoter. This construct will produce ZERO expression.`,
            source: 'CompatDiag',
            code: 'PROMOTER_INCOMPAT',
          });
        }

        // Special case: pT7 requires T7 RNAP
        if (compat.requires === 'T7_RNAP' && prom.name === 'pT7') {
          // Check if this block or any sibling block provides T7 RNAP
          const hasT7 = blocks.some(b =>
            b.genes.some(g => /T7.*RNAP|T7_RNAP|gene1_T7/i.test(g.name))
          );
          // Also check for BL21(DE3) in organism field
          const hasBL21 = /BL21|DE3/i.test(org);

          if (!hasT7 && !hasBL21) {
            markers.push({
              severity: 'error',
              startLine: prom.line,
              endLine: prom.line,
              message: `Promoter "pT7" requires T7 RNA polymerase, but no T7 RNAP gene found in design and organism "${org}" is not BL21(DE3). pT7 is COMPLETELY SILENT without T7 RNAP. Use BL21(DE3) strain or add a T7 RNAP expression cassette.`,
              source: 'CompatDiag',
              code: 'T7_MISSING_RNAP',
            });
          }
        }
      }
    }
    return markers;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §7 — ALSO SCAN GLOBAL TEXT (for sequences outside blocks)
     ═══════════════════════════════════════════════════════════════════════ */
  function diagGlobalSequences(code) {
    const markers = [];
    const lines = code.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Find inline DNA sequences (≥40bp) outside analysis scope
      const seqM = line.match(/"([ACGTacgt]{40,})"/);
      if (seqM) {
        const seq = seqM[1].toUpperCase();
        const gc = seq.replace(/[^GC]/g, '').length;
        const pct = (gc / seq.length) * 100;

        // GC% check against most permissive provider first, strictest second
        const twist = SYNTH_PROVIDERS['Twist_Genes'];
        if (pct < twist.gc_min || pct > twist.gc_max) {
          markers.push({
            severity: 'error',
            startLine: i + 1,
            endLine: i + 1,
            message: `Sequence GC% = ${pct.toFixed(1)}% — outside ${twist.name} synthesis range (${twist.gc_min}-${twist.gc_max}%). ${pct < twist.gc_min ? 'Low GC causes AT-rich instability and deletion hotspots.' : 'High GC forms secondary structures that stall polymerase.'} Consider codon optimization.`,
            source: 'SynthDiag',
            code: pct < twist.gc_min ? 'GC_LOW' : 'GC_HIGH',
          });
        }

        // Homopolymer check
        const homoRe = /([ACGT])\1{7,}/g;
        let hm;
        while ((hm = homoRe.exec(seq)) !== null) {
          markers.push({
            severity: 'warning',
            startLine: i + 1,
            endLine: i + 1,
            message: `Homopolymer run: ${hm[1]}×${hm[0].length} in sequence. Polymerase slippage risk during synthesis. Twist/IDT limit: 8-10 nt max.`,
            source: 'SynthDiag',
            code: 'HOMOPOLYMER',
          });
        }
      }
    }
    return markers;
  }

  function contextPassport() {
    if (typeof ContextPassportCore !== 'undefined') return ContextPassportCore;
    if (typeof globalThis !== 'undefined' && globalThis.ContextPassportCore) return globalThis.ContextPassportCore;
    if (typeof require === 'function') {
      try { return require('./context-passport-core'); } catch (_) { /* classic browser script */ }
    }
    return null;
  }

  function fieldValue(line, name) {
    const match = line.match(new RegExp(name + '\\s*:\\s*"?([^",}\\n]+)"?', 'i'));
    return match ? match[1].trim() : '';
  }

  function readContext(lines) {
    const host = fieldValue(lines, 'host');
    const medium = fieldValue(lines, 'medium');
    const temperature = Number(fieldValue(lines, 'temperature'));
    const origin = fieldValue(lines, 'origin');
    const copy = fieldValue(lines, 'copy_number') || fieldValue(lines, 'copy');
    const instrument = fieldValue(lines, 'instrument');
    const commit = fieldValue(lines, 'commit');
    const tag = fieldValue(lines, 'tag');
    const calGain = fieldValue(lines, 'cal_gain');
    const calUnit = fieldValue(lines, 'cal_unit');
    const calFactor = fieldValue(lines, 'cal_factor');
    const calFactorSe = fieldValue(lines, 'cal_factor_se');
    const calReader = fieldValue(lines, 'cal_reader');
    const calLot = fieldValue(lines, 'cal_lot');
    const calDate = fieldValue(lines, 'cal_date');
    const calChannel = fieldValue(lines, 'cal_channel');
    const assayDate = fieldValue(lines, 'assay_date') || fieldValue(lines, 'assayed_on');
    const maxAgeRaw = fieldValue(lines, 'max_age_days');
    const maxAgeDays = maxAgeRaw === '' ? undefined : Number(maxAgeRaw);
    const calibration = (calGain || calUnit || calFactor || calReader || calLot || calDate || calChannel) ? {
      gain: calGain === '' ? undefined : (Number.isFinite(Number(calGain)) ? Number(calGain) : calGain),
      unit: calUnit || undefined,
      factor: calFactor === '' ? undefined : Number(calFactor),
      factorSe: calFactorSe === '' ? undefined : Number(calFactorSe),
      instrument: calReader || undefined,
      lot: calLot || undefined,
      calibratedOn: calDate || undefined,
      channel: calChannel || undefined,
    } : undefined;
    return {
      host: host || undefined,
      medium: medium || undefined,
      temperatureC: Number.isFinite(temperature) && fieldValue(lines, 'temperature') !== '' ? temperature : undefined,
      origin: origin || undefined,
      copyNumber: copy === '' ? undefined : (Number.isFinite(Number(copy)) && copy !== '' ? Number(copy) : copy),
      instrument: instrument || undefined,
      dbtl: commit || tag ? { commit: commit || undefined, tag: tag || undefined } : undefined,
      calibration,
      assayedOn: assayDate || undefined,
      maxAgeDays: Number.isFinite(maxAgeDays) ? maxAgeDays : undefined,
    };
  }

  function parsePassportBlocks(raw) {
    const parts = [];
    let context = null;
    const chunks = String(raw || '').split(/\n/);
    let mode = null;
    let name = '';
    let buf = [];
    function flush() {
      if (!mode) return;
      const value = readContext(buf.join('\n'));
      if (mode === 'context') context = value;
      else parts.push({ name, passport: value, line: buf.line });
      mode = null;
      buf = [];
    }
    chunks.forEach((line, index) => {
      const start = line.match(/^\s*(passport|context)\s*(\w+)?\s*\{/i);
      if (start && !mode) {
        mode = start[1].toLowerCase();
        name = start[2] || 'part';
        buf = [];
        buf.line = index + 1;
        return;
      }
      if (mode) {
        if (line.includes('}')) flush();
        else buf.push(line);
      }
    });
    return { parts, context };
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 6 — Context passport. Heuristic only; not a prediction.
     ───────────────────────────────────────────────────────────────────── */
  function diagContextPassport(blocks, code) {
    const core = contextPassport();
    if (!core) return [];
    const markers = [];
    for (const block of blocks) {
      const parsed = parsePassportBlocks(block.raw);
      if (!parsed.context && !parsed.parts.length) continue;
      const target = parsed.context || { host: block.organism, copyNumber: block.copy_number };
      const declared = parseBenchSource(code);
      if (declared.manifest) target.benchInstruments = (declared.manifest.instruments || []).map((item) => item.id);
      const parts = parsed.parts.length ? parsed.parts : block.promoters.map((promoter) => ({ name: promoter.name }));
      const result = core.checkDesign(parts, target);
      result.diagnostics.forEach((diagnostic) => {
        const owner = parsed.parts.find((part) => part.name === diagnostic.part);
        const line = owner && owner.line ? block.startLine + owner.line - 1 : block.startLine;
        markers.push({
          severity: diagnostic.severity,
          startLine: line,
          endLine: line,
          message: diagnostic.message,
          source: 'ContextPassport',
          code: diagnostic.code || 'W-CTX',
        });
      });
    }
    return markers;
  }

  function benchCore() {
    if (typeof BenchCapabilityCore !== 'undefined') return BenchCapabilityCore;
    if (typeof globalThis !== 'undefined' && globalThis.BenchCapabilityCore) return globalThis.BenchCapabilityCore;
    return null;
  }

  function parseBenchSource(code) {
    const core = benchCore();
    if (!core || !/^\s*(bench|plan)\s*\{/m.test(String(code || ''))) return { manifest: null, steps: [] };
    return core.parseDeclaredBench(code);
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 7 — Bench feasibility. A declared bench is not a scheduler.
     ───────────────────────────────────────────────────────────────────── */
  function diagBench(code) {
    const core = benchCore();
    const parsed = parseBenchSource(code);
    if (!core || !parsed.manifest) return [];
    return core.checkPlan(parsed.steps, parsed.manifest).diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: `${item.message} Suggested fix (not applied): ${item.fix.summary}`,
      source: 'BenchLint',
      code: item.code,
    }));
  }

  function reproCore() {
    if (typeof require === 'function') {
      try { return require('./repro-lockfile-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof ReproLockfileCore !== 'undefined') return ReproLockfileCore;
    if (typeof globalThis !== 'undefined' && globalThis.ReproLockfileCore) return globalThis.ReproLockfileCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 8 — Design lock. Runs only when the source carries a synbio.lock.
     ───────────────────────────────────────────────────────────────────── */
  function diagRepro(code) {
    const core = reproCore();
    const text = String(code || '');
    const hasMarker = /(?:^|\n)[ \t]*synbio\.lock[ \t]*(?:\r?\n|$)/.test(text);
    const hasDocument = text.trim().startsWith('{') && text.includes('"synbio.lock"');
    if (!core || (!hasMarker && !hasDocument)) return [];
    const lock = core.parseEmbeddedLock(text);
    const marker = text.split(/\n/).findIndex((line) => /^\s*synbio\.lock\s*$/.test(line));
    const markerLine = marker >= 0 ? marker + 1 : 1;
    if (!lock) {
      return [{
        severity: 'error',
        startLine: markerLine,
        endLine: markerLine,
        message: 'synbio.lock is present but its JSON payload could not be read.',
        source: 'ReproLock',
        code: 'E-REPRO',
      }];
    }
    const current = core.environmentFromSource(text);
    const markers = core.check(lock, current).diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || markerLine,
      endLine: item.line || markerLine,
      message: item.message,
      source: 'ReproLock',
      code: item.code,
    }));
    const diff = core.diffLock(lock, current);
    if (diff.changed) {
      markers.push({
        severity: 'info',
        startLine: markerLine,
        endLine: markerLine,
        message: diff.text,
        source: 'ReproLock',
        code: 'REPRO-DIFF',
      });
    }
    return markers;
  }

  function screenCore() {
    if (typeof require === 'function') {
      try { return require('./assembly-screening-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof AssemblyScreeningCore !== 'undefined') return AssemblyScreeningCore;
    if (typeof globalThis !== 'undefined' && globalThis.AssemblyScreeningCore) return globalThis.AssemblyScreeningCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 9 — Assembly screening. A plan check, not a colony call.
     ───────────────────────────────────────────────────────────────────── */
  function diagScreen(code) {
    const core = screenCore();
    const text = String(code || '');
    if (!core || !/^\s*assembly\s*\{/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'error',
        startLine: 1,
        endLine: 1,
        message: `E-SCR: ${error.message}`,
        source: 'AssemblyScreen',
        code: 'E-SCR',
      }];
    }
    if (!result) return [];
    const markers = result.diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'AssemblyScreen',
      code: item.code,
    }));
    if (result.coverage && result.coverage.total) {
      const assemblyLine = text.split(/\n/).findIndex((line) => /^\s*assembly\s*\{/.test(line));
      markers.push({
        severity: 'info',
        startLine: assemblyLine >= 0 ? assemblyLine + 1 : 1,
        endLine: assemblyLine >= 0 ? assemblyLine + 1 : 1,
        message: result.coverage.label,
        source: 'AssemblyScreen',
        code: 'SCR',
      });
    }
    return markers;
  }

  function partitionCore() {
    if (typeof require === 'function') {
      try { return require('./synthesis-partition-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynthesisPartitionCore !== 'undefined') return SynthesisPartitionCore;
    if (typeof globalThis !== 'undefined' && globalThis.SynthesisPartitionCore) return globalThis.SynthesisPartitionCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 10 — Synthesis partition. Refuses a cut that would split a
     regulated signature across a junction. Not a screen-evasion search.
     ───────────────────────────────────────────────────────────────────── */
  function diagPartition(code) {
    const core = partitionCore();
    const text = String(code || '');
    if (!core || !/^\s*synthesis\s*\{/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'error',
        startLine: 1,
        endLine: 1,
        message: `E-SYN: ${error.message}`,
        source: 'SynthPartition',
        code: 'E-SYN',
      }];
    }
    if (!result) return [];
    const synthesisLine = text.split(/\n/).findIndex((line) => /^\s*synthesis\s*\{/.test(line));
    const line = synthesisLine >= 0 ? synthesisLine + 1 : 1;
    const markers = result.diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || line,
      endLine: item.line || line,
      message: item.message,
      source: 'SynthPartition',
      code: item.code,
    }));
    if (result.ok && result.summary) {
      markers.push({
        severity: 'info',
        startLine: line,
        endLine: line,
        message: result.summary,
        source: 'SynthPartition',
        code: 'SYN',
      });
    }
    return markers;
  }

  function evoCore() {
    if (typeof require === 'function') {
      try { return require('./evo-stability-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof EvoStabilityCore !== 'undefined') return EvoStabilityCore;
    if (typeof globalThis !== 'undefined' && globalThis.EvoStabilityCore) return globalThis.EvoStabilityCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 14 — Evolutionary generation budget. Functional half-life
     against the generations a protocol consumes.
     Skipped unless the source declares an evo block.
     ───────────────────────────────────────────────────────────────────── */
  function diagEvo(code) {
    const core = evoCore();
    const text = String(code || '');
    if (!core || !/^\s*evo\s*\{/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'error',
        startLine: 1,
        endLine: 1,
        message: `E-EVO: ${error.message}`,
        source: 'EvoStability',
        code: 'E-EVO',
      }];
    }
    if (!result) return [];
    const evoLine = text.split(/\n/).findIndex((line) => /^\s*evo\s*\{/.test(line));
    const line = evoLine >= 0 ? evoLine + 1 : 1;
    return result.diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || line,
      endLine: item.line || line,
      message: item.message,
      source: 'EvoStability',
      code: item.code,
    }));
  }

  function harmonCore() {
    if (typeof require === 'function') {
      try { return require('./codon-harmonization-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof CodonHarmonizationCore !== 'undefined') return CodonHarmonizationCore;
    if (typeof globalThis !== 'undefined' && globalThis.CodonHarmonizationCore) return globalThis.CodonHarmonizationCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 15 — Codon harmonization. Rare-codon pauses of the origin
     organism versus the host. Skipped unless an origin organism is declared.
     Does not rewrite the CDS.
     ───────────────────────────────────────────────────────────────────── */
  function visibleSource(text) {
    const src = String(text || '');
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

  function diagHarmon(code) {
    const text = visibleSource(code);
    if (!/^\s*(origin_organism|source_organism|native_organism|codon_origin)\s*:/m.test(text)) return [];
    const core = harmonCore();
    if (!core) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'warning',
        startLine: 1,
        endLine: 1,
        message: `W-HARMON-TABLE: ${error.message}`,
        source: 'CodonHarmon',
        code: 'W-HARMON-TABLE',
      }];
    }
    if (!result) return [];
    return result.diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'CodonHarmon',
      code: item.code,
    }));
  }

  function txCore() {
    if (typeof require === 'function') {
      try { return require('./transcription-interference-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof TranscriptionInterferenceCore !== 'undefined') return TranscriptionInterferenceCore;
    if (typeof globalThis !== 'undefined' && globalThis.TranscriptionInterferenceCore) return globalThis.TranscriptionInterferenceCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 16 — Transcription interference. Same-strand read-through,
     convergent tails, and divergent promoters. Strand assumptions stay
     on the core report and are not markers by themselves.
     ───────────────────────────────────────────────────────────────────── */
  function diagTx(code) {
    const core = txCore();
    if (!core) return [];
    let result = null;
    try {
      result = core.evaluateSource(code);
    } catch (error) {
      return [{
        severity: 'warning',
        startLine: 1,
        endLine: 1,
        message: `W-TXI: ${error.message}`,
        source: 'TxInterference',
        code: 'W-TXI',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'TxInterference',
      code: item.code,
    }));
  }

  function methylCore() {
    if (typeof require === 'function') {
      try { return require('./methylation-sensitivity-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof MethylationSensitivityCore !== 'undefined') return MethylationSensitivityCore;
    if (typeof globalThis !== 'undefined' && globalThis.MethylationSensitivityCore) return globalThis.MethylationSensitivityCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 17 — Dam/Dcm methylation. A named enzyme can be blocked, or
     DpnI can be asked to cut unmethylated DNA. Informational when the
     design names no table enzyme. No blocking marker without a host.
     ───────────────────────────────────────────────────────────────────── */
  function diagMethyl(code) {
    const core = methylCore();
    if (!core) return [];
    let result = null;
    try {
      result = core.evaluateSource(code);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-METH: ${error.message}`,
        source: 'MethylSens',
        code: 'I-METH',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'MethylSens',
      code: item.code,
    }));
  }

  function sigmaCore() {
    if (typeof require === 'function') {
      try { return require('./sigma70-promoter-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof Sigma70PromoterCore !== 'undefined') return Sigma70PromoterCore;
    if (typeof globalThis !== 'undefined' && globalThis.Sigma70PromoterCore) return globalThis.Sigma70PromoterCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 18 — σ70 promoter geometry. Spacer between the -35 and -10
     hexamers of a sequence inside a promoter block. A missing host, or
     a host that is not E. coli, stays informational. No sequence, no
     marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagSigma(code) {
    const core = sigmaCore();
    if (!core) return [];
    let result = null;
    try {
      result = core.evaluateSource(code);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-SIGMA: ${error.message}`,
        source: 'Sigma70',
        code: 'I-SIGMA',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'Sigma70',
      code: item.code,
    }));
  }

  function termCore() {
    if (typeof require === 'function') {
      try { return require('./intrinsic-terminator-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof IntrinsicTerminatorCore !== 'undefined') return IntrinsicTerminatorCore;
    if (typeof globalThis !== 'undefined' && globalThis.IntrinsicTerminatorCore) return globalThis.IntrinsicTerminatorCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 19 — Intrinsic terminator geometry. Hairpin and U-tract of a
     sequence inside a terminator block. A missing host, a short tail, or
     a host that is not E. coli stays informational. No sequence, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagTerm(code) {
    const core = termCore();
    if (!core) return [];
    let result = null;
    try {
      result = core.evaluateSource(code);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-TERM: ${error.message}`,
        source: 'TermGeom',
        code: 'I-TERM',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'TermGeom',
      code: item.code,
    }));
  }

  function coexCore() {
    if (typeof require === 'function') {
      try { return require('./plasmid-coexistence-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof PlasmidCoexistenceCore !== 'undefined') return PlasmidCoexistenceCore;
    if (typeof globalThis !== 'undefined' && globalThis.PlasmidCoexistenceCore) return globalThis.PlasmidCoexistenceCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 20 — Plasmid coexistence. Incompatibility group, host range,
     and selection class of declared replicons. No origin and no marker
     → no marker. A design with neither is left untouched.
     ───────────────────────────────────────────────────────────────────── */
  function diagCoex(code) {
    const core = coexCore();
    if (!core) return [];
    let result = null;
    try {
      result = core.evaluateSource(code);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-COEX: ${error.message}`,
        source: 'PlasmidCoex',
        code: 'I-COEX',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'PlasmidCoex',
      code: item.code,
    }));
  }

  function libCore() {
    if (typeof require === 'function') {
      try { return require('./library-sampling-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof LibrarySamplingCore !== 'undefined') return LibrarySamplingCore;
    if (typeof globalThis !== 'undefined' && globalThis.LibrarySamplingCore) return globalThis.LibrarySamplingCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 21 — Library sampling budget. Expected coverage versus the
     probability that every variant is present. Silent unless a library
     block is opened. No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagLib(code) {
    const core = libCore();
    const text = String(code || '');
    if (!core || !/^\s*library\b/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-LIB: ${error.message}`,
        source: 'LibrarySample',
        code: 'I-LIB',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'LibrarySample',
      code: item.code,
    }));
  }

  function coverageCore() {
    if (typeof require === 'function') {
      try { return require('./diagnostic-coverage-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof DiagnosticCoverageCore !== 'undefined') return DiagnosticCoverageCore;
    if (typeof globalThis !== 'undefined' && globalThis.DiagnosticCoverageCore) return globalThis.DiagnosticCoverageCore;
    return null;
  }

  function cellFreeTxTlCore() {
    if (typeof require === 'function') {
      try { return require('./cell-free-txtl-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioCellFreeTxTl !== 'undefined') return SynBioCellFreeTxTl;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioCellFreeTxTl) return globalThis.SynBioCellFreeTxTl;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 43 — Cell-free TX-TL expression. Local audit of S30 / myTXTL /
     PURE / wheat germ / RRL / HeLa reactions: RecBCD protection of
     linear DNA, flank length, polymerase–promoter compatibility,
     circular T7 terminators, resource load, batch vs dialysis, temperature
     and disulfide redox. Opens only on a tx_tl, txtl, cell_free or
     cellfree block. No ODE kinetics, no extract-lot model.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagCellFreeTxTl(code) {
    const core = cellFreeTxTlCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented tx_tl block must stay silent.
    if (!core || !core.hasDeclaredTxTl(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-TXTL: ${error.message}`,
        source: 'CellFreeTxTl',
        code: 'I-TXTL',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'CellFreeTxTl',
      code: item.code,
    }));
  }

  function inteinSplicingCore() {
    if (typeof require === 'function') {
      try { return require('./intein-splicing-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioInteinSplicing !== 'undefined') return SynBioInteinSplicing;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioInteinSplicing) return globalThis.SynBioInteinSplicing;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 44 — Intein splicing and self-cleavage. Local audit of a
     fixed table of inteins (Mxe GyrA, Ssp DnaB, Npu DnaE, Ssp DnaE,
     Mtu RecA): junction residues, declared inducers, split fragments,
     thiol redox and absurd temperature. Opens only on an intein,
     intein_splicing, self_cleavage or split_intein block. Not rule 41
     (exogenous proteases). No 3D structure, no kinetics.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagInteinSplicing(code) {
    const core = inteinSplicingCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented intein block must stay silent.
    if (!core || !core.hasDeclaredIntein(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-INT: ${error.message}`,
        source: 'InteinSplicing',
        code: 'I-INT',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'InteinSplicing',
      code: item.code,
    }));
  }

  function transcriptFidelityCore() {
    if (typeof require === 'function') {
      try { return require('./transcript-fidelity-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioTranscriptFidelity !== 'undefined') return SynBioTranscriptFidelity;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioTranscriptFidelity) return globalThis.SynBioTranscriptFidelity;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 45 — Transcript fidelity. Local audit of eukaryotic nuclear
     pre-mRNA processing: paired cryptic splice sites, premature
     polyadenylation, 5'UTR uORFs and Kozak context of the main ATG.
     Opens on transcript_fidelity, mrna_fidelity or eukaryotic_cassette,
     on a eukaryotic host plus a cassette, or on a prokaryotic host
     that declares a spliceosomal intron. Not rule 38 (IVT mRNA) and
     not rule 44 (intein splicing). No MaxEntScan, no SpliceAI.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagTranscriptFidelity(code) {
    const core = transcriptFidelityCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented transcript_fidelity block must stay silent.
    if (!core || !core.hasDeclaredTranscriptFidelity(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-RNA: ${error.message}`,
        source: 'TranscriptFidelity',
        code: 'I-RNA',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'TranscriptFidelity',
      code: item.code,
    }));
  }

  function nGlycanSequonCore() {
    if (typeof require === 'function') {
      try { return require('./n-glycan-sequon-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioNGlycanSequon !== 'undefined') return SynBioNGlycanSequon;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioNGlycanSequon) return globalThis.SynBioNGlycanSequon;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 46 — N-glycan sequon. Local audit of Asn-X-Ser/Thr sites in
     recombinant proteins. Opens only on a glycosylation, n_glycan,
     sequon or nglycosylation block. Not rule 36 (signal peptide) and
     not rule 45 (transcript fidelity). No occupancy, glycan type or
     3D accessibility. No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagNGlycanSequon(code) {
    const core = nGlycanSequonCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented glycosylation block must stay silent.
    if (!core || !core.hasDeclaredNGlycan(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-NGLY: ${error.message}`,
        source: 'NGlycanSequon',
        code: 'I-NGLY',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'NGlycanSequon',
      code: item.code,
    }));
  }

  function toeholdSwitchCore() {
    if (typeof require === 'function') {
      try { return require('./toehold-switch-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioToeholdSwitch !== 'undefined') return SynBioToeholdSwitch;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioToeholdSwitch) return globalThis.SynBioToeholdSwitch;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 47 — Toehold switch. Local audit of Green 2014 riboregulators.
     Opens only on a toehold, toehold_switch, toehold_sensor or
     riboregulator_toehold block. Not rule 29 (RbsSpacing), not rule 19
     (terminators), and not the riboswitch analysis of
     rna-structure-engine.js. No free energy and no ON/OFF prediction.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagToeholdSwitch(code) {
    const core = toeholdSwitchCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented toehold block must stay silent.
    if (!core || !core.hasDeclaredToehold(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-TOE: ${error.message}`,
        source: 'ToeholdSwitch',
        code: 'I-TOE',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'ToeholdSwitch',
      code: item.code,
    }));
  }

  function recombinaseCircuitCore() {
    if (typeof require === 'function') {
      try { return require('./recombinase-circuit-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioRecombinaseCircuit !== 'undefined') return SynBioRecombinaseCircuit;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioRecombinaseCircuit) return globalThis.SynBioRecombinaseCircuit;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 48 — Recombinase circuit. Local audit of site-specific
     recombinases, serine integrases and landing pads: CDN algebra,
     strand versus intent, RDF, geometry, lox/FRT variants and the
     recombinant scar. Opens only on a recombinase, integrase,
     landing_pad, rmce or site_recombination block. Not rule 28
     (Golden Gate) and not rule 35 (homology arms). No sequence
     is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagRecombinaseCircuit(code) {
    const core = recombinaseCircuitCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented recombinase block must stay silent.
    if (!core || !core.hasDeclaredRecombinase(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-REC: ${error.message}`,
        source: 'RecombinaseCircuit',
        code: 'I-REC',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'RecombinaseCircuit',
      code: item.code,
    }));
  }

  function hammerheadRibozymeCore() {
    if (typeof require === 'function') {
      try { return require('./hammerhead-ribozyme-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioHammerheadRibozyme !== 'undefined') return SynBioHammerheadRibozyme;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioHammerheadRibozyme) return globalThis.SynBioHammerheadRibozyme;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 49 — Hammerhead ribozyme. Local audit of the catalytic core
     and the cleavage triplet. Opens only on a hammerhead,
     hammerhead_ribozyme, ribozyme_hammerhead or hhr block. Not rule 47
     (ToeholdSwitch), not rule 19 (terminators), and not the folding of
     rna-structure-engine.js. No free energy and no cleavage rate.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagHammerheadRibozyme(code) {
    const core = hammerheadRibozymeCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented hammerhead block must stay silent.
    if (!core || !core.hasDeclaredHammerhead(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-HHR: ${error.message}`,
        source: 'HammerheadRibozyme',
        code: 'I-HHR',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'HammerheadRibozyme',
      code: item.code,
    }));
  }

  function primeEditingPegRnaCore() {
    if (typeof require === 'function') {
      try { return require('./prime-editing-pegrna-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioPrimeEditingPegRna !== 'undefined') return SynBioPrimeEditingPegRna;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioPrimeEditingPegRna) return globalThis.SynBioPrimeEditingPegRna;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 50 — Prime-editing pegRNA. Local audit of the PBS, the RTT,
     the encoded edit and, when declared, the PE3 nicking guide.
     Opens only on a pegrna, prime_editing, prime_edit or pegRNA
     block. Not rule 30 (CrisprGuide spacer geometry). No efficiency
     calculation and no genomic off-target prediction.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagPrimeEditingPegRna(code) {
    const core = primeEditingPegRnaCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented pegRNA block must stay silent.
    if (!core || !core.hasDeclaredPegRna(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-PEG: ${error.message}`,
        source: 'PrimeEditingPegRna',
        code: 'I-PEG',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'PrimeEditingPegRna',
      code: item.code,
    }));
  }

  function baseEditorWindowCore() {
    if (typeof require === 'function') {
      try { return require('./base-editor-window-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioBaseEditorWindow !== 'undefined') return SynBioBaseEditorWindow;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioBaseEditorWindow) return globalThis.SynBioBaseEditorWindow;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 51 — Base-editor window. Local audit of the editing window
     of a declared CBE or ABE. Opens only on a base_editor,
     base_editing, cbe or abe block. Not rule 30 (CrisprGuide spacer
     geometry) and not rule 50 (PrimeEditingPegRna). No efficiency
     calculation and no genomic off-target prediction.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagBaseEditorWindow(code) {
    const core = baseEditorWindowCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented base-editor block must stay silent.
    if (!core || !core.hasDeclaredBaseEditor(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-BE: ${error.message}`,
        source: 'BaseEditorWindow',
        code: 'I-BE',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'BaseEditorWindow',
      code: item.code,
    }));
  }

  function riboswitchAuditCore() {
    if (typeof require === 'function') {
      try { return require('./riboswitch-audit-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioRiboswitchAudit !== 'undefined') return SynBioRiboswitchAudit;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioRiboswitchAudit) return globalThis.SynBioRiboswitchAudit;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 52 — Riboswitch audit. Local declaration audit of a
     riboswitch block. Opens only on a riboswitch block with real
     content. Not rule 47 and not the folding of
     rna-structure-engine.js. Does not predict ON/OFF, does not
     calculate Kd, and does not fold.
     ───────────────────────────────────────────────────────────────────── */
  function diagRiboswitchAudit(code) {
    const core = riboswitchAuditCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented riboswitch block must stay silent.
    if (!core || !core.hasDeclaredRiboswitch(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-RS: ${error.message}`,
        source: 'RiboswitchAudit',
        code: 'I-RS',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'RiboswitchAudit',
      code: item.code,
    }));
  }

  function geneticCodeExpansionCore() {
    if (typeof require === 'function') {
      try { return require('./genetic-code-expansion-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioGeneticCodeExpansion !== 'undefined') return SynBioGeneticCodeExpansion;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioGeneticCodeExpansion) return globalThis.SynBioGeneticCodeExpansion;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 53 — Genetic code expansion. Local declaration audit of an
     amber-suppression or ncAA-incorporation block. Opens only on a
     genetic_code_expansion, amber_suppression or ncaa_incorporation
     block with real content. Short aliases gce and ncaa do not open
     it. Does not generate sequences, does not design aaRS/tRNA pairs,
     and does not predict incorporation efficiency.
     ───────────────────────────────────────────────────────────────────── */
  function diagGeneticCodeExpansion(code) {
    const core = geneticCodeExpansionCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented genetic_code_expansion block must stay silent.
    if (!core || !core.hasDeclaredGeneticCodeExpansion(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-GCE: ${error.message}`,
        source: 'GeneticCodeExpansion',
        code: 'I-GCE',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'GeneticCodeExpansion',
      code: item.code,
    }));
  }

  function quorumSensingCore() {
    if (typeof require === 'function') {
      try { return require('./quorum-sensing-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioQuorumSensing !== 'undefined') return SynBioQuorumSensing;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioQuorumSensing) return globalThis.SynBioQuorumSensing;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 54 — Quorum sensing. Local declaration audit of a synthase,
     signal, receptor and promoter channel. Opens only on a
     quorum_sensing, cell_signaling, cell_communication or qs block
     with real content. Does not predict concentrations or half-lives.
     ───────────────────────────────────────────────────────────────────── */
  function diagQuorumSensing(code) {
    const core = quorumSensingCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented quorum_sensing block must stay silent.
    if (!core || !core.hasDeclaredQuorumSensing(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-QS: ${error.message}`,
        source: 'QuorumSensing',
        code: 'I-QS',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'QuorumSensing',
      code: item.code,
    }));
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 55 — Coverage of the other sources. Reports what was not
     checked. It does not rewrite those rules and it is not a clearance.
     ───────────────────────────────────────────────────────────────────── */
  function diagCoverage(code) {
    const core = coverageCore();
    if (!core || typeof core.evaluate !== 'function') return [];
    let report = null;
    try {
      report = core.evaluate(code, { organismClass: ORGANISM_CLASS, promoterCompat: PROMOTER_COMPAT });
    } catch (_) {
      return [];
    }
    if (!report) return [];
    const markers = [];
    if (report.warn) {
      markers.push({
        severity: 'warning',
        startLine: 1,
        endLine: 1,
        message: report.warning,
        source: 'DiagCoverage',
        code: 'W-COV',
      });
    }
    markers.push({
      severity: 'info',
      startLine: 1,
      endLine: 1,
      message: report.info,
      source: 'DiagCoverage',
      code: 'I-COV',
    });
    return markers;
  }

  function nutritionCore() {
    if (typeof require === 'function') {
      try { return require('./chassis-nutrition-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof ChassisNutritionCore !== 'undefined') return ChassisNutritionCore;
    if (typeof globalThis !== 'undefined' && globalThis.ChassisNutritionCore) return globalThis.ChassisNutritionCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 25 — Chassis nutrition. Cited auxotrophies against the medium,
     the supplements, and a complementing marker. Not sequence geometry
     and not a coverage score. Silent unless strain, genotype, medium,
     supplement, or selection is written. No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagNutrition(code) {
    const core = nutritionCore();
    const text = String(code || '');
    if (!core || !/^\s*(strain|genotype|medium|growth_medium|supplements?|nutrition|select|selection)\b/im.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-NUT: ${error.message}`,
        source: 'ChassisNutrition',
        code: 'I-NUT',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'ChassisNutrition',
      code: item.code,
    }));
  }

  function reagentCore() {
    if (typeof require === 'function') {
      try { return require('./reagent-stability-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof ReagentStabilityCore !== 'undefined') return ReagentStabilityCore;
    if (typeof globalThis !== 'undefined' && globalThis.ReagentStabilityCore) return globalThis.ReagentStabilityCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 26 — Reagent stability and custody. Lot, storage, freeze-thaw,
     solvent, and the working concentration. Silent unless a reagents
     block is opened. Not a bench quantity check and not sequence geometry.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagReagent(code) {
    const core = reagentCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `reagents` and `{` is whitespace there; the raw
    // text would hide the brace and the rule would stay silent.
    if (!core || !/^\s*reagents\s*\{/m.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-STAB: ${error.message}`,
        source: 'ReagentStability',
        code: 'I-STAB',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'ReagentStability',
      code: item.code,
    }));
  }

  function clockCore() {
    if (typeof require === 'function') {
      try { return require('./protocol-clock-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof ProtocolClockCore !== 'undefined') return ProtocolClockCore;
    if (typeof globalThis !== 'undefined' && globalThis.ProtocolClockCore) return globalThis.ProtocolClockCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 27 — Protocol clock. Critical windows, safe stops, the
     overnight growth window, a cleanup the protocol itself declared,
     and the critical path. Silent unless a protocol block is opened.
     Not a bench quantity check and not tube custody. No sequence is
     rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagClock(code) {
    const core = clockCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `protocol` and `{` is whitespace there; the raw
    // text would hide the brace and the rule would stay silent.
    if (!core || !/^\s*protocol(?:\s+[A-Za-z_][\w]*)?\s*\{/m.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-CLOCK-ENGINE: ${error.message}`,
        source: 'ProtocolClock',
        code: 'I-CLOCK-ENGINE',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'ProtocolClock',
      code: item.code,
    }));
  }

  function overhangCore() {
    if (typeof require === 'function') {
      try { return require('./golden-gate-fidelity-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof GoldenGateFidelityCore !== 'undefined') return GoldenGateFidelityCore;
    if (typeof globalThis !== 'undefined' && globalThis.GoldenGateFidelityCore) return globalThis.GoldenGateFidelityCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 28 — Golden Gate / Type IIS 4 nt overhang ligation fidelity.
     Repeated overhangs, a self-complementary palindrome, and overhangs
     Potapov et al. 2018 name as mismatch-prone or slow. Silent unless a
     golden_gate block is opened. Not assembly-screening and not Gibson Tm.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagOverhang(code) {
    const core = overhangCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `golden_gate` and `{` is whitespace there; the raw
    // text would hide the brace and the rule would stay silent.
    if (!core || !/^\s*golden_gate(?:\s+[A-Za-z_][\w]*)?\s*\{/m.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-OH-ENGINE: ${error.message}`,
        source: 'OverhangFidelity',
        code: 'I-OH-ENGINE',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'OverhangFidelity',
      code: item.code,
    }));
  }

  function rbsCore() {
    if (typeof require === 'function') {
      try { return require('./rbs-spacing-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof RbsSpacingCore !== 'undefined') return RbsSpacingCore;
    if (typeof globalThis !== 'undefined' && globalThis.RbsSpacingCore) return globalThis.RbsSpacingCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 29 — RBS / Shine-Dalgarno geometry. Aligned spacing from the
     core to the start codon of a sequence inside an rbs block. A missing
     host, or a host that is not E. coli, stays informational. Yeast,
     mammalian, and plant hosts stay silent. No sequence, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagRbs(code) {
    const core = rbsCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `rbs` and `{` is whitespace there; the raw
    // text would hide the brace and the rule would stay silent.
    if (!core || !/^\s*rbs(?:\s+[A-Za-z_][\w]*)?(?:\s*\([^)]*\))?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-RBS: ${error.message}`,
        source: 'RbsSpacing',
        code: 'I-RBS',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'RbsSpacing',
      code: item.code,
    }));
  }

  function crisprCore() {
    if (typeof require === 'function') {
      try { return require('./crispr-guide-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioCrisprGuide !== 'undefined') return SynBioCrisprGuide;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioCrisprGuide) return globalThis.SynBioCrisprGuide;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 30 — CRISPR guide geometry. Spacer length, a PAM glued to the
     spacer, Pol III TTTT, GC, an internal stem, and SpCas9 scaffold
     complementarity inside an sgrna, grna, or crispr block. A declared
     target is checked only against DNA in the same file. Genomic
     off-targets and ML scores are not computed. No spacer, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagCrispr(code) {
    const core = crisprCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `sgrna` / `grna` / `crispr` and `{` is whitespace
    // there; the raw text would hide the brace and the rule would stay silent.
    if (!core || !/^\s*(?:sgrna|grna|crispr)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-CRISPR: ${error.message}`,
        source: 'CrisprGuide',
        code: 'I-CRISPR',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'CrisprGuide',
      code: item.code,
    }));
  }

  function fusionCore() {
    if (typeof require === 'function') {
      try { return require('./fusion-frame-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioFusionFrame !== 'undefined') return SynBioFusionFrame;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioFusionFrame) return globalThis.SynBioFusionFrame;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 31 — Fusion-protein frame. Reading frame between segments,
     internal stops, linker length, composition and exact DNA repeats,
     and 2A peptides in an explicit bacterial host. Inside a fusion
     block only. It does not predict folding, solubility, or activity.
     No segment, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagFusion(code) {
    const core = fusionCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `fusion` and `{` is whitespace there; the raw
    // text would hide the brace and the rule would stay silent.
    if (!core || !/^\s*fusion(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-FUS: ${error.message}`,
        source: 'FusionFrame',
        code: 'I-FUS',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'FusionFrame',
      code: item.code,
    }));
  }

  function primerCore() {
    if (typeof require === 'function') {
      try { return require('./primer-pair-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioPrimerPair !== 'undefined') return SynBioPrimerPair;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioPrimerPair) return globalThis.SynBioPrimerPair;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 32 — PCR primer pair. Nearest-neighbor Tm (SantaLucia 1998,
     50 mM Na+, 250 nM), ΔTm, GC, 3' end, 3' dimers, hairpins, and
     exact binding against a declared template. Inside a pcr or
     primers block only. Proprietary buffers and genome-wide
     off-targets are not computed. No primer, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagPrimer(code) {
    const core = primerCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `pcr` / `primers` and `{` is whitespace there; the
    // raw text would hide the brace and the rule would stay silent.
    if (!core || !/^\s*(?:pcr|primers)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-PCR: ${error.message}`,
        source: 'PrimerPair',
        code: 'I-PCR',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'PrimerPair',
      code: item.code,
    }));
  }

  function degenerateCore() {
    if (typeof require === 'function') {
      try { return require('./degenerate-codon-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioDegenerateCodon !== 'undefined') return SynBioDegenerateCodon;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioDegenerateCodon) return globalThis.SynBioDegenerateCodon;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 33 — Degenerate codon / site saturation. Exact amino-acid
     distribution, internal stops, redundancy bias, overlapping
     triplets in a codon mixture, N_95 (Patrick 2003) and the
     combinatorial screen budget. Inside a mutagenesis, saturation,
     or degenerate block only. Equimolar IUPAC bases; no synthesizer
     bias and no stability or function prediction. No site, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagDegenerate(code) {
    const core = degenerateCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `mutagenesis` / `saturation` / `degenerate` and `{`
    // is whitespace there; the raw text would hide the brace and the rule
    // would stay silent.
    if (!core || !/^\s*(?:mutagenesis|saturation|degenerate)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-DEGEN: ${error.message}`,
        source: 'DegenerateCodon',
        code: 'I-DEGEN',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'DegenerateCodon',
      code: item.code,
    }));
  }

  function synthFeasCore() {
    if (typeof require === 'function') {
      try { return require('./synthesis-feasibility-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioSynthesisFeasibility !== 'undefined') return SynBioSynthesisFeasibility;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioSynthesisFeasibility) return globalThis.SynBioSynthesisFeasibility;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 34 — Synthesis feasibility. Local manufacturability of DNA
     written inside a synthesis, gblock, or gene_synthesis block:
     sliding-window GC, homopolymers, exact and tandem repeats, a
     declared hairpin ΔG heuristic, window entropy and dinucleotide
     bias. Rounded values are compared with the limits. No vendor
     rule sheet. No sequence, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagSynthFeas(code) {
    const core = synthFeasCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `synthesis` / `gblock` / `gene_synthesis` and `{`
    // is whitespace there; the raw text would hide the brace and the rule
    // would stay silent.
    if (!core || !/^\s*(?:synthesis|gblock|gene_synthesis)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-SYNTH: ${error.message}`,
        source: 'SynthesisFeasibility',
        code: 'I-SYNTH',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'SynthesisFeasibility',
      code: item.code,
    }));
  }

  function homologyArmCore() {
    if (typeof require === 'function') {
      try { return require('./homology-arm-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioHomologyArm !== 'undefined') return SynBioHomologyArm;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioHomologyArm) return globalThis.SynBioHomologyArm;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 35 — Homology arms. Local audit of homology arms written
     inside a homology, hdr, knockin, or recombineering block:
     host-dependent length, left/right asymmetry, GC, homopolymers,
     junction and inter-arm microhomology, invalid letters, and a
     declared donor. Catalog references are resolved first. Rounded
     values are compared with the limits. No genome alignment. No
     arm, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagHomologyArm(code) {
    const core = homologyArmCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `homology` / `hdr` / `knockin` / `recombineering`
    // and `{` is whitespace there; the raw text would hide the brace and
    // the rule would stay silent.
    if (!core || !/^\s*(?:homology|hdr|knockin|recombineering)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-HDR: ${error.message}`,
        source: 'HomologyArm',
        code: 'I-HDR',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'HomologyArm',
      code: item.code,
    }));
  }

  function signalPeptideCore() {
    if (typeof require === 'function') {
      try { return require('./signal-peptide-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioSignalPeptide !== 'undefined') return SynBioSignalPeptide;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioSignalPeptide) return globalThis.SynBioSignalPeptide;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 36 — Signal peptide / secretion. Local audit of signal
     peptides written inside a secretion, signal, signal_peptide, or
     export block: Sec n/h/c architecture, h-region hydrophobicity,
     von Heijne (−3,−1) cleavage, Tat twin-arginine motif, construct
     coherence and host fit. Catalog references are resolved first.
     Rounded values are compared with the limits. Not a neural
     network. No peptide, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagSignalPeptide(code) {
    const core = signalPeptideCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `secretion` / `signal` / `signal_peptide` / `export`
    // and `{` is whitespace there; the raw text would hide the brace and
    // the rule would stay silent.
    if (!core || !/^\s*(?:secretion|signal_peptide|signal|export)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-SEC: ${error.message}`,
        source: 'SignalPeptide',
        code: 'I-SEC',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'SignalPeptide',
      code: item.code,
    }));
  }

  function restrictionDigestCore() {
    if (typeof require === 'function') {
      try { return require('./restriction-digest-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioRestrictionDigest !== 'undefined') return SynBioRestrictionDigest;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioRestrictionDigest) return globalThis.SynBioRestrictionDigest;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 37 — Classic restriction digest cloning. Local audit of
     enzymes and insert written inside a digest, restriction,
     restriction_digest, or cloning_digest block: internal sites,
     directionality, isocaudomer scars, end compatibility, unknown
     enzymes, and Dam/Dcm context. Catalog references are resolved
     first. Not a REBASE query. No insert, no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagRestrictionDigest(code) {
    const core = restrictionDigestCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `digest` / `restriction` / `restriction_digest` /
    // `cloning_digest` and `{` is whitespace there; the raw text would hide
    // the brace and the rule would stay silent.
    if (!core || !/^\s*(?:digest|restriction_digest|cloning_digest|restriction)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-DIGEST: ${error.message}`,
        source: 'RestrictionDigest',
        code: 'I-DIGEST',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'RestrictionDigest',
      code: item.code,
    }));
  }

  function ivtMrnaCore() {
    if (typeof require === 'function') {
      try { return require('./ivt-mrna-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioIvtMrna !== 'undefined') return SynBioIvtMrna;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioIvtMrna) return globalThis.SynBioIvtMrna;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 38 — IVT mRNA constructs. Local audit of promoter and +1,
     5'UTR, Kozak context, ORF frame, cryptic polyadenylation, poly(A)
     length, run-off linearization and modified uridine, written inside
     an mrna, ivt, in_vitro_transcription, or transcript block. Catalog
     references are resolved first. No real RNA folding. No sequence,
     no marker.
     ───────────────────────────────────────────────────────────────────── */
  function diagIvtMrna(code) {
    const core = ivtMrnaCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A // or
    // slash-star between `mrna` / `ivt` / `in_vitro_transcription` /
    // `transcript` and `{` is whitespace there; the raw text would hide
    // the brace and the rule would stay silent.
    if (!core || !/^\s*(?:in_vitro_transcription|transcript|mrna|ivt)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-MRNA: ${error.message}`,
        source: 'IvtMrna',
        code: 'I-MRNA',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'IvtMrna',
      code: item.code,
    }));
  }

  function reporterOpticsCore() {
    if (typeof require === 'function') {
      try { return require('./reporter-optics-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioReporterOptics !== 'undefined') return SynBioReporterOptics;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioReporterOptics) return globalThis.SynBioReporterOptics;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 39 — Fluorescent reporter optical panel. Local audit of
     spectral overlap, filter windows, medium and chassis
     autofluorescence, parasitic FRET, ratiometric brightness,
     biliverdin cofactors, oxygen and oligomeric state. Opens on an
     optics, fluorescence_panel or panel block, or on two coexpressed
     known fluorescent reporters. Curated table, not a measured
     spectrum. No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagReporterOptics(code) {
    const core = reporterOpticsCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented optics block, or a reporter named only in a comment,
    // must stay silent.
    if (!core || !core.hasDeclaredOptics(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-OPT: ${error.message}`,
        source: 'ReporterOptics',
        code: 'I-OPT',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'ReporterOptics',
      code: item.code,
    }));
  }

  function disulfideRedoxCore() {
    if (typeof require === 'function') {
      try { return require('./disulfide-redox-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioDisulfideRedox !== 'undefined') return SynBioDisulfideRedox;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioDisulfideRedox) return globalThis.SynBioDisulfideRedox;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 40 — Disulfide bonds, redox state and cysteines. Local audit of
     compartment and strain compatibility, odd or unpaired cysteines,
     declared pairs, isomerase need, and cysteines in linkers or beside
     cleavage sites. Opens only on a disulfide, redox, cysteine or
     oxidative_folding block. No 3D structure, no redox potential.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagDisulfideRedox(code) {
    const core = disulfideRedoxCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented disulfide block must stay silent.
    if (!core || !core.hasDeclaredDisulfide(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-SS: ${error.message}`,
        source: 'DisulfideRedox',
        code: 'I-SS',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'DisulfideRedox',
      code: item.code,
    }));
  }

  function nDegronCore() {
    if (typeof require === 'function') {
      try { return require('./n-degron-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioNDegron !== 'undefined') return SynBioNDegron;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioNDegron) return globalThis.SynBioNDegron;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 41 — Proteolytic cleavage of purification tags and N-degron
     stability of the neo-N-terminus. Local audit of a fixed table of
     seven laboratory proteases, cryptic internal sites, P1' fitness,
     host N-end rule, buffer incompatibilities and spacer length.
     Opens only on a cleavage, protease, tag_removal or ndegron block.
     No 3D accessibility, no proteolysis kinetics. No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagNDegron(code) {
    const core = nDegronCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented cleavage block must stay silent.
    if (!core || !core.hasDeclaredNdegron(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-NDEG: ${error.message}`,
        source: 'NDegron',
        code: 'I-NDEG',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'NDegron',
      code: item.code,
    }));
  }

  function viralPackCore() {
    if (typeof require === 'function') {
      try { return require('./viral-packaging-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof SynBioViralPack !== 'undefined') return SynBioViralPack;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioViralPack) return globalThis.SynBioViralPack;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 42 — Viral vector packaging capacity and cis-element integrity.
     Local audit of ssAAV, scAAV, lentivirus and retrovirus cassettes:
     size limits, internal polyadenylation, cryptic splice donors, direct
     repeats, cloning strain/temperature and essential cis elements.
     Opens only on a viral, viral_vector, aav, scaav, lentivirus or
     retrovirus block. No titer prediction, no 3D capsid model.
     No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagViralPack(code) {
    const core = viralPackCore();
    const text = String(code || '');
    // Same uncommented text as diagnostic-coverage visibleSource. A
    // commented viral block must stay silent.
    if (!core || !core.hasDeclaredViral(visibleSource(text))) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-VIR: ${error.message}`,
        source: 'ViralPack',
        code: 'I-VIR',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'ViralPack',
      code: item.code,
    }));
  }

  function readoutCore() {
    if (typeof require === 'function') {
      try { return require('./reporter-readout-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof ReporterReadoutCore !== 'undefined') return ReporterReadoutCore;
    if (typeof globalThis !== 'undefined' && globalThis.ReporterReadoutCore) return globalThis.ReporterReadoutCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 23 — Reporter readout clock. Maturation cohort versus the assay
     minute, and the steady-state fluorescent fraction under dilution.
     Silent unless a readout block is opened. No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagReadout(code) {
    const core = readoutCore();
    const text = String(code || '');
    if (!core || !/^\s*readout\b/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-READ: ${error.message}`,
        source: 'ReporterReadout',
        code: 'I-READ',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'ReporterReadout',
      code: item.code,
    }));
  }

  function inductCore() {
    if (typeof require === 'function') {
      try { return require('./induction-logic-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof InductionLogicCore !== 'undefined') return InductionLogicCore;
    if (typeof globalThis !== 'undefined' && globalThis.InductionLogicCore) return globalThis.InductionLogicCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 22 — Induction state. Host genotype, carbon source, and inducer
     against the declared promoters. Silent unless that context is written
     or a T7 promoter has a declared host. No sequence is rewritten.
     ───────────────────────────────────────────────────────────────────── */
  function diagInduct(code) {
    const core = inductCore();
    const text = String(code || '');
    if (!core || !/promoter|\binduction\b|\binducer\b|\bstrain\b|growth_medium|\bgenotype\b|\bpT7\b|\bpLac\b|\bpBAD\b|\bpTet\b|\bpGAL/i.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'info',
        startLine: 1,
        endLine: 1,
        message: `I-IND: ${error.message}`,
        source: 'InductionLogic',
        code: 'I-IND',
      }];
    }
    if (!result) return [];
    return (result.diagnostics || []).map((item) => ({
      severity: item.severity,
      startLine: item.line || 1,
      endLine: item.line || 1,
      message: item.message,
      source: 'InductionLogic',
      code: item.code,
    }));
  }

  function plateCore() {
    if (typeof require === 'function') {
      try { return require('./plate-doe-audit-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof PlateDOEAuditCore !== 'undefined') return PlateDOEAuditCore;
    if (typeof globalThis !== 'undefined' && globalThis.PlateDOEAuditCore) return globalThis.PlateDOEAuditCore;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 12 — Plate DOE audit. Alias, measured power, and a swap diff.
     Skipped unless the source declares a doe block.
     ───────────────────────────────────────────────────────────────────── */
  function diagPlate(code) {
    const core = plateCore();
    const text = String(code || '');
    if (!core || !/^\s*doe\s*\{/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'error',
        startLine: 1,
        endLine: 1,
        message: `E-DOE: ${error.message}`,
        source: 'PlateDOE',
        code: 'E-DOE',
      }];
    }
    if (!result) return [];
    const doeLine = text.split(/\n/).findIndex((line) => /^\s*doe\s*\{/.test(line));
    const line = doeLine >= 0 ? doeLine + 1 : 1;
    const markers = result.diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || line,
      endLine: item.line || line,
      message: item.message,
      source: 'PlateDOE',
      code: item.code,
    }));
    if (result.summary) {
      markers.push({
        severity: 'info',
        startLine: line,
        endLine: line,
        message: result.summary,
        source: 'PlateDOE',
        code: 'DOE',
      });
    }
    return markers;
  }

  function orderCore() {
    if (typeof require === 'function') {
      try { return require('./fragment-order-sheet-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof FragmentOrderSheet !== 'undefined') return FragmentOrderSheet;
    if (typeof globalThis !== 'undefined' && globalThis.FragmentOrderSheet) return globalThis.FragmentOrderSheet;
    return null;
  }

  function fragScreenCore() {
    if (typeof require === 'function') {
      try { return require('./fragment-biosafety-screen-core'); } catch (_) { /* classic browser script */ }
    }
    if (typeof FragmentBiosafetyScreen !== 'undefined') return FragmentBiosafetyScreen;
    if (typeof globalThis !== 'undefined' && globalThis.FragmentBiosafetyScreen) return globalThis.FragmentBiosafetyScreen;
    return null;
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 13 — Per-fragment biosafety screen. One result per fragment.
     A fragment that contains a regulated signature does not pass.
     ───────────────────────────────────────────────────────────────────── */
  function diagFragScreen(code) {
    const core = fragScreenCore();
    const text = String(code || '');
    if (!core || !/^\s*synthesis\s*\{/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'error',
        startLine: 1,
        endLine: 1,
        message: `E-FSCR-ENGINE: ${error.message}`,
        source: 'FragScreen',
        code: 'E-FSCR-ENGINE',
      }];
    }
    if (!result) return [];
    const synthesisLine = text.split(/\n/).findIndex((line) => /^\s*synthesis\s*\{/.test(line));
    const line = synthesisLine >= 0 ? synthesisLine + 1 : 1;
    return result.diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || line,
      endLine: item.line || line,
      message: item.message,
      source: 'FragScreen',
      code: item.code,
    }));
  }

  /* ─────────────────────────────────────────────────────────────────────
     RULE 11 — Fragment order sheet. One row per synthesis fragment.
     An SBOL export withheld by E-REPRO makes the sheet not valid.
     ───────────────────────────────────────────────────────────────────── */
  function diagOrder(code) {
    const core = orderCore();
    const text = String(code || '');
    if (!core || !/^\s*synthesis\s*\{/m.test(text)) return [];
    let result = null;
    try {
      result = core.evaluateSource(text);
    } catch (error) {
      return [{
        severity: 'error',
        startLine: 1,
        endLine: 1,
        message: `E-ORD-PARTITION: ${error.message}`,
        source: 'FragmentOrder',
        code: 'E-ORD-PARTITION',
      }];
    }
    if (!result) return [];
    const synthesisLine = text.split(/\n/).findIndex((line) => /^\s*synthesis\s*\{/.test(line));
    const line = synthesisLine >= 0 ? synthesisLine + 1 : 1;
    return result.diagnostics.map((item) => ({
      severity: item.severity,
      startLine: item.line || line,
      endLine: item.line || line,
      message: item.message,
      source: 'FragmentOrder',
      code: item.code,
    }));
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §8 — MASTER DIAGNOSTIC RUNNER
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Run the diagnostic rules on the given code.
   * @param {string} code — Full BioScript source from the editor
   * @returns {Array} Array of marker objects: { severity, startLine, endLine, message, source, code }
   *   severity: 'error' | 'warning' | 'info'
   */
  function runDiagnostics(code) {
    if (!code || typeof code !== 'string' || code.trim().length < 10) return [];

    const blocks = parseBlocks(code);
    const markers = [];

    // Rule 1: GC% for synthesis
    markers.push(...diagGCContent(blocks));

    // Rule 2: Repeats (homopolymer, direct, inverted)
    markers.push(...diagRepeats(blocks));

    // Rule 3: Gibson Assembly overlap Tm
    markers.push(...diagGibsonOverlaps(blocks));

    // Rule 4: Plasmid size limits
    markers.push(...diagPlasmidSize(blocks));

    // Rule 5: Promoter-organism incompatibility
    markers.push(...diagPromoterCompat(blocks));

    // Rule 6: Context passport. Skipped unless the source declares one.
    markers.push(...diagContextPassport(blocks, code));

    // Rule 7: Bench feasibility. Skipped unless the source declares a bench.
    markers.push(...diagBench(code));

    // Rule 8: Design lock. Skipped unless the source carries a synbio.lock.
    markers.push(...diagRepro(code));

    // Rule 9: Assembly screening. Skipped unless the source declares an assembly.
    markers.push(...diagScreen(code));

    // Rule 10: Synthesis partition. Skipped unless the source declares synthesis.
    markers.push(...diagPartition(code));

    // Rule 11: Fragment order sheet. Skipped unless the source declares synthesis.
    markers.push(...diagOrder(code));

    // Rule 13: Per-fragment biosafety screen. Skipped unless the source declares synthesis.
    markers.push(...diagFragScreen(code));

    // Rule 12: Plate DOE audit. Skipped unless the source declares a doe block.
    markers.push(...diagPlate(code));

    // Rule 14: Evolutionary generation budget. Skipped unless the source declares an evo block.
    markers.push(...diagEvo(code));

    // Rule 15: Codon harmonization. Skipped unless an origin organism is declared.
    markers.push(...diagHarmon(code));

    // Rule 16: Transcription interference between neighbouring units.
    markers.push(...diagTx(code));

    // Rule 17: Dam/Dcm methylation of restriction sites.
    markers.push(...diagMethyl(code));

    // Rule 18: σ70 spacer between the -35 and -10 hexamers.
    markers.push(...diagSigma(code));

    // Rule 19: intrinsic terminator hairpin and U-tract.
    markers.push(...diagTerm(code));

    // Rule 20: plasmid coexistence. Silent unless a replicon or marker is declared.
    markers.push(...diagCoex(code));

    // Rule 21: library sampling budget. Silent unless a library block is opened.
    markers.push(...diagLib(code));

    // Rule 22: induction state. Silent unless strain, medium, inducer, or T7 context is declared.
    markers.push(...diagInduct(code));

    // Rule 23: reporter readout clock. Silent unless a readout block is opened.
    markers.push(...diagReadout(code));

    // Rule 25: chassis nutrition. Silent unless strain, genotype, medium, or selection is written.
    markers.push(...diagNutrition(code));

    // Rule 26: reagent stability. Silent unless a reagents block is opened.
    markers.push(...diagReagent(code));

    // Rule 27: protocol clock. Silent unless a protocol block is opened.
    markers.push(...diagClock(code));

    // Rule 28: Golden Gate overhang fidelity. Silent unless a golden_gate block is opened.
    markers.push(...diagOverhang(code));

    // Rule 29: Shine-Dalgarno aligned spacing. Silent unless an rbs block is opened.
    markers.push(...diagRbs(code));

    // Rule 30: CRISPR guide geometry. Silent unless an sgrna, grna, or crispr block is opened.
    markers.push(...diagCrispr(code));

    // Rule 31: fusion-protein frame. Silent unless a fusion block is opened.
    markers.push(...diagFusion(code));

    // Rule 32: PCR primer pair. Silent unless a pcr or primers block is opened.
    markers.push(...diagPrimer(code));

    // Rule 33: degenerate codon / site saturation. Silent unless a mutagenesis, saturation, or degenerate block is opened.
    markers.push(...diagDegenerate(code));

    // Rule 34: synthesis feasibility. Silent unless a synthesis, gblock, or gene_synthesis block is opened.
    markers.push(...diagSynthFeas(code));

    // Rule 35: homology arms. Silent unless a homology, hdr, knockin, or recombineering block is opened.
    markers.push(...diagHomologyArm(code));

    // Rule 36: signal peptide / secretion. Silent unless a secretion, signal, signal_peptide, or export block is opened.
    markers.push(...diagSignalPeptide(code));

    // Rule 37: classic restriction digest. Silent unless a digest, restriction, restriction_digest, or cloning_digest block is opened.
    markers.push(...diagRestrictionDigest(code));

    // Rule 38: IVT mRNA. Silent unless an mrna, ivt, in_vitro_transcription, or transcript block is opened.
    markers.push(...diagIvtMrna(code));

    // Rule 39: fluorescent reporter optics. Silent unless an optics, fluorescence_panel, or panel block is opened, or two known fluorescent reporters are coexpressed.
    markers.push(...diagReporterOptics(code));

    // Rule 40: disulfide bonds, redox state and cysteines. Silent unless a disulfide, redox, cysteine, or oxidative_folding block is opened.
    markers.push(...diagDisulfideRedox(code));

    // Rule 41: proteolytic tag cleavage and N-degron stability. Silent unless a cleavage, protease, tag_removal, or ndegron block is opened.
    markers.push(...diagNDegron(code));

    // Rule 42: viral vector packaging capacity and cis-element integrity. Silent unless a viral, viral_vector, aav, scaav, lentivirus, or retrovirus block is opened.
    markers.push(...diagViralPack(code));

    // Rule 43: cell-free TX-TL expression. Silent unless a tx_tl, txtl, cell_free, or cellfree block is opened.
    markers.push(...diagCellFreeTxTl(code));

    // Rule 44: intein splicing and self-cleavage. Silent unless an intein, intein_splicing, self_cleavage, or split_intein block is opened.
    markers.push(...diagInteinSplicing(code));

    // Rule 45: eukaryotic nuclear transcript fidelity. Silent unless an explicit fidelity block, a eukaryotic host plus cassette, or a prokaryotic spliceosomal intron is declared.
    markers.push(...diagTranscriptFidelity(code));

    // Rule 46: N-glycan sequons. Silent unless a glycosylation, n_glycan, sequon, or nglycosylation block is opened.
    markers.push(...diagNGlycanSequon(code));

    // Rule 47: toehold switches. Silent unless a toehold, toehold_switch, toehold_sensor, or riboregulator_toehold block is opened.
    markers.push(...diagToeholdSwitch(code));

    // Rule 48: recombinase circuit. Silent unless a recombinase, integrase, landing_pad, rmce, or site_recombination block is opened.
    markers.push(...diagRecombinaseCircuit(code));

    // Rule 49: hammerhead ribozyme. Silent unless a hammerhead, hammerhead_ribozyme, ribozyme_hammerhead, or hhr block is opened.
    markers.push(...diagHammerheadRibozyme(code));

    // Rule 50: prime-editing pegRNA. Silent unless a pegrna, prime_editing, prime_edit, or pegRNA block is opened.
    markers.push(...diagPrimeEditingPegRna(code));

    // Rule 51: base-editor window. Silent unless a base_editor, base_editing, cbe, or abe block is opened.
    markers.push(...diagBaseEditorWindow(code));

    // Rule 52: riboswitch audit. Silent unless a riboswitch block is opened.
    markers.push(...diagRiboswitchAudit(code));

    // Rule 53: genetic code expansion. Silent unless a genetic_code_expansion, amber_suppression, or ncaa_incorporation block is opened.
    markers.push(...diagGeneticCodeExpansion(code));

    // Rule 54: quorum sensing. Silent unless a quorum_sensing, cell_signaling, cell_communication, or qs block is opened.
    markers.push(...diagQuorumSensing(code));

    // Rule 55: coverage of the rules above. Does not change their markers.
    markers.push(...diagCoverage(code));

    // Bonus: scan global inline sequences
    markers.push(...diagGlobalSequences(code));

    // De-duplicate (same line + same code)
    const seen = new Set();
    return markers.filter(m => {
      const key = `${m.startLine}:${m.code}:${m.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Convert our diagnostic markers to Monaco marker format.
   * @param {object} monaco — The window.monaco namespace
   * @param {Array} markers — From runDiagnostics()
   * @returns {Array} Monaco IMarkerData[]
   */
  function toMonacoMarkers(monaco, markers) {
    const severityMap = {
      'error':   monaco.MarkerSeverity.Error,
      'warning': monaco.MarkerSeverity.Warning,
      'info':    monaco.MarkerSeverity.Info,
    };
    return markers.map(m => ({
      severity: severityMap[m.severity] || monaco.MarkerSeverity.Warning,
      message: `[${m.source}] ${m.message}`,
      startLineNumber: m.startLine,
      startColumn: 1,
      endLineNumber: m.endLine,
      endColumn: 1000, // highlight full line
      source: m.source,
      code: m.code,
    }));
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §9 — PUBLIC API
     ═══════════════════════════════════════════════════════════════════════ */
  return {
    runDiagnostics,
    toMonacoMarkers,
    calcTm_NN,
    SYNTH_PROVIDERS,
    PROMOTER_COMPAT,
    ORGANISM_CLASS,
    TRANSFORM_LIMITS,
    parseBlocks,
    diagContextPassport,
    diagBench,
    diagRepro,
    diagScreen,
    diagPartition,
    diagOrder,
    diagPlate,
    diagFragScreen,
    diagEvo,
    diagHarmon,
    diagTx,
    diagMethyl,
    diagSigma,
    diagTerm,
    diagCoex,
    diagLib,
    diagInduct,
    diagReadout,
    diagNutrition,
    diagClock,
    diagOverhang,
    diagRbs,
    diagCrispr,
    diagFusion,
    diagPrimer,
    diagDegenerate,
    diagSynthFeas,
    diagHomologyArm,
    diagSignalPeptide,
    diagRestrictionDigest,
    diagIvtMrna,
    diagReporterOptics,
    diagDisulfideRedox,
    diagNDegron,
    diagViralPack,
    diagCellFreeTxTl,
    diagInteinSplicing,
    diagTranscriptFidelity,
    diagNGlycanSequon,
    diagToeholdSwitch,
    diagRecombinaseCircuit,
    diagCoverage,
  };

})();
if (typeof window !== 'undefined') window.BioDiagnostics = BioDiagnostics;
if (typeof module === 'object' && module.exports) module.exports = BioDiagnostics;
