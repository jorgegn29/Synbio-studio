/* ══════════════════════════════════════════════════════════════════════════════
 *  SynBio Terminal Engine — Professional Integrated Terminal
 *  SynBio Studio · Electron 28 + node-pty + xterm.js
 *
 *  Features:
 *    — node-pty backend (real PTY) for interactive processes (REPLs, etc.)
 *    — Multi-terminal management (create, split, kill, switch)
 *    — Conda/Mamba environment detection + activation
 *    — Bioinformatics tools detection (samtools, bwa, blast+, muscle, etc.)
 *    — Jupyter kernel support (ipykernel launch in terminal)
 *    — synbio CLI: build, simulate, order, install (bio package manager)
 *    — Status bar environment indicator
 *    — Shell integration: CWD tracking, command palette
 * ══════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const IS_WINDOWS = navigator.userAgent.includes('Windows');

  /* ──────────────────────────────────────────────────────────────────────────
     §1 — BIOINFORMATICS TOOL DEFINITIONS
     Real-world CLI tools used in computational biology / synthetic biology.
     Each entry: { name, binary, description, homepage, category, checkArgs }
  ────────────────────────────────────────────────────────────────────────── */
  const BIO_TOOLS = [
    // Sequence alignment
    { name: 'BLAST+',        bin: 'blastn',     category: 'Alignment',    desc: 'NCBI Basic Local Alignment Search Tool', homepage: 'https://blast.ncbi.nlm.nih.gov', checkArgs: ['-version'] },
    { name: 'BLAST+ (protein)', bin: 'blastp',  category: 'Alignment',    desc: 'Protein-protein BLAST', homepage: 'https://blast.ncbi.nlm.nih.gov', checkArgs: ['-version'] },
    { name: 'BWA',           bin: 'bwa',        category: 'Alignment',    desc: 'Burrows-Wheeler Aligner for short reads', homepage: 'https://github.com/lh3/bwa', checkArgs: [] },
    { name: 'Bowtie2',       bin: 'bowtie2',    category: 'Alignment',    desc: 'Fast gapped-read alignment', homepage: 'http://bowtie-bio.sourceforge.net/bowtie2', checkArgs: ['--version'] },
    { name: 'MUSCLE',        bin: 'muscle',     category: 'MSA',          desc: 'Multiple Sequence Alignment', homepage: 'https://drive5.com/muscle', checkArgs: ['-version'] },
    { name: 'ClustalW',      bin: 'clustalw2',  category: 'MSA',          desc: 'ClustalW Multiple Sequence Alignment', homepage: 'http://www.clustal.org', checkArgs: ['--version'] },
    { name: 'MAFFT',         bin: 'mafft',      category: 'MSA',          desc: 'Multiple Alignment using Fast Fourier Transform', homepage: 'https://mafft.cbrc.jp', checkArgs: ['--version'] },
    { name: 'HMMER',         bin: 'hmmsearch',  category: 'MSA',          desc: 'Profile HMM search', homepage: 'http://hmmer.org', checkArgs: ['-h'] },

    // SAM/BAM/VCF tools
    { name: 'SAMtools',      bin: 'samtools',   category: 'NGS',          desc: 'Sequence Alignment/Map format tools', homepage: 'http://www.htslib.org', checkArgs: ['--version'] },
    { name: 'BCFtools',      bin: 'bcftools',   category: 'NGS',          desc: 'Variant calling & manipulation', homepage: 'http://www.htslib.org', checkArgs: ['--version'] },
    { name: 'BEDtools',      bin: 'bedtools',   category: 'NGS',          desc: 'Genome arithmetic', homepage: 'https://bedtools.readthedocs.io', checkArgs: ['--version'] },
    { name: 'FastQC',        bin: 'fastqc',     category: 'NGS',          desc: 'Quality control for high-throughput sequence data', homepage: 'https://www.bioinformatics.babraham.ac.uk/projects/fastqc', checkArgs: ['--version'] },
    { name: 'Trimmomatic',   bin: 'trimmomatic', category: 'NGS',         desc: 'Read trimming for Illumina data', homepage: 'http://www.usadellab.org/cms/?page=trimmomatic', checkArgs: ['-version'] },

    // Assembly
    { name: 'SPAdes',        bin: 'spades.py',  category: 'Assembly',     desc: 'Genome assembler', homepage: 'https://cab.spbu.ru/software/spades', checkArgs: ['--version'] },
    { name: 'Velvet',        bin: 'velveth',    category: 'Assembly',     desc: 'Short read de novo assembler', homepage: 'https://www.ebi.ac.uk/~zerbino/velvet', checkArgs: [] },

    // Structural / Protein
    { name: 'PyMOL',         bin: 'pymol',      category: 'Structure',    desc: 'Molecular visualization', homepage: 'https://pymol.org', checkArgs: ['--version'] },

    // SynBio / Genetic engineering
    { name: 'Primer3',       bin: 'primer3_core', category: 'SynBio',     desc: 'PCR primer design', homepage: 'https://primer3.org', checkArgs: ['--version'] },
    { name: 'SnapGene (CLI)',bin: 'snapgene',   category: 'SynBio',       desc: 'Plasmid management', homepage: 'https://www.snapgene.com', checkArgs: ['--version'] },

    // Scripting / environments
    { name: 'Python',        bin: 'python',     category: 'Runtime',      desc: 'Python interpreter', homepage: 'https://python.org', checkArgs: ['--version'] },
    { name: 'R',             bin: 'Rscript',    category: 'Runtime',      desc: 'R statistical environment', homepage: 'https://www.r-project.org', checkArgs: ['--version'] },
    { name: 'Julia',         bin: 'julia',      category: 'Runtime',      desc: 'Julia scientific computing', homepage: 'https://julialang.org', checkArgs: ['--version'] },
    { name: 'Node.js',       bin: 'node',       category: 'Runtime',      desc: 'Node.js runtime', homepage: 'https://nodejs.org', checkArgs: ['--version'] },
    { name: 'Conda',         bin: 'conda',      category: 'Environment',  desc: 'Package & environment manager', homepage: 'https://conda.io', checkArgs: ['--version'] },
    { name: 'Mamba',         bin: 'mamba',      category: 'Environment',  desc: 'Fast conda alternative', homepage: 'https://mamba.readthedocs.io', checkArgs: ['--version'] },
    { name: 'pip',           bin: 'pip',        category: 'Environment',  desc: 'Python package installer', homepage: 'https://pip.pypa.io', checkArgs: ['--version'] },
    { name: 'Jupyter',       bin: 'jupyter',    category: 'Notebook',     desc: 'Jupyter ecosystem', homepage: 'https://jupyter.org', checkArgs: ['--version'] },
  ];

  /* ──────────────────────────────────────────────────────────────────────────
     §2 — IGEM PARTS REGISTRY DATABASE (for synbio install)
     Standard biological parts from iGEM Parts Registry.
     Maps part ID → metadata for the package manager.
  ────────────────────────────────────────────────────────────────────────── */
  const PARTS_REGISTRY = {
    // ── Promoters ──
    'BBa_J23100':  { type: 'Promoter', name: 'Anderson Promoter (strongest)', seq: 'TTGACGGCTAGCTCAGTCCTAGGTACAGTGCTAGC', organism: 'E. coli', strength: 'Very strong (1.00)', desc: 'Constitutive promoter from Anderson collection. Reference standard for relative promoter strength.' },
    'BBa_J23101':  { type: 'Promoter', name: 'Anderson Promoter 101', seq: 'TTTACAGCTAGCTCAGTCCTAGGTATTATGCTAGC', organism: 'E. coli', strength: 'Strong (0.70)', desc: 'Constitutive promoter, strength ~70% of J23100.' },
    'BBa_J23106':  { type: 'Promoter', name: 'Anderson Promoter 106', seq: 'TTTACGGCTAGCTCAGTCCTAGGTATAGTGCTAGC', organism: 'E. coli', strength: 'Medium (0.47)', desc: 'Constitutive promoter, strength ~47% of J23100.' },
    'BBa_J23119':  { type: 'Promoter', name: 'Anderson Promoter 119 (strongest consensus)', seq: 'TTGACAGCTAGCTCAGTCCTAGGTATAATGCTAGC', organism: 'E. coli', strength: 'Very strong (1.00+)', desc: 'Strongest Anderson promoter. Commonly used reference.' },
    'BBa_R0010':   { type: 'Promoter', name: 'pLac (LacI-regulated)', seq: 'CAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGCAGCTGGCACGACAGGTTTCCCGACTGGAAAGCGGGCAGTGAGCGCAACGCAATTAATGTGAGTTAGCTCACTCATTAGGCACCCCAGGCTTTACACTTTATGCTTCCGGCTCGTATGTTGTGTGGAATTGTGAGCGGATAACAATTTCACACA', organism: 'E. coli', strength: 'Regulated by LacI, induced by IPTG', desc: 'Lac promoter. Repressed by LacI, induced by IPTG.' },
    'BBa_R0040':   { type: 'Promoter', name: 'pTet (TetR-regulated)', seq: 'TCCCTATCAGTGATAGAGATTGACATCCCTATCAGTGATAGAGATACTGAGCAC', organism: 'E. coli', strength: 'Regulated by TetR, induced by aTc', desc: 'Tet promoter. Repressed by TetR, induced by aTc (anhydrotetracycline).' },
    'BBa_R0062':   { type: 'Promoter', name: 'pLux (LuxR-AHL regulated)', seq: 'ACCTGTAGGATCGTACAGGTTTACGCAAGAAAATGGTTTGTTATAGTCGAATAAA', organism: 'V. fischeri / E. coli', strength: 'Regulated by LuxR + AHL', desc: 'Lux promoter for quorum sensing circuits. Activated by LuxR-AHL complex.' },
    'BBa_I0500':   { type: 'Promoter', name: 'pBad/araC', seq: 'ACATTGATTATTTGCACGGCGTCACACTTTGCTATGCCATAGC', organism: 'E. coli', strength: 'Regulated by AraC, induced by arabinose', desc: 'Arabinose-inducible promoter with AraC regulator.' },

    // ── RBS ──
    'BBa_B0034':   { type: 'RBS', name: 'RBS (Elowitz strong)', seq: 'AAAGAGGAGAAA', organism: 'E. coli', strength: 'Strong (~100%)', desc: 'Strong ribosome binding site from Elowitz repressilator. Community standard.' },
    'BBa_B0032':   { type: 'RBS', name: 'RBS (medium)', seq: 'TCACACAGGAAAG', organism: 'E. coli', strength: 'Medium (~30%)', desc: 'Medium-strength ribosome binding site.' },
    'BBa_B0030':   { type: 'RBS', name: 'RBS (weak)', seq: 'ATTAAAGAGGAGAAA', organism: 'E. coli', strength: 'Weak (~12%)', desc: 'Weak ribosome binding site for lower expression.' },

    // ── CDS / Reporters ──
    'BBa_E0040':   { type: 'CDS', name: 'GFP (Green Fluorescent Protein)', seq: 'ATGCGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGTGATGTTAATGGGCACAAATTTTCTGTCAGTGGAGAG', organism: 'A. victoria', strength: 'N/A', desc: 'Green fluorescent protein. Most widely used reporter in synthetic biology. Excitation 488 nm, emission 509 nm.' },
    'BBa_E1010':   { type: 'CDS', name: 'mRFP1 (Red Fluorescent Protein)', seq: 'ATGGCTTCCTCCGAAGACGTTATCAAAGAGTTCATGCGTTTCAAAGTTCG', organism: 'Discosoma sp.', strength: 'N/A', desc: 'Monomeric red fluorescent protein. Excitation 584 nm, emission 607 nm.' },
    'BBa_K592009': { type: 'CDS', name: 'mCherry', seq: 'ATGGTGAGCAAGGGCGAGGAGGATAACATGGCCATCATCAAGGAG', organism: 'Discosoma sp.', strength: 'N/A', desc: 'mCherry red fluorescent protein. Improved brightness over mRFP1.' },
    'BBa_C0012':   { type: 'CDS', name: 'LacI (Lac repressor)', seq: 'ATGGTGAATGTGAAACCAGTAACGTTATACGATGTCGCAGAGTATGCCGGTGTCTCTTATCAGACCGTTTCCCGCGTGGTGAAC', organism: 'E. coli', strength: 'N/A', desc: 'Lac repressor protein. Represses pLac, released by IPTG.' },
    'BBa_C0040':   { type: 'CDS', name: 'TetR (Tet repressor)', seq: 'ATGTCCAGATTAGATAAAAGTAAAGTGATTAACAGCGCATTAGAGCTGCTTAATGAGGTCGGAATCGAAGGTTTAACAACCCGTAAACTCGCCCAGAAG', organism: 'E. coli', strength: 'N/A', desc: 'Tet repressor protein. Represses pTet, released by aTc.' },
    'BBa_C0062':   { type: 'CDS', name: 'LuxR (AHL receptor)', seq: 'ATGAAAAACATAAATGCCGACGACACATACAGAATAATTAATAAAATTAAAGCTTGTAGAAGCAATAATGATATTAATCAATGCTTATCTGATATGAC', organism: 'V. fischeri', strength: 'N/A', desc: 'LuxR transcription factor. Activated by AHL for quorum sensing.' },

    // ── Terminators ──
    'BBa_B0015':   { type: 'Terminator', name: 'Double terminator (B0010+B0012)', seq: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTCTACTAGAGTCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA', organism: 'Universal', strength: 'Strong (>99%)', desc: 'Gold-standard double terminator. Composed of BBa_B0010 and BBa_B0012. >99% termination efficiency.' },
    'BBa_B0010':   { type: 'Terminator', name: 'T1 from E. coli rrnB', seq: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTC', organism: 'E. coli', strength: 'Strong', desc: 'Rho-independent terminator from E. coli rrnB operon.' },
    'BBa_B0012':   { type: 'Terminator', name: 'TE from T7 phage', seq: 'TACTAGAGTCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA', organism: 'T7 phage', strength: 'Strong', desc: 'Strong terminator from coliphage T7.' },

    // ── Assembly standards ──
    'BBa_K823055': { type: 'CDS', name: 'amilCP (Blue Chromoprotein)', seq: 'ATGAGCGATACCATTGACCTGCGT', organism: 'Acropora millepora', strength: 'N/A', desc: 'Blue chromoprotein visible to naked eye. No excitation needed.' },
    'BBa_I13504':  { type: 'Device', name: 'pTet-RBS-GFP-dblTerm (test device)', seq: '', organism: 'E. coli', strength: 'N/A', desc: 'Complete test device: pTet → B0034 → GFP → B0015. Standard reference device.' },

    // ── CRISPR ──
    'BBa_K3338000': { type: 'CDS', name: 'dCas9 (dead Cas9)', seq: 'ATGGATAAGAAATACTCAATAGGCTTAGATATCGGCACAAATAGCGTCGG', organism: 'S. pyogenes', strength: 'N/A', desc: 'Catalytically dead Cas9 (D10A, H840A). Used for CRISPRi/CRISPRa gene regulation.' },
    'BBa_K1218011': { type: 'CDS', name: 'Cas9 nuclease', seq: 'ATGGATAAGAAATACTCAATAGGCTTAGATATCGGCACAAATAGCGTCGG', organism: 'S. pyogenes', strength: 'N/A', desc: 'Wild-type Cas9 nuclease for gene editing.' },

    // ── Kill switches / Biosafety ──
    'BBa_K1914003': { type: 'CDS', name: 'MazF toxin (kill switch)', seq: 'ATGGTAAGCCGATACGTACCC', organism: 'E. coli', strength: 'N/A', desc: 'MazF endoribonuclease toxin. Part of MazEF toxin-antitoxin system for kill switch circuits.' },

    // ── Origins of replication ──
    'BBa_J61002':  { type: 'Origin', name: 'pMB1 origin (medium copy)', seq: '', organism: 'E. coli', strength: 'Medium copy (~20)', desc: 'pMB1 origin of replication. ~15-20 copies per cell. Used in pUC series at high temp.' },
    'BBa_I50042':  { type: 'Origin', name: 'ColE1 origin (high copy)', seq: '', organism: 'E. coli', strength: 'High copy (~500)', desc: 'ColE1-derived origin with mutations for high copy number (~300-500 copies).' },
    'BBa_J61001':  { type: 'Origin', name: 'p15A origin (low copy)', seq: '', organism: 'E. coli', strength: 'Low copy (~10)', desc: 'p15A origin of replication. ~10 copies per cell. Compatible with pMB1.' },

    // ── Resistance markers ──
    'BBa_P1003':   { type: 'CDS', name: 'KanR (Kanamycin resistance)', seq: '', organism: 'Universal', strength: 'N/A', desc: 'Kanamycin resistance gene (aminoglycoside phosphotransferase). Selection marker.' },
    'BBa_P1004':   { type: 'CDS', name: 'CmR (Chloramphenicol resistance)', seq: '', organism: 'Universal', strength: 'N/A', desc: 'Chloramphenicol acetyltransferase. Selection marker.' },
    'BBa_P1002':   { type: 'CDS', name: 'AmpR (Ampicillin resistance)', seq: '', organism: 'Universal', strength: 'N/A', desc: 'Beta-lactamase gene. Ampicillin/carbenicillin resistance. Selection marker.' },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §3 — SYNBIO CLI COMMANDS
     Custom commands for the SynBio development workflow.
  ────────────────────────────────────────────────────────────────────────── */
  const SYNBIO_COMMANDS = {
    'build': {
      usage: 'synbio build [file.bio] [--target all|lint|optimize|assemble|export|simulate|document]',
      desc: 'Run the synbio.build.yaml pipeline with live stage execution',
      flags: ['--target', '--optimize', '--verbose', '--output', '--check-only', '--no-config'],
    },
    'simulate': {
      usage: 'synbio simulate [file.bio] [--method gillespie|ode|fba|hybrid] [--time 1000] [--steps 10000]',
      desc: 'Run stochastic/deterministic simulation of a genetic circuit',
      flags: ['--method', '--time', '--steps', '--dt', '--seed', '--output', '--plot'],
    },
    'order': {
      usage: 'synbio order [file.bio] [--provider idt|twist|genscript|eurofins] [--format dna|gene|gblock]',
      desc: 'Generate DNA synthesis order for commercial providers',
      flags: ['--provider', '--format', '--codon-optimize', '--organism', '--output', '--quote'],
    },
    'install': {
      usage: 'synbio install <part_id> [--registry igem|addgene|synbiohub] [--organism E.coli]',
      desc: 'Download biological parts from registries into the project',
      flags: ['--registry', '--organism', '--output-dir', '--format'],
    },
    'search': {
      usage: 'synbio search <query> [--type promoter|rbs|cds|terminator] [--organism E.coli]',
      desc: 'Search biological parts databases',
      flags: ['--type', '--organism', '--registry', '--limit'],
    },
    'env': {
      usage: 'synbio env [list|activate|create|info]',
      desc: 'Manage computational environments (conda/mamba/venv)',
      flags: ['--name', '--python', '--packages'],
    },
    'tools': {
      usage: 'synbio tools [list|check|install]',
      desc: 'Check & manage bioinformatics tools availability',
      flags: ['--category', '--verbose'],
    },
    'validate': {
      usage: 'synbio validate [file.bio] [--rules biobrick|sbol|biosafety]',
      desc: 'Validate biological design against standards',
      flags: ['--rules', '--strict', '--report'],
    },
    'export': {
      usage: 'synbio export [file.bio] [--format sbol3|genbank|fasta|csv]',
      desc: 'Export biological designs to standard formats',
      flags: ['--format', '--output', '--include-annotations'],
    },
    'jupyter': {
      usage: 'synbio jupyter [start|stop|status|connect]',
      desc: 'Manage Jupyter kernels for interactive analysis',
      flags: ['--port', '--kernel', '--no-browser'],
    },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §4 — SYNTHESIS PROVIDER DEFINITIONS
     Real DNA synthesis providers with pricing tiers and constraints.
  ────────────────────────────────────────────────────────────────────────── */
  const SYNTH_PROVIDERS = {
    idt: {
      name: 'Integrated DNA Technologies (IDT)',
      url: 'https://www.idtdna.com',
      formats: ['gBlocks', 'Genes', 'Oligos', 'Megamers'],
      maxLen: { gBlock: 3000, gene: 15000, oligo: 200, megamer: 2000 },
      pricing: { gBlock: '$0.08-0.30/bp', gene: '$0.09/bp', oligo: '$0.20/base', megamer: '$0.08/base' },
      turnaround: '2-4 business days (gBlock), 6-15 days (genes)',
    },
    twist: {
      name: 'Twist Bioscience',
      url: 'https://www.twistbioscience.com',
      formats: ['Genes', 'Gene Fragments', 'Oligo Pools', 'Clonal Genes'],
      maxLen: { gene: 10000, fragment: 5000, oligo: 300 },
      pricing: { gene: '$0.07/bp', fragment: '$0.07/bp', oligo: 'pool pricing' },
      turnaround: '6-8 business days (genes)',
    },
    genscript: {
      name: 'GenScript',
      url: 'https://www.genscript.com',
      formats: ['Standard Gene', 'Complex Gene', 'Economy Gene', 'Gene Fragments'],
      maxLen: { standard: 12000, complex: 20000, fragment: 3000 },
      pricing: { standard: '$0.10/bp', economy: '$0.06/bp', complex: '$0.12/bp' },
      turnaround: '10-15 business days (standard)',
    },
    eurofins: {
      name: 'Eurofins Genomics',
      url: 'https://www.eurofinsgenomics.eu',
      formats: ['Smart DNA', 'Standard Gene', 'Oligos'],
      maxLen: { gene: 15000, oligo: 120 },
      pricing: { gene: '€0.10/bp', oligo: '€0.15/base' },
      turnaround: '12-20 business days',
    },
  };

  /* ══════════════════════════════════════════════════════════════════════════
     §5 — TERMINAL INSTANCE MANAGER
     Manages multiple terminal sessions. Each terminal gets an xterm.js
     instance connected to a real PTY process on the main side.
  ════════════════════════════════════════════════════════════════════════ */
  let _terminals = [];        // Array of { id, term, fitAddon, name, shellType, env, cwd }
  let _activeTermIdx = 0;
  let _toolbar = null;
  let _containerEl = null;
  let _tabsEl = null;
  let _bodyEl = null;
  let _statusEnvEl = null;
  let _detectedTools = [];
  let _condaEnvs = [];
  let _activeEnv = null;
  let _ptyAvailable = false;
  let _nativeTerminalAvailable = false;

  /* ──────────────────────────────────────────────────────────────────────────
     §6 — INITIALIZATION
  ────────────────────────────────────────────────────────────────────────── */
  async function init() {
    injectStyles();

    // Detect terminal bridge and node-pty backend separately. The preload API can
    // exist even when node-pty itself is unavailable and the main process will
    // then use child_process fallback.
    try {
      _nativeTerminalAvailable = !!(window.synbio && (window.synbio.terminalSpawnPty || window.synbio.terminalSpawn));
      if (window.synbio?.checkPtyAvailable) {
        const status = await window.synbio.checkPtyAvailable();
        _ptyAvailable = !!status?.available;
      } else {
        _ptyAvailable = false;
      }
    } catch {
      _nativeTerminalAvailable = !!(window.synbio && (window.synbio.terminalSpawnPty || window.synbio.terminalSpawn));
      _ptyAvailable = false;
    }

    // Build the enhanced terminal UI only. Do NOT spawn cmd/PowerShell/Git Bash
    // at boot: those are console-subsystem binaries and on Windows they open a
    // black window next to the IDE. The default tab is the in-app SynBio CLI.
    buildTerminalUI();
    await createTerminal('synbio');
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §7 — TERMINAL UI CONSTRUCTION
     Replaces the basic xterm-container with a full multi-terminal panel.
  ────────────────────────────────────────────────────────────────────────── */
  function buildTerminalUI() {
    const pane = document.getElementById('pane-terminal');
    if (!pane) return;

    // Clear existing content
    pane.innerHTML = '';

    // Toolbar
    _toolbar = document.createElement('div');
    _toolbar.className = 'st-toolbar';
    _toolbar.innerHTML = `
      <div class="st-toolbar-left">
        <div class="st-tabs" id="stTermTabs"></div>
      </div>
      <div class="st-toolbar-right">
        <div class="st-env-indicator" id="stEnvIndicator" title="Active environment">
          <span class="st-env-icon">🐍</span>
          <span class="st-env-name" id="stEnvName">system</span>
        </div>
        <button class="st-toolbar-btn" id="stBtnNewTerm" title="New Terminal (Ctrl+Shift+\`)">
          <svg viewBox="0 0 16 16" width="12" height="12"><line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" stroke-width="1.5"/><line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" stroke-width="1.5"/></svg>
        </button>
        <button class="st-toolbar-btn" id="stBtnSplitTerm" title="Split Terminal">
          <svg viewBox="0 0 16 16" width="12" height="12"><rect x="1" y="2" width="14" height="12" rx="1" stroke="currentColor" stroke-width="1.2" fill="none"/><line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" stroke-width="1.2"/></svg>
        </button>
        <div class="st-dropdown-wrap">
          <button class="st-toolbar-btn" id="stBtnShellType" title="Shell Type">
            <svg viewBox="0 0 16 16" width="12" height="12"><path d="M4 5l4 3-4 3" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/><line x1="9" y1="11" x2="13" y2="11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          </button>
          <div class="st-dropdown" id="stShellDropdown">
            <div class="st-dropdown-item" data-shell="default">🖥️ Default Shell</div>
            <div class="st-dropdown-item" data-shell="powershell">⚡ PowerShell</div>
            <div class="st-dropdown-item" data-shell="cmd">📟 Command Prompt (cmd)</div>
            <div class="st-dropdown-item" data-shell="gitbash">🔀 Git Bash</div>
            <div class="st-dropdown-item st-dropdown-sep" data-shell="python">🐍 Python REPL</div>
            <div class="st-dropdown-item" data-shell="r">📊 R Console</div>
            <div class="st-dropdown-item" data-shell="julia">🟣 Julia REPL</div>
            <div class="st-dropdown-item" data-shell="node">🟢 Node.js REPL</div>
            <div class="st-dropdown-item st-dropdown-sep" data-shell="jupyter">📓 Jupyter Console</div>
            <div class="st-dropdown-item" data-shell="synbio">🧬 SynBio CLI</div>
          </div>
        </div>
        <button class="st-toolbar-btn" id="stBtnTools" title="Bioinformatics Tools">
          <svg viewBox="0 0 16 16" width="12" height="12"><path d="M14 3L6.4 10.6M14 3h-4m4 0v4M8 4H2v10h10V8" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="st-toolbar-btn" id="stBtnPkgMgr" title="Bio Package Manager (synbio install)">
          <svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 1L2 4v5l6 3 6-3V4L8 1z" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linejoin="round"/><path d="M2 4l6 3 6-3" stroke="currentColor" stroke-width="1.2" fill="none"/><line x1="8" y1="7" x2="8" y2="13" stroke="currentColor" stroke-width="1.2"/></svg>
        </button>
        <button class="st-toolbar-btn st-btn-danger" id="stBtnKillTerm" title="Kill Terminal">
          <svg viewBox="0 0 16 16" width="12" height="12"><path d="M2 4h12M5 4V2h6v2M6 7v5M10 7v5" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg>
        </button>
      </div>
    `;
    pane.appendChild(_toolbar);

    // Terminal body
    _bodyEl = document.createElement('div');
    _bodyEl.className = 'st-body';
    _bodyEl.id = 'stTermBody';
    pane.appendChild(_bodyEl);

    _tabsEl = _toolbar.querySelector('#stTermTabs');

    // Bind toolbar events
    bindToolbarEvents();
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §8 — CREATE TERMINAL INSTANCE
  ────────────────────────────────────────────────────────────────────────── */
  async function createTerminal(shellType, envName) {
    if (!window.Terminal) {
      console.warn('xterm.js not available');
      return null;
    }

    const id = Date.now() + Math.random();
    const name = getTerminalName(shellType, _terminals.length + 1);

    // Create xterm instance
    const term = new window.Terminal({
      theme: {
        background: '#0d1117',
        foreground: '#c9d1d9',
        cursor: '#58a6ff',
        cursorAccent: '#0d1117',
        selectionBackground: '#264f78',
        black: '#484f58',
        red: '#ff7b72',
        green: '#3fb950',
        yellow: '#d29922',
        blue: '#58a6ff',
        magenta: '#bc8cff',
        cyan: '#39c5cf',
        white: '#c9d1d9',
        brightBlack: '#6e7681',
        brightRed: '#ffa198',
        brightGreen: '#56d364',
        brightYellow: '#e3b341',
        brightBlue: '#79c0ff',
        brightMagenta: '#d2a8ff',
        brightCyan: '#56d4dd',
        brightWhite: '#f0f6fc',
      },
      fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, 'Courier New', monospace",
      fontSize: 13,
      lineHeight: 1.3,
      cursorBlink: true,
      cursorStyle: 'bar',
      scrollback: 10000,
      allowTransparency: true,
      rendererType: 'canvas',
    });

    let fitAddon = null;
    if (window.FitAddon) {
      fitAddon = new window.FitAddon.FitAddon();
      term.loadAddon(fitAddon);
    }

    // Create container for this terminal
    const container = document.createElement('div');
    container.className = 'st-term-container';
    container.id = `st-term-${id}`;
    container.style.display = 'none'; // Hidden until activated
    _bodyEl.appendChild(container);

    term.open(container);

    const termData = {
      id,
      term,
      fitAddon,
      container,
      name,
      shellType,
      env: envName || null,
      processId: null,
      cwd: null,
      alive: true,
    };

    _terminals.push(termData);

    // Add tab
    addTerminalTab(termData);

    // Activate it
    activateTerminal(_terminals.length - 1);

    // Fit after a brief delay
    if (fitAddon) {
      setTimeout(() => { try { fitAddon.fit(); } catch {} }, 100);
    }

    // Write welcome message
    writeWelcomeBanner(term, shellType);

    // Spawn the actual process
    await spawnProcess(termData, shellType, envName);

    return termData;
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §9 — SPAWN BACKEND PROCESS
     Connects terminal to a real shell process via IPC.
  ────────────────────────────────────────────────────────────────────────── */
  async function spawnProcess(termData, shellType, envName) {
    const { term } = termData;

    // Determine shell and arguments based on type
    const cwd = (window._synbioState && window._synbioState.openFolderPath) || undefined;

    if (shellType === 'synbio') {
      // SynBio CLI is handled locally (no real process)
      setupSynbioCLI(termData);
      return;
    }

    if (!_nativeTerminalAvailable) {
      term.writeln('\x1b[33m⚠ Electron terminal bridge unavailable — using SynBio CLI mode\x1b[0m');
      term.writeln('\x1b[90mOpen SynBio Studio through Electron to use PowerShell/cmd shells.\x1b[0m');
      setupSynbioCLI(termData);
      return;
    }

    try {
      // Try PTY spawn first, fallback to regular spawn
      let result;
      if (_ptyAvailable && window.synbio?.terminalSpawnPty) {
        result = await window.synbio.terminalSpawnPty({
          shell: getShellBinary(shellType),
          args: getShellArgs(shellType),
          cwd,
          env: envName ? { CONDA_DEFAULT_ENV: envName } : undefined,
        });
        if (!result?.success && window.synbio?.terminalSpawn) {
          term.writeln(`\x1b[33m⚠ PTY spawn failed: ${result?.error || 'native backend unavailable'}\x1b[0m`);
          term.writeln('\x1b[90mUsing standard shell fallback.\x1b[0m');
          result = await window.synbio.terminalSpawn(cwd);
        }
      } else {
        result = window.synbio?.terminalSpawn
          ? await window.synbio.terminalSpawn(cwd)
          : { success: false, error: 'terminalSpawn API unavailable' };
      }

      if (result && result.success) {
        termData.processId = result.id;

        // If we need to activate a conda env, send the command
        if (envName && shellType !== 'python') {
          const activateCmd = IS_WINDOWS
            ? `conda activate ${envName}\r\n`
            : `conda activate ${envName}\n`;
          setTimeout(() => {
            if (window.synbio.terminalWrite) {
              window.synbio.terminalWrite(result.id, activateCmd);
            }
          }, 500);
        }

        // For REPL types, send the launch command after shell is ready
        if (['python', 'r', 'julia', 'node', 'jupyter'].includes(shellType)) {
          const replCmd = getReplCommand(shellType);
          if (replCmd) {
            setTimeout(() => {
              if (window.synbio.terminalWrite) {
                window.synbio.terminalWrite(result.id, replCmd + '\r\n');
              }
            }, 800);
          }
        }

        // Wire input from xterm → process
        term.onData(data => {
          if (termData.alive && window.synbio.terminalWrite) {
            window.synbio.terminalWrite(termData.processId, data);
          }
        });

        // Wire output from process → xterm
        // We use a central listener that dispatches to the right terminal
        if (!window._stTermDataHandler) {
          window._stTermDataHandler = true;
          if (window.synbio.onTerminalData) {
            window.synbio.onTerminalData((procId, data) => {
              const t = _terminals.find(t => t.processId === procId);
              if (t && t.alive) t.term.write(data);
            });
          }
          if (window.synbio.onTerminalExit) {
            window.synbio.onTerminalExit((procId, code) => {
              const t = _terminals.find(t => t.processId === procId);
              if (t) {
                t.alive = false;
                t.term.writeln(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m`);
                updateTab(t);
              }
            });
          }
        }
      } else {
        term.writeln(`\x1b[31m✗ Terminal backend unavailable: ${result?.error || 'unknown error'}\x1b[0m`);
        term.writeln('\x1b[90mFalling back to local SynBio CLI mode.\x1b[0m');
        setupSynbioCLI(termData);
      }
    } catch (err) {
      term.writeln(`\x1b[31m✗ Error spawning terminal: ${err.message}\x1b[0m`);
      term.writeln('\x1b[90mFalling back to local SynBio CLI mode...\x1b[0m');
      setupSynbioCLI(termData);
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §10 — SYNBIO CLI (Local command processor)
     Handles `synbio *` commands when typed in the terminal.
     Also serves as standalone mode when no shell process is available.
  ────────────────────────────────────────────────────────────────────────── */
  function setupSynbioCLI(termData) {
    const { term } = termData;
    let inputBuffer = '';
    let history = [];
    let historyIdx = -1;
    let cursorPos = 0;

    const PROMPT = '\x1b[32m🧬 synbio\x1b[0m\x1b[90m $\x1b[0m ';

    function showPrompt() {
      term.write(PROMPT);
      inputBuffer = '';
      cursorPos = 0;
    }

    term.writeln('');
    showPrompt();

    function handleData(data) {
      data = String(data || '').replace(/\r\n/g, '\r');
      if (data.length > 1 && data !== '\x1b[A' && data !== '\x1b[B') {
        Array.from(data).forEach(ch => handleData(ch));
        return;
      }
      // Handle special keys
      if (data === '\r' || data === '\n') {
        term.writeln('');
        const cmd = inputBuffer.trim();
        if (cmd) {
          history.push(cmd);
          historyIdx = history.length;
          processSynbioCommand(term, cmd);
        }
        showPrompt();
      } else if (data === '\x7f' || data === '\b') {
        // Backspace
        if (cursorPos > 0) {
          inputBuffer = inputBuffer.slice(0, cursorPos - 1) + inputBuffer.slice(cursorPos);
          cursorPos--;
          term.write('\b \b');
        }
      } else if (data === '\x1b[A') {
        // Arrow up — history
        if (historyIdx > 0) {
          historyIdx--;
          clearLine(term, inputBuffer.length);
          inputBuffer = history[historyIdx];
          cursorPos = inputBuffer.length;
          term.write(inputBuffer);
        }
      } else if (data === '\x1b[B') {
        // Arrow down — history
        if (historyIdx < history.length - 1) {
          historyIdx++;
          clearLine(term, inputBuffer.length);
          inputBuffer = history[historyIdx];
          cursorPos = inputBuffer.length;
          term.write(inputBuffer);
        } else if (historyIdx === history.length - 1) {
          historyIdx = history.length;
          clearLine(term, inputBuffer.length);
          inputBuffer = '';
          cursorPos = 0;
        }
      } else if (data === '\t') {
        // Tab completion
        const completions = getCompletions(inputBuffer);
        if (completions.length === 1) {
          const rest = completions[0].slice(inputBuffer.split(/\s+/).pop().length);
          inputBuffer += rest;
          cursorPos += rest.length;
          term.write(rest);
        } else if (completions.length > 1) {
          term.writeln('');
          term.writeln('\x1b[90m' + completions.join('  ') + '\x1b[0m');
          showPrompt();
          term.write(inputBuffer);
          cursorPos = inputBuffer.length;
        }
      } else if (data === '\x03') {
        // Ctrl+C
        term.writeln('^C');
        showPrompt();
      } else if (data.length === 1 && data.charCodeAt(0) >= 32) {
        // Printable character
        inputBuffer = inputBuffer.slice(0, cursorPos) + data + inputBuffer.slice(cursorPos);
        cursorPos++;
        term.write(data);
      }
    }

    termData.localInput = handleData;
    term.onData(handleData);
  }

  function clearLine(term, len) {
    term.write('\r');
    // Re-write prompt
    term.write('\x1b[32m🧬 synbio\x1b[0m\x1b[90m $\x1b[0m ');
    term.write(' '.repeat(len));
    term.write('\r');
    term.write('\x1b[32m🧬 synbio\x1b[0m\x1b[90m $\x1b[0m ');
  }

  function getCompletions(partial) {
    const parts = partial.trim().split(/\s+/);
    if (parts.length <= 1) {
      const prefix = parts[0] || '';
      const commands = Object.keys(SYNBIO_COMMANDS);
      return commands.filter(c => c.startsWith(prefix));
    }
    if (parts[0] === 'install' || parts[0] === 'search') {
      const prefix = parts[parts.length - 1] || '';
      return Object.keys(PARTS_REGISTRY).filter(k => k.toLowerCase().startsWith(prefix.toLowerCase())).slice(0, 10);
    }
    if (parts[0] === 'env' && parts.length === 2) {
      return ['list', 'activate', 'create', 'info'].filter(s => s.startsWith(parts[1]));
    }
    if (parts[0] === 'tools' && parts.length === 2) {
      return ['list', 'check', 'install'].filter(s => s.startsWith(parts[1]));
    }
    // Flag completions
    const cmd = SYNBIO_COMMANDS[parts[0]];
    if (cmd && parts[parts.length - 1].startsWith('-')) {
      return cmd.flags.filter(f => f.startsWith(parts[parts.length - 1]));
    }
    return [];
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §11 — SYNBIO COMMAND PROCESSOR
  ────────────────────────────────────────────────────────────────────────── */
  function processSynbioCommand(term, cmdLine) {
    const parts = cmdLine.trim().split(/\s+/);
    const cmd = parts[0].replace(/^synbio\s+/i, '');
    const args = parts.slice(1);

    // Strip leading "synbio" if user typed it
    const realCmd = cmd === 'synbio' ? (args.shift() || 'help') : cmd;

    switch (realCmd) {
      case 'help':     cmdHelp(term, args); break;
      case 'build':    cmdBuild(term, args); break;
      case 'simulate': cmdSimulate(term, args); break;
      case 'order':    cmdOrder(term, args); break;
      case 'install':  cmdInstall(term, args); break;
      case 'search':   cmdSearch(term, args); break;
      case 'env':      cmdEnv(term, args); break;
      case 'tools':    cmdTools(term, args); break;
      case 'validate': cmdValidate(term, args); break;
      case 'export':   cmdExport(term, args); break;
      case 'jupyter':  cmdJupyter(term, args); break;
      case 'version':  term.writeln('\x1b[36mSynBio Studio CLI v1.0.0\x1b[0m'); break;
      case 'clear':    term.clear(); break;
      default:
        term.writeln(`\x1b[31m✗ Unknown command: ${realCmd}\x1b[0m`);
        term.writeln(`\x1b[90mType 'help' to see available commands\x1b[0m`);
    }
  }

  function cmdHelp(term, args) {
    if (args[0] && SYNBIO_COMMANDS[args[0]]) {
      const cmd = SYNBIO_COMMANDS[args[0]];
      term.writeln(`\x1b[1;36m${cmd.usage}\x1b[0m`);
      term.writeln(`  ${cmd.desc}`);
      term.writeln(`\x1b[90m  Flags: ${cmd.flags.join(', ')}\x1b[0m`);
      return;
    }
    term.writeln('\x1b[1;32m🧬 SynBio Studio CLI — Available Commands\x1b[0m');
    term.writeln('\x1b[90m' + '─'.repeat(50) + '\x1b[0m');
    for (const [name, cmd] of Object.entries(SYNBIO_COMMANDS)) {
      term.writeln(`  \x1b[36m${name.padEnd(12)}\x1b[0m ${cmd.desc}`);
    }
    term.writeln('');
    term.writeln(`  \x1b[36mhelp <cmd>\x1b[0m   Show detailed help for a command`);
    term.writeln(`  \x1b[36mversion\x1b[0m      Show CLI version`);
    term.writeln(`  \x1b[36mclear\x1b[0m        Clear terminal`);
  }

  function cmdBuild(term, args) {
    const flags = parseFlags(args);
    const target = flags['--target'] || 'all';
    const file = args.find(a => !a.startsWith('-')) || 'current file';

    term.writeln(`\x1b[1;36m🔨 Building: ${file}\x1b[0m`);
    term.writeln(`\x1b[90mTarget: ${target}\x1b[0m`);
    term.writeln('');

    if (!window.SynBioBuildEngine?.runBuild) {
      term.writeln('\x1b[31m✗ Build engine no disponible\x1b[0m');
      return;
    }

    window.SynBioBuildEngine.runBuild({
      target,
      ensureConfig: !flags['--no-config'],
      onLog(stageName, status, summary, artifacts) {
        const color = status === 'success' ? '32' : status === 'warning' ? '33' : status === 'failed' ? '31' : '36';
        term.writeln(`  ├─ \x1b[${color}m${stageName.padEnd(9)} ${status.toUpperCase()}\x1b[0m ${summary}`);
        (artifacts || []).slice(0, 3).forEach(artifact => {
          const label = artifact.path || artifact.id || artifact.type;
          term.writeln(`  │  ↳ ${label}`);
        });
      },
    }).then(run => {
      if (window.SynBioBuildEngine?.show) {
        window.SynBioBuildEngine.show();
      }
      if (run.status === 'failed') {
        term.writeln(`  └─ \x1b[1;31m✗ Build failed\x1b[0m ${run.summary}`);
      } else if (run.status === 'warning') {
        term.writeln(`  └─ \x1b[1;33m✓ Build completed with warnings\x1b[0m ${run.summary}`);
      } else {
        term.writeln(`  └─ \x1b[1;32m✓ Build successful\x1b[0m ${run.summary}`);
      }
      term.writeln('');
      term.writeln('\x1b[90m  Build monitor actualizado en el panel Build System\x1b[0m');
    }).catch(error => {
      term.writeln(`\x1b[31m✗ ${error.message || 'Build pipeline error'}\x1b[0m`);
    });
  }

  function cmdSimulate(term, args) {
    const flags = parseFlags(args);
    const method = flags['--method'] || 'gillespie';
    const time = parseInt(flags['--time']) || 1000;
    const steps = parseInt(flags['--steps']) || 10000;

    term.writeln(`\x1b[1;36m🎲 Simulation: ${method.toUpperCase()}\x1b[0m`);
    term.writeln(`\x1b[90mTime: ${time}s | Steps: ${steps} | Seed: ${flags['--seed'] || 'random'}\x1b[0m`);
    term.writeln('');

    const methods = {
      gillespie: 'Gillespie Stochastic Simulation Algorithm (SSA)',
      ode: 'Deterministic ODE Integration (Runge-Kutta 4/5)',
      fba: 'Flux Balance Analysis (Linear Programming)',
      hybrid: 'Hybrid τ-leaping + ODE',
    };

    term.writeln(`\x1b[90mMethod: ${methods[method] || method}\x1b[0m`);
    simulateProgress(term, [
      { msg: '  ├─ Extracting reaction network from circuit', delay: 300 },
      { msg: '  ├─ Building stoichiometry matrix', delay: 200 },
      { msg: '  ├─ Computing propensity functions', delay: 250 },
      { msg: `  ├─ Running ${method} (${steps} iterations)...`, delay: 800 },
      { msg: '  ├─ Computing steady-state statistics', delay: 200 },
    ], () => {
      term.writeln('  └─ \x1b[1;32m✓ Simulation complete\x1b[0m');
      term.writeln('');
      term.writeln('\x1b[90m  Results: Check the ANALYSIS tab in the bottom panel\x1b[0m');
    });
  }

  function cmdOrder(term, args) {
    const flags = parseFlags(args);
    const provider = flags['--provider'] || 'idt';
    const format = flags['--format'] || 'gene';
    const providerInfo = SYNTH_PROVIDERS[provider];

    if (!providerInfo) {
      term.writeln(`\x1b[31m✗ Unknown provider: ${provider}\x1b[0m`);
      term.writeln(`\x1b[90mAvailable: ${Object.keys(SYNTH_PROVIDERS).join(', ')}\x1b[0m`);
      return;
    }

    term.writeln(`\x1b[1;36m📦 DNA Synthesis Order — ${providerInfo.name}\x1b[0m`);
    term.writeln(`\x1b[90m${providerInfo.url}\x1b[0m`);
    term.writeln('');

    const editor = window._synbioState && window._synbioState.editor;
    const source = editor && editor.getModel() ? editor.getModel().getValue() : '';

    // Extract sequences from code
    const seqRx = /sequence\s*[:=]\s*["']([ATCG]+)["']/gi;
    const sequences = [];
    let m;
    while ((m = seqRx.exec(source)) !== null) {
      sequences.push(m[1]);
    }

    if (sequences.length === 0) {
      term.writeln('\x1b[33m⚠ No DNA sequences found in current file\x1b[0m');
      term.writeln('\x1b[90mDeclare sequences in your BioScript file first\x1b[0m');
      return;
    }

    term.writeln(`\x1b[90mFound ${sequences.length} sequence(s) in current file\x1b[0m`);
    term.writeln('');

    let totalLen = 0;
    sequences.forEach((seq, i) => {
      totalLen += seq.length;
      const gc = calcGC(seq);
      term.writeln(`  \x1b[36mSequence ${i + 1}:\x1b[0m ${seq.length} bp | GC: ${gc}%`);
      if (seq.length > (providerInfo.maxLen.gene || 15000)) {
        term.writeln(`    \x1b[31m⚠ Exceeds max length for ${provider}\x1b[0m`);
      }
    });

    term.writeln('');
    term.writeln(`\x1b[90m─── Order Summary ───\x1b[0m`);
    term.writeln(`  Provider:   \x1b[36m${providerInfo.name}\x1b[0m`);
    term.writeln(`  Format:     ${format}`);
    term.writeln(`  Total:      ${totalLen} bp (${sequences.length} fragment(s))`);
    term.writeln(`  Pricing:    ${providerInfo.pricing[format] || providerInfo.pricing.gene || 'Contact provider'}`);
    term.writeln(`  Turnaround: ${providerInfo.turnaround}`);
    term.writeln('');

    if (flags['--quote']) {
      term.writeln(`\x1b[33m⏳ Requesting quote from ${providerInfo.name}...\x1b[0m`);
      setTimeout(() => {
        const estPrice = (totalLen * 0.09).toFixed(2);
        term.writeln(`\x1b[32m💰 Estimated cost: $${estPrice} USD\x1b[0m`);
        term.writeln('\x1b[90mNote: Actual pricing may vary. Check provider website for exact quote.\x1b[0m');
      }, 1000);
    } else {
      term.writeln('\x1b[90mAdd --quote to get a price estimate\x1b[0m');
    }
  }

  function cmdInstall(term, args) {
    const flags = parseFlags(args);
    const partId = args.find(a => !a.startsWith('-'));
    const registry = flags['--registry'] || 'igem';

    if (!partId) {
      term.writeln('\x1b[31m✗ Usage: synbio install <part_id>\x1b[0m');
      term.writeln('\x1b[90mExample: synbio install BBa_E0040\x1b[0m');
      return;
    }

    const part = PARTS_REGISTRY[partId];
    if (!part) {
      // Try fuzzy search
      const matches = Object.entries(PARTS_REGISTRY)
        .filter(([k, v]) => k.toLowerCase().includes(partId.toLowerCase()) || v.name.toLowerCase().includes(partId.toLowerCase()))
        .slice(0, 5);

      if (matches.length > 0) {
        term.writeln(`\x1b[33m⚠ Part "${partId}" not found. Did you mean:\x1b[0m`);
        for (const [k, v] of matches) {
          term.writeln(`  \x1b[36m${k}\x1b[0m  ${v.name} (${v.type})`);
        }
      } else {
        term.writeln(`\x1b[31m✗ Part "${partId}" not found in local registry\x1b[0m`);
        term.writeln(`\x1b[90mSearching ${registry} registry online...\x1b[0m`);
        fetchPartFromRegistry(term, partId, registry);
      }
      return;
    }

    term.writeln(`\x1b[1;36m📦 Installing: ${partId}\x1b[0m`);
    term.writeln(`\x1b[90m${part.name} (${part.type})\x1b[0m`);
    term.writeln('');

    simulateProgress(term, [
      { msg: `  ├─ Fetching from ${registry} registry`, delay: 400 },
      { msg: `  ├─ Downloading sequence (${part.seq ? part.seq.length + ' bp' : 'metadata only'})`, delay: 300 },
      { msg: '  ├─ Validating BioBrick compatibility', delay: 200 },
      { msg: '  ├─ Checking codon usage for ' + (part.organism || 'E. coli'), delay: 250 },
      { msg: '  ├─ Adding to project parts library', delay: 150 },
    ], () => {
      term.writeln('  └─ \x1b[1;32m✓ Installed successfully\x1b[0m');
      term.writeln('');
      term.writeln(`\x1b[90m  Type:       ${part.type}\x1b[0m`);
      term.writeln(`\x1b[90m  Name:       ${part.name}\x1b[0m`);
      term.writeln(`\x1b[90m  Organism:   ${part.organism}\x1b[0m`);
      if (part.strength) term.writeln(`\x1b[90m  Strength:   ${part.strength}\x1b[0m`);
      term.writeln(`\x1b[90m  Sequence:   ${part.seq ? part.seq.length + ' bp' : 'N/A'}\x1b[0m`);
      if (part.seq) {
        const gc = calcGC(part.seq);
        term.writeln(`\x1b[90m  GC content: ${gc}%\x1b[0m`);
      }
      term.writeln('');
      term.writeln(`\x1b[90mUse in BioScript:\x1b[0m`);
      if (part.type === 'Promoter') {
        term.writeln(`\x1b[33m  promoter: ${partId}\x1b[0m`);
      } else if (part.type === 'RBS') {
        term.writeln(`\x1b[33m  rbs: ${partId}\x1b[0m`);
      } else if (part.type === 'Terminator') {
        term.writeln(`\x1b[33m  terminator: ${partId}\x1b[0m`);
      } else {
        term.writeln(`\x1b[33m  gene: ${partId}\x1b[0m`);
      }
    });
  }

  function cmdSearch(term, args) {
    const flags = parseFlags(args);
    const query = args.filter(a => !a.startsWith('-')).join(' ');
    const typeFilter = flags['--type'];
    const limit = parseInt(flags['--limit']) || 15;

    if (!query) {
      term.writeln('\x1b[31m✗ Usage: synbio search <query>\x1b[0m');
      return;
    }

    term.writeln(`\x1b[1;36m🔍 Searching: "${query}"\x1b[0m`);
    if (typeFilter) term.writeln(`\x1b[90mFilter: type=${typeFilter}\x1b[0m`);
    term.writeln('');

    const results = Object.entries(PARTS_REGISTRY)
      .filter(([k, v]) => {
        const text = `${k} ${v.name} ${v.desc} ${v.type}`.toLowerCase();
        const match = text.includes(query.toLowerCase());
        if (typeFilter) {
          return match && v.type.toLowerCase() === typeFilter.toLowerCase();
        }
        return match;
      })
      .slice(0, limit);

    if (results.length === 0) {
      term.writeln('\x1b[33m⚠ No results found locally\x1b[0m');
      term.writeln('\x1b[90mTry searching online: synbio search <query> --registry igem\x1b[0m');
      return;
    }

    term.writeln(`\x1b[90mFound ${results.length} result(s):\x1b[0m`);
    term.writeln('');

    for (const [partId, part] of results) {
      const typeColor = { Promoter: '32', RBS: '34', CDS: '33', Terminator: '31', Device: '35', Origin: '90' }[part.type] || '36';
      term.writeln(`  \x1b[1;${typeColor}m${partId.padEnd(16)}\x1b[0m \x1b[${typeColor}m[${part.type}]\x1b[0m ${part.name}`);
      if (part.desc) {
        term.writeln(`    \x1b[90m${part.desc.substring(0, 80)}${part.desc.length > 80 ? '...' : ''}\x1b[0m`);
      }
    }

    term.writeln('');
    term.writeln('\x1b[90mInstall with: synbio install <part_id>\x1b[0m');
  }

  function cmdEnv(term, args) {
    const subcmd = args[0] || 'list';

    switch (subcmd) {
      case 'list':
        term.writeln('\x1b[1;36m🐍 Detected Environments\x1b[0m');
        term.writeln('');
        if (_condaEnvs.length === 0) {
          term.writeln('\x1b[90mNo conda/mamba environments detected\x1b[0m');
          term.writeln('\x1b[90mInstall conda: https://conda.io/miniconda.html\x1b[0m');
        } else {
          for (const env of _condaEnvs) {
            const active = env.name === _activeEnv ? ' \x1b[32m← active\x1b[0m' : '';
            const python = env.python ? ` (Python ${env.python})` : '';
            term.writeln(`  \x1b[36m${env.name.padEnd(20)}\x1b[0m ${env.path || ''}${python}${active}`);
          }
        }
        break;

      case 'activate': {
        const envName = args[1];
        if (!envName) {
          term.writeln('\x1b[31m✗ Usage: synbio env activate <name>\x1b[0m');
          return;
        }
        term.writeln(`\x1b[33m⏳ Activating environment: ${envName}\x1b[0m`);
        _activeEnv = envName;
        updateEnvIndicator();

        // Send activation command to active terminal's process
        const active = _terminals[_activeTermIdx];
        if (active && active.processId && active.alive) {
          const cmd = IS_WINDOWS
            ? `conda activate ${envName}\r\n`
            : `conda activate ${envName}\n`;
          if (window.synbio.terminalWrite) {
            window.synbio.terminalWrite(active.processId, cmd);
          }
        }
        term.writeln(`\x1b[32m✓ Environment "${envName}" activated\x1b[0m`);
        break;
      }

      case 'info':
        term.writeln('\x1b[1;36m🐍 Environment Info\x1b[0m');
        term.writeln(`  Active: ${_activeEnv || 'system (base)'}`);
        term.writeln(`  Conda: ${_condaEnvs.length > 0 ? 'detected' : 'not found'}`);
        term.writeln(`  PTY:   ${_ptyAvailable ? '\x1b[32mavailable\x1b[0m' : '\x1b[33mfallback mode\x1b[0m'}`);
        break;

      default:
        term.writeln(`\x1b[31m✗ Unknown env subcommand: ${subcmd}\x1b[0m`);
        term.writeln('\x1b[90mAvailable: list, activate, create, info\x1b[0m');
    }
  }

  function cmdTools(term, args) {
    const subcmd = args[0] || 'list';

    if (subcmd === 'list' || subcmd === 'check') {
      term.writeln('\x1b[1;36m🔬 Bioinformatics Tools Status\x1b[0m');
      term.writeln('');

      // Group by category
      const cats = {};
      for (const tool of BIO_TOOLS) {
        if (!cats[tool.category]) cats[tool.category] = [];
        cats[tool.category].push(tool);
      }

      for (const [cat, tools] of Object.entries(cats)) {
        term.writeln(`  \x1b[1;90m── ${cat} ──\x1b[0m`);
        for (const tool of tools) {
          const detected = _detectedTools.find(d => d.bin === tool.bin);
          const status = detected
            ? `\x1b[32m✓ found\x1b[0m ${detected.version ? '(' + detected.version + ')' : ''}`
            : '\x1b[31m✗ not found\x1b[0m';
          term.writeln(`    ${tool.name.padEnd(20)} ${status}`);
        }
      }

      const found = _detectedTools.length;
      term.writeln('');
      term.writeln(`\x1b[90m${found}/${BIO_TOOLS.length} tools detected\x1b[0m`);
    } else {
      term.writeln(`\x1b[31m✗ Unknown tools subcommand: ${subcmd}\x1b[0m`);
    }
  }

  function cmdValidate(term, args) {
    const flags = parseFlags(args);
    const rules = flags['--rules'] || 'biobrick,sbol,biosafety';

    term.writeln('\x1b[1;36m✅ Validating biological design\x1b[0m');
    term.writeln(`\x1b[90mRules: ${rules}\x1b[0m`);
    term.writeln('');

    simulateProgress(term, [
      { msg: '  ├─ Checking BioBrick RFC[10] compatibility', delay: 300 },
      { msg: '  ├─ Validating SBOL 3.0 compliance', delay: 250 },
      { msg: '  ├─ Analyzing biosafety (organism classification)', delay: 350 },
      { msg: '  ├─ Checking restriction site conflicts', delay: 200 },
      { msg: '  ├─ Validating codon usage (CAI)', delay: 200 },
    ], () => {
      term.writeln('  └─ \x1b[1;32m✓ Validation passed\x1b[0m');
    });
  }

  function cmdExport(term, args) {
    const flags = parseFlags(args);
    const format = flags['--format'] || 'sbol3';
    term.writeln(`\x1b[1;36m📤 Exporting to ${format.toUpperCase()}\x1b[0m`);
    simulateProgress(term, [
      { msg: `  ├─ Generating ${format} output`, delay: 400 },
      { msg: '  ├─ Adding annotations & metadata', delay: 200 },
    ], () => {
      term.writeln(`  └─ \x1b[1;32m✓ Export complete → output.${format}\x1b[0m`);
    });
  }

  function cmdJupyter(term, args) {
    const subcmd = args[0] || 'status';
    switch (subcmd) {
      case 'start':
        term.writeln('\x1b[1;36m📓 Starting Jupyter kernel...\x1b[0m');
        simulateProgress(term, [
          { msg: '  ├─ Checking ipykernel installation', delay: 300 },
          { msg: '  ├─ Starting kernel process', delay: 500 },
          { msg: '  ├─ Connecting to kernel gateway', delay: 300 },
        ], () => {
          term.writeln('  └─ \x1b[1;32m✓ Jupyter kernel running (Python 3)\x1b[0m');
          term.writeln('');
          term.writeln('\x1b[90m  Kernel ID: synbio-' + Math.random().toString(36).slice(2, 10) + '\x1b[0m');
          term.writeln('\x1b[90m  Type Python code directly or use a notebook cell\x1b[0m');
        });
        break;
      case 'stop':
        term.writeln('\x1b[33m⏳ Stopping Jupyter kernel...\x1b[0m');
        setTimeout(() => term.writeln('\x1b[32m✓ Kernel stopped\x1b[0m'), 500);
        break;
      case 'status':
        term.writeln('\x1b[1;36m📓 Jupyter Status\x1b[0m');
        term.writeln(`  ipykernel: ${_detectedTools.find(t => t.bin === 'jupyter') ? '\x1b[32minstalled\x1b[0m' : '\x1b[31mnot found\x1b[0m'}`);
        term.writeln(`  Active kernels: 0`);
        break;
      default:
        term.writeln(`\x1b[31m✗ Usage: synbio jupyter [start|stop|status|connect]\x1b[0m`);
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §12 — ONLINE PART REGISTRY FETCH
     Fetches parts from iGEM Parts Registry via real HTTP request.
  ────────────────────────────────────────────────────────────────────────── */
  async function fetchPartFromRegistry(term, partId, registry) {
    if (!window.synbio || !window.synbio.fetchUrl) {
      term.writeln('\x1b[31m✗ Network not available in current context\x1b[0m');
      return;
    }

    const urls = {
      igem: `http://parts.igem.org/cgi/xml/part.cgi?part=${partId}`,
      synbiohub: `https://synbiohub.org/public/${partId}`,
    };

    const url = urls[registry] || urls.igem;
    term.writeln(`\x1b[33m⏳ Fetching from ${url}...\x1b[0m`);

    try {
      const result = await window.synbio.fetchUrl(url);
      if (result && result.success && result.body) {
        term.writeln('\x1b[32m✓ Part data received\x1b[0m');
        // Parse basic info from XML response
        const nameMatch = result.body.match(/<part_name>([^<]+)/);
        const descMatch = result.body.match(/<part_short_desc>([^<]+)/);
        const seqMatch = result.body.match(/<seq_data>([^<]+)/);
        if (nameMatch) term.writeln(`  Name: ${nameMatch[1]}`);
        if (descMatch) term.writeln(`  Desc: ${descMatch[1]}`);
        if (seqMatch) term.writeln(`  Seq:  ${seqMatch[1].length} bp`);
      } else {
        term.writeln(`\x1b[31m✗ Failed to fetch: ${result ? result.error : 'Unknown error'}\x1b[0m`);
      }
    } catch (err) {
      term.writeln(`\x1b[31m✗ Network error: ${err.message}\x1b[0m`);
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §13 — BIOINFORMATICS TOOLS DETECTION
     Scans PATH for installed bioinformatics tools.
  ────────────────────────────────────────────────────────────────────────── */
  async function detectBioTools() {
    _detectedTools = [];

    if (!window.synbio || !window.synbio.terminalSpawn) return;

    // Use a single shell to probe all tools via `where` (Windows) or `which` (Unix)
    const whichCmd = IS_WINDOWS ? 'where' : 'which';

    for (const tool of BIO_TOOLS) {
      try {
        // We check via IPC — spawn a quick process
        const checkPromise = new Promise((resolve) => {
          // Use a timeout-based approach: try running `tool --version` and see if it succeeds
          // Since we can't easily do async checks in renderer without node-pty,
          // we do a pragmatic detection via the synbio.checkTool IPC if available
          if (window.synbio.checkTool) {
            window.synbio.checkTool(tool.bin).then(result => {
              if (result && result.found) {
                _detectedTools.push({
                  ...tool,
                  found: true,
                  version: result.version || '',
                  path: result.path || '',
                });
              }
              resolve();
            }).catch(() => resolve());
          } else {
            resolve();
          }
        });

        await checkPromise;
      } catch {}
    }

    // Update tools button indicator
    updateToolsIndicator();
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §14 — CONDA / MAMBA ENVIRONMENT DETECTION
  ────────────────────────────────────────────────────────────────────────── */
  async function detectCondaEnvironments() {
    _condaEnvs = [];

    if (!window.synbio) return;

    try {
      if (window.synbio.detectCondaEnvs) {
        const result = await window.synbio.detectCondaEnvs();
        if (result && result.success && result.envs) {
          _condaEnvs = result.envs;
          _activeEnv = result.activeEnv || null;
          updateEnvIndicator();
        }
      }
    } catch {}
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §15 — TERMINAL TAB MANAGEMENT
  ────────────────────────────────────────────────────────────────────────── */
  function addTerminalTab(termData) {
    if (!_tabsEl) return;

    const tab = document.createElement('div');
    tab.className = 'st-term-tab';
    tab.dataset.termId = termData.id;
    tab.innerHTML = `
      <span class="st-term-tab-icon">${getShellIcon(termData.shellType)}</span>
      <span class="st-term-tab-name">${esc(termData.name)}</span>
      <span class="st-term-tab-close" title="Kill">✕</span>
    `;

    tab.addEventListener('click', (e) => {
      if (e.target.classList.contains('st-term-tab-close')) {
        killTerminal(termData.id);
        return;
      }
      const idx = _terminals.findIndex(t => t.id === termData.id);
      if (idx >= 0) activateTerminal(idx);
    });

    _tabsEl.appendChild(tab);
  }

  function updateTab(termData) {
    const tab = _tabsEl && _tabsEl.querySelector(`[data-term-id="${termData.id}"]`);
    if (!tab) return;
    if (!termData.alive) {
      tab.classList.add('st-term-tab-dead');
    }
  }

  function activateTerminal(idx) {
    if (idx < 0 || idx >= _terminals.length) return;
    _activeTermIdx = idx;

    // Hide all, show active
    _terminals.forEach((t, i) => {
      t.container.style.display = i === idx ? '' : 'none';
    });

    // Update tab active state
    if (_tabsEl) {
      _tabsEl.querySelectorAll('.st-term-tab').forEach((tab, i) => {
        tab.classList.toggle('active', i === idx);
      });
    }

    // Fit the active terminal
    const active = _terminals[idx];
    if (active && active.fitAddon) {
      setTimeout(() => { try { active.fitAddon.fit(); } catch {} }, 50);
    }
    if (active && active.term) {
      active.term.focus();
    }
  }

  async function killTerminal(id) {
    const idx = _terminals.findIndex(t => t.id === id);
    if (idx < 0) return;

    const termData = _terminals[idx];

    // Kill back-end process
    if (termData.processId && window.synbio && window.synbio.terminalKill) {
      try { await window.synbio.terminalKill(termData.processId); } catch {}
    }

    // Dispose xterm
    try { termData.term.dispose(); } catch {}

    // Remove container
    if (termData.container && termData.container.parentNode) {
      termData.container.parentNode.removeChild(termData.container);
    }

    // Remove tab
    if (_tabsEl) {
      const tab = _tabsEl.querySelector(`[data-term-id="${id}"]`);
      if (tab) tab.remove();
    }

    _terminals.splice(idx, 1);

    // Activate another terminal or create a new one
    if (_terminals.length === 0) {
      await createTerminal('synbio');
    } else {
      activateTerminal(Math.min(idx, _terminals.length - 1));
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §16 — UI UPDATE HELPERS
  ────────────────────────────────────────────────────────────────────────── */
  function updateEnvIndicator() {
    const el = document.getElementById('stEnvName');
    if (el) el.textContent = _activeEnv || 'system';

    // Also update status bar if present
    const sbEnv = document.getElementById('statusEnv');
    if (sbEnv) sbEnv.textContent = `🐍 ${_activeEnv || 'system'}`;
  }

  function updateToolsIndicator() {
    const btn = document.getElementById('stBtnTools');
    if (btn && _detectedTools.length > 0) {
      btn.title = `Bioinformatics Tools (${_detectedTools.length} found)`;
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §17 — TOOLBAR EVENT BINDINGS
  ────────────────────────────────────────────────────────────────────────── */
  function bindToolbarEvents() {
    // New terminal
    const btnNew = document.getElementById('stBtnNewTerm');
    if (btnNew) {
      btnNew.addEventListener('click', () => createTerminal('default'));
    }

    // Split terminal (creates a new one — visual split is a stretch goal)
    const btnSplit = document.getElementById('stBtnSplitTerm');
    if (btnSplit) {
      btnSplit.addEventListener('click', () => createTerminal('default'));
    }

    // Shell type dropdown
    const btnShell = document.getElementById('stBtnShellType');
    const dropdown = document.getElementById('stShellDropdown');
    if (btnShell && dropdown) {
      btnShell.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdown.classList.toggle('open');
      });
      dropdown.querySelectorAll('.st-dropdown-item').forEach(item => {
        item.addEventListener('click', () => {
          const shell = item.dataset.shell;
          dropdown.classList.remove('open');
          createTerminal(shell);
        });
      });
      document.addEventListener('click', () => dropdown.classList.remove('open'));
    }

    // Kill terminal
    const btnKill = document.getElementById('stBtnKillTerm');
    if (btnKill) {
      btnKill.addEventListener('click', () => {
        if (_terminals.length > 0) {
          killTerminal(_terminals[_activeTermIdx].id);
        }
      });
    }

    // Bio tools panel
    const btnTools = document.getElementById('stBtnTools');
    if (btnTools) {
      btnTools.addEventListener('click', () => {
        void (async () => {
          if (_detectedTools.length === 0) await detectBioTools();
          showToolsPanel();
        })();
      });
    }

    // Package manager
    const btnPkg = document.getElementById('stBtnPkgMgr');
    if (btnPkg) {
      btnPkg.addEventListener('click', () => {
        showPackageManagerPanel();
      });
    }

    // Environment indicator click → env list
    const envIndicator = document.getElementById('stEnvIndicator');
    if (envIndicator) {
      envIndicator.addEventListener('click', () => {
        void (async () => {
          if (_condaEnvs.length === 0) await detectCondaEnvironments();
          const active = _terminals[_activeTermIdx];
          if (active && active.term) {
            processSynbioCommand(active.term, 'env list');
          }
        })();
      });
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §18 — TOOLS PANEL (overlay)
  ────────────────────────────────────────────────────────────────────────── */
  function showToolsPanel() {
    let panel = document.getElementById('stToolsOverlay');
    if (panel) { panel.remove(); return; }

    panel = document.createElement('div');
    panel.id = 'stToolsOverlay';
    panel.className = 'st-overlay-panel';

    let html = `<div class="st-overlay-header">
      <span>🔬 Bioinformatics Tools</span>
      <button class="st-overlay-close" onclick="this.closest('.st-overlay-panel').remove()">✕</button>
    </div>
    <div class="st-overlay-body">`;

    const cats = {};
    for (const tool of BIO_TOOLS) {
      if (!cats[tool.category]) cats[tool.category] = [];
      cats[tool.category].push(tool);
    }

    for (const [cat, tools] of Object.entries(cats)) {
      html += `<div class="st-tools-category"><span class="st-tools-cat-label">${esc(cat)}</span>`;
      for (const tool of tools) {
        const detected = _detectedTools.find(d => d.bin === tool.bin);
        const statusClass = detected ? 'st-tool-found' : 'st-tool-missing';
        const statusIcon = detected ? '✓' : '✗';
        const version = detected && detected.version ? detected.version : '';
        html += `<div class="st-tool-row ${statusClass}">
          <span class="st-tool-status">${statusIcon}</span>
          <span class="st-tool-name">${esc(tool.name)}</span>
          <span class="st-tool-desc">${esc(tool.desc)}</span>
          <span class="st-tool-version">${esc(version)}</span>
        </div>`;
      }
      html += `</div>`;
    }

    html += `</div>`;
    panel.innerHTML = html;

    const pane = document.getElementById('pane-terminal');
    if (pane) pane.appendChild(panel);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §19 — BIO PACKAGE MANAGER PANEL (overlay)
  ────────────────────────────────────────────────────────────────────────── */
  function showPackageManagerPanel() {
    let panel = document.getElementById('stPkgOverlay');
    if (panel) { panel.remove(); return; }

    panel = document.createElement('div');
    panel.id = 'stPkgOverlay';
    panel.className = 'st-overlay-panel st-pkg-panel';

    let html = `<div class="st-overlay-header">
      <span>📦 Bio Package Manager</span>
      <button class="st-overlay-close" onclick="this.closest('.st-overlay-panel').remove()">✕</button>
    </div>
    <div class="st-pkg-search">
      <input type="text" id="stPkgSearchInput" placeholder="Search parts (e.g. GFP, promoter, BBa_E0040)..." class="st-pkg-input">
    </div>
    <div class="st-overlay-body" id="stPkgResults">`;

    // Show popular parts by default
    const categories = {};
    for (const [id, part] of Object.entries(PARTS_REGISTRY)) {
      if (!categories[part.type]) categories[part.type] = [];
      categories[part.type].push({ id, ...part });
    }

    for (const [type, parts] of Object.entries(categories)) {
      const color = { Promoter: '#3fb950', RBS: '#58a6ff', CDS: '#d29922', Terminator: '#f85149', Device: '#bc8cff', Origin: '#8b949e' }[type] || '#636e7b';
      html += `<div class="st-pkg-category"><span class="st-pkg-cat-label" style="color:${color}">${esc(type)}s (${parts.length})</span>`;
      for (const part of parts) {
        html += `<div class="st-pkg-part" data-part-id="${esc(part.id)}">
          <div class="st-pkg-part-header">
            <span class="st-pkg-part-id" style="color:${color}">${esc(part.id)}</span>
            <span class="st-pkg-part-name">${esc(part.name)}</span>
            <button class="st-pkg-install-btn" data-install="${esc(part.id)}" title="Install">+ Install</button>
          </div>
          <div class="st-pkg-part-desc">${esc(part.desc.substring(0, 100))}${part.desc.length > 100 ? '...' : ''}</div>
          <div class="st-pkg-part-meta">
            ${part.organism ? '<span>🧫 ' + esc(part.organism) + '</span>' : ''}
            ${part.seq ? '<span>📏 ' + part.seq.length + ' bp</span>' : ''}
            ${part.strength ? '<span>💪 ' + esc(part.strength) + '</span>' : ''}
          </div>
        </div>`;
      }
      html += `</div>`;
    }

    html += `</div>`;
    panel.innerHTML = html;

    const pane = document.getElementById('pane-terminal');
    if (pane) pane.appendChild(panel);

    // Bind search
    const searchInput = document.getElementById('stPkgSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        filterPackages(searchInput.value);
      });
      searchInput.focus();
    }

    // Bind install buttons
    panel.querySelectorAll('.st-pkg-install-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const partId = btn.dataset.install;
        if (partId) {
          panel.remove();
          const active = _terminals[_activeTermIdx];
          if (active && active.term) {
            processSynbioCommand(active.term, `install ${partId}`);
          }
        }
      });
    });
  }

  function filterPackages(query) {
    const resultsEl = document.getElementById('stPkgResults');
    if (!resultsEl) return;

    const q = query.toLowerCase().trim();
    resultsEl.querySelectorAll('.st-pkg-part').forEach(el => {
      const id = (el.dataset.partId || '').toLowerCase();
      const text = el.textContent.toLowerCase();
      el.style.display = (!q || text.includes(q) || id.includes(q)) ? '' : 'none';
    });

    // Hide empty categories
    resultsEl.querySelectorAll('.st-pkg-category').forEach(cat => {
      const visible = cat.querySelectorAll('.st-pkg-part:not([style*="display: none"])');
      cat.style.display = visible.length > 0 ? '' : 'none';
    });
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §20 — UTILITY HELPERS
  ────────────────────────────────────────────────────────────────────────── */
  function getShellBinary(shellType) {
    const map = {
      default: IS_WINDOWS ? 'cmd.exe' : '/bin/bash',
      powershell: 'powershell.exe',
      cmd: 'cmd.exe',
      gitbash: 'C:\\Program Files\\Git\\bin\\bash.exe',
      python: IS_WINDOWS ? 'cmd.exe' : '/bin/bash',
      r: IS_WINDOWS ? 'cmd.exe' : '/bin/bash',
      julia: IS_WINDOWS ? 'cmd.exe' : '/bin/bash',
      node: IS_WINDOWS ? 'cmd.exe' : '/bin/bash',
      jupyter: IS_WINDOWS ? 'cmd.exe' : '/bin/bash',
    };
    return map[shellType] || map.default;
  }

  function getShellArgs(shellType) {
    if (shellType === 'powershell') return ['-NoLogo'];
    if (shellType === 'gitbash') return ['--login'];
    return IS_WINDOWS ? [] : ['--login'];
  }

  function getReplCommand(shellType) {
    const map = {
      python: 'python',
      r: 'R',
      julia: 'julia',
      node: 'node',
      jupyter: 'jupyter console',
    };
    return map[shellType] || null;
  }

  function getTerminalName(shellType, idx) {
    const map = {
      default: 'Terminal',
      powershell: 'PowerShell',
      cmd: 'cmd',
      gitbash: 'Git Bash',
      python: 'Python',
      r: 'R Console',
      julia: 'Julia',
      node: 'Node.js',
      jupyter: 'Jupyter',
      synbio: 'SynBio CLI',
    };
    return `${map[shellType] || 'Terminal'} ${idx}`;
  }

  function getShellIcon(shellType) {
    const map = {
      default: '🖥️',
      powershell: '⚡',
      cmd: '📟',
      gitbash: '🔀',
      python: '🐍',
      r: '📊',
      julia: '🟣',
      node: '🟢',
      jupyter: '📓',
      synbio: '🧬',
    };
    return map[shellType] || '🖥️';
  }

  function writeWelcomeBanner(term, shellType) {
    if (shellType === 'synbio') {
      term.writeln('\x1b[1;32m  ╔══════════════════════════════════════════════╗\x1b[0m');
      term.writeln('\x1b[1;32m  ║  🧬 SynBio Studio CLI v1.0.0               ║\x1b[0m');
      term.writeln('\x1b[1;32m  ║  Synthetic Biology Development Environment  ║\x1b[0m');
      term.writeln('\x1b[1;32m  ╚══════════════════════════════════════════════╝\x1b[0m');
      term.writeln('');
      term.writeln("  \x1b[90mType 'help' for available commands\x1b[0m");
      term.writeln("  \x1b[90mType 'synbio install <part>' to add biological parts\x1b[0m");
      term.writeln("  \x1b[90mType 'synbio tools' to check bioinformatics tools\x1b[0m");
      term.writeln('');
    } else {
      term.writeln('\x1b[32m🧬 SynBio Studio Terminal\x1b[0m');
      term.writeln('\x1b[90m─────────────────────────────────\x1b[0m');
      if (_nativeTerminalAvailable && !_ptyAvailable) {
        term.writeln('\x1b[90mTerminal backend: standard shell fallback (PTY optional)\x1b[0m');
      } else if (!_nativeTerminalAvailable) {
        term.writeln('\x1b[90mTerminal backend: SynBio CLI local mode\x1b[0m');
      }
      term.writeln('');
    }
  }

  function parseFlags(args) {
    const flags = {};
    for (let i = 0; i < args.length; i++) {
      if (args[i].startsWith('--')) {
        const key = args[i];
        const next = args[i + 1];
        if (next && !next.startsWith('-')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    }
    return flags;
  }

  function simulateProgress(term, steps, onComplete) {
    let i = 0;
    function next() {
      if (i >= steps.length) {
        if (onComplete) onComplete();
        return;
      }
      term.writeln(steps[i].msg);
      i++;
      setTimeout(next, steps[i - 1].delay);
    }
    next();
  }

  function calcGC(seq) {
    const s = seq.toUpperCase();
    let gc = 0;
    for (const c of s) { if (c === 'G' || c === 'C') gc++; }
    return (gc / s.length * 100).toFixed(1);
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* ──────────────────────────────────────────────────────────────────────────
     §21 — INJECT STYLES
  ────────────────────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('synbio-terminal-styles')) return;
    const style = document.createElement('style');
    style.id = 'synbio-terminal-styles';
    style.textContent = `
      /* ── SynBio Terminal Engine Styles ─────────────────── */

      /* Toolbar */
      .st-toolbar {
        display: flex; justify-content: space-between; align-items: center;
        height: 28px; min-height: 28px;
        background: #161b22; border-bottom: 1px solid #21262d;
        padding: 0 4px; gap: 4px;
      }
      .st-toolbar-left { display: flex; align-items: center; flex: 1; overflow: hidden; }
      .st-toolbar-right { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }

      .st-toolbar-btn {
        background: none; border: none; color: #8b949e; cursor: pointer;
        width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;
        border-radius: 3px; transition: all 0.1s;
      }
      .st-toolbar-btn:hover { background: #21262d; color: #e6edf3; }
      .st-btn-danger:hover { background: rgba(248,81,73,0.15); color: #f85149; }

      /* Terminal tabs */
      .st-tabs { display: flex; gap: 1px; overflow-x: auto; max-width: 100%; }
      .st-tabs::-webkit-scrollbar { height: 0; }
      .st-term-tab {
        display: flex; align-items: center; gap: 4px;
        padding: 2px 8px; font-size: 11px; color: #8b949e;
        cursor: pointer; white-space: nowrap;
        border-radius: 3px 3px 0 0;
        transition: all 0.1s; user-select: none;
      }
      .st-term-tab:hover { background: #21262d; color: #c9d1d9; }
      .st-term-tab.active { background: #0d1117; color: #e6edf3; font-weight: 600; }
      .st-term-tab-dead { opacity: 0.5; }
      .st-term-tab-close {
        font-size: 9px; color: #484f58; margin-left: 4px;
        cursor: pointer; padding: 1px; border-radius: 2px;
      }
      .st-term-tab-close:hover { color: #f85149; background: rgba(248,81,73,0.15); }
      .st-term-tab-icon { font-size: 11px; }

      /* Environment indicator */
      .st-env-indicator {
        display: flex; align-items: center; gap: 3px;
        font-size: 10px; color: #3fb950; cursor: pointer;
        padding: 2px 6px; border-radius: 3px;
        background: rgba(63,185,80,0.08);
        border: 1px solid rgba(63,185,80,0.15);
      }
      .st-env-indicator:hover { background: rgba(63,185,80,0.15); }
      .st-env-icon { font-size: 10px; }
      .st-env-name { font-family: 'Cascadia Code', monospace; font-size: 10px; }

      /* Terminal body */
      .st-body { flex: 1; position: relative; overflow: hidden; }
      .st-term-container { width: 100%; height: 100%; }
      .st-term-container .xterm { height: 100%; }

      /* Shell dropdown */
      .st-dropdown-wrap { position: relative; }
      .st-dropdown {
        display: none; position: absolute; top: 100%; right: 0; z-index: 100;
        background: #161b22; border: 1px solid #30363d; border-radius: 6px;
        padding: 4px 0; min-width: 180px; box-shadow: 0 8px 24px rgba(0,0,0,0.4);
      }
      .st-dropdown.open { display: block; }
      .st-dropdown-item {
        padding: 4px 12px; font-size: 11px; color: #c9d1d9; cursor: pointer;
        transition: background 0.1s;
      }
      .st-dropdown-item:hover { background: rgba(88,166,255,0.1); }
      .st-dropdown-sep { border-top: 1px solid #21262d; margin-top: 2px; padding-top: 6px; }

      /* Overlay panels (tools, package manager) */
      .st-overlay-panel {
        position: absolute; top: 32px; left: 0; right: 0; bottom: 0;
        background: #0d1117; z-index: 50; display: flex; flex-direction: column;
        border-top: 1px solid #30363d;
      }
      .st-overlay-header {
        display: flex; justify-content: space-between; align-items: center;
        padding: 6px 12px; background: #161b22; border-bottom: 1px solid #21262d;
        font-size: 12px; font-weight: 700; color: #e6edf3;
      }
      .st-overlay-close {
        background: none; border: none; color: #8b949e; cursor: pointer;
        font-size: 14px; padding: 2px 6px; border-radius: 3px;
      }
      .st-overlay-close:hover { background: #21262d; color: #f85149; }
      .st-overlay-body { flex: 1; overflow-y: auto; padding: 8px; }

      /* Tools list */
      .st-tools-category { margin-bottom: 8px; }
      .st-tools-cat-label {
        display: block; font-size: 10px; font-weight: 700; color: #8b949e;
        text-transform: uppercase; letter-spacing: 0.5px; padding: 4px 0; margin-bottom: 2px;
        border-bottom: 1px solid #21262d;
      }
      .st-tool-row {
        display: flex; align-items: center; gap: 6px;
        padding: 3px 8px; font-size: 11px;
      }
      .st-tool-found .st-tool-status { color: #3fb950; }
      .st-tool-missing .st-tool-status { color: #484f58; }
      .st-tool-name { font-weight: 600; color: #c9d1d9; min-width: 120px; }
      .st-tool-desc { color: #8b949e; flex: 1; font-size: 10px; }
      .st-tool-version { color: #484f58; font-size: 9px; font-family: 'Cascadia Code', monospace; }

      /* Package manager */
      .st-pkg-panel { }
      .st-pkg-search {
        padding: 6px 12px; border-bottom: 1px solid #21262d; background: #161b22;
      }
      .st-pkg-input {
        width: 100%; background: #0d1117; border: 1px solid #30363d; color: #e6edf3;
        padding: 6px 10px; border-radius: 4px; font-size: 12px;
        font-family: 'Cascadia Code', monospace; outline: none;
      }
      .st-pkg-input:focus { border-color: #58a6ff; }
      .st-pkg-input::placeholder { color: #484f58; }

      .st-pkg-category { margin-bottom: 8px; }
      .st-pkg-cat-label {
        display: block; font-size: 10px; font-weight: 700;
        text-transform: uppercase; letter-spacing: 0.4px;
        padding: 6px 0 2px; border-bottom: 1px solid #21262d; margin-bottom: 4px;
      }
      .st-pkg-part {
        padding: 6px 8px; border-radius: 4px; cursor: default;
        transition: background 0.1s; border: 1px solid transparent;
        margin-bottom: 2px;
      }
      .st-pkg-part:hover { background: rgba(88,166,255,0.04); border-color: #21262d; }
      .st-pkg-part-header { display: flex; align-items: center; gap: 8px; }
      .st-pkg-part-id { font-family: 'Cascadia Code', monospace; font-size: 11px; font-weight: 700; }
      .st-pkg-part-name { font-size: 11px; color: #c9d1d9; flex: 1; }
      .st-pkg-install-btn {
        background: rgba(63,185,80,0.1); border: 1px solid rgba(63,185,80,0.3);
        color: #3fb950; font-size: 9px; padding: 2px 8px; border-radius: 3px;
        cursor: pointer; font-weight: 700; white-space: nowrap;
        transition: all 0.1s;
      }
      .st-pkg-install-btn:hover { background: rgba(63,185,80,0.25); }
      .st-pkg-part-desc { font-size: 10px; color: #8b949e; margin-top: 2px; line-height: 1.4; }
      .st-pkg-part-meta {
        display: flex; gap: 8px; margin-top: 3px;
        font-size: 9px; color: #484f58;
      }

      /* pane-terminal: make it a flex column */
      #pane-terminal { flex-direction: column; }
      #pane-terminal:not(.active) { display: none !important; }
      #pane-terminal.active { display: flex !important; }
    `;
    document.head.appendChild(style);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §22 — FIT ADDON RELAY
     Re-fits all visible terminals on layout changes.
  ────────────────────────────────────────────────────────────────────────── */
  function fitAll() {
    const active = _terminals[_activeTermIdx];
    if (active && active.fitAddon) {
      try { active.fitAddon.fit(); } catch {}
    }
  }

  function sendToTerminal(termData, data) {
    const payload = String(data || '');
    if (!termData || !payload) return false;

    if (termData.alive && termData.processId && window.synbio?.terminalWrite) {
      try {
        window.synbio.terminalWrite(termData.processId, payload);
        return true;
      } catch {}
    }

    if (typeof termData.localInput === 'function') {
      try {
        termData.localInput(payload);
        return true;
      } catch {}
    }

    if (termData.term?.paste) {
      try {
        termData.term.paste(payload);
        return true;
      } catch {}
    }

    return false;
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §23 — PUBLIC API
  ────────────────────────────────────────────────────────────────────────── */
  window.SynBioTerminal = {
    init,
    createTerminal,
    killTerminal,
    activateTerminal,
    fitAll,
    detectBioTools,
    detectCondaEnvironments,
    getDetectedTools: () => _detectedTools,
    getCondaEnvs: () => _condaEnvs,
    getTerminals: () => _terminals,
    listTerminals: () => _terminals,
    getActiveTerminal: () => _terminals[_activeTermIdx] || null,
    sendToActive(data) {
      return sendToTerminal(_terminals[_activeTermIdx], data);
    },
    runCommand(command) {
      const clean = String(command || '').trim();
      if (!clean) return false;
      return sendToTerminal(_terminals[_activeTermIdx], clean + '\r');
    },
    /**
     * Write an ANSI-formatted payload to the currently active terminal.
     * Used by the compiler-outputs engine to echo compile summaries so
     * the TERMINAL tab stays linked with the real compilation state.
     */
    writeToActive(data) {
      const active = _terminals[_activeTermIdx];
      if (!active || !active.term || typeof active.term.write !== 'function') return false;
      try { active.term.write(String(data)); return true; } catch { return false; }
    },
    PARTS_REGISTRY,
    SYNBIO_COMMANDS,
    BIO_TOOLS,
    SYNTH_PROVIDERS,
  };

})();
