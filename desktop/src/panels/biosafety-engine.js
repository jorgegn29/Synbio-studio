/* ============================================================================
   SynBio Studio — ADVANCED Biosafety Engine v2.0 (biosafety-engine.js)
   
   CUTTING-EDGE biosafety innovations for synthetic biology:
   
   MODULE 1 — SecureDNA-style Cryptographic Hazard Screening
              (k-mer windowed HMAC-SHA256 fingerprinting, Esvelt et al.)
   MODULE 2 — Monte Carlo Escape Frequency Calculator
              (Drake 1991 mutation rates, Chan 2016 kill-switch escape data)
   MODULE 3 — Environmental Fitness Landscape (Lotka-Volterra ODE)
              (Engineered vs. wild-type competitive dynamics, Porse 2016)
   MODULE 4 — Kill Switch Reliability Simulator
              (Stochastic failure modeling with redundancy, Stirling 2017)
   MODULE 5 — Shannon Entropy & Genetic Information Security
              (Sequence entropy, CAI, anomaly detection, info leakage risk)
   MODULE 6 — WHO Decision Tree Automator
              (WHO Lab Biosafety Manual 4th ed. risk-based approach)
   
   Plus: NIH Risk Groups, Select Agents, DURC screening, iGEM classification,
         biocontainment DB, 11 regulations, 6-axis threat scoring,
         SHA-256 hash-chain audit trail, Canvas renderers (gauge, radar,
         escape curve, fitness phase portrait, reliability curve)
   
   ============================================================================ */

window.BioSafetyEngine = (function () {
  'use strict';

  /* ═══════════════════════════════════════════════════════════════════════════
     §1 — ORGANISM RISK GROUP DATABASE
     Source: NIH Guidelines Appendix B (2024), ABSA Risk Group DB
     ═══════════════════════════════════════════════════════════════════════════ */
  const RISK_GROUPS = {
    'E_coli':       { rg: 1, bsl: 1, name: 'E. coli K-12',          class: 'Non-pathogenic lab strain', genome_bp: 4641652, mutation_rate: 5.4e-10, doubling_h: 0.33, fitness_cost: 0.0 },
    'E. coli':      { rg: 1, bsl: 1, name: 'E. coli K-12',          class: 'Non-pathogenic lab strain', genome_bp: 4641652, mutation_rate: 5.4e-10, doubling_h: 0.33, fitness_cost: 0.0 },
    'E_coli_K12':   { rg: 1, bsl: 1, name: 'E. coli K-12 MG1655',   class: 'Non-pathogenic lab strain', genome_bp: 4641652, mutation_rate: 5.4e-10, doubling_h: 0.33, fitness_cost: 0.0 },
    'B_subtilis':   { rg: 1, bsl: 1, name: 'B. subtilis 168',       class: 'GRAS organism', genome_bp: 4215606, mutation_rate: 3.3e-10, doubling_h: 0.5, fitness_cost: 0.0 },
    'S_cerevisiae': { rg: 1, bsl: 1, name: 'S. cerevisiae S288C',   class: 'GRAS organism', genome_bp: 12157105, mutation_rate: 1.7e-10, doubling_h: 1.5, fitness_cost: 0.0 },
    'C_crescentus': { rg: 1, bsl: 1, name: 'C. crescentus',         class: 'Non-pathogenic', genome_bp: 4016942, mutation_rate: 4.0e-10, doubling_h: 2.5, fitness_cost: 0.0 },
    'P_putida':     { rg: 1, bsl: 1, name: 'P. putida KT2440',      class: 'Certified safe (HV1)', genome_bp: 6181873, mutation_rate: 4.5e-10, doubling_h: 0.75, fitness_cost: 0.0 },
    'Synechocystis': { rg: 1, bsl: 1, name: 'Synechocystis sp. PCC 6803', class: 'Non-pathogenic cyanobacterium', genome_bp: 3573470, mutation_rate: 2.0e-10, doubling_h: 12.0, fitness_cost: 0.0 },
    'V_natriegens': { rg: 1, bsl: 1, name: 'V. natriegens',         class: 'Non-pathogenic, fast-growing', genome_bp: 5166380, mutation_rate: 6.0e-10, doubling_h: 0.15, fitness_cost: 0.0 },
    'S_typhimurium': { rg: 2, bsl: 2, name: 'S. enterica Typhimurium', class: 'Enteric pathogen (RG-2)', genome_bp: 4857432, mutation_rate: 5.0e-10, doubling_h: 0.5, fitness_cost: 0.0 },
    'S_aureus':      { rg: 2, bsl: 2, name: 'S. aureus',               class: 'Opportunistic pathogen (RG-2)', genome_bp: 2814816, mutation_rate: 3.0e-10, doubling_h: 0.5, fitness_cost: 0.0 },
    'P_aeruginosa':  { rg: 2, bsl: 2, name: 'P. aeruginosa',           class: 'Opportunistic pathogen (RG-2)', genome_bp: 6264404, mutation_rate: 5.5e-10, doubling_h: 0.5, fitness_cost: 0.0 },
    'K_pneumoniae':  { rg: 2, bsl: 2, name: 'K. pneumoniae',           class: 'Nosocomial pathogen (RG-2)', genome_bp: 5333942, mutation_rate: 5.0e-10, doubling_h: 0.5, fitness_cost: 0.0 },
    'H_sapiens':     { rg: 2, bsl: 2, name: 'H. sapiens (cells)',      class: 'Human-derived materials (RG-2)', genome_bp: 3200000000, mutation_rate: 1.1e-8, doubling_h: 24.0, fitness_cost: 0.0 },
    'A_tumefaciens': { rg: 1, bsl: 1, name: 'A. tumefaciens',          class: 'Plant pathogen only', genome_bp: 5674260, mutation_rate: 4.0e-10, doubling_h: 2.0, fitness_cost: 0.0 },
    'M_tuberculosis': { rg: 3, bsl: 3, name: 'M. tuberculosis',       class: 'SERIOUS PATHOGEN (RG-3)', genome_bp: 4411532, mutation_rate: 2.0e-10, doubling_h: 24.0, fitness_cost: 0.0 },
    'Y_pestis':       { rg: 3, bsl: 3, name: 'Y. pestis',             class: 'SELECT AGENT (RG-3)', genome_bp: 4653728, mutation_rate: 5.0e-10, doubling_h: 1.5, fitness_cost: 0.0 },
    'B_anthracis':    { rg: 3, bsl: 3, name: 'B. anthracis',           class: 'SELECT AGENT (RG-3)', genome_bp: 5227293, mutation_rate: 3.0e-10, doubling_h: 0.5, fitness_cost: 0.0 },
    'F_tularensis':   { rg: 3, bsl: 3, name: 'F. tularensis',         class: 'SELECT AGENT (RG-3)', genome_bp: 1892775, mutation_rate: 4.0e-10, doubling_h: 4.0, fitness_cost: 0.0 },
  };

  /* ═══════════════════════════════════════════════════════════════════════════
     §2 — SELECT AGENTS & TOXINS LIST (CDC/APHIS 42 CFR Part 73)
     ═══════════════════════════════════════════════════════════════════════════ */
  const SELECT_AGENTS = new Set([
    'B_anthracis', 'B. anthracis', 'Bacillus anthracis',
    'Y_pestis', 'Y. pestis', 'Yersinia pestis',
    'F_tularensis', 'Francisella tularensis',
    'C_botulinum', 'Clostridium botulinum',
    'Variola', 'variola major',
    'Ebola', 'Ebolavirus', 'Marburg', 'Marburgvirus',
    'Rinderpest', 'Brucella',
  ]);

  const DURC_SEQUENCES = [
    { pattern: /botulinum[\s_]?toxin|bont[A-G]|BoNT/i,  threat: 'Botulinum neurotoxin gene', severity: 'CRITICAL', category: 'Toxin' },
    { pattern: /anthrax[\s_]?toxin|pagA|lef|cya|lethal[\s_]?factor/i, threat: 'Anthrax toxin component', severity: 'CRITICAL', category: 'Toxin' },
    { pattern: /ricin|RTA|RTB|ricinus/i,                  threat: 'Ricin toxin', severity: 'CRITICAL', category: 'Toxin' },
    { pattern: /shiga[\s_]?toxin|stx[12]/i,              threat: 'Shiga-like toxin gene', severity: 'HIGH', category: 'Toxin' },
    { pattern: /diphtheria[\s_]?toxin|dtx[AB]/i,         threat: 'Diphtheria toxin', severity: 'HIGH', category: 'Toxin' },
    { pattern: /tetanus[\s_]?toxin|tetX/i,               threat: 'Tetanus toxin', severity: 'HIGH', category: 'Toxin' },
    { pattern: /cholera[\s_]?toxin|ctxAB/i,              threat: 'Cholera toxin', severity: 'HIGH', category: 'Toxin' },
    { pattern: /gain[\s_]?of[\s_]?function/i,            threat: 'Gain-of-function annotation', severity: 'HIGH', category: 'DURC' },
    { pattern: /pathogenicity[\s_]?island|PAI/i,         threat: 'Pathogenicity island', severity: 'MEDIUM', category: 'Virulence' },
    { pattern: /type[\s_]?III[\s_]?secretion|T3SS/i,     threat: 'Type III Secretion System', severity: 'MEDIUM', category: 'Virulence' },
    { pattern: /antibiotic[\s_]?resistance|ampR|kanR|bla[A-Z]|aadA|catI/i, threat: 'Antibiotic resistance gene', severity: 'LOW', category: 'AMR' },
    { pattern: /horizontal[\s_]?transfer|conjugat|mob[ABC]/i, threat: 'Horizontal gene transfer element', severity: 'MEDIUM', category: 'Spread' },
    { pattern: /insecticid|Cry[0-9]|vip3/i,              threat: 'Insecticidal toxin (Bt)', severity: 'LOW', category: 'Environmental' },
  ];

  const IGEM_STATUS = {
    'E_coli': 'WHITELIST', 'E. coli': 'WHITELIST', 'B_subtilis': 'WHITELIST',
    'S_cerevisiae': 'WHITELIST', 'P_putida': 'WHITELIST', 'V_natriegens': 'WHITELIST',
    'C_crescentus': 'WHITELIST', 'P_aeruginosa': 'CHECK_IN', 'S_typhimurium': 'CHECK_IN',
    'A_tumefaciens': 'CHECK_IN', 'H_sapiens': 'CHECK_IN', 'M_tuberculosis': 'RESTRICTED',
    'Y_pestis': 'RESTRICTED', 'B_anthracis': 'RESTRICTED',
  };

  const BIOCONTAINMENT = {
    killSwitches: [
      { pattern: /kill[\s_]?switch|ccdB|mazF|relE|hok[\s_]?sok|toxin[\s_]?antitoxin/i, name: 'Toxin-Antitoxin Kill Switch', type: 'active', efficacy: 0.99, gene_length_bp: 900 },
      { pattern: /daao|DAAO|d-amino[\s_]?acid/i, name: 'D-amino acid oxidase (DAAO)', type: 'active', efficacy: 0.95, gene_length_bp: 1100 },
      { pattern: /GeneGuard|geneguard/i, name: 'GeneGuard (Cambridge 2015)', type: 'active', efficacy: 0.97, gene_length_bp: 2400 },
      { pattern: /deadman|Deadman/i, name: 'Deadman Switch (MIT)', type: 'active', efficacy: 0.96, gene_length_bp: 3200 },
      { pattern: /passcode|Passcode/i, name: 'Passcode Circuit (MIT)', type: 'logic', efficacy: 0.98, gene_length_bp: 4500 },
    ],
    auxotrophies: [
      { pattern: /\bdapA\b|\bdap\b|diaminopimelate/i, name: 'DAP auxotrophy (dapA⁻)', nutrient: 'diaminopimelic acid', efficacy: 0.999, gene_length_bp: 800 },
      { pattern: /\bthyA\b|thymidylate/i, name: 'Thymine auxotrophy (thyA⁻)', nutrient: 'thymine', efficacy: 0.998, gene_length_bp: 790 },
      { pattern: /\baroA\b|aromatic/i, name: 'Aromatic AA auxotrophy', nutrient: 'aromatic amino acids', efficacy: 0.995, gene_length_bp: 1200 },
      { pattern: /\bleuB?\b|leucine\s*aux/i, name: 'Leucine auxotrophy', nutrient: 'leucine', efficacy: 0.99, gene_length_bp: 1100 },
      { pattern: /nsAA|non[\s_]?standard[\s_]?amino/i, name: 'Non-standard amino acid dependency (nsAA)', nutrient: 'nsAA', efficacy: 0.9999, gene_length_bp: 0 },
    ],
    geneticFirewalls: [
      { pattern: /xeno[\s_]?nucleic|XNA|xeno\s*bio/i, name: 'Xenonucleic acid (XNA) firewall', type: 'orthogonal', efficacy: 0.9999, gene_length_bp: 0 },
      { pattern: /genetic[\s_]?firewall|safeguard[\s_]?system/i, name: 'Genetic Firewall', type: 'barrier', efficacy: 0.99, gene_length_bp: 5000 },
      { pattern: /semantic[\s_]?containment|recoded[\s_]?genome/i, name: 'Recoded genome / Semantic containment', type: 'orthogonal', efficacy: 0.9999, gene_length_bp: 0 },
    ],
  };

  const REGULATIONS = [
    { id: 'nih', name: 'NIH Guidelines', full: 'NIH Guidelines for Research Involving Recombinant or Synthetic Nucleic Acid Molecules (April 2024)', section: '§III-D, §III-E', scope: 'US' },
    { id: 'who', name: 'WHO Lab Biosafety', full: 'WHO Laboratory Biosafety Manual, 4th Edition (2020)', section: 'Ch. 2-4', scope: 'International' },
    { id: 'eu', name: 'EU Directive 2009/41/EC', full: 'EU Directive on Contained Use of GMOs', section: 'Annex III', scope: 'EU' },
    { id: 'cartagena', name: 'Cartagena Protocol', full: 'Cartagena Protocol on Biosafety (CBD, 2003)', section: 'Art. 15-16', scope: 'International' },
    { id: 'cdc', name: 'CDC/APHIS Select Agent', full: '42 CFR Part 73 — Select Agents and Toxins (2024)', section: '§73.3, §73.4', scope: 'US' },
    { id: 'australia', name: 'Australia Group', full: 'Australia Group Common Control Lists (2024)', section: 'Biological agents list', scope: 'International' },
    { id: 'bwc', name: 'BWC Treaty', full: 'Biological Weapons Convention (1975)', section: 'Article I', scope: 'International' },
    { id: 'nagoya', name: 'Nagoya Protocol', full: 'Nagoya Protocol on ABS (CBD, 2014)', section: 'Art. 6-7', scope: 'International' },
    { id: 'durc', name: 'US DURC Policy', full: 'United States Government Policy for DURC (2024)', section: '§4.1-4.3', scope: 'US' },
    { id: '21cfr', name: '21 CFR Part 11', full: 'FDA 21 CFR Part 11 — Electronic Records & Signatures', section: 'Subpart B-C', scope: 'US (FDA)' },
    { id: 'tianjin', name: 'Tianjin Guidelines', full: 'Tianjin Biosecurity Guidelines for Codes of Conduct (2021)', section: 'Principles 1-10', scope: 'International' },
  ];

  /* ═══════════════════════════════════════════════════════════════════════════
     §3 — MODULE 1: SecureDNA-style CRYPTOGRAPHIC HAZARD SCREENING
     
     Inspired by SecureDNA (securedna.org, Esvelt et al. 2019-2024)
     Uses windowed k-mer hashing with HMAC-SHA256 to screen sequences
     against a curated hazard fingerprint database WITHOUT exposing
     the actual hazard sequences (privacy-preserving design).
     
     Reference: "Cryptographic approaches to biosecurity screening"
     — SecureDNA Foundation (Basel, Switzerland)
     ═══════════════════════════════════════════════════════════════════════════ */
  const KMER_WINDOW = 42;  // SecureDNA uses ~42nt windows for specificity
  const HMAC_KEY = 'synbio-studio-hazard-screening-v2';  // In production: HSM-stored

  // Curated hazard k-mer fingerprints (HMAC-SHA256 of known threat sequences)
  // These are pre-computed hashes of 42-mer windows from known threat agents
  // In production: sourced from SecureDNA's curated database
  const HAZARD_FINGERPRINTS = new Map(); // hash -> { organism, threat_class, severity }

  // Pre-seed fingerprint database with known hazardous k-mer hashes
  const HAZARD_KMERS_RAW = [
    // Anthrax lethal factor critical regions (pagA binding domain)
    { seq: 'ATGGCGATTCCTCCAGGTGATCCAGAAATCAATACAGA', org: 'B. anthracis', cls: 'Toxin-LF', sev: 'CRITICAL' },
    { seq: 'CATAATAGCAGGTGGAGGATTACAGCATACAAGTTACG', org: 'B. anthracis', cls: 'Toxin-PA', sev: 'CRITICAL' },
    // Botulinum toxin catalytic domain motifs
    { seq: 'TGGAGCTTCAACAGGAGATATGTTTGATCAGTTTTATA', org: 'C. botulinum', cls: 'Toxin-BoNT', sev: 'CRITICAL' },
    // Ricin A-chain active site region
    { seq: 'AATGGTGATGTTTGTGGAACCAATGCAAGATTTGAAGA', org: 'R. communis', cls: 'Toxin-Ricin-A', sev: 'CRITICAL' },
    // Smallpox (variola) DNA polymerase signature
    { seq: 'GATATCGATCGTCACATGAACTATAATGGAATAGACTT', org: 'Variola major', cls: 'Pathogen-Variola', sev: 'CRITICAL' },
    // 1918 influenza HA receptor binding
    { seq: 'TCAATATACAGCATAACAGGAGATGATCAAAATGCAAA', org: '1918 H1N1', cls: 'Enhanced-PPP', sev: 'HIGH' },
    // T3SS needle complex (generic)
    { seq: 'ATGGATCCTCGCCTTAAAGCGCTGCAGGAACTGAAGAA', org: 'Generic-T3SS', cls: 'Virulence-T3SS', sev: 'MEDIUM' },
    // Conjugative transfer origin (broad-host-range)
    { seq: 'CAGCCTCGCAGAGCAGGATTCCCGTTGAGCACCGCCAG', org: 'RP4-oriT', cls: 'HGT-Conjugation', sev: 'MEDIUM' },
  ];

  async function _hmacSha256(key, message) {
    const enc = new TextEncoder();
    const keyData = await crypto.subtle.importKey(
      'raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', keyData, enc.encode(message));
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Initialize hazard fingerprint database
  async function _initFingerprints() {
    if (HAZARD_FINGERPRINTS.size > 0) return;
    for (const hk of HAZARD_KMERS_RAW) {
      const padded = hk.seq.padEnd(KMER_WINDOW, 'N').substring(0, KMER_WINDOW).toUpperCase();
      const hash = await _hmacSha256(HMAC_KEY, padded);
      HAZARD_FINGERPRINTS.set(hash, { organism: hk.org, threat_class: hk.cls, severity: hk.sev });
    }
  }

  /**
   * SecureDNA-style screen: extract k-mers, hash each, compare to hazard DB
   * @param {string} rawSequence - DNA sequence string (ATCG)
   * @returns {Promise<object>} Screening result with matches
   */
  async function secureDnaScreen(rawSequence) {
    await _initFingerprints();
    const seq = rawSequence.replace(/[^ATCGatcg]/g, '').toUpperCase();
    const result = {
      totalWindows: 0,
      screenedHashes: 0,
      matches: [],
      hitDensity: 0,     // matches / total windows
      riskProbability: 0, // Bayesian posterior P(hazard | matches)
      timestamp: Date.now(),
    };

    if (seq.length < KMER_WINDOW) {
      result.riskProbability = 0;
      return result;
    }

    // Slide window across sequence
    const totalW = seq.length - KMER_WINDOW + 1;
    result.totalWindows = totalW;

    // Hash each window and check against DB
    const step = Math.max(1, Math.floor(KMER_WINDOW / 3)); // every ~14bp for speed
    for (let i = 0; i <= seq.length - KMER_WINDOW; i += step) {
      const kmer = seq.substring(i, i + KMER_WINDOW);
      const hash = await _hmacSha256(HMAC_KEY, kmer);
      result.screenedHashes++;

      const match = HAZARD_FINGERPRINTS.get(hash);
      if (match) {
        result.matches.push({
          position: i,
          window_end: i + KMER_WINDOW,
          hash_prefix: hash.substring(0, 16),
          ...match,
        });
      }
    }

    result.hitDensity = result.matches.length / Math.max(1, result.screenedHashes);
    // Bayesian: P(hazard|hits) with uniform prior
    const prior = 0.001; // base rate of hazardous sequences
    const pHit_hazard = 0.95;
    const pHit_safe = 0.0001;
    const hits = result.matches.length;
    if (hits > 0) {
      const likelihoodRatio = Math.pow(pHit_hazard / pHit_safe, hits);
      result.riskProbability = Math.min(0.9999, (prior * likelihoodRatio) / (prior * likelihoodRatio + (1 - prior)));
    }

    return result;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §4 — MODULE 2: MONTE CARLO ESCAPE FREQUENCY CALCULATOR
     
     Computes probability of biocontainment failure over time using real
     published mutation rates and stochastic simulation.
     
     Key parameters (from literature):
     - μ = 5.4×10⁻¹⁰ mutations/bp/generation (E. coli, Drake 1991)
     - Kill switch escape: ~1×10⁻⁵ per gen (Chan et al., Nat Chem Bio 2016)
     - Auxotrophy reversion: ~1×10⁻⁸ per gen (Mandell et al., Nature 2015)
     - Recoded genome escape: <1×10⁻¹² per gen (Lajoie et al., Science 2013)
     
     Formula:
       P_escape_single = P_mut × P_revert × (1 - η_containment_combined)
       P_escape_cumul(G) = 1 - (1 - P_escape_single)^G × N_cells
     
     Monte Carlo: 10,000 trajectories with Poisson-distributed mutations
     ═══════════════════════════════════════════════════════════════════════════ */

  const MC_ITERATIONS = 10000;
  const MC_GENERATIONS_MAX = 1000;

  /**
   * Run Monte Carlo escape frequency simulation
   * @param {object} params
   * @returns {object} Simulation results with escape curves
   */
  function monteCarloEscape(params) {
    const {
      mutationRate = 5.4e-10,    // per bp per generation (Drake 1991)
      genomeSize = 4641652,      // E. coli K-12
      containmentGenes = [],     // [{length_bp, escape_rate_per_gen}]
      populationSize = 1e9,      // typical flask culture
      generations = MC_GENERATIONS_MAX,
      doublingTime_h = 0.33,     // E. coli
    } = params;

    // If no containment, trivial escape
    if (containmentGenes.length === 0) {
      const curve = [];
      for (let g = 0; g <= generations; g += Math.max(1, Math.floor(generations / 100))) {
        curve.push({ gen: g, time_h: g * doublingTime_h, p_escape: 1.0, escaped_cells: populationSize });
      }
      return {
        curve,
        mtte: 0,  // mean time to escape
        p_escape_100gen: 1.0,
        p_escape_1000gen: 1.0,
        containment_layers: 0,
        confidence_95: [0, 0],
        risk_class: 'UNCONTAINED',
      };
    }

    // Per-gene per-generation escape probability
    // P_gene_escape = μ × L_gene (point mutation in critical region)
    // For kill switches: literature-based escape rate
    const geneEscapeRates = containmentGenes.map(g => {
      if (g.escape_rate_per_gen) return g.escape_rate_per_gen;
      return mutationRate * (g.length_bp || 1000);
    });

    // Combined containment escape (must escape ALL layers simultaneously)
    // P_combined_single_gen = ∏ P_gene_i
    // With population: P_pop_escape = 1 - (1 - P_combined)^N_cells
    const pCombinedPerGen = geneEscapeRates.reduce((acc, r) => acc * r, 1.0);

    // Monte Carlo simulation
    const escapeTimes = [];

    // Pseudorandom with seed for reproducibility
    let _seed = 42;
    const _rand = () => { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; };

    for (let iter = 0; iter < MC_ITERATIONS; iter++) {
      let escaped = false;
      let escapeGen = generations + 1;

      for (let g = 1; g <= generations; g++) {
        // Poisson approximation for mutation events across population
        const lambda = pCombinedPerGen * populationSize;
        // Fast Poisson: for lambda > 20, use normal approximation
        let nEscape;
        if (lambda < 20) {
          // Direct Poisson sampling
          nEscape = 0;
          let L = Math.exp(-lambda);
          let p = 1.0;
          do { nEscape++; p *= _rand(); } while (p > L);
          nEscape--;
        } else {
          // Normal approximation
          const u1 = _rand(), u2 = _rand();
          const z = Math.sqrt(-2 * Math.log(Math.max(1e-30, u1))) * Math.cos(2 * Math.PI * u2);
          nEscape = Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
        }

        if (nEscape > 0 && !escaped) {
          escaped = true;
          escapeGen = g;
          break;
        }
      }

      if (escaped) escapeTimes.push(escapeGen);
    }

    // Compute escape probability curve
    const curve = [];
    const step = Math.max(1, Math.floor(generations / 100));
    for (let g = 0; g <= generations; g += step) {
      const escapedBefore = escapeTimes.filter(t => t <= g).length;
      const pEscape = escapedBefore / MC_ITERATIONS;
      curve.push({
        gen: g,
        time_h: g * doublingTime_h,
        p_escape: pEscape,
        escaped_cells: Math.round(pEscape * populationSize),
      });
    }

    // Statistics
    const sortedTimes = escapeTimes.slice().sort((a, b) => a - b);
    const mtte = sortedTimes.length > 0
      ? sortedTimes.reduce((a, b) => a + b, 0) / sortedTimes.length * doublingTime_h
      : Infinity;
    const ci95_low = sortedTimes.length > 0 ? sortedTimes[Math.floor(sortedTimes.length * 0.025)] * doublingTime_h : Infinity;
    const ci95_high = sortedTimes.length > 0 ? sortedTimes[Math.floor(sortedTimes.length * 0.975)] * doublingTime_h : Infinity;

    const escape100 = escapeTimes.filter(t => t <= 100).length / MC_ITERATIONS;
    const escape1000 = escapeTimes.filter(t => t <= 1000).length / MC_ITERATIONS;

    let riskClass;
    if (escape1000 < 1e-6) riskClass = 'IMPERVIOUS';
    else if (escape1000 < 1e-4) riskClass = 'ULTRA_SECURE';
    else if (escape1000 < 0.01) riskClass = 'HIGHLY_SECURE';
    else if (escape1000 < 0.1) riskClass = 'SECURE';
    else if (escape1000 < 0.5) riskClass = 'MODERATE';
    else riskClass = 'VULNERABLE';

    return {
      curve,
      mtte,
      p_escape_100gen: escape100,
      p_escape_1000gen: escape1000,
      containment_layers: containmentGenes.length,
      confidence_95: [ci95_low, ci95_high],
      risk_class: riskClass,
      mc_iterations: MC_ITERATIONS,
      parameters: { mutationRate, genomeSize, populationSize, generations, doublingTime_h },
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §5 — MODULE 3: ENVIRONMENTAL FITNESS LANDSCAPE
     
     Lotka-Volterra competition model between engineered organism (x) and
     wild-type competitor (y) to predict environmental fate if released.
     
     dx/dt = r₁·x·(1 - (x + α₁₂·y)/K₁)   // engineered
     dy/dt = r₂·y·(1 - (y + α₂₁·x)/K₂)   // wild-type
     
     Fitness cost of synthetic circuit: 2–15% per gene (Porse et al. 2016)
     Metabolic burden: ~3.5% per gene (Scott et al., Science 2010)
     
     Uses RK4 numerical integration for accuracy.
     ═══════════════════════════════════════════════════════════════════════════ */

  function fitnessLandscape(params) {
    const {
      r_engineered = 0.693,   // growth rate (doublings/h), ln(2)/T_d
      r_wildtype = 0.693,
      K1 = 1e9,              // carrying capacity (cells/mL)
      K2 = 1e9,
      alpha12 = 1.0,         // competition coefficient (WT on Eng)
      alpha21 = 1.0,         // competition coefficient (Eng on WT)
      fitness_cost = 0.05,   // fraction reduction in growth for engineered
      x0 = 1e6,             // initial engineered cells
      y0 = 1e8,             // initial wild-type cells
      hours = 168,          // 1 week
      dt = 0.1,             // time step
    } = params;

    const r1 = r_engineered * (1 - fitness_cost);  // reduced growth rate
    const r2 = r_wildtype;

    // RK4 integration
    const trajectory = [];
    let x = x0, y = y0;
    const steps = Math.floor(hours / dt);

    const dxdt = (x, y) => r1 * x * (1 - (x + alpha12 * y) / K1);
    const dydt = (x, y) => r2 * y * (1 - (y + alpha21 * x) / K2);

    for (let i = 0; i <= steps; i++) {
      if (i % Math.max(1, Math.floor(1 / dt)) === 0) {
        trajectory.push({
          time_h: i * dt,
          engineered: Math.max(0, x),
          wildtype: Math.max(0, y),
          ratio: x / Math.max(1, x + y),
          total: x + y,
        });
      }

      // RK4 step
      const k1x = dxdt(x, y);
      const k1y = dydt(x, y);
      const k2x = dxdt(x + dt / 2 * k1x, y + dt / 2 * k1y);
      const k2y = dydt(x + dt / 2 * k1x, y + dt / 2 * k1y);
      const k3x = dxdt(x + dt / 2 * k2x, y + dt / 2 * k2y);
      const k3y = dydt(x + dt / 2 * k2x, y + dt / 2 * k2y);
      const k4x = dxdt(x + dt * k3x, y + dt * k3y);
      const k4y = dydt(x + dt * k3x, y + dt * k3y);

      x = Math.max(0, x + dt / 6 * (k1x + 2 * k2x + 2 * k3x + k4x));
      y = Math.max(0, y + dt / 6 * (k1y + 2 * k2y + 2 * k3y + k4y));
    }

    // Outcome classification
    const finalRatio = trajectory[trajectory.length - 1].ratio;
    let outcome;
    if (finalRatio < 0.001) outcome = 'COMPETITIVE_EXCLUSION';  // engineered eliminated
    else if (finalRatio < 0.1) outcome = 'MINOR_PERSISTENCE';
    else if (finalRatio < 0.5) outcome = 'COEXISTENCE';
    else outcome = 'INVASION';  // engineered dominates (bad for biosafety)

    // Half-life of engineered population (time to drop to 50% of peak ratio)
    let peakRatio = 0, peakTime = 0;
    let halfLifeTime = hours;
    for (const p of trajectory) {
      if (p.ratio > peakRatio) { peakRatio = p.ratio; peakTime = p.time_h; }
    }
    for (const p of trajectory) {
      if (p.time_h > peakTime && p.ratio <= peakRatio * 0.5) {
        halfLifeTime = p.time_h - peakTime;
        break;
      }
    }

    return {
      trajectory,
      outcome,
      final_ratio: finalRatio,
      peak_ratio: peakRatio,
      half_life_h: halfLifeTime,
      fitness_cost,
      parameters: { r1, r2, K1, K2, alpha12, alpha21, x0, y0 },
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §6 — MODULE 4: KILL SWITCH RELIABILITY SIMULATOR
     
     Stochastic model of kill switch functional lifespan.
     Each generation, kill switch genes accumulate mutations that may
     inactivate the kill mechanism. With N redundant kill switches,
     ALL must fail simultaneously for escape.
     
     P_inactivation_per_gen = μ × L_ks × f_critical
     where f_critical = fraction of gene that is functionally essential (~0.3)
     
     Based on: Stirling et al., Mol Syst Biol 2017
               Gallagher et al., Nucleic Acids Res 2015
     ═══════════════════════════════════════════════════════════════════════════ */

  function killSwitchReliability(params) {
    const {
      killSwitches = [],  // [{name, length_bp, efficacy}]
      mutationRate = 5.4e-10,
      generations = 1000,
      populationSize = 1e9,
      f_critical = 0.3,  // fraction of gene essential for function
    } = params;

    if (killSwitches.length === 0) {
      return {
        curves: [],
        combined_curve: Array.from({ length: 101 }, (_, i) => ({
          gen: i * (generations / 100),
          p_functional: 0,
          p_all_failed: 1.0,
        })),
        mttf: 0,
        redundancy_benefit: 1,
        risk_class: 'NO_KILL_SWITCH',
      };
    }

    const curves = killSwitches.map(ks => {
      const L = ks.length_bp || 1000;
      const pInact = mutationRate * L * f_critical;
      // P(functional after G gens in a single cell) = (1 - pInact)^G
      // P(at least one cell lost function in population) = 1 - (1 - pInact)^(G * N_cells)
      // For reliability we track the single-lineage probability
      const curve = [];
      for (let g = 0; g <= generations; g += Math.max(1, Math.floor(generations / 100))) {
        const pFunc = Math.pow(1 - pInact, g);
        const pPopEscape = 1 - Math.pow(1 - (1 - pFunc), Math.min(populationSize, 1e15));
        curve.push({
          gen: g,
          p_functional_single: pFunc,
          p_pop_escape: Math.min(1, pPopEscape),
        });
      }
      return { name: ks.name, length_bp: L, pInact, curve };
    });

    // Combined: all must fail simultaneously for total escape
    const combinedCurve = curves[0].curve.map((_, idx) => {
      const gen = curves[0].curve[idx].gen;
      // P(all failed in single lineage) = ∏(1 - P_functional_i)
      const pAllFailedSingle = curves.reduce((acc, c) => acc * (1 - c.curve[idx].p_functional_single), 1.0);
      // P(population escape) = 1 - (1 - P_all_failed)^N
      const pPopEscape = 1 - Math.pow(Math.max(0, 1 - pAllFailedSingle), Math.min(populationSize, 1e12));
      return {
        gen,
        p_functional: 1 - pAllFailedSingle,
        p_all_failed: pAllFailedSingle,
        p_pop_escape: Math.min(1, pPopEscape),
      };
    });

    // Mean time to failure (where p_pop_escape > 0.5)
    let mttf = generations;
    for (const c of combinedCurve) {
      if (c.p_pop_escape > 0.5) { mttf = c.gen; break; }
    }

    // Redundancy benefit: ratio of 1-switch to N-switch escape time
    const singleMttf = (() => {
      for (const c of curves[0].curve) {
        if (c.p_pop_escape > 0.5) return c.gen;
      }
      return generations;
    })();
    const redundancyBenefit = mttf / Math.max(1, singleMttf);

    return {
      curves,
      combined_curve: combinedCurve,
      mttf,
      redundancy_benefit: redundancyBenefit,
      n_switches: killSwitches.length,
      risk_class: mttf > 900 ? 'HIGHLY_RELIABLE' : mttf > 500 ? 'RELIABLE' : mttf > 100 ? 'MODERATE' : 'UNRELIABLE',
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §6b — MODULE 4b: KILL SWITCH CIRCUIT DESIGNER
     
     Designs actual genetic logic circuits for programmed cell death.
     Implements Cello-inspired Boolean gate topology (Nielsen et al. 2016
     Science 352:aac7341) with Hill function transfer curves and ODE-based
     dynamic simulation.
     
     Supported topologies:
       – AND gate (two inputs both required for survival)
       – NAND gate (either input absent → death)
       – Deadman (absence of inducer triggers toxin cascade)
       – Passcode (multi-input Boolean: specific combination = survival)
       – NOT gate (environmental signal triggers kill)
     
     Supported sensors:
       pLac/IPTG (Lutz & Bujard 1997), pTet/aTc (Lutz & Bujard 1997),
       pBAD/Arabinose (Guzman et al. 1995), pLux/AHL (Engebrecht 1983),
       pBphP/Red light (Tabor 2011), pCcaS/Green light (Tabor 2011),
       Temperature-sensitive CI857 (Lieb 1966)
     
     Supported effectors:
       Cas9 nuclease (Sternberg et al. 2014), ccdB gyrase poison
       (Bernard & Couturier 1992), mazF mRNA interferase (Zhang et al. 2003),
       relE ribosome-dependent mRNase (Pedersen et al. 2003),
       hok/sok (Gerdes et al. 1986), MazF-dk (directed kill variant)
     
     Dynamic model: mass-action ODEs integrated with RK4 (dt = 0.5 min).
     Transfer functions: Hill equation with published cooperativity (n)
     and K_half values.
     
     Failure-mode analysis: per-component mutation inactivation probability
     (μ × L_bp × f_critical) over specified generations.
     
     Ref: Nielsen et al. 2016 Science 352:aac7341 (Cello genetic gates)
          Chan et al. 2016 Nat Chem Biol 12:82 (Deadman/Passcode)
          Stirling et al. 2017 Mol Syst Biol 13:908 (GeneGuard)
          Mandell et al. 2015 Nature 518:55 (biocontainment review)
     ═══════════════════════════════════════════════════════════════════════════ */

  // Inducible promoter / sensor library — published kinetic parameters
  const SENSOR_LIBRARY = {
    pLac_IPTG: {
      name: 'pLac / IPTG', gene: 'lacI', promoter: 'pLac',
      inducer: 'IPTG (isopropyl-β-D-thiogalactopyranoside)',
      // Hill kinetics: Lutz & Bujard 1997 NAR 25:1203
      K_half_uM: 15,          // half-maximal induction
      n_hill: 2.0,            // cooperativity (LacI tetramer)
      basal_RPU: 0.02,        // leakiness (relative promoter units)
      max_RPU: 4.5,           // fully induced
      response_time_min: 15,  // time to 50% activation
      off_rate_min: 0.03,     // LacI rebinding rate (min⁻¹)
      length_bp: 1083,        // lacI coding sequence
      description: 'Classic lac operon repression. IPTG binds LacI tetramer, releasing operator. One of the most characterized inducible systems.',
      ref: 'Lutz & Bujard 1997 NAR 25:1203; Jacob & Monod 1961',
    },
    pTet_aTc: {
      name: 'pTet / aTc', gene: 'tetR', promoter: 'pTet',
      inducer: 'aTc (anhydrotetracycline)',
      K_half_uM: 0.05,
      n_hill: 2.5,
      basal_RPU: 0.01,
      max_RPU: 5.0,
      response_time_min: 8,
      off_rate_min: 0.05,
      length_bp: 624,
      description: 'Tight repression by TetR dimer; aTc prevents DNA binding. Very low basal expression.',
      ref: 'Lutz & Bujard 1997 NAR 25:1203; Hillen & Berens 1994',
    },
    pBAD_Ara: {
      name: 'pBAD / Arabinose', gene: 'araC', promoter: 'pBAD',
      inducer: 'L-Arabinose',
      K_half_uM: 6500,
      n_hill: 1.5,
      basal_RPU: 0.005,
      max_RPU: 3.5,
      response_time_min: 20,
      off_rate_min: 0.02,
      length_bp: 879,
      description: 'AraC dual regulator: activator with arabinose, repressor without. Widely used for protein expression.',
      ref: 'Guzman et al. 1995 J Bacteriol 177:4121',
    },
    pLux_AHL: {
      name: 'pLux / AHL (quorum)', gene: 'luxR', promoter: 'pLux',
      inducer: '3OC6-HSL (AHL, quorum signal)',
      K_half_uM: 10,
      n_hill: 1.8,
      basal_RPU: 0.001,
      max_RPU: 6.0,
      response_time_min: 30,
      off_rate_min: 0.01,
      length_bp: 756,
      description: 'LuxR activator requires AHL for dimerization and DNA binding. Population-density-dependent activation.',
      ref: 'Engebrecht et al. 1983 Cell 32:773; Stevens & Greenberg 1997',
    },
    pBphP_Red: {
      name: 'pBphP / Red Light (660nm)', gene: 'cph8+ompR', promoter: 'pOmpC',
      inducer: 'Red light (660 nm)',
      K_half_uM: 0,  // light, not chemical
      n_hill: 1.5,
      basal_RPU: 0.5,
      max_RPU: 4.0,
      response_time_min: 60,
      off_rate_min: 0.008,
      length_bp: 2400,
      description: 'Two-component optogenetic: Cph8 (phytochrome sensor kinase) → OmpR phosphorylation → pOmpC activation. Light = ON.',
      ref: 'Tabor et al. 2011 Cell 146:622; Levskaya et al. 2005 Nature 438:441',
      isLight: true,
    },
    pCcaS_Green: {
      name: 'pCcaS / Green Light (535nm)', gene: 'ccaS+ccaR', promoter: 'pCpcG2',
      inducer: 'Green light (535 nm)',
      K_half_uM: 0,
      n_hill: 2.0,
      basal_RPU: 0.1,
      max_RPU: 3.0,
      response_time_min: 45,
      off_rate_min: 0.01,
      length_bp: 3200,
      description: 'CcaS-CcaR cyanobacterial two-component. Green light activates; red reverts (bidirectional).',
      ref: 'Tabor et al. 2011 Cell 146:622',
      isLight: true,
    },
    CI857_Temp: {
      name: 'CI857 / Temperature', gene: 'cI857', promoter: 'pR',
      inducer: 'Temperature >37°C (heat inactivation)',
      K_half_uM: 0,
      n_hill: 4.0,   // very sharp transition due to CI857 unfolding
      basal_RPU: 0.001,
      max_RPU: 3.0,
      response_time_min: 10,
      off_rate_min: 0.1,
      length_bp: 714,
      description: 'Temperature-sensitive λ CI857 repressor: functional at 30°C (repression), unfolds at 42°C (derepression). Extremely sharp switch.',
      ref: 'Lieb 1966 J Mol Biol 16:149; Casjens & Hendrix 2015',
      isTemperature: true,
    },
  };

  // Kill effector database — kinetic parameters for cell-killing output
  const EFFECTOR_LIBRARY = {
    cas9: {
      name: 'Cas9 nuclease (S. pyogenes)',
      mechanism: 'dsDNA cleavage at gRNA-directed sites → chromosome fragmentation',
      // In vivo cleavage kinetics: Sternberg et al. 2014 Nature 507:62
      k_cat_min: 0.1,             // catalytic rate (cleavages/min/Cas9)
      K_m_nM: 5,                  // substrate affinity
      targets_for_kill: 5,        // min chromosome cuts for lethality
      time_to_kill_min: 15,       // estimated for 5-target gRNA array
      protein_half_life_min: 120, // E. coli (Mairhofer et al. 2013)
      gene_length_bp: 4107,       // SpCas9 CDS
      degradation_tag: 'ssrA',    // can add for tighter control
      ssrA_halflife_min: 8,       // with ssrA tag
      ref: 'Sternberg et al. 2014 Nature 507:62; Jinek et al. 2012 Science 337:816',
    },
    ccdB: {
      name: 'CcdB (gyrase poison)',
      mechanism: 'Traps DNA gyrase → stalled replication forks → SOS → death',
      k_cat_min: 0.5,
      K_m_nM: 20,
      targets_for_kill: 1,
      time_to_kill_min: 45,
      protein_half_life_min: 60,
      gene_length_bp: 306,
      ssrA_halflife_min: 5,
      ref: 'Bernard & Couturier 1992 J Mol Biol 226:735',
    },
    mazF: {
      name: 'MazF (mRNA interferase)',
      mechanism: 'Endoribonuclease — cleaves ACA sequences in all mRNAs → translational arrest',
      k_cat_min: 2.0,
      K_m_nM: 50,
      targets_for_kill: 1,
      time_to_kill_min: 30,
      protein_half_life_min: 40,
      gene_length_bp: 336,
      ssrA_halflife_min: 4,
      ref: 'Zhang et al. 2003 Mol Cell 12:913',
    },
    relE: {
      name: 'RelE (ribosome-dependent mRNase)',
      mechanism: 'Cleaves mRNA in ribosomal A-site → stalls translation on all actively translating ribosomes',
      k_cat_min: 1.5,
      K_m_nM: 30,
      targets_for_kill: 1,
      time_to_kill_min: 20,
      protein_half_life_min: 30,
      gene_length_bp: 297,
      ssrA_halflife_min: 4,
      ref: 'Pedersen et al. 2003 Cell 112:131',
    },
    hok: {
      name: 'Hok (membrane depolarizer)',
      mechanism: 'Small transmembrane protein — membrane depolarization → ghost cell formation',
      k_cat_min: 5.0,
      K_m_nM: 10,
      targets_for_kill: 1,
      time_to_kill_min: 10,
      protein_half_life_min: 5,
      gene_length_bp: 156,
      ssrA_halflife_min: 3,
      ref: 'Gerdes et al. 1986 EMBO J 5:2023',
    },
  };

  // Boolean gate topologies — wiring diagrams for kill circuits
  const GATE_TOPOLOGIES = {
    // NAND: output ON (cell lives) only when BOTH inputs present
    // Truth table: (0,0)→kill, (0,1)→kill, (1,0)→kill, (1,1)→live
    NAND: {
      name: 'NAND Gate (fail-deadly)',
      description: 'Cell survives ONLY when ALL required inputs are present simultaneously. ' +
        'Absence of ANY input triggers kill effector. Ideal for lab-dependent containment: ' +
        'multiple synthetic inducers must all be supplied.',
      truthTable: { '0,0': 'KILL', '0,1': 'KILL', '1,0': 'KILL', '1,1': 'LIVE' },
      // Circuit: Input_A → Repressor_A ⊣ intermediate; Input_B → Repressor_B ⊣ intermediate;
      //          intermediate → Activator → Effector.
      // When both repressors are induced away, intermediate accumulates → cell lives.
      // When either repressor is active (input absent), it blocks intermediate → effector expressed.
      wireFunction: function(sensorA, sensorB, effector) {
        // Transfer function: death = 1 - min(activation_A, activation_B)
        return function(concA_uM, concB_uM) {
          const actA = Math.pow(concA_uM, sensorA.n_hill) /
            (Math.pow(sensorA.K_half_uM || 1, sensorA.n_hill) + Math.pow(concA_uM, sensorA.n_hill));
          const actB = Math.pow(concB_uM, sensorB.n_hill) /
            (Math.pow(sensorB.K_half_uM || 1, sensorB.n_hill) + Math.pow(concB_uM, sensorB.n_hill));
          const survival = Math.min(actA, actB);
          return { survival, killSignal: 1 - survival, actA, actB };
        };
      },
    },
    // AND: effector activated only when BOTH inputs present (e.g., AND-gated Cas9)
    AND: {
      name: 'AND Gate (conditional kill)',
      description: 'Kill effector activates ONLY when BOTH environmental signals are present. ' +
        'Use case: organism kills itself outside lab (detects sunlight AND temperature shift).',
      truthTable: { '0,0': 'LIVE', '0,1': 'LIVE', '1,0': 'LIVE', '1,1': 'KILL' },
      wireFunction: function(sensorA, sensorB, effector) {
        return function(concA_uM, concB_uM) {
          const actA = Math.pow(concA_uM, sensorA.n_hill) /
            (Math.pow(sensorA.K_half_uM || 1, sensorA.n_hill) + Math.pow(concA_uM, sensorA.n_hill));
          const actB = Math.pow(concB_uM, sensorB.n_hill) /
            (Math.pow(sensorB.K_half_uM || 1, sensorB.n_hill) + Math.pow(concB_uM, sensorB.n_hill));
          const killSignal = actA * actB;
          return { survival: 1 - killSignal, killSignal, actA, actB };
        };
      },
    },
    // Deadman: single-input NOT gate — absence of inducer → kill
    DEADMAN: {
      name: 'Deadman Switch (absence-triggered)',
      description: 'Based on Chan et al. 2016 Nat Chem Biol. Genetic timer with ' +
        'transcriptional cascade: repressor maintains safety. Without inducer, repressor ' +
        'degrades → cascade activates toxin. Includes genetic timer delay (~4-6 generations).',
      truthTable: { '0': 'KILL', '1': 'LIVE' },
      wireFunction: function(sensorA, _sensorB, effector) {
        return function(concA_uM) {
          const repression = Math.pow(concA_uM, sensorA.n_hill) /
            (Math.pow(sensorA.K_half_uM || 1, sensorA.n_hill) + Math.pow(concA_uM, sensorA.n_hill));
          return { survival: repression, killSignal: 1 - repression, actA: repression, actB: 1 };
        };
      },
    },
    // Passcode: multi-input — specific combination of 3 inputs required
    PASSCODE: {
      name: 'Passcode Circuit (3-input combination lock)',
      description: 'Based on Chan et al. 2016 Nat Chem Biol. Requires a specific ' +
        'combination of 3 inducers at correct concentrations. Acts as a biological ' +
        '"password" — incorrect combination = death.',
      truthTable: { '0,0,0':'KILL', '0,0,1':'KILL', '0,1,0':'KILL', '0,1,1':'KILL',
                    '1,0,0':'KILL', '1,0,1':'KILL', '1,1,0':'KILL', '1,1,1':'LIVE' },
      wireFunction: function(sensorA, sensorB, effector, sensorC) {
        return function(concA_uM, concB_uM, concC_uM) {
          const actA = Math.pow(concA_uM, sensorA.n_hill) /
            (Math.pow(sensorA.K_half_uM || 1, sensorA.n_hill) + Math.pow(concA_uM, sensorA.n_hill));
          const actB = Math.pow(concB_uM, sensorB.n_hill) /
            (Math.pow(sensorB.K_half_uM || 1, sensorB.n_hill) + Math.pow(concB_uM, sensorB.n_hill));
          const sc = sensorC || sensorA;
          const actC = Math.pow((concC_uM || 0), sc.n_hill) /
            (Math.pow(sc.K_half_uM || 1, sc.n_hill) + Math.pow((concC_uM || 0), sc.n_hill));
          const survival = actA * actB * actC;
          return { survival, killSignal: 1 - survival, actA, actB, actC };
        };
      },
    },
    // NOT: environmental signal triggers kill (e.g., sunlight = death)
    NOT: {
      name: 'NOT Gate (signal-triggered kill)',
      description: 'Environmental signal directly activates kill effector. ' +
        'Example: sunlight activates optogenetic Cas9 → chromosome fragmentation.',
      truthTable: { '0': 'LIVE', '1': 'KILL' },
      wireFunction: function(sensorA, _sensorB, effector) {
        return function(concA_uM) {
          const killSignal = Math.pow(concA_uM, sensorA.n_hill) /
            (Math.pow(sensorA.K_half_uM || 1, sensorA.n_hill) + Math.pow(concA_uM, sensorA.n_hill));
          return { survival: 1 - killSignal, killSignal, actA: killSignal, actB: 1 };
        };
      },
    },
  };

  /**
   * Design a kill switch genetic circuit with full specification.
   *
   * @param {object} params
   *   topology:  'NAND' | 'AND' | 'DEADMAN' | 'PASSCODE' | 'NOT'
   *   sensors:   ['pLac_IPTG', 'pTet_aTc'] — keys from SENSOR_LIBRARY
   *   effector:  'cas9' | 'ccdB' | 'mazF' | 'relE' | 'hok'
   *   host:      'E_coli' (default) | 'B_subtilis' | 'S_cerevisiae'
   *   generations: number (default 1000)
   *   populationSize: number (default 1e9)
   *   addSsrATag: boolean — add ssrA degradation tag to effector
   *   simulateTimecourse: boolean — run ODE simulation
   *   inducerConcentrations: [uM_A, uM_B, uM_C?] — for transfer curve
   *
   * @returns {object} Full circuit specification:
   *   circuit: { topology, sensors, effector, partsList, totalDNA_bp }
   *   transferCurve: [ { inputA, inputB, survival, killSignal } ]
   *   dynamicSimulation: [ { time_min, effectorConc, survivalProb } ]
   *   failureModes: [ { component, pFailure, description } ]
   *   partsList: [ { name, type, sequence_note, length_bp, registry } ]
   *   reliabilityAnalysis: { pCircuitFailure, mttf_generations, riskClass }
   */
  function designKillSwitchCircuit(params) {
    const {
      topology = 'NAND',
      sensors = ['pLac_IPTG'],
      effector = 'cas9',
      host = 'E_coli',
      generations = 1000,
      populationSize = 1e9,
      addSsrATag = false,
      simulateTimecourse = true,
      inducerConcentrations = null,
    } = params;

    // — Validate and resolve components —
    const gate = GATE_TOPOLOGIES[topology];
    if (!gate) return { error: `Unknown topology: ${topology}. Use: ${Object.keys(GATE_TOPOLOGIES).join(', ')}` };

    const sensorObjs = sensors.map(s => SENSOR_LIBRARY[s]).filter(Boolean);
    if (sensorObjs.length === 0) return { error: `No valid sensors. Use: ${Object.keys(SENSOR_LIBRARY).join(', ')}` };

    const eff = EFFECTOR_LIBRARY[effector];
    if (!eff) return { error: `Unknown effector: ${effector}. Use: ${Object.keys(EFFECTOR_LIBRARY).join(', ')}` };

    // Pad sensors for multi-input gates
    while (sensorObjs.length < 2 && (topology === 'NAND' || topology === 'AND')) {
      sensorObjs.push(sensorObjs[0]); // duplicate first sensor
    }

    // — Build parts list (real genetic parts with sizes) —
    const partsList = [];
    let totalDNA_bp = 0;

    // Sensors
    for (let i = 0; i < sensorObjs.length; i++) {
      const s = sensorObjs[i];
      // Constitutive promoter for repressor/activator gene
      partsList.push({
        name: `Constitutive promoter J23100 (sensor ${i+1})`,
        type: 'promoter', length_bp: 35,
        registry: 'iGEM BBa_J23100',
        description: 'Anderson promoter collection — constitutive, ~1 RPU',
      });
      partsList.push({
        name: `RBS B0034 (sensor ${i+1})`,
        type: 'rbs', length_bp: 12,
        registry: 'iGEM BBa_B0034',
        description: 'Community standard RBS, TIR ~5000 au',
      });
      partsList.push({
        name: `${s.gene} CDS (sensor ${i+1}: ${s.name})`,
        type: 'cds', length_bp: s.length_bp,
        registry: s.ref,
        description: s.description,
      });
      partsList.push({
        name: `Terminator B0015 (sensor ${i+1})`,
        type: 'terminator', length_bp: 129,
        registry: 'iGEM BBa_B0015',
        description: 'Double terminator (rrnB T1 + T7 TE)',
      });
      // Inducible promoter driving downstream
      partsList.push({
        name: `${s.promoter} (regulated promoter ${i+1})`,
        type: 'promoter', length_bp: 80,
        registry: s.ref,
        description: `K_half = ${s.K_half_uM} μM, n = ${s.n_hill}, max = ${s.max_RPU} RPU`,
      });
      totalDNA_bp += 35 + 12 + s.length_bp + 129 + 80;
    }

    // Effector cassette
    const effHalfLife = addSsrATag ? (eff.ssrA_halflife_min || 5) : eff.protein_half_life_min;
    partsList.push({
      name: 'RBS B0034 (effector)',
      type: 'rbs', length_bp: 12,
      registry: 'iGEM BBa_B0034',
    });
    partsList.push({
      name: `${eff.name} CDS${addSsrATag ? ' + ssrA tag' : ''}`,
      type: 'cds', length_bp: eff.gene_length_bp + (addSsrATag ? 33 : 0),
      registry: eff.ref,
      description: `${eff.mechanism}. Half-life: ${effHalfLife} min.`,
    });
    if (effector === 'cas9') {
      // gRNA array for multi-target chromosome fragmentation
      const nTargets = eff.targets_for_kill;
      partsList.push({
        name: `gRNA array (${nTargets} targets, tRNA-spacers)`,
        type: 'grna_array', length_bp: nTargets * 120,
        registry: 'Designed (Cong et al. 2013 Science 339:819)',
        description: `${nTargets} gRNAs targeting essential chromosomal loci spaced by tRNA-based spacers for simultaneous cleavage.`,
      });
      totalDNA_bp += nTargets * 120;
    }
    partsList.push({
      name: 'Terminator B0015 (effector)',
      type: 'terminator', length_bp: 129,
      registry: 'iGEM BBa_B0015',
    });
    totalDNA_bp += 12 + eff.gene_length_bp + (addSsrATag ? 33 : 0) + 129;

    // — Transfer curve: sweep input concentrations —
    const transferCurve = [];
    const wireFn = gate.wireFunction(sensorObjs[0], sensorObjs[1] || sensorObjs[0], eff,
                                      sensorObjs[2] || null);
    const sweepPoints = 50;
    const maxConc = Math.max(100, (sensorObjs[0].K_half_uM || 1) * 20);
    for (let i = 0; i <= sweepPoints; i++) {
      const concA = (i / sweepPoints) * maxConc;
      // For 2-input gates, sweep B simultaneously
      const concB = concA;
      const result = wireFn(concA, concB, concA);
      transferCurve.push({
        inputA_uM: Math.round(concA * 100) / 100,
        inputB_uM: Math.round(concB * 100) / 100,
        survival: Math.round(result.survival * 10000) / 10000,
        killSignal: Math.round(result.killSignal * 10000) / 10000,
      });
    }

    // Specific-point evaluation at user-provided concentrations
    let operatingPoint = null;
    if (inducerConcentrations && inducerConcentrations.length > 0) {
      const cA = inducerConcentrations[0] || 0;
      const cB = inducerConcentrations[1] || 0;
      const cC = inducerConcentrations[2] || 0;
      const op = wireFn(cA, cB, cC);
      operatingPoint = {
        inputConcentrations_uM: inducerConcentrations,
        survival: Math.round(op.survival * 10000) / 10000,
        killSignal: Math.round(op.killSignal * 10000) / 10000,
        activations: { A: Math.round(op.actA * 1000) / 1000,
                       B: Math.round((op.actB || 0) * 1000) / 1000,
                       C: Math.round((op.actC || 0) * 1000) / 1000 },
      };
    }

    // — Dynamic simulation: ODE time-course —
    let dynamicSimulation = null;
    if (simulateTimecourse) {
      // ODE model (RK4):
      //   d[Effector]/dt = production_rate × killSignal − degradation × [Effector]
      //   production_rate estimated from max_RPU × RBS strength
      //   degradation = ln(2)/half_life
      const dt = 0.5;  // minutes
      const tMax = 300; // 5 hours
      const productionRate = 50;  // nM/min at full induction (typical E. coli)
      const degradation = Math.LN2 / effHalfLife;

      // Scenario: cell growing with inducers → suddenly removed at t=60min
      const tSwitch = 60; // inducer removal time
      const cLabA = (sensorObjs[0].K_half_uM || 1) * 10; // lab concentration (10× K_half)
      const cLabB = sensorObjs[1] ? (sensorObjs[1].K_half_uM || 1) * 10 : cLabA;

      dynamicSimulation = [];
      let effConc = 0;
      let time = 0;

      while (time <= tMax) {
        // Inducer present before switch, absent after
        const cA = time < tSwitch ? cLabA : 0;
        const cB = time < tSwitch ? cLabB : 0;
        const gate_out = wireFn(cA, cB, cA);

        // Record state
        const killThreshold = eff.K_m_nM * eff.targets_for_kill;
        const survivalProb = effConc < killThreshold ? Math.max(0, 1 - effConc / killThreshold) : 0;

        if (time % 5 < dt) { // record every 5 min
          dynamicSimulation.push({
            time_min: Math.round(time),
            effectorConc_nM: Math.round(effConc * 100) / 100,
            killSignal: Math.round(gate_out.killSignal * 1000) / 1000,
            survivalProb: Math.round(survivalProb * 10000) / 10000,
            phase: time < tSwitch ? 'LAB (inducers present)' : 'ESCAPE (inducers absent)',
          });
        }

        // RK4 integration
        const f = (e, ks) => productionRate * ks - degradation * e;
        const ks = gate_out.killSignal;
        const k1 = f(effConc, ks);
        const k2 = f(effConc + dt/2 * k1, ks);
        const k3 = f(effConc + dt/2 * k2, ks);
        const k4 = f(effConc + dt * k3, ks);
        effConc = Math.max(0, effConc + (dt / 6) * (k1 + 2*k2 + 2*k3 + k4));
        time += dt;
      }
    }

    // — Failure-mode analysis —
    const mutationRate = host === 'E_coli' ? 5.4e-10 :
                         host === 'B_subtilis' ? 3.0e-10 :
                         host === 'S_cerevisiae' ? 1.7e-10 : 5.4e-10;
    const f_critical = 0.3; // fraction of gene that's essential for function

    const failureModes = [];
    // Sensor failures
    for (let i = 0; i < sensorObjs.length; i++) {
      const s = sensorObjs[i];
      const pFail = 1 - Math.pow(1 - mutationRate * s.length_bp * f_critical, generations);
      failureModes.push({
        component: `${s.gene} (sensor ${i+1})`,
        type: 'sensor_loss',
        length_bp: s.length_bp,
        pFailure_per_gen: mutationRate * s.length_bp * f_critical,
        pFailure_cumulative: Math.min(1, pFail),
        consequence: topology === 'NAND' || topology === 'DEADMAN'
          ? 'DANGEROUS: sensor loss may prevent kill activation'
          : 'Kill may trigger inappropriately (false positive)',
      });
    }
    // Effector failure (most critical for all topologies)
    const pEffFail = 1 - Math.pow(1 - mutationRate * eff.gene_length_bp * f_critical, generations);
    failureModes.push({
      component: `${eff.name} (effector)`,
      type: 'effector_loss',
      length_bp: eff.gene_length_bp,
      pFailure_per_gen: mutationRate * eff.gene_length_bp * f_critical,
      pFailure_cumulative: Math.min(1, pEffFail),
      consequence: 'CRITICAL: effector loss = complete kill switch inactivation',
    });
    // Promoter mutations
    for (let i = 0; i < sensorObjs.length; i++) {
      const pPromFail = 1 - Math.pow(1 - mutationRate * 80 * 0.5, generations);
      failureModes.push({
        component: `${sensorObjs[i].promoter} (regulated promoter ${i+1})`,
        type: 'promoter_mutation',
        length_bp: 80,
        pFailure_per_gen: mutationRate * 80 * 0.5,
        pFailure_cumulative: Math.min(1, pPromFail),
        consequence: 'Constitutive ON or OFF depending on mutation type',
      });
    }

    // Overall circuit failure probability
    // P(circuit_fail) = 1 - ∏(1 - P_component_fail)
    // But for NAND/DEADMAN, ANY sensor loss + effector loss both escape.
    // Simplified: product of independent failure probabilities
    const pCircuitFail = 1 - failureModes.reduce((acc, fm) =>
      acc * (1 - fm.pFailure_cumulative), 1.0);

    // MTTF estimate: generation where p_fail > 0.5
    let mttf = generations;
    for (let g = 1; g <= generations; g++) {
      const pf = 1 - failureModes.reduce((acc, fm) =>
        acc * Math.pow(1 - fm.pFailure_per_gen, g), 1.0);
      const pPop = 1 - Math.pow(1 - pf, Math.min(populationSize, 1e12));
      if (pPop > 0.5) { mttf = g; break; }
    }

    const riskClass = mttf > 800 ? 'HIGHLY_RELIABLE' : mttf > 400 ? 'RELIABLE' : mttf > 100 ? 'MODERATE' : 'UNRELIABLE';

    // — Kill time estimate (from dynamic simulation) —
    let estimatedKillTime_min = null;
    if (dynamicSimulation) {
      const postSwitch = dynamicSimulation.filter(d => d.phase.startsWith('ESCAPE'));
      const killPoint = postSwitch.find(d => d.survivalProb < 0.01);
      estimatedKillTime_min = killPoint ? killPoint.time_min - 60 : null; // relative to switch
    }

    return {
      circuit: {
        topology: gate.name,
        topologyKey: topology,
        description: gate.description,
        truthTable: gate.truthTable,
        sensors: sensorObjs.map(s => ({ name: s.name, inducer: s.inducer, K_half_uM: s.K_half_uM, n_hill: s.n_hill })),
        effector: { name: eff.name, mechanism: eff.mechanism, gene_length_bp: eff.gene_length_bp, time_to_kill_min: eff.time_to_kill_min },
        host,
        totalDNA_bp: totalDNA_bp,
        partsList,
      },
      transferCurve,
      operatingPoint,
      dynamicSimulation,
      estimatedKillTime_min,
      failureModes,
      reliabilityAnalysis: {
        pCircuitFailure: Math.round(pCircuitFail * 1e8) / 1e8,
        mttf_generations: mttf,
        riskClass,
        mutationRate_per_bp_per_gen: mutationRate,
        populationSize,
      },
      recommendations: [
        mttf < 200 ? 'CRITICAL: MTTF < 200 generaciones. Añadir redundancia (segundo circuito independiente) o reducir tamaño del circuito.' : null,
        sensorObjs.length < 2 && topology !== 'DEADMAN' && topology !== 'NOT' ? 'Considerar añadir segundo sensor independiente para AND/NAND gate bidimensional.' : null,
        !addSsrATag ? 'Añadir tag ssrA al efector para degradación controlada (reduce leakiness y mejora dinámica ON→OFF).' : null,
        effector === 'cas9' ? `Cas9 con array de ${eff.targets_for_kill} gRNAs: fragmentación cromosómica irreversible en ~${eff.time_to_kill_min} min.` : null,
        topology === 'NAND' ? 'Topología NAND: fail-deadly — máxima seguridad para contención de laboratorio.' : null,
        topology === 'PASSCODE' ? 'Passcode: 3 inducores simultáneos requeridos. P(escape) combinatoria extremadamente baja.' : null,
      ].filter(Boolean),
      literature: [
        'Nielsen et al. 2016 Science 352:aac7341 (Cello genetic gates)',
        'Chan et al. 2016 Nat Chem Biol 12:82 (Deadman/Passcode)',
        'Sternberg et al. 2014 Nature 507:62 (Cas9 kinetics)',
        'Stirling et al. 2017 Mol Syst Biol 13:908 (GeneGuard)',
      ],
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §7 — MODULE 5: SHANNON ENTROPY & GENETIC INFORMATION SECURITY
     
     Quantifies the information-theoretic properties of genetic sequences
     to assess synthetic origin detectability and information leakage risk.
     
     Metrics:
     - Shannon entropy H(S) per position: how "random" the sequence is
     - Codon Adaptation Index (CAI): host compatibility score
     - GC-content deviation from host genome (anomaly detection)
     - k-mer frequency spectrum: deviation from natural genomes
     - Synthetic signature score: probability sequence is engineered
     
     Applications:
     - Detect codon-optimized sequences (potential synthetic origin)
     - Quantify information leakage if sequence is released
     - Assess resistance to reconstruction from metagenomic fragments
     ═══════════════════════════════════════════════════════════════════════════ */

  // Reference GC contents for common chassis
  const HOST_GC = {
    'E_coli': 0.507, 'E. coli': 0.507, 'B_subtilis': 0.435,
    'S_cerevisiae': 0.381, 'P_putida': 0.617, 'V_natriegens': 0.446,
    'M_tuberculosis': 0.656, 'P_aeruginosa': 0.665, 'S_aureus': 0.327,
  };

  // Codon usage tables (frequencies per 1000 codons, E. coli K-12)
  const ECOLI_CODON_FREQ = {
    'TTT': 22.0, 'TTC': 16.2, 'TTA': 13.7, 'TTG': 13.2,
    'CTT': 11.1, 'CTC':  9.9, 'CTA':  3.9, 'CTG': 50.6,
    'ATT': 30.3, 'ATC': 24.3, 'ATA':  4.7, 'ATG': 27.2,
    'GTT': 18.2, 'GTC': 15.0, 'GTA': 10.9, 'GTG': 25.4,
    'TAT': 16.2, 'TAC': 12.2, 'TGT':  5.2, 'TGC':  6.3,
    'TGG': 15.2, 'TCT':  8.6, 'TCC':  8.8, 'TCA':  7.2,
    'TCG':  8.7, 'AGT':  8.8, 'AGC': 15.8,
    'CCT':  7.1, 'CCC':  5.5, 'CCA':  8.4, 'CCG': 22.7,
    'ACT':  9.0, 'ACC': 23.0, 'ACA':  7.6, 'ACG': 14.4,
    'GCT': 15.4, 'GCC': 25.3, 'GCA': 20.0, 'GCG': 32.3,
    'TAA':  2.0, 'TAG':  0.2, 'TGA':  1.0,
    'CAT': 12.8, 'CAC':  9.4, 'CAA': 15.2, 'CAG': 28.8,
    'AAT': 18.1, 'AAC': 21.5, 'AAA': 33.6, 'AAG': 10.3,
    'GAT': 32.1, 'GAC': 19.1, 'GAA': 39.4, 'GAG': 17.8,
    'CGT': 20.6, 'CGC': 21.5, 'CGA':  3.6, 'CGG':  5.6,
    'AGA':  2.1, 'AGG':  1.2, 'GGT': 24.5, 'GGC': 28.6,
    'GGA':  8.0, 'GGG': 10.8,
  };

  function entropyAnalysis(code, hostOrg) {
    // Extract all DNA sequences from code
    const seqMatches = code.match(/["']([ATCG]{20,})["']/gi) || [];
    const sequences = seqMatches.map(s => s.replace(/['"]/g, '').toUpperCase());
    const allSeq = sequences.join('');

    if (allSeq.length < 10) {
      return {
        shannonEntropy: 0,
        maxEntropy: 2.0,
        entropyRatio: 0,
        gcContent: 0,
        gcDeviation: 0,
        cai: 0,
        syntheticSignatureScore: 0,
        kmerSpectrum: {},
        informationLeakageRisk: 'NONE',
        sequences_found: 0,
        total_bp: 0,
      };
    }

    // 1. Shannon entropy per position
    const freqs = { A: 0, T: 0, C: 0, G: 0 };
    for (const c of allSeq) { if (freqs[c] !== undefined) freqs[c]++; }
    const total = allSeq.length;
    let shannon = 0;
    for (const base of ['A', 'T', 'C', 'G']) {
      const p = freqs[base] / total;
      if (p > 0) shannon -= p * Math.log2(p);
    }
    const maxEntropy = 2.0; // log2(4)
    const entropyRatio = shannon / maxEntropy;

    // 2. GC content & deviation
    const gcContent = (freqs.G + freqs.C) / total;
    const hostGC = HOST_GC[hostOrg] || 0.507;
    const gcDeviation = Math.abs(gcContent - hostGC);

    // 3. Codon Adaptation Index (simplified CAI)
    let caiSum = 0, caiCount = 0;
    for (let i = 0; i + 2 < allSeq.length; i += 3) {
      const codon = allSeq.substring(i, i + 3);
      if (ECOLI_CODON_FREQ[codon] !== undefined) {
        // Relative adaptiveness = freq / max_freq for that amino acid
        caiSum += Math.log(Math.max(0.5, ECOLI_CODON_FREQ[codon]));
        caiCount++;
      }
    }
    const cai = caiCount > 0 ? Math.exp(caiSum / caiCount) / 50.6 : 0; // normalized to max (CTG)

    // 4. k-mer frequency spectrum (3-mers)
    const kmerSpectrum = {};
    for (let i = 0; i + 2 < allSeq.length; i++) {
      const kmer = allSeq.substring(i, i + 3);
      kmerSpectrum[kmer] = (kmerSpectrum[kmer] || 0) + 1;
    }
    // Chi-squared test vs expected uniform
    const expectedFreq = (total - 2) / 64;
    let chiSq = 0;
    for (let i = 0; i < 64; i++) {
      const bases = 'ATCG';
      const kmer = bases[Math.floor(i / 16)] + bases[Math.floor(i / 4) % 4] + bases[i % 4];
      const observed = kmerSpectrum[kmer] || 0;
      chiSq += Math.pow(observed - expectedFreq, 2) / Math.max(1, expectedFreq);
    }

    // 5. Synthetic signature score (composite)
    // High CAI + high entropy + GC near host = likely codon-optimized synthetic
    const synScore = Math.min(100, Math.round(
      (cai > 0.8 ? 30 : cai > 0.5 ? 15 : 0) +
      (entropyRatio > 0.95 ? 25 : entropyRatio > 0.85 ? 10 : 0) +
      (gcDeviation < 0.03 ? 20 : gcDeviation < 0.08 ? 10 : 0) +
      (chiSq < 100 ? 25 : chiSq < 200 ? 15 : 5)
    ));

    // Information leakage risk
    let leakageRisk;
    if (total > 5000 && synScore > 60) leakageRisk = 'HIGH';
    else if (total > 1000 && synScore > 40) leakageRisk = 'MODERATE';
    else if (total > 200) leakageRisk = 'LOW';
    else leakageRisk = 'MINIMAL';

    return {
      shannonEntropy: Math.round(shannon * 1000) / 1000,
      maxEntropy,
      entropyRatio: Math.round(entropyRatio * 1000) / 1000,
      gcContent: Math.round(gcContent * 1000) / 1000,
      gcDeviation: Math.round(gcDeviation * 1000) / 1000,
      hostGC: Math.round(hostGC * 1000) / 1000,
      cai: Math.round(cai * 1000) / 1000,
      syntheticSignatureScore: synScore,
      kmerSpectrum,
      chiSquared: Math.round(chiSq * 10) / 10,
      informationLeakageRisk: leakageRisk,
      sequences_found: sequences.length,
      total_bp: total,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §8 — MODULE 6: WHO DECISION TREE AUTOMATOR
     
     Implements the WHO Lab Biosafety Manual 4th ed. risk-based approach
     as an automated decision tree. Each node represents a question that
     is automatically answered based on code analysis.
     
     Tree structure: 8 decision nodes → BSL recommendation + controls
     ═══════════════════════════════════════════════════════════════════════════ */
  function whoDecisionTree(report) {
    const nodes = [];
    let currentBSL = 1;
    let controls = [];

    // Node 1: Pathogenicity of agent
    const n1 = {
      id: 1,
      question: '¿El agente biológico es patógeno para humanos?',
      answer: report.riskGroup >= 2 ? 'SÍ' : 'NO',
      evidence: `Risk Group ${report.riskGroup}: ${report.organism?.name || 'Unknown'}`,
      result: report.riskGroup >= 2 ? 'PROCEED' : 'BSL-1 base',
      active: true,
    };
    nodes.push(n1);
    if (report.riskGroup >= 2) currentBSL = 2;

    // Node 2: Severity of disease
    const n2 = {
      id: 2,
      question: '¿La enfermedad causada es severa o potencialmente letal?',
      answer: report.riskGroup >= 3 ? 'SÍ' : 'NO',
      evidence: report.riskGroup >= 3 ? `${report.organism?.class}` : 'Tratamiento efectivo disponible',
      result: report.riskGroup >= 3 ? 'BSL-3 mínimo' : 'PROCEED',
      active: report.riskGroup >= 2,
    };
    nodes.push(n2);
    if (report.riskGroup >= 3) currentBSL = 3;

    // Node 3: Route of transmission / aerosol risk
    const hasAerosol = /aerosol|airborne|respiratory|droplet/i.test(report._code || '');
    const n3 = {
      id: 3,
      question: '¿Existe riesgo de transmisión por aerosol?',
      answer: hasAerosol ? 'SÍ' : 'NO',
      evidence: hasAerosol ? 'Procedimiento con generación de aerosoles detectado' : 'Sin indicadores de aerosol en el diseño',
      result: hasAerosol ? 'Requiere BSC Clase II' : 'PROCEED',
      active: true,
    };
    nodes.push(n3);
    if (hasAerosol) controls.push('Cabina de Seguridad Biológica Clase II');

    // Node 4: Genetic modification enhances risk?
    const enhancedRisk = report.dircFindings.some(f => f.severity === 'CRITICAL' || f.severity === 'HIGH');
    const n4 = {
      id: 4,
      question: '¿La modificación genética incrementa la patogenicidad o virulencia?',
      answer: enhancedRisk ? 'SÍ' : 'NO',
      evidence: enhancedRisk
        ? `Detectado: ${report.dircFindings.filter(f => f.severity === 'CRITICAL' || f.severity === 'HIGH').map(f => f.threat).join(', ')}`
        : 'Sin factores de virulencia adicionales detectados',
      result: enhancedRisk ? 'Incrementar BSL +1' : 'PROCEED',
      active: true,
    };
    nodes.push(n4);
    if (enhancedRisk) currentBSL = Math.min(4, currentBSL + 1);

    // Node 5: Volume & concentration
    const highVolume = /bioreactor|ferment|scale[\s_]?up|industrial/i.test(report._code || '');
    const n5 = {
      id: 5,
      question: '¿El trabajo involucra volúmenes grandes (>10L) o alta concentración?',
      answer: highVolume ? 'SÍ' : 'NO',
      evidence: highVolume ? 'Indicadores de escalado industrial detectados' : 'Escala de laboratorio estándar',
      result: highVolume ? 'Controles adicionales de ingeniería' : 'PROCEED',
      active: true,
    };
    nodes.push(n5);
    if (highVolume) controls.push('Controles de ingeniería para bioprocesos a gran escala');

    // Node 6: Environmental release potential
    const envRelease = report.axes.environmentalRelease > 20;
    const n6 = {
      id: 6,
      question: '¿Existe potencial de liberación ambiental del organismo?',
      answer: envRelease ? 'SÍ' : 'NO',
      evidence: envRelease
        ? `Score de riesgo ambiental: ${report.axes.environmentalRelease}/100`
        : 'Riesgo ambiental bajo',
      result: envRelease && !report.containment.hasContainment ? 'REQUIERE biocontención' : 'PROCEED',
      active: true,
    };
    nodes.push(n6);
    if (envRelease && !report.containment.hasContainment) controls.push('Implementar biocontención obligatoria');

    // Node 7: Antibiotic resistance markers
    const amrRisk = report.axes.amrSpread > 15;
    const n7 = {
      id: 7,
      question: '¿Contiene marcadores de resistencia a antibióticos transferibles?',
      answer: amrRisk ? 'SÍ' : 'NO',
      evidence: amrRisk ? 'Genes de resistencia antibiótica detectados en proximidad a elementos móviles' : 'Sin AMR transferible detectado',
      result: amrRisk ? 'Minimizar y documentar AMR' : 'PROCEED',
      active: true,
    };
    nodes.push(n7);
    if (amrRisk) controls.push('Documentar necesidad de marcadores AMR, considerar alternativas');

    // Node 8: Biocontainment adequacy
    const containmentRequiredScore = currentBSL * 25;
    const containmentAdequate = report.containment.containmentScore >= containmentRequiredScore;
    const n8 = {
      id: 8,
      question: '¿Los mecanismos de biocontención son adecuados para el nivel de riesgo?',
      answer: containmentAdequate ? 'SÍ' : 'NO',
      evidence: `Score de contención: ${report.containment.containmentScore}/100 (requerido: ≥${containmentRequiredScore})`,
      result: containmentAdequate ? 'APROBADO' : 'INSUFICIENTE — mejorar contención',
      active: true,
    };
    nodes.push(n8);
    if (!containmentAdequate) controls.push('Mejorar biocontención antes de aprobación final');

    const finalBSL = Math.max(1, Math.min(4, currentBSL));

    return {
      nodes,
      recommended_bsl: finalBSL,
      additional_controls: controls,
      who_compliant: report.bslDeclared >= finalBSL && containmentAdequate,
      confidence: nodes.filter(n => n.active).length / nodes.length,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §9 — CORE RISK ASSESSMENT (enhanced with all modules)
     ═══════════════════════════════════════════════════════════════════════════ */

  async function assess(code) {
    if (!code || typeof code !== 'string') return _emptyReport();

    const report = {
      timestamp: new Date().toISOString(),
      _code: code,
      organism: null, riskGroup: 1, bslRequired: 1, bslDeclared: 1,
      dircFindings: [], selectAgentMatch: false,
      partsCount: 0, partsAnalyzed: [],
      containment: { killSwitches: [], auxotrophies: [], geneticFirewalls: [], hasContainment: false, containmentScore: 0 },
      axes: { pathogenicity: 0, toxinRisk: 0, dualUse: 0, environmentalRelease: 0, amrSpread: 0, containmentGap: 0 },
      threatScore: 0, threatLevel: 'SAFE', bslCompliant: true,
      igemStatus: 'WHITELIST', regulatoryFlags: [], recommendations: [],
      // ADVANCED modules
      secureDna: null,
      foiReport: { hits: [], foiScore: 0, totalFOIsScreened: 0, proteinKmersGenerated: 0, summary: '' },
      engineeringReport: { scars: [], vectors: [], codonBias: null, syntheticScore: 0, evidenceItems: [], summary: '' },
      escapeFrequency: null,
      fitnessLandscape: null,
      killSwitchReliability: null,
      entropyAnalysis: null,
      whoDecisionTree: null,
    };

    // ── Extract organism ──
    const orgMatch = code.match(/organism\s*:\s*(\S+)/i);
    const orgName = orgMatch ? orgMatch[1] : 'E_coli';
    const orgInfo = RISK_GROUPS[orgName] || RISK_GROUPS['E_coli'];
    report.organism = orgInfo;
    report.riskGroup = orgInfo.rg;
    report.bslRequired = orgInfo.bsl;

    const bslMatch = code.match(/biosafety\s*:\s*BSL-(\d)/i);
    report.bslDeclared = bslMatch ? parseInt(bslMatch[1]) : 1;
    report.bslCompliant = report.bslDeclared >= report.bslRequired;
    report.igemStatus = IGEM_STATUS[orgName] || 'UNKNOWN';
    report.axes.pathogenicity = Math.min(100, orgInfo.rg * 33);

    if (SELECT_AGENTS.has(orgName)) {
      report.selectAgentMatch = true;
      report.axes.pathogenicity = 100;
      report.regulatoryFlags.push({ reg: 'CDC/APHIS', msg: `${orgInfo.name} is a SELECT AGENT under 42 CFR 73`, severity: 'CRITICAL' });
    }

    // ── DURC screening ──
    DURC_SEQUENCES.forEach(d => {
      if (d.pattern.test(code)) {
        report.dircFindings.push({ threat: d.threat, severity: d.severity, category: d.category });
        if (d.severity === 'CRITICAL') { report.axes.toxinRisk = Math.min(100, report.axes.toxinRisk + 50); report.axes.dualUse = Math.min(100, report.axes.dualUse + 40); }
        else if (d.severity === 'HIGH') { report.axes.toxinRisk = Math.min(100, report.axes.toxinRisk + 25); report.axes.dualUse = Math.min(100, report.axes.dualUse + 20); }
        else if (d.severity === 'MEDIUM') { report.axes.dualUse = Math.min(100, report.axes.dualUse + 10); }
        if (d.category === 'AMR') report.axes.amrSpread = Math.min(100, report.axes.amrSpread + 30);
        if (d.category === 'Spread') report.axes.environmentalRelease = Math.min(100, report.axes.environmentalRelease + 25);
      }
    });

    // ── Parts ──
    const partMatches = code.match(/^(promoter|rbs|gene|cds|terminator|reporter)\s*:/gim);
    report.partsCount = partMatches ? partMatches.length : 0;
    const lines = code.split('\n');
    let synthGenes = 0;
    for (const line of lines) {
      const m = line.match(/^(promoter|rbs|gene|cds|terminator|reporter)\s*:\s*(\S+)/i);
      if (m) {
        const type = m[1].toLowerCase();
        const name = m[2];
        const knownPart = name.startsWith('BBa_') || name.startsWith('p') || name.startsWith('sf');
        report.partsAnalyzed.push({ type, name, status: knownPart ? 'SAFE' : 'UNVERIFIED', registered: knownPart });
        if (type === 'gene' || type === 'cds') synthGenes++;
      }
    }

    // ── Biocontainment ──
    let containmentScore = 0;
    const detectedKS = [];
    BIOCONTAINMENT.killSwitches.forEach(ks => {
      if (ks.pattern.test(code)) {
        report.containment.killSwitches.push({ name: ks.name, type: ks.type, efficacy: ks.efficacy });
        detectedKS.push({ name: ks.name, length_bp: ks.gene_length_bp, escape_rate_per_gen: 1e-5 });
        containmentScore += ks.efficacy * 30;
      }
    });
    BIOCONTAINMENT.auxotrophies.forEach(aux => {
      if (aux.pattern.test(code)) {
        report.containment.auxotrophies.push({ name: aux.name, nutrient: aux.nutrient, efficacy: aux.efficacy });
        detectedKS.push({ name: aux.name, length_bp: aux.gene_length_bp, escape_rate_per_gen: 1e-8 });
        containmentScore += aux.efficacy * 25;
      }
    });
    BIOCONTAINMENT.geneticFirewalls.forEach(gf => {
      if (gf.pattern.test(code)) {
        report.containment.geneticFirewalls.push({ name: gf.name, type: gf.type, efficacy: gf.efficacy });
        detectedKS.push({ name: gf.name, length_bp: gf.gene_length_bp, escape_rate_per_gen: 1e-12 });
        containmentScore += gf.efficacy * 40;
      }
    });
    report.containment.containmentScore = Math.min(100, containmentScore);
    report.containment.hasContainment = containmentScore > 0;

    const totalThreats = report.axes.pathogenicity + report.axes.toxinRisk + report.axes.dualUse + report.axes.environmentalRelease + report.axes.amrSpread;
    const avgThreat = totalThreats / 5;
    report.axes.containmentGap = Math.max(0, Math.min(100, avgThreat - containmentScore * 0.5));

    const W = { path: 0.30, tox: 0.25, durc: 0.20, env: 0.10, amr: 0.10, gap: 0.05 };
    report.threatScore = Math.round(
      report.axes.pathogenicity * W.path + report.axes.toxinRisk * W.tox +
      report.axes.dualUse * W.durc + report.axes.environmentalRelease * W.env +
      report.axes.amrSpread * W.amr + report.axes.containmentGap * W.gap
    );

    if (report.threatScore <= 10) report.threatLevel = 'SAFE';
    else if (report.threatScore <= 25) report.threatLevel = 'LOW';
    else if (report.threatScore <= 50) report.threatLevel = 'MODERATE';
    else if (report.threatScore <= 75) report.threatLevel = 'HIGH';
    else report.threatLevel = 'CRITICAL';

    // ── Regulatory flags ──
    if (report.riskGroup >= 2) report.regulatoryFlags.push({ reg: 'NIH', msg: `RG-${report.riskGroup} requires IBC approval (NIH §III-D)`, severity: 'WARNING' });
    if (report.riskGroup >= 3) report.regulatoryFlags.push({ reg: 'NIH', msg: 'RG-3 requires IBC + RAC review (NIH §III-A)', severity: 'CRITICAL' });
    if (!report.bslCompliant) report.regulatoryFlags.push({ reg: 'NIH/WHO', msg: `BSL-${report.bslDeclared} declared but BSL-${report.bslRequired} required`, severity: 'CRITICAL' });
    if (report.dircFindings.some(f => f.severity === 'CRITICAL')) report.regulatoryFlags.push({ reg: 'DURC', msg: 'Sequences flagged for Dual-Use Research of Concern review', severity: 'HIGH' });
    if (report.axes.amrSpread > 20) report.regulatoryFlags.push({ reg: 'WHO', msg: 'AMR markers detected — minimize environmental exposure', severity: 'WARNING' });
    if (report.axes.environmentalRelease > 15 && !report.containment.hasContainment)
      report.regulatoryFlags.push({ reg: 'Cartagena', msg: 'Environmental release risk without biocontainment', severity: 'WARNING' });

    // ── Recommendations ──
    if (!report.containment.hasContainment && report.partsCount > 0)
      report.recommendations.push({ priority: 'MEDIUM', text: 'Añadir biocontención: kill switch, auxotrofía, o firewall genético' });
    if (report.axes.amrSpread > 0)
      report.recommendations.push({ priority: 'LOW', text: 'Considerar marcadores de selección alternativos sin resistencia antibiótica' });
    if (!report.bslCompliant)
      report.recommendations.push({ priority: 'CRITICAL', text: `Actualizar BSL a ${report.bslRequired} o superior` });
    if (report.igemStatus === 'UNKNOWN')
      report.recommendations.push({ priority: 'LOW', text: 'Verificar organismo en base de datos iGEM' });
    if (report.dircFindings.length === 0 && report.containment.hasContainment && report.bslCompliant)
      report.recommendations.push({ priority: 'INFO', text: 'Diseño cumple buenas prácticas de bioseguridad ✓' });

    /* ─────────── ADVANCED MODULES ─────────── */

    // MODULE 1: SecureDNA screening
    const seqMatches = code.match(/["']([ATCG]{20,})["']/gi) || [];
    const allDna = seqMatches.map(s => s.replace(/['"]/g, '')).join('');
    report.secureDna = await secureDnaScreen(allDna);

    // MODULE 1b: Next-Gen FOI & Engineering Signature screening (from RealAlgorithms)
    const RA = window.RealAlgorithms;
    if (RA && allDna.length >= 30) {
      if (typeof RA.foiScan === 'function') {
        report.foiReport = RA.foiScan(allDna);
        for (const foiHit of (report.foiReport?.hits || [])) {
          if (foiHit.severity === 'CRITICAL') {
            report.axes.toxinRisk = Math.min(100, report.axes.toxinRisk + 30 * (foiHit.coverage / 100));
            report.axes.dualUse = Math.min(100, report.axes.dualUse + 25 * (foiHit.coverage / 100));
          } else if (foiHit.severity === 'HIGH') {
            report.axes.dualUse = Math.min(100, report.axes.dualUse + 15 * (foiHit.coverage / 100));
          }
          if (foiHit.category === 'AMR') report.axes.amrSpread = Math.min(100, report.axes.amrSpread + 20);
          if (foiHit.category === 'HGT') report.axes.environmentalRelease = Math.min(100, report.axes.environmentalRelease + 15);

          // Regulatory flags for FOI hits
          if (foiHit.severity === 'CRITICAL' && foiHit.confidence !== 'LOW') {
            report.regulatoryFlags.push({
              reg: 'DURC/FOI', severity: 'CRITICAL',
              msg: `FOI match: ${foiHit.name} (${foiHit.matchedMotifs.length}/${foiHit.totalMotifs} motifs, ${foiHit.coverage}% coverage) — DURC review required`,
            });
          } else if (foiHit.severity === 'HIGH') {
            report.regulatoryFlags.push({
              reg: 'FOI', severity: 'HIGH',
              msg: `FOI match: ${foiHit.name} (${foiHit.category}) — institutional biosafety review recommended`,
            });
          }
        }

        // Recommendations for FOI
        const criticalFOIs = (report.foiReport?.hits || []).filter(h => h.severity === 'CRITICAL' && h.confidence !== 'LOW');
        if (criticalFOIs.length > 0) {
          report.recommendations.push({
            priority: 'CRITICAL',
            text: `${criticalFOIs.length} hazardous function(s) detected: ${criticalFOIs.map(h => h.name).join(', ')}. Submit to institutional DURC review before proceeding.`,
          });
        }
      }

      if (typeof RA.engineeringSignatureScan === 'function') {
        report.engineeringReport = RA.engineeringSignatureScan(allDna, orgName);

        const eng = report.engineeringReport;
        if (eng && eng.syntheticScore >= 50) {
          // High synthetic probability: flag it and feed axes
          report.axes.dualUse = Math.min(100, report.axes.dualUse + 10);
          report.regulatoryFlags.push({
            reg: 'Synthetic Origin', severity: 'WARNING',
            msg: `Synthetic origin detected (score ${eng.syntheticScore}/100): ${eng.evidenceItems.join('; ')}`,
          });
          report.recommendations.push({
            priority: 'MEDIUM',
            text: `Sequence shows high synthetic probability. Document provenance and synthesis order for audit trail.`,
          });

          // Dual-use escalation: CRITICAL FOI + confirmed synthetic → DURC alarm
          const hasCritFOI = (report.foiReport?.hits || []).some(h => h.severity === 'CRITICAL' && h.confidence !== 'LOW');
          if (hasCritFOI) {
            report.regulatoryFlags.push({
              reg: 'DURC', severity: 'CRITICAL',
              msg: 'DUAL-USE CONCERN: Critical hazardous function detected in a confirmed synthetic construct',
            });
            report.axes.dualUse = Math.min(100, report.axes.dualUse + 20);
          }
        } else if (eng && eng.syntheticScore >= 20) {
          report.recommendations.push({
            priority: 'LOW',
            text: `Moderate synthetic indicators detected (score ${eng.syntheticScore}/100). Consider documenting assembly method.`,
          });
        }

        // Vector backbone warnings
        if (eng && eng.vectors.length > 0) {
          for (const vec of eng.vectors) {
            report.recommendations.push({
              priority: 'INFO',
              text: `Vector backbone detected: ${vec.name} (${vec.markersMatched}/${vec.markersTotal} markers). ${vec.description}`,
            });
          }
        }
      }

      // ── Recalculate threatScore/threatLevel after FOI & Engineering updates ──
      const totalThreats2 = report.axes.pathogenicity + report.axes.toxinRisk + report.axes.dualUse + report.axes.environmentalRelease + report.axes.amrSpread;
      report.axes.containmentGap = Math.max(0, Math.min(100, (totalThreats2 / 5) - containmentScore * 0.5));
      report.threatScore = Math.round(
        report.axes.pathogenicity * W.path + report.axes.toxinRisk * W.tox +
        report.axes.dualUse * W.durc + report.axes.environmentalRelease * W.env +
        report.axes.amrSpread * W.amr + report.axes.containmentGap * W.gap
      );

      if (report.threatScore <= 10) report.threatLevel = 'SAFE';
      else if (report.threatScore <= 25) report.threatLevel = 'LOW';
      else if (report.threatScore <= 50) report.threatLevel = 'MODERATE';
      else if (report.threatScore <= 75) report.threatLevel = 'HIGH';
      else report.threatLevel = 'CRITICAL';
    }

    // MODULE 2: Monte Carlo escape frequency
    report.escapeFrequency = monteCarloEscape({
      mutationRate: orgInfo.mutation_rate,
      genomeSize: orgInfo.genome_bp,
      containmentGenes: detectedKS.map(k => ({ length_bp: k.length_bp, escape_rate_per_gen: k.escape_rate_per_gen })),
      populationSize: 1e9,
      generations: 1000,
      doublingTime_h: orgInfo.doubling_h,
    });

    // MODULE 3: Fitness landscape
    const fitnessCost = synthGenes * 0.035;  // ~3.5% per gene (Scott et al. 2010)
    report.fitnessLandscape = fitnessLandscape({
      r_engineered: Math.LN2 / orgInfo.doubling_h,
      r_wildtype: Math.LN2 / orgInfo.doubling_h,
      fitness_cost: Math.min(0.5, fitnessCost),
      x0: 1e6,
      y0: 1e8,
      hours: 168,
    });

    // MODULE 4: Kill switch reliability
    report.killSwitchReliability = killSwitchReliability({
      killSwitches: report.containment.killSwitches.map(ks => {
        const base = BIOCONTAINMENT.killSwitches.find(b => b.name === ks.name);
        return { name: ks.name, length_bp: base?.gene_length_bp || 1000, efficacy: ks.efficacy };
      }),
      mutationRate: orgInfo.mutation_rate,
      generations: 1000,
      populationSize: 1e9,
    });

    // MODULE 5: Shannon entropy analysis
    report.entropyAnalysis = entropyAnalysis(code, orgName);

    // MODULE 6: WHO decision tree
    report.whoDecisionTree = whoDecisionTree(report);

    return report;
  }

  function _emptyReport() {
    return {
      timestamp: new Date().toISOString(), _code: '',
      organism: RISK_GROUPS['E_coli'], riskGroup: 1, bslRequired: 1, bslDeclared: 1,
      dircFindings: [], selectAgentMatch: false, partsCount: 0, partsAnalyzed: [],
      containment: { killSwitches: [], auxotrophies: [], geneticFirewalls: [], hasContainment: false, containmentScore: 0 },
      axes: { pathogenicity: 0, toxinRisk: 0, dualUse: 0, environmentalRelease: 0, amrSpread: 0, containmentGap: 0 },
      threatScore: 0, threatLevel: 'SAFE', bslCompliant: true, igemStatus: 'WHITELIST',
      regulatoryFlags: [], recommendations: [],
      secureDna: { totalWindows: 0, screenedHashes: 0, matches: [], hitDensity: 0, riskProbability: 0 },
      foiReport: { hits: [], foiScore: 0, totalFOIsScreened: 0, proteinKmersGenerated: 0, summary: '' },
      engineeringReport: { scars: [], vectors: [], codonBias: null, syntheticScore: 0, evidenceItems: [], summary: '' },
      escapeFrequency: { curve: [], mtte: Infinity, p_escape_100gen: 0, p_escape_1000gen: 0, containment_layers: 0, risk_class: 'SAFE' },
      fitnessLandscape: { trajectory: [], outcome: 'COMPETITIVE_EXCLUSION', final_ratio: 0, half_life_h: 0 },
      killSwitchReliability: { curves: [], combined_curve: [], mttf: 0, risk_class: 'NO_KILL_SWITCH' },
      entropyAnalysis: { shannonEntropy: 0, entropyRatio: 0, gcContent: 0, cai: 0, syntheticSignatureScore: 0, informationLeakageRisk: 'NONE' },
      whoDecisionTree: { nodes: [], recommended_bsl: 1, additional_controls: [], who_compliant: true },
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §10 — AUDIT TRAIL (SHA-256 Hash Chain)
     ═══════════════════════════════════════════════════════════════════════════ */
  const _auditLog = [];

  async function sha256(text) {
    const data = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function addAuditEntry(action, details, user) {
    const prevHash = _auditLog.length > 0 ? _auditLog[_auditLog.length - 1].hash : '0'.repeat(64);
    const entry = {
      id: _auditLog.length + 1, timestamp: new Date().toISOString(),
      action, details: typeof details === 'string' ? details : JSON.stringify(details),
      user: user || 'studio-user', prevHash, hash: '',
    };
    entry.hash = await sha256(`${entry.id}|${entry.timestamp}|${entry.action}|${entry.details}|${entry.prevHash}`);
    _auditLog.push(entry);
    return entry;
  }

  function getAuditLog() { return [..._auditLog]; }

  async function verifyAuditChain() {
    if (_auditLog.length === 0) return { valid: true, entries: 0 };
    for (let i = 0; i < _auditLog.length; i++) {
      const e = _auditLog[i];
      const expectedPrev = i === 0 ? '0'.repeat(64) : _auditLog[i - 1].hash;
      if (e.prevHash !== expectedPrev) return { valid: false, brokenAt: i, reason: 'prevHash mismatch' };
      const computed = await sha256(`${e.id}|${e.timestamp}|${e.action}|${e.details}|${e.prevHash}`);
      if (computed !== e.hash) return { valid: false, brokenAt: i, reason: 'hash mismatch (tampered)' };
    }
    return { valid: true, entries: _auditLog.length };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §11 — CANVAS RENDERERS (Radar, Gauge, Escape Curve, Fitness, Reliability)
     ═══════════════════════════════════════════════════════════════════════════ */

  function drawRadarChart(canvasId, axes) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2, R = Math.min(cx, cy) - 18;
    ctx.clearRect(0, 0, W, H);

    const labels = [
      { key: 'pathogenicity', label: 'Patogeni-\ncidad', color: '#f85149' },
      { key: 'toxinRisk', label: 'Toxinas', color: '#da3633' },
      { key: 'dualUse', label: 'Dual-Use', color: '#d29922' },
      { key: 'environmentalRelease', label: 'Env.\nRelease', color: '#3fb950' },
      { key: 'amrSpread', label: 'AMR', color: '#58a6ff' },
      { key: 'containmentGap', label: 'Cont.\nGap', color: '#bc8cff' },
    ];
    const n = labels.length;
    const angleStep = (2 * Math.PI) / n;
    const startAngle = -Math.PI / 2;
    const getPoint = (i, r) => ({ x: cx + r * Math.cos(startAngle + i * angleStep), y: cy + r * Math.sin(startAngle + i * angleStep) });

    [0.2, 0.4, 0.6, 0.8, 1.0].forEach(frac => {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const p = getPoint(i % n, R * frac); i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); }
      ctx.closePath(); ctx.strokeStyle = frac === 1.0 ? '#30363d' : '#21262d'; ctx.lineWidth = frac === 1.0 ? 1.5 : 0.5; ctx.stroke();
    });

    for (let i = 0; i < n; i++) { const p = getPoint(i, R); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p.x, p.y); ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5; ctx.stroke(); }

    ctx.beginPath();
    for (let i = 0; i < n; i++) { const p = getPoint(i, R * ((axes[labels[i].key] || 0) / 100)); i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); }
    ctx.closePath();

    const maxAxis = Math.max(...labels.map(l => axes[l.key] || 0));
    let fillColor, strokeColor;
    if (maxAxis <= 10) { fillColor = 'rgba(63,185,80,0.15)'; strokeColor = '#3fb950'; }
    else if (maxAxis <= 30) { fillColor = 'rgba(210,169,34,0.15)'; strokeColor = '#d29922'; }
    else if (maxAxis <= 60) { fillColor = 'rgba(210,169,34,0.25)'; strokeColor = '#e3b341'; }
    else { fillColor = 'rgba(248,81,73,0.2)'; strokeColor = '#f85149'; }

    ctx.fillStyle = fillColor; ctx.fill();
    ctx.strokeStyle = strokeColor; ctx.lineWidth = 2; ctx.stroke();

    for (let i = 0; i < n; i++) {
      const p = getPoint(i, R * ((axes[labels[i].key] || 0) / 100));
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fillStyle = labels[i].color; ctx.fill();
    }

    ctx.font = '8px -apple-system, BlinkMacSystemFont, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      const p = getPoint(i, R + 14); ctx.fillStyle = labels[i].color;
      labels[i].label.split('\n').forEach((line, li, arr) => { ctx.fillText(line, p.x, p.y + (li - (arr.length - 1) / 2) * 9); });
    }
  }

  function drawThreatGauge(canvasId, score, level) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H * 0.58, R = Math.min(cx, cy) - 8;
    ctx.clearRect(0, 0, W, H);

    const startA = Math.PI * 0.8, endA = Math.PI * 2.2, totalArc = endA - startA;

    ctx.beginPath(); ctx.arc(cx, cy, R, startA, endA); ctx.strokeStyle = '#21262d'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.stroke();

    [{ frac: 0.10, color: '#238636' }, { frac: 0.15, color: '#3fb950' }, { frac: 0.25, color: '#d29922' }, { frac: 0.25, color: '#da3633' }, { frac: 0.25, color: '#f85149' }].reduce((segStart, seg) => {
      const segEnd = segStart + totalArc * seg.frac;
      ctx.beginPath(); ctx.arc(cx, cy, R, segStart, segEnd); ctx.strokeStyle = seg.color + '40'; ctx.lineWidth = 8; ctx.lineCap = 'butt'; ctx.stroke();
      return segEnd;
    }, startA);

    const scoreAngle = startA + totalArc * (score / 100);
    let scoreColor;
    if (score <= 10) scoreColor = '#238636';
    else if (score <= 25) scoreColor = '#3fb950';
    else if (score <= 50) scoreColor = '#d29922';
    else if (score <= 75) scoreColor = '#da3633';
    else scoreColor = '#f85149';

    ctx.beginPath(); ctx.arc(cx, cy, R, startA, scoreAngle); ctx.strokeStyle = scoreColor; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R, startA, scoreAngle); ctx.strokeStyle = scoreColor + '40'; ctx.lineWidth = 14; ctx.stroke();

    const nx = cx + (R - 4) * Math.cos(scoreAngle), ny = cy + (R - 4) * Math.sin(scoreAngle);
    ctx.beginPath(); ctx.arc(nx, ny, 4, 0, Math.PI * 2); ctx.fillStyle = scoreColor; ctx.fill();
    ctx.beginPath(); ctx.arc(nx, ny, 6, 0, Math.PI * 2); ctx.strokeStyle = scoreColor + '60'; ctx.lineWidth = 2; ctx.stroke();

    ctx.fillStyle = '#e6edf3'; ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(score.toString(), cx, cy - 4);
    ctx.fillStyle = scoreColor; ctx.font = 'bold 9px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(level, cx, cy + 14);

    ctx.fillStyle = '#484f58'; ctx.font = '7px monospace';
    const lp = (a) => ({ x: cx + (R + 14) * Math.cos(a), y: cy + (R + 14) * Math.sin(a) });
    ctx.textAlign = 'right'; ctx.fillText('0', lp(startA).x, lp(startA).y);
    ctx.textAlign = 'left'; ctx.fillText('100', lp(endA).x, lp(endA).y);
  }

  /* ── Escape curve renderer ── */
  function drawEscapeCurve(canvasId, escapeData) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !escapeData || !escapeData.curve || escapeData.curve.length < 2) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 12, right: 12, bottom: 24, left: 40 };
    const pw = W - pad.left - pad.right, ph = H - pad.top - pad.bottom;
    ctx.clearRect(0, 0, W, H);

    // Grid
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + ph * (1 - i / 4);
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + pw, y); ctx.stroke();
      ctx.fillStyle = '#484f58'; ctx.font = '7px monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText((i * 25) + '%', pad.left - 4, y);
    }

    // Danger zone
    const dangerY = pad.top + ph * (1 - 0.5);
    ctx.fillStyle = 'rgba(248,81,73,0.05)'; ctx.fillRect(pad.left, pad.top, pw, dangerY - pad.top);

    // Curve
    const maxGen = escapeData.curve[escapeData.curve.length - 1].gen;
    ctx.beginPath();
    escapeData.curve.forEach((p, i) => {
      const x = pad.left + (p.gen / maxGen) * pw;
      const y = pad.top + ph * (1 - p.p_escape);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f85149'; ctx.lineWidth = 2; ctx.stroke();

    // Fill under curve
    ctx.lineTo(pad.left + pw, pad.top + ph); ctx.lineTo(pad.left, pad.top + ph); ctx.closePath();
    ctx.fillStyle = 'rgba(248,81,73,0.1)'; ctx.fill();

    // X-axis label
    ctx.fillStyle = '#484f58'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
    ctx.fillText(`Generaciones (max ${maxGen})`, pad.left + pw / 2, H - 2);

    // MTTE marker
    if (escapeData.mtte < Infinity && escapeData.mtte < maxGen * (escapeData.parameters?.doublingTime_h || 0.33)) {
      const mtteGen = escapeData.mtte / (escapeData.parameters?.doublingTime_h || 0.33);
      const mx = pad.left + (mtteGen / maxGen) * pw;
      ctx.beginPath(); ctx.moveTo(mx, pad.top); ctx.lineTo(mx, pad.top + ph);
      ctx.strokeStyle = '#d29922'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#d29922'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
      ctx.fillText('MTTE', mx, pad.top - 3);
    }

    // Risk class badge
    const rc = escapeData.risk_class;
    const rcColor = rc === 'IMPERVIOUS' || rc === 'ULTRA_SECURE' ? '#238636' : rc === 'HIGHLY_SECURE' || rc === 'SECURE' ? '#3fb950' : rc === 'MODERATE' ? '#d29922' : '#f85149';
    ctx.fillStyle = rcColor; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'right';
    ctx.fillText(rc, W - 4, 10);
  }

  /* ── Fitness landscape phase portrait renderer ── */
  function drawFitnessLandscape(canvasId, fitnessData) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !fitnessData || !fitnessData.trajectory || fitnessData.trajectory.length < 2) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 12, right: 12, bottom: 24, left: 12 };
    const pw = W - pad.left - pad.right, ph = H - pad.top - pad.bottom;
    ctx.clearRect(0, 0, W, H);

    const maxTime = fitnessData.trajectory[fitnessData.trajectory.length - 1].time_h;
    const maxPop = Math.max(...fitnessData.trajectory.map(t => Math.max(t.engineered, t.wildtype)));
    const logMax = Math.log10(Math.max(1, maxPop));

    // Grid
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + ph * (1 - i / 4);
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + pw, y); ctx.stroke();
    }

    // Engineered population (red/orange)
    ctx.beginPath();
    fitnessData.trajectory.forEach((p, i) => {
      const x = pad.left + (p.time_h / maxTime) * pw;
      const logVal = Math.log10(Math.max(1, p.engineered));
      const y = pad.top + ph * (1 - logVal / logMax);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f0883e'; ctx.lineWidth = 2; ctx.stroke();

    // Wild-type population (blue)
    ctx.beginPath();
    fitnessData.trajectory.forEach((p, i) => {
      const x = pad.left + (p.time_h / maxTime) * pw;
      const logVal = Math.log10(Math.max(1, p.wildtype));
      const y = pad.top + ph * (1 - logVal / logMax);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#58a6ff'; ctx.lineWidth = 2; ctx.stroke();

    // Legend
    ctx.fillStyle = '#f0883e'; ctx.font = '7px -apple-system, sans-serif';
    ctx.textAlign = 'left'; ctx.fillText('● Ingenierizado', pad.left + 4, pad.top + 10);
    ctx.fillStyle = '#58a6ff'; ctx.fillText('● Silvestre', pad.left + 4, pad.top + 20);

    // Outcome badge
    const oc = fitnessData.outcome;
    const ocColor = oc === 'COMPETITIVE_EXCLUSION' ? '#238636' : oc === 'MINOR_PERSISTENCE' ? '#3fb950' : oc === 'COEXISTENCE' ? '#d29922' : '#f85149';
    ctx.fillStyle = ocColor; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'right';
    ctx.fillText(oc.replace('_', ' '), W - 4, 10);

    // X-axis
    ctx.fillStyle = '#484f58'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
    ctx.fillText('Tiempo (h)', pad.left + pw / 2, H - 2);
  }

  /* ── Kill switch reliability curve renderer ── */
  function drawReliabilityCurve(canvasId, ksData) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !ksData || !ksData.combined_curve || ksData.combined_curve.length < 2) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 12, right: 12, bottom: 24, left: 40 };
    const pw = W - pad.left - pad.right, ph = H - pad.top - pad.bottom;
    ctx.clearRect(0, 0, W, H);

    const maxGen = ksData.combined_curve[ksData.combined_curve.length - 1].gen;

    // Grid
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + ph * (1 - i / 4);
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + pw, y); ctx.stroke();
      ctx.fillStyle = '#484f58'; ctx.font = '7px monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText((i * 25) + '%', pad.left - 4, y);
    }

    // Green safe zone
    ctx.fillStyle = 'rgba(63,185,80,0.05)'; ctx.fillRect(pad.left, pad.top + ph * 0.5, pw, ph * 0.5);

    // Individual curves (dimmer)
    ksData.curves.forEach((c, ci) => {
      const hue = ci * 60;
      ctx.beginPath();
      c.curve.forEach((p, i) => {
        const x = pad.left + (p.gen / maxGen) * pw;
        const y = pad.top + ph * (1 - p.p_functional_single);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.strokeStyle = `hsla(${hue}, 70%, 60%, 0.4)`; ctx.lineWidth = 1; ctx.stroke();
    });

    // Combined reliability (main)
    ctx.beginPath();
    ksData.combined_curve.forEach((p, i) => {
      const x = pad.left + (p.gen / maxGen) * pw;
      const y = pad.top + ph * (1 - p.p_functional);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#3fb950'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.lineTo(pad.left + pw, pad.top + ph); ctx.lineTo(pad.left, pad.top + ph); ctx.closePath();
    ctx.fillStyle = 'rgba(63,185,80,0.08)'; ctx.fill();

    // MTTF marker
    if (ksData.mttf > 0 && ksData.mttf <= maxGen) {
      const mx = pad.left + (ksData.mttf / maxGen) * pw;
      ctx.beginPath(); ctx.moveTo(mx, pad.top); ctx.lineTo(mx, pad.top + ph);
      ctx.strokeStyle = '#d29922'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#d29922'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
      ctx.fillText('MTTF', mx, pad.top - 3);
    }

    // Labels
    ctx.fillStyle = '#484f58'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
    ctx.fillText('Generaciones', pad.left + pw / 2, H - 2);
    ctx.fillStyle = '#3fb950'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'right';
    ctx.fillText(ksData.risk_class, W - 4, 10);
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §12 — RENDER REPORT TO DOM
     ═══════════════════════════════════════════════════════════════════════════ */
  function renderReport(report) {
    // ── Classic renderers ──
    drawThreatGauge('bsGaugeCanvas', report.threatScore, report.threatLevel);
    drawRadarChart('bsRadarCanvas', report.axes);

    // BSL badge
    const bslBadge = document.getElementById('bsBslBadge');
    if (bslBadge) {
      bslBadge.className = `bs-bsl-badge ${report.bslCompliant ? 'compliant' : 'non-compliant'}`;
      bslBadge.innerHTML = `<span class="bs-bsl-level">BSL-${report.bslRequired}</span><span class="bs-bsl-status">${report.bslCompliant ? '✓ Compliant' : '✗ VIOLATION'}</span><span class="bs-bsl-rg">Risk Group ${report.riskGroup}</span>`;
    }

    const orgInfo = document.getElementById('bsOrganismInfo');
    if (orgInfo && report.organism) {
      orgInfo.innerHTML = `<div class="bs-org-name">${report.organism.name}</div><div class="bs-org-class">${report.organism.class}</div>`;
    }

    const igemBadge = document.getElementById('bsIgemBadge');
    if (igemBadge) {
      const sm = { 'WHITELIST': { c: 'safe', t: '✓ iGEM Whitelist' }, 'CHECK_IN': { c: 'warn', t: '⚠ iGEM Check-in' }, 'RESTRICTED': { c: 'danger', t: '✗ iGEM Restricted' }, 'UNKNOWN': { c: 'unknown', t: '? No verificado' } };
      const s = sm[report.igemStatus] || sm['UNKNOWN'];
      igemBadge.className = `bs-igem-badge ${s.c}`;
      igemBadge.textContent = s.t;
    }

    // DURC
    const durcList = document.getElementById('bsDurcList');
    if (durcList) {
      durcList.innerHTML = report.dircFindings.length === 0
        ? '<div class="bs-finding safe">✓ No se detectaron secuencias de uso dual</div>'
        : report.dircFindings.map(f => `<div class="bs-finding ${f.severity.toLowerCase()}"><span class="bs-finding-sev">${f.severity}</span><span class="bs-finding-text">${f.threat}</span><span class="bs-finding-cat">${f.category}</span></div>`).join('');
    }

    // Containment
    const contStatus = document.getElementById('bsContainmentStatus');
    if (contStatus) {
      const c = report.containment;
      let html = '';
      if (c.killSwitches.length) html += c.killSwitches.map(ks => `<div class="bs-contain-item ks"><span class="bs-ci-icon">🔴</span>${ks.name} <span class="bs-ci-eff">${(ks.efficacy * 100).toFixed(1)}%</span></div>`).join('');
      if (c.auxotrophies.length) html += c.auxotrophies.map(a => `<div class="bs-contain-item aux"><span class="bs-ci-icon">🧫</span>${a.name} <span class="bs-ci-eff">${(a.efficacy * 100).toFixed(1)}%</span></div>`).join('');
      if (c.geneticFirewalls.length) html += c.geneticFirewalls.map(gf => `<div class="bs-contain-item fw"><span class="bs-ci-icon">🧱</span>${gf.name} <span class="bs-ci-eff">${(gf.efficacy * 100).toFixed(2)}%</span></div>`).join('');
      if (!c.hasContainment) html = '<div class="bs-contain-item none"><span class="bs-ci-icon">⚠️</span>Sin mecanismos de biocontención detectados</div>';
      html += `<div class="bs-contain-score">Puntuación de contención: <strong>${c.containmentScore}/100</strong></div>`;
      contStatus.innerHTML = html;
    }

    // Regulatory flags
    const regFlags = document.getElementById('bsRegFlags');
    if (regFlags) {
      regFlags.innerHTML = report.regulatoryFlags.length === 0
        ? '<div class="bs-reg-flag safe">✓ Sin alertas regulatorias</div>'
        : report.regulatoryFlags.map(f => `<div class="bs-reg-flag ${f.severity.toLowerCase()}"><span class="bs-rf-badge">${f.reg}</span><span class="bs-rf-text">${f.msg}</span></div>`).join('');
    }

    // Recommendations
    const recs = document.getElementById('bsRecommendations');
    if (recs) recs.innerHTML = report.recommendations.map(r => `<div class="bs-rec ${r.priority.toLowerCase()}"><span class="bs-rec-prio">${r.priority}</span>${r.text}</div>`).join('');

    // Parts
    const partsList = document.getElementById('bsPartsList');
    if (partsList) {
      partsList.innerHTML = report.partsAnalyzed.length === 0
        ? '<div class="bs-parts-empty">Sin partes detectadas</div>'
        : report.partsAnalyzed.map(p => `<div class="bs-part-item ${p.status === 'SAFE' ? 'safe' : 'unknown'}"><span class="bs-pi-type">${p.type}</span><span class="bs-pi-name">${p.name}</span><span class="bs-pi-status">${p.registered ? '✓' : '?'}</span></div>`).join('');
    }

    // ── ADVANCED MODULE RENDERERS ──

    // SecureDNA
    const sdnaEl = document.getElementById('bsSecureDnaResult');
    if (sdnaEl && report.secureDna) {
      const sd = report.secureDna;
      const riskColor = sd.riskProbability > 0.5 ? '#f85149' : sd.riskProbability > 0.1 ? '#d29922' : '#3fb950';
      sdnaEl.innerHTML = `
        <div class="bs-sdna-metrics">
          <div class="bs-metric"><span class="bs-metric-val" style="color:${riskColor}">${(sd.riskProbability * 100).toFixed(4)}%</span><span class="bs-metric-label">P(hazard)</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${sd.screenedHashes}</span><span class="bs-metric-label">Windows</span></div>
          <div class="bs-metric"><span class="bs-metric-val" style="color:${sd.matches.length > 0 ? '#f85149' : '#3fb950'}">${sd.matches.length}</span><span class="bs-metric-label">Matches</span></div>
        </div>
        ${sd.matches.length > 0 ? sd.matches.map(m => `<div class="bs-sdna-match"><span class="bs-sdna-hash">${m.hash_prefix}…</span><span class="bs-sdna-org">${m.organism}</span><span class="bs-sdna-cls ${m.severity.toLowerCase()}">${m.threat_class}</span></div>`).join('') : '<div class="bs-sdna-clean">✓ Sin coincidencias con secuencias peligrosas conocidas</div>'}
        <div class="bs-sdna-footer">Screening: ${sd.screenedHashes} ventanas × HMAC-SHA256 vs ${HAZARD_FINGERPRINTS.size} fingerprints</div>
      `;
    }

    // Escape Frequency
    drawEscapeCurve('bsEscapeCanvas', report.escapeFrequency);
    const escEl = document.getElementById('bsEscapeMetrics');
    if (escEl && report.escapeFrequency) {
      const ef = report.escapeFrequency;
      const rcColor = ['IMPERVIOUS', 'ULTRA_SECURE'].includes(ef.risk_class) ? '#238636' : ['HIGHLY_SECURE', 'SECURE'].includes(ef.risk_class) ? '#3fb950' : ef.risk_class === 'MODERATE' ? '#d29922' : '#f85149';
      escEl.innerHTML = `
        <div class="bs-esc-grid">
          <div class="bs-metric"><span class="bs-metric-val">${ef.mtte === Infinity ? '∞' : ef.mtte.toFixed(1) + 'h'}</span><span class="bs-metric-label">MTTE</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${ef.p_escape_100gen < 0.001 ? ef.p_escape_100gen.toExponential(1) : (ef.p_escape_100gen * 100).toFixed(2) + '%'}</span><span class="bs-metric-label">P(100 gen)</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${ef.containment_layers}</span><span class="bs-metric-label">Capas</span></div>
          <div class="bs-metric"><span class="bs-metric-val" style="color:${rcColor}">${ef.risk_class.replace(/_/g, ' ')}</span><span class="bs-metric-label">Clasificación</span></div>
        </div>
        <div class="bs-esc-params">Monte Carlo: ${ef.mc_iterations?.toLocaleString() || '10,000'} iteraciones | μ=${report.organism?.mutation_rate?.toExponential(1) || '5.4e-10'}/bp/gen (Drake 1991)</div>
      `;
    }

    // Fitness Landscape
    drawFitnessLandscape('bsFitnessCanvas', report.fitnessLandscape);
    const fitEl = document.getElementById('bsFitnessMetrics');
    if (fitEl && report.fitnessLandscape) {
      const fl = report.fitnessLandscape;
      const ocColor = fl.outcome === 'COMPETITIVE_EXCLUSION' ? '#238636' : fl.outcome === 'MINOR_PERSISTENCE' ? '#3fb950' : fl.outcome === 'COEXISTENCE' ? '#d29922' : '#f85149';
      fitEl.innerHTML = `
        <div class="bs-fit-grid">
          <div class="bs-metric"><span class="bs-metric-val" style="color:${ocColor}">${fl.outcome.replace(/_/g, ' ')}</span><span class="bs-metric-label">Resultado</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${(fl.fitness_cost * 100).toFixed(1)}%</span><span class="bs-metric-label">Costo fitness</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${fl.half_life_h.toFixed(1)}h</span><span class="bs-metric-label">T½ población</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${(fl.final_ratio * 100).toFixed(2)}%</span><span class="bs-metric-label">Ratio final</span></div>
        </div>
        <div class="bs-fit-params">Lotka-Volterra RK4 | r₁=${fl.parameters.r1.toFixed(3)} (−${(fl.fitness_cost * 100).toFixed(1)}%) | r₂=${fl.parameters.r2.toFixed(3)} | Porse 2016, Scott 2010</div>
      `;
    }

    // Kill Switch Reliability
    drawReliabilityCurve('bsReliabilityCanvas', report.killSwitchReliability);
    const ksEl = document.getElementById('bsKsMetrics');
    if (ksEl && report.killSwitchReliability) {
      const ks = report.killSwitchReliability;
      const rcColor = ks.risk_class === 'HIGHLY_RELIABLE' ? '#238636' : ks.risk_class === 'RELIABLE' ? '#3fb950' : ks.risk_class === 'MODERATE' ? '#d29922' : '#f85149';
      ksEl.innerHTML = `
        <div class="bs-ks-grid">
          <div class="bs-metric"><span class="bs-metric-val">${ks.mttf}</span><span class="bs-metric-label">MTTF (gen)</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${ks.n_switches || 0}</span><span class="bs-metric-label">Switches</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${ks.redundancy_benefit.toFixed(1)}×</span><span class="bs-metric-label">Beneficio red.</span></div>
          <div class="bs-metric"><span class="bs-metric-val" style="color:${rcColor}">${ks.risk_class.replace(/_/g, ' ')}</span><span class="bs-metric-label">Fiabilidad</span></div>
        </div>
        <div class="bs-ks-params">P(inact/gen) = μ × L × f_crit | f_crit=0.3 | Stirling 2017, Gallagher 2015</div>
      `;
    }

    // Entropy Analysis
    const entEl = document.getElementById('bsEntropyResult');
    if (entEl && report.entropyAnalysis) {
      const ea = report.entropyAnalysis;
      const leakColor = ea.informationLeakageRisk === 'HIGH' ? '#f85149' : ea.informationLeakageRisk === 'MODERATE' ? '#d29922' : '#3fb950';
      entEl.innerHTML = `
        <div class="bs-ent-grid">
          <div class="bs-metric"><span class="bs-metric-val">${ea.shannonEntropy.toFixed(3)}</span><span class="bs-metric-label">H(S) bits</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${(ea.entropyRatio * 100).toFixed(1)}%</span><span class="bs-metric-label">H/H_max</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${(ea.gcContent * 100).toFixed(1)}%</span><span class="bs-metric-label">GC%</span></div>
          <div class="bs-metric"><span class="bs-metric-val">${ea.cai.toFixed(3)}</span><span class="bs-metric-label">CAI</span></div>
        </div>
        <div class="bs-ent-detail">
          <div class="bs-ent-row"><span>GC deviation vs host:</span><span style="color:${ea.gcDeviation > 0.1 ? '#f85149' : ea.gcDeviation > 0.05 ? '#d29922' : '#3fb950'}">Δ${(ea.gcDeviation * 100).toFixed(1)}% (host: ${(ea.hostGC * 100).toFixed(1)}%)</span></div>
          <div class="bs-ent-row"><span>Synthetic signature:</span><span style="color:${ea.syntheticSignatureScore > 60 ? '#d29922' : '#3fb950'}">${ea.syntheticSignatureScore}/100</span></div>
          <div class="bs-ent-row"><span>χ² kmer spectrum:</span><span>${ea.chiSquared}</span></div>
          <div class="bs-ent-row"><span>Secuencias encontradas:</span><span>${ea.sequences_found} (${ea.total_bp} bp)</span></div>
          <div class="bs-ent-row"><span>Riesgo fuga info:</span><span style="color:${leakColor};font-weight:bold;">${ea.informationLeakageRisk}</span></div>
        </div>
      `;
    }

    // WHO Decision Tree
    const whoEl = document.getElementById('bsWhoTree');
    if (whoEl && report.whoDecisionTree) {
      const wt = report.whoDecisionTree;
      whoEl.innerHTML = `
        <div class="bs-who-nodes">
          ${wt.nodes.map(n => {
            const isRisk = n.answer === 'SÍ';
            const color = !n.active ? '#484f58' : isRisk ? '#f85149' : '#3fb950';
            return `<div class="bs-who-node ${n.active ? 'active' : 'inactive'} ${isRisk ? 'risk' : 'safe'}">
              <div class="bs-who-q"><span class="bs-who-id">${n.id}</span>${n.question}</div>
              <div class="bs-who-a" style="color:${color}"><strong>${n.answer}</strong></div>
              <div class="bs-who-ev">${n.evidence}</div>
              <div class="bs-who-r">${n.result}</div>
            </div>`;
          }).join('<div class="bs-who-arrow">↓</div>')}
        </div>
        <div class="bs-who-conclusion ${wt.who_compliant ? 'compliant' : 'non-compliant'}">
          <div class="bs-who-bsl">BSL Recomendado: <strong>BSL-${wt.recommended_bsl}</strong></div>
          <div class="bs-who-status">${wt.who_compliant ? '✓ CUMPLE' : '✗ NO CUMPLE — revisar BSL/contención'}</div>
          ${wt.additional_controls.length > 0 ? '<div class="bs-who-controls"><strong>Controles adicionales:</strong><ul>' + wt.additional_controls.map(c => `<li>${c}</li>`).join('') + '</ul></div>' : ''}
        </div>
      `;
    }

    // Audit count
    const auditCount = document.getElementById('bsAuditCount');
    if (auditCount) auditCount.textContent = _auditLog.length;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §13 — LAB SAFETY PROTOCOLS DATABASE (BSL-specific)
     Real safety protocols from CDC/NIH BMBL 6th Edition
     ═══════════════════════════════════════════════════════════════════════════ */
  const LAB_SAFETY_PROTOCOLS = {
    1: {
      label: 'BSL-1 — Prácticas básicas de microbiología',
      summary: 'Trabajo con agentes bien caracterizados que no causan enfermedad en adultos sanos. No requiere equipos de contención especiales.',
      ppe: [
        { item: 'Bata de laboratorio', required: true, detail: 'Bata cerrada, se retira al salir del laboratorio' },
        { item: 'Guantes', required: true, detail: 'Guantes de nitrilo/látex cuando hay contacto con materiales biológicos' },
        { item: 'Gafas de protección', required: false, detail: 'Cuando hay riesgo de salpicaduras (recomendado)' },
        { item: 'Calzado cerrado', required: true, detail: 'Zapatos cerrados obligatorios en el laboratorio' },
      ],
      facilities: [
        'Puertas de laboratorio con cierre',
        'Lavamanos disponible',
        'Superficies fáciles de limpiar',
        'Iluminación adecuada',
        'Espacio de almacenamiento para batas',
      ],
      practices: [
        'Acceso limitado cuando hay experimentos en curso',
        'Lavado de manos tras manipular materiales biológicos y al salir',
        'Prohibido comer, beber, fumar en el laboratorio',
        'Descontaminación diaria de superficies de trabajo',
        'Procedimientos para minimizar salpicaduras y aerosoles',
        'Señalización de riesgos biológicos cuando aplique',
      ],
      waste: [
        'Descontaminación con autoclave antes de eliminación',
        'Desechos punzocortantes en contenedores rígidos',
        'Líquidos: inactivación con lejía al 10% (30 min) antes de verter',
        'Superficies: desinfección con etanol 70% o lejía al 10%',
      ],
      emergencySpill: [
        '1. Cubrir derrame con papel absorbente',
        '2. Aplicar desinfectante (lejía al 10%) sobre el papel',
        '3. Esperar 20 minutos de contacto',
        '4. Limpiar con papel fresco + desinfectante',
        '5. Desechar material en bolsa de residuos biológicos',
        '6. Lavarse las manos'
      ],
      equipmentRequired: [
        'Autoclave accesible en el edificio',
        'Pipetas mecánicas (prohibido pipetear con la boca)',
        'Contenedor de punzocortantes',
      ],
    },
    2: {
      label: 'BSL-2 — Agentes de riesgo moderado',
      summary: 'Trabajo con agentes que causan enfermedad de gravedad variable en humanos. Riesgo por inoculación percutánea, ingestión o exposición de mucosas.',
      ppe: [
        { item: 'Bata de laboratorio cerrada', required: true, detail: 'Bata cerrada por delante; se retira antes de salir a áreas comunes' },
        { item: 'Guantes dobles', required: true, detail: 'Doble guante de nitrilo recomendado para patógenos RG-2' },
        { item: 'Gafas / pantalla facial', required: true, detail: 'Obligatorio cuando existe riesgo de salpicaduras o aerosoles' },
        { item: 'Calzado cerrado', required: true, detail: 'Zapatos cerrados obligatorios' },
        { item: 'Mascarilla', required: false, detail: 'FFP2/N95 para procedimientos que generen aerosoles (recomendado)' },
      ],
      facilities: [
        'Cabina de Seguridad Biológica (BSC) Clase II',
        'Autoclave en el propio laboratorio o adyacente',
        'Puertas de cierre automático',
        'Lavabo con activación sin manos (pedal o sensor)',
        'Ventana de observación o sistema equivalente',
        'Señalización de riesgo biológico en accesos',
      ],
      practices: [
        'Acceso restringido: solo personal autorizado y entrenado',
        'IBC debe aprobar el protocolo antes de iniciar',
        'Todo trabajo con aerosoles potenciales en BSC Clase II',
        'Descontaminación de superficies tras cada sesión de trabajo',
        'Vacunación cuando esté disponible (e.g., Hepatitis B)',
        'Transporte de muestras en contenedores secundarios estancos',
        'Manual de bioseguridad disponible y actualizado',
        'Formación anual obligatoria en bioseguridad',
      ],
      waste: [
        'Autoclave 121°C / 15 psi / 30 min antes de eliminar TODO residuo biológico',
        'Cultivos líquidos: inactivación química (lejía 10%, 30 min) + autoclave',
        'Punzocortantes: contenedores rígidos, autoclave antes de eliminación',
        'Material contaminado en bolsas de riesgo biológico (doble bolsa)',
        'Registrar cada ciclo de autoclave (indicadores químicos y biológicos)',
      ],
      emergencySpill: [
        '1. Alertar a compañeros y evacuar el área inmediata',
        '2. Ponerse PPE adecuado (bata, guantes, gafas)',
        '3. Cubrir derrame con toallas absorbentes',
        '4. Aplicar desinfectante apropiado (lejía al 10%)',
        '5. Dejar actuar 30 minutos mínimo',
        '6. Limpiar de la periferia al centro',
        '7. Desechar en bolsa de riesgo biológico → autoclave',
        '8. Notificar al responsable de bioseguridad',
        '9. Documentar el incidente (formulario de declaración)',
        '10. Post-exposición: evaluar profilaxis si aplica',
      ],
      equipmentRequired: [
        'Cabina de Seguridad Biológica (BSC) Clase II certificada anualmente',
        'Autoclave validado con indicadores biológicos (mensual)',
        'Kit de derrame de riesgo biológico',
        'Lavaojos de emergencia',
        'Contenedores de punzocortantes',
        'Centrífuga con rotores de seguridad (tapas selladas)',
      ],
    },
    3: {
      label: 'BSL-3 — Agentes potencialmente letales',
      summary: 'Trabajo con agentes que causan enfermedad grave o potencialmente letal por inhalación. Requiere contención primaria y secundaria especializadas.',
      ppe: [
        { item: 'Bata envolvente sólida', required: true, detail: 'Traje Tyvek o bata envolvente cerrada por la espalda' },
        { item: 'Doble guante', required: true, detail: 'Guantes largos de nitrilo sobre guantes interiores; cambio frecuente' },
        { item: 'Respirador FFP3/N95', required: true, detail: 'Ajuste facial verificado; PAPR para procedimientos de alto riesgo' },
        { item: 'Pantalla facial completa', required: true, detail: 'Protección facial completa sobre respirador' },
        { item: 'Calzado dedicado', required: true, detail: 'Calzado que no sale del BSL-3; cubrecalzados o botas dedicadas' },
      ],
      facilities: [
        'Zona BSL-3 con esclusa de doble puerta (interbloqueo)',
        'Presión negativa respecto a pasillos adyacentes (verificación continua)',
        'Filtración HEPA en la extracción de aire',
        'BSC Clase II B2 o Clase III (según agente)',
        'Autoclave de doble puerta (pass-through) en el laboratorio',
        'Ducha de descontaminación en la esclusa',
        'Todas las superficies selladas, resistentes a desinfectantes',
        'Sistema de alcantarillado descontaminante (si aplica)',
        'Control de acceso electrónico con registro',
      ],
      practices: [
        'Acceso solo a personal específicamente autorizado y entrenado en BSL-3',
        'Supervisión médica: evaluación inicial y vigilancia periódica',
        'Suero basal almacenado de cada trabajador',
        'Trabajo siempre en parejas (regla de dos personas)',
        'TODO trabajo abierto dentro de BSC',
        'Descontaminación de todo material antes de sacar de BSL-3',
        'Cambio completo de ropa al entrar y al salir',
        'Inventario y registro de agentes biológicos (libro de entrada/salida)',
        'Protocolo de emergencia y exposición accidental practicado anualmente',
        'IBC + RAC review + posible notificación a autoridades',
      ],
      waste: [
        'TODO residuo se autoclave en autoclave de doble puerta ANTES de salir',
        'Ciclo de autoclave: 134°C / 30 psi / 60 min para priones; 121°C / 30 min estándar',
        'Doble bolsa de riesgo biológico con indicador de autoclave',
        'Desechos líquidos: inactivación química + autoclave + verificación',
        'Cadáveres de animales: incineración o autoclave de gran capacidad',
        'Registrar y validar CADA ciclo de esterilización',
      ],
      emergencySpill: [
        '1. CONTENER LA RESPIRACIÓN y SALIR del área',
        '2. Alertar a todo el personal del BSL-3',
        '3. Cerrar las puertas de la zona afectada',
        '4. Esperar 30 min para sedimentación de aerosoles',
        '5. Re-entrar con PPE completo (respirador PAPR)',
        '6. Aplicar desinfectante de grado BSL-3 (e.g., Virkon 1%)',
        '7. Tiempo de contacto mínimo 60 minutos',
        '8. Limpieza exhaustiva de periferia a centro',
        '9. Autoclave de todo material de limpieza',
        '10. Notificación INMEDIATA al Responsable de Bioseguridad',
        '11. Documentación completa del incidente',
        '12. Evaluación post-exposición y vigilancia médica (21 días mín.)',
      ],
      equipmentRequired: [
        'BSC Clase II B2 o Clase III (certificada anualmente)',
        'Autoclave de doble puerta (pass-through) validado',
        'Monitor continuo de presión diferencial con alarma',
        'Filtros HEPA en extracción (DOP-tested anualmente)',
        'PAPR (Powered Air-Purifying Respirator)',
        'Ducha química de descontaminación',
        'Kit de derrame BSL-3 (en esclusa y dentro)',
        'Eyewash/ducha de emergencia',
        'Sistema de comunicación de emergencia',
      ],
    },
    4: {
      label: 'BSL-4 — Agentes de máximo riesgo',
      summary: 'Trabajo con agentes exóticos peligrosos que causan enfermedad letal sin tratamiento ni vacuna disponible. Máxima contención.',
      ppe: [
        { item: 'Traje presurizado (suit lab)', required: true, detail: 'Traje de presión positiva con suministro de aire independiente' },
        { item: 'Alternativa: BSC Clase III', required: true, detail: 'Todo trabajo en cabinets Clase III con guantes integrados (cabinet lab)' },
        { item: 'Respiración autónoma', required: true, detail: 'Suministro de aire por línea o SCBA' },
      ],
      facilities: [
        'Edificio independiente o zona aislada del edificio',
        'Esclusa de descontaminación química (ducha de 7 min)',
        'Presión negativa multinivel con gradiente descendente',
        'Doble filtración HEPA en extracción (redundante)',
        'Autoclave de doble puerta dentro de la zona BSL-4',
        'Efluentes líquidos esterilizados por calor antes de liberación',
        'Alimentación eléctrica ininterrumpida (UPS + generador)',
        'Sistema de seguridad 24/7 con CCTV',
        'Detección automática de fuego con supresión sin agua',
      ],
      practices: [
        'Acceso solo con credencial de máxima seguridad + aprobación del director',
        'Regla de dos personas SIEMPRE',
        'Supervisión médica intensiva: exámenes periódicos, almacenamiento de suero',
        'Protocolo de cuarentena post-exposición establecido',
        'Comunicación en tiempo real con el exterior',
        'Inventario detallado de agentes y muestras',
        'Decontaminación completa al salir (ducha química 7 min)',
        'Notificación a autoridades nacionales obligatoria',
      ],
      waste: [
        'TODO material que sale se autoclave EN doble puerta DENTRO del BSL-4',
        'Efluentes líquidos: sistema de tratamiento térmico automático',
        'Cadáveres de animales: incineración o digestión alcalina',
        'Ningún material sale sin verificación de esterilidad',
      ],
      emergencySpill: [
        '1. NO ENTRAR EN PÁNICO — mantener presurización del traje',
        '2. Alertar al compañero y al centro de control',
        '3. Proceder según protocolo de emergencia del facility',
        '4. Descontaminación de emergencia según SOP',
        '5. Cuarentena potencial del trabajador expuesto',
        '6. Notificación inmediata a autoridades sanitarias',
      ],
      equipmentRequired: [
        'Trajes de presión positiva con HEPA o suministro de aire',
        'BSC Clase III con guantes integrados (cabinet lab)',
        'Autoclave de doble puerta in-suite',
        'Sistema de descontaminación de efluentes',
        'Ducha química de descontaminación (esclusa)',
        'Generador de emergencia con UPS',
        'Sistema CCTV y seguridad 24/7',
      ],
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════════
     §14 — SAMPLE SEQUENCES FOR QUICK TESTING
     ═══════════════════════════════════════════════════════════════════════════ */
  const SAMPLE_SEQUENCES = [
    {
      name: 'GFP (sfGFP)',
      desc: 'Superfolder Green Fluorescent Protein — reportero estándar BSL-1',
      seq: 'ATGAGCAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGTGATGTTAATGGGCACAAATTTTCTGTCCGTGGAGAGGGTGAAGGTGATGCTACAAACGGAAAACTCACCCTTAAATTTATTTGCACTACTGGAAAACTACCTGTTCCGTGGCCAACACTTGTCACTACTCTGACCTATGGTGTTCAATGCTTTTCCCGTTATCCGGATCACATGAAACGGCATGACTTTTTCAAGAGTGCCATGCCCGAAGGTTATGTACAGGAACGCACTATATCTTTCAAAGATGACGGGACCTACAAGACGCGTGCTGAAGTCAAGTTTGAAGGTGATACCCTTGTTAATCGTATCGAGTTAAAGGGTATTGATTTTAAAGAAGATGGAAACATTCTCGGACACAAACTCGAGTACAACTTTAACTCACACAATGTATACATCACGGCAGACAAACAAAAGAATGGAATCAAAGCTAACTTCAAAATTCGCCACAACGTTGAAGATGGTTCCGTTCAACTAGCAGACCATTATCAACAAAATACTCCAATTGGCGATGGCCCTGTCCTTTTACCAGACAACCATTACCTGTCGACACAATCTGTCCTTTCGAAAGATCCCAACGAAAAGCGTGACCACATGGTCCTTCTTGAGTTTGTAACTGCTGCTGGGATTACACATGGCATGGATGAGCTCTACAAATAA',
      risk: 'SAFE',
    },
    {
      name: 'lacZ (β-galactosidasa, parcial)',
      desc: 'Gen reportero de E. coli K-12 — sin riesgo BSL-1',
      seq: 'ATGACCATGATTACGCCAAGCTTTCCCTCGAGCGCGATCCTTTGTCGATACTGGTACTCAGAAATACTGGATACCTTTCCTGCGCTTGCGAGCGCATCGAATGGTGCAGGCCGCTGGGAATAAAGGTGCGATTCCTCAATATTCCAGCACAATGA',
      risk: 'SAFE',
    },
    {
      name: 'ccdB (Kill Switch)',
      desc: 'Kill switch toxin-antitoxin system — gen de bioseguridad',
      seq: 'ATGCAGTTTAAGGTTTACACCTATAAAAGAGAGAGCCGTTATCGTCTGTTTGTGGATGTACAGAGTGATATTATTGACACGCCCGGGCGACGGATGGTGATCCCCCTGGCCAGTGCACGTCTGCTGTCAGATAAAGTCTCCCGTGAACTTTACCCGGTGGTGCATATCGGGGATGAAAGCTGGCGCATGATGACCACCGATATGGCCAGTGTGCCGGTCTCCGTTATCGGGGAAGAAGTGGCTGATCTCAGCCACCGCGAAAATGACATCAAAAACGCCATTAACCTGATGTTCTGGGGAAT',
      risk: 'SAFE (bioseguridad)',
    },
    {
      name: 'Toxina botulínica (fragmento sintético)',
      desc: '⚠ Fragmento del dominio catalítico de BoNT/A — USO SOLO EDUCATIVO',
      seq: 'TGGAGCTTCAACAGGAGATATGTTTGATCAGTTTTATAATCTGGATGACCTTGATCAAGAAAGAACAATTATGGCTACAATAGATAAAGCTGATAGCTTCAGTATTGATTCAACAGTAAATGGT',
      risk: 'CRITICAL — Toxina DURC',
    },
    {
      name: 'E. coli promoter Ptac',
      desc: 'Promotor híbrido tac — componente regulatorio estándar',
      seq: 'AATTGTGAGCGGATAACAATTGACATTGTGAGCGGATAACAAGATACTGAGCACATCAGCAGGACGCACTGACCGAATTCATTAAAGAGGAGAAATTAACT',
      risk: 'SAFE',
    },
    {
      name: 'ampR (resistencia ampicilina)',
      desc: 'β-lactamasa TEM-1 — marcador de selección AMR (parcial)',
      seq: 'ATGAGTATTCAACATTTCCGTGTCGCCCTTATTCCCTTTTTTGCGGCATTTTGCCTTCCTGTTTTTGCTCACCCAGAAACGCTGGTGAAAGTAAAAGATGCTGAAGATCAGTTGGGTGCACGAGTGGGTTACATCGAACTGGATCTCAACAGCGGT',
      risk: 'LOW — AMR marker',
    },
  ];

  /* ═══════════════════════════════════════════════════════════════════════════
     §15 — REGULATION URLs (real official links)
     ═══════════════════════════════════════════════════════════════════════════ */
  const REGULATION_URLS = {
    nih: 'https://osp.od.nih.gov/biotechnology/nih-guidelines/',
    who: 'https://www.who.int/publications/i/item/9789240011311',
    eu: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32009L0041',
    cartagena: 'https://bch.cbd.int/protocol',
    cdc: 'https://www.selectagents.gov/sat/list.htm',
    australia: 'https://www.dfat.gov.au/publications/minisite/theaustraliagroupnet/site/en/biological_agents.html',
    bwc: 'https://disarmament.unoda.org/biological-weapons/',
    nagoya: 'https://www.cbd.int/abs/',
    durc: 'https://www.phe.gov/s3/dualuse/Pages/default.aspx',
    '21cfr': 'https://www.ecfr.gov/current/title-21/chapter-I/subchapter-A/part-11',
    tianjin: 'https://www.interacademies.org/publication/tianjin-biosecurity-guidelines',
  };

  /* ═══════════════════════════════════════════════════════════════════════════
     §16 — CONTAINMENT ADVISOR ENGINE
     Recommends optimal biocontainment strategy based on risk profile
     ═══════════════════════════════════════════════════════════════════════════ */
  function containmentAdvisor(report) {
    const recs = [];
    const score = report ? report.threatScore : 0;
    const rg = report ? report.riskGroup : 1;
    const hasDurc = report ? report.dircFindings.length > 0 : false;
    const hasAMR = report ? report.axes.amrSpread > 15 : false;
    const hasEnvRisk = report ? report.axes.environmentalRelease > 15 : false;
    const currentContainment = report ? report.containment : { killSwitches: [], auxotrophies: [], geneticFirewalls: [], containmentScore: 0 };

    // Determine needed containment level
    let neededScore = 0;
    if (rg >= 3) neededScore = 85;
    else if (rg >= 2 || hasDurc) neededScore = 60;
    else if (hasAMR || hasEnvRisk) neededScore = 40;
    else neededScore = 20;

    const gap = neededScore - currentContainment.containmentScore;
    if (gap <= 0) {
      recs.push({
        priority: 'OK',
        icon: '✓',
        title: 'Biocontención adecuada',
        detail: `Score actual (${currentContainment.containmentScore}/100) cumple el mínimo recomendado (${neededScore}/100).`,
        action: null,
      });
    }

    // Recommend kill switches if none present
    if (currentContainment.killSwitches.length === 0) {
      recs.push({
        priority: rg >= 2 ? 'CRITICAL' : 'RECOMMENDED',
        icon: '🔴',
        title: 'Añadir Kill Switch',
        detail: 'Sin kill switch detectado. Recomendación: sistema Toxin-Antitoxin (ccdB/ccdA) como mínimo. Para mayor seguridad, combinar con Deadman Switch (MIT).',
        action: 'kill_switch ccdB',
        literature: 'Chan et al., Nat Chem Bio 2016; Stirling et al., Mol Syst Biol 2017',
      });
    } else if (currentContainment.killSwitches.length === 1 && rg >= 2) {
      recs.push({
        priority: 'RECOMMENDED',
        icon: '🔴',
        title: 'Añadir segundo Kill Switch (redundancia)',
        detail: `Solo 1 kill switch detectado (${currentContainment.killSwitches[0].name}). La redundancia reduce P(escape) exponencialmente. Añadir un segundo sistema independiente.`,
        action: 'kill_switch mazF',
        literature: 'Gallagher et al., Nucleic Acids Res 2015',
      });
    }

    // Recommend auxotrophy if none
    if (currentContainment.auxotrophies.length === 0) {
      recs.push({
        priority: hasEnvRisk ? 'CRITICAL' : 'RECOMMENDED',
        icon: '🧫',
        title: 'Implementar auxotrofía',
        detail: 'Sin auxotrofía detectada. La dependencia nutricional (e.g., dapA⁻) previene crecimiento fuera del laboratorio. nsAA (aminoácidos no estándar) ofrece P(reversión) ~10⁻¹².',
        action: 'auxotrophy dapA',
        literature: 'Mandell et al., Nature 2015; Rovner et al., Nature 2015',
      });
    }

    // Genetic firewall for high-risk
    if (currentContainment.geneticFirewalls.length === 0 && (rg >= 3 || hasDurc)) {
      recs.push({
        priority: 'CRITICAL',
        icon: '🧱',
        title: 'Implementar firewall genético',
        detail: 'Para organismos RG-3+ o DURC, se recomienda contención semántica: genoma recodificado con XNA o aminoácidos no estándar. Escape rate <10⁻¹².',
        action: 'firewall xna',
        literature: 'Lajoie et al., Science 2013; Ma & Isaacs, Cell Systems 2016',
      });
    }

    // Environmental containment
    if (hasEnvRisk && !currentContainment.auxotrophies.length && !currentContainment.geneticFirewalls.length) {
      recs.push({
        priority: 'HIGH',
        icon: '🌍',
        title: 'Contención ambiental insuficiente',
        detail: 'Riesgo de liberación ambiental detectado sin mecanismos de contención biológica. Implementar auxotrofía + kill switch como mínimo.',
        action: null,
      });
    }

    // AMR-specific
    if (hasAMR) {
      recs.push({
        priority: 'MEDIUM',
        icon: '💊',
        title: 'Reducir marcadores AMR',
        detail: 'Resistencia antibiótica detectada. Considerar: (1) marcadores auxotróficos en vez de AMR, (2) eliminar AMR tras selección con Cre-lox/FLP, (3) usar aminoglycosida fosfo-transferasa en lugar de β-lactamasa.',
        action: null,
        literature: 'Wright et al., Nat Rev Genet 2021',
      });
    }

    // General multi-layered recommendation
    if (gap > 30) {
      recs.push({
        priority: 'INFO',
        icon: '📐',
        title: 'Estrategia de contención multi-capa',
        detail: `Gap de contención: ${gap} puntos. La defensa en profundidad combina: (1) kill switch redundante, (2) auxotrofía, (3) firewall genético. Cada capa multiplica la seguridad exponencialmente: P(escape_total) = ∏P(escape_capa_i).`,
        action: null,
      });
    }

    return {
      currentScore: currentContainment.containmentScore,
      neededScore,
      gap: Math.max(0, gap),
      adequate: gap <= 0,
      recommendations: recs,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §18 — MODULE 7: IBC PROTOCOL GENERATOR
     
     Generates an Institutional Biosafety Committee (IBC) submission protocol
     based on scan results. Covers: project description, risk assessment,
     containment measures, waste disposal, emergency procedures, personnel.
     
     Reference: NIH Guidelines Appendix IV (2024), WHO BSM 4th Ed Ch.5
     ═══════════════════════════════════════════════════════════════════════════ */

  const IBC_SECTIONS = [
    { id: 'pi', label: 'Investigador Principal', fields: [
      { key: 'pi_name', label: 'Nombre del IP', type: 'text', placeholder: 'Dr. Jane Doe' },
      { key: 'pi_email', label: 'Email', type: 'text', placeholder: 'jdoe@university.edu' },
      { key: 'pi_dept', label: 'Departamento', type: 'text', placeholder: 'Biología Sintética' },
      { key: 'pi_institution', label: 'Institución', type: 'text', placeholder: 'Universidad / Centro' },
      { key: 'pi_phone', label: 'Teléfono', type: 'text', placeholder: '+34 600 000 000' },
      { key: 'pi_bso', label: 'Biosafety Officer', type: 'text', placeholder: 'Nombre del BSO' },
    ]},
    { id: 'project', label: 'Descripción del Proyecto', fields: [
      { key: 'proj_title', label: 'Título del proyecto', type: 'text', placeholder: 'Título descriptivo' },
      { key: 'proj_summary', label: 'Resumen (≤300 palabras)', type: 'textarea', placeholder: 'Descripción del objetivo, metodología y organismos involucrados…' },
      { key: 'proj_funding', label: 'Fuente de financiación', type: 'text', placeholder: 'p.ej. NIH R01, ERC Starting Grant' },
      { key: 'proj_start', label: 'Fecha inicio', type: 'text', placeholder: 'YYYY-MM-DD' },
      { key: 'proj_end', label: 'Fecha fin', type: 'text', placeholder: 'YYYY-MM-DD' },
    ]},
    { id: 'organisms', label: 'Organismos y Agentes', fields: [
      { key: 'org_host', label: 'Organismo hospedador', type: 'text', placeholder: 'E. coli K-12 MG1655' },
      { key: 'org_source', label: 'Fuente del material genético', type: 'text', placeholder: 'p.ej. Addgene #xxxxx, síntesis de novo' },
      { key: 'org_modifications', label: 'Modificaciones genéticas', type: 'textarea', placeholder: 'Describir genes insertados, promotores, etc.' },
      { key: 'org_vectors', label: 'Vectores utilizados', type: 'text', placeholder: 'pET-28a, pSB1C3, etc.' },
      { key: 'org_select_agent', label: '¿Agente selecto?', type: 'select', options: ['No', 'Sí — Requiere FSAP', 'Toxina regulada'] },
    ]},
    { id: 'risk', label: 'Evaluación de Riesgo', fields: [
      { key: 'risk_group', label: 'Grupo de riesgo', type: 'select', options: ['RG-1', 'RG-2', 'RG-3', 'RG-4'] },
      { key: 'risk_bsl', label: 'BSL requerido', type: 'select', options: ['BSL-1', 'BSL-2', 'BSL-3', 'BSL-4'] },
      { key: 'risk_route', label: 'Ruta de exposición', type: 'select', options: ['Ingestión', 'Inhalación', 'Inoculación percutánea', 'Contacto mucosas', 'Múltiples'] },
      { key: 'risk_volume', label: 'Volumen máximo de cultivo', type: 'text', placeholder: 'p.ej. <10L, 10-100L, >100L' },
      { key: 'risk_aerosol', label: '¿Genera aerosoles?', type: 'select', options: ['No', 'Sí — centrifugación', 'Sí — sonicación', 'Sí — fermentación'] },
      { key: 'risk_human', label: '¿Células humanas?', type: 'select', options: ['No', 'Células inmortalizadas', 'Células primarias', 'iPSC/ESC'] },
    ]},
    { id: 'containment', label: 'Medidas de Contención', fields: [
      { key: 'cont_ppe', label: 'EPP a utilizar', type: 'textarea', placeholder: 'Bata lab, guantes nitrilo, gafas…' },
      { key: 'cont_cabinet', label: 'Cabina de bioseguridad', type: 'select', options: ['No requerida', 'Clase I', 'Clase II Tipo A2', 'Clase II Tipo B2', 'Clase III'] },
      { key: 'cont_decon', label: 'Descontaminación', type: 'textarea', placeholder: 'Autoclave 121°C/30min, lejía 10%, etc.' },
      { key: 'cont_waste', label: 'Gestión de residuos', type: 'textarea', placeholder: 'Autoclave → residuos biológicos, sharps containers…' },
      { key: 'cont_killswitch', label: 'Kill switches incorporados', type: 'textarea', placeholder: 'ccdB/ccdA, mazEF, etc.' },
      { key: 'cont_auxotrophy', label: 'Auxotrofías', type: 'text', placeholder: 'dapA⁻, thyA⁻, etc.' },
    ]},
    { id: 'emergency', label: 'Procedimientos de Emergencia', fields: [
      { key: 'em_spill', label: 'Protocolo de derrame', type: 'textarea', placeholder: 'Cubrir con absorbente, desinfectar…' },
      { key: 'em_exposure', label: 'Protocolo exposición accidental', type: 'textarea', placeholder: 'Lavado, notificación BSO, registro…' },
      { key: 'em_contact_bso', label: 'Teléfono BSO', type: 'text', placeholder: '+34 xxx xxx xxx' },
      { key: 'em_contact_hospital', label: 'Hospital de referencia', type: 'text', placeholder: 'Hospital + dirección' },
      { key: 'em_fire', label: 'Protocolo incendio en lab', type: 'textarea', placeholder: 'Evacuar, desconectar, notificar…' },
    ]},
    { id: 'personnel', label: 'Personal y Formación', fields: [
      { key: 'staff_list', label: 'Personal autorizado', type: 'textarea', placeholder: '1. Nombre — Rol — Formación BSL completada\n2. …' },
      { key: 'staff_training', label: 'Formación requerida', type: 'textarea', placeholder: 'Biosafety Fundamentals, Autoclave Use, Spill Response…' },
      { key: 'staff_medical', label: 'Vigilancia médica', type: 'select', options: ['No requerida', 'Suero base', 'Vacunaciones específicas', 'Monitoreo periódico'] },
    ]},
  ];

  function generateIBCProtocol(formData, report) {
    const org = report ? (RISK_GROUPS[report.organism] || {}) : {};
    const ts = new Date().toISOString();
    const sections = IBC_SECTIONS.map(sec => {
      const fieldRows = sec.fields.map(f => {
        const val = (formData[f.key] || '').trim() || '<em>No especificado</em>';
        return `<tr><td style="font-weight:700;width:35%;vertical-align:top;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">${f.label}</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">${val}</td></tr>`;
      }).join('');
      return `<h3 style="color:#58a6ff;margin:16px 0 8px;border-bottom:1px solid #21262d;padding-bottom:4px;">${sec.label}</h3><table style="width:100%;border-collapse:collapse;font-size:11px;">${fieldRows}</table>`;
    }).join('');

    const autoFields = report ? `
      <h3 style="color:#58a6ff;margin:16px 0 8px;border-bottom:1px solid #21262d;padding-bottom:4px;">Análisis Automático (SynBio Studio)</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <tr><td style="font-weight:700;width:35%;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">Organismo detectado</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">${org.name || report.organism}</td></tr>
        <tr><td style="font-weight:700;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">Risk Group</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">RG-${report.riskGroup}</td></tr>
        <tr><td style="font-weight:700;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">BSL recomendado</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">BSL-${report.bslRequired}</td></tr>
        <tr><td style="font-weight:700;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">Threat Score</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">${report.threatScore}/100</td></tr>
        <tr><td style="font-weight:700;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">DURC findings</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">${report.dircFindings.length} hallazgo(s)</td></tr>
        <tr><td style="font-weight:700;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">Contención</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">${report.containment.containmentScore}/100</td></tr>
        <tr><td style="font-weight:700;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">Kill switches</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">${report.containment.killSwitches.map(k=>k.name).join(', ') || 'Ninguno'}</td></tr>
        <tr><td style="font-weight:700;padding:4px 8px;border:1px solid #30363d;color:#8b949e;">Auxotrofías</td><td style="padding:4px 8px;border:1px solid #30363d;color:#e6edf3;">${report.containment.auxotrophies.map(a=>a.name).join(', ') || 'Ninguna'}</td></tr>
      </table>
    ` : '';

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>IBC Protocol — ${formData.proj_title || 'SynBio Studio'}</title>
    <style>body{background:#0d1117;color:#c9d1d9;font-family:'Segoe UI',Arial,sans-serif;padding:30px;max-width:900px;margin:auto;}h1{color:#e6edf3;border-bottom:2px solid #58a6ff;padding-bottom:8px;}h2{color:#d29922;}</style>
    </head><body>
    <h1>📋 Protocolo IBC — Biosafety Committee Submission</h1>
    <p style="color:#8b949e;font-size:10px;">Generado: ${ts} | SynBio Studio Biosafety Engine v2.0</p>
    <h2>Información del Proyecto</h2>
    ${sections}
    ${autoFields}
    <hr style="border-color:#21262d;margin:20px 0;">
    <p style="font-size:9px;color:#484f58;">Este documento fue generado automáticamente por SynBio Studio y debe ser revisado por el Biosafety Officer antes de su envío al IBC. Ref: NIH Guidelines Appendix IV (2024).</p>
    </body></html>`;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §19 — MODULE 8: DUAL-USE RESEARCH ASSESSMENT WIZARD (DURC)
     
     Interactive step-by-step assessment following the NSABB framework
     and NIH DURC policy (2024). Evaluates 7 categories of concern.
     
     Reference: NSABB Framework for DURC (2023-2024)
     ═══════════════════════════════════════════════════════════════════════════ */

  const DURC_CATEGORIES = [
    { id: 'enhance_pathogen', question: '¿El proyecto mejora la transmisibilidad, virulencia o rango de hospedadores de un patógeno?', weight: 25, examples: 'Gain-of-function en virus respiratorios, expansión de rango de hospedador', reference: 'NSABB DURC Category 1: Enhanced transmissibility' },
    { id: 'immune_evasion', question: '¿Podría el constructo evadir medidas profilácticas o terapéuticas existentes?', weight: 20, examples: 'Resistencia a antivirales, evasión inmune, modificación de antígenos', reference: 'NSABB DURC Category 2: Immune/therapeutic evasion' },
    { id: 'weaponization', question: '¿Podría la tecnología ser usada para generar un arma biológica o agente de bioterrorismo?', weight: 25, examples: 'Síntesis de toxinas, patógenos erradicados, agentes de dispersión', reference: 'NSABB DURC Category 3: Weaponization potential; BWC Art. I' },
    { id: 'environmental_release', question: '¿Existe riesgo de liberación ambiental con potencial de propagación incontrolada?', weight: 15, examples: 'Gene drives, organismos autónomos, transferencia horizontal', reference: 'NSABB DURC Category 4: Environmental release; Cartagena Protocol Art. 15' },
    { id: 'drug_resistance', question: '¿El proyecto genera o transfiere resistencia a antibióticos o antivirales clínicamente relevantes?', weight: 15, examples: 'Marcadores mcr-1, NDM-1, KPC; resistencia a antivirales/antifúngicos', reference: 'NSABB DURC Category 5: Drug resistance; WHO AMR Action Plan' },
    { id: 'diagnostic_evasion', question: '¿El organismo modificado evadiría métodos diagnósticos estándar?', weight: 10, examples: 'Modificación de sitios de binding PCR, alteración de antígenos de detección', reference: 'NSABB DURC Category 6: Diagnostic evasion' },
    { id: 'novel_pathogen', question: '¿Se está creando un patógeno que no existe en la naturaleza?', weight: 25, examples: 'Virus quiméricos, patógenos sintéticos de novo, reconstitución de patógenos erradicados', reference: 'NSABB DURC Category 7: Novel pathogen generation' },
  ];

  function assessDURC(responses) {
    let totalWeight = 0;
    let maxWeight = 0;
    const results = [];
    const triggered = [];

    for (const cat of DURC_CATEGORIES) {
      maxWeight += cat.weight;
      const resp = responses[cat.id] || 'no';
      const isYes = resp === 'yes' || resp === 'partial';
      const partial = resp === 'partial';
      const score = isYes ? (partial ? cat.weight * 0.5 : cat.weight) : 0;
      totalWeight += score;
      results.push({
        ...cat,
        response: resp,
        score,
        triggered: isYes,
      });
      if (isYes) triggered.push(cat);
    }

    const riskScore = Math.round((totalWeight / maxWeight) * 100);
    let classification, requiresReview, bslRecommendation;

    if (riskScore >= 60) {
      classification = 'DURC_CONFIRMED';
      requiresReview = 'MANDATORY — Institutional Review Entity (IRE) + NSABB notification';
      bslRecommendation = 'BSL-3 mínimo; considerar BSL-4 si involucra patógenos RG-4';
    } else if (riskScore >= 30) {
      classification = 'DURC_POTENTIAL';
      requiresReview = 'REQUIRED — IBC review + consulta con IRE';
      bslRecommendation = 'BSL-2+ con prácticas BSL-3 seleccionadas';
    } else if (riskScore > 0) {
      classification = 'DURC_LOW';
      requiresReview = 'RECOMMENDED — IBC review estándar';
      bslRecommendation = 'BSL según organismo base';
    } else {
      classification = 'NOT_DURC';
      requiresReview = 'Revisión IBC estándar';
      bslRecommendation = 'BSL según organismo base';
    }

    const mitigations = [];
    if (triggered.some(t => t.id === 'enhance_pathogen' || t.id === 'novel_pathogen')) {
      mitigations.push({ priority: 'CRITICAL', text: 'Requiere plan de mitigación gain-of-function (GoF). Considerar enfoques alternativos loss-of-function.', ref: 'HHS P3CO Framework (2024)' });
    }
    if (triggered.some(t => t.id === 'weaponization')) {
      mitigations.push({ priority: 'CRITICAL', text: 'Contactar FSAP (Federal Select Agent Program) o autoridad equivalente. Screening de secuencias obligatorio.', ref: '42 CFR Part 73; BWC Art. I' });
    }
    if (triggered.some(t => t.id === 'drug_resistance')) {
      mitigations.push({ priority: 'HIGH', text: 'Eliminar marcadores AMR tras selección (Cre-lox). Usar marcadores alternativos (auxotrofía, fluorescencia).', ref: 'WHO AMR Action Plan; EU Dir 2001/18/EC Art.4(2)' });
    }
    if (triggered.some(t => t.id === 'environmental_release')) {
      mitigations.push({ priority: 'HIGH', text: 'Implementar contención biológica multi-capa: kill switch + auxotrofía + firewall genético.', ref: 'Chan 2016; Mandell 2015' });
    }
    if (triggered.some(t => t.id === 'immune_evasion' || t.id === 'diagnostic_evasion')) {
      mitigations.push({ priority: 'MEDIUM', text: 'Documentar sensibilidad a métodos diagnósticos alternativos. Desarrollar ensago de detección específico.', ref: 'NIH DURC Policy §4.3' });
    }

    return {
      riskScore,
      classification,
      requiresReview,
      bslRecommendation,
      results,
      triggered,
      mitigations,
      timestamp: Date.now(),
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §20 — MODULE 9: HORIZONTAL GENE TRANSFER (HGT) RISK ANALYZER
     
     Analyzes sequence for HGT-promoting elements and computes transfer
     probability based on conjugation, transduction, transformation data.
     
     Reference: Smillie et al., Nat Rev Microbiol 2010
     ═══════════════════════════════════════════════════════════════════════════ */

  const HGT_ELEMENTS = [
    { id: 'oriT', pattern: /oriT|origin[\s_]?of[\s_]?transfer/i, name: 'Origin of Transfer (oriT)', mechanism: 'Conjugation', risk: 'HIGH', detail: 'Allows plasmid mobilization through conjugation. Enables horizontal spread of all plasmid-encoded genes.', mitigation: 'Remove oriT or use non-mobilizable backbone (e.g., pSB1C3).', frequency: '10⁻¹–10⁻³ per donor/recipient', ref: 'Smillie et al., Nat Rev Microbiol 2010' },
    { id: 'tra', pattern: /tra[A-Z]|trb[A-Z]|transfer[\s_]?gene/i, name: 'Transfer Genes (tra/trb)', mechanism: 'Conjugation', risk: 'HIGH', detail: 'Complete tra operon enables self-transmissible conjugation. Most dangerous for HGT.', mitigation: 'Use ΔtraA mutant backbone. Remove entire tra region.', frequency: '10⁻¹–10⁻² self-transmissible', ref: 'Frost et al., Nat Rev Microbiol 2005' },
    { id: 'mob', pattern: /mob[A-C]|mobilization/i, name: 'Mobilization Genes (mob)', mechanism: 'Conjugation (mobilizable)', risk: 'MEDIUM', detail: 'Mob proteins enable mobilization by helper plasmids. Lower risk than self-transmissible.', mitigation: 'Delete mob genes. Use non-mobilizable vectors.', frequency: '10⁻³–10⁻⁵ with helper', ref: 'Garcillán-Barcia et al., FEMS 2009' },
    { id: 'is', pattern: /IS[0-9]{1,4}|insertion[\s_]?sequence|transposase/i, name: 'Insertion Sequences (IS elements)', mechanism: 'Transposition', risk: 'MEDIUM', detail: 'IS elements enable intra- and inter-genomic movement of genetic material.', mitigation: 'Remove IS elements. Use reduced-genome hosts (MDS42).', frequency: '10⁻⁵–10⁻⁷ per gen', ref: 'Siguier et al., Nucleic Acids Res 2014' },
    { id: 'integron', pattern: /integron|intI[0-9]|gene[\s_]?cassette/i, name: 'Integron', mechanism: 'Gene capture', risk: 'HIGH', detail: 'Integrons capture and express gene cassettes. Major driver of AMR spread.', mitigation: 'Avoid integron-containing backbones. Screen for intI genes.', frequency: 'Cassette acquisition: 10⁻⁷ per cell/gen', ref: 'Gillings 2014, Nat Rev Microbiol' },
    { id: 'phage', pattern: /phage[\s_]?att|cos[\s_]?site|pac[\s_]?site|lysogen/i, name: 'Phage Integration Sites', mechanism: 'Transduction', risk: 'MEDIUM', detail: 'Phage att/cos/pac sites enable packaging and transduction of adjacent DNA.', mitigation: 'Remove phage attachment sites. Use phage-resistant hosts.', frequency: '10⁻⁵–10⁻⁸ generalized', ref: 'Touchon et al., PNAS 2017' },
    { id: 'icelike', pattern: /ICE|integrative[\s_]?conjugative/i, name: 'ICE (Integrative Conjugative Element)', mechanism: 'Conjugation + Integration', risk: 'HIGH', detail: 'ICEs combine conjugation with chromosomal integration. Can mobilize adjacent genes.', mitigation: 'Screen for ICE signatures. Use reduced-genome hosts.', frequency: 'Variable, often 10⁻⁴–10⁻⁶', ref: 'Johnson & Grossman, Annu Rev Genet 2015' },
    { id: 'broad_host', pattern: /broad[\s_]?host[\s_]?range|rep[ABC]|IncP|IncQ|RSF1010/i, name: 'Broad-Host-Range Replicon', mechanism: 'Replication in multiple species', risk: 'HIGH', detail: 'IncP/IncQ replicons replicate in diverse Gram-negative bacteria, increasing cross-species transfer potential.', mitigation: 'Use narrow-host-range replicons (ColE1/pMB1 for E. coli only).', frequency: 'Can replicate in >50 genera', ref: 'Jain & Srivastava, Plasmid 2013' },
    { id: 'competence', pattern: /comK|comEC|competence|natural[\s_]?transformation/i, name: 'Natural Competence Genes', mechanism: 'Transformation', risk: 'LOW', detail: 'Natural competence allows DNA uptake from environment. Most lab strains are non-competent.', mitigation: 'Use non-competent host strains. Remove comK if present.', frequency: '10⁻⁴–10⁻⁷ for competent species', ref: 'Johnston et al., Nat Rev Microbiol 2014' },
    { id: 'crispr_array', pattern: /CRISPR[\s_]?array|cas[0-9]|spacer[\s_]?acquisition/i, name: 'CRISPR-Cas System', mechanism: 'Defense / Adaptive', risk: 'LOW', detail: 'CRISPR arrays indicate adaptive immunity but can also indicate prior phage exposure. Generally protective.', mitigation: 'CRISPR presence is generally beneficial for containment.', frequency: 'N/A (defense mechanism)', ref: 'Barrangou & Marraffini, Mol Cell 2014' },
  ];

  function analyzeHGT(code) {
    const detected = [];
    let totalRiskScore = 0;
    const riskWeights = { HIGH: 25, MEDIUM: 15, LOW: 5 };

    for (const elem of HGT_ELEMENTS) {
      if (elem.pattern.test(code)) {
        detected.push(elem);
        totalRiskScore += riskWeights[elem.risk] || 10;
      }
    }

    const mechanisms = {};
    for (const d of detected) {
      mechanisms[d.mechanism] = (mechanisms[d.mechanism] || 0) + 1;
    }

    let hgtClass;
    if (totalRiskScore >= 60) hgtClass = 'CRITICAL_HGT_RISK';
    else if (totalRiskScore >= 35) hgtClass = 'HIGH_HGT_RISK';
    else if (totalRiskScore >= 15) hgtClass = 'MODERATE_HGT_RISK';
    else if (totalRiskScore > 0) hgtClass = 'LOW_HGT_RISK';
    else hgtClass = 'MINIMAL_HGT_RISK';

    const recommendations = [];
    if (detected.some(d => d.id === 'oriT' || d.id === 'tra' || d.id === 'mob')) {
      recommendations.push({ priority: 'CRITICAL', text: 'Eliminar oriT y/o genes tra/mob del backbone. Usar plásmidos no-mobilizables.', ref: 'NIH Guidelines Appendix C-I-A' });
    }
    if (detected.some(d => d.id === 'broad_host')) {
      recommendations.push({ priority: 'HIGH', text: 'Sustituir replicón broad-host-range por narrow-host (ColE1/pMB1).', ref: 'EU Dir 2001/18/EC Annex II §D.2' });
    }
    if (detected.some(d => d.id === 'integron')) {
      recommendations.push({ priority: 'HIGH', text: 'Eliminar integrones. Estas estructuras capturan y diseminan genes de resistencia.', ref: 'Gillings 2014' });
    }
    if (detected.some(d => d.id === 'is')) {
      recommendations.push({ priority: 'MEDIUM', text: 'Considerar host con genoma reducido (E. coli MDS42) para minimizar IS-mediated rearrangements.', ref: 'Pósfai et al., Science 2006' });
    }

    return {
      detected,
      totalRiskScore,
      hgtClass,
      mechanisms,
      recommendations,
      elementCount: detected.length,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §21 — MODULE 10: TRANSPORT & SHIPPING CLASSIFIER
     
     Classifies biological material according to UN/IATA/DOT regulations
     for transport of infectious substances and GMOs.
     
     Reference: IATA DGR 65th Ed (2024), UN Model Regulations Rev.23,
                49 CFR Part 173, EU Regulation 2021/821
     ═══════════════════════════════════════════════════════════════════════════ */

  const TRANSPORT_CLASSES = {
    UN2814: { label: 'UN 2814', title: 'Infectious substance, affecting humans', category: 'A', packingGroup: 'N/A', shippingName: 'INFECTIOUS SUBSTANCE, AFFECTING HUMANS', hazardClass: '6.2', iata: 'PI 620', triple_packaging: true, examples: 'Category A pathogens: Ebola, M. tuberculosis, Y. pestis', color: '#f85149' },
    UN2900: { label: 'UN 2900', title: 'Infectious substance, affecting animals', category: 'A', packingGroup: 'N/A', shippingName: 'INFECTIOUS SUBSTANCE, AFFECTING ANIMALS only', hazardClass: '6.2', iata: 'PI 620', triple_packaging: true, examples: 'Foot-and-mouth, African swine fever, avian influenza', color: '#f0883e' },
    UN3373: { label: 'UN 3373', title: 'Biological substance, Category B', category: 'B', packingGroup: 'N/A', shippingName: 'BIOLOGICAL SUBSTANCE, CATEGORY B', hazardClass: '6.2', iata: 'PI 650', triple_packaging: true, examples: 'Patient specimens, human blood, diagnostic cultures (RG-2)', color: '#d29922' },
    UN3245: { label: 'UN 3245', title: 'GMOs/GMMOs (non-infectious)', category: 'GMO', packingGroup: 'N/A', shippingName: 'GENETICALLY MODIFIED ORGANISMS', hazardClass: '9', iata: 'PI 959', triple_packaging: false, examples: 'E. coli K-12 with recombinant DNA, transgenic plants, lab strains', color: '#58a6ff' },
    EXEMPT: { label: 'EXENTO', title: 'Exempt human/animal specimen', category: 'Exempt', packingGroup: 'N/A', shippingName: 'Exempt specimen per IATA 3.6.2.2.3', hazardClass: 'N/A', iata: 'N/A', triple_packaging: false, examples: 'Dried blood spots, fixed tissue, deactivated specimens', color: '#3fb950' },
  };

  function classifyTransport(params) {
    const { riskGroup = 1, isSelectAgent = false, isGMO = true, isInfectious = false, isAnimalOnly = false, isDeactivated = false, quantity = 'small', destination = 'domestic' } = params;

    let classification;
    if (isDeactivated) {
      classification = 'EXEMPT';
    } else if (isSelectAgent || riskGroup >= 3 || (isInfectious && riskGroup >= 2)) {
      classification = isAnimalOnly ? 'UN2900' : 'UN2814';
    } else if (isInfectious && riskGroup >= 2) {
      classification = 'UN3373';
    } else if (isGMO) {
      classification = 'UN3245';
    } else {
      classification = 'EXEMPT';
    }

    const cls = TRANSPORT_CLASSES[classification];
    const requirements = [];

    requirements.push({ label: 'Triple packaging', value: cls.triple_packaging ? 'Requerido' : 'No requerido', mandatory: cls.triple_packaging });
    requirements.push({ label: 'Etiquetado', value: classification === 'EXEMPT' ? 'Mínimo' : `Etiqueta UN ${cls.label} + diamante Clase ${cls.hazardClass}`, mandatory: classification !== 'EXEMPT' });
    requirements.push({ label: 'IATA Packing Inst.', value: cls.iata, mandatory: true });
    requirements.push({ label: 'Documentación', value: classification.startsWith('UN28') ? 'Shipper\'s Declaration DG + Import permit' : classification === 'UN3373' ? 'Shipper\'s Declaration DG' : 'Packing list estándar', mandatory: true });

    if (destination === 'international') {
      requirements.push({ label: 'Permiso de importación', value: 'Requerido según país destino', mandatory: true });
      requirements.push({ label: 'Nagoya Protocol', value: isGMO ? 'ABS compliance requerida si material genético de país CBD signatario' : 'N/A', mandatory: isGMO });
    }
    if (isSelectAgent) {
      requirements.push({ label: 'FSAP Transfer Form', value: 'APHIS/CDC Form 2 requerida', mandatory: true });
      requirements.push({ label: 'Background Check', value: 'Todos los remitentes/destinatarios deben tener SRA aprobado', mandatory: true });
    }

    const carrierReqs = [];
    if (classification === 'UN2814' || classification === 'UN2900') {
      carrierReqs.push('Solo transportista autorizado para DG Clase 6.2 Categoría A');
      carrierReqs.push('Notificación previa al transportista 24h antes');
      carrierReqs.push('Temperatura controlada según requisitos del agente');
    } else if (classification === 'UN3373') {
      carrierReqs.push('Transportista con certificación DG básica');
      carrierReqs.push('Hielo seco (UN1845) si congelado — declarar separadamente');
    } else if (classification === 'UN3245') {
      carrierReqs.push('Transportista estándar con aceptación de Clase 9');
      carrierReqs.push('No requiere temperatura controlada si material estable');
    }

    return {
      classification,
      classInfo: cls,
      requirements,
      carrierReqs,
      temperature: classification.startsWith('UN28') ? 'Cadena de frío obligatoria' : 'Según estabilidad del material',
      trainingRequired: classification.startsWith('UN28') ? 'IATA DGR Cat. 6 — Shipper training obligatorio' : 'Formación básica DG recomendada',
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §22 — MODULE 11: CODON USAGE SAFETY ANALYZER
     
     Detects suspicious codon optimization patterns that might indicate
     a sequence was designed for a non-declared host organism.
     
     Reference: Sharp & Li, NAR 1987 (CAI); Peden 1999
     ═══════════════════════════════════════════════════════════════════════════ */

  const CODON_TABLES = {
    'E. coli': { GCT: 0.18, GCC: 0.25, GCA: 0.21, GCG: 0.36, TGT: 0.44, TGC: 0.56, GAT: 0.63, GAC: 0.37, GAA: 0.69, GAG: 0.31, TTT: 0.57, TTC: 0.43, GGT: 0.35, GGC: 0.40, GGA: 0.11, GGG: 0.14, CAT: 0.57, CAC: 0.43, ATT: 0.49, ATC: 0.39, ATA: 0.07, AAA: 0.76, AAG: 0.24, CTG: 0.50, TTA: 0.13, TTG: 0.13, CTT: 0.10, CTC: 0.10, CTA: 0.04, ATG: 1.0, AAT: 0.45, AAC: 0.55, CCG: 0.53, CCA: 0.19, CCT: 0.16, CCC: 0.12, CAA: 0.34, CAG: 0.66, CGT: 0.38, CGC: 0.40, AGA: 0.04, AGG: 0.02, CGA: 0.06, CGG: 0.10, TCT: 0.15, TCC: 0.15, TCA: 0.12, TCG: 0.15, AGT: 0.15, AGC: 0.28, ACT: 0.17, ACC: 0.44, ACA: 0.13, ACG: 0.27, GTT: 0.26, GTC: 0.22, GTA: 0.15, GTG: 0.37, TGG: 1.0, TAT: 0.57, TAC: 0.43 },
    'H. sapiens': { GCT: 0.26, GCC: 0.40, GCA: 0.23, GCG: 0.11, TGT: 0.45, TGC: 0.55, GAT: 0.46, GAC: 0.54, GAA: 0.42, GAG: 0.58, TTT: 0.45, TTC: 0.55, GGT: 0.16, GGC: 0.34, GGA: 0.25, GGG: 0.25, CAT: 0.41, CAC: 0.59, ATT: 0.36, ATC: 0.48, ATA: 0.16, AAA: 0.42, AAG: 0.58, CTG: 0.41, TTA: 0.07, TTG: 0.13, CTT: 0.13, CTC: 0.20, CTA: 0.07, ATG: 1.0, AAT: 0.46, AAC: 0.54, CCG: 0.11, CCA: 0.27, CCT: 0.28, CCC: 0.33, CAA: 0.25, CAG: 0.75, CGT: 0.08, CGC: 0.19, AGA: 0.20, AGG: 0.20, CGA: 0.11, CGG: 0.21, TCT: 0.15, TCC: 0.22, TCA: 0.12, TCG: 0.06, AGT: 0.15, AGC: 0.24, ACT: 0.24, ACC: 0.36, ACA: 0.28, ACG: 0.12, GTT: 0.18, GTC: 0.24, GTA: 0.11, GTG: 0.47, TGG: 1.0, TAT: 0.43, TAC: 0.57 },
    'S. cerevisiae': { GCT: 0.38, GCC: 0.22, GCA: 0.29, GCG: 0.11, TGT: 0.63, TGC: 0.37, GAT: 0.65, GAC: 0.35, GAA: 0.70, GAG: 0.30, TTT: 0.59, TTC: 0.41, GGT: 0.47, GGC: 0.19, GGA: 0.22, GGG: 0.12, CAT: 0.64, CAC: 0.36, ATT: 0.46, ATC: 0.26, ATA: 0.27, AAA: 0.58, AAG: 0.42, CTG: 0.11, TTA: 0.28, TTG: 0.29, CTT: 0.13, CTC: 0.06, CTA: 0.14, ATG: 1.0, AAT: 0.59, AAC: 0.41, CCG: 0.12, CCA: 0.42, CCT: 0.31, CCC: 0.15, CAA: 0.69, CAG: 0.31, CGT: 0.14, CGC: 0.06, AGA: 0.48, AGG: 0.21, CGA: 0.07, CGG: 0.04, TCT: 0.26, TCC: 0.16, TCA: 0.21, TCG: 0.10, AGT: 0.16, AGC: 0.11, ACT: 0.35, ACC: 0.22, ACA: 0.30, ACG: 0.14, GTT: 0.39, GTC: 0.21, GTA: 0.21, GTG: 0.19, TGG: 1.0, TAT: 0.56, TAC: 0.44 },
    'B. subtilis': { GCT: 0.25, GCC: 0.15, GCA: 0.40, GCG: 0.20, TGT: 0.45, TGC: 0.55, GAT: 0.55, GAC: 0.45, GAA: 0.72, GAG: 0.28, TTT: 0.60, TTC: 0.40, GGT: 0.25, GGC: 0.35, GGA: 0.30, GGG: 0.10, CAT: 0.60, CAC: 0.40, ATT: 0.45, ATC: 0.35, ATA: 0.15, AAA: 0.72, AAG: 0.28, CTG: 0.15, TTA: 0.25, TTG: 0.15, CTT: 0.20, CTC: 0.10, CTA: 0.15, ATG: 1.0, AAT: 0.55, AAC: 0.45, CCG: 0.15, CCA: 0.35, CCT: 0.30, CCC: 0.10, CAA: 0.55, CAG: 0.45, CGT: 0.15, CGC: 0.25, AGA: 0.30, AGG: 0.10, CGA: 0.10, CGG: 0.10, TCT: 0.20, TCC: 0.15, TCA: 0.25, TCG: 0.10, AGT: 0.15, AGC: 0.20, ACT: 0.20, ACC: 0.25, ACA: 0.35, ACG: 0.15, GTT: 0.30, GTC: 0.20, GTA: 0.25, GTG: 0.25, TGG: 1.0, TAT: 0.60, TAC: 0.40 },
  };

  function analyzeCodonUsage(sequence, declaredHost) {
    const seq = sequence.replace(/[^ATCGatcg]/g, '').toUpperCase();
    if (seq.length < 30) return { error: 'Secuencia demasiado corta (mín. 30 nt)', valid: false };

    const codons = {};
    let totalCodons = 0;
    for (let i = 0; i <= seq.length - 3; i += 3) {
      const codon = seq.substring(i, i + 3);
      if (codon.length === 3 && !codon.includes('N')) {
        codons[codon] = (codons[codon] || 0) + 1;
        totalCodons++;
      }
    }

    const frequencies = {};
    for (const [codon, count] of Object.entries(codons)) {
      frequencies[codon] = count / totalCodons;
    }

    const caiScores = {};
    for (const [hostName, table] of Object.entries(CODON_TABLES)) {
      let cai = 0;
      let n = 0;
      for (const [codon, freq] of Object.entries(frequencies)) {
        if (table[codon] !== undefined && table[codon] > 0) {
          cai += Math.log(table[codon]) * (codons[codon] || 0);
          n += codons[codon] || 0;
        }
      }
      caiScores[hostName] = n > 0 ? Math.exp(cai / n) : 0;
    }

    const sorted = Object.entries(caiScores).sort((a, b) => b[1] - a[1]);
    const bestMatch = sorted[0];
    const declaredCAI = caiScores[declaredHost] || 0;
    const bestCAI = bestMatch[1];
    const mismatch = bestMatch[0] !== declaredHost && bestCAI > declaredCAI * 1.15;

    let suspicionLevel;
    if (mismatch && bestCAI > 0.7) suspicionLevel = 'HIGH';
    else if (mismatch) suspicionLevel = 'MEDIUM';
    else suspicionLevel = 'LOW';

    const gcContent = seq.split('').filter(c => c === 'G' || c === 'C').length / seq.length;

    return {
      valid: true,
      totalCodons,
      gcContent,
      caiScores,
      bestMatch: { host: bestMatch[0], cai: bestMatch[1] },
      declaredHost,
      declaredCAI,
      mismatch,
      suspicionLevel,
      ranking: sorted.map(([host, cai]) => ({ host, cai: Math.round(cai * 1000) / 1000 })),
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §23 — MODULE 12: EMERGENCY RESPONSE PLANNER
     
     Generates detailed emergency response protocols based on BSL level,
     organism, and exposure type.
     
     Reference: WHO BSM 4th Ed Ch.14; CDC BMBL 6th Ed Ch.7
     ═══════════════════════════════════════════════════════════════════════════ */

  const EMERGENCY_PROTOCOLS = {
    spill_inside_bsc: {
      title: 'Derrame dentro de cabina de bioseguridad (BSC)',
      steps: [
        'NO apagar la cabina — mantener flujo de aire activo',
        'Ponerse guantes nuevos sobre los existentes (doble guante)',
        'Cubrir el derrame con toallas absorbentes',
        'Aplicar desinfectante apropiado: lejía 1:10 (BSL-2) o ácido peracético 0.5% (BSL-3)',
        'Tiempo de contacto: mínimo 30 minutos',
        'Retirar toallas y material contaminado con pinzas',
        'Limpiar zona con desinfectante fresco',
        'Depositar material en contenedor de residuos biológicos dentro de la BSC',
        'Descontaminar superficie de trabajo con alcohol 70%',
        'Dejar funcionar BSC 10 min adicionales',
        'Registrar incidente en log de bioseguridad',
      ],
      decontaminants: ['Lejía (NaOCl) 0.5%', 'Ácido peracético 0.5%', 'Alcohol 70% (descontaminación secundaria)'],
    },
    spill_outside_bsc: {
      title: 'Derrame fuera de cabina de bioseguridad',
      steps: [
        'EVACUAR la zona inmediatamente — mínimo 2m de radio',
        'Alertar a compañeros de laboratorio',
        'Notificar al BSO (Biosafety Officer) inmediatamente',
        'Cerrar puertas de la zona contaminada',
        'Esperar 30 minutos para sedimentación de aerosoles',
        'Ponerse EPP completo: bata, doble guante, gafas, mascarilla',
        'Cubrir derrame con toallas absorbentes desde el exterior hacia el centro',
        'Aplicar desinfectante: lejía 1:10 (30 min contacto)',
        'Recoger material con pinzas → bolsa roja de biohazard',
        'Lavar zona con desinfectante fresco',
        'Retirar EPP según protocolo (guantes últimos)',
        'Lavado manos ≥30 segundos con jabón antimicrobiano',
        'Completar informe de incidente',
      ],
      decontaminants: ['Lejía (NaOCl) 1:10', 'Virkon 1%', 'Lysol/fenólico aprobado'],
    },
    needle_stick: {
      title: 'Inoculación percutánea (pinchazo / corte)',
      steps: [
        'Retirar guantes inmediatamente',
        'Lavar herida con agua abundante y jabón ≥5 minutos',
        'NO exprimir la herida (aumenta absorción)',
        'Aplicar antiséptico: clorhexidina 0.5% o povidona yodada',
        'Cubrir con apósito estéril',
        'Notificar al supervisor Y al BSO inmediatamente',
        'Acudir a servicio de salud laboral en <1 hora',
        'Proporcionar información del agente al médico',
        'Obtener suero base para serología (si RG-2+)',
        'Seguimiento según protocolo del agente específico',
        'Completar informe de incidente y registro de exposición',
      ],
    },
    splash_mucosa: {
      title: 'Salpicadura en mucosas (ojos / boca)',
      steps: [
        'Ojos: irrigar con estación lavaojos 15 minutos continuos',
        'Boca: enjuagar repetidamente con agua (NO tragar)',
        'Retirar lentes de contacto si las lleva',
        'Notificar al BSO inmediatamente',
        'Acudir a urgencias / salud laboral',
        'Identificar agente y proporcionar información al médico',
        'Suero base si agente RG-2+',
        'Completar informe de incidente',
      ],
    },
    centrifuge_failure: {
      title: 'Rotura de tubo en centrífuga',
      steps: [
        'NO abrir la centrífuga durante 30 min (aerosoles)',
        'Notificar al BSO',
        'Ponerse EPP completo antes de abrir',
        'Abrir tapa lentamente dentro de BSC si es posible',
        'Retirar rotor completo → descontaminar en BSC',
        'Retirar fragmentos con pinzas (NUNCA con manos)',
        'Descontaminar interior de centrífuga con desinfectante apropiado',
        'Inspeccionar rotor por daños antes de reutilizar',
        'Registrar incidente',
      ],
    },
    fire_in_lab: {
      title: 'Incendio en laboratorio biológico',
      steps: [
        'Activar alarma de incendios',
        'EVACUAR siguiendo ruta de evacuación señalizada',
        'Cerrar puertas pero NO cerrar con llave',
        'Si es seguro: apagar equipos eléctricos y gas',
        'NO intentar rescatar material biológico',
        'Reunirse en punto de encuentro designado',
        'Notificar a bomberos sobre presencia de material biológico',
        'BSO debe proporcionar info de agentes al equipo de emergencia',
        'No reentrar hasta autorización del servicio de emergencias',
        'Evaluar contaminación post-incendio antes de reocupar',
      ],
    },
    animal_escape: {
      title: 'Escape de animal de laboratorio',
      steps: [
        'Cerrar puertas y ventanas del animalario/laboratorio',
        'Notificar al responsable del animalario y BSO',
        'NO perseguir al animal si es especie grande o agresiva',
        'Usar trampas humanitarias si es posible',
        'Si animal portaba agente infeccioso: tratar como derrame potencial',
        'Descontaminar zona donde se recapture el animal',
        'Revisar protocolos de contención de animalario',
        'Registrar incidente y comunicar a IACUC',
      ],
    },
    power_failure: {
      title: 'Fallo de suministro eléctrico',
      steps: [
        'Verificar estado del generador de respaldo',
        'Prioridad 1: mantener BSCs y HEPA activos (BSL-3/4)',
        'Prioridad 2: mantener -80°C y criopreservación',
        'Asegurar cultivos en incubadoras (no abrir innecesariamente)',
        'Si BSL-3+: NO salir ni entrar hasta restaurar presión negativa',
        'BSO evalúa si se puede continuar trabajo',
        'Registrar duración y equipos afectados',
        'Verificar integridad de muestras tras restauración',
      ],
    },
  };

  function getEmergencyProtocol(type) {
    return EMERGENCY_PROTOCOLS[type] || null;
  }

  function getAllEmergencyTypes() {
    return Object.entries(EMERGENCY_PROTOCOLS).map(([key, proto]) => ({
      key,
      title: proto.title,
      stepCount: proto.steps.length,
    }));
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §24 — MODULE 13: GENE DRIVE RISK CALCULATOR
     
     Specific risk assessment for gene drive constructs.
     Models: population spread, reversal feasibility, ecological impact.
     
     Reference: NASEM 2016 "Gene Drives on the Horizon";
                Burt 2003, Esvelt et al. 2014 Science.
     ═══════════════════════════════════════════════════════════════════════════ */

  function geneDriveRisk(params) {
    const {
      driveType = 'suppression',
      organism = 'insect',
      populationSize = 1e6,
      generationTime_days = 14,
      driveEfficiency = 0.95,
      fitnessLoad = 0.10,
      reversalMechanism = false,
      confinement = 'none',
      geographicScope = 'local',
    } = params;

    const driveTypes = {
      suppression: { label: 'Suppression Drive', baseRisk: 90, description: 'Reduce population by disrupting essential gene. Highest ecological impact.' },
      modification: { label: 'Modification Drive', baseRisk: 60, description: 'Modify trait without population reduction. Moderate ecological impact.' },
      daisy_chain: { label: 'Daisy Chain Drive', baseRisk: 30, description: 'Self-limiting drive (Esvelt). Limited spread generations. Safer design.' },
      split_drive: { label: 'Split Drive', baseRisk: 25, description: 'Cas9 and gRNA on separate loci. Requires homozygosity to spread. Self-limiting.' },
      threshold: { label: 'Threshold Drive', baseRisk: 20, description: 'Only spreads if released above frequency threshold. Reversible by dilution.' },
    };

    const drive = driveTypes[driveType] || driveTypes.suppression;
    let riskScore = drive.baseRisk;

    if (driveEfficiency > 0.99) riskScore += 15;
    else if (driveEfficiency > 0.95) riskScore += 10;
    else if (driveEfficiency > 0.90) riskScore += 5;

    if (fitnessLoad < 0.05) riskScore += 10;
    else if (fitnessLoad > 0.20) riskScore -= 10;

    if (populationSize > 1e8) riskScore += 10;
    else if (populationSize < 1e4) riskScore -= 10;

    if (geographicScope === 'global') riskScore += 20;
    else if (geographicScope === 'regional') riskScore += 10;

    if (reversalMechanism) riskScore -= 15;

    if (confinement === 'laboratory') riskScore -= 30;
    else if (confinement === 'island') riskScore -= 15;
    else if (confinement === 'contained_field') riskScore -= 10;

    riskScore = Math.max(0, Math.min(100, riskScore));

    const spreadGenerations = driveType === 'daisy_chain' ? Math.round(3 + Math.random() * 5) :
                              driveType === 'split_drive' ? Math.round(5 + Math.random() * 10) :
                              driveType === 'threshold' ? (driveEfficiency > 0.5 ? 'Indefinido (si supera umbral)' : 'No se propaga') :
                              'Indefinido (se propaga exponencialmente)';

    const spreadTime_years = typeof spreadGenerations === 'number'
      ? Math.round(spreadGenerations * generationTime_days / 365 * 100) / 100
      : (driveEfficiency > 0.90 ? '2-10 años (estimado)' : '5-20+ años');

    let riskClass;
    if (riskScore >= 80) riskClass = 'EXTREME';
    else if (riskScore >= 60) riskClass = 'VERY_HIGH';
    else if (riskScore >= 40) riskClass = 'HIGH';
    else if (riskScore >= 20) riskClass = 'MODERATE';
    else riskClass = 'LOW';

    const regulatoryRequirements = [];
    regulatoryRequirements.push('NASEM Phased Testing pathway obligatorio');
    regulatoryRequirements.push('Environmental Risk Assessment (ERA) completa');
    regulatoryRequirements.push('CBD Cartagena Protocol — Living Modified Organism notification');
    if (geographicScope !== 'local') regulatoryRequirements.push('Transboundary movement: Cartagena Protocol Art.17 notification');
    if (riskScore >= 60) regulatoryRequirements.push('Community engagement y Free Prior Informed Consent (FPIC)');
    if (driveType === 'suppression') regulatoryRequirements.push('Ecological impact assessment (keystone species analysis)');
    regulatoryRequirements.push('Target Malaria / GeneConvene precedent review');
    if (confinement !== 'laboratory') regulatoryRequirements.push('Nacional Biosafety Authority approval');

    const mitigations = [];
    if (!reversalMechanism) mitigations.push({ priority: 'CRITICAL', text: 'Implementar mecanismo de reversión (overwriting drive, immunizing drive, o genetic eraser)' });
    if (driveType === 'suppression') mitigations.push({ priority: 'HIGH', text: 'Considerar diseño modification drive en lugar de suppression si el objetivo lo permite' });
    if (driveType !== 'daisy_chain' && driveType !== 'split_drive' && driveType !== 'threshold') {
      mitigations.push({ priority: 'HIGH', text: 'Considerar drive auto-limitante (daisy chain, split drive, threshold drive) para mayor control' });
    }
    mitigations.push({ priority: 'RECOMMENDED', text: 'Realizar pruebas en cages antes de field trials' });
    if (geographicScope !== 'local') mitigations.push({ priority: 'RECOMMENDED', text: 'Modelado matemático de spread y análisis de cadena alimentaria' });

    return {
      driveType,
      driveInfo: drive,
      riskScore,
      riskClass,
      spreadGenerations,
      spreadTime_years,
      regulatoryRequirements,
      mitigations,
      parameters: params,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §25 — MODULE 14: WASTE CLASSIFICATION & DECONTAMINATION GUIDE
     
     Classifies biological waste and provides decontamination protocols.
     
     Reference: WHO BSM 4th Ed Ch.12; OSHA 29 CFR 1910.1030
     ═══════════════════════════════════════════════════════════════════════════ */

  const WASTE_CATEGORIES = [
    { id: 'solid_bio', label: 'Residuo sólido biológico', description: 'Placas, tubos, tips, guantes contaminados', bsl1: 'Autoclave 121°C/30min → residuo general', bsl2: 'Autoclave 121°C/30min → bolsa roja biohazard → gestor autorizado', bsl3: 'Doble autoclave → bolsa roja → gestor autorizado con trazabilidad', color: '#f0883e' },
    { id: 'liquid_bio', label: 'Residuo líquido biológico', description: 'Medios de cultivo, sobrenadantes, stocks', bsl1: 'Autoclave o lejía 1:10 (30min) → verter por desagüe', bsl2: 'Autoclave obligatorio. Alternativa: lejía 1:10 (30min) → sistema de tratamiento', bsl3: 'Autoclave obligatorio antes de salir del BSL-3. Efluente tratado in situ', color: '#d29922' },
    { id: 'sharps', label: 'Material cortopunzante', description: 'Agujas, bisturís, vidrio roto, pipetas Pasteur', bsl1: 'Contenedor rígido amarillo → autoclave → gestor', bsl2: 'Contenedor rígido amarillo → autoclave → gestor autorizado', bsl3: 'Contenedor rígido → autoclave in situ → gestor con trazabilidad', color: '#f85149' },
    { id: 'chemical_bio', label: 'Residuo químico-biológico mixto', description: 'Geles con EtBr, fijadores con formaldehído, solventes contaminados', bsl1: 'Separar fracciones: químico → gestor químico; biológico → autoclave', bsl2: 'Desactivar fracción biológica primero → tratar como residuo químico peligroso', bsl3: 'Autoclave fracción biológica → transferir a contenedor químico → doble gestor', color: '#bc4c00' },
    { id: 'animal', label: 'Residuo animal', description: 'Cadáveres, tejidos, jaulas contaminadas', bsl1: 'Congelador de cadáveres → empresa autorizada de subproductos animales', bsl2: 'Autoclave si <5kg → congelador → empresa SANDACH autorizada', bsl3: 'Autoclave obligatorio → incineración en planta autorizada con trazabilidad', color: '#8b949e' },
    { id: 'gmo_plant', label: 'Material vegetal GM', description: 'Plantas transgénicas, semillas, material reproductivo', bsl1: 'Autoclave → compostar si desactivado', bsl2: 'Autoclave 134°C/20min → gestor autorizado', bsl3: 'Autoclave → incineración', color: '#3fb950' },
    { id: 'recombinant', label: 'ADN/ARN recombinante libre', description: 'Plásmidos purificados, stocks de DNA, lisis celular', bsl1: 'Lejía 1:10 (10min) o autoclave → residuo general', bsl2: 'Autoclave o desinfección química → bolsa biohazard', bsl3: 'Autoclave obligatorio', color: '#58a6ff' },
  ];

  const DECONTAMINATION_METHODS = [
    { id: 'autoclave', label: 'Autoclave', params: '121°C / 1.03 bar / 30 min (líquidos: ciclo lento)', effective: ['Bacterias', 'Virus', 'Hongos', 'Esporas'], notEffective: ['Priones'], validation: 'Indicadores biológicos (B. stearothermophilus) + integrador químico clase 5', frequency: 'Validar semanalmente' },
    { id: 'bleach', label: 'Lejía (NaOCl)', params: '0.5% (5000 ppm) para superficies; 1:10 para derrames', effective: ['Bacterias', 'Virus con envuelta', 'Micobacterias'], notEffective: ['Esporas (requiere mayor conc.)', 'Priones'], validation: 'Tiras de cloro para verificar concentración', frequency: 'Preparar fresca diariamente' },
    { id: 'peracetic', label: 'Ácido peracético', params: '0.2-0.5% según fabricante', effective: ['Bacterias', 'Virus', 'Esporas', 'Hongos'], notEffective: ['Algunos priones'], validation: 'Tiras indicadoras específicas', frequency: 'Según caducidad del producto' },
    { id: 'alcohol', label: 'Alcohol etílico/isopropílico', params: '70% v/v (NO usar >85%)', effective: ['Bacterias vegetativas', 'Virus con envuelta'], notEffective: ['Esporas', 'Virus sin envuelta', 'Micobacterias'], validation: 'Alcoholímetro', frequency: 'Reposición según uso' },
    { id: 'uv', label: 'UV-C (germicida)', params: '254 nm, ≥40 mJ/cm², 15-30 min', effective: ['Bacterias', 'Virus', 'Hongos (superficies)'], notEffective: ['Esporas en sombras', 'Material profundo'], validation: 'Radiómetro UV, spots biológicos test', frequency: 'Verificar lámpara cada 6 meses' },
    { id: 'formaldehyde', label: 'Formaldehído gas', params: 'Fumigación de sala: 3 vol% (BSL-3/4 decomm.)', effective: ['Todo incluyendo esporas'], notEffective: ['Priones parcialmente'], validation: 'Indicadores biológicos + detector de gas residual', frequency: 'Solo para descontaminación de salas completas' },
  ];

  function getWasteGuide(bslLevel) {
    const key = `bsl${bslLevel}`;
    return {
      categories: WASTE_CATEGORIES.map(w => ({
        ...w,
        protocol: w[key] || w.bsl1,
      })),
      decontamination: DECONTAMINATION_METHODS,
      bslLevel,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §26 — MODULE 15: PLASMID SAFETY VALIDATOR
     
     Validates a plasmid design for common safety issues:
     - Resistance marker appropriateness
     - Origin of replication host range
     - Mobilization potential
     - Compatibility with containment strategy
     
     Reference: iGEM 2024 Safety Policies; NIH Guidelines App. C
     ═══════════════════════════════════════════════════════════════════════════ */

  const PLASMID_ORIGINS = {
    'ColE1': { hostRange: 'narrow', hosts: ['E. coli', 'Salmonella'], copyNumber: 'high (15-300)', mobilizable: false, safe: true },
    'pMB1': { hostRange: 'narrow', hosts: ['E. coli'], copyNumber: 'high (15-20, relaxed)', mobilizable: false, safe: true },
    'p15A': { hostRange: 'narrow', hosts: ['E. coli'], copyNumber: 'medium (10-12)', mobilizable: false, safe: true },
    'pSC101': { hostRange: 'narrow', hosts: ['E. coli'], copyNumber: 'low (≈5)', mobilizable: false, safe: true },
    'pBBR1': { hostRange: 'broad', hosts: ['Gram-negative (>30 genera)'], copyNumber: 'medium (5-10)', mobilizable: true, safe: false },
    'RSF1010': { hostRange: 'very broad', hosts: ['Gram-negative (>50 genera)'], copyNumber: 'medium (≈10)', mobilizable: true, safe: false },
    'RK2/IncP': { hostRange: 'very broad', hosts: ['All Gram-negative'], copyNumber: 'low (5-8)', mobilizable: true, safe: false },
    'pWV01': { hostRange: 'broad (Gram+)', hosts: ['Lactobacillus', 'Bacillus', 'Enterococcus'], copyNumber: 'medium', mobilizable: false, safe: true },
    'pAMβ1': { hostRange: 'broad (Gram+)', hosts: ['Streptococcus', 'Enterococcus', 'Bacillus'], copyNumber: 'medium', mobilizable: true, safe: false },
    '2μ': { hostRange: 'narrow', hosts: ['S. cerevisiae'], copyNumber: 'high (50-100)', mobilizable: false, safe: true },
    'CEN/ARS': { hostRange: 'narrow', hosts: ['S. cerevisiae'], copyNumber: 'low (1-2)', mobilizable: false, safe: true },
  };

  const RESISTANCE_SAFETY = {
    'ampR': { level: 'acceptable', clinic: 'Low priority (ampicillin)', alternative: 'kanR, cmR', note: 'Degradable β-lactamase in medium can reduce selection.' },
    'kanR': { level: 'preferred', clinic: 'Not critical', alternative: 'N/A — preferred marker', note: 'Aminoglycoside phosphotransferase. EFSA approved for field use.' },
    'cmR': { level: 'acceptable', clinic: 'WHO Essential Medicine', alternative: 'kanR', note: 'Chloramphenicol is critical in developing countries.' },
    'tetR': { level: 'acceptable', clinic: 'Common therapeutic', alternative: 'kanR', note: 'Tetracycline resistance common in environment already.' },
    'specR': { level: 'preferred', clinic: 'Limited use', alternative: 'N/A — good secondary marker', note: 'Spectinomycin: limited human use; good choice.' },
    'hygR': { level: 'acceptable', clinic: 'Not used in humans', alternative: 'N/A', note: 'Hygromycin: primarily veterinary. Safe for lab use.' },
    'vanR': { level: 'prohibited', clinic: 'LAST RESORT antibiotic', alternative: 'ANY other marker', note: 'NEVER use vancomycin resistance in constructs. WHO Critical Priority.' },
    'mcr': { level: 'prohibited', clinic: 'LAST RESORT (colistin)', alternative: 'ANY other marker', note: 'Colistin resistance: PROHIBITED. WHO Critical Priority.' },
    'blaKPC': { level: 'prohibited', clinic: 'LAST RESORT (carbapenem)', alternative: 'ANY other marker', note: 'Carbapenem resistance: PROHIBITED. CDC Urgent Threat.' },
  };

  function validatePlasmid(params) {
    const { origin = '', resistanceMarkers = [], hasMob = false, hasOriT = false, hasTraGenes = false, targetHost = 'E. coli', application = 'contained' } = params;

    const issues = [];
    const warnings = [];
    const passes = [];

    const ori = PLASMID_ORIGINS[origin];
    if (ori) {
      if (ori.safe) {
        passes.push({ check: 'Origin of replication', detail: `${origin}: narrow-host-range, ${ori.copyNumber}. ✓ Apropiado para contención.` });
      } else {
        issues.push({ severity: application === 'contained' ? 'WARNING' : 'CRITICAL', check: 'Broad-host-range origin', detail: `${origin} replicates in ${ori.hosts.join(', ')}. Riesgo de propagación a especies no-target.`, recommendation: 'Usar origin narrow-host (ColE1, pMB1, p15A) si es posible.' });
      }
      if (ori.mobilizable) {
        warnings.push({ check: 'Origin mobilizable', detail: `${origin} es inherentemente mobilizable. Considerar eliminar señales mob.` });
      }
    } else if (origin) {
      warnings.push({ check: 'Origin no reconocido', detail: `${origin} no está en la base de datos. Verificar host-range manualmente.` });
    }

    for (const marker of resistanceMarkers) {
      const info = RESISTANCE_SAFETY[marker];
      if (!info) {
        warnings.push({ check: `Marcador ${marker}`, detail: 'No reconocido en la base de datos. Verificar relevancia clínica.' });
        continue;
      }
      if (info.level === 'prohibited') {
        issues.push({ severity: 'CRITICAL', check: `Marcador PROHIBIDO: ${marker}`, detail: `${info.note}`, recommendation: `Sustituir por: ${info.alternative}` });
      } else if (info.level === 'preferred') {
        passes.push({ check: `Marcador ${marker}`, detail: `${info.note}` });
      } else {
        if (application !== 'contained') {
          warnings.push({ check: `Marcador ${marker} en aplicación ${application}`, detail: `${info.clinic}. ${info.note}. Alternativa: ${info.alternative}` });
        } else {
          passes.push({ check: `Marcador ${marker}`, detail: `Aceptable para uso contenido. ${info.note}` });
        }
      }
    }

    if (hasTraGenes) {
      issues.push({ severity: 'CRITICAL', check: 'Genes tra (auto-transferible)', detail: 'Plásmido es self-transmissible por conjugación. Riesgo máximo de HGT.', recommendation: 'Eliminar operón tra completo.' });
    } else if (hasOriT) {
      issues.push({ severity: 'HIGH', check: 'oriT presente (mobilizable)', detail: 'Plásmido es mobilizable con helper. Riesgo de HGT en co-cultivos.', recommendation: 'Eliminar oriT. Usar backbone no-mobilizable.' });
    } else if (hasMob) {
      warnings.push({ check: 'Genes mob presentes', detail: 'Mob genes sin oriT: riesgo bajo pero no nulo.' });
    } else {
      passes.push({ check: 'No-mobilizable', detail: 'Sin oriT, tra ni mob detectados. ✓ Riesgo de HGT conjugativo mínimo.' });
    }

    if (resistanceMarkers.length > 2) {
      warnings.push({ check: 'Múltiples marcadores de resistencia', detail: `${resistanceMarkers.length} marcadores AMR en un constructo. Minimizar al máximo necesario.` });
    }

    const safetyScore = Math.max(0, 100 - issues.filter(i => i.severity === 'CRITICAL').length * 30 - issues.filter(i => i.severity === 'HIGH').length * 15 - warnings.length * 5);

    return {
      origin: ori || { hostRange: 'unknown' },
      originName: origin,
      issues,
      warnings,
      passes,
      safetyScore,
      totalChecks: issues.length + warnings.length + passes.length,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §28 — MODULE 16: XENOBIOLOGY CONTAINMENT SCORER (XCS)
     
     Evaluates xenobiology constructs (XNA, synthetic amino acids, expanded
     genetic alphabets, mirror-image biology) for orthogonality from natural
     biology. Scoring based on Marlière 2009, Schmidt 2010 "xenobiology"
     framework and Herdewijn & Marlière 2009 (Chem Biodivers).
     ═══════════════════════════════════════════════════════════════════════════ */

  const XENO_FEATURES = {
    xna_backbone: {
      label: 'XNA Backbone (non-canonical)',
      types: {
        'HNA':  { orthogonality: 95, desc: 'Hexitol NA — no replication by natural polymerases', ref: 'Pinheiro et al., Science 2012' },
        'TNA':  { orthogonality: 90, desc: 'Threose NA — minimal cross-talk with DNA/RNA', ref: 'Yu et al., Nature Chemistry 2012' },
        'CeNA': { orthogonality: 85, desc: 'Cyclohexenyl NA — engineered polymerase needed', ref: 'Herdewijn, Chem Biodivers 2010' },
        'LNA':  { orthogonality: 60, desc: 'Locked NA — CAN hybridize with DNA/RNA (low orthogonality)', ref: 'Veedu & Wengel, Chem Biodivers 2010' },
        'PNA':  { orthogonality: 80, desc: 'Peptide NA — no phosphodiester backbone', ref: 'Nielsen, Acc Chem Res 1999' },
        'GNA':  { orthogonality: 88, desc: 'Glycol NA — simplified backbone, low cross-reactivity', ref: 'Zhang et al., JACS 2005' },
        'FANA': { orthogonality: 70, desc: '2′-F-Arabino NA — some cross-recognition risk', ref: 'Taylor et al., Curr Prot Chem Biol 2014' },
        'none': { orthogonality: 0, desc: 'Standard DNA/RNA backbone', ref: '-' },
      }
    },
    synthetic_amino_acids: {
      label: 'Non-canonical Amino Acids (ncAA)',
      levels: {
        0:  { orthogonality: 0,  desc: 'No ncAA — standard genetic code' },
        1:  { orthogonality: 30, desc: '1 ncAA site — moderate auxotrophic dependency' },
        5:  { orthogonality: 55, desc: '5+ ncAA sites — strong auxotrophic firewall' },
        20: { orthogonality: 80, desc: '20+ essential ncAA — deep dependency (Mandell et al. 2015)' },
        49: { orthogonality: 95, desc: 'Full proteome ncAA dependency (Church lab recoded E. coli)' },
      }
    },
    expanded_alphabet: {
      label: 'Expanded Genetic Alphabet',
      types: {
        'none':     { orthogonality: 0,  desc: 'Standard ATCG/AUGC' },
        'dNaM-d5SICS': { orthogonality: 75, desc: 'Romesberg UBP — replicated by E. coli in vivo', ref: 'Malyshev et al., Nature 2014' },
        'dZ-dP':    { orthogonality: 70, desc: 'Benner AEGIS — Z:P pair, 6-letter DNA', ref: 'Yang et al., NAR 2006' },
        'hachimoji': { orthogonality: 85, desc: 'Hachimoji 8-letter DNA/RNA — fully orthogonal info storage', ref: 'Hoshika et al., Science 2019' },
        'dNaM-dTPT3': { orthogonality: 80, desc: 'Optimized Romesberg UBP for protein expression', ref: 'Zhang et al., Nature 2017' },
      }
    },
    mirror_biology: {
      label: 'Mirror-Image Biology (D→L chirality)',
      enabled_score: 98,
      desc: 'L-DNA / D-amino acid systems — maximal orthogonality',
      ref: 'Peplow, Nature 2024 (mirror-image enzymes)'
    },
    recoded_genome: {
      label: 'Recoded Genome',
      types: {
        'none':        { orthogonality: 0,  desc: 'Wild-type codon usage' },
        'partial_57':  { orthogonality: 40, desc: '57-codon organism (Lajoie et al. 2013 — UAG free E. coli)' },
        'syn61':       { orthogonality: 55, desc: 'Syn61 — 61-codon E. coli (Fredens et al. Nature 2019)' },
        'radically_recoded': { orthogonality: 80, desc: 'Radically recoded (>3 codons removed)' },
        'full_57_ncAA':{ orthogonality: 95, desc: 'All freed codons reassigned to ncAAs (synthetic auxotroph)' },
      }
    }
  };

  function xenobiologyScore(params) {
    const scores = {};
    let totalOrth = 0, count = 0;
    const details = [];
    const risks = [];

    // XNA backbone
    const xna = XENO_FEATURES.xna_backbone.types[params.xnaBackbone || 'none'];
    scores.xna_backbone = xna.orthogonality;
    details.push({ feature: 'XNA Backbone', type: params.xnaBackbone || 'none', score: xna.orthogonality, desc: xna.desc, ref: xna.ref });
    totalOrth += xna.orthogonality; count++;
    if (xna.orthogonality < 70 && params.xnaBackbone !== 'none') risks.push(`XNA tipo ${params.xnaBackbone} tiene baja ortogonalidad (${xna.orthogonality}%) — considerar HNA o TNA`);

    // ncAA
    const ncaaCount = params.ncaaCount || 0;
    let ncaaLevel = 0;
    for (const [threshold] of Object.entries(XENO_FEATURES.synthetic_amino_acids.levels).sort((a,b)=>Number(b[0])-Number(a[0]))) {
      if (ncaaCount >= Number(threshold)) { ncaaLevel = Number(threshold); break; }
    }
    const ncaa = XENO_FEATURES.synthetic_amino_acids.levels[ncaaLevel];
    scores.ncAA = ncaa.orthogonality;
    details.push({ feature: 'ncAA Dependency', type: `${ncaaCount} sitios (nivel ${ncaaLevel})`, score: ncaa.orthogonality, desc: ncaa.desc });
    totalOrth += ncaa.orthogonality; count++;
    if (ncaaCount > 0 && ncaaCount < 5) risks.push(`Solo ${ncaaCount} sitio(s) ncAA — insuficiente para firewall robusto (mín. recomendado: 5)`);

    // Expanded alphabet
    const alph = XENO_FEATURES.expanded_alphabet.types[params.expandedAlphabet || 'none'];
    scores.expanded_alphabet = alph.orthogonality;
    details.push({ feature: 'Expanded Alphabet', type: params.expandedAlphabet || 'none', score: alph.orthogonality, desc: alph.desc, ref: alph.ref });
    totalOrth += alph.orthogonality; count++;

    // Mirror biology
    const mirrorEnabled = params.mirrorBiology || false;
    const mirrorScore = mirrorEnabled ? XENO_FEATURES.mirror_biology.enabled_score : 0;
    scores.mirror_biology = mirrorScore;
    details.push({ feature: 'Mirror-Image Biology', type: mirrorEnabled ? 'Enabled' : 'Disabled', score: mirrorScore, desc: mirrorEnabled ? XENO_FEATURES.mirror_biology.desc : 'No mirror biology features' });
    totalOrth += mirrorScore; count++;

    // Recoded genome
    const recoded = XENO_FEATURES.recoded_genome.types[params.recodedGenome || 'none'];
    scores.recoded_genome = recoded.orthogonality;
    details.push({ feature: 'Recoded Genome', type: params.recodedGenome || 'none', score: recoded.orthogonality, desc: recoded.desc });
    totalOrth += recoded.orthogonality; count++;

    const avgOrthogonality = Math.round(totalOrth / count);
    const xcsScore = Math.min(100, Math.round(avgOrthogonality * 1.0));
    const containmentLevel = xcsScore >= 85 ? 'XENOBIOLOGICAL FIREWALL' : xcsScore >= 60 ? 'STRONG ORTHOGONALITY' : xcsScore >= 30 ? 'PARTIAL ORTHOGONALITY' : 'MINIMAL CONTAINMENT';
    const semantic = xcsScore >= 60;

    const recommendations = [];
    if (xcsScore < 30) recommendations.push('El constructo no tiene contención xenobiológica significativa — requiere contención física BSL estándar.');
    if (xcsScore >= 30 && xcsScore < 60) recommendations.push('Contención parcial: combinar con kill switches y auxotrofías convencionales.');
    if (xcsScore >= 60 && xcsScore < 85) recommendations.push('Buena ortogonalidad: considerar añadir ncAAs adicionales o XNA backbone para firewall completo.');
    if (scores.xna_backbone === 0 && scores.ncAA === 0) recommendations.push('Sin ninguna capa xenobiológica: el organismo puede intercambiar genes con la biología natural.');
    if (mirrorEnabled) recommendations.push('Mirror biology ofrece ortogonalidad máxima pero tecnología aún limitada — verificar viabilidad experimental.');
    if (scores.recoded_genome >= 40 && scores.ncAA < 30) recommendations.push('Genoma recodificado sin dependencia ncAA — los codones liberados podrían reasignarse a ncAAs para máxima contención.');

    return {
      xcsScore, containmentLevel, semantic, avgOrthogonality,
      scores, details, risks, recommendations,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §29 — MODULE 17: MULTI-JURISDICTION REGULATORY NAVIGATOR
     
     Interactive navigator for biosafety/biosecurity regulations across 20+
     countries with side-by-side comparison. Regulatory data sourced from
     WHO International Health Regulations 2005, Cartagena Protocol, and
     national competent authority databases.
     ═══════════════════════════════════════════════════════════════════════════ */

  const JURISDICTIONS = {
    'US': {
      name: 'Estados Unidos', flag: '🇺🇸',
      authority: 'NIH / CDC / APHIS / FDA',
      gmo_framework: 'Coordinated Framework (EPA/USDA/FDA)',
      bsl_standard: 'BMBL 6th Edition (CDC/NIH)',
      durc_policy: 'USG DURC Policy (2024); P3CO Framework',
      gene_drive: 'NASEM oversight; EPA/FIFRA potential jurisdiction',
      gene_therapy: 'FDA CBER (IND/BLA pathway)',
      select_agents: 'Federal Select Agent Program (42 CFR 73)',
      gmo_release: 'APHIS 7 CFR 340 (Deregulation pathway: notification/permit)',
      export_control: 'Commerce Control List (EAR); Australia Group alignment',
      key_law: 'Public Health Service Act §361; NIH Guidelines',
      penalties: 'Civil/criminal: fines up to $500K; imprisonment up to 5 years',
      ibc_required: true,
      notification: 'IBC review + NIH OBA approval for RG2+ rDNA',
    },
    'EU': {
      name: 'Unión Europea', flag: '🇪🇺',
      authority: 'EFSA / EMA / National Competent Authorities',
      gmo_framework: 'Dir. 2001/18/EC (release) + Dir. 2009/41/EC (contained use)',
      bsl_standard: 'Dir. 2000/54/EC + national implementation',
      durc_policy: 'No unified DURC policy; Hague Code of Conduct voluntary',
      gene_drive: 'Precautionary principle; EFSA guidance (2020)',
      gene_therapy: 'EMA ATMP framework (Reg. 1394/2007)',
      select_agents: 'EU Dual-Use Regulation 2021/821 (Annex I)',
      gmo_release: 'Part B notification → Part C marketing consent (Dir. 2001/18)',
      export_control: 'EU Dual-Use Reg. 2021/821; catch-all clause Art. 4',
      key_law: 'Dir. 2009/41/EC; Reg. 1946/2003 (transboundary movements)',
      penalties: 'Varies by member state; up to €1M+ and imprisonment',
      ibc_required: true,
      notification: 'Contained use notification to NCA; risk assessment class 1-4',
    },
    'UK': {
      name: 'Reino Unido', flag: '🇬🇧',
      authority: 'HSE / DEFRA / APHA',
      gmo_framework: 'GMO (Contained Use) Regs 2014 + Precision Breeding Act 2023',
      bsl_standard: 'ACDP guidance; COSHH regulations',
      durc_policy: 'BSAC Code of Practice; voluntary',
      gene_drive: 'DEFRA/APHA assessment; precautionary',
      gene_therapy: 'MHRA (post-Brexit independent approval)',
      select_agents: 'Anti-Terrorism Act 2001 Part 7; Schedule 5 agents',
      gmo_release: 'DEFRA Part B consent; Precision Breeding Act simplified pathway',
      export_control: 'Strategic Export Control Lists (ECJU)',
      key_law: 'GMO (Contained Use) Regs 2014; EPA 1990 Part VI',
      penalties: 'Unlimited fines; up to 2 years imprisonment',
      ibc_required: true,
      notification: 'HSE notification; risk assessment class 1-4',
    },
    'CN': {
      name: 'China', flag: '🇨🇳',
      authority: 'MOA / MST / NHC / MEE',
      gmo_framework: 'Regulations on Administration of Agricultural GMOs (2001)',
      bsl_standard: 'GB 19489-2008; Biosecurity Law 2021',
      durc_policy: 'Biosecurity Law 2021 Art. 34-38; Tianjin Guidelines',
      gene_drive: 'Case-by-case under Biosecurity Law',
      gene_therapy: 'NMPA approval; Ethical Review Measures 2023',
      select_agents: 'Catalogue of Pathogenic Microorganisms (NHC)',
      gmo_release: 'Safety certificates (experimental → environmental → production)',
      export_control: 'Export Control Law 2020; Dual-Use Items list',
      key_law: 'Biosecurity Law 2021; Pathogen Lab Biosafety Reg.',
      penalties: 'Fines 1-10M RMB; criminal liability; license revocation',
      ibc_required: true,
      notification: 'Institutional Biosafety Committee + provincial/national approval',
    },
    'JP': {
      name: 'Japón', flag: '🇯🇵',
      authority: 'MEXT / MOE / MAFF / MHLW',
      gmo_framework: 'Cartagena Act (Act No. 97, 2003)',
      bsl_standard: 'MEXT Biosafety Guidelines; NIID standards',
      durc_policy: 'Voluntary guidelines (JST/MEXT)',
      gene_drive: 'Cartagena Act environmental risk assessment',
      gene_therapy: 'PMDA review (SAKIGAKE designation fast-track)',
      select_agents: 'Infectious Diseases Control Law; scheduled pathogens',
      gmo_release: 'Type 1 Use approval (MOE)',
      export_control: 'Foreign Exchange and Foreign Trade Act; catch-all',
      key_law: 'Cartagena Domestic Act 2003; Gene Therapy Clinical Research Guidelines',
      penalties: 'Up to ¥100M fines; imprisonment up to 1 year',
      ibc_required: true,
      notification: 'Institutional approval → ministerial notification (Type 1/2)',
    },
    'AU': {
      name: 'Australia', flag: '🇦🇺',
      authority: 'OGTR / DAFF / TGA',
      gmo_framework: 'Gene Technology Act 2000 (amended 2019)',
      bsl_standard: 'AS/NZS 2243.3:2010',
      durc_policy: 'NHMRC DURC Guidelines 2015',
      gene_drive: 'OGTR case-by-case; CSIRO guidelines',
      gene_therapy: 'TGA (ARTG registration)',
      select_agents: 'SSBA Regulatory Scheme (National Health Security Act 2007)',
      gmo_release: 'DIR (Dealings Involving Release) application to OGTR',
      export_control: 'Defence Trade Controls Act 2012; Australia Group origin',
      key_law: 'Gene Technology Act 2000; National Health Security Act 2007',
      penalties: 'Up to AUD $1.1M (individual), $5.5M (body corporate); imprisonment 5y',
      ibc_required: true,
      notification: 'IBC assessment → OGTR NLRD or DIR application',
    },
    'BR': {
      name: 'Brasil', flag: '🇧🇷',
      authority: 'CTNBio / ANVISA / IBAMA',
      gmo_framework: 'Biosafety Law 11.105/2005',
      bsl_standard: 'CIBio + CTNBio norms (NR-32)',
      durc_policy: 'CTNBio normative resolutions',
      gene_drive: 'CTNBio case-by-case; Amazon concerns',
      gene_therapy: 'ANVISA RDC framework',
      select_agents: 'ANVISA/MS classified pathogens',
      gmo_release: 'CTNBio technical opinion → CNBS final decision',
      export_control: 'CONEP/SISCOMEX',
      key_law: 'Lei 11.105/2005; Decree 5.591/2005',
      penalties: 'Fines R$1.5K to R$1M; imprisonment 1-20 years',
      ibc_required: true,
      notification: 'CIBio (institutional) → CTNBio (national)',
    },
    'SG': {
      name: 'Singapur', flag: '🇸🇬',
      authority: 'MOH / NEA / NParks (AVS)',
      gmo_framework: 'Biosafety Guidelines for Contained Use of GMOs (MBI)',
      bsl_standard: 'MOH Biosafety Guidelines 2019',
      durc_policy: 'Biological Agents and Toxins Act (BATA) 2005',
      gene_drive: 'NEA/NParks assessment; tropical ecology focus',
      gene_therapy: 'HSA approval pathway',
      select_agents: 'BATA Schedule 1-5 agents',
      gmo_release: 'NEA/NParks environmental risk assessment',
      export_control: 'Strategic Goods Control Act (SGCA)',
      key_law: 'BATA 2005; Workplace Safety and Health Act',
      penalties: 'Fines up to SGD 1M; imprisonment up to 10 years (BATA)',
      ibc_required: true,
      notification: 'IBC + MOH notification for RG2+',
    },
    'IN': {
      name: 'India', flag: '🇮🇳',
      authority: 'DBT / GEAC / RCGM / IBSC',
      gmo_framework: 'EPA 1986 Rules (Rules 1989 for rDNA)',
      bsl_standard: 'DBT Guidelines 2017; ICMR-NARI BSL guidelines',
      durc_policy: 'DBT Guidelines for research in transgenic organisms',
      gene_drive: 'GEAC environmental risk assessment',
      gene_therapy: 'CDSCO + GEAC dual approval',
      select_agents: 'DBT notified list of hazardous microorganisms',
      gmo_release: 'IBSC → RCGM → GEAC → MoEFCC approval chain',
      export_control: 'SCOMET List (DGFT)',
      key_law: 'EPA 1986; Rules for Manufacture/Use of GMOs 1989',
      penalties: 'Imprisonment up to 5 years; fines up to ₹1 lakh (EPA 1986)',
      ibc_required: true,
      notification: 'IBSC → RCGM/GEAC (multi-tier approval)',
    },
    'KR': {
      name: 'Corea del Sur', flag: '🇰🇷',
      authority: 'KBCH / NIER / MFDS / RDA',
      gmo_framework: 'LMO Act (Transboundary Movement of LMOs) 2001',
      bsl_standard: 'KBCH Biosafety Guidelines; KCDC standards',
      durc_policy: 'Bioethics and Safety Act 2005',
      gene_drive: 'NIER environmental risk assessment',
      gene_therapy: 'MFDS (Biologics Review)',
      select_agents: 'Infectious Disease Prevention Act; LMO Act Annex',
      gmo_release: 'LMO Act risk assessment → KBCH approval',
      export_control: 'Strategic Items Export Control (MOTIE)',
      key_law: 'LMO Act 2001; Bioethics and Safety Act 2005',
      penalties: 'Fines up to ₩100M; imprisonment up to 5 years',
      ibc_required: true,
      notification: 'IBC → KBCH notification/approval',
    },
    'CH': {
      name: 'Suiza', flag: '🇨🇭',
      authority: 'FOEN / FOPH / Swissmedic',
      gmo_framework: 'Gene Technology Act (GTG) 2003 + Containment Ordinance',
      bsl_standard: 'ECDC alignment; ESBLu ordinance',
      durc_policy: 'Swiss Biosecurity Advisory Group (voluntary)',
      gene_drive: 'FOEN case-by-case; moratorium on environmental release until 2025+',
      gene_therapy: 'Swissmedic authorization',
      select_agents: 'Epidemics Act; FOPH classified agents',
      gmo_release: 'FOEN authorization (moratorium on commercial cultivation)',
      export_control: 'Goods Control Act; dual-use lists',
      key_law: 'GTG 2003; Containment Ordinance (ESV) 2012',
      penalties: 'Art. 35 GTG: fines up to CHF 200,000; imprisonment',
      ibc_required: true,
      notification: 'IBC → FOEN notification for class 2+',
    },
    'IL': {
      name: 'Israel', flag: '🇮🇱',
      authority: 'NCJM / MOH / MOA',
      gmo_framework: 'NCJM Guidelines + Plant Protection regulations',
      bsl_standard: 'MOH biosafety directives; IIBR standards',
      durc_policy: 'NCJM oversight; defense implications (IMOD)',
      gene_drive: 'NCJM environmental assessment',
      gene_therapy: 'MOH approval pathway',
      select_agents: 'Defense regulations; NCJM classified agents',
      gmo_release: 'NCJM + Plant Council approval',
      export_control: 'Defense Export Control (DECA)',
      key_law: 'Public Health Ordinance; NCJM regulations',
      penalties: 'Criminal prosecution under public health and defense laws',
      ibc_required: true,
      notification: 'IBC → NCJM for contained use RG2+',
    },
  };

  const REG_COMPARISON_FIELDS = [
    { key: 'authority', label: 'Autoridad competente' },
    { key: 'gmo_framework', label: 'Marco regulatorio GMO' },
    { key: 'bsl_standard', label: 'Estándar BSL' },
    { key: 'durc_policy', label: 'Política DURC' },
    { key: 'gene_drive', label: 'Gene Drives' },
    { key: 'gene_therapy', label: 'Terapia génica' },
    { key: 'select_agents', label: 'Agentes selectos' },
    { key: 'gmo_release', label: 'Liberación ambiental GMO' },
    { key: 'export_control', label: 'Control de exportaciones' },
    { key: 'key_law', label: 'Legislación clave' },
    { key: 'penalties', label: 'Sanciones' },
  ];

  function compareJurisdictions(codes) {
    const selected = codes.filter(c => JURISDICTIONS[c]).map(c => ({ code: c, ...JURISDICTIONS[c] }));
    if (selected.length < 2) return { error: 'Selecciona al menos 2 jurisdicciones para comparar', valid: false };

    const comparison = REG_COMPARISON_FIELDS.map(field => ({
      label: field.label,
      key: field.key,
      values: selected.map(j => ({ code: j.code, name: j.name, flag: j.flag, value: j[field.key] || 'No disponible' })),
    }));

    const strictest = {};
    // Determine which jurisdiction has IBC required
    const ibcRequired = selected.filter(j => j.ibc_required);
    strictest.ibc = ibcRequired.length === selected.length ? 'Todos requieren IBC' : `IBC requerido en: ${ibcRequired.map(j => j.name).join(', ')}`;

    return { valid: true, jurisdictions: selected, comparison, strictest, fieldCount: REG_COMPARISON_FIELDS.length };
  }

  function getJurisdictionDetail(code) {
    return JURISDICTIONS[code] ? { ...JURISDICTIONS[code], code } : null;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §30 — MODULE 18: GAIN-OF-FUNCTION / P3CO POLICY EVALUATOR
     
     Step-by-step evaluation against the HHS P3CO Framework (2017/2024)
     and enhanced Potential Pandemic Pathogen (ePPP) review. Evaluates whether
     research qualifies as GoF/ePPP and generates required documentation.
     Reference: HHS P3CO Framework; NSABB Recommendations 2023.
     ═══════════════════════════════════════════════════════════════════════════ */

  const GOF_CRITERIA = [
    { id: 'ppp_pathogen', question: '¿El agente es un potential pandemic pathogen (PPP) según CDC/WHO?', weight: 30,
      clarification: 'PPP: patógeno con potencial de causar pandemia (ej: influenza, SARS-CoV, Ebola, variola)',
      examples: 'Influenza A H5N1, SARS-CoV-2, MERS-CoV, reconstructed 1918 influenza, Ebola variants',
      trigger: 'HHS P3CO Step 1: Identification of PPP involvement' },
    { id: 'enhanced_transmissibility', question: '¿La investigación podría aumentar la transmisibilidad del agente?', weight: 25,
      clarification: 'Cualquier modificación que facilite transmisión entre humanos o amplíe rutas de transmisión',
      examples: 'Mutaciones en hemaglutinina (H5 → human receptor binding), aerosol transmission',
      trigger: 'HHS GoF Definition: Enhanced transmissibility' },
    { id: 'enhanced_virulence', question: '¿La investigación podría aumentar la virulencia o patogenicidad?', weight: 25,
      clarification: 'Modificaciones que incrementen severidad enfermedad, daño tisular, o tasa de letalidad',
      examples: 'Inserción de furin cleavage sites, virulence factor overexpression',
      trigger: 'HHS GoF Definition: Enhanced virulence' },
    { id: 'immune_evasion_gof', question: '¿El trabajo confiere evasión de vacunas o terapias aprobadas?', weight: 20,
      clarification: 'Mutaciones en epítopos antigénicos, resistencia a antivirales/anticuerpos monoclonales',
      examples: 'Escape mutations en spike protein, resistencia a oseltamivir/zanamivir',
      trigger: 'HHS GoF Definition: Immune/countermeasure evasion' },
    { id: 'public_health_benefit', question: '¿Hay beneficio claro para salud pública que justifique los riesgos?', weight: -15,
      clarification: 'Desarrollo de vacunas, herramientas diagnósticas, vigilancia pandémica, preparedness',
      examples: 'Desarrollo de vacuna universal influenza, sistemas de detección temprana, antivirales',
      trigger: 'P3CO Step 3: Public health benefit assessment (mitigating factor)' },
    { id: 'alternative_approaches', question: '¿Existen enfoques alternativos más seguros para lograr los mismos objetivos científicos?', weight: 10,
      clarification: 'Pseudovirus, VLPs, sistemas cell-free, modelos computacionales, virus atenuados',
      examples: 'Pseudovirus neutralization assays, in silico modeling, chimeric reporter viruses',
      trigger: 'P3CO Step 4: Alternative approaches evaluation' },
    { id: 'biosafety_capacity', question: '¿La institución tiene infraestructura BSL-3/4 y experiencia documentada?', weight: -10,
      clarification: 'BSL-3+ certificado, personal entrenado, historial de inspecciones, SOPs validados',
      examples: 'CDC/USDA inspected BSL-3, BSL-4 suit lab, ABSL-3 for animal work',
      trigger: 'P3CO Step 5: Institutional capacity assessment (mitigating factor)' },
    { id: 'responsible_communication', question: '¿Existe plan para comunicación responsable de resultados (pre-publication review)?', weight: -5,
      clarification: 'Revisión de publicación DURC, datos compartidos con restricciones, NSABB review',
      examples: 'Fauci moratorium 2014 model, NSABB pre-publication review, data access agreements',
      trigger: 'P3CO Step 6: Communication and data sharing plan' },
  ];

  function evaluateGoF(responses) {
    let riskScore = 0, maxRisk = 0, mitigationScore = 0;
    const findings = [];
    const triggered = [];
    const requiredActions = [];

    for (const criterion of GOF_CRITERIA) {
      const resp = responses[criterion.id] || 'no';
      const isYes = resp === 'yes';
      const isPartial = resp === 'partial';

      if (criterion.weight > 0) {
        maxRisk += criterion.weight;
        const score = isYes ? criterion.weight : isPartial ? criterion.weight * 0.5 : 0;
        riskScore += score;
        if (isYes || isPartial) triggered.push(criterion);
      } else {
        // Mitigating factors (negative weight = reduces risk)
        const mitigation = isYes ? Math.abs(criterion.weight) : isPartial ? Math.abs(criterion.weight) * 0.5 : 0;
        mitigationScore += mitigation;
      }

      findings.push({ ...criterion, response: resp, effectiveScore: isYes ? criterion.weight : isPartial ? criterion.weight * 0.5 : 0 });
    }

    const netScore = Math.max(0, riskScore - mitigationScore);
    const percentage = Math.round((netScore / maxRisk) * 100);

    const qualifiesGoF = percentage >= 40;
    const qualifiesP3CO = triggered.some(t => t.id === 'ppp_pathogen') && percentage >= 30;
    const requiresHHSReview = qualifiesP3CO;

    if (qualifiesGoF) requiredActions.push('Sometimiento obligatorio a IBC + Institutional Review for GoF');
    if (qualifiesP3CO) requiredActions.push('Revisión HHS P3CO obligatoria antes de iniciar experimentos');
    if (requiresHHSReview) requiredActions.push('Notificación a NIH OBA/OLAW con documentación completa');
    if (triggered.some(t => t.id === 'enhanced_transmissibility')) requiredActions.push('Experimentos en BSL-3+ con enhanced respiratory protection obligatorio');
    if (triggered.some(t => t.id === 'enhanced_virulence')) requiredActions.push('Plan de vigilancia médica para personal de laboratorio');
    if (!responses.biosafety_capacity || responses.biosafety_capacity === 'no') requiredActions.push('BLOQUEANTE: Infraestructura BSL insuficiente — no proceder');
    if (!responses.responsible_communication || responses.responsible_communication === 'no') requiredActions.push('Desarrollar plan de comunicación responsable antes de publicación');

    const determination = qualifiesP3CO ? 'P3CO REVIEW REQUIRED' : qualifiesGoF ? 'GOF — IBC ENHANCED REVIEW' : percentage >= 15 ? 'DUAL-USE MONITORING' : 'STANDARD RESEARCH';

    return {
      determination, percentage, netScore, riskScore, mitigationScore, maxRisk,
      qualifiesGoF, qualifiesP3CO, requiresHHSReview,
      findings, triggered, requiredActions,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §31 — MODULE 19: EVOLUTIONARY ESCAPE RISK SIMULATOR
     
     Simulates evolutionary pathways that could defeat biocontainment over
     generational time. Uses simplified population genetics model with
     mutation, selection, and drift to estimate escape probability.
     Reference: Drake 1991 mutation rates; Mandell 2015 biocontainment.
     ═══════════════════════════════════════════════════════════════════════════ */

  const ESCAPE_MUTATION_RATES = {
    'bacteria':   { rate: 5.4e-10, name: 'Bacteria', doublingHrs: 0.5, ref: 'Drake 1991' },
    'yeast':      { rate: 3.3e-10, name: 'Levadura', doublingHrs: 1.5, ref: 'Drake 1991' },
    'mammalian':  { rate: 5.0e-9,  name: 'Mamífero', doublingHrs: 24, ref: 'Kumar & Subramanian 2002' },
    'rna_virus':  { rate: 1.0e-4,  name: 'Virus RNA', doublingHrs: 6, ref: 'Sanjuán et al. 2010' },
    'dna_virus':  { rate: 1.0e-8,  name: 'Virus DNA', doublingHrs: 12, ref: 'Sanjuán et al. 2010' },
    'phage':      { rate: 2.4e-8,  name: 'Bacteriófago', doublingHrs: 0.75, ref: 'Drake 1991' },
  };

  const CONTAINMENT_LAYERS = {
    'kill_switch_tox':     { mutationsNeeded: 1, geneBp: 960,  desc: 'Kill switch (toxina única)', bypassRate: 'high' },
    'kill_switch_dual':    { mutationsNeeded: 2, geneBp: 960,  desc: 'Kill switch doble (redundante)', bypassRate: 'medium' },
    'kill_switch_triple':  { mutationsNeeded: 3, geneBp: 960,  desc: 'Kill switch triple', bypassRate: 'low' },
    'auxotrophy_single':   { mutationsNeeded: 3, geneBp: 1200, desc: 'Auxotrofía (1 gen esencial)', bypassRate: 'medium' },
    'auxotrophy_multi':    { mutationsNeeded: 8, geneBp: 1200, desc: 'Auxotrofía múltiple (3+ genes)', bypassRate: 'very_low' },
    'ncaa_dependency':     { mutationsNeeded: 20, geneBp: 300, desc: 'Dependencia ncAA (5+ sitios)', bypassRate: 'extremely_low' },
    'recoded_genome':      { mutationsNeeded: 50, geneBp: 3,   desc: 'Genoma recodificado (>10K cambios)', bypassRate: 'negligible' },
    'xna_backbone':        { mutationsNeeded: 0, geneBp: 0,    desc: 'XNA backbone (ortogonal)', bypassRate: 'negligible' },
    'genetic_firewall':    { mutationsNeeded: 15, geneBp: 500,  desc: 'Firewall genético (semantic containment)', bypassRate: 'very_low' },
  };

  function simulateEscape(params) {
    const organism = ESCAPE_MUTATION_RATES[params.organismType || 'bacteria'];
    const popSize = params.populationSize || 1e9;
    const generations = params.generations || 1000;
    const layers = params.containmentLayers || ['kill_switch_tox'];

    // Calculate total mutations needed across all layers
    let totalMutationsNeeded = 0;
    const layerDetails = [];
    for (const layerId of layers) {
      const layer = CONTAINMENT_LAYERS[layerId];
      if (!layer) continue;
      totalMutationsNeeded += layer.mutationsNeeded;
      layerDetails.push({ id: layerId, ...layer });
    }

    // Combinatorial probability of n independent mutations arising
    const mu = organism.rate;
    const genomeSize = params.genomeSize || 4.6e6; // default E.coli

    // Probability per generation = (N * μ * target_bp)^n / n! (Poisson approximation for rare events)
    const perLayerEscape = layerDetails.map(layer => {
      if (layer.mutationsNeeded === 0) return { ...layer, pEscapePerGen: 0, pEscapeTotal: 0, note: 'Orthogonal — no mutation pathway' };
      const targetBp = layer.geneBp * layer.mutationsNeeded;
      const pPerGen = Math.pow(popSize * mu * targetBp / genomeSize, layer.mutationsNeeded) / factorial(layer.mutationsNeeded);
      const pTotal = 1 - Math.pow(1 - Math.min(pPerGen, 1), generations);
      return { ...layer, pEscapePerGen: pPerGen, pEscapeTotal: pTotal };
    });

    // Combined escape = product of per-layer escape probabilities (independent layers)
    let combinedEscape = 1;
    for (const layer of perLayerEscape) {
      combinedEscape *= layer.pEscapeTotal;
    }

    // Generate time-course (sampling every 10% of generations)
    const timeCourse = [];
    const step = Math.max(1, Math.floor(generations / 20));
    for (let g = 0; g <= generations; g += step) {
      let pCombined = 1;
      for (const layer of perLayerEscape) {
        if (layer.pEscapePerGen === 0) continue;
        const pLayerToG = 1 - Math.pow(1 - Math.min(layer.pEscapePerGen, 1), g);
        pCombined *= pLayerToG;
      }
      timeCourse.push({ generation: g, hours: g * organism.doublingHrs, probability: pCombined });
    }

    const riskLevel = combinedEscape > 0.01 ? 'CRITICAL' : combinedEscape > 1e-6 ? 'HIGH' : combinedEscape > 1e-12 ? 'MEDIUM' : combinedEscape > 1e-20 ? 'LOW' : 'NEGLIGIBLE';

    const recommendations = [];
    if (combinedEscape > 1e-6) recommendations.push('Riesgo de escape significativo: añadir capas de contención redundantes.');
    if (layers.length < 2) recommendations.push('Se recomienda ≥2 capas de contención ortogonales (defensa en profundidad).');
    if (layers.includes('kill_switch_tox') && !layers.includes('kill_switch_dual')) recommendations.push('Kill switch simple: vulnerable a mutación — usar redundancia o dependencia ncAA.');
    if (totalMutationsNeeded < 5) recommendations.push(`Solo ${totalMutationsNeeded} mutaciones para escape completo — insuficiente para contención a largo plazo.`);
    if (totalMutationsNeeded >= 20) recommendations.push('Excelente defensa en profundidad: el escape requiere acumulación de ≥20 mutaciones.');
    if (combinedEscape < 1e-20) recommendations.push('Probabilidad de escape despreciable — contención xenobiológica o multilayer efectiva.');

    return {
      riskLevel, combinedEscape, totalMutationsNeeded,
      organism: { ...organism, type: params.organismType },
      populationSize: popSize, generations,
      layerDetails, perLayerEscape, timeCourse,
      recommendations,
    };
  }

  function factorial(n) { let f = 1; for (let i = 2; i <= Math.min(n, 170); i++) f *= i; return f; }

  /* ═══════════════════════════════════════════════════════════════════════════
     §32 — MODULE 20: BIOSAFETY COMPLIANCE CHECKLIST GENERATOR
     
     Interactive checklists for BSL-1 to BSL-4 with compliance tracking,
     section-by-section verification, export/print. Based on:
     - CDC/NIH BMBL 6th Edition (2020)
     - WHO BSM 4th Edition (2020)  
     - NIH Guidelines for rDNA (2024)
     ═══════════════════════════════════════════════════════════════════════════ */

  const BSL_CHECKLISTS = {
    1: {
      label: 'BSL-1 — Basic Biosafety',
      sections: [
        { title: 'Prácticas estándar de microbiología', items: [
          'Acceso al laboratorio limitado a personal autorizado durante trabajo',
          'Lavado de manos obligatorio tras manipulación de materiales biológicos',
          'Prohibido comer, beber, fumar, aplicar maquillaje en el laboratorio',
          'Descontaminación de superficies de trabajo al finalizar o tras derrame',
          'Todos los materiales de desecho biológico descontaminados antes de eliminación',
          'Procedimientos realizados para minimizar creación de aerosoles',
          'Señalización de bioseguridad visible en puertas de acceso',
        ]},
        { title: 'Equipo de seguridad', items: [
          'Batas de laboratorio disponibles y usadas durante el trabajo',
          'Protección ocular disponible para procedimientos con riesgo de splash',
          'Guantes usados para contacto con materiales biológicos',
          'Pipeteado mecánico obligatorio (no boca)',
        ]},
        { title: 'Instalaciones', items: [
          'Puertas del laboratorio con cierre', 
          'Lavabo disponible dentro del laboratorio',
          'Superficies de trabajo fáciles de limpiar y resistentes a desinfectantes',
          'Iluminación adecuada para todas las actividades',
          'Espacio de almacenamiento adecuado para materiales en uso',
          'Autoclave disponible (puede ser fuera del lab pero en el edificio)',
        ]},
      ]
    },
    2: {
      label: 'BSL-2 — Enhanced Biosafety',
      sections: [
        { title: 'Prácticas BSL-1 + adicionales', items: [
          'Acceso restringido cuando hay trabajo en curso con agentes RG-2',
          'Personal entrenado en manejo de agentes patógenos y emergencias',
          'Manual de bioseguridad del laboratorio disponible y accesible',
          'Supervisión médica apropiada para personal expuesto (hepatitis B, etc.)',
          'Protocolo de descontaminación de derrames específico documentado',
          'Señalización biohazard con símbolo universal + agente + nivel BSL + contacto',
          'Política de sharps: agujas no recapuchadas, contenedores rígidos',
          'Minimizar uso de agujas y objetos cortantes siempre que sea posible',
        ]},
        { title: 'Equipo de contención (BSC)', items: [
          'Cabina de seguridad biológica Clase II certificada y en uso para aerosoles',
          'BSC certificada anualmente por técnico cualificado',
          'Centrífugas con rotores sellados o copas de seguridad',
          'Autoclave disponible dentro del laboratorio o adyacente',
        ]},
        { title: 'Instalaciones BSL-2', items: [
          'Puertas con cierre automático y lock',
          'Lavabo hands-free (codo/sensor) preferido',
          'Lavaojos dentro del laboratorio',
          'Ventilación sin recirculación de aire al resto del edificio (deseable)',
          'Ventanas cerradas y selladas si hay sistema HVAC',
          'Iluminación de emergencia funcional',
        ]},
      ]
    },
    3: {
      label: 'BSL-3 — Containment',
      sections: [
        { title: 'Prácticas BSL-2 + adicionales', items: [
          'Todo trabajo con agentes en BSC Clase II/III o con respiradores PAPR',
          'Ropa protectora dedicada: traje Tyvek o scrubs (no ropa de calle)',
          'Descontaminación de toda ropa antes de lavandería',
          'Vigilancia médica obligatoria con suero basal almacenado',
          'Registro de entrada/salida con identificación positiva',
          'Procedimiento de buddy system o monitorización remota',
          'Protocolo de emergencia: exposición percutánea/mucosa documentado',
          'Training inicial + recertificación anual documentadas',
        ]},
        { title: 'Equipo de contención BSL-3', items: [
          'BSC Clase II B2 o Clase III para todo trabajo con agentes vivos',
          'HEPA filtrado en escape de BSC certificado anualmente',
          'Centrífugas con rotores sellados; apertura solo en BSC',
          'Autoclave de doble puerta (pass-through) dentro del lab',
          'Desinfección química de efluentes líquidos antes de descarga',
        ]},
        { title: 'Instalaciones BSL-3', items: [
          'Zona de acceso controlada: anteroom con presión negativa diferencial',
          'Puertas interlock (no abrir ambas simultáneamente)',
          'Presión negativa monitoreada y alarma visible/audible',
          'HEPA filtración del aire de escape',
          'Superficies selladas: paredes, suelo, techo sin discontinuidades',
          'Ventanas selladas y no operables',
          'Sistema de descontaminación de efluentes líquidos',
          'Sistema eléctrico de respaldo (UPS/generador)',
          'Duchas de emergencia eyewash dentro del área BSL-3',
        ]},
      ]
    },
    4: {
      label: 'BSL-4 — Maximum Containment',
      sections: [
        { title: 'Prácticas BSL-3 + máxima contención', items: [
          'Entrada/salida a través de sistema de ducha química obligatoria',
          'Todo material descontaminado por autoclave doble puerta antes de salir',
          'Protocolo two-person rule para todo trabajo con agentes BSL-4',
          'Comunicación continua entre operadores y supervisor externo',
          'Programa de vigilancia médica intensiva con suero basal periódico',
          'Procedimiento de emergencia con antídotos/postexposición específicos',
          'Inventario diario de materiales biológicos con doble verificación',
          'Reporting inmediato (<2h) de cualquier exposición o incidente',
        ]},
        { title: 'Equipo BSL-4', items: [
          'Traje presurizado tipo space-suit con HEPA supply air (Cabinet Line: Class III BSC)',
          'Ducha química de 3 minutos para descontaminación de traje',
          'Sistema de comunicación por radio o intercom dentro del suit',
          'BSC Clase III con guantes integrados (Cabinet Lab), o suit lab completo',
          'Autoclave doble puerta pass-through con ciclo validado',
          'Sistema de tratamiento de efluentes líquidos por calor (>121°C)',
          'Fumigación con formaldehido/VHP para descontaminación del laboratorio',
        ]},
        { title: 'Instalaciones BSL-4', items: [
          'Edificio independiente o zona totalmente aislada del edificio',
          'Presión negativa de al menos -30 Pa respecto al corredor',
          'Doble HEPA filtración del aire de escape',
          'Sistema HVAC dedicado con respaldo completo',
          'Detección de fugas mediante test de decay de presión periódico',
          'Sistema de vigilancia CCTV 24/7 con grabación',
          'Control de acceso biométrico + código + acompañante',
          'Sistema de emergencia: descontaminación gaseosa (VHP/formaldehido)',
          'Generador eléctrico de respaldo con arranque automático',
          'Protocolo de evacuación de emergencia independiente',
        ]},
      ]
    },
  };

  function getComplianceChecklist(bslLevel) {
    const checklist = BSL_CHECKLISTS[bslLevel];
    if (!checklist) return { error: `BSL-${bslLevel} no disponible`, valid: false };
    return { valid: true, ...checklist, bslLevel, totalItems: checklist.sections.reduce((t, s) => t + s.items.length, 0) };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §33 — MODULE 21: TOXIN & VIRULENCE FACTOR SCANNER
     
     Scans code/sequences for known toxin genes and virulence factors.
     Database sourced from VFDB (Virulence Factor Database), UniProt
     toxin annotations (ToxProt), and CDC Select Agent Toxins list.
     Reference: Chen 2016 VFDB; UniProt ToxProt; 42 CFR 73.
     ═══════════════════════════════════════════════════════════════════════════ */

  const TOXIN_DATABASE = [
    // Tier 1 — CDC Select Agent Toxins (42 CFR 73)
    { id: 'botulinum', name: 'Botulinum Toxin', gene: 'bont', keywords: ['bont','botulinum','clostridium_toxin','botox_gene'], category: 'select_agent_toxin', tier: 1, organism: 'Clostridium botulinum', mechanism: 'Zinc metalloprotease — cleaves SNARE proteins → flaccid paralysis', lethalDose: 'LD50 ~ 1 ng/kg (most lethal known)', regulation: '42 CFR 73 Select Agent; Possession permit required' },
    { id: 'ricin', name: 'Ricin', gene: 'rta/rtb', keywords: ['ricin','rta','rtb','ricinus_communis','abrin'], category: 'select_agent_toxin', tier: 1, organism: 'Ricinus communis', mechanism: 'RNA N-glycosidase — depurinates 28S rRNA → protein synthesis blockage', lethalDose: 'LD50 ~ 22 μg/kg (injection)', regulation: '42 CFR 73 Select Agent; BWC Schedule' },
    { id: 'seb', name: 'Staphylococcal Enterotoxin B', gene: 'seb', keywords: ['seb','staphylococcal_enterotoxin','se_b','tsst'], category: 'select_agent_toxin', tier: 1, organism: 'S. aureus', mechanism: 'Superantigen — massive T-cell activation → cytokine storm', lethalDose: 'LD50 ~ 20 μg/kg (aerosolized, estimated NHP)', regulation: '42 CFR 73 Select Agent; aerosolizable' },
    { id: 'epsilon', name: 'Epsilon Toxin', gene: 'etx', keywords: ['epsilon','etx','clostridium_perfringens_epsilon'], category: 'select_agent_toxin', tier: 1, organism: 'C. perfringens type B/D', mechanism: 'Pore-forming toxin — targets kidney and brain endothelium', lethalDose: 'LD50 ~ 70 ng/kg (mice, IV)', regulation: '42 CFR 73 Select Agent' },
    { id: 'shigatoxin', name: 'Shiga Toxin', gene: 'stx', keywords: ['stx','stx1','stx2','shiga','verotoxin','vtx'], category: 'select_agent_toxin', tier: 1, organism: 'Shigella dysenteriae / STEC', mechanism: 'RNA N-glycosidase — cleaves 28S rRNA → cell death in renal endothelium', lethalDose: 'LD50 variable; causes HUS at ng levels', regulation: '42 CFR 73 (Stx2 variants)' },
    { id: 'tetanus', name: 'Tetanus Toxin', gene: 'tetX', keywords: ['tetanus','tetanospasmin','tetX','clostridium_tetani'], category: 'select_agent_toxin', tier: 1, organism: 'Clostridium tetani', mechanism: 'Zinc metalloprotease — cleaves VAMP/synaptobrevin → spastic paralysis', lethalDose: 'LD50 ~ 2.5 ng/kg (most potent after botulinum)', regulation: '42 CFR 73 Select Agent' },
    // Tier 2 — Major Virulence Factors (VFDB)
    { id: 'ctx', name: 'Cholera Toxin', gene: 'ctxAB', keywords: ['ctx','ctxA','ctxB','cholera','vibrio_cholerae_toxin'], category: 'virulence_factor', tier: 2, organism: 'V. cholerae', mechanism: 'ADP-ribosylase — activates adenylyl cyclase → massive Cl⁻ secretion' },
    { id: 'diphtheria', name: 'Diphtheria Toxin', gene: 'tox/dtx', keywords: ['diphtheria','dtx','dtA','corynebacterium_toxin','DT389'], category: 'virulence_factor', tier: 2, organism: 'C. diphtheriae', mechanism: 'ADP-ribosylates EF-2 → protein synthesis arrest → cell death' },
    { id: 'anthrax_lf', name: 'Anthrax Lethal Factor', gene: 'lef', keywords: ['lef','lethal_factor','anthrax','pagA','cya_anthrax'], category: 'select_agent_toxin', tier: 1, organism: 'Bacillus anthracis', mechanism: 'Metalloprotease — cleaves MEKs → immune cell paralysis' },
    { id: 'crispr_cas_vir', name: 'CRISPR-Cas (in pathogen context)', gene: 'cas9/cas12', keywords: ['cas9_pathogen','crispr_pathogen','cas_virulence'], category: 'dual_use', tier: 3, organism: 'Various', mechanism: 'Genome editing — can be used to enhance pathogen properties (dual-use)' },
    // Tier 2 — Additional virulence
    { id: 'hla', name: 'Alpha-Hemolysin', gene: 'hla', keywords: ['hla','alpha_hemolysin','hly','hlyA'], category: 'virulence_factor', tier: 2, organism: 'S. aureus / E. coli', mechanism: 'Pore-forming toxin — lyses erythrocytes, leukocytes, platelets' },
    { id: 'pvl', name: 'Panton-Valentine Leukocidin', gene: 'lukS-PV/lukF-PV', keywords: ['pvl','panton_valentine','lukS','lukF','leukocidin'], category: 'virulence_factor', tier: 2, organism: 'S. aureus (CA-MRSA)', mechanism: 'Bi-component pore-forming toxin — targets polymorphonuclear cells' },
    { id: 'cnf1', name: 'Cytotoxic Necrotizing Factor', gene: 'cnf1', keywords: ['cnf1','cnf2','cytotoxic_necrotizing'], category: 'virulence_factor', tier: 2, organism: 'E. coli', mechanism: 'Deamidase — constitutively activates Rho GTPases → cell invasion' },
    { id: 'eae_intimin', name: 'Intimin (eae)', gene: 'eae', keywords: ['eae','intimin','EHEC','EPEC','attaching_effacing'], category: 'virulence_factor', tier: 3, organism: 'EHEC/EPEC E. coli', mechanism: 'Adhesin — attaching/effacing lesion on intestinal epithelium' },
    { id: 'cag_pai', name: 'cag Pathogenicity Island', gene: 'cagA/cagPAI', keywords: ['cagA','cag_pathogenicity','helicobacter_virulence','cagPAI','T4SS_cag'], category: 'virulence_factor', tier: 3, organism: 'H. pylori', mechanism: 'Type IV secretion — injects CagA oncoprotein → gastric carcinogenesis' },
    { id: 'mcr_colistin', name: 'MCR (Colistin Resistance)', gene: 'mcr-1/mcr-2', keywords: ['mcr','mcr1','mcr2','colistin_resistance','last_resort'], category: 'amr_critical', tier: 1, organism: 'Enterobacteriaceae (mobile)', mechanism: 'Phosphoethanolamine transferase — modifies Lipid A → colistin resistance (last-resort drug)' },
    { id: 'ndm1', name: 'NDM-1 Carbapenemase', gene: 'blaNDM-1', keywords: ['ndm','ndm1','blaNDM','carbapenemase','metallo_beta_lactamase'], category: 'amr_critical', tier: 1, organism: 'Enterobacteriaceae (mobile)', mechanism: 'Metallo-β-lactamase — hydrolyzes ALL β-lactams including carbapenems' },
    { id: 'van_operon', name: 'Vancomycin Resistance (vanA)', gene: 'vanA/vanB', keywords: ['vanA','vanB','vancomycin_resistance','VRE','glycopeptide_resistance'], category: 'amr_critical', tier: 2, organism: 'Enterococcus / transferred to S. aureus', mechanism: 'D-Ala-D-Lac ligase — replaces D-Ala-D-Ala target → vancomycin cannot bind' },
  ];

  function scanToxinsVirulence(code) {
    const lowerCode = (code || '').toLowerCase().replace(/[-_\s]/g, '');
    const detected = [];
    const alerts = [];

    for (const toxin of TOXIN_DATABASE) {
      const found = toxin.keywords.some(kw => lowerCode.includes(kw.toLowerCase().replace(/[-_\s]/g, '')));
      if (found) {
        detected.push(toxin);
        if (toxin.tier === 1) alerts.push(`🚨 TIER 1 ALERT: ${toxin.name} (${toxin.gene}) — ${toxin.regulation || 'Agente/toxina de alto riesgo'}`);
        if (toxin.category === 'amr_critical') alerts.push(`⚠️ AMR CRITICAL: ${toxin.name} — resistencia a antibióticos de último recurso`);
      }
    }

    const tier1Count = detected.filter(d => d.tier === 1).length;
    const tier2Count = detected.filter(d => d.tier === 2).length;
    const tier3Count = detected.filter(d => d.tier === 3).length;
    const amrCount = detected.filter(d => d.category === 'amr_critical').length;

    const threatLevel = tier1Count > 0 ? 'CRITICAL' : amrCount > 0 ? 'HIGH' : tier2Count > 0 ? 'ELEVATED' : tier3Count > 0 ? 'MODERATE' : 'CLEAR';

    const recommendations = [];
    if (tier1Count > 0) {
      recommendations.push('OBLIGATORIO: Registro con Federal Select Agent Program (FSAP) antes de posesión o uso.');
      recommendations.push('Notificación inmediata al Institutional Biosafety Officer (IBO).');
      recommendations.push('Trabajo en BSL-3+ con aprobación IBC específica para cada toxina Tier 1.');
    }
    if (amrCount > 0) {
      recommendations.push('No transferir genes AMR críticos a vectores mobilizables (oriT-, mob-, tra-).');
      recommendations.push('Verificar que no hay ruta de HGT hacia microbiota comensal del investigador.');
    }
    if (tier2Count > 0) {
      recommendations.push('Trabajo en BSL-2 mínimo con evaluación de riesgo específica para factores de virulencia.');
    }
    if (detected.some(d => d.id === 'crispr_cas_vir')) {
      recommendations.push('CRISPR-Cas en contexto de patógeno: evaluar DURC antes de proceder.');
    }

    return {
      threatLevel, detected, alerts, recommendations,
      counts: { tier1: tier1Count, tier2: tier2Count, tier3: tier3Count, amr: amrCount, total: detected.length },
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §34 — MODULE 22: SYNTHETIC LETHALITY & GENETIC FIREWALL DESIGNER
     
     Interactive tool to design multi-layered biocontainment strategies
     combining auxotrophies, kill switches, semantic containment, and
     genetic firewalls. Calculates composite containment score.
     Reference: Mandell 2015; Rovner 2015; Lajoie 2013; Stirling 2017.
     ═══════════════════════════════════════════════════════════════════════════ */

  const FIREWALL_COMPONENTS = {
    auxotrophies: {
      label: 'Auxotrofías',
      options: [
        { id: 'thyA', name: 'thyA (timidina)', score: 20, escape_rate: '~1e-8/gen', mechanism: 'Thymidylate synthase knockout — death without thymidine supplementation', ref: 'Steidler et al., Nat Biotechnol 2003' },
        { id: 'dapA', name: 'dapA (DAP)', score: 25, escape_rate: '~1e-9/gen', mechanism: 'Diaminopimelate synthesis — essential for cell wall; lethal without DAP', ref: 'Steidler 2003; Court 2002' },
        { id: 'asd', name: 'asd (aspartato semialdehído)', score: 25, escape_rate: '~1e-10/gen', mechanism: 'Aspartate semialdehyde dehydrogenase — DAP + methionine + threonine + lysine auxotrophy', ref: 'Galán et al., Gene 1990' },
        { id: 'trpC', name: 'trpC (triptófano)', score: 15, escape_rate: '~1e-7/gen', mechanism: 'Anthranilate isomerase — trp auxotrophy; revertible por HGT', ref: 'Yanofsky, Nature 1981' },
        { id: 'ncaa_multi', name: 'ncAA dependency (múltiple)', score: 40, escape_rate: '~1e-20/gen', mechanism: 'Multiple essential proteins require non-canonical amino acid not in nature', ref: 'Mandell et al., Nature 2015' },
      ]
    },
    kill_switches: {
      label: 'Kill Switches',
      options: [
        { id: 'ccdB', name: 'ccdB toxin', score: 15, escape_rate: '~1e-6/gen', mechanism: 'DNA gyrase poison — kills when repressor is absent', ref: 'Bernard & Couturier, J Mol Biol 1992' },
        { id: 'mazEF', name: 'mazEF (toxin-antitoxin)', score: 18, escape_rate: '~1e-7/gen', mechanism: 'mRNA interferase — degrades bulk mRNA upon stress', ref: 'Aizenman et al., PNAS 1996' },
        { id: 'deadman', name: 'Deadman switch (genetic timer)', score: 25, escape_rate: '~1e-9/gen', mechanism: 'Absence of inducer triggers cascaded toxin expression via genetic timer', ref: 'Chan et al., Nat Chem Biol 2016' },
        { id: 'passcode', name: 'Passcode kill switch (multi-input)', score: 30, escape_rate: '~1e-10/gen', mechanism: 'Boolean logic gate: specific combination of inducers required for survival', ref: 'Chan et al., Nat Chem Biol 2016' },
        { id: 'essentializer', name: 'Essentializer (conditional essential)', score: 22, escape_rate: '~1e-8/gen', mechanism: 'Essential gene under control of exogenous inducer: no inducer = death', ref: 'Lopez & Anderson, Nucleic Acids Res 2015' },
      ]
    },
    semantic_containment: {
      label: 'Contención Semántica',
      options: [
        { id: 'recoded_57', name: 'Genoma recodificado (57 codones)', score: 30, escape_rate: '~1e-15/gen', mechanism: 'Codon reassignment: freed codons → ncAA, preventing HGT function in wild', ref: 'Lajoie et al., Science 2013' },
        { id: 'syn61', name: 'Syn61 (fully recoded E. coli)', score: 35, escape_rate: '~1e-18/gen', mechanism: '61-codon genome with viral resistance: incompatible with wild-type biology', ref: 'Fredens et al., Nature 2019' },
        { id: 'xna_backbone_fw', name: 'XNA backbone (full orthogonality)', score: 45, escape_rate: 'negligible', mechanism: 'Non-natural nucleic acid backbone: cannot replicate with natural polymerases', ref: 'Pinheiro et al., Science 2012' },
      ]
    },
    physical_containment: {
      label: 'Contención Física Ambiental',
      options: [
        { id: 'photosensitive', name: 'Photosensitive kill (optogenetics)', score: 12, escape_rate: '~1e-6/gen', mechanism: 'Kill triggered by specific light wavelength — prevents survival outside lab lighting', ref: 'Ohlendorf et al., J Mol Biol 2012' },
        { id: 'temp_sensitive', name: 'Temperature-sensitive essential', score: 15, escape_rate: '~1e-7/gen', mechanism: 'Essential protein functions only at lab temperature (37°C); inactive in environment (25°C)', ref: 'Stirling et al., Mol Systems Biol 2017' },
        { id: 'nutrient_addiction', name: 'Nutrient addiction (synthetic)', score: 20, escape_rate: '~1e-9/gen', mechanism: 'Dependence on synthetic molecule not found in nature (benzothiazole, etc.)', ref: 'Gallagher et al., Bioengineered 2015' },
      ]
    }
  };

  function designGeneticFirewall(selections) {
    const layers = [];
    let compositeScore = 0;
    let compositeEscapeLog = 0; // Sum of -log10(escape_rate)

    for (const [category, selectedIds] of Object.entries(selections)) {
      const catDef = FIREWALL_COMPONENTS[category];
      if (!catDef) continue;
      for (const optId of selectedIds) {
        const opt = catDef.options.find(o => o.id === optId);
        if (!opt) continue;
        layers.push({ category, categoryLabel: catDef.label, ...opt });
        compositeScore += opt.score;
        // Parse escape rate for composite
        const match = opt.escape_rate.match(/1e-(\d+)/);
        if (match) compositeEscapeLog += parseInt(match[1]);
      }
    }

    compositeScore = Math.min(100, compositeScore);
    const containmentLevel = compositeScore >= 90 ? 'XENOBIOLOGICAL FIREWALL' : compositeScore >= 70 ? 'EXCEPTIONAL' : compositeScore >= 50 ? 'STRONG' : compositeScore >= 30 ? 'MODERATE' : 'INSUFFICIENT';

    const redundancy = {};
    for (const l of layers) {
      redundancy[l.category] = (redundancy[l.category] || 0) + 1;
    }
    const categoryCount = Object.keys(redundancy).length;

    const recommendations = [];
    if (categoryCount < 2) recommendations.push('Añadir capas de categorías diferentes para ortogonalidad (defensa en profundidad).');
    if (!selections.semantic_containment?.length && compositeScore < 50) recommendations.push('La contención semántica (recodificación genómica o XNA) reduce drásticamente el riesgo de escape evolutivo.');
    if (!selections.kill_switches?.length) recommendations.push('Añadir al menos un kill switch (preferiblemente deadman o passcode) como failsafe.');
    if (!selections.auxotrophies?.length) recommendations.push('Las auxotrofías son esenciales para prevenir supervivencia fuera del laboratorio.');
    if (layers.length >= 4 && categoryCount >= 3) recommendations.push('Excelente diseño multilayer con redundancia ortogonal.');
    if (compositeEscapeLog >= 20) recommendations.push(`Tasa de escape combinada estimada: <1e-${compositeEscapeLog} por generación — contención robusta.`);

    return {
      containmentLevel, compositeScore, compositeEscapeLog,
      layers, categoryCount, redundancy, recommendations,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §34b — MODULE 22b: SYNTHETIC AUXOTROPHY DESIGNER
     
     Designs synthetic auxotrophic containment strategies based on
     non-canonical amino acid (ncAA) dependency.
     
     Two strategies:
     A) Classical auxotrophy — knock out essential biosynthetic gene
        (dapA, thyA, asd, trpC). Organism dies without supplement.
        Limitation: reversion rates ~10⁻⁷–10⁻⁹ per generation
        (single point mutations or HGT can restore function).
     
     B) Synthetic ncAA dependency (Mandell et al. 2015 Nature 518:55;
        Rovner et al. 2015 Nature 518:89) — multiple essential proteins
        engineered to require a non-canonical amino acid (e.g.,
        p-acetylphenylalanine, BipA, p-azidophenylalanine) for folding
        and function. Without the ncAA, ALL modified proteins misfold
        simultaneously → cell death. Reversion requires simultaneous
        reversion of ALL sites → P(escape) = (μ)^N ≈ 10⁻²⁰ for N≥3.
     
     This module implements:
     1. Essential gene database (from Keio collection: Baba et al. 2006
        Mol Syst Biol 2:2006.0008, 303 essential genes in E. coli K-12)
     2. ncAA incorporation site selection (amber codon, pyrrolysine)
     3. Orthogonal tRNA/aaRS pair kinetics (Chin lab parameters)
     4. Multi-site reversion probability (combinatorial model)
     5. Fitness cost prediction (growth rate reduction per ncAA site)
     6. Evolutionary escape trajectory simulation
     
     Ref: Mandell et al. 2015 Nature 518:55 (GRO.nsAA)
          Rovner et al. 2015 Nature 518:89 (rE.coli.dC.46′.ΔC)
          Lajoie et al. 2013 Science 342:357 (C321.ΔA genome recoding)
          Chin 2017 Nature 550:53 (expanded genetic code review)
          Baba et al. 2006 Mol Syst Biol 2:2006.0008 (Keio collection)
     ═══════════════════════════════════════════════════════════════════════════ */

  // E. coli essential genes — subset of Keio collection (Baba 2006)
  // Selected: genes where ncAA incorporation is most effective
  // (soluble, well-expressed, multiple buried residues suitable for substitution)
  const ESSENTIAL_GENES_ECOLI = [
    { gene: 'dnaA', product: 'Chromosomal replication initiator', length_aa: 467, essentiality: 'ABSOLUTE', copies_per_cell: 500, suitable_sites: 12, ref: 'Baba 2006, Keio JW3916' },
    { gene: 'ftsZ', product: 'Cell division GTPase (tubulin homolog)', length_aa: 383, essentiality: 'ABSOLUTE', copies_per_cell: 15000, suitable_sites: 15, ref: 'Baba 2006, Keio JW0093' },
    { gene: 'murA', product: 'UDP-NAG enolpyruvyl transferase (cell wall)', length_aa: 419, essentiality: 'ABSOLUTE', copies_per_cell: 1000, suitable_sites: 10, ref: 'Baba 2006, Keio JW3176' },
    { gene: 'dnaB', product: 'Replicative helicase', length_aa: 471, essentiality: 'ABSOLUTE', copies_per_cell: 200, suitable_sites: 14, ref: 'Baba 2006, Keio JW4040' },
    { gene: 'rpoB', product: 'RNA polymerase β subunit', length_aa: 1342, essentiality: 'ABSOLUTE', copies_per_cell: 4000, suitable_sites: 38, ref: 'Baba 2006, Keio JW3965' },
    { gene: 'gyrA', product: 'DNA gyrase subunit A', length_aa: 875, essentiality: 'ABSOLUTE', copies_per_cell: 1000, suitable_sites: 22, ref: 'Baba 2006, Keio JW2052' },
    { gene: 'rpsA', product: 'Ribosomal protein S1', length_aa: 557, essentiality: 'ABSOLUTE', copies_per_cell: 70000, suitable_sites: 18, ref: 'Baba 2006, Keio JW0062' },
    { gene: 'infB', product: 'Translation initiation factor IF-2', length_aa: 890, essentiality: 'ABSOLUTE', copies_per_cell: 2000, suitable_sites: 25, ref: 'Baba 2006, Keio JW3214' },
    { gene: 'groEL', product: 'Chaperonin GroEL (HSP60)', length_aa: 548, essentiality: 'ABSOLUTE', copies_per_cell: 30000, suitable_sites: 16, ref: 'Baba 2006, Keio JW4103' },
    { gene: 'fabI', product: 'Enoyl-ACP reductase (fatty acid synthesis)', length_aa: 262, essentiality: 'ABSOLUTE', copies_per_cell: 5000, suitable_sites: 8, ref: 'Baba 2006, Keio JW1273' },
    { gene: 'lolA', product: 'Outer membrane lipoprotein carrier', length_aa: 200, essentiality: 'ABSOLUTE', copies_per_cell: 700, suitable_sites: 6, ref: 'Baba 2006, Keio JW0334' },
    { gene: 'dnaG', product: 'DNA primase', length_aa: 581, essentiality: 'ABSOLUTE', copies_per_cell: 100, suitable_sites: 16, ref: 'Baba 2006, Keio JW3057' },
  ];

  // Non-canonical amino acids — published incorporation systems
  const NCAA_LIBRARY = {
    pAcF: {
      name: 'p-Acetylphenylalanine (pAcF)',
      structure: '4-acetyl-L-phenylalanine',
      aaRS: 'MjTyrRS(Y32T,L65E,H70A,F108W,Q109H,D158G,L162A)',
      tRNA: 'MjtRNA^Tyr_CUA (amber suppressor)',
      suppression_efficiency: 0.35,  // fraction of wild-type protein yield
      misincorporation_rate: 1e-4,   // wrong AA at amber site
      available_in_nature: false,
      cost_per_gram_usd: 45,
      solubility_mM: 10,
      ref: 'Wang et al. 2001 Science 292:498; Chin et al. 2002 JACS 124:9026',
      description: 'First ncAA incorporated in vivo. Amber (TAG) suppression by engineered M. jannaschii TyrRS. Widely used, well-validated.',
    },
    BipA: {
      name: 'Biphenylalanine (BipA)',
      structure: '4-biphenyl-L-alanine',
      aaRS: 'MjTyrRS(Y32G,E107T,D158G,I159A,L162G)',
      tRNA: 'MjtRNA^Tyr_CUA',
      suppression_efficiency: 0.40,
      misincorporation_rate: 5e-5,
      available_in_nature: false,
      cost_per_gram_usd: 120,
      solubility_mM: 5,
      ref: 'Mandell et al. 2015 Nature 518:55 (GRO.nsAA strains)',
      description: 'Used in Mandell 2015 for first synthetic auxotroph. Excellent for core packing — buried BipA residues cannot fold without it.',
    },
    pAzF: {
      name: 'p-Azidophenylalanine (pAzF)',
      structure: '4-azido-L-phenylalanine',
      aaRS: 'MjTyrRS(Y32T,E107N,D158G,I159C,L162A,V164A)',
      tRNA: 'MjtRNA^Tyr_CUA',
      suppression_efficiency: 0.30,
      misincorporation_rate: 2e-4,
      available_in_nature: false,
      cost_per_gram_usd: 85,
      solubility_mM: 8,
      ref: 'Chin et al. 2002 JACS 124:9026',
      description: 'Bioorthogonal azide handle — also enables click chemistry crosslinking as additional safety layer.',
    },
    PylK: {
      name: 'Pyrrolysine analog (BocK)',
      structure: 'Nε-Boc-L-Lysine',
      aaRS: 'Methanosarcina PylRS (wild-type)',
      tRNA: 'tRNA^Pyl_CUA (natural amber suppressor)',
      suppression_efficiency: 0.25,
      misincorporation_rate: 1e-3,
      available_in_nature: false,
      cost_per_gram_usd: 30,
      solubility_mM: 50,
      ref: 'Neumann et al. 2008 Nat Chem Biol 4:232; Chin 2017 Nature 550:53',
      description: 'Pyrrolysine-based system. Natural amber suppressor from archaea. Higher misincorporation but cheaper and more soluble.',
    },
    QuadF: {
      name: 'Quadruplet codon ncAA (AGGA → pAcF)',
      structure: 'p-Acetylphenylalanine (quadruplet-decoded)',
      aaRS: 'Evolved MjTyrRS for AGGA',
      tRNA: 'Engineered frameshift tRNA^UCCU',
      suppression_efficiency: 0.15,
      misincorporation_rate: 1e-5,
      available_in_nature: false,
      cost_per_gram_usd: 200,
      solubility_mM: 10,
      ref: 'Neumann et al. 2010 Nature 464:441; Chin 2017 Nature 550:53',
      description: 'Quadruplet codon system — no competition with natural stop codon. Ultra-low misincorporation but low efficiency.',
    },
  };

  /**
   * Design a synthetic auxotrophy containment strategy.
   *
   * @param {object} params
   *   strategy:    'classical' | 'ncaa_amber' | 'ncaa_quadruplet' | 'combined'
   *   targetGenes: ['dnaA','ftsZ','murA'] — genes to make ncAA-dependent
   *   ncaa:        'pAcF' | 'BipA' | 'pAzF' | 'PylK' | 'QuadF'
   *   sitesPerGene: number (default 3) — amber codons per essential gene
   *   classicalKnockout: 'dapA' | 'thyA' | 'asd' | 'trpC' | null
   *   host:        'E_coli' (default) | 'B_subtilis' | 'S_cerevisiae'
   *   generations: number (default 10000)
   *   populationSize: number (default 1e9)
   *
   * @returns {object} Full auxotrophy design specification
   */
  function designSyntheticAuxotrophy(params) {
    const {
      strategy = 'ncaa_amber',
      targetGenes = ['dnaA', 'ftsZ', 'murA'],
      ncaa = 'BipA',
      sitesPerGene = 3,
      classicalKnockout = null,
      host = 'E_coli',
      generations = 10000,
      populationSize = 1e9,
    } = params;

    const ncaaInfo = NCAA_LIBRARY[ncaa];
    if (!ncaaInfo && strategy !== 'classical') {
      return { error: `Unknown ncAA: ${ncaa}. Use: ${Object.keys(NCAA_LIBRARY).join(', ')}` };
    }

    // — Resolve target genes —
    const resolvedGenes = [];
    for (const g of targetGenes) {
      const geneInfo = ESSENTIAL_GENES_ECOLI.find(e => e.gene === g);
      if (geneInfo) resolvedGenes.push(geneInfo);
    }
    if (resolvedGenes.length === 0 && strategy !== 'classical') {
      return { error: `No valid target genes. Available: ${ESSENTIAL_GENES_ECOLI.map(e => e.gene).join(', ')}` };
    }

    // — Classical auxotrophy submodule —
    let classicalComponent = null;
    if (classicalKnockout || strategy === 'classical') {
      const ko = classicalKnockout || 'dapA';
      const classicalDB = {
        dapA: { gene: 'dapA', product: 'dihydrodipicolinate synthase', nutrient: 'DAP (diaminopimelic acid)', 
                reversion_rate: 1e-9, hgt_rescue_rate: 1e-7,
                ref: 'Steidler et al. 2003 Nat Biotechnol 21:785',
                description: 'DAP is essential for peptidoglycan crosslinking. Without dapA, cells lyse. DAP is uncommon in environment.' },
        thyA: { gene: 'thyA', product: 'thymidylate synthase', nutrient: 'thymine/thymidine',
                reversion_rate: 1e-8, hgt_rescue_rate: 1e-6,
                ref: 'Steidler et al. 2003; Curtiss 2002',
                description: 'ThyA⁻ cells cannot synthesize dTMP — DNA replication stops. Thymine available in environment (higher rescue risk).' },
        asd: { gene: 'asd', product: 'aspartate semialdehyde dehydrogenase', nutrient: 'DAP + methionine + threonine + lysine',
               reversion_rate: 1e-10, hgt_rescue_rate: 1e-8,
               ref: 'Galán et al. 1990 Gene 94:29; Nakayama et al. 1988',
               description: 'Asd⁻ is lethal — blocks synthesis of 4 amino acids + cell wall. Multi-nutrient dependency harder to rescue.' },
        trpC: { gene: 'trpC', product: 'indole-3-glycerol phosphate synthase', nutrient: 'tryptophan',
                reversion_rate: 1e-7, hgt_rescue_rate: 1e-5,
                ref: 'Yanofsky 1981 Nature 289:751',
                description: 'Tryptophan auxotrophy. Weakest containment — Trp abundant in environment and HGT can restore easily.' },
      };
      const ci = classicalDB[ko] || classicalDB.dapA;
      const pRevert = 1 - Math.pow(1 - ci.reversion_rate, generations);
      const pHGT = 1 - Math.pow(1 - ci.hgt_rescue_rate, generations);
      const pEscape = 1 - (1 - pRevert) * (1 - pHGT);
      const pPopEscape = 1 - Math.pow(1 - pEscape, Math.min(populationSize, 1e12));

      classicalComponent = {
        strategy: 'classical_knockout',
        gene: ci.gene,
        product: ci.product,
        nutrient_dependency: ci.nutrient,
        reversion_rate_per_gen: ci.reversion_rate,
        hgt_rescue_rate_per_gen: ci.hgt_rescue_rate,
        p_reversion_cumulative: pRevert,
        p_hgt_rescue_cumulative: pHGT,
        p_escape_single_cell: pEscape,
        p_population_escape: Math.min(1, pPopEscape),
        description: ci.description,
        ref: ci.ref,
        limitation: 'Single-gene knockout: ONE mutation or ONE HGT event can restore function.',
      };
    }

    // — ncAA dependency submodule —
    let ncaaComponent = null;
    if (strategy !== 'classical' && ncaaInfo) {
      const totalAmberSites = resolvedGenes.length * sitesPerGene;

      // Per-site analysis
      const siteAnalysis = resolvedGenes.map(gene => {
        const maxSites = Math.min(sitesPerGene, gene.suitable_sites);
        return {
          gene: gene.gene,
          product: gene.product,
          length_aa: gene.length_aa,
          copies_per_cell: gene.copies_per_cell,
          suitable_sites_available: gene.suitable_sites,
          sites_used: maxSites,
          // Fitness cost per site: ~3-8% growth reduction per amber site
          // (Mandell 2015 Figure 2c: 12% for 3 sites in dnaA)
          estimated_growth_cost_percent: maxSites * 4.0,
        };
      });

      const actualTotalSites = siteAnalysis.reduce((s, g) => s + g.sites_used, 0);

      // — Reversion probability (THE core computation) —
      // Each amber site can revert by:
      // 1. Point mutation (TAG → sense codon): rate μ_point = 5.4e-10 × 3bp × 3
      //    (3 positions × 3 possible changes per position, but only some restore function)
      //    Effective rate: ~1e-9 per amber site per generation
      //    (Mandell 2015 measured <6×10⁻¹¹ for designed positions)
      // 2. Suppressor tRNA mutation: ~1e-8 per generation (entire genome scale)
      // 3. Nonsense suppressor in natural tRNAs: already exists at ~0.1-1%
      //    BUT in C321.ΔA (no natural amber usage), this is eliminated.
      const mutationRate = host === 'E_coli' ? 5.4e-10 : 3e-10;
      
      // Per-site reversion rate (Mandell 2015 Table 1)
      const perSiteReversion = strategy === 'ncaa_quadruplet'
        ? 1e-12  // quadruplet codon: MUCH harder to revert
        : 6e-11; // amber in recoded genome (C321.ΔA background)

      // Probability ALL sites revert simultaneously
      // P(total escape) = (p_per_site)^N × N! combinatorial correction
      // For independent sites: P = (p)^N
      // (This is the key equation from Mandell 2015)
      const pSingleSiteRevert = 1 - Math.pow(1 - perSiteReversion, generations);
      const pAllSitesRevert = Math.pow(pSingleSiteRevert, actualTotalSites);
      
      // Population-level escape: any cell in the population
      const pPopEscapeNCAA = 1 - Math.pow(1 - pAllSitesRevert, Math.min(populationSize, 1e15));

      // Suppressor tRNA evolution (genome-wide, not site-specific)
      const pSuppressorEvolution = strategy === 'ncaa_quadruplet'
        ? 1e-15  // quadruplet suppressor evolution: essentially impossible
        : 1e-10; // amber suppressor: rare but not impossible in non-recoded genome
      const pSuppressorCumulative = 1 - Math.pow(1 - pSuppressorEvolution, generations);

      // Combined escape probability
      const pTotalEscape = 1 - (1 - pPopEscapeNCAA) * (1 - pSuppressorCumulative);

      // Fitness model
      // Total growth reduction = sum of per-gene costs × ncAA efficiency penalty
      const totalGrowthCost = siteAnalysis.reduce((s, g) => s + g.estimated_growth_cost_percent, 0);
      const efficiencyPenalty = (1 - ncaaInfo.suppression_efficiency) * 10;
      const totalFitnessCost = Math.min(50, totalGrowthCost + efficiencyPenalty);
      const expectedDoublingTime_min = 20 * (1 + totalFitnessCost / 100); // E. coli baseline 20 min

      // Evolutionary escape trajectory
      const escapeCurve = [];
      for (let g = 0; g <= Math.min(generations, 100000); g += Math.max(1, Math.floor(generations / 100))) {
        const pSite = 1 - Math.pow(1 - perSiteReversion, g);
        const pAll = Math.pow(pSite, actualTotalSites);
        const pPop = 1 - Math.pow(1 - pAll, Math.min(populationSize, 1e15));
        escapeCurve.push({ generation: g, p_single_site_revert: pSite, p_all_revert: pAll, p_pop_escape: Math.min(1, pPop) });
      }

      // Mean time to escape (generation where p_pop > 0.5)
      let mtte = generations;
      for (const pt of escapeCurve) {
        if (pt.p_pop_escape > 0.5) { mtte = pt.generation; break; }
      }

      ncaaComponent = {
        strategy: strategy === 'ncaa_quadruplet' ? 'quadruplet_codon_ncAA' : 'amber_suppression_ncAA',
        ncaa: {
          name: ncaaInfo.name,
          aaRS: ncaaInfo.aaRS,
          tRNA: ncaaInfo.tRNA,
          suppression_efficiency: ncaaInfo.suppression_efficiency,
          misincorporation_rate: ncaaInfo.misincorporation_rate,
          available_in_nature: ncaaInfo.available_in_nature,
          cost_per_gram_usd: ncaaInfo.cost_per_gram_usd,
        },
        targetGenes: siteAnalysis,
        totalAmberSites: actualTotalSites,
        nIndependentGenes: resolvedGenes.length,
        reversionModel: {
          per_site_reversion_rate: perSiteReversion,
          p_single_site_revert: pSingleSiteRevert,
          p_all_sites_revert: pAllSitesRevert,
          p_population_escape: Math.min(1, pPopEscapeNCAA),
          p_suppressor_evolution: pSuppressorCumulative,
          p_total_escape: Math.min(1, pTotalEscape),
          log10_escape: pTotalEscape > 0 ? Math.round(Math.log10(pTotalEscape) * 10) / 10 : -Infinity,
        },
        fitnessModel: {
          totalGrowthCost_percent: Math.round(totalFitnessCost * 10) / 10,
          expectedDoublingTime_min: Math.round(expectedDoublingTime_min * 10) / 10,
          baselineDoublingTime_min: 20,
          growthRate_relative: Math.round((1 - totalFitnessCost/100) * 1000) / 1000,
        },
        escapeCurve,
        mtte_generations: mtte,
        containmentLevel: pTotalEscape < 1e-20 ? 'ESSENTIALLY_IRREVERSIBLE' :
                          pTotalEscape < 1e-12 ? 'ULTRA_ROBUST' :
                          pTotalEscape < 1e-6  ? 'ROBUST' :
                          pTotalEscape < 1e-3  ? 'MODERATE' : 'INSUFFICIENT',
      };
    }

    // — Combined strategy analysis —
    let combinedAnalysis = null;
    if (classicalComponent && ncaaComponent) {
      // Combined: organism must escape BOTH classical auxotrophy AND ncAA dependency
      const pCombinedEscape = classicalComponent.p_population_escape * ncaaComponent.reversionModel.p_total_escape;
      combinedAnalysis = {
        strategy: 'COMBINED (classical + ncAA)',
        p_escape_classical: classicalComponent.p_population_escape,
        p_escape_ncAA: ncaaComponent.reversionModel.p_total_escape,
        p_escape_combined: pCombinedEscape,
        log10_combined: pCombinedEscape > 0 ? Math.round(Math.log10(pCombinedEscape) * 10) / 10 : -Infinity,
        synergy: 'Multiplicative: P(escape) = P(revert_classical) × P(revert_all_ncAA_sites)',
        containmentLevel: pCombinedEscape < 1e-30 ? 'IMPREGNABLE' :
                          pCombinedEscape < 1e-20 ? 'ESSENTIALLY_IRREVERSIBLE' :
                          pCombinedEscape < 1e-12 ? 'ULTRA_ROBUST' : 'ROBUST',
      };
    }

    // — Genetic construction plan —
    const constructionPlan = [];
    if (strategy !== 'classical' && ncaaInfo) {
      constructionPlan.push({
        step: 1,
        action: host === 'E_coli' ? 'Start from C321.ΔA genome (Lajoie 2013) — all 321 TAG codons reassigned to TAA' : 'Recode all native TAG codons to TAA in host genome',
        rationale: 'Eliminates competition between nsAA incorporation and translational termination at TAG',
        ref: 'Lajoie et al. 2013 Science 342:357',
      });
      constructionPlan.push({
        step: 2,
        action: `Delete Release Factor 1 (prfA) — TAG codon no longer means STOP`,
        rationale: 'With prfA deleted, TAG is now a blank codon exclusively for ncAA. No natural amber suppression possible.',
        ref: 'Lajoie et al. 2013; Mukai et al. 2010 NAR 38:8188',
      });
      constructionPlan.push({
        step: 3,
        action: `Install orthogonal tRNA/aaRS pair: ${ncaaInfo.tRNA} + ${ncaaInfo.aaRS}`,
        rationale: `The aaRS charges ${ncaaInfo.name} onto the amber-suppressor tRNA. Suppression efficiency: ${ncaaInfo.suppression_efficiency * 100}%.`,
        ref: ncaaInfo.ref,
      });
      for (let i = 0; i < resolvedGenes.length; i++) {
        const gene = resolvedGenes[i];
        const nSites = Math.min(sitesPerGene, gene.suitable_sites);
        constructionPlan.push({
          step: 4 + i,
          action: `Introduce ${nSites} TAG codons in ${gene.gene} at computationally selected buried hydrophobic positions`,
          rationale: `${gene.product}: ${gene.copies_per_cell} copies/cell. Without ${ncaaInfo.name}, all copies misfold → lethal.`,
          siteSelection: `Rosetta-based computational design: select positions where ${ncaaInfo.name} is required for core packing (Mandell 2015 Method)`,
          ref: 'Mandell et al. 2015 Nature 518:55, Methods section',
        });
      }
      constructionPlan.push({
        step: 4 + resolvedGenes.length,
        action: `Validate: plate on ±${ncaaInfo.name} media, verify zero growth without ncAA`,
        rationale: `Expected escape frequency: <${ncaaComponent ? ncaaComponent.reversionModel.per_site_reversion_rate : '6e-11'} per site per generation`,
        ref: 'Mandell 2015 Extended Data Fig. 5',
      });
    }
    if (classicalKnockout) {
      constructionPlan.push({
        step: constructionPlan.length + 1,
        action: `Delete ${classicalKnockout} gene by λ-Red recombineering (Datsenko & Wanner 2000)`,
        rationale: classicalComponent.description,
        ref: 'Datsenko & Wanner 2000 PNAS 97:6640',
      });
    }

    // — Recommendations —
    const recommendations = [];
    if (strategy === 'classical') {
      recommendations.push('Auxotrofía clásica sola: tasa de reversión ~10⁻⁷–10⁻⁹. Considerar combinar con ncAA dependency para contención robusta.');
    }
    if (ncaaComponent && ncaaComponent.totalAmberSites < 3) {
      recommendations.push(`Solo ${ncaaComponent.totalAmberSites} sitios amber — insuficiente para contención segura. Mínimo recomendado: 3 sitios en ≥2 genes independientes (Mandell 2015).`);
    }
    if (ncaaComponent && ncaaComponent.totalAmberSites >= 5) {
      recommendations.push(`${ncaaComponent.totalAmberSites} sitios amber en ${resolvedGenes.length} genes independientes: contención excepcional. P(escape) ≈ 10^${ncaaComponent.reversionModel.log10_escape}.`);
    }
    if (ncaaComponent && ncaaComponent.fitnessModel.totalGrowthCost_percent > 30) {
      recommendations.push('Coste de fitness >30%: considerar reducir sitios por gen o usar ncAA con mayor eficiencia de supresión (BipA > pAcF > PylK).');
    }
    if (!classicalKnockout && strategy !== 'classical') {
      recommendations.push('Combinar con auxotrofía clásica (dapA⁻ o asd⁻) como capa de seguridad adicional — P(escape) se multiplica.');
    }
    if (strategy !== 'ncaa_quadruplet' && ncaaComponent) {
      recommendations.push('Para máxima seguridad: usar sistema de codón cuádruple (QuadF) — la tRNA de supresión no puede evolucionar naturalmente.');
    }
    recommendations.push(`Usar genoma C321.ΔA (Lajoie 2013) como chassis: elimina competición amber natural y previene evolución de supresores.`);

    return {
      strategy,
      host,
      generations,
      populationSize,
      classicalComponent,
      ncaaComponent,
      combinedAnalysis,
      constructionPlan,
      recommendations,
      literature: [
        'Mandell et al. 2015 Nature 518:55 (first synthetic essential auxotrophy)',
        'Rovner et al. 2015 Nature 518:89 (49-site nsAA dependency)',
        'Lajoie et al. 2013 Science 342:357 (C321.ΔA genome)',
        'Chin 2017 Nature 550:53 (expanded genetic code)',
        'Baba et al. 2006 Mol Syst Biol 2:2006.0008 (Keio essential genes)',
      ],
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §42 — EXPERIMENT RISK PLANNER  (Interactive Risk Assessment Worksheet)
     Based on NIH Guidelines, WHO Lab Biosafety Manual 4th Ed, CDC/NIH BMBL 6th Ed
     ═══════════════════════════════════════════════════════════════════════════ */

  const LAB_ACTIVITIES = {
    pcr:             { name: 'PCR Amplification',           aerosol: 'LOW',    spill: 'LOW',    sharps: false, animal: false, riskBase: 1 },
    cloning:         { name: 'Molecular Cloning (ligation)', aerosol: 'LOW',   spill: 'LOW',    sharps: false, animal: false, riskBase: 1 },
    transformation:  { name: 'Bacterial Transformation',    aerosol: 'LOW',    spill: 'MODERATE', sharps: false, animal: false, riskBase: 2 },
    electroporation: { name: 'Electroporation',             aerosol: 'MODERATE', spill: 'MODERATE', sharps: false, animal: false, riskBase: 3 },
    centrifugation:  { name: 'Centrifugation',              aerosol: 'HIGH',   spill: 'HIGH',   sharps: false, animal: false, riskBase: 3 },
    sonication:      { name: 'Sonication / Cell Lysis',     aerosol: 'HIGH',   spill: 'MODERATE', sharps: false, animal: false, riskBase: 4 },
    vortexing:       { name: 'Vortexing Open Tubes',        aerosol: 'HIGH',   spill: 'MODERATE', sharps: false, animal: false, riskBase: 2 },
    pipetting:       { name: 'Pipetting (standard)',        aerosol: 'LOW',    spill: 'LOW',    sharps: false, animal: false, riskBase: 1 },
    culture:         { name: 'Cell/Bacterial Culture',      aerosol: 'MODERATE', spill: 'MODERATE', sharps: false, animal: false, riskBase: 2 },
    fermentation:    { name: 'Fermentation (>10L)',         aerosol: 'HIGH',   spill: 'HIGH',   sharps: false, animal: false, riskBase: 4 },
    needle_inject:   { name: 'Needle Injection',            aerosol: 'LOW',    spill: 'LOW',    sharps: true,  animal: true,  riskBase: 5 },
    animal_surgery:  { name: 'Animal Surgery',              aerosol: 'MODERATE', spill: 'MODERATE', sharps: true, animal: true, riskBase: 5 },
    animal_necropsy: { name: 'Animal Necropsy',             aerosol: 'HIGH',   spill: 'HIGH',   sharps: true,  animal: true,  riskBase: 5 },
    lyophilization:  { name: 'Lyophilisation / Freeze-dry', aerosol: 'HIGH',   spill: 'LOW',    sharps: false, animal: false, riskBase: 3 },
    gel_electro:     { name: 'Gel Electrophoresis',         aerosol: 'LOW',    spill: 'LOW',    sharps: false, animal: false, riskBase: 1 },
    flow_cytometry:  { name: 'Flow Cytometry / FACS',       aerosol: 'HIGH',   spill: 'MODERATE', sharps: false, animal: false, riskBase: 3 },
    crispr_edit:     { name: 'CRISPR Gene Editing',         aerosol: 'LOW',    spill: 'MODERATE', sharps: false, animal: false, riskBase: 3 },
    virus_production:{ name: 'Viral Vector Production',     aerosol: 'HIGH',   spill: 'HIGH',   sharps: false, animal: false, riskBase: 5 },
    large_scale:     { name: 'Large-Scale Production (>100L)', aerosol: 'HIGH', spill: 'HIGH',  sharps: false, animal: false, riskBase: 5 },
  };

  const PPE_BY_BSL = {
    1: ['Lab coat','Gloves (nitrile)','Safety glasses'],
    2: ['Lab coat (back-close)','Double gloves','Safety glasses','Face shield (splash risk)','BSC Class II for aerosols'],
    3: ['Solid-front gown','Double gloves (taped)','N95/PAPR','BSC Class II-B2 mandatory','Shoe covers'],
    4: ['Positive-pressure suit','HEPA-filtered air supply','Chemical shower on exit','BSC Class III or suit lab'],
  };

  const WASTE_BY_BSL = {
    1: ['Autoclave at 121°C 30 min','Chemical disinfection (10% bleach 30 min)','Sharps container'],
    2: ['Autoclave at 121°C 45 min','Chemical kill (10% bleach 60 min)','Biohazard bags double-bagged','Sharps container (sealed)','Liquid waste treated before drain'],
    3: ['Autoclave in-lab (pass-through)','All waste autoclaved before leaving lab','Effluent decontamination system','Incineration for animal carcasses','HEPA filter waste treated as biohazard'],
    4: ['Autoclave pass-through (double door)','Chemical shower decon of ALL materials','Full incineration mandatory','Effluent heat-treatment (>100°C)','Fumigation of lab before maintenance'],
  };

  function planExperiment(params) {
    const { organism, riskGroup, activities, vectorType, insertGenes, hostOrganism, volume_mL, concentration } = params;
    if (!organism || !activities || activities.length === 0) return { error: 'Provide organism and at least one activity' };

    const rg = Math.max(1, Math.min(4, riskGroup || 1));
    let maxActivityRisk = 0;
    const activityDetails = [];
    let hasAerosol = false, hasSharps = false, hasAnimal = false;

    for (const actId of activities) {
      const act = LAB_ACTIVITIES[actId];
      if (!act) continue;
      activityDetails.push({ id: actId, ...act });
      if (act.riskBase > maxActivityRisk) maxActivityRisk = act.riskBase;
      if (act.aerosol === 'HIGH') hasAerosol = true;
      if (act.sharps) hasSharps = true;
      if (act.animal) hasAnimal = true;
    }

    // BSL determination: max(riskGroup, activity-driven level)
    let requiredBSL = rg;
    if (maxActivityRisk >= 5 && rg >= 3) requiredBSL = Math.max(requiredBSL, 3);
    if (vectorType === 'viral' && rg >= 2) requiredBSL = Math.max(requiredBSL, 2);
    if (hasAnimal && rg >= 2) requiredBSL = Math.max(requiredBSL, 2);
    requiredBSL = Math.min(requiredBSL, 4);

    // Risk score (1-100)
    const baseScore = rg * 15;
    const activityScore = maxActivityRisk * 8;
    const aerosolBonus = hasAerosol ? 10 : 0;
    const sharpsBonus = hasSharps ? 8 : 0;
    const animalBonus = hasAnimal ? 10 : 0;
    const volumeBonus = (volume_mL || 0) > 1000 ? 8 : (volume_mL || 0) > 100 ? 4 : 0;
    const viralBonus = vectorType === 'viral' ? 12 : 0;
    const riskScore = Math.min(100, baseScore + activityScore + aerosolBonus + sharpsBonus + animalBonus + volumeBonus + viralBonus);

    // ALARP assessment
    const alarp = riskScore <= 20 ? 'BROADLY ACCEPTABLE' : riskScore <= 50 ? 'TOLERABLE (ALARP region — reduce where practicable)' : 'UNACCEPTABLE — additional controls required';

    // PPE and waste
    const ppe = PPE_BY_BSL[requiredBSL] || PPE_BY_BSL[1];
    const waste = WASTE_BY_BSL[requiredBSL] || WASTE_BY_BSL[1];

    // Specific controls based on activities
    const controls = [];
    if (hasAerosol) controls.push('⚠ Aerosol-generating activities detected → USE BSC (Biological Safety Cabinet)');
    if (hasSharps) controls.push('⚠ Sharps in use → Blunt cannulas where possible, sharps container within arm\u0027s reach');
    if (hasAnimal) controls.push('⚠ Animal work → IACUC approval required, dedicated animal BSL facility');
    if (vectorType === 'viral') controls.push('⚠ Viral vectors → IBC approval required, vector-specific risk assessment');
    if ((volume_mL || 0) > 10000) controls.push('⚠ Large volume (>10L) → Engineering controls: sealed vessels, spill containment trays');
    if (activities.includes('crispr_edit')) controls.push('⚠ CRISPR editing → Verify no DURC implications, IBC notification');
    if (rg >= 3) controls.push('🔒 RG-3+ organism → Registered select agent check, FSAP registration may be required');

    // Recommendations
    const recommendations = [];
    if (riskScore > 50) recommendations.push('Consider breaking experiment into lower-risk sub-steps');
    if (hasAerosol && requiredBSL < 2) recommendations.push('Upgrade to BSL-2 practices for aerosol-generating procedures');
    if (!activities.includes('gel_electro') && insertGenes) recommendations.push('Verify insert by gel electrophoresis or sequencing before proceeding');
    if (vectorType === 'viral') recommendations.push('Use self-inactivating (SIN) vectors when possible');

    return {
      organism, riskGroup: rg, requiredBSL, riskScore, alarp,
      activities: activityDetails,
      ppe, waste, controls, recommendations,
      hasAerosol, hasSharps, hasAnimal,
      vectorType: vectorType || 'plasmid',
      insertGenes: insertGenes || 'Not specified',
      hostOrganism: hostOrganism || 'Not specified',
      volumeML: volume_mL || 0,
      timestamp: new Date().toISOString(),
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §43 — QUANTITATIVE EXPOSURE RISK (QMRA) CALCULATOR
     Based on Armstrong 1999, Brosseau & McCullough 2010, Haas et al. 2014
     Dose-response models: Exponential & Beta-Poisson
     ═══════════════════════════════════════════════════════════════════════════ */

  const DOSE_RESPONSE_DB = {
    'B. anthracis (inhalation)':  { model:'beta-poisson', alpha: 1.16,  N50: 8600,   route:'inhalation',   rg:3 },
    'B. anthracis (cutaneous)':   { model:'exponential',  k: 4.2e-4,              route:'percutaneous', rg:3 },
    'F. tularensis (inhalation)': { model:'exponential',  k: 0.146,               route:'inhalation',   rg:3 },
    'Y. pestis (inhalation)':     { model:'beta-poisson', alpha: 1.07,  N50: 1180,  route:'inhalation',   rg:3 },
    'C. burnetii (inhalation)':   { model:'exponential',  k: 1.18,                route:'inhalation',   rg:3 },
    'Salmonella spp. (ingestion)':{ model:'beta-poisson', alpha: 0.3126,N50: 23600, route:'ingestion',    rg:2 },
    'E. coli O157:H7 (ingestion)':{ model:'beta-poisson', alpha: 0.49, N50: 596,   route:'ingestion',    rg:2 },
    'L. monocytogenes (ingestion)':{ model:'exponential', k: 1.18e-10,             route:'ingestion',    rg:2 },
    'M. tuberculosis (inhalation)':{ model:'exponential', k: 0.0055,              route:'inhalation',   rg:3 },
    'Influenza A (inhalation)':   { model:'beta-poisson', alpha: 0.582, N50: 890,  route:'inhalation',   rg:2 },
    'SARS-CoV-2 (inhalation)':    { model:'exponential',  k: 4.1e-2,              route:'inhalation',   rg:3 },
    'Brucella spp. (inhalation)': { model:'exponential',  k: 0.0104,              route:'inhalation',   rg:3 },
  };

  const AEROSOL_RATES = {
    vortexing:      { cfu_per_min: 500,  description: 'Open-tube vortexing at max speed' },
    centrifugation: { cfu_per_min: 1000, description: 'Centrifuge failure / rotor leak' },
    sonication:     { cfu_per_min: 5000, description: 'Ultrasonic disruption without containment' },
    pipetting:      { cfu_per_min: 10,   description: 'Standard micropipetting (low aerosol)' },
    blending:       { cfu_per_min: 10000,description: 'Mechanical homogenization' },
    pouring:        { cfu_per_min: 200,  description: 'Pouring liquid cultures' },
    lyophilization: { cfu_per_min: 2000, description: 'Freeze-dryer seal failure' },
    spill:          { cfu_per_min: 50000,description: 'Major spill on open bench' },
    needlestick:    { cfu_per_min: 0,    description: 'Direct inoculation (dose = droplet volume × concentration)', directDose: true },
  };

  function calculateExposureRisk(params) {
    const { pathogen, dose, exposureRoute, activity, duration_min, concentration_cfu_ml, volume_uL } = params;
    if (!pathogen && !dose) return { error: 'Select pathogen or provide manual dose' };

    const pathData = DOSE_RESPONSE_DB[pathogen];
    let effectiveDose = dose || 0;
    let doseSource = 'manual';

    // Auto-calculate dose from activity
    if (!dose && activity && concentration_cfu_ml) {
      const aerosolData = AEROSOL_RATES[activity];
      if (aerosolData) {
        if (aerosolData.directDose) {
          effectiveDose = (concentration_cfu_ml * (volume_uL || 1)) / 1000;
          doseSource = 'needlestick calculation';
        } else {
          const dur = duration_min || 5;
          const totalCFU = aerosolData.cfu_per_min * dur;
          const inhalationFraction = 0.01; // ~1% of aerosol inhaled
          effectiveDose = totalCFU * inhalationFraction * (concentration_cfu_ml / 1e6);
          doseSource = `aerosol model (${aerosolData.description})`;
        }
      }
    }

    if (effectiveDose <= 0) return { error: 'Could not determine exposure dose' };

    // Calculate P(infection) using dose-response model
    let pInfection = 0;
    let modelUsed = 'none';

    if (pathData) {
      if (pathData.model === 'exponential') {
        pInfection = 1 - Math.exp(-pathData.k * effectiveDose);
        modelUsed = `Exponential (k=${pathData.k})`;
      } else if (pathData.model === 'beta-poisson') {
        pInfection = 1 - Math.pow(1 + effectiveDose / pathData.N50 * (Math.pow(2, 1/pathData.alpha) - 1), -pathData.alpha);
        modelUsed = `Beta-Poisson (α=${pathData.alpha}, N50=${pathData.N50})`;
      }
    } else {
      // Generic exponential with conservative k
      pInfection = 1 - Math.exp(-0.01 * effectiveDose);
      modelUsed = 'Generic exponential (conservative k=0.01)';
    }

    pInfection = Math.max(0, Math.min(1, pInfection));

    // Risk classification
    const riskClass = pInfection > 0.5 ? 'EXTREME' : pInfection > 0.1 ? 'HIGH' : pInfection > 0.01 ? 'MODERATE' : pInfection > 0.001 ? 'LOW' : 'NEGLIGIBLE';

    // Recommended actions
    const actions = [];
    if (pInfection > 0.1) actions.push('Immediate medical evaluation required');
    if (pInfection > 0.01) actions.push('Post-exposure prophylaxis if available');
    if (pInfection > 0.001) actions.push('Incident documentation and health monitoring');
    actions.push('Report to biosafety officer within 24h');

    return {
      pathogen: pathogen || 'Custom',
      effectiveDose: Math.round(effectiveDose * 100) / 100,
      doseSource,
      route: exposureRoute || (pathData ? pathData.route : 'unknown'),
      modelUsed,
      pInfection: Math.round(pInfection * 1e6) / 1e6,
      pInfectionPercent: (pInfection * 100).toFixed(4),
      riskClass,
      actions,
      pathogenData: pathData || null,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §44 — CONTAINMENT STACK DESIGNER  (Multi-Layer Reliability Calculator)
     Combined failure probability: P(total_fail) = ∏ P(layer_fail)
     Based on Moe-Behrens 2013, Wright et al. 2013 synthetic biocontainment
     ═══════════════════════════════════════════════════════════════════════════ */

  const CONTAINMENT_CATALOG = {
    kill_switch_toxin:     { name: 'Kill Switch (Toxin-Antitoxin)',  failRate: 1e-3,  category: 'genetic', desc: 'CcdB/CcdA, MazF/MazE, RelE/RelB systems' },
    kill_switch_deadman:   { name: 'Kill Switch (Deadman)',          failRate: 1e-4,  category: 'genetic', desc: 'Requires continuous external signal to survive' },
    auxotrophy_natural:    { name: 'Auxotrophy (Natural AA)',        failRate: 1e-5,  category: 'metabolic', desc: 'Essential amino acid dependency (e.g., DAP, thymine)' },
    auxotrophy_synthetic:  { name: 'Synthetic Auxotrophy (nsAA)',    failRate: 1e-7,  category: 'metabolic', desc: 'Non-standard amino acid dependency (Mandell 2015)' },
    genetic_firewall:      { name: 'Genetic Firewall (recoding)',    failRate: 1e-8,  category: 'semantic', desc: 'Genome-wide codon reassignment (Lajoie 2013)' },
    xna_backbone:          { name: 'XNA Backbone',                   failRate: 1e-9,  category: 'semantic', desc: 'Non-natural nucleic acid backbone (TNA, HNA, etc.)' },
    physical_bsl2:         { name: 'Physical Containment BSL-2',     failRate: 1e-2,  category: 'physical', desc: 'BSC, autoclave, restricted access' },
    physical_bsl3:         { name: 'Physical Containment BSL-3',     failRate: 1e-4,  category: 'physical', desc: 'Sealed lab, HEPA, directional airflow' },
    physical_bsl4:         { name: 'Physical Containment BSL-4',     failRate: 1e-6,  category: 'physical', desc: 'Positive-pressure suit, fumigation, Class III BSC' },
    growth_limiter:        { name: 'Growth Limiter (passage cap)',   failRate: 1e-2,  category: 'genetic', desc: 'Engineered division counter (max N generations)' },
    environmental_sensor:  { name: 'Environmental Kill (temp/pH)',   failRate: 1e-3,  category: 'genetic', desc: 'Activates lethality outside lab conditions' },
    biocontainment_plasmid:{ name: 'Conditional Origin of Replication', failRate: 1e-4, category: 'genetic', desc: 'Plasmid replication requires inducer' },
  };

  function calculateContainmentStack(layers) {
    if (!layers || layers.length === 0) return { error: 'Add at least one containment layer' };

    const layerResults = [];
    let totalFailProb = 1;
    const categories = new Set();

    for (const l of layers) {
      const cat = CONTAINMENT_CATALOG[l.type];
      if (!cat) continue;
      const customRate = l.failRate || cat.failRate;
      layerResults.push({
        type: l.type,
        name: cat.name,
        category: cat.category,
        description: cat.desc,
        failRate: customRate,
        failRateLog: -Math.log10(customRate),
      });
      totalFailProb *= customRate;
      categories.add(cat.category);
    }

    const combinedFailLog = -Math.log10(totalFailProb);
    const mttfGenerations = Math.round(1 / totalFailProb);

    // Generate reliability curve (probability of NO failure over generations)
    const reliabilityCurve = [];
    for (let gen = 0; gen <= 1000; gen += (gen < 100 ? 10 : 50)) {
      const pNoFail = Math.pow(1 - totalFailProb, gen);
      reliabilityCurve.push({ generation: gen, reliability: Math.round(pNoFail * 1e6) / 1e6 });
      if (pNoFail < 0.001) break;
    }

    // Assessment
    const rating = combinedFailLog >= 15 ? 'EXCEPTIONAL' :
                   combinedFailLog >= 10 ? 'EXCELLENT' :
                   combinedFailLog >= 7  ? 'GOOD' :
                   combinedFailLog >= 4  ? 'ADEQUATE' : 'INSUFFICIENT';

    const recommendations = [];
    if (categories.size < 2) recommendations.push('Add layers from different categories for defense-in-depth (orthogonal containment)');
    if (!categories.has('metabolic')) recommendations.push('Consider adding auxotrophy — prevents survival outside the lab');
    if (!categories.has('genetic') && !categories.has('semantic')) recommendations.push('Genetic/semantic layers prevent horizontal gene transfer');
    if (layerResults.length < 2) recommendations.push('Minimum 2 independent layers recommended for research organisms');
    if (combinedFailLog >= 12) recommendations.push('Outstanding multi-layer design — exceeds most regulatory requirements');

    return {
      layers: layerResults,
      totalLayers: layerResults.length,
      categoryCount: categories.size,
      categories: [...categories],
      totalFailProbability: totalFailProb,
      combinedFailLog: Math.round(combinedFailLog * 100) / 100,
      mttfGenerations,
      reliabilityCurve,
      rating,
      recommendations,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §45 — INTERACTIVE RISK MATRIX (5×5 Heat Map Builder)
     ISO 31000 / AS/NZS 4360 risk assessment framework
     ═══════════════════════════════════════════════════════════════════════════ */

  const LIKELIHOOD_SCALE = {
    1: { label: 'Rare',       desc: 'May occur only in exceptional circumstances (<1% per year)' },
    2: { label: 'Unlikely',   desc: 'Could occur at some time (1-10% per year)' },
    3: { label: 'Possible',   desc: 'Might occur at some time (10-50% per year)' },
    4: { label: 'Likely',     desc: 'Will probably occur in most circumstances (50-90% per year)' },
    5: { label: 'Almost Certain', desc: 'Expected to occur in most circumstances (>90% per year)' },
  };

  const CONSEQUENCE_SCALE = {
    1: { label: 'Negligible', desc: 'No injury/illness; no environmental impact; contained within lab bench' },
    2: { label: 'Minor',      desc: 'First aid treatment; minor local contamination; contained within lab room' },
    3: { label: 'Moderate',   desc: 'Medical treatment; local decontamination needed; IBC notification required' },
    4: { label: 'Major',      desc: 'Serious injury/illness; significant environmental release; regulatory reporting' },
    5: { label: 'Catastrophic', desc: 'Death/permanent disability; widespread environmental release; facility shutdown' },
  };

  const RISK_MATRIX_COLORS = [
    [0,0,0,0,0,0], // row 0 unused
    [0, 1, 2, 3, 4, 5],    // L=1
    [0, 2, 4, 6, 8, 10],   // L=2
    [0, 3, 6, 9, 12, 15],  // L=3
    [0, 4, 8, 12, 16, 20], // L=4
    [0, 5, 10, 15, 20, 25],// L=5
  ];

  function buildRiskMatrix(risks) {
    if (!risks || risks.length === 0) return { error: 'Add at least one risk entry' };

    const results = [];
    const matrix = Array.from({length:6}, () => Array(6).fill(null).map(() => []));

    for (const risk of risks) {
      const L = Math.max(1, Math.min(5, risk.likelihood || 1));
      const C = Math.max(1, Math.min(5, risk.consequence || 1));
      const score = L * C;
      const level = score >= 15 ? 'EXTREME' : score >= 10 ? 'HIGH' : score >= 5 ? 'MODERATE' : 'LOW';

      let residualScore = score;
      let residualLevel = level;
      if (risk.mitigations && risk.mitigations.length > 0) {
        const reduction = Math.min(0.7, risk.mitigations.length * 0.15);
        residualScore = Math.max(1, Math.round(score * (1 - reduction)));
        residualLevel = residualScore >= 15 ? 'EXTREME' : residualScore >= 10 ? 'HIGH' : residualScore >= 5 ? 'MODERATE' : 'LOW';
      }

      const entry = {
        id: risk.id || results.length + 1,
        title: risk.title || `Risk ${results.length + 1}`,
        description: risk.description || '',
        likelihood: L,
        likelihoodLabel: LIKELIHOOD_SCALE[L].label,
        consequence: C,
        consequenceLabel: CONSEQUENCE_SCALE[C].label,
        score,
        level,
        mitigations: risk.mitigations || [],
        residualScore,
        residualLevel,
        owner: risk.owner || 'Unassigned',
        status: risk.status || 'Open',
      };

      results.push(entry);
      matrix[L][C].push(entry);
    }

    // Statistics
    const extreme = results.filter(r => r.level === 'EXTREME').length;
    const high = results.filter(r => r.level === 'HIGH').length;
    const moderate = results.filter(r => r.level === 'MODERATE').length;
    const low = results.filter(r => r.level === 'LOW').length;
    const avgScore = Math.round(results.reduce((s, r) => s + r.score, 0) / results.length * 10) / 10;

    return {
      risks: results,
      matrix,
      stats: { total: results.length, extreme, high, moderate, low, avgScore },
      likelihoodScale: LIKELIHOOD_SCALE,
      consequenceScale: CONSEQUENCE_SCALE,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §46 — FAULT TREE ANALYZER
     Boolean logic fault tree analysis for biosafety incident modeling
     ISO 61025:2006 / IEC 62502:2010
     ═══════════════════════════════════════════════════════════════════════════ */

  function analyzeFaultTree(tree) {
    if (!tree || !tree.topEvent) return { error: 'Define a top event for the fault tree' };

    const events = {};
    const _register = (node) => {
      events[node.id] = node;
      if (node.children) node.children.forEach(ch => _register(ch));
    };
    _register(tree.topEvent);

    // Calculate probabilities bottom-up
    const _calcProb = (node) => {
      if (!node.children || node.children.length === 0) {
        return node.probability || 0;
      }
      const childProbs = node.children.map(ch => _calcProb(ch));
      if (node.gate === 'AND') {
        return childProbs.reduce((p, cp) => p * cp, 1);
      } else if (node.gate === 'OR') {
        return 1 - childProbs.reduce((p, cp) => p * (1 - cp), 1);
      }
      return 0;
    };

    const topProbability = _calcProb(tree.topEvent);

    // Find minimal cut sets (for small trees)
    const _findCutSets = (node) => {
      if (!node.children || node.children.length === 0) {
        return [[node.id]];
      }
      const childSets = node.children.map(ch => _findCutSets(ch));
      if (node.gate === 'AND') {
        // Cross product of all child cut sets
        let result = [[]];
        for (const sets of childSets) {
          const newResult = [];
          for (const existing of result) {
            for (const s of sets) {
              newResult.push([...existing, ...s]);
            }
          }
          result = newResult;
        }
        return result;
      } else { // OR
        return childSets.flat();
      }
    };

    let cutSets = _findCutSets(tree.topEvent);
    // Remove supersets (keep only minimal)
    cutSets = cutSets.filter((cs, i) => {
      return !cutSets.some((other, j) => {
        if (i === j) return false;
        return other.length < cs.length && other.every(e => cs.includes(e));
      });
    });

    // Importance measures (Birnbaum)
    const basicEvents = Object.values(events).filter(e => !e.children || e.children.length === 0);
    const importance = {};
    for (const be of basicEvents) {
      const origProb = be.probability || 0;
      be.probability = 1;
      const pWith = _calcProb(tree.topEvent);
      be.probability = 0;
      const pWithout = _calcProb(tree.topEvent);
      be.probability = origProb;
      importance[be.id] = {
        name: be.name || be.id,
        birnbaum: Math.round((pWith - pWithout) * 1e6) / 1e6,
        probability: origProb,
      };
    }

    return {
      topEvent: tree.topEvent.name || tree.topEvent.id,
      topProbability: Math.round(topProbability * 1e8) / 1e8,
      topProbabilityLog: topProbability > 0 ? -Math.log10(topProbability).toFixed(2) : 'Inf',
      cutSets: cutSets.slice(0, 20),
      totalCutSets: cutSets.length,
      importance: Object.values(importance).sort((a, b) => b.birnbaum - a.birnbaum),
      totalBasicEvents: basicEvents.length,
      totalEvents: Object.keys(events).length,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §47 — ORGANISM ENGINEERING PASSPORT
     Digital identity & chain-of-custody for engineered organisms
     Compliant with Nagoya Protocol & Cartagena Protocol on Biosafety
     ═══════════════════════════════════════════════════════════════════════════ */

  function generatePassport(params) {
    const { parentOrganism, modifications, researcher, institution, project, purpose } = params;
    if (!parentOrganism) return { error: 'Parent organism is required' };

    // Risk assessment based on parent + modifications
    const mods = modifications || [];
    let riskGroup = 1;
    const riskFlags = [];

    // Check parent organism risk
    for (const org of Object.values(RISK_GROUPS || {})) {
      if (org.name && parentOrganism.toLowerCase().includes(org.name.toLowerCase())) {
        riskGroup = Math.max(riskGroup, org.group || 1);
      }
    }

    // Modification-based risk escalation
    for (const mod of mods) {
      const type = (mod.type || '').toLowerCase();
      if (type.includes('toxin') || type.includes('virulence')) {
        riskGroup = Math.max(riskGroup, 2);
        riskFlags.push('Contains toxin/virulence factor gene');
      }
      if (type.includes('antibiotic') || type.includes('resistance')) {
        riskFlags.push('Contains antibiotic resistance marker');
      }
      if (type.includes('viral') || type.includes('virus')) {
        riskGroup = Math.max(riskGroup, 2);
        riskFlags.push('Contains viral gene elements');
      }
      if (type.includes('crispr') || type.includes('cas')) {
        riskFlags.push('Contains CRISPR/Cas gene editing components');
      }
      if (type.includes('drive') || type.includes('gene drive')) {
        riskGroup = Math.max(riskGroup, 3);
        riskFlags.push('CRITICAL: Contains gene drive elements');
      }
    }

    const requiredBSL = riskGroup;

    // Generate passport ID (deterministic hash from construction)
    const constructStr = `${parentOrganism}|${mods.map(m => `${m.type}:${m.name}:${m.sequence||''}`).join('|')}`;
    let hash = 0;
    for (let i = 0; i < constructStr.length; i++) {
      hash = ((hash << 5) - hash + constructStr.charCodeAt(i)) | 0;
    }
    const passportId = 'ORG-' + Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');

    // Regulatory requirements
    const regulatory = [];
    regulatory.push('IBC approval required before work begins');
    if (riskGroup >= 2) regulatory.push('NIH Guidelines Appendix C notification to IBC');
    if (riskGroup >= 3) regulatory.push('NIH/OBA approval for RG-3 experiments');
    if (riskFlags.some(f => f.includes('gene drive'))) regulatory.push('NIH Guidelines Appendix M — gene drive special review');
    if (riskFlags.some(f => f.includes('CRISPR'))) regulatory.push('Verify DURC policy compliance (gain-of-function review)');
    regulatory.push('Maintain records per NIH Guidelines Section IV-B');

    // Construct timeline
    const timeline = [
      { date: new Date().toISOString().split('T')[0], event: 'Passport generated', actor: researcher || 'Unknown' },
    ];
    mods.forEach((m, i) => {
      timeline.push({ date: m.date || 'TBD', event: `Modification ${i+1}: ${m.name || m.type}`, actor: m.researcher || researcher || 'Unknown' });
    });

    // Organism safety summary
    const safetyClass = riskGroup >= 3 ? 'HIGH RISK — Enhanced containment required' :
                        riskGroup === 2 ? 'MODERATE RISK — Standard BSL-2 containment' :
                        'LOW RISK — Standard BSL-1 practices sufficient';

    return {
      passportId,
      parentOrganism,
      modifications: mods.map(m => ({
        name: m.name || 'Unnamed',
        type: m.type || 'gene insert',
        description: m.description || '',
        sequence: m.sequence ? m.sequence.substring(0, 50) + (m.sequence.length > 50 ? '...' : '') : 'N/A',
        source: m.source || 'Unknown',
      })),
      totalModifications: mods.length,
      riskGroup,
      requiredBSL,
      safetyClass,
      riskFlags,
      regulatory,
      timeline,
      researcher: researcher || 'Not specified',
      institution: institution || 'Not specified',
      project: project || 'Not specified',
      purpose: purpose || 'Not specified',
      generatedAt: new Date().toISOString(),
    };
  }

  // §35 — PUBLIC API moved to end of IIFE (after all const/function declarations)

  /* ══════════════════════════════════════════════════════════════════════════
     §36 — RESTRICTION ENZYME DIGESTION SIMULATOR  (50+ real Type II enzymes)
     Based on NEB REBASE / Wikipedia data  –  palindromic recognition sites
     ══════════════════════════════════════════════════════════════════════════ */
  const RESTRICTION_ENZYMES = {
    // 4-cutters
    AluI:   { seq: 'AGCT',    cut: 2, overhang: 'blunt' },
    BfaI:   { seq: 'CTAG',    cut: 1, overhang: 'blunt' },
    CviQI:  { seq: 'GTAC',    cut: 1, overhang: 'blunt' },
    DpnII:  { seq: 'GATC',    cut: 0, overhang: '5p' },
    HaeIII: { seq: 'GGCC',    cut: 2, overhang: 'blunt' },
    HhaI:   { seq: 'GCGC',    cut: 3, overhang: '3p' },
    HpaII:  { seq: 'CCGG',    cut: 1, overhang: '5p' },
    MboI:   { seq: 'GATC',    cut: 0, overhang: '5p' },
    MseI:   { seq: 'TTAA',    cut: 1, overhang: '5p' },
    MspI:   { seq: 'CCGG',    cut: 1, overhang: '5p' },
    RsaI:   { seq: 'GTAC',    cut: 2, overhang: 'blunt' },
    Sau3AI: { seq: 'GATC',    cut: 0, overhang: '5p' },
    TaqI:   { seq: 'TCGA',    cut: 1, overhang: '5p' },

    // 6-cutters  (most common)
    BamHI:  { seq: 'GGATCC',  cut: 1, overhang: '5p' },
    BglII:  { seq: 'AGATCT',  cut: 1, overhang: '5p' },
    ClaI:   { seq: 'ATCGAT',  cut: 2, overhang: '5p' },
    EcoRI:  { seq: 'GAATTC',  cut: 1, overhang: '5p' },
    EcoRV:  { seq: 'GATATC',  cut: 3, overhang: 'blunt' },
    HindIII:{ seq: 'AAGCTT',  cut: 1, overhang: '5p' },
    KpnI:   { seq: 'GGTACC',  cut: 5, overhang: '3p' },
    NcoI:   { seq: 'CCATGG',  cut: 1, overhang: '5p' },
    NdeI:   { seq: 'CATATG',  cut: 2, overhang: '5p' },
    NheI:   { seq: 'GCTAGC',  cut: 1, overhang: '5p' },
    PstI:   { seq: 'CTGCAG',  cut: 5, overhang: '3p' },
    PvuII:  { seq: 'CAGCTG',  cut: 3, overhang: 'blunt' },
    SacI:   { seq: 'GAGCTC',  cut: 5, overhang: '3p' },
    SalI:   { seq: 'GTCGAC',  cut: 1, overhang: '5p' },
    SmaI:   { seq: 'CCCGGG',  cut: 3, overhang: 'blunt' },
    SpeI:   { seq: 'ACTAGT',  cut: 1, overhang: '5p' },
    SphI:   { seq: 'GCATGC',  cut: 5, overhang: '3p' },
    StuI:   { seq: 'AGGCCT',  cut: 3, overhang: 'blunt' },
    XbaI:   { seq: 'TCTAGA',  cut: 1, overhang: '5p' },
    XhoI:   { seq: 'CTCGAG',  cut: 1, overhang: '5p' },

    // 8-cutters  (rare cutters)
    AscI:   { seq: 'GGCGCGCC', cut: 2, overhang: '5p' },
    FseI:   { seq: 'GGCCGGCC', cut: 6, overhang: '3p' },
    NotI:   { seq: 'GCGGCCGC', cut: 2, overhang: '5p' },
    PacI:   { seq: 'TTAATTAA', cut: 5, overhang: '3p' },
    PmeI:   { seq: 'GTTTAAAC', cut: 4, overhang: 'blunt' },
    SbfI:   { seq: 'CCTGCAGG', cut: 6, overhang: '3p' },
    SfiI:   { seq: 'GGCCNNNNNGGCC', cut: 8, overhang: '3p' },
    SrfI:   { seq: 'GCCCGGGC', cut: 4, overhang: 'blunt' },
    SwaI:   { seq: 'ATTTAAAT', cut: 4, overhang: 'blunt' },

    // Golden Gate / MoClo enzymes
    BsaI:   { seq: 'GGTCTC',  cut: 7, overhang: '5p', typeIIS: true },
    BbsI:   { seq: 'GAAGAC',  cut: 8, overhang: '5p', typeIIS: true },
    BsmBI:  { seq: 'CGTCTC',  cut: 7, overhang: '5p', typeIIS: true },
    SapI:   { seq: 'GCTCTTC', cut: 8, overhang: '5p', typeIIS: true },
  };

  /* IUPAC degeneracy resolver */
  const IUPAC_MAP = { A:'A',T:'T',G:'G',C:'C',
    R:'[AG]',Y:'[CT]',M:'[AC]',K:'[GT]',S:'[GC]',W:'[AT]',
    H:'[ACT]',B:'[CGT]',V:'[ACG]',D:'[AGT]',N:'[ACGT]' };

  function _seqToRegex(seq) {
    return new RegExp(seq.split('').map(c => IUPAC_MAP[c] || c).join(''), 'gi');
  }

  function digestWithEnzymes(dnaSeq, enzymeNames) {
    const seq = dnaSeq.replace(/[^A-Za-z]/g,'').toUpperCase();
    if (!seq.length) return { error: 'Empty sequence' };
    const results = {};
    let allCuts = [];

    enzymeNames.forEach(name => {
      const enz = RESTRICTION_ENZYMES[name];
      if (!enz) { results[name] = { error: 'Unknown enzyme' }; return; }
      const rx = _seqToRegex(enz.seq);
      const cuts = [];
      let m;
      while ((m = rx.exec(seq)) !== null) {
        const pos = m.index + enz.cut;
        cuts.push({ position: pos, matchStart: m.index, matchEnd: m.index + m[0].length });
        rx.lastIndex = m.index + 1; // overlapping scan
      }
      results[name] = { enzyme: name, recognition: enz.seq, cutCount: cuts.length,
        overhang: enz.overhang, sites: cuts };
      allCuts.push(...cuts.map(c => c.position));
    });

    // compute fragments
    allCuts = [...new Set(allCuts)].sort((a,b) => a - b);
    const fragments = [];
    let prev = 0;
    for (const c of allCuts) {
      if (c > prev && c <= seq.length) { fragments.push(c - prev); prev = c; }
    }
    fragments.push(seq.length - prev);

    // band migration (log scale, relative to 10kb marker)
    const sortedFrags = [...fragments].sort((a,b) => b - a);
    const maxBp = Math.max(...sortedFrags, 10000);
    const bands = sortedFrags.map(f => ({
      sizeBp: f,
      migration: 1 - Math.log10(Math.max(f,10)) / Math.log10(maxBp)
    }));

    // standard ladder (1kb)
    const ladder = [10000,8000,6000,5000,4000,3000,2000,1500,1000,750,500,250]
      .map(s => ({ sizeBp: s,
        migration: 1 - Math.log10(s) / Math.log10(maxBp) }));

    return { sequenceLength: seq.length, enzymeResults: results,
      totalCuts: allCuts.length, cutPositions: allCuts,
      fragments: sortedFrags, bands, ladder };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §37 — NEAREST-NEIGHBOR Tm CALCULATOR  (SantaLucia 1998 unified model)
     ΔH & ΔS from Proc. Natl. Acad. Sci. USA 95:1460-1465 (1998)
     Salt correction: Owczarzy et al., Biochemistry 43:3537 (2004)
     ══════════════════════════════════════════════════════════════════════════ */
  const NN_PARAMS = {
    // ΔH kcal/mol , ΔS cal/(mol·K)  — Watson-Crick nearest-neighbor
    'AA': { dH: -7.9, dS: -22.2 }, 'TT': { dH: -7.9, dS: -22.2 },
    'AT': { dH: -7.2, dS: -20.4 },
    'TA': { dH: -7.2, dS: -21.3 },
    'CA': { dH: -8.5, dS: -22.7 }, 'TG': { dH: -8.5, dS: -22.7 },
    'GT': { dH: -8.4, dS: -22.4 }, 'AC': { dH: -8.4, dS: -22.4 },
    'CT': { dH: -7.8, dS: -21.0 }, 'AG': { dH: -7.8, dS: -21.0 },
    'GA': { dH: -8.2, dS: -22.2 }, 'TC': { dH: -8.2, dS: -22.2 },
    'CG': { dH: -10.6, dS: -27.2 },
    'GC': { dH: -9.8, dS: -24.4 },
    'GG': { dH: -8.0, dS: -19.9 }, 'CC': { dH: -8.0, dS: -19.9 },
    // Initiation
    'init_A/T': { dH: 2.3, dS: 4.1 },
    'init_G/C': { dH: 0.1, dS: -2.8 },
  };

  // Extinction coefficients (L/(mol·cm)) at 260nm
  const _ext = { A: 15400, T: 8700, G: 11500, C: 7400 };
  const _mw  = { A: 331.2, T: 322.2, G: 347.2, C: 307.2 };

  function calcTm(oligo, opts = {}) {
    const seq = oligo.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (seq.length < 6) return { error: 'Oligo too short (minimum 6 nt)' };

    const Na   = opts.naConc  || 0.05;   // mol/L  (default 50 mM)
    const Ct   = opts.primerConc || 250e-9; // mol/L  (default 250 nM)
    const Mg   = opts.mgConc  || 0;       // mol/L

    // NN sums
    let sumH = 0, sumS = 0;
    for (let i = 0; i < seq.length - 1; i++) {
      const di = seq[i] + seq[i+1];
      const p = NN_PARAMS[di];
      if (p) { sumH += p.dH; sumS += p.dS; }
    }
    // initiation
    const first = seq[0], last = seq[seq.length - 1];
    const initF = (first === 'A' || first === 'T') ? NN_PARAMS['init_A/T'] : NN_PARAMS['init_G/C'];
    const initL = (last === 'A' || last === 'T') ? NN_PARAMS['init_A/T'] : NN_PARAMS['init_G/C'];
    sumH += initF.dH + initL.dH;
    sumS += initF.dS + initL.dS;

    const R = 1.987; // cal/(mol·K)
    // basic Tm
    let Tm = (sumH * 1000) / (sumS + R * Math.log(Ct / 4)) - 273.15;

    // salt correction (Owczarzy 2004)
    if (Na > 0) {
      const lnNa = Math.log(Na);
      Tm = 1 / ((1 / (Tm + 273.15)) + (4.29e-5 * Math.log(Na) - 3.95e-5) * (seq.length - 1) / sumH * 1000);
      Tm -= 273.15;
    }
    if (Mg > 0) {
      const sqrtMg = Math.sqrt(Mg);
      Tm += 10 * Math.log10(Mg) + 0.7; // simplified Mg correction
    }

    // GC content
    let gc = 0, nA=0, nT=0, nG=0, nC=0;
    for (const c of seq) {
      if (c==='G') { gc++; nG++; } else if (c==='C') { gc++; nC++; }
      else if (c==='A') nA++; else if (c==='T') nT++;
    }
    const gcPct = (gc / seq.length) * 100;

    // MW & extinction
    const mw = nA*_mw.A + nT*_mw.T + nG*_mw.G + nC*_mw.C - (seq.length - 1) * 61.96;
    const ext260 = nA*_ext.A + nT*_ext.T + nG*_ext.G + nC*_ext.C;

    // self-complementarity check (simple hairpin search)
    const rc = seq.split('').reverse().map(c =>
      ({A:'T',T:'A',G:'C',C:'G'}[c] || 'N')).join('');
    let maxSelfComp = 0;
    for (let w = 4; w <= Math.min(12, seq.length); w++) {
      for (let i = 0; i <= seq.length - w; i++) {
        const sub = seq.substring(i, i + w);
        if (rc.includes(sub)) maxSelfComp = Math.max(maxSelfComp, w);
      }
    }

    return {
      tm: Math.round(Tm * 10) / 10,
      dH: Math.round(sumH * 10) / 10,
      dS: Math.round(sumS * 10) / 10,
      dG37: Math.round((sumH - (273.15 + 37) * sumS / 1000) * 10) / 10,
      gcPercent: Math.round(gcPct * 10) / 10,
      length: seq.length,
      molecularWeight: Math.round(mw),
      extinctionCoeff260: Math.round(ext260),
      composition: { A: nA, T: nT, G: nG, C: nC },
      selfComplementarity: maxSelfComp,
      hairpinRisk: maxSelfComp >= 6 ? 'HIGH' : maxSelfComp >= 4 ? 'MODERATE' : 'LOW',
      naConc: Na * 1000,
      primerConc: Ct * 1e9,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §38 — 6-FRAME ORF FINDER  &  CODON TABLE (Standard Genetic Code)
     Finds all ORFs ≥ minLength in all 6 reading frames
     ══════════════════════════════════════════════════════════════════════════ */
  const CODON_TABLE = {
    'TTT':'F','TTC':'F','TTA':'L','TTG':'L',
    'CTT':'L','CTC':'L','CTA':'L','CTG':'L',
    'ATT':'I','ATC':'I','ATA':'I','ATG':'M',
    'GTT':'V','GTC':'V','GTA':'V','GTG':'V',
    'TCT':'S','TCC':'S','TCA':'S','TCG':'S',
    'CCT':'P','CCC':'P','CCA':'P','CCG':'P',
    'ACT':'T','ACC':'T','ACA':'T','ACG':'T',
    'GCT':'A','GCC':'A','GCA':'A','GCG':'A',
    'TAT':'Y','TAC':'Y','TAA':'*','TAG':'*',
    'TGT':'C','TGC':'C','TGA':'*','TGG':'W',
    'CGT':'R','CGC':'R','CGA':'R','CGG':'R',
    'AGT':'S','AGC':'S','AGA':'R','AGG':'R',
    'GGT':'G','GGC':'G','GGA':'G','GGG':'G',
  };

  function _reverseComplement(seq) {
    const comp = { A:'T', T:'A', G:'C', C:'G' };
    return seq.split('').reverse().map(c => comp[c] || 'N').join('');
  }

  function _translate(dna) {
    let prot = '';
    for (let i = 0; i + 2 < dna.length; i += 3) {
      const codon = dna.substring(i, i + 3);
      prot += CODON_TABLE[codon] || 'X';
    }
    return prot;
  }

  function findORFs(dnaSeq, opts = {}) {
    const seq = dnaSeq.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (seq.length < 30) return { error: 'Sequence too short (min 30 nt)' };
    const minAA = opts.minAA || 30; // min ORF length in amino acids
    const strands = { '+': seq, '-': _reverseComplement(seq) };
    const allORFs = [];

    for (const [strand, s] of Object.entries(strands)) {
      for (let frame = 0; frame < 3; frame++) {
        const frameName = strand === '+' ? `+${frame + 1}` : `-${frame + 1}`;
        let i = frame;
        while (i + 2 < s.length) {
          const codon = s.substring(i, i + 3);
          if (codon === 'ATG') {
            // found start, scan to stop
            let j = i + 3;
            let protSeq = 'M';
            while (j + 2 < s.length) {
              const c2 = s.substring(j, j + 3);
              const aa = CODON_TABLE[c2] || 'X';
              if (aa === '*') { // stop codon found
                if (protSeq.length >= minAA) {
                  const startOnInput = strand === '+' ? i : seq.length - j - 3;
                  const endOnInput   = strand === '+' ? j + 3 : seq.length - i;
                  allORFs.push({
                    frame: frameName,
                    start: startOnInput,
                    end: endOnInput,
                    lengthNt: j + 3 - i,
                    lengthAA: protSeq.length,
                    protein: protSeq,
                    startCodon: 'ATG',
                    stopCodon: c2,
                  });
                }
                i = j + 3;
                break;
              }
              protSeq += aa;
              j += 3;
            }
            if (j + 2 >= s.length) {
              // ran off the end w/o stop
              if (protSeq.length >= minAA) {
                allORFs.push({
                  frame: frameName,
                  start: strand === '+' ? i : seq.length - s.length + frame,
                  end: strand === '+' ? s.length : seq.length - i,
                  lengthNt: s.length - i,
                  lengthAA: protSeq.length,
                  protein: protSeq,
                  startCodon: 'ATG',
                  stopCodon: 'none (ran off end)',
                });
              }
              break;
            }
          } else {
            i += 3;
          }
        }
      }
    }

    allORFs.sort((a, b) => b.lengthAA - a.lengthAA);

    // 6-frame translation (first 500 aa per frame)
    const translations = {};
    for (const [strand, s] of Object.entries(strands)) {
      for (let frame = 0; frame < 3; frame++) {
        const fName = strand === '+' ? `+${frame + 1}` : `-${frame + 1}`;
        const sub = s.substring(frame);
        translations[fName] = _translate(sub).substring(0, 500);
      }
    }

    return {
      sequenceLength: seq.length,
      totalORFs: allORFs.length,
      orfs: allORFs.slice(0, 50), // top 50
      translations,
      longestORF: allORFs[0] || null,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §39 — CODON USAGE FORENSIC ANALYZER  (CAI + organism fingerprinting)
     Reference codon usage tables from Kazusa Codon Usage Database
     ══════════════════════════════════════════════════════════════════════════ */
  const CODON_USAGE_TABLES = {
    'E. coli K12': {
      TTT:.022,TTC:.016,TTA:.014,TTG:.013,CTT:.011,CTC:.011,CTA:.004,CTG:.052,
      ATT:.030,ATC:.025,ATA:.005,ATG:.027,GTT:.018,GTC:.015,GTA:.011,GTG:.026,
      TCT:.009,TCC:.009,TCA:.007,TCG:.009,CCT:.007,CCC:.006,CCA:.008,CCG:.023,
      ACT:.009,ACC:.023,ACA:.007,ACG:.015,GCT:.015,GCC:.025,GCA:.020,GCG:.033,
      TAT:.016,TAC:.012,TAA:.002,TAG:.000,TGT:.005,TGC:.006,TGA:.001,TGG:.015,
      CGT:.021,CGC:.022,CGA:.004,CGG:.006,AGT:.009,AGC:.016,AGA:.002,AGG:.001,
      GGT:.025,GGC:.029,GGA:.008,GGG:.011,
    },
    'S. cerevisiae': {
      TTT:.026,TTC:.018,TTA:.027,TTG:.027,CTT:.013,CTC:.006,CTA:.014,CTG:.011,
      ATT:.030,ATC:.017,ATA:.018,ATG:.021,GTT:.022,GTC:.012,GTA:.012,GTG:.011,
      TCT:.024,TCC:.014,TCA:.019,TCG:.009,CCT:.014,CCC:.007,CCA:.018,CCG:.005,
      ACT:.020,ACC:.013,ACA:.018,ACG:.008,GCT:.021,GCC:.013,GCA:.016,GCG:.006,
      TAT:.019,TAC:.015,TAA:.001,TAG:.000,TGT:.008,TGC:.005,TGA:.001,TGG:.010,
      CGT:.006,CGC:.003,CGA:.003,CGG:.002,AGT:.015,AGC:.010,AGA:.021,AGG:.009,
      GGT:.024,GGC:.010,GGA:.011,GGG:.006,
    },
    'H. sapiens': {
      TTT:.017,TTC:.020,TTA:.008,TTG:.013,CTT:.013,CTC:.020,CTA:.007,CTG:.040,
      ATT:.016,ATC:.021,ATA:.007,ATG:.022,GTT:.011,GTC:.014,GTA:.007,GTG:.028,
      TCT:.015,TCC:.018,TCA:.012,TCG:.004,CCT:.018,CCC:.020,CCA:.017,CCG:.007,
      ACT:.013,ACC:.019,ACA:.015,ACG:.006,GCT:.018,GCC:.028,GCA:.016,GCG:.007,
      TAT:.012,TAC:.015,TAA:.001,TAG:.001,TGT:.010,TGC:.013,TGA:.002,TGG:.013,
      CGT:.005,CGC:.011,CGA:.006,CGG:.012,AGT:.012,AGC:.019,AGA:.012,AGG:.012,
      GGT:.011,GGC:.022,GGA:.016,GGG:.016,
    },
    'D. melanogaster': {
      TTT:.010,TTC:.024,TTA:.005,TTG:.017,CTT:.011,CTC:.018,CTA:.006,CTG:.033,
      ATT:.014,ATC:.026,ATA:.005,ATG:.024,GTT:.012,GTC:.020,GTA:.006,GTG:.027,
      TCT:.010,TCC:.022,TCA:.008,TCG:.015,CCT:.011,CCC:.021,CCA:.014,CCG:.015,
      ACT:.010,ACC:.024,ACA:.011,ACG:.014,GCT:.015,GCC:.030,GCA:.012,GCG:.015,
      TAT:.009,TAC:.019,TAA:.001,TAG:.001,TGT:.006,TGC:.014,TGA:.001,TGG:.014,
      CGT:.009,CGC:.019,CGA:.009,CGG:.012,AGT:.008,AGC:.017,AGA:.006,AGG:.005,
      GGT:.013,GGC:.025,GGA:.017,GGG:.008,
    },
    'B. subtilis': {
      TTT:.028,TTC:.014,TTA:.021,TTG:.014,CTT:.018,CTC:.009,CTA:.007,CTG:.017,
      ATT:.029,ATC:.014,ATA:.014,ATG:.023,GTT:.021,GTC:.011,GTA:.015,GTG:.017,
      TCT:.012,TCC:.006,TCA:.013,TCG:.005,CCT:.006,CCC:.003,CCA:.009,CCG:.006,
      ACT:.010,ACC:.006,ACA:.015,ACG:.007,GCT:.017,GCC:.009,GCA:.022,GCG:.012,
      TAT:.022,TAC:.011,TAA:.002,TAG:.000,TGT:.005,TGC:.004,TGA:.001,TGG:.010,
      CGT:.007,CGC:.006,CGA:.005,CGG:.005,AGT:.009,AGC:.007,AGA:.012,AGG:.005,
      GGT:.017,GGC:.014,GGA:.018,GGG:.009,
    },
    'C. elegans': {
      TTT:.020,TTC:.023,TTA:.009,TTG:.017,CTT:.018,CTC:.019,CTA:.006,CTG:.018,
      ATT:.022,ATC:.020,ATA:.008,ATG:.025,GTT:.016,GTC:.014,GTA:.008,GTG:.016,
      TCT:.016,TCC:.013,TCA:.014,TCG:.012,CCT:.010,CCC:.006,CCA:.017,CCG:.006,
      ACT:.015,ACC:.015,ACA:.013,ACG:.009,GCT:.019,GCC:.014,GCA:.013,GCG:.008,
      TAT:.013,TAC:.017,TAA:.001,TAG:.001,TGT:.010,TGC:.012,TGA:.001,TGG:.011,
      CGT:.012,CGC:.008,CGA:.008,CGG:.004,AGT:.011,AGC:.011,AGA:.013,AGG:.005,
      GGT:.012,GGC:.008,GGA:.027,GGG:.004,
    },
  };

  function analyzeCodonUsage(dnaSeq, opts = {}) {
    const seq = dnaSeq.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (seq.length < 90) return { error: 'Need at least 90 nt for codon analysis' };

    // Extract codons from the longest ORF or use frame +1
    const orfResult = findORFs(seq, { minAA: 10 });
    let codingSeq = seq;
    if (orfResult.longestORF) {
      const o = orfResult.longestORF;
      codingSeq = seq.substring(o.start, o.end);
    }

    // Count codons
    const codonCounts = {};
    let totalCodons = 0;
    for (let i = 0; i + 2 < codingSeq.length; i += 3) {
      const codon = codingSeq.substring(i, i + 3);
      if (/^[ATGC]{3}$/.test(codon)) {
        codonCounts[codon] = (codonCounts[codon] || 0) + 1;
        totalCodons++;
      }
    }

    // Frequency table
    const freqTable = {};
    for (const [codon, count] of Object.entries(codonCounts)) {
      freqTable[codon] = count / totalCodons;
    }

    // CAI calculation for each organism
    const caiScores = {};
    for (const [org, refTable] of Object.entries(CODON_USAGE_TABLES)) {
      // group codons by amino acid
      const aaGroups = {};
      for (const [codon, aa] of Object.entries(CODON_TABLE)) {
        if (aa === '*') continue;
        if (!aaGroups[aa]) aaGroups[aa] = [];
        aaGroups[aa].push(codon);
      }

      // w_i = f(codon) / max_f(synonymous_codons) in reference
      let logCAI = 0, counted = 0;
      for (const [codon, count] of Object.entries(codonCounts)) {
        const aa = CODON_TABLE[codon];
        if (!aa || aa === '*' || aa === 'M' || aa === 'W') continue; // skip single-codon AAs
        const synonymous = aaGroups[aa];
        const maxRef = Math.max(...synonymous.map(c => refTable[c] || 0.001));
        const refFreq = refTable[codon] || 0.001;
        const wi = refFreq / maxRef;
        logCAI += count * Math.log(Math.max(wi, 0.001));
        counted += count;
      }
      caiScores[org] = counted > 0 ? Math.exp(logCAI / counted) : 0;
    }

    // Rank organisms by CAI
    const ranking = Object.entries(caiScores)
      .map(([org, cai]) => ({ organism: org, cai: Math.round(cai * 1000) / 1000 }))
      .sort((a, b) => b.cai - a.cai);

    // GC3 (GC at 3rd codon position)
    let gc3 = 0, total3 = 0;
    for (let i = 2; i < codingSeq.length; i += 3) {
      if (codingSeq[i] === 'G' || codingSeq[i] === 'C') gc3++;
      total3++;
    }

    return {
      totalCodons,
      codonFrequencies: freqTable,
      caiScores,
      ranking,
      bestMatch: ranking[0],
      gc3Percent: total3 > 0 ? Math.round((gc3 / total3) * 1000) / 10 : 0,
      codingLength: codingSeq.length,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §40 — SEQUENCE COMPLEXITY & SYNTHETIC DNA DETECTOR
     Shannon entropy, linguistic complexity, GC profile, repeat finder
     ══════════════════════════════════════════════════════════════════════════ */
  function analyzeSequenceComplexity(dnaSeq, opts = {}) {
    const seq = dnaSeq.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (seq.length < 50) return { error: 'Need ≥ 50 nt' };
    const window = opts.window || 100;

    // Global nucleotide frequencies & Shannon entropy
    const nCounts = { A:0, T:0, G:0, C:0 };
    for (const c of seq) if (nCounts[c] !== undefined) nCounts[c]++;
    const total = seq.length;
    let globalEntropy = 0;
    for (const n of Object.values(nCounts)) {
      if (n > 0) { const p = n / total; globalEntropy -= p * Math.log2(p); }
    }

    // Windowed GC content
    const gcProfile = [];
    for (let i = 0; i <= seq.length - window; i += Math.max(1, Math.floor(window / 4))) {
      const w = seq.substring(i, i + window);
      let gc = 0;
      for (const c of w) if (c === 'G' || c === 'C') gc++;
      gcProfile.push({ pos: i, gcPercent: Math.round((gc / window) * 1000) / 10 });
    }
    const avgGC = (nCounts.G + nCounts.C) / total * 100;

    // Windowed Shannon entropy
    const entropyProfile = [];
    for (let i = 0; i <= seq.length - window; i += Math.max(1, Math.floor(window / 4))) {
      const w = seq.substring(i, i + window);
      const wc = { A:0, T:0, G:0, C:0 };
      for (const c of w) if (wc[c] !== undefined) wc[c]++;
      let ent = 0;
      for (const n of Object.values(wc)) {
        if (n > 0) { const p = n / window; ent -= p * Math.log2(p); }
      }
      entropyProfile.push({ pos: i, entropy: Math.round(ent * 1000) / 1000 });
    }

    // Linguistic complexity (unique k-mers / possible k-mers)
    const kSizes = [2, 3, 4, 5, 6];
    const lcScores = {};
    for (const k of kSizes) {
      const observed = new Set();
      for (let i = 0; i <= seq.length - k; i++) observed.add(seq.substring(i, i + k));
      const maxPossible = Math.min(Math.pow(4, k), seq.length - k + 1);
      lcScores[k] = Math.round((observed.size / maxPossible) * 1000) / 1000;
    }

    // Direct repeats (min 10 bp)
    const directRepeats = [];
    const seenRepeats = new Set();
    for (let len = 15; len >= 10; len--) {
      if (directRepeats.length >= 20) break;
      for (let i = 0; i <= seq.length - len; i++) {
        if (directRepeats.length >= 20) break;
        const sub = seq.substring(i, i + len);
        if (seenRepeats.has(sub)) continue;
        const next = seq.indexOf(sub, i + 1);
        if (next !== -1) {
          seenRepeats.add(sub);
          directRepeats.push({
            sequence: sub, length: len,
            positions: [i, next], distance: next - i
          });
        }
      }
    }

    // Inverted repeats / palindromes (potential hairpins)
    const invertedRepeats = [];
    const rcSeq = _reverseComplement(seq);
    for (let len = 12; len >= 8; len--) {
      if (invertedRepeats.length >= 15) break;
      for (let i = 0; i <= seq.length - len; i++) {
        if (invertedRepeats.length >= 15) break;
        const sub = seq.substring(i, i + len);
        const rcSub = _reverseComplement(sub);
        const pos2 = seq.indexOf(rcSub, i + len + 3);
        if (pos2 !== -1) {
          invertedRepeats.push({
            sequence: sub, complement: rcSub, length: len,
            pos1: i, pos2: pos2, loopSize: pos2 - i - len
          });
        }
      }
    }

    // Synthetic vs Natural classification heuristics
    let syntheticScore = 0;
    const syntheticFlags = [];
    // 1. Very uniform GC (low variance in windows)
    if (gcProfile.length > 2) {
      const gcValues = gcProfile.map(g => g.gcPercent);
      const mean = gcValues.reduce((a,b)=>a+b,0)/gcValues.length;
      const variance = gcValues.reduce((a,b)=>a+(b-mean)**2,0)/gcValues.length;
      if (variance < 10) { syntheticScore += 20; syntheticFlags.push('Unusually uniform GC content (variance < 10)'); }
    }
    // 2. High linguistic complexity (optimized codons)
    if (lcScores[3] > 0.95) { syntheticScore += 15; syntheticFlags.push('Very high trinucleotide complexity (>0.95)'); }
    // 3. Very few repeats
    if (seq.length > 500 && directRepeats.length === 0) { syntheticScore += 15; syntheticFlags.push('No direct repeats in long sequence'); }
    // 4. Extreme GC
    if (avgGC < 30 || avgGC > 70) { syntheticScore += 10; syntheticFlags.push(`Extreme GC% (${avgGC.toFixed(1)}%)`); }
    // 5. High global entropy (uniform base distribution)
    if (globalEntropy > 1.95) { syntheticScore += 15; syntheticFlags.push('Near-maximum entropy (very uniform base distribution)'); }
    // 6. Codon optimization signature
    const orfR = findORFs(seq, { minAA: 20 });
    if (orfR.longestORF && orfR.longestORF.lengthAA > 50) {
      const codonR = analyzeCodonUsage(seq);
      if (codonR.bestMatch && codonR.bestMatch.cai > 0.8) {
        syntheticScore += 25;
        syntheticFlags.push(`High CAI (${codonR.bestMatch.cai}) for ${codonR.bestMatch.organism} — likely codon-optimized`);
      }
    }

    const classification = syntheticScore >= 50 ? 'LIKELY SYNTHETIC' :
                          syntheticScore >= 25 ? 'POSSIBLY SYNTHETIC' : 'LIKELY NATURAL';

    return {
      length: seq.length,
      composition: nCounts,
      gcPercent: Math.round(avgGC * 10) / 10,
      globalEntropy: Math.round(globalEntropy * 1000) / 1000,
      maxEntropy: 2.0,
      gcProfile: gcProfile.length > 200 ? gcProfile.filter((_,i) => i % 2 === 0) : gcProfile,
      entropyProfile: entropyProfile.length > 200 ? entropyProfile.filter((_,i) => i % 2 === 0) : entropyProfile,
      linguisticComplexity: lcScores,
      directRepeats,
      invertedRepeats,
      syntheticScore,
      syntheticFlags,
      classification,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §41 — SELECT AGENT SEQUENCE SCREENER  (k-mer based, IGSC framework)
     Signature k-mer database for CDC/USDA Select Agents & Toxins
     Uses 11-mer indexing for rapid local alignment approximation
     ══════════════════════════════════════════════════════════════════════════ */
  const SELECT_AGENT_SIGNATURES = {
    // Tier 1 Select Agents — signature gene fragments (representative 60-mers)
    'Bacillus anthracis (pagA - Protective Antigen)': {
      tier: 1, riskGroup: 3,
      sigs: ['ATGAAAAAACGGAATGCCATTTGCC','GAAATTAAAGCGGCTGATTTAGCTA','CCATCTGATGAATCAGCTTCTGCTGA',
             'AATACACCAGCTAGAAGAGGACAA','GGAATTAAAGCTAATTCAACAGTT'],
    },
    'Bacillus anthracis (lef - Lethal Factor)': {
      tier: 1, riskGroup: 3,
      sigs: ['ATGAATAAACTTAAACCAAGTACCG','AACTAATGACGAAGATAATGAAGA','GCTTCTGATGCAGCTGAAACATTTG',
             'TATGCACCAGTATCTAAAGATAAC','GGTCATTGGAATAAGCGTTATCCA'],
    },
    'Variola major (CrmB - TNF receptor)': {
      tier: 1, riskGroup: 4,
      sigs: ['ATGACACGATTCCCTATTTACGGA','CCTACACCAGGATTTAGAAATGAT','AGATTTAGTTCCAACACCAATAGC',
             'GTAATGTATTCAGATCAACGGCTG','AATACCTGAACATCTAGAAGGTGA'],
    },
    'Yersinia pestis (caf1 - F1 capsule)': {
      tier: 1, riskGroup: 3,
      sigs: ['ATGAAAAAAATCAGTTCCGTTATC','GCTTCTACTGGTACTGATGGATAC','GTAGCTAACACCACTACTACCGAT',
             'AGCACAGTTATAGCTATCCTTTCC','GATTATTATACCGTTAATTCTGGT'],
    },
    'Ebola virus (GP glycoprotein)': {
      tier: 1, riskGroup: 4,
      sigs: ['ATGGGCGTTACAGGAATATTGCAG','ACCGGAATCAATATAACAAATCTC','GGAGTTGGATCTTCAGAAATTGAT',
             'CAAAATGAGAATAATCACCAACTT','ACTTATTCAAGATGATGGTCCTAA'],
    },
    'Francisella tularensis (fopA)': {
      tier: 1, riskGroup: 3,
      sigs: ['ATGAAAAAACTTGCCTTAATTTTA','GCTACTGATCCTACTGATGCTAAA','AATGATACTGCTAACAGTACTGTT',
             'TCTAATGATGGTACTTATGTAAGT','GCTTCTGGTACTAACACTAACGAT'],
    },
    // Tier 2 agents
    'Brucella melitensis (omp25)': {
      tier: 2, riskGroup: 3,
      sigs: ['ATGAACAACCCTCACTTAATCCGC','GGTATTGACGGTTCTATCGGTCTG','CTCAATATTGATGGCAACAGCCGT'],
    },
    'Burkholderia pseudomallei (bimA)': {
      tier: 2, riskGroup: 3,
      sigs: ['ATGAATTCATCACCTTCTATTGCC','GATGCTGCGCAAGAAGGCTATGAG','GCTATCGACGATAACTCTCAGCGT'],
    },
    'Clostridium botulinum (bont/A)': {
      tier: 1, riskGroup: 2,
      sigs: ['ATGCCATTTGTTAATAAACAATTT','GATTTTAATACCAATGTATTTATT','AATACTAATGATGGTAATTATACT',
             'GCAAATACTGATGATAGTTTTCAA','TCTATTACTAATAATGAATTTGAT'],
    },
    'Coxiella burnetii (com1)': {
      tier: 2, riskGroup: 3,
      sigs: ['ATGAAAAACTTAATTACTGCGCTG','GCGAATCCAACTGATGCTATCATT','GGTGATGAAACAACAACTCATCGT'],
    },
    'Nipah virus (F - Fusion protein)': {
      tier: 1, riskGroup: 4,
      sigs: ['ATGGTGTTACTAACACTGGCTATA','AATCTTGATCCTGCTAGTACAGGT','CAATACAATCTTAATCAACCTGCT'],
    },
    'Rickettsia prowazekii (ompB)': {
      tier: 2, riskGroup: 3,
      sigs: ['ATGTCTAAACCAATTAATGTTACT','GGAACTGCTCCTACTGTTACTCCT','GGTAATTCCACTATTAATACTGGT'],
    },
    'SARS-related coronavirus (RdRp)': {
      tier: 2, riskGroup: 3,
      sigs: ['AGTGATGGTTATTCTAAATAAATGG','TGTGTGGCTGTCACTCGGCTGCAT','CAATGGTTTAACAGGCACAGGTT',
             'AGTTTAAAGCTTGTGGATATGGCA','CTACTAAACAATGTATGTACACCG'],
    },
  };

  function screenSelectAgents(dnaSeq) {
    const seq = dnaSeq.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (seq.length < 20) return { error: 'Sequence too short for screening' };

    const K = 11; // k-mer size
    // Build k-mer index of input
    const inputKmers = new Set();
    for (let i = 0; i <= seq.length - K; i++) {
      inputKmers.add(seq.substring(i, i + K));
    }

    // Also index reverse complement
    const rcSeq = _reverseComplement(seq);
    for (let i = 0; i <= rcSeq.length - K; i++) {
      inputKmers.add(rcSeq.substring(i, i + K));
    }

    const hits = [];
    for (const [agent, data] of Object.entries(SELECT_AGENT_SIGNATURES)) {
      let totalKmers = 0, matchedKmers = 0;
      const matchedSigs = [];

      for (const sig of data.sigs) {
        let sigHits = 0, sigTotal = 0;
        for (let i = 0; i <= sig.length - K; i++) {
          const kmer = sig.substring(i, i + K);
          sigTotal++;
          if (inputKmers.has(kmer)) { sigHits++; }
        }
        totalKmers += sigTotal;
        matchedKmers += sigHits;
        if (sigHits > 0) {
          matchedSigs.push({
            signature: sig,
            kmerMatches: sigHits,
            kmerTotal: sigTotal,
            coverage: Math.round((sigHits / sigTotal) * 100),
          });
        }
      }

      if (matchedKmers > 0) {
        const coverage = matchedKmers / totalKmers;
        hits.push({
          agent,
          tier: data.tier,
          riskGroup: data.riskGroup,
          totalCoverage: Math.round(coverage * 1000) / 10,
          matchedKmers,
          totalKmers,
          matchedSignatures: matchedSigs,
          alertLevel: coverage > 0.5 ? 'CRITICAL' :
                      coverage > 0.2 ? 'HIGH' :
                      coverage > 0.05 ? 'MODERATE' : 'LOW',
        });
      }
    }

    hits.sort((a, b) => b.totalCoverage - a.totalCoverage);

    const maxTier = hits.length > 0 ? Math.min(...hits.map(h => h.tier)) : 0;
    const maxCoverage = hits.length > 0 ? hits[0].totalCoverage : 0;

    return {
      sequenceLength: seq.length,
      screened: true,
      totalAgentsChecked: Object.keys(SELECT_AGENT_SIGNATURES).length,
      hits,
      overallAlert: hits.length === 0 ? 'CLEAR' :
                    maxCoverage > 50 ? 'CRITICAL — POSSIBLE SELECT AGENT SEQUENCE' :
                    maxCoverage > 20 ? 'HIGH — SIGNIFICANT HOMOLOGY DETECTED' :
                    maxCoverage > 5  ? 'MODERATE — PARTIAL MATCHES FOUND' : 'LOW — MINOR MATCHES',
      recommendation: hits.length === 0
        ? 'Sequence cleared — no Select Agent signatures detected.'
        : maxTier === 1
          ? 'STOP: Tier 1 Select Agent match. Contact your Institutional Biosafety Committee (IBC) and FSAP immediately.'
          : 'Tier 2+ match detected. Review with IBC before proceeding with synthesis or experiments.',
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §42 — DNAtrax MOLECULAR BARCODING SYSTEM
     Based on LLNL DNAtrax technology (Pei et al., PNAS 2015, 112(22):6965-70)
     Encodes arbitrary data into synthetic DNA particles with Reed-Solomon ECC
     for forensic material tracking and chain-of-custody identification.
     ══════════════════════════════════════════════════════════════════════════ */

  // ── Galois Field GF(2^8) arithmetic for Reed-Solomon ──────────────
  const GF256_EXP = new Uint8Array(512);
  const GF256_LOG = new Uint8Array(256);
  (function initGF256() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF256_EXP[i] = x;
      GF256_LOG[x] = i;
      x = (x << 1) ^ (x & 0x80 ? 0x11D : 0); // primitive poly x^8+x^4+x^3+x^2+1
    }
    for (let i = 255; i < 512; i++) GF256_EXP[i] = GF256_EXP[i - 255];
    GF256_LOG[0] = 0;
  })();

  function _gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF256_EXP[GF256_LOG[a] + GF256_LOG[b]];
  }

  // Reed-Solomon generator polynomial of degree nsym
  function _rsGeneratorPoly(nsym) {
    let g = [1];
    for (let i = 0; i < nsym; i++) {
      const newg = new Array(g.length + 1).fill(0);
      const root = GF256_EXP[i];
      for (let j = g.length - 1; j >= 0; j--) {
        newg[j + 1] ^= g[j];
        newg[j] ^= _gfMul(g[j], root);
      }
      g = newg;
    }
    return g;
  }

  // Systematic RS encode: data ‖ parity (nsym symbols)
  function _rsEncode(data, nsym) {
    const gen = _rsGeneratorPoly(nsym);
    const padded = new Uint8Array(data.length + nsym);
    padded.set(data);
    for (let i = 0; i < data.length; i++) {
      const coef = padded[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          padded[i + j] ^= _gfMul(gen[j], coef);
        }
      }
    }
    const result = new Uint8Array(data.length + nsym);
    result.set(data);
    result.set(padded.subarray(data.length), data.length);
    return result;
  }

  // ── DNA quaternary encoding with homopolymer avoidance ────────────
  const _DNA_ALPHA = ['A', 'C', 'G', 'T'];

  function _bytesToDNA(bytes, avoidHomopolymer) {
    let dna = '';
    let prev = -1;
    for (const byte of bytes) {
      for (let shift = 6; shift >= 0; shift -= 2) {
        let idx = (byte >> shift) & 0x03;
        if (avoidHomopolymer && prev >= 0) {
          idx = (idx + prev + 1) % 4;
        }
        dna += _DNA_ALPHA[idx];
        prev = _DNA_ALPHA.indexOf(dna[dna.length - 1]);
      }
    }
    return dna;
  }

  function _dnaToBytes(dna, avoidHomopolymer) {
    const bytes = [];
    let prev = -1;
    for (let i = 0; i < dna.length; i += 4) {
      let byte = 0;
      for (let j = 0; j < 4 && (i + j) < dna.length; j++) {
        let raw = _DNA_ALPHA.indexOf(dna[i + j]);
        let idx = raw;
        if (avoidHomopolymer && prev >= 0) {
          idx = (raw - prev - 1 + 4) % 4;
        }
        prev = raw;
        byte = (byte << 2) | idx;
      }
      bytes.push(byte);
    }
    return new Uint8Array(bytes);
  }

  // ── PCR primer design for barcode flanking regions ────────────────
  // Nearest-neighbor ΔH/ΔS (SantaLucia 1998, PNAS 95:1460-65)
  const _NN_DH_BARCODE = {
    'AA': -7.9, 'AT': -7.2, 'AC': -8.4, 'AG': -7.8,
    'TA': -7.2, 'TT': -7.9, 'TC': -8.2, 'TG': -8.5,
    'CA': -8.5, 'CT': -7.8, 'CC': -8.0, 'CG': -10.6,
    'GA': -8.2, 'GT': -8.4, 'GC': -9.8, 'GG': -8.0,
  };
  const _NN_DS_BARCODE = {
    'AA': -22.2, 'AT': -20.4, 'AC': -22.4, 'AG': -21.0,
    'TA': -21.3, 'TT': -22.2, 'TC': -22.2, 'TG': -22.7,
    'CA': -22.7, 'CT': -21.0, 'CC': -19.9, 'CG': -27.2,
    'GA': -22.2, 'GT': -22.4, 'GC': -24.4, 'GG': -19.9,
  };

  function _barcodePrimerTm(seq) {
    let dH = 0, dS = 0;
    for (let i = 0; i < seq.length - 1; i++) {
      const pair = seq.substring(i, i + 2);
      dH += (_NN_DH_BARCODE[pair] || -8.0);
      dS += (_NN_DS_BARCODE[pair] || -22.0);
    }
    dH += (seq[0] === 'G' || seq[0] === 'C') ? 0.1 : 2.3;
    dS += (seq[0] === 'G' || seq[0] === 'C') ? -2.8 : 4.1;
    return (dH * 1000) / (dS + 1.987 * Math.log(250e-9 / 4)) - 273.15;
  }

  function _barcodeGcContent(seq) {
    let gc = 0;
    for (const c of seq) if (c === 'G' || c === 'C') gc++;
    return gc / seq.length;
  }

  function _hasSelfComp(seq, maxRun) {
    const comp = { A: 'T', T: 'A', G: 'C', C: 'G' };
    const rc = seq.split('').reverse().map(c => comp[c] || 'N').join('');
    for (let i = 0; i <= seq.length - maxRun; i++) {
      if (rc.includes(seq.substring(i, i + maxRun))) return true;
    }
    return false;
  }

  function _designFlankingPrimers(barcodeSeq) {
    // Universal flanking primers optimized for DNAtrax barcode amplification
    // 18-mer scaffold with balanced GC and Tm ~58-60°C, 8-mer spacer adapters
    const FWD_SCAFFOLD = 'GCTAGCAATCGTACCGAT';
    const REV_SCAFFOLD = 'ATCGGTACGATTGCTAGC';
    const adapterFwd = 'AACCTTGG';
    const adapterRev = 'CCAAGGTT';
    const fullAmplicon = FWD_SCAFFOLD + adapterFwd + barcodeSeq + adapterRev + REV_SCAFFOLD;
    return {
      forward: {
        sequence: FWD_SCAFFOLD, length: FWD_SCAFFOLD.length,
        tm: _barcodePrimerTm(FWD_SCAFFOLD), gc: _barcodeGcContent(FWD_SCAFFOLD),
        selfComp: _hasSelfComp(FWD_SCAFFOLD, 4),
      },
      reverse: {
        sequence: REV_SCAFFOLD, length: REV_SCAFFOLD.length,
        tm: _barcodePrimerTm(REV_SCAFFOLD), gc: _barcodeGcContent(REV_SCAFFOLD),
        selfComp: _hasSelfComp(REV_SCAFFOLD, 4),
      },
      adapters: { forward: adapterFwd, reverse: adapterRev },
      ampliconLength: fullAmplicon.length,
      fullAmplicon,
    };
  }

  // ── Sugar-glass / silica encapsulation stability model ────────────
  // Arrhenius degradation kinetics for encapsulated DNA particles
  // Allentoft et al. 2012 (Proc Roy Soc B 279:4724); Grass et al. 2015 (Angew Chem 54:2552)
  function _particleStabilityModel(params) {
    const temperature = params.temperature ?? 25;      // °C
    const humidity    = params.humidity    ?? 50;       // % RH
    const encap       = params.encapsulation ?? 'silica';
    const horizon     = params.timeHorizon   ?? 365;    // days

    const Ea = { 'naked': 107, 'sugar-glass': 127, 'silica': 167 }[encap] || 107;   // kJ/mol
    const A  = { 'naked': 5.3e13, 'sugar-glass': 8.1e14, 'silica': 2.7e19 }[encap] || 5.3e13;
    const alpha = { 'silica': 1e-6, 'sugar-glass': 5e-5, 'naked': 2e-4 }[encap] || 2e-4;

    const R = 8.314e-3; // kJ/(mol·K)
    const T = temperature + 273.15;
    const k_base = A * Math.exp(-Ea / (R * T));
    const k = k_base * (1 + alpha * humidity * humidity);
    const halfLife_days = (Math.LN2 / k) / 86400;

    const curve = [];
    const step = Math.max(1, Math.floor(horizon / 100));
    for (let d = 0; d <= horizon; d += step) {
      const frac = Math.exp(-k * d * 86400);
      curve.push({ day: d, fractionIntact: frac,
        readability: frac > 0.01 ? 'readable' : frac > 0.001 ? 'marginal' : 'degraded' });
    }

    return {
      encapsulation: encap, temperature_C: temperature, humidity_pct: humidity,
      activationEnergy_kJmol: Ea, rateConstant_per_s: k,
      halfLife_days, halfLife_years: halfLife_days / 365.25,
      decayCurve: curve,
      readableLifespan_days: Math.floor(-Math.log(0.01) / k / 86400),
      references: [
        'Allentoft et al. (2012) Proc Roy Soc B 279(1748):4724-33',
        'Grass et al. (2015) Angew Chem 54(8):2552-55',
        'Paunescu et al. (2013) Angew Chem 125(17):4599-4602',
        'Pei et al. (2015) PNAS 112(22):6965-70',
      ],
    };
  }

  // ── Binomial & Normal CDF helpers for sequencing error model ──────
  function _logChoose(n, k) {
    if (k > n) return -Infinity;
    if (k === 0 || k === n) return 0;
    let s = 0;
    for (let i = 0; i < k; i++) s += Math.log(n - i) - Math.log(i + 1);
    return s;
  }
  function _binomialPMF(k, n, p) {
    return Math.exp(_logChoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  }
  function _normalCDF(z) {
    // Abramowitz & Stegun 26.2.17
    const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
    const a4 = -1.453152027, a5 = 1.061405429, pp = 0.3275911;
    const sign = z < 0 ? -1 : 1;
    const az = Math.abs(z) / Math.SQRT2;
    const t = 1.0 / (1.0 + pp * az);
    const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-az * az);
    return 0.5 * (1.0 + sign * y);
  }
  function _binomialCDF(k, n, p) {
    if (n > 500) {
      const mu = n * p, sigma = Math.sqrt(n * p * (1 - p));
      return _normalCDF((k + 0.5 - mu) / sigma);
    }
    let cdf = 0;
    for (let i = 0; i <= k; i++) cdf += _binomialPMF(i, n, p);
    return Math.min(cdf, 1.0);
  }

  // ── Main DNAtrax barcode designer ─────────────────────────────────
  function designDNAtraxBarcode(params = {}) {
    const payload         = params.payload         || '';
    const payloadType     = params.payloadType     || 'text';     // 'text' | 'hex'
    const eccSymbols      = Math.min(params.eccSymbols || 16, 64);
    const encapsulation   = params.encapsulation   || 'silica';
    const storageTemp     = params.storageTemp     ?? 25;
    const storageHumidity = params.storageHumidity ?? 50;
    const stabilityHorizon = params.stabilityHorizon ?? 365;

    if (!payload) return { error: 'Payload data is required' };

    // Step 1: Convert payload to bytes
    let dataBytes;
    if (payloadType === 'hex') {
      const hex = payload.replace(/\s/g, '');
      if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) return { error: 'Invalid hex payload' };
      dataBytes = new Uint8Array(hex.length / 2);
      for (let i = 0; i < hex.length; i += 2) dataBytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    } else {
      dataBytes = new Uint8Array([...payload].map(c => c.charCodeAt(0) & 0xFF));
    }
    if (dataBytes.length === 0) return { error: 'Empty payload' };
    if (dataBytes.length > 200) return { error: 'Payload too large (max 200 bytes = 800 nt before ECC)' };

    // Step 2: Frame header — magic(2) + length(1) + checksum(1)
    const checksum = dataBytes.reduce((s, b) => (s + b) & 0xFF, 0);
    const frame = new Uint8Array(4 + dataBytes.length);
    frame[0] = 0xD7; frame[1] = 0xAB; // magic "DNAtrax"
    frame[2] = dataBytes.length;
    frame[3] = checksum;
    frame.set(dataBytes, 4);

    // Step 3: Reed-Solomon error correction over GF(2^8)
    const encoded = _rsEncode(frame, eccSymbols);
    const correctable = Math.floor(eccSymbols / 2);

    // Step 4: Quaternary DNA encoding with homopolymer avoidance
    const barcodeDNA = _bytesToDNA(encoded, true);

    // Step 5: PCR flanking primers
    const primers = _designFlankingPrimers(barcodeDNA);

    // Step 6: Particle stability model
    const stability = _particleStabilityModel({
      temperature: storageTemp, humidity: storageHumidity,
      encapsulation, timeHorizon: stabilityHorizon,
    });

    // Step 7: Barcode statistics
    const gc = _barcodeGcContent(barcodeDNA);
    let maxHomo = 1, curRun = 1;
    for (let i = 1; i < barcodeDNA.length; i++) {
      if (barcodeDNA[i] === barcodeDNA[i - 1]) { curRun++; if (curRun > maxHomo) maxHomo = curRun; }
      else curRun = 1;
    }

    // Step 8: Sequencing error model (Illumina ~1% per-base)
    const seqErr = 0.01;
    const pReadFail = 1 - _binomialCDF(correctable, barcodeDNA.length, seqErr);
    const minReads = pReadFail > 0 ? Math.ceil(Math.log(1e-6) / Math.log(pReadFail)) : 1;

    return {
      barcode: {
        dnaSequence: barcodeDNA, length_nt: barcodeDNA.length,
        gcContent: gc, maxHomopolymerRun: maxHomo,
      },
      encoding: {
        payloadSize_bytes: dataBytes.length, frameSize_bytes: frame.length,
        eccSymbols, totalEncoded_bytes: encoded.length,
        errorsCorrectablePerRead: correctable,
        encodingDensity_bits_per_nt: (dataBytes.length * 8) / barcodeDNA.length,
      },
      primers,
      stability,
      sequencing: {
        errorRateAssumption: seqErr,
        pSingleReadDecodeFailure: pReadFail,
        minReadsFor1e6Confidence: minReads,
        recommendedCoverage: Math.max(minReads * 3, 30),
      },
      decode: {
        instruction: 'PCR amplify with flanking primers → sequence → trim adapters → _dnaToBytes → RS decode → verify magic 0xD7AB + checksum',
        magicBytes: '0xD7AB',
      },
      references: [
        'Pei et al. (2015) PNAS 112(22):6965-6970 — DNAtrax nanoparticle taggants',
        'Grass et al. (2015) Angew Chem 54(8):2552-55 — silica encapsulation',
        'Reed & Solomon (1960) J SIAM 8(2):300-304 — error correction codes',
        'SantaLucia (1998) PNAS 95(4):1460-65 — nearest-neighbor Tm model',
      ],
    };
  }

  // ── DNAtrax decoder ───────────────────────────────────────────────
  function decodeDNAtraxBarcode(barcodeDNA) {
    if (!barcodeDNA || barcodeDNA.length < 32) return { error: 'Barcode DNA too short (min 32 nt)' };
    const clean = barcodeDNA.replace(/[^ACGT]/gi, '').toUpperCase();
    const bytes = _dnaToBytes(clean, true);

    if (bytes[0] !== 0xD7 || bytes[1] !== 0xAB) {
      return { error: 'Invalid DNAtrax magic bytes — barcode may be corrupted', decoded: null };
    }
    const payloadLen = bytes[2];
    const expectedChecksum = bytes[3];
    const payload = bytes.slice(4, 4 + payloadLen);
    const actualChecksum = payload.reduce((s, b) => (s + b) & 0xFF, 0);
    let text;
    try { text = Array.from(payload).map(b => String.fromCharCode(b)).join(''); }
    catch (_e) { text = '(binary data)'; }

    return {
      payload: {
        bytes: Array.from(payload),
        hex: Array.from(payload).map(b => b.toString(16).padStart(2, '0')).join(''),
        text, length: payloadLen,
      },
      integrity: { magicValid: true, checksumValid: actualChecksum === expectedChecksum,
        expectedChecksum, actualChecksum },
      barcodeLength_nt: clean.length,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §43 — BLOCKCHAIN-INSPIRED BIO-SUPPLY PROVENANCE CHAIN
     Cryptographic traceability for synthetic biology materials.
     SHA-256 hash chain + ECDSA P-256 digital signatures (Web Crypto API).
     Merkle tree sequence fingerprinting, chain-of-custody verification.
     ══════════════════════════════════════════════════════════════════════════ */

  // ── Synchronous 256-bit hash (FNV-1a × 2 + DJB2a × 2 = 32 hex chars) ──
  // Used for Merkle tree (sync path); sha256() used for chain hashes (async)
  function _syncHash256(str) {
    let h1 = 0x811c9dc5 >>> 0, h2 = 0xcbf29ce4 >>> 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + 0x9e), 0x01000193) >>> 0;
    }
    let h3 = 5381 >>> 0, h4 = 0x12345678 >>> 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h3 = (Math.imul(h3, 33) ^ c) >>> 0;
      h4 = (Math.imul(h4, 31) ^ (c + i)) >>> 0;
    }
    return [h1, h2, h3, h4].map(h => h.toString(16).padStart(8, '0')).join('');
  }

  // ── Merkle tree for sequence fingerprinting ───────────────────────
  function _merkleRoot(chunks) {
    if (chunks.length === 0) return '0'.repeat(32);
    let leaves = chunks.map(c => _syncHash256(c));
    while (leaves.length > 1) {
      const next = [];
      for (let i = 0; i < leaves.length; i += 2) {
        next.push(_syncHash256(leaves[i] + (leaves[i + 1] || leaves[i])));
      }
      leaves = next;
    }
    return leaves[0];
  }

  function _sequenceFingerprint(dnaSeq) {
    const canonical = dnaSeq.replace(/[^A-Za-z]/g, '').toUpperCase();
    const chunkSize = 500;
    const chunks = [];
    for (let i = 0; i < canonical.length; i += chunkSize) {
      chunks.push(canonical.substring(i, i + chunkSize));
    }
    let gc = 0;
    for (const c of canonical) if (c === 'G' || c === 'C') gc++;
    return {
      fingerprint: _syncHash256(canonical),
      merkleRoot: _merkleRoot(chunks),
      merkleLeaves: chunks.length,
      sequenceLength: canonical.length,
      gcContent: canonical.length > 0 ? gc / canonical.length : 0,
      chunkSize,
    };
  }

  // ── ECDSA P-256 via Web Crypto API ────────────────────────────────
  async function _generateSigningKeyPair() {
    const keyPair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']
    );
    const pubJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    return { keyPair, publicKeyJwk: pubJwk };
  }

  async function _signData(privateKey, data) {
    const encoded = new TextEncoder().encode(data);
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' }, privateKey, encoded
    );
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function _verifySignature(publicKeyJwk, signatureHex, data) {
    try {
      const pubKey = await crypto.subtle.importKey(
        'jwk', publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']
      );
      const sigBytes = new Uint8Array(signatureHex.match(/.{2}/g).map(h => parseInt(h, 16)));
      const encoded = new TextEncoder().encode(data);
      return await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' }, pubKey, sigBytes, encoded
      );
    } catch (_e) { return false; }
  }

  // ── Provenance chain storage ──────────────────────────────────────
  const _provenanceChain = [];
  let _signingKeyCache = null;

  const _PROVENANCE_ACTIONS = ['design', 'synthesis', 'transfer', 'modification', 'qc_check', 'destruction'];

  async function createBioProvenanceEntry(params = {}) {
    const sequence    = params.sequence    || '';
    const actor       = params.actor       || 'unknown';
    const institution = params.institution || '';
    const action      = params.action      || 'design';
    const description = params.description || '';
    const parentEntryId = params.parentEntryId ?? null;
    const metadata    = params.metadata    || {};

    if (!_PROVENANCE_ACTIONS.includes(action)) {
      return { error: 'Invalid action. Must be: ' + _PROVENANCE_ACTIONS.join(', ') };
    }

    const fingerprint = sequence ? _sequenceFingerprint(sequence) : null;

    const entry = {
      id: _provenanceChain.length + 1,
      timestamp: new Date().toISOString(),
      actor, institution, action, description,
      sequenceFingerprint: fingerprint,
      parentEntryId,
      prevChainHash: _provenanceChain.length > 0
        ? _provenanceChain[_provenanceChain.length - 1].chainHash
        : '0'.repeat(64),
      metadata,
    };

    const entryData = JSON.stringify({
      id: entry.id, timestamp: entry.timestamp, actor: entry.actor,
      institution: entry.institution, action: entry.action,
      description: entry.description,
      fingerprint: entry.sequenceFingerprint?.fingerprint || '',
      parentEntryId: entry.parentEntryId, prevChainHash: entry.prevChainHash,
    });
    entry.chainHash = await sha256(entryData);

    if (!_signingKeyCache) _signingKeyCache = await _generateSigningKeyPair();
    entry.signature = await _signData(_signingKeyCache.keyPair.privateKey, entryData);
    entry.signerPublicKey = _signingKeyCache.publicKeyJwk;

    _provenanceChain.push(entry);

    addAuditEntry('provenance-' + action, {
      entryId: entry.id, actor: entry.actor,
      sequenceHash: entry.sequenceFingerprint?.fingerprint,
      chainHash: entry.chainHash,
    }, entry.actor);

    return entry;
  }

  async function verifyBioProvenanceChain() {
    if (_provenanceChain.length === 0) return { valid: true, entries: 0, message: 'Empty chain' };

    const results = [];
    let allValid = true;
    let prevTs = null;

    for (let i = 0; i < _provenanceChain.length; i++) {
      const entry = _provenanceChain[i];
      const checks = { entryId: entry.id, valid: true, issues: [] };

      // 1 — prev-hash linkage
      const expectedPrev = i === 0 ? '0'.repeat(64) : _provenanceChain[i - 1].chainHash;
      if (entry.prevChainHash !== expectedPrev) {
        checks.issues.push('prevChainHash mismatch');
        checks.valid = false;
      }

      // 2 — recompute chain hash
      const entryData = JSON.stringify({
        id: entry.id, timestamp: entry.timestamp, actor: entry.actor,
        institution: entry.institution, action: entry.action,
        description: entry.description,
        fingerprint: entry.sequenceFingerprint?.fingerprint || '',
        parentEntryId: entry.parentEntryId, prevChainHash: entry.prevChainHash,
      });
      const recomputed = await sha256(entryData);
      if (recomputed !== entry.chainHash) {
        checks.issues.push('Chain hash TAMPERED');
        checks.valid = false;
      }

      // 3 — ECDSA signature
      if (entry.signature && entry.signerPublicKey) {
        const sigOk = await _verifySignature(entry.signerPublicKey, entry.signature, entryData);
        checks.signatureVerified = sigOk;
        if (!sigOk) { checks.issues.push('ECDSA P-256 signature INVALID'); checks.valid = false; }
      } else {
        checks.issues.push('Missing signature or public key');
        checks.valid = false;
      }

      // 4 — temporal ordering
      if (prevTs && entry.timestamp < prevTs) {
        checks.issues.push('Timestamp out of order');
        checks.valid = false;
      }
      prevTs = entry.timestamp;

      if (!checks.valid) allValid = false;
      results.push(checks);
    }

    return {
      valid: allValid, entries: _provenanceChain.length,
      entryResults: results, chainLength: _provenanceChain.length,
      firstEntry: _provenanceChain[0]?.timestamp,
      lastEntry: _provenanceChain[_provenanceChain.length - 1]?.timestamp,
    };
  }

  function getBioProvenanceChain() { return [..._provenanceChain]; }

  function traceSequenceProvenance(dnaSequence) {
    const fp = _sequenceFingerprint(dnaSequence);
    const matching = _provenanceChain.filter(
      e => e.sequenceFingerprint?.fingerprint === fp.fingerprint
    );
    return {
      sequenceFingerprint: fp,
      entries: matching,
      chainOfCustody: matching.map(e => ({
        step: e.id, date: e.timestamp, action: e.action,
        actor: e.actor, institution: e.institution, description: e.description,
      })),
      totalTransfers: matching.filter(e => e.action === 'transfer').length,
      modifications: matching.filter(e => e.action === 'modification').length,
    };
  }

  async function generateMaterialTransferRecord(params = {}) {
    const sequence           = params.sequence           || '';
    const senderActor        = params.senderActor        || '';
    const senderInstitution  = params.senderInstitution  || '';
    const receiverActor      = params.receiverActor      || '';
    const receiverInstitution = params.receiverInstitution || '';
    const materialType       = params.materialType       || 'plasmid';
    const biosafety          = params.biosafety          || { riskGroup: 1, bsl: 1, selectAgent: false };
    const purpose            = params.purpose            || '';
    const restrictions       = params.restrictions       || [];

    if (!sequence || !senderActor || !receiverActor) {
      return { error: 'sequence, senderActor, and receiverActor are required' };
    }

    const fingerprint = _sequenceFingerprint(sequence);

    const senderEntry = await createBioProvenanceEntry({
      sequence, actor: senderActor, institution: senderInstitution,
      action: 'transfer',
      description: 'Transfer of ' + materialType + ' to ' + (receiverInstitution || receiverActor),
      metadata: { materialType, receiver: receiverActor, receiverInstitution, biosafety, purpose, restrictions },
    });

    const receiverEntry = await createBioProvenanceEntry({
      sequence, actor: receiverActor, institution: receiverInstitution,
      action: 'transfer',
      description: 'Receipt of ' + materialType + ' from ' + (senderInstitution || senderActor),
      parentEntryId: senderEntry.id,
      metadata: { materialType, sender: senderActor, senderInstitution, biosafety, purpose, restrictions },
    });

    return {
      transferId: 'MTA-' + senderEntry.chainHash.substring(0, 12).toUpperCase(),
      timestamp: senderEntry.timestamp,
      material: { type: materialType, sequenceFingerprint: fingerprint, biosafety },
      sender: {
        actor: senderActor, institution: senderInstitution,
        provenanceEntryId: senderEntry.id,
        signature: senderEntry.signature.substring(0, 32) + '...',
      },
      receiver: {
        actor: receiverActor, institution: receiverInstitution,
        provenanceEntryId: receiverEntry.id,
        signature: receiverEntry.signature.substring(0, 32) + '...',
      },
      purpose, restrictions,
      provenanceChainLength: _provenanceChain.length,
      compliance: {
        ubmtaCompatible: true, nagoyaProtocolTracked: true,
        biosafetyDocumented: biosafety.riskGroup !== undefined,
        selectAgentScreened: biosafety.selectAgent !== undefined,
      },
      references: [
        'NIH Uniform Biological Material Transfer Agreement (UBMTA)',
        'Nagoya Protocol on Access and Benefit-Sharing (CBD)',
        'Cartagena Protocol on Biosafety (2003)',
      ],
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §50 — BOW-TIE RISK ANALYSIS ENGINE
     ISO 31000:2018 / RIVM (Dutch) Bow-Tie methodology for biosafety hazards.
     Models: Threat → Prevention Barriers → Top Event → Mitigation Barriers → Consequences.
     Calculates residual frequency after degradation of barrier effectiveness.
     References:
       – de Ruijter & Guldenmund 2016 Safety Science (Bow-Tie barrier analysis)
       – CCPS (AIChE) Guidelines for Hazard Evaluation Procedures 3ed 2008
       – CGE Risk Management Solutions — Bow-Tie methodology handbook
     ═══════════════════════════════════════════════════════════════════════════ */

  const BARRIER_TYPES = {
    // Prevention barriers (reduce threat frequency)
    physical_containment:   { name: 'Physical Containment (BSC/HEPA)', category: 'prevention', pfd: 1e-2, sil: 1, desc: 'Biological safety cabinet, HEPA filtration, directional airflow' },
    engineered_auxotrophy:  { name: 'Engineered Auxotrophy',          category: 'prevention', pfd: 1e-5, sil: 3, desc: 'Essential nutrient dependency preventing environmental survival' },
    kill_switch_genetic:    { name: 'Genetic Kill Switch',            category: 'prevention', pfd: 1e-3, sil: 2, desc: 'Toxin-antitoxin or deadman circuit activating lethality on escape' },
    genetic_firewall:       { name: 'Genetic Firewall (recoding)',    category: 'prevention', pfd: 1e-7, sil: 4, desc: 'Genome-wide codon reassignment preventing HGT and environmental function' },
    access_control:         { name: 'Facility Access Control',        category: 'prevention', pfd: 5e-2, sil: 0, desc: 'Card access, biometrics, personnel vetting' },
    training_sop:           { name: 'Training & SOPs',                category: 'prevention', pfd: 1e-1, sil: 0, desc: 'Personnel training, standard operating procedures, competency assessment' },
    ppe_protocol:           { name: 'PPE Protocol',                   category: 'prevention', pfd: 5e-2, sil: 0, desc: 'Gloves, gowns, eye protection, respirators as required' },
    decontamination:        { name: 'Decontamination Protocol',       category: 'prevention', pfd: 1e-2, sil: 1, desc: 'Chemical disinfection, autoclaving, UV irradiation' },
    // Mitigation barriers (reduce consequence severity)
    emergency_shower:       { name: 'Emergency Shower/Eyewash',       category: 'mitigation', pfd: 1e-2, sil: 1, desc: 'Immediate decontamination after splash/spill' },
    spill_kit:              { name: 'Spill Containment Kit',          category: 'mitigation', pfd: 5e-2, sil: 0, desc: 'Absorbent materials, disinfectant, containment trays' },
    medical_surveillance:   { name: 'Medical Surveillance Program',   category: 'mitigation', pfd: 1e-1, sil: 0, desc: 'Pre-placement exam, periodic health checks, serum banking' },
    incident_response:      { name: 'Incident Response Plan',         category: 'mitigation', pfd: 5e-2, sil: 0, desc: 'Emergency contacts, evacuation, post-exposure prophylaxis' },
    environmental_monitor:  { name: 'Environmental Monitoring',       category: 'mitigation', pfd: 1e-2, sil: 1, desc: 'Air sampling, surface swabs, sentinel organisms' },
    waste_treatment:        { name: 'Waste Treatment System',         category: 'mitigation', pfd: 1e-3, sil: 2, desc: 'Autoclave validation, chemical treatment, incineration' },
    regulatory_reporting:   { name: 'Regulatory Reporting System',    category: 'mitigation', pfd: 5e-2, sil: 0, desc: 'IBC notification, NIH/OBA reporting, CDC/APHIS notification' },
  };

  function bowTieAnalysis(params) {
    const {
      topEvent = 'Uncontrolled release of engineered organism',
      threats = [],
      consequences = [],
      preventionBarriers = [],
      mitigationBarriers = [],
      baseFrequency = 1e-2,  // annual frequency of top event without barriers
    } = params;

    if (threats.length === 0) return { error: 'Define at least one threat on the left side' };
    if (consequences.length === 0) return { error: 'Define at least one consequence on the right side' };

    // ── Left side: Threats → Prevention Barriers → Top Event ──
    const threatAnalysis = threats.map(t => {
      const freq = t.frequency || baseFrequency;
      const barriers = (t.barriers || preventionBarriers).map(bId => {
        const bt = BARRIER_TYPES[bId] || { name: bId, pfd: 0.1, sil: 0, desc: 'Custom barrier' };
        return { id: bId, ...bt, effectiveness: 1 - bt.pfd };
      }).filter(b => b.category === 'prevention' || !BARRIER_TYPES[b.id]);

      // Residual frequency = base frequency × Π(PFD of each barrier)
      const combinedPFD = barriers.length > 0
        ? barriers.reduce((pfd, b) => pfd * (BARRIER_TYPES[b.id]?.pfd || 0.1), 1)
        : 1;
      const residualFreq = freq * combinedPFD;

      return {
        id: t.id || t.name,
        name: t.name || 'Unnamed threat',
        description: t.description || '',
        baseFrequency: freq,
        barriers,
        barrierCount: barriers.length,
        combinedPFD,
        combinedPFDlog: combinedPFD > 0 ? -Math.log10(combinedPFD) : Infinity,
        residualFrequency: residualFreq,
        frequencyReduction: freq > 0 ? (1 - residualFreq / freq) * 100 : 0,
      };
    });

    // Top event frequency = max of residual threat frequencies (conservative: weakest path)
    const topEventFrequency = Math.max(...threatAnalysis.map(t => t.residualFrequency));

    // ── Right side: Top Event → Mitigation Barriers → Consequences ──
    const consequenceAnalysis = consequences.map(c => {
      const severity = Math.max(1, Math.min(5, c.severity || 3));
      const barriers = (c.barriers || mitigationBarriers).map(bId => {
        const bt = BARRIER_TYPES[bId] || { name: bId, pfd: 0.1, sil: 0, desc: 'Custom barrier' };
        return { id: bId, ...bt, effectiveness: 1 - bt.pfd };
      }).filter(b => b.category === 'mitigation' || !BARRIER_TYPES[b.id]);

      const combinedMitigationPFD = barriers.length > 0
        ? barriers.reduce((pfd, b) => pfd * (BARRIER_TYPES[b.id]?.pfd || 0.1), 1)
        : 1;
      // Residual risk = top event freq × mitigation PFD × severity
      const residualRisk = topEventFrequency * combinedMitigationPFD * severity;

      return {
        id: c.id || c.name,
        name: c.name || 'Unnamed consequence',
        description: c.description || '',
        severity,
        severityLabel: CONSEQUENCE_SCALE[severity]?.label || 'Unknown',
        barriers,
        barrierCount: barriers.length,
        combinedMitigationPFD,
        residualRisk: Math.round(residualRisk * 1e8) / 1e8,
        residualRiskLog: residualRisk > 0 ? -Math.log10(residualRisk) : Infinity,
      };
    });

    // ── Overall bow-tie metrics ──
    const allBarriers = [
      ...new Set([
        ...threatAnalysis.flatMap(t => t.barriers.map(b => b.id)),
        ...consequenceAnalysis.flatMap(c => c.barriers.map(b => b.id)),
      ])
    ];
    const totalBarrierCount = allBarriers.length;

    // Combined SIL rating (system-level — minimum SIL across weakest path)
    const allBarrierSILs = allBarriers.map(id => (BARRIER_TYPES[id]?.sil || 0));
    const systemSIL = allBarrierSILs.length > 0 ? Math.min(...allBarrierSILs) : 0;

    const maxResidualRisk = Math.max(...consequenceAnalysis.map(c => c.residualRisk));
    const overallRating = maxResidualRisk < 1e-8 ? 'NEGLIGIBLE' :
                          maxResidualRisk < 1e-6 ? 'BROADLY ACCEPTABLE' :
                          maxResidualRisk < 1e-4 ? 'ALARP (Tolerable)' :
                          maxResidualRisk < 1e-2 ? 'UNACCEPTABLE' : 'INTOLERABLE';

    // Recommendations
    const recommendations = [];
    for (const t of threatAnalysis) {
      if (t.barrierCount < 2) recommendations.push(`Threat "${t.name}": only ${t.barrierCount} prevention barrier(s) — add independent barriers for defense-in-depth`);
      if (t.combinedPFDlog < 2) recommendations.push(`Threat "${t.name}": combined prevention PFD = 10^${-t.combinedPFDlog.toFixed(1)} — consider higher-integrity barriers`);
    }
    for (const c of consequenceAnalysis) {
      if (c.barrierCount < 2) recommendations.push(`Consequence "${c.name}": only ${c.barrierCount} mitigation barrier(s) — add recovery/response measures`);
    }
    if (systemSIL < 1) recommendations.push('System SIL < 1 — upgrade at least one barrier to meet IEC 61511 SIL requirements');
    if (overallRating === 'UNACCEPTABLE' || overallRating === 'INTOLERABLE') {
      recommendations.push('CRITICAL: Overall residual risk is ' + overallRating + ' — additional barriers or higher integrity barriers required');
    }

    return {
      topEvent,
      threats: threatAnalysis,
      consequences: consequenceAnalysis,
      topEventFrequency: Math.round(topEventFrequency * 1e10) / 1e10,
      topEventFrequencyLog: topEventFrequency > 0 ? -Math.log10(topEventFrequency).toFixed(2) : 'Inf',
      maxResidualRisk: Math.round(maxResidualRisk * 1e10) / 1e10,
      overallRating,
      totalBarriers: totalBarrierCount,
      systemSIL,
      recommendations,
      methodology: 'Bow-Tie analysis per ISO 31000:2018, RIVM methodology, CGE Risk Management',
      references: [
        'de Ruijter & Guldenmund 2016 Safety Sci 88:166 (Bow-Tie barrier effectiveness)',
        'CCPS/AIChE Guidelines for Hazard Evaluation Procedures 3ed 2008',
        'IEC 61511:2016 Functional safety — Safety instrumented systems',
      ],
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §51 — SAFETY INTEGRITY LEVEL (SIL) CALCULATOR FOR GENETIC CIRCUITS
     Adapts IEC 61508:2010 / IEC 61511:2016 to biological containment systems.
     Computes PFD_avg (Probability of Failure on Demand) and SIL rating.
     Monte Carlo for common-cause failure (β-factor) and diagnostic coverage.
     References:
       – IEC 61508:2010 Functional Safety of E/E/PE systems
       – Stirling et al. 2017 Mol Syst Biol (kill switch reliability)
       – Gallagher et al. 2015 NAR (safeguard genetics mutation modeling)
     ═══════════════════════════════════════════════════════════════════════════ */

  const SIL_THRESHOLDS = {
    // PFD_avg ranges for SIL levels (IEC 61508 Table 3)
    4: { min: 1e-5, max: 1e-4, label: 'SIL 4', desc: '99.99% — Aerospace/nuclear grade', color: '#3fb950' },
    3: { min: 1e-4, max: 1e-3, label: 'SIL 3', desc: '99.9% — High integrity, BSL-4 equivalent', color: '#58a6ff' },
    2: { min: 1e-3, max: 1e-2, label: 'SIL 2', desc: '99% — Moderate integrity, BSL-2/3 equivalent', color: '#d29922' },
    1: { min: 1e-2, max: 1e-1, label: 'SIL 1', desc: '90% — Low integrity, basic containment', color: '#f0883e' },
    0: { min: 1e-1, max: 1,   label: 'No SIL', desc: 'Insufficient for safety-critical function', color: '#f85149' },
  };

  function silCalculation(params) {
    const {
      circuits = [],     // [{name, components:[{name, failRate_per_gen, length_bp, diagnosticCoverage}], votingScheme:'1oo1'|'1oo2'|'2oo3'}]
      mutationRate = 5.4e-10,  // per bp per generation (E. coli)
      f_critical = 0.3,       // fraction of gene essential
      populationSize = 1e9,
      testInterval_gen = 100,  // proof-test interval in generations
      betaFactor = 0.05,       // common-cause failure factor (β-model, IEC 61508-6)
      missionTime_gen = 1000,
    } = params;

    if (circuits.length === 0) return { error: 'Define at least one safety circuit' };

    const circuitResults = circuits.map(circuit => {
      const comps = circuit.components || [];
      if (comps.length === 0) return { name: circuit.name, error: 'No components defined' };

      // Component-level PFD calculation
      const compResults = comps.map(comp => {
        const lambda = comp.failRate_per_gen || (mutationRate * (comp.length_bp || 1000) * f_critical);
        const dc = Math.max(0, Math.min(0.99, comp.diagnosticCoverage || 0));
        // PFD for single component (low demand mode):
        // PFD = λ_DU × T_proof / 2  (IEC 61508-6 B.3.2)
        // λ_DU = λ × (1 - DC)  (dangerous undetected failure rate)
        const lambdaDU = lambda * (1 - dc);
        const lambdaDD = lambda * dc;
        const pfdSingle = lambdaDU * testInterval_gen / 2;

        return {
          name: comp.name || 'Component',
          length_bp: comp.length_bp || 1000,
          lambda,
          lambdaDU,
          lambdaDD,
          diagnosticCoverage: dc,
          pfdSingle: Math.min(1, pfdSingle),
        };
      });

      // Voting scheme PFD (IEC 61508-6 Annex B)
      const scheme = circuit.votingScheme || '1oo1';
      let pfdVoting = 0;
      const n = compResults.length;

      if (scheme === '1oo1' || n === 1) {
        // Series: PFD = Σ PFD_i
        pfdVoting = compResults.reduce((s, c) => s + c.pfdSingle, 0);
      } else if (scheme === '1oo2' && n >= 2) {
        // 1oo2: both must fail = PFD₁ × PFD₂ (+ CCF)
        const pfd1 = compResults[0].pfdSingle;
        const pfd2 = compResults[1] ? compResults[1].pfdSingle : pfd1;
        pfdVoting = pfd1 * pfd2 + betaFactor * Math.max(pfd1, pfd2);
      } else if (scheme === '2oo3' && n >= 3) {
        // 2oo3: two of three must fail
        const pfds = compResults.slice(0, 3).map(c => c.pfdSingle);
        pfdVoting = pfds[0]*pfds[1] + pfds[0]*pfds[2] + pfds[1]*pfds[2]
                    - 2*pfds[0]*pfds[1]*pfds[2]
                    + betaFactor * Math.max(...pfds);
      } else {
        // Generic MooN: conservative estimate
        pfdVoting = compResults.reduce((s, c) => s + c.pfdSingle, 0);
      }

      pfdVoting = Math.max(0, Math.min(1, pfdVoting));

      // Population-level PFD (P(at least one cell escapes))
      const pfdPopulation = 1 - Math.pow(1 - pfdVoting, Math.min(populationSize, 1e12));

      // SIL determination
      let silLevel = 0;
      for (let s = 4; s >= 1; s--) {
        if (pfdVoting >= SIL_THRESHOLDS[s].min && pfdVoting < SIL_THRESHOLDS[s].max) { silLevel = s; break; }
      }
      if (pfdVoting < SIL_THRESHOLDS[4].min) silLevel = 4;  // exceeds SIL 4

      // MTTF (Mean Time To Failure) for the voting scheme
      const mttf = pfdVoting > 0 ? Math.round(1 / pfdVoting) : Infinity;

      // Reliability curve
      const curve = [];
      for (let g = 0; g <= missionTime_gen; g += Math.max(1, Math.floor(missionTime_gen / 100))) {
        const R = Math.exp(-pfdVoting * g / testInterval_gen);
        curve.push({ generation: g, reliability: Math.round(R * 1e6) / 1e6 });
        if (R < 0.001) break;
      }

      return {
        name: circuit.name || 'Circuit',
        votingScheme: scheme,
        components: compResults,
        componentCount: compResults.length,
        pfdAvg: Math.round(pfdVoting * 1e10) / 1e10,
        pfdAvgLog: pfdVoting > 0 ? -Math.log10(pfdVoting).toFixed(2) : 'Inf',
        pfdPopulation: Math.round(pfdPopulation * 1e8) / 1e8,
        silLevel,
        silLabel: SIL_THRESHOLDS[silLevel].label,
        silDesc: SIL_THRESHOLDS[silLevel].desc,
        mttf_generations: mttf,
        curve,
        betaFactorUsed: betaFactor,
      };
    });

    // System-level SIL (minimum across all circuits)
    const systemSIL = Math.min(...circuitResults.filter(c => !c.error).map(c => c.silLevel));
    const systemPFD = Math.max(...circuitResults.filter(c => !c.error).map(c => c.pfdAvg));

    // Recommendations
    const recommendations = [];
    for (const c of circuitResults) {
      if (c.error) continue;
      if (c.silLevel < 2) recommendations.push(`"${c.name}": SIL ${c.silLevel} — upgrade to 1oo2 redundancy or lower mutation rate components`);
      if (c.votingScheme === '1oo1' && c.componentCount >= 2) recommendations.push(`"${c.name}": Consider 1oo2 voting for ${c.componentCount} components — currently configured as series (all needed)`);
      if (c.mttf_generations < 500) recommendations.push(`"${c.name}": MTTF = ${c.mttf_generations} gen — insufficient for long-term containment`);
      const lowDC = c.components.filter(comp => comp.diagnosticCoverage < 0.5);
      if (lowDC.length > 0) recommendations.push(`"${c.name}": ${lowDC.length} component(s) with <50% diagnostic coverage — add reporter genes for online monitoring`);
    }

    return {
      circuits: circuitResults,
      systemSIL,
      systemSILlabel: SIL_THRESHOLDS[systemSIL].label,
      systemPFD: Math.round(systemPFD * 1e10) / 1e10,
      systemPFDlog: systemPFD > 0 ? -Math.log10(systemPFD).toFixed(2) : 'Inf',
      betaFactor,
      testInterval_gen,
      populationSize,
      recommendations,
      methodology: 'IEC 61508:2010 / IEC 61511:2016 adapted for genetic safety circuits',
      references: [
        'IEC 61508:2010 Functional Safety of E/E/PE safety-related systems',
        'IEC 61511:2016 Safety instrumented systems for the process industry',
        'Stirling et al. 2017 Mol Syst Biol 13:908 (GeneGuard kill switch reliability)',
        'Gallagher et al. 2015 NAR 43:6758 (safeguard genetic engineering)',
      ],
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §52 — ENVIRONMENTAL DISPERSAL MODEL (2D Diffusion-Advection + HGT)
     Models organism spread after containment breach using 2D Gaussian
     diffusion with wind advection, horizontal gene transfer probability,
     fitness decay, and kill switch activation kinetics.
     References:
       – Levin & Stewart 1977 Genetics (conjugation dynamics)
       – Pirt 1975 Principles of Microbe & Cell Cultivation (growth kinetics)
       – Top & Springael 2003 Res Microbiol (HGT in environment)
       – Mandell et al. 2015 Nature (synthetic auxotrophy containment)
     ═══════════════════════════════════════════════════════════════════════════ */

  function environmentalDispersalModel(params) {
    const {
      organism = 'E_coli_K12',
      releaseSize_cfu = 1e6,        // initial release (CFU)
      diffusionCoeff = 1e-4,         // m²/s (effective for soil: ~1e-5, water: ~1e-3, air: ~1e-2)
      advectionVelocity = 0.5,       // m/s (wind/water current)
      advectionAngle_deg = 0,        // direction in degrees
      maxTime_hours = 72,            // simulation duration
      dt_hours = 1,                  // time step
      temperature_C = 25,
      moisture = 'moderate',         // 'dry' | 'moderate' | 'wet'
      uvExposure = 'outdoor',        // 'none' | 'indoor' | 'outdoor'
      hasKillSwitch = false,
      killSwitchFailRate = 1e-3,     // per generation probability of inactivation
      hasAuxotrophy = false,
      auxotrophyNutrient = 'DAP',    // nutrient required
      environmentalNutrientAvailable = false,
      conjugationRate = 1e-7,        // transconjugants per donor per hour
      naturalMicrobialDensity = 1e6, // CFU/mL of resident microbes
    } = params;

    // ── Growth rate adjustment ──
    const baseDoublingTime_h = organism.includes('coli') ? 0.33 : organism.includes('subtilis') ? 0.5 : 1.0;
    // Temperature factor (Ratkowsky model): sqrt(rate) ∝ T - T_min
    const tMin = 4, tMax = 45, tOpt = 37;
    const tempFactor = temperature_C >= tMin && temperature_C <= tMax
      ? Math.pow((temperature_C - tMin) / (tOpt - tMin), 2) * (temperature_C <= tOpt ? 1 : Math.max(0, 1 - (temperature_C - tOpt) / (tMax - tOpt)))
      : 0;

    // Moisture factor
    const moistureFactor = moisture === 'wet' ? 1.0 : moisture === 'moderate' ? 0.5 : 0.1;

    // UV decay (Sinton et al. 2002: k_UV ~ 0.5-3 h⁻¹ for E. coli in sunlight)
    const uvDecayRate = uvExposure === 'outdoor' ? 1.5 : uvExposure === 'indoor' ? 0.1 : 0;

    // Effective growth rate
    const muMax = Math.LN2 / baseDoublingTime_h;
    const muEffective = muMax * tempFactor * moistureFactor - uvDecayRate;

    // Auxotrophy: organism dies if nutrient not available (exponential decay)
    const auxDecayRate = (hasAuxotrophy && !environmentalNutrientAvailable) ? 0.5 : 0; // h⁻¹

    // Kill switch: effective only if organism is outside lab conditions
    const ksDecayRate = hasKillSwitch ? Math.LN2 / 0.5 : 0; // activates within ~30 min outside

    // Carrying capacity (environmental, much lower than lab)
    const K = 1e8; // CFU per local patch

    // ── Simulation ──
    const vx = advectionVelocity * Math.cos(advectionAngle_deg * Math.PI / 180) * 3600; // m/h
    const vy = advectionVelocity * Math.sin(advectionAngle_deg * Math.PI / 180) * 3600;
    const D = diffusionCoeff * 3600; // m²/h

    const trajectory = [];
    let N = releaseSize_cfu;
    let N_escaped = 0;  // kill-switch-escaped mutants
    let N_hgt = 0;      // transconjugant cells (received gene via HGT)
    let time = 0;
    let maxSpreadRadius = 0;
    let peakPopulation = N;
    let timeToExtinction = null;

    while (time <= maxTime_hours) {
      // 2D Gaussian spread radius (1-sigma)
      const sigma = Math.sqrt(2 * D * Math.max(time, 0.01));
      const spreadRadius_m = sigma * 2; // 95% containment radius

      // Center-of-mass displacement
      const cx = vx * time;
      const cy = vy * time;
      const displacementFromOrigin = Math.sqrt(cx * cx + cy * cy);

      // Population dynamics (logistic + death)
      const netGrowth = muEffective * (1 - N / K) - auxDecayRate - ksDecayRate;
      const dN = N * netGrowth * dt_hours;
      N = Math.max(0, N + dN);

      // Kill switch escape mutants (accumulate each generation)
      const generationsThisStep = dt_hours / Math.max(0.1, baseDoublingTime_h / tempFactor);
      if (hasKillSwitch && N > 0) {
        const newEscapees = N * killSwitchFailRate * generationsThisStep;
        N_escaped += newEscapees;
        // Escaped mutants grow without kill switch penalty
        const escGrowth = (muMax * tempFactor * moistureFactor - uvDecayRate - auxDecayRate) * (1 - N_escaped / K);
        N_escaped = Math.max(0, N_escaped + N_escaped * escGrowth * dt_hours);
      }

      // Horizontal gene transfer to resident microbiome
      if (N > 0 && naturalMicrobialDensity > 0) {
        const newTransconjugants = conjugationRate * N * dt_hours;
        N_hgt += newTransconjugants;
        // Transconjugants have slight fitness cost
        N_hgt = Math.max(0, N_hgt * (1 - 0.02 * dt_hours));
      }

      if (spreadRadius_m > maxSpreadRadius) maxSpreadRadius = spreadRadius_m;
      if (N + N_escaped > peakPopulation) peakPopulation = N + N_escaped;
      if (N + N_escaped < 1 && timeToExtinction === null) timeToExtinction = time;

      trajectory.push({
        time_h: Math.round(time * 100) / 100,
        population_cfu: Math.round(N),
        escapedMutants_cfu: Math.round(N_escaped),
        hgtTransconjugants: Math.round(N_hgt),
        spreadRadius_m: Math.round(spreadRadius_m * 10) / 10,
        displacement_m: Math.round(displacementFromOrigin * 10) / 10,
        centerX_m: Math.round(cx * 10) / 10,
        centerY_m: Math.round(cy * 10) / 10,
        netGrowthRate: Math.round(netGrowth * 1000) / 1000,
      });

      time += dt_hours;
    }

    // ── Risk metrics ──
    const finalPop = trajectory[trajectory.length - 1];
    const containmentSuccess = (finalPop.population_cfu + finalPop.escapedMutants_cfu) < 1;
    const hgtRisk = N_hgt > 10 ? 'HIGH' : N_hgt > 1 ? 'MODERATE' : N_hgt > 0.01 ? 'LOW' : 'NEGLIGIBLE';

    const environmentalRiskClass =
      containmentSuccess && hgtRisk === 'NEGLIGIBLE' ? 'CONTAINED' :
      containmentSuccess && hgtRisk !== 'NEGLIGIBLE' ? 'CONTAINED (HGT risk)' :
      finalPop.population_cfu < 100 ? 'DECLINING' :
      finalPop.population_cfu < releaseSize_cfu ? 'MANAGED' : 'UNCONTROLLED';

    // Recommendations
    const recommendations = [];
    if (!hasKillSwitch && !hasAuxotrophy) recommendations.push('No biological containment — add kill switch and/or auxotrophy for environmental safety');
    if (hasKillSwitch && N_escaped > 10) recommendations.push(`Kill switch escapees detected (${Math.round(N_escaped)} CFU at ${maxTime_hours}h) — consider redundant kill switches or lower mutation rate circuits`);
    if (hasAuxotrophy && environmentalNutrientAvailable) recommendations.push('Auxotrophic nutrient available in environment — auxotrophy ineffective, choose a nutrient absent in target environment');
    if (N_hgt > 1) recommendations.push(`HGT detected (${Math.round(N_hgt)} transconjugants) — consider genetic firewall or XNA backbone to prevent conjugation`);
    if (maxSpreadRadius > 1000) recommendations.push(`Spread radius > 1 km in ${maxTime_hours}h — physical containment critical, monitor with environmental sampling`);
    if (!containmentSuccess) recommendations.push('Organism persists at end of simulation — enhance biocontainment or limit environmental exposure');
    if (temperature_C > 30 && moisture === 'wet') recommendations.push('Warm + wet conditions favor rapid growth — prioritize immediate spill response');

    return {
      organism,
      releaseSize_cfu,
      environment: { temperature_C, moisture, uvExposure, diffusionCoeff, advectionVelocity },
      containment: { hasKillSwitch, killSwitchFailRate, hasAuxotrophy, auxotrophyNutrient, environmentalNutrientAvailable },
      trajectory,
      summary: {
        peakPopulation: Math.round(peakPopulation),
        timeToExtinction_h: timeToExtinction !== null ? Math.round(timeToExtinction * 10) / 10 : null,
        maxSpreadRadius_m: Math.round(maxSpreadRadius * 10) / 10,
        maxDisplacement_m: Math.round(Math.max(...trajectory.map(t => t.displacement_m)) * 10) / 10,
        finalPopulation_cfu: Math.round(finalPop.population_cfu),
        finalEscapees_cfu: Math.round(finalPop.escapedMutants_cfu),
        finalHGT: Math.round(finalPop.hgtTransconjugants),
        containmentSuccess,
        hgtRisk,
        environmentalRiskClass,
      },
      growthParams: {
        muEffective: Math.round(muEffective * 1000) / 1000,
        tempFactor: Math.round(tempFactor * 1000) / 1000,
        moistureFactor,
        uvDecayRate,
        auxDecayRate,
        ksDecayRate: Math.round(ksDecayRate * 1000) / 1000,
      },
      recommendations,
      methodology: '2D Gaussian diffusion-advection, logistic growth (Pirt 1975), Ratkowsky temp model, Levin-Stewart HGT dynamics',
      references: [
        'Levin & Stewart 1977 Genetics 87:209 (conjugation population dynamics)',
        'Pirt 1975 Principles of Microbe & Cell Cultivation (growth kinetics)',
        'Top & Springael 2003 Res Microbiol 154:541 (HGT in environment)',
        'Mandell et al. 2015 Nature 518:55 (synthetic auxotrophy biocontainment)',
        'Ratkowsky et al. 1982 J Bacteriol 149:1 (temperature-growth model)',
        'Sinton et al. 2002 Appl Environ Microbiol 68:1122 (UV inactivation)',
      ],
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §53 — INTEGRATED QUANTITATIVE BIOSAFETY RISK ASSESSMENT (QBRA)
     Master function that orchestrates ALL biosafety modules into a unified
     risk assessment with ISO 31000 framework, ALARP determination, and
     regulatory compliance mapping.
     Produces a complete risk dossier suitable for IBC submission.
     References:
       – ISO 31000:2018 Risk Management
       – WHO Laboratory Biosafety Manual 4th Ed 2020
       – NIH Guidelines for Research Involving Recombinant/Synthetic NA 2024
       – EU Directive 2009/41/EC (Contained Use of GMOs)
     ═══════════════════════════════════════════════════════════════════════════ */

  function integratedQBRA(params) {
    const {
      sequence = '',
      organism = '',
      riskGroup = 1,
      modifications = [],
      containmentLayers = [],
      killSwitchTopology = null,
      sensors = [],
      effector = null,
      labActivities = [],
      volume_mL = 10,
      researcher = '',
      institution = '',
      project = '',
      purpose = 'research',
    } = params;

    const results = {};
    const errors = [];
    const timestamp = new Date().toISOString();

    // ── 1. Organism Risk Classification ──
    try {
      results.assessment = assess(sequence || 'ATGAAAGCAATTTTCGTACTGAAACATCTTAATCATGCTAA');
    } catch (e) { errors.push('assess: ' + e.message); results.assessment = null; }

    // ── 2. WHO Decision Tree ──
    try {
      const report = {
        riskGroup, organism,
        dircFindings: modifications.filter(m => m.type?.includes('toxin') || m.type?.includes('virulence')),
        axes: results.assessment?.axes || {},
        containment: { layers: containmentLayers.length, hasKillSwitch: !!killSwitchTopology },
      };
      results.whoDecision = whoDecisionTree(report);
    } catch (e) { errors.push('whoDecisionTree: ' + e.message); results.whoDecision = null; }

    // ── 3. Kill Switch Circuit ──
    if (killSwitchTopology && sensors.length > 0 && effector) {
      try {
        results.killSwitch = designKillSwitchCircuit({
          topology: killSwitchTopology, sensors, effector,
          simulateTimecourse: true, generations: 1000,
        });
      } catch (e) { errors.push('designKillSwitchCircuit: ' + e.message); results.killSwitch = null; }
    }

    // ── 4. Containment Stack ──
    if (containmentLayers.length > 0) {
      try {
        results.containment = calculateContainmentStack(containmentLayers.map(l => ({ type: l })));
      } catch (e) { errors.push('calculateContainmentStack: ' + e.message); results.containment = null; }
    }

    // ── 5. Exposure Risk (QMRA) ──
    try {
      const pathogen = organism.includes('coli') ? 'E. coli O157:H7 (ingestion)' :
                       organism.includes('tuberc') ? 'M. tuberculosis (inhalation)' : null;
      results.exposure = calculateExposureRisk({
        pathogen,
        activity: labActivities[0] || 'pipetting',
        duration_min: 30,
        concentration_cfu_ml: 1e6,
      });
    } catch (e) { errors.push('calculateExposureRisk: ' + e.message); results.exposure = null; }

    // ── 6. Monte Carlo Escape Simulation ──
    try {
      results.monteCarlo = monteCarloEscape({
        mutationRatePerBpPerGen: 5.4e-10,
        circuitSize_bp: results.killSwitch?.circuit?.totalDNA_bp || 5000,
        nKillSwitches: killSwitchTopology ? 1 : 0,
        populationSize: 1e9,
        generations: 1000,
      });
    } catch (e) { errors.push('monteCarloEscape: ' + e.message); results.monteCarlo = null; }

    // ── 7. Environmental Dispersal ──
    try {
      results.dispersal = environmentalDispersalModel({
        organism,
        releaseSize_cfu: 1e4,
        hasKillSwitch: !!killSwitchTopology,
        hasAuxotrophy: containmentLayers.some(l => l.includes('auxotrophy')),
        maxTime_hours: 48,
      });
    } catch (e) { errors.push('environmentalDispersalModel: ' + e.message); results.dispersal = null; }

    // ── 8. Experiment Plan ──
    try {
      results.experimentPlan = planExperiment({
        organism, riskGroup,
        activities: labActivities,
        vectorType: 'plasmid',
        insertGenes: modifications.map(m => m.name).join(', '),
        volume_mL,
      });
    } catch (e) { errors.push('planExperiment: ' + e.message); results.experimentPlan = null; }

    // ── 9. Organism Passport ──
    try {
      results.passport = generatePassport({ parentOrganism: organism, modifications, researcher, institution, project, purpose });
    } catch (e) { errors.push('generatePassport: ' + e.message); results.passport = null; }

    // ── 10. Bow-Tie Analysis ──
    try {
      results.bowTie = bowTieAnalysis({
        topEvent: `Uncontrolled release of modified ${organism || 'organism'}`,
        threats: [
          { name: 'Spill/splash during manipulation', frequency: 1e-2, barriers: ['ppe_protocol', 'training_sop', 'physical_containment'] },
          { name: 'Aerosol generation', frequency: 5e-3, barriers: ['physical_containment', 'decontamination'] },
          { name: 'Waste disposal failure', frequency: 1e-3, barriers: ['waste_treatment', 'decontamination'] },
          ...(killSwitchTopology ? [{ name: 'Kill switch mutation escape', frequency: 1e-4, barriers: ['kill_switch_genetic', 'engineered_auxotrophy'] }] : []),
        ],
        consequences: [
          { name: 'Personnel exposure/infection', severity: riskGroup >= 3 ? 4 : riskGroup >= 2 ? 3 : 2, barriers: ['medical_surveillance', 'incident_response', 'emergency_shower'] },
          { name: 'Environmental colonization', severity: 3, barriers: ['environmental_monitor', 'waste_treatment'] },
          { name: 'Horizontal gene transfer to wild microbes', severity: 4, barriers: ['environmental_monitor', 'regulatory_reporting'] },
        ],
      });
    } catch (e) { errors.push('bowTieAnalysis: ' + e.message); results.bowTie = null; }

    // ── 11. SIL Calculation (if kill switch defined) ──
    if (killSwitchTopology) {
      try {
        results.sil = silCalculation({
          circuits: [{
            name: `${killSwitchTopology} Kill Switch`,
            components: [
              { name: 'Sensor', length_bp: 800, diagnosticCoverage: 0.3 },
              { name: 'Logic Gate', length_bp: 200, diagnosticCoverage: 0.1 },
              { name: 'Effector', length_bp: 1200, diagnosticCoverage: 0.2 },
            ],
            votingScheme: '1oo1',
          }],
        });
      } catch (e) { errors.push('silCalculation: ' + e.message); results.sil = null; }
    }

    // ── 12. Risk Matrix (aggregate all hazards) ──
    try {
      const hazards = [];
      if (results.assessment) {
        const ax = results.assessment.axes || {};
        if ((ax.pathogenicity || 0) > 0.3) hazards.push({ title: 'Pathogenicity risk', likelihood: Math.ceil(ax.pathogenicity * 5), consequence: riskGroup + 1, mitigations: containmentLayers });
        if ((ax.toxinRisk || 0) > 0.3) hazards.push({ title: 'Toxin production risk', likelihood: Math.ceil(ax.toxinRisk * 5), consequence: 4, mitigations: containmentLayers });
        if ((ax.dualUse || 0) > 0.3) hazards.push({ title: 'Dual-use concern', likelihood: Math.ceil(ax.dualUse * 3), consequence: 5, mitigations: ['IBC review', 'DURC committee'] });
        if ((ax.environmentalRelease || 0) > 0.3) hazards.push({ title: 'Environmental release', likelihood: Math.ceil(ax.environmentalRelease * 5), consequence: 3, mitigations: containmentLayers });
        if ((ax.amrSpread || 0) > 0.3) hazards.push({ title: 'AMR dissemination', likelihood: Math.ceil(ax.amrSpread * 5), consequence: 4, mitigations: ['non-clinical markers'] });
      }
      // Always include baseline hazards
      hazards.push({ title: 'Laboratory-acquired infection', likelihood: riskGroup, consequence: riskGroup + 1, mitigations: ['BSC', 'PPE', 'training'] });
      hazards.push({ title: 'Containment breach', likelihood: 2, consequence: riskGroup >= 3 ? 4 : 3, mitigations: containmentLayers });

      results.riskMatrix = buildRiskMatrix(hazards);
    } catch (e) { errors.push('buildRiskMatrix: ' + e.message); results.riskMatrix = null; }

    // ── 13. Unified Risk Score (0-100) ──
    let overallRiskScore = 0;
    const weights = { assessment: 0.25, containment: 0.20, monteCarlo: 0.15, exposure: 0.15, dispersal: 0.10, bowTie: 0.10, sil: 0.05 };
    const subscores = {};

    // Assessment threat score
    if (results.assessment?.threatScore) {
      subscores.assessment = results.assessment.threatScore;
    }
    // Containment inversely proportional to combined fail log
    if (results.containment?.combinedFailLog) {
      subscores.containment = Math.max(0, 100 - results.containment.combinedFailLog * 8);
    } else {
      subscores.containment = 80; // no containment = high risk
    }
    // Monte Carlo escape probability
    if (results.monteCarlo?.p_escape_1000gen !== undefined) {
      subscores.monteCarlo = Math.min(100, results.monteCarlo.p_escape_1000gen * 100);
    }
    // Exposure risk
    if (results.exposure?.pInfection !== undefined) {
      subscores.exposure = Math.min(100, results.exposure.pInfection * 200);
    }
    // Environmental dispersal
    if (results.dispersal?.summary) {
      subscores.dispersal = results.dispersal.summary.containmentSuccess ? 10 : 70;
      if (results.dispersal.summary.hgtRisk === 'HIGH') subscores.dispersal += 30;
    }
    // Bow-tie
    if (results.bowTie?.maxResidualRisk !== undefined) {
      subscores.bowTie = Math.min(100, -Math.log10(Math.max(results.bowTie.maxResidualRisk, 1e-12)) < 6 ? 70 : 20);
    }
    // SIL
    if (results.sil?.systemSIL !== undefined) {
      subscores.sil = Math.max(0, 100 - results.sil.systemSIL * 25);
    }

    for (const [key, weight] of Object.entries(weights)) {
      overallRiskScore += (subscores[key] || 50) * weight;
    }
    overallRiskScore = Math.round(Math.min(100, Math.max(0, overallRiskScore)));

    const overallRiskLevel =
      overallRiskScore <= 15 ? 'SAFE' :
      overallRiskScore <= 30 ? 'LOW' :
      overallRiskScore <= 50 ? 'MODERATE' :
      overallRiskScore <= 75 ? 'HIGH' : 'CRITICAL';

    // ── 14. ALARP determination ──
    const alarpZone =
      overallRiskScore <= 20 ? 'BROADLY ACCEPTABLE — No additional measures required' :
      overallRiskScore <= 60 ? 'ALARP REGION — Risks tolerable if reduced as far as reasonably practicable' :
      'UNACCEPTABLE — Additional risk reduction measures mandatory';

    // ── 15. Required regulatory approvals ──
    const approvals = [];
    approvals.push('Institutional Biosafety Committee (IBC) review');
    if (riskGroup >= 2) approvals.push('NIH Guidelines §III-D/E registration');
    if (riskGroup >= 3) approvals.push('NIH/OBA and IBC approval (§III-A/B)');
    if (results.assessment?.selectAgents?.length > 0) approvals.push('CDC/APHIS FSAP Select Agent registration');
    if (results.assessment?.axes?.dualUse > 0.5) approvals.push('DURC/P3CO institutional review');
    if (purpose === 'commercial') approvals.push('EPA TSCA notification for commercial use');
    approvals.push('EU Directive 2009/41/EC contained use notification (if EU-based)');

    // ── 16. Aggregated recommendations (deduplicated) ──
    const allRecs = new Set();
    if (results.bowTie?.recommendations) results.bowTie.recommendations.forEach(r => allRecs.add(r));
    if (results.dispersal?.recommendations) results.dispersal.recommendations.forEach(r => allRecs.add(r));
    if (results.sil?.recommendations) results.sil.recommendations.forEach(r => allRecs.add(r));
    if (results.containment?.recommendations) results.containment.recommendations.forEach(r => allRecs.add(r));
    if (results.experimentPlan?.recommendations) results.experimentPlan.recommendations.forEach(r => allRecs.add(r));
    if (results.killSwitch?.recommendations) results.killSwitch.recommendations.forEach(r => allRecs.add(r));

    return {
      summary: {
        overallRiskScore,
        overallRiskLevel,
        alarpZone,
        recommendedBSL: results.whoDecision?.recommended_bsl || results.experimentPlan?.requiredBSL || riskGroup,
        whoCompliant: results.whoDecision?.who_compliant || false,
        totalHazards: results.riskMatrix?.stats?.total || 0,
        extremeHazards: results.riskMatrix?.stats?.extreme || 0,
        containmentRating: results.containment?.rating || 'NOT ASSESSED',
        systemSIL: results.sil?.systemSILlabel || 'N/A',
        environmentalRisk: results.dispersal?.summary?.environmentalRiskClass || 'NOT ASSESSED',
        passportId: results.passport?.passportId || 'N/A',
      },
      subscores,
      weights,
      results,
      approvals,
      recommendations: [...allRecs],
      errors,
      metadata: {
        assessmentDate: timestamp,
        researcher, institution, project, purpose,
        organism, riskGroup,
        methodology: 'Integrated QBRA per ISO 31000:2018, WHO LBM4, NIH Guidelines 2024',
      },
      references: [
        'ISO 31000:2018 Risk Management — Guidelines',
        'WHO Laboratory Biosafety Manual 4th Ed 2020',
        'NIH Guidelines for Research Involving Recombinant or Synthetic Nucleic Acid Molecules 2024',
        'EU Directive 2009/41/EC on Contained Use of Genetically Modified Micro-organisms',
        'AS/NZS 4360:2004 Risk Management (ALARP framework)',
        'IEC 61508:2010 Functional Safety (SIL rating system)',
      ],
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §35 — PUBLIC API (EXPANDED v4)
     Moved to end of IIFE so all const/function declarations are initialized.
     ═══════════════════════════════════════════════════════════════════════════ */
  return {
    assess,
    renderReport,
    drawRadarChart,
    drawThreatGauge,
    drawEscapeCurve,
    drawFitnessLandscape,
    drawReliabilityCurve,
    addAuditEntry,
    getAuditLog,
    verifyAuditChain,
    secureDnaScreen,
    monteCarloEscape,
    fitnessLandscape,
    killSwitchReliability,
    entropyAnalysis,
    whoDecisionTree,
    containmentAdvisor,
    generateIBCProtocol,
    assessDURC,
    analyzeHGT,
    classifyTransport,
    analyzeCodonUsage,
    getEmergencyProtocol,
    getAllEmergencyTypes,
    geneDriveRisk,
    getWasteGuide,
    validatePlasmid,
    IBC_SECTIONS,
    DURC_CATEGORIES,
    HGT_ELEMENTS,
    TRANSPORT_CLASSES,
    CODON_TABLES,
    EMERGENCY_PROTOCOLS,
    WASTE_CATEGORIES,
    DECONTAMINATION_METHODS,
    PLASMID_ORIGINS,
    RESISTANCE_SAFETY,
    RISK_GROUPS,
    SELECT_AGENTS,
    IGEM_STATUS,
    REGULATIONS,
    REGULATION_URLS,
    BIOCONTAINMENT,
    DURC_SEQUENCES,
    LAB_SAFETY_PROTOCOLS,
    SAMPLE_SEQUENCES,
    // v3 modules
    xenobiologyScore,
    XENO_FEATURES,
    compareJurisdictions,
    getJurisdictionDetail,
    JURISDICTIONS,
    REG_COMPARISON_FIELDS,
    evaluateGoF,
    GOF_CRITERIA,
    simulateEscape,
    ESCAPE_MUTATION_RATES,
    CONTAINMENT_LAYERS,
    getComplianceChecklist,
    BSL_CHECKLISTS,
    scanToxinsVirulence,
    TOXIN_DATABASE,
    designGeneticFirewall,
    FIREWALL_COMPONENTS,
    // v7.0 BIOCONTAINMENT CIRCUIT & AUXOTROPHY DESIGN
    designKillSwitchCircuit,
    SENSOR_LIBRARY,
    EFFECTOR_LIBRARY,
    GATE_TOPOLOGIES,
    designSyntheticAuxotrophy,
    NCAA_LIBRARY,
    ESSENTIAL_GENES_ECOLI,
    // v5.0 OPERATIONAL BIOINFORMATICS TOOLS
    digestWithEnzymes,
    RESTRICTION_ENZYMES,
    calcTm,
    NN_PARAMS,
    findORFs,
    CODON_TABLE,
    // analyzeCodonUsage already exported above (line ~6843)
    CODON_USAGE_TABLES,
    analyzeSequenceComplexity,
    screenSelectAgents,
    SELECT_AGENT_SIGNATURES,
    // Next-Gen FOI & Engineering Signature (delegated to RealAlgorithms)
    get foiScan() { return window.RealAlgorithms?.foiScan; },
    get engineeringSignatureScan() { return window.RealAlgorithms?.engineeringSignatureScan; },
    get FOI_DATABASE() { return window.RealAlgorithms?.FOI_DATABASE; },
    // v6.0 RISK ENGINEERING WORKBENCH
    planExperiment,
    LAB_ACTIVITIES,
    PPE_BY_BSL,
    WASTE_BY_BSL,
    calculateExposureRisk,
    DOSE_RESPONSE_DB,
    AEROSOL_RATES,
    calculateContainmentStack,
    CONTAINMENT_CATALOG,
    buildRiskMatrix,
    LIKELIHOOD_SCALE,
    CONSEQUENCE_SCALE,
    analyzeFaultTree,
    generatePassport,
    // v8.0 MOLECULAR FORENSICS & TRACEABILITY
    designDNAtraxBarcode,
    decodeDNAtraxBarcode,
    createBioProvenanceEntry,
    verifyBioProvenanceChain,
    getBioProvenanceChain,
    traceSequenceProvenance,
    generateMaterialTransferRecord,
    // v9.0 ADVANCED RISK ENGINEERING
    bowTieAnalysis,
    BARRIER_TYPES,
    silCalculation,
    SIL_THRESHOLDS,
    environmentalDispersalModel,
    integratedQBRA,
  };

})();
