/* ============================================================================
   SynBio Studio — Protein 3D Structure Viewer Engine (protein-structure-engine.js)

   Feature 10.5: Professional 3D protein structure visualization.

   §1  Protein Identity Resolution   – Map CDS names → UniProt IDs
   §2  AlphaFold DB Integration       – Fetch predicted structures (.cif)
   §3  PDB Fallback                   – Fetch experimental structures from RCSB
   §4  Mol* Viewer Integration        – PDBe Molstar plugin (MIT license)
   §5  Domain / Active-Site DB        – Real Pfam, UniProt, PROSITE annotations
   §6  Mutation Annotation Engine     – Known mutations, effects, literature refs
   §7  Structure Coloring Schemes     – pLDDT, domain, hydrophobicity, B-factor
   §8  Hover-to-Preview               – CDS hover triggers structure popup
   §9  Full Panel UI                  – Toolbar, annotation sidebar, details
   §10 CSS Injection
   §11 Public API

   External dependencies (loaded dynamically from CDN):
   - PDBe Molstar Plugin v3.1+ (EBI, MIT license)
     https://www.ebi.ac.uk/pdbe/pdb-component-library/js/pdbe-molstar-plugin-3.1.0.js

   Data sources:
   - AlphaFold Protein Structure DB v4 (Jumper et al., Nature 2021)
     https://alphafold.ebi.ac.uk/
   - RCSB Protein Data Bank (Berman et al., NAR 2000)
     https://www.rcsb.org/
   - UniProt KB (UniProt Consortium, NAR 2023)
     https://www.uniprot.org/
   - Pfam 36.0 (Mistry et al., NAR 2021)
     https://www.ebi.ac.uk/interpro/
   - PROSITE (Sigrist et al., NAR 2013)
     https://prosite.expasy.org/
   ============================================================================ */

window.ProteinStructure = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — PROTEIN IDENTITY RESOLUTION
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Maps CDS/gene names used in SynBio circuits to UniProt accession IDs
  // and AlphaFold model availability.
  //
  // Each entry:
  //   - uniprot:    UniProt KB accession (primary)
  //   - alphafold:  true if AlphaFold model exists
  //   - pdb:        array of known PDB IDs (experimental structures)
  //   - organism:   source organism
  //   - gene:       official gene name
  //   - ec:         EC number (for enzymes)
  //   - length:     amino acid count
  //   - mw:         molecular weight (Da) 
  //   - description: short functional description
  //
  // Source: UniProt 2024_02, RCSB PDB, AlphaFold DB v4
  // ═══════════════════════════════════════════════════════════════════════════

  const PROTEIN_IDENTITY_DB = {
    // ─── Fluorescent proteins ──────────────────────────────────
    'GFP': {
      uniprot: 'P42212', alphafold: true,
      pdb: ['1EMA', '1GFL', '2WUR', '4EUL'],
      organism: 'Aequorea victoria', gene: 'GFP',
      length: 238, mw: 26870,
      description: 'Green fluorescent protein (GFP), β-barrel chromoprotein',
      ec: null,
    },
    'BBa_E0040': {
      uniprot: 'P42212', alphafold: true,
      pdb: ['1EMA', '1GFL'],
      organism: 'Aequorea victoria', gene: 'GFP',
      length: 238, mw: 26870,
      description: 'GFPmut3b — iGEM standard GFP (S65G, S72A mutations)',
      ec: null,
    },
    'mCherry': {
      uniprot: 'X5DSL3', alphafold: true,
      pdb: ['2H5Q'],
      organism: 'Synthetic (Discosoma sp. derivative)', gene: 'mCherry',
      length: 236, mw: 26722,
      description: 'mCherry — monomeric red fluorescent protein (DsRed derivative)',
      ec: null,
    },
    'RFP': {
      uniprot: 'Q9U6Y8', alphafold: true,
      pdb: ['2VAD', '2H5Q'],
      organism: 'Discosoma sp.', gene: 'DsRed',
      length: 225, mw: 25428,
      description: 'mRFP1 — monomeric red fluorescent protein',
      ec: null,
    },
    'CFP': {
      uniprot: 'P42212', alphafold: true,
      pdb: ['2WSN', '1OXD'],
      organism: 'Aequorea victoria (engineered)', gene: 'ECFP',
      length: 238, mw: 26884,
      description: 'ECFP — enhanced cyan fluorescent protein (Y66W)',
      ec: null,
    },
    'YFP': {
      uniprot: 'P42212', alphafold: true,
      pdb: ['1YFP', '3V3D'],
      organism: 'Aequorea victoria (engineered)', gene: 'EYFP',
      length: 238, mw: 26906,
      description: 'EYFP — enhanced yellow fluorescent protein (T203Y)',
      ec: null,
    },

    // ─── Enzymes / resistance markers ──────────────────────────
    'LacZ': {
      uniprot: 'P00722', alphafold: true,
      pdb: ['1DP0', '4V40', '6CVM'],
      organism: 'Escherichia coli K-12', gene: 'lacZ',
      length: 1024, mw: 116353,
      description: 'β-galactosidase — hydrolyzes lactose to glucose + galactose',
      ec: '3.2.1.23',
    },
    'LacZ_alpha': {
      uniprot: 'P00722', alphafold: true,
      pdb: ['1DP0'],
      organism: 'Escherichia coli K-12', gene: 'lacZ',
      length: 68, mw: 7608,
      description: 'β-galactosidase α-peptide (blue/white screening)',
      ec: '3.2.1.23',
    },
    'KanR': {
      uniprot: 'P00552', alphafold: true,
      pdb: ['1L8T'],
      organism: 'Tn903 transposon', gene: 'aph(3\')-IIIa',
      length: 271, mw: 30656,
      description: 'Aminoglycoside 3\'-phosphotransferase — kanamycin resistance',
      ec: '2.7.1.95',
    },
    'AmpR': {
      uniprot: 'P62593', alphafold: true,
      pdb: ['1ZG4', '1BTL', '1ERO'],
      organism: 'Tn3 transposon', gene: 'bla(TEM-1)',
      length: 286, mw: 31516,
      description: 'TEM-1 β-lactamase — ampicillin/carbenicillin resistance',
      ec: '3.5.2.6',
    },
    'CamR': {
      uniprot: 'P00483', alphafold: true,
      pdb: ['3CLA', '1PD5'],
      organism: 'Tn9 transposon', gene: 'cat',
      length: 219, mw: 25668,
      description: 'Chloramphenicol acetyltransferase — chloramphenicol resistance',
      ec: '2.3.1.28',
    },

    // ─── Bioluminescent reporters ──────────────────────────────
    'LuxAB': {
      uniprot: 'P07740', alphafold: true,
      pdb: ['1LUC', '3FGC'],
      organism: 'Vibrio fischeri (Aliivibrio fischeri)', gene: 'luxA',
      length: 355, mw: 40164,
      description: 'Alkanal monooxygenase α-chain — bacterial bioluminescence',
      ec: '1.14.14.3',
    },
    'FLuc': {
      uniprot: 'P08659', alphafold: true,
      pdb: ['1LCI', '4G36'],
      organism: 'Photinus pyralis', gene: 'luc',
      length: 550, mw: 60697,
      description: 'Firefly luciferase — bioluminescent ATP assay',
      ec: '1.13.12.7',
    },
    'RLuc': {
      uniprot: 'P27652', alphafold: true,
      pdb: ['2PSJ', '4E5L'],
      organism: 'Renilla reniformis', gene: 'rluc',
      length: 311, mw: 36043,
      description: 'Renilla luciferase — coelenterazine-dependent bioluminescence',
      ec: '1.13.12.5',
    },

    // ─── Regulatory proteins ───────────────────────────────────
    'LacI': {
      uniprot: 'P03023', alphafold: true,
      pdb: ['1LBI', '1EFA', '2PE5', '1TLF'],
      organism: 'Escherichia coli K-12', gene: 'lacI',
      length: 360, mw: 38590,
      description: 'Lac repressor — allosteric transcription factor (IPTG-inducible)',
      ec: null,
    },
    'TetR': {
      uniprot: 'P04483', alphafold: true,
      pdb: ['1QPI', '2TRT', '4AC0'],
      organism: 'Tn10 transposon', gene: 'tetR',
      length: 207, mw: 23358,
      description: 'Tet repressor — tetracycline-responsive DNA-binding protein',
      ec: null,
    },
    'AraC': {
      uniprot: 'P0A9E0', alphafold: true,
      pdb: ['2ARC', '2K9S'],
      organism: 'Escherichia coli K-12', gene: 'araC',
      length: 292, mw: 33390,
      description: 'Arabinose operon regulatory protein — dual activator/repressor',
      ec: null,
    },
    'CI': {
      uniprot: 'P03034', alphafold: true,
      pdb: ['1LMB', '3BDN'],
      organism: 'Enterobacteria phage λ', gene: 'cI',
      length: 236, mw: 26226,
      description: 'Lambda phage CI repressor — lysis/lysogeny switch',
      ec: null,
    },
    'LuxR': {
      uniprot: 'P12746', alphafold: true,
      pdb: [],
      organism: 'Vibrio fischeri', gene: 'luxR',
      length: 250, mw: 28740,
      description: 'LuxR transcriptional activator — AHL-dependent quorum sensing',
      ec: null,
    },
    'LasR': {
      uniprot: 'P25084', alphafold: true,
      pdb: ['2UV0', '3IX3'],
      organism: 'Pseudomonas aeruginosa', gene: 'lasR',
      length: 239, mw: 27224,
      description: 'LasR transcriptional activator — 3OC12-HSL quorum sensing',
      ec: null,
    },
  };

  // Alias map for common alternate names
  const NAME_ALIASES = {
    'gfp': 'GFP', 'egfp': 'GFP', 'gfpmut3': 'GFP', 'gfpmut3b': 'BBa_E0040',
    'sfgfp': 'GFP', 'superfoldergfp': 'GFP',
    'mcherry': 'mCherry', 'rfp': 'RFP', 'mrfp1': 'RFP', 'dsred': 'RFP',
    'cfp': 'CFP', 'ecfp': 'CFP', 'cerulean': 'CFP',
    'yfp': 'YFP', 'eyfp': 'YFP', 'venus': 'YFP', 'citrine': 'YFP',
    'lacz': 'LacZ', 'betagal': 'LacZ', 'lacz_alpha': 'LacZ_alpha',
    'kanr': 'KanR', 'neor': 'KanR', 'nptii': 'KanR', 'kanamycin': 'KanR',
    'ampr': 'AmpR', 'bla': 'AmpR', 'tem1': 'AmpR', 'ampicillin': 'AmpR',
    'camr': 'CamR', 'cat': 'CamR', 'chloramphenicol': 'CamR',
    'luxab': 'LuxAB', 'luxa': 'LuxAB',
    'fluc': 'FLuc', 'fireflyluciferase': 'FLuc', 'luciferase': 'FLuc',
    'rluc': 'RLuc', 'renillaluciferase': 'RLuc',
    'laci': 'LacI', 'lacrepressor': 'LacI',
    'tetr': 'TetR', 'tetrepressor': 'TetR',
    'arac': 'AraC', 'arabinoseregulator': 'AraC',
    'ci': 'CI', 'lambdaci': 'CI', 'lcI': 'CI',
    'luxr': 'LuxR', 'lasr': 'LasR',
    'bba_e0040': 'BBa_E0040',
  };

  /**
   * Resolve a CDS / gene name to a protein identity record.
   *
   * @param {string} name - CDS or gene name (e.g., "GFP", "BBa_E0040", "KanR")
   * @returns {Object|null} PROTEIN_IDENTITY_DB entry or null
   */
  function resolveProtein(name) {
    if (!name) return null;
    // Direct match
    if (PROTEIN_IDENTITY_DB[name]) return { key: name, ...PROTEIN_IDENTITY_DB[name] };
    // Alias match
    const alias = NAME_ALIASES[name.toLowerCase().replace(/[^a-z0-9_]/g, '')];
    if (alias && PROTEIN_IDENTITY_DB[alias]) return { key: alias, ...PROTEIN_IDENTITY_DB[alias] };
    // Fuzzy substring match
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(PROTEIN_IDENTITY_DB)) {
      if (k.toLowerCase().includes(lower) || lower.includes(k.toLowerCase())) {
        return { key: k, ...v };
      }
    }
    return null;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — ALPHAFOLD DB INTEGRATION
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // AlphaFold Protein Structure Database (Jumper et al., Nature 2021;
  // Varadi et al., NAR 2022).
  //
  // API endpoints:
  //   Prediction info: https://alphafold.ebi.ac.uk/api/prediction/{uniprot_id}
  //   Structure (CIF):  https://alphafold.ebi.ac.uk/files/AF-{id}-F1-model_v4.cif
  //   PAE (JSON):      https://alphafold.ebi.ac.uk/files/AF-{id}-F1-predicted_aligned_error_v4.json
  //   pLDDT coloring:  embedded in B-factor column of mmCIF
  //
  // pLDDT confidence thresholds (Jumper et al.):
  //   > 90:  Very high confidence (dark blue)
  //   70–90: Confident (light blue)
  //   50–70: Low confidence (yellow)
  //   < 50:  Very low confidence / disordered (orange)
  // ═══════════════════════════════════════════════════════════════════════════

  const ALPHAFOLD_API = 'https://alphafold.ebi.ac.uk/api/prediction';
  const ALPHAFOLD_FILES = 'https://alphafold.ebi.ac.uk/files';

  /** Build AlphaFold structure URL */
  function getAlphaFoldUrl(uniprotId) {
    return `${ALPHAFOLD_FILES}/AF-${uniprotId}-F1-model_v4.cif`;
  }

  /** Build AlphaFold PAE URL */
  function getAlphaFoldPAEUrl(uniprotId) {
    return `${ALPHAFOLD_FILES}/AF-${uniprotId}-F1-predicted_aligned_error_v4.json`;
  }

  /** Fetch AlphaFold prediction metadata */
  async function fetchAlphaFoldInfo(uniprotId) {
    try {
      const resp = await fetch(`${ALPHAFOLD_API}/${uniprotId}`);
      if (!resp.ok) return null;
      const data = await resp.json();
      return Array.isArray(data) ? data[0] : data;
    } catch (e) {
      console.warn(`[ProteinStructure] AlphaFold API error for ${uniprotId}:`, e.message);
      return null;
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — PDB FALLBACK (Experimental Structures)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // When AlphaFold structure is unavailable, fall back to experimental
  // structures from RCSB PDB.
  //
  // RCSB API: https://data.rcsb.org/rest/v1/core/entry/{pdb_id}
  // Structure file: https://files.rcsb.org/download/{pdb_id}.cif
  // ═══════════════════════════════════════════════════════════════════════════

  const RCSB_API = 'https://data.rcsb.org/rest/v1/core/entry';
  const RCSB_FILES = 'https://files.rcsb.org/download';

  function getPdbUrl(pdbId) {
    return `${RCSB_FILES}/${pdbId.toUpperCase()}.cif`;
  }

  async function fetchPdbInfo(pdbId) {
    try {
      const resp = await fetch(`${RCSB_API}/${pdbId.toUpperCase()}`);
      if (!resp.ok) return null;
      return await resp.json();
    } catch (e) {
      console.warn(`[ProteinStructure] RCSB API error for ${pdbId}:`, e.message);
      return null;
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — MOL* VIEWER INTEGRATION (PDBe Molstar Plugin)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Mol* (Sehnal et al., NAR 2021) is the official 3D viewer of RCSB PDB
  // and PDBe. Released under MIT license.
  //
  // We use the PDBe Molstar web component (maintained by EMBL-EBI) which
  // wraps Mol* with a simplified API.
  //
  // CDN resources:
  //   JS:  https://www.ebi.ac.uk/pdbe/pdb-component-library/js/pdbe-molstar-plugin-3.1.0.js
  //   CSS: https://www.ebi.ac.uk/pdbe/pdb-component-library/css/pdbe-molstar-light-3.1.0.css
  //
  // API:
  //   new PDBeMolstarPlugin()
  //   .render(element, { moleculeId, customData, ... })
  //   .visual.select(selection)
  //   .visual.highlight(selection)
  //   .visual.clearHighlight()
  //   .visual.update(options)
  // ═══════════════════════════════════════════════════════════════════════════

  const MOLSTAR_CDN_JS = 'https://www.ebi.ac.uk/pdbe/pdb-component-library/js/pdbe-molstar-plugin-3.1.0.js';
  const MOLSTAR_CDN_CSS = 'https://www.ebi.ac.uk/pdbe/pdb-component-library/css/pdbe-molstar-light-3.1.0.css';

  let _molstarLoaded = false;
  let _molstarLoadPromise = null;

  /**
   * Dynamically load PDBe Molstar from CDN.
   * Returns a promise that resolves when the library is ready.
   */
  function loadMolstar() {
    if (_molstarLoaded && window.PDBeMolstarPlugin) {
      return Promise.resolve();
    }
    if (_molstarLoadPromise) return _molstarLoadPromise;

    _molstarLoadPromise = new Promise((resolve, reject) => {
      // Load CSS
      if (!document.getElementById('pdbe-molstar-css')) {
        const link = document.createElement('link');
        link.id = 'pdbe-molstar-css';
        link.rel = 'stylesheet';
        link.href = MOLSTAR_CDN_CSS;
        document.head.appendChild(link);
      }

      // Load JS
      if (!document.getElementById('pdbe-molstar-js')) {
        const script = document.createElement('script');
        script.id = 'pdbe-molstar-js';
        script.src = MOLSTAR_CDN_JS;
        script.onload = () => {
          _molstarLoaded = true;
          _log('Mol* (PDBe Molstar) cargado ✓', 'success');
          resolve();
        };
        script.onerror = () => {
          _molstarLoadPromise = null;
          _log('Error cargando Mol* — modo offline activado', 'warning');
          reject(new Error('PDBe Molstar CDN load failed'));
        };
        document.head.appendChild(script);
      } else {
        // Script tag exists but may still be loading
        const existing = document.getElementById('pdbe-molstar-js');
        existing.addEventListener('load', () => { _molstarLoaded = true; resolve(); });
        existing.addEventListener('error', () => reject(new Error('PDBe Molstar load failed')));
      }
    });

    return _molstarLoadPromise;
  }

  /** Mol* viewer wrapper */
  class MolstarViewer {
    constructor(containerEl) {
      this.container = containerEl;
      this.plugin = null;
      this.currentProtein = null;
      this._isLoading = false;
      this._annotations = [];
    }

    async init() {
      await loadMolstar();
      if (window.PDBeMolstarPlugin) {
        this.plugin = new window.PDBeMolstarPlugin();
      }
    }

    /**
     * Load a protein structure into the viewer.
     *
     * @param {Object} protein - Resolved protein identity record
     * @param {Object} opts - { source: 'alphafold'|'pdb', pdbId, colorScheme }
     */
    async loadStructure(protein, opts = {}) {
      if (!this.plugin) await this.init();
      if (!this.plugin) {
        _log('Mol* no disponible — verifica conexión a internet', 'error');
        return false;
      }

      this._isLoading = true;
      this.currentProtein = protein;
      this._annotations = [];

      const source = opts.source || 'alphafold';
      const options = {
        hideControls: false,
        hideCanvasControls: ['selection', 'animation', 'controlToggle', 'controlInfo'],
        bgColor: { r: 13, g: 17, b: 23 },  // Match SynBio Studio dark theme
        landscape: true,
        reactive: true,
        sequencePanel: true,
      };

      try {
        if (source === 'alphafold' && protein.alphafold) {
          options.customData = {
            url: getAlphaFoldUrl(protein.uniprot),
            format: 'cif',
          };
          options.alphafoldView = true;
        } else if (protein.pdb && protein.pdb.length > 0) {
          const pdbId = opts.pdbId || protein.pdb[0];
          options.moleculeId = pdbId.toLowerCase();
        } else if (protein.uniprot) {
          // Try AlphaFold even if not flagged
          options.customData = {
            url: getAlphaFoldUrl(protein.uniprot),
            format: 'cif',
          };
          options.alphafoldView = true;
        } else {
          _log(`No hay estructura disponible para ${protein.key}`, 'warning');
          this._isLoading = false;
          return false;
        }

        this.plugin.render(this.container, options);
        this._isLoading = false;

        // Load annotations after structure loads (delayed for Mol* init)
        setTimeout(() => this._applyAnnotations(protein), 2000);

        _log(`Estructura 3D cargada: ${protein.key} (${source === 'alphafold' ? 'AlphaFold' : 'PDB'})`, 'success');
        return true;
      } catch (e) {
        this._isLoading = false;
        _log(`Error cargando estructura: ${e.message}`, 'error');
        return false;
      }
    }

    /**
     * Apply domain, active site, and mutation annotations to the viewer.
     */
    async _applyAnnotations(protein) {
      if (!this.plugin || !this.plugin.visual) return;

      const annotations = await getAnnotations(protein.key, protein.uniprot);
      this._annotations = annotations;

      // Highlight domains
      try {
        for (const ann of annotations) {
          if (ann.type === 'domain' || ann.type === 'active_site' || ann.type === 'mutation') {
            const colorRgb = _hexToRgb(ann.color || '#58a6ff');
            this.plugin.visual.select({
              data: [{
                start_residue_number: ann.start,
                end_residue_number: ann.end,
                struct_asym_id: 'A',
                color: colorRgb,
                focus: false,
              }],
              nonSelectedColor: null,
            });
          }
        }
      } catch (e) {
        // Mol* API may not be fully ready
        console.warn('[ProteinStructure] Annotation apply deferred:', e.message);
      }
    }

    /**
     * Highlight a specific residue range.
     */
    highlightResidues(start, end, color) {
      if (!this.plugin || !this.plugin.visual) return;
      try {
        const rgb = _hexToRgb(color || '#58a6ff');
        this.plugin.visual.highlight({
          data: [{
            start_residue_number: start,
            end_residue_number: end,
            struct_asym_id: 'A',
            color: rgb,
          }],
        });
      } catch (e) { /* */ }
    }

    clearHighlight() {
      if (!this.plugin || !this.plugin.visual) return;
      try { this.plugin.visual.clearHighlight(); } catch (e) { /* */ }
    }

    /**
     * Change coloring scheme.
     * @param {string} scheme - 'plddt'|'domain'|'hydrophobicity'|'secondary'|'chain'
     */
    setColorScheme(scheme) {
      if (!this.plugin || !this.plugin.visual) return;
      try {
        const colorMap = {
          'plddt': { alphafoldView: true },
          'chain': { highlightColor: null },
          'default': {},
        };
        this.plugin.visual.update(colorMap[scheme] || {});
      } catch (e) { /* */ }
    }

    getAnnotations() {
      return this._annotations;
    }

    destroy() {
      if (this.plugin) {
        try { this.plugin.clear(); } catch (e) { /* */ }
        this.plugin = null;
      }
      this.container.innerHTML = '';
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — DOMAIN / ACTIVE SITE / BINDING SITE DATABASE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Comprehensive annotations for proteins commonly used in synthetic biology.
  // Each annotation includes:
  //   - type: 'domain' | 'active_site' | 'binding_site' | 'motif' |
  //           'signal_peptide' | 'disulfide' | 'modified_residue'
  //   - name, start, end (1-based residue numbers)
  //   - pfam / prosite / interpro ID
  //   - color (for visualization)
  //   - evidence: ECO code + reference
  //
  // Source: UniProt 2024_02, Pfam 36.0, InterPro 96.0, PROSITE 2024_01
  // ═══════════════════════════════════════════════════════════════════════════

  const ANNOTATION_DB = {
    'GFP': [
      { type: 'domain', name: 'GFP β-barrel', start: 6, end: 229, pfam: 'PF01353', interpro: 'IPR009017',
        color: '#3fb950', desc: '11-stranded β-barrel enclosing chromophore', evidence: 'ECO:0000269|PubMed:8703075' },
      { type: 'active_site', name: 'Chromophore (Ser65-Tyr66-Gly67)', start: 65, end: 67, prosite: 'PS51353',
        color: '#ffd43b', desc: 'Autocatalytic post-translational cyclization → 4-(p-hydroxybenzylidene)-5-imidazolinone',
        evidence: 'ECO:0000269|PubMed:8703075' },
      { type: 'binding_site', name: 'Thr203 (spectral tuning)', start: 203, end: 203,
        color: '#79c0ff', desc: 'T203 hydrogen bonds to chromophore Tyr66 — mutated to Y in YFP for π-stacking',
        evidence: 'ECO:0000269|PubMed:8756328' },
      { type: 'motif', name: 'β-strand 7 (central)', start: 118, end: 128,
        color: '#8b949e', desc: 'Central β-strand carrying chromophore, threading through barrel',
        evidence: 'ECO:0000305|PubMed:8703075' },
      { type: 'modified_residue', name: 'Chromophore Tyr66', start: 66, end: 66,
        color: '#e3b341', desc: 'Dehydrotyrosine — part of 4-(p-hydroxybenzylidene)-5-imidazolinone chromophore' },
    ],
    'BBa_E0040': [
      { type: 'domain', name: 'GFP β-barrel', start: 6, end: 229, pfam: 'PF01353',
        color: '#3fb950', desc: 'GFPmut3b variant β-barrel' },
      { type: 'active_site', name: 'Chromophore (Gly65-Tyr66-Gly67)', start: 65, end: 67,
        color: '#ffd43b', desc: 'S65G mutation — altered excitation spectrum vs wild-type' },
    ],
    'mCherry': [
      { type: 'domain', name: 'DsRed β-barrel', start: 6, end: 228, pfam: 'PF01353', interpro: 'IPR009017',
        color: '#f85149', desc: 'Monomeric β-barrel (DsRed derivative, 7 mutations for monomerization)',
        evidence: 'ECO:0000269|PubMed:15210961' },
      { type: 'active_site', name: 'Chromophore (Met66-Tyr67-Gly68)', start: 66, end: 68,
        color: '#ffd43b', desc: 'Extended conjugation → red emission (587/610 nm Ex/Em)',
        evidence: 'ECO:0000269|PubMed:15210961' },
      { type: 'motif', name: 'N-terminal cap', start: 1, end: 5,
        color: '#6e7681', desc: 'N-terminal residues critical for correct folding and maturation' },
    ],
    'RFP': [
      { type: 'domain', name: 'DsRed/mRFP1 β-barrel', start: 6, end: 220, pfam: 'PF01353',
        color: '#f85149', desc: 'mRFP1 monomeric red barrel — 33 mutations from tetrameric DsRed' },
      { type: 'active_site', name: 'Chromophore (Gln66-Tyr67-Gly68)', start: 66, end: 68,
        color: '#ffd43b', desc: 'DsRed-type chromophore with acylimine extended conjugation' },
    ],
    'CFP': [
      { type: 'domain', name: 'GFP β-barrel (ECFP)', start: 6, end: 229, pfam: 'PF01353',
        color: '#79c0ff', desc: 'ECFP barrel — Y66W mutation for tryptophan chromophore' },
      { type: 'active_site', name: 'Chromophore (Ser65-Trp66-Gly67)', start: 65, end: 67,
        color: '#a5d6ff', desc: 'Tryptophan-based chromophore → blue-shifted emission (433/475 nm)' },
    ],
    'YFP': [
      { type: 'domain', name: 'GFP β-barrel (EYFP)', start: 6, end: 229, pfam: 'PF01353',
        color: '#ffd43b', desc: 'EYFP barrel — T203Y mutation for π-π stacking with chromophore' },
      { type: 'active_site', name: 'Chromophore (Ser65-Tyr66-Gly67)', start: 65, end: 67,
        color: '#e3b341', desc: 'Standard GFP chromophore, red-shifted by T203Y stacking (514/527 nm)' },
      { type: 'binding_site', name: 'Tyr203 (π-stacking)', start: 203, end: 203,
        color: '#ffa657', desc: 'T203Y mutation — aromatic stacking with chromophore phenolate → yellow shift' },
    ],
    'KanR': [
      { type: 'domain', name: 'APH(3\')-IIIa kinase domain', start: 22, end: 253, pfam: 'PF01636', interpro: 'IPR002575',
        color: '#f0883e', desc: 'Aminoglycoside phosphotransferase — transfers γ-phosphate from ATP to 3\'-OH of kanamycin',
        evidence: 'ECO:0000269|PubMed:8611550' },
      { type: 'active_site', name: 'Asp190 (catalytic)', start: 190, end: 190,
        color: '#f85149', desc: 'Catalytic aspartate — proton acceptor in phosphotransfer',
        evidence: 'ECO:0000269|PubMed:8611550' },
      { type: 'binding_site', name: 'ATP binding pocket', start: 32, end: 44,
        color: '#58a6ff', desc: 'Gly-rich loop — ATP γ-phosphate coordination' },
      { type: 'binding_site', name: 'Kanamycin binding', start: 200, end: 230,
        color: '#bc8cff', desc: 'Aminoglycoside substrate binding cleft' },
    ],
    'AmpR': [
      { type: 'signal_peptide', name: 'Sec signal peptide', start: 1, end: 23,
        color: '#6e7681', desc: 'Periplasmic export signal — cleaved by signal peptidase I',
        evidence: 'ECO:0000269|PubMed:6323448' },
      { type: 'domain', name: 'TEM-1 β-lactamase', start: 26, end: 283, pfam: 'PF00144', interpro: 'IPR001466',
        color: '#ff7b72', desc: 'Class A serine β-lactamase (Ambler classification)',
        evidence: 'ECO:0000269|PubMed:9761903' },
      { type: 'active_site', name: 'Ser70 (catalytic nucleophile)', start: 70, end: 70,
        color: '#f85149', desc: 'Catalytic serine — acyl-enzyme intermediate with β-lactam ring',
        evidence: 'ECO:0000269|PubMed:9761903' },
      { type: 'active_site', name: 'Lys73 (general base)', start: 73, end: 73,
        color: '#da3633', desc: 'Activates Ser70 water for deacylation step' },
      { type: 'active_site', name: 'Glu166 (general base)', start: 166, end: 166,
        color: '#da3633', desc: 'Deacylation step — activates water molecule for hydrolysis',
        evidence: 'ECO:0000269|PubMed:9761903' },
      { type: 'binding_site', name: 'Ω-loop (substrate pocket)', start: 161, end: 179,
        color: '#bc8cff', desc: 'Ω-loop forms substrate binding cavity wall — mutations here confer ESBL phenotype' },
    ],
    'CamR': [
      { type: 'domain', name: 'Chloramphenicol acetyltransferase', start: 1, end: 219, pfam: 'PF00302',
        color: '#56d364', desc: 'CAT type III trimer — each subunit contributes to 3 active sites',
        evidence: 'ECO:0000269|PubMed:2188735' },
      { type: 'active_site', name: 'His195 (catalytic)', start: 195, end: 195,
        color: '#f85149', desc: 'General base — deprotonates 3-OH of chloramphenicol for acetyl transfer',
        evidence: 'ECO:0000269|PubMed:2188735' },
      { type: 'binding_site', name: 'CoA binding site', start: 140, end: 170,
        color: '#58a6ff', desc: 'Acetyl-CoA donor binding — pantetheine arm projects into active site' },
    ],
    'LacI': [
      { type: 'domain', name: 'HTH DNA-binding domain', start: 1, end: 60, pfam: 'PF00356', interpro: 'IPR000843',
        color: '#3fb950', desc: 'Helix-turn-helix — binds lacO operator DNA (major groove)',
        evidence: 'ECO:0000269|PubMed:8946856' },
      { type: 'domain', name: 'Regulatory core domain', start: 62, end: 333, pfam: 'PF00532', interpro: 'IPR001761',
        color: '#58a6ff', desc: 'Sugar-binding periplasmic domain fold — binds IPTG/allolactose inducer',
        evidence: 'ECO:0000269|PubMed:8946856' },
      { type: 'domain', name: 'Tetramerization helix', start: 340, end: 357,
        color: '#d2a8ff', desc: 'C-terminal leucine minizipper — tetramer interface',
        evidence: 'ECO:0000269|PubMed:8946856' },
      { type: 'binding_site', name: 'IPTG/Inducer binding', start: 70, end: 100,
        color: '#ffd43b', desc: 'Allolactose/IPTG pocket — binding causes allosteric release from DNA' },
      { type: 'active_site', name: 'Recognition helix', start: 17, end: 26,
        color: '#f85149', desc: 'α-helix inserting into major groove of lac operator — sequence-specific contacts' },
    ],
    'TetR': [
      { type: 'domain', name: 'HTH DNA-binding domain', start: 1, end: 63, pfam: 'PF00440', interpro: 'IPR001647',
        color: '#3fb950', desc: 'N-terminal helix-turn-helix — binds tetO operator',
        evidence: 'ECO:0000269|PubMed:10562548' },
      { type: 'domain', name: 'Tetracycline binding domain', start: 64, end: 207, pfam: 'PF00440',
        color: '#58a6ff', desc: 'All-helical regulatory domain — binds [MgTc]+ complex',
        evidence: 'ECO:0000269|PubMed:10562548' },
      { type: 'binding_site', name: 'Tetracycline/Mg²⁺ pocket', start: 86, end: 117,
        color: '#ffd43b', desc: 'Tc-Mg²⁺ coordination — His100, Asn82, Phe86 key contacts' },
      { type: 'active_site', name: 'Recognition helix (α3)', start: 27, end: 37,
        color: '#f85149', desc: 'DNA-reading helix — Arg28, Trp43 are critical for tetO specificity' },
    ],
    'AraC': [
      { type: 'domain', name: 'Arabinose binding domain', start: 2, end: 170, pfam: 'PF02311', interpro: 'IPR003313',
        color: '#58a6ff', desc: 'N-terminal dimerization & L-arabinose binding domain',
        evidence: 'ECO:0000269|PubMed:9218780' },
      { type: 'domain', name: 'HTH DNA-binding domain', start: 175, end: 281, pfam: 'PF12833', interpro: 'IPR020449',
        color: '#3fb950', desc: 'C-terminal dual HTH — binds araI and araO half-sites',
        evidence: 'ECO:0000269|PubMed:9218780' },
      { type: 'binding_site', name: 'L-arabinose pocket', start: 8, end: 24,
        color: '#ffd43b', desc: 'Arabinose sugar binding site — inducer binding triggers conformational switch' },
    ],
    'CI': [
      { type: 'domain', name: 'N-terminal DNA-binding', start: 1, end: 92, pfam: 'PF01381',
        color: '#3fb950', desc: 'HTH domain — binds λ OR/OL operators with cooperative binding',
        evidence: 'ECO:0000269|PubMed:2204035' },
      { type: 'domain', name: 'C-terminal dimerization', start: 132, end: 236, pfam: 'PF09003',
        color: '#58a6ff', desc: 'Dimerization/RecA cleavage domain — SOS response triggers auto-cleavage',
        evidence: 'ECO:0000269|PubMed:2204035' },
      { type: 'active_site', name: 'Ala111-Gly112 (auto-cleavage)', start: 111, end: 112,
        color: '#f85149', desc: 'RecA-stimulated auto-proteolysis site — cleaves in SOS response → prophage induction' },
    ],
    'LuxAB': [
      { type: 'domain', name: 'Bacterial luciferase', start: 1, end: 320, pfam: 'PF00296', interpro: 'IPR011251',
        color: '#ffd43b', desc: '(α/β)₈ TIM barrel — bacterial luciferase α-subunit',
        evidence: 'ECO:0000269|PubMed:8439298' },
      { type: 'active_site', name: 'Cys106 (active center)', start: 106, end: 106,
        color: '#f85149', desc: 'Essential cysteine in active site — proximity to isoalloxazine ring of FMNH₂' },
      { type: 'binding_site', name: 'FMNH₂ binding pocket', start: 222, end: 260,
        color: '#58a6ff', desc: 'Reduced flavin mononucleotide binding site' },
      { type: 'binding_site', name: 'Aldehyde substrate channel', start: 262, end: 290,
        color: '#bc8cff', desc: 'Long-chain aldehyde (decanal) substrate access channel' },
    ],
    'FLuc': [
      { type: 'domain', name: 'Adenylation (N-terminal)', start: 4, end: 420, pfam: 'PF00501',
        color: '#ffd43b', desc: 'Large N-domain — adenylation of D-luciferin with ATP',
        evidence: 'ECO:0000269|PubMed:8799126' },
      { type: 'domain', name: 'C-terminal domain', start: 430, end: 544, pfam: 'PF13193',
        color: '#e3b341', desc: 'Small C-domain — thioester intermediate formation',
        evidence: 'ECO:0000269|PubMed:8799126' },
      { type: 'active_site', name: 'His245 (catalytic)', start: 245, end: 245,
        color: '#f85149', desc: 'Catalytic histidine — activates luciferin carboxylate for adenylation' },
      { type: 'binding_site', name: 'Luciferin binding', start: 218, end: 254,
        color: '#58a6ff', desc: 'D-luciferin substrate pocket — Arg218, Ser347 key contacts' },
      { type: 'binding_site', name: 'ATP binding', start: 340, end: 360,
        color: '#bc8cff', desc: 'ATP/AMP binding site — Mg²⁺-dependent' },
    ],
    'RLuc': [
      { type: 'domain', name: 'α/β-hydrolase luciferase', start: 3, end: 291, pfam: 'PF07859',
        color: '#79c0ff', desc: 'α/β-hydrolase fold — structurally distinct from bacterial/firefly luciferases' },
      { type: 'active_site', name: 'Catalytic triad', start: 110, end: 110,
        color: '#f85149', desc: 'Asp120-His285-Glu144 catalytic triad' },
      { type: 'binding_site', name: 'Coelenterazine pocket', start: 145, end: 185,
        color: '#ffd43b', desc: 'Substrate binding — coelenterazine → coelenteramide + CO₂ + light (480 nm)' },
    ],
    'LasR': [
      { type: 'domain', name: 'AHL-binding domain', start: 18, end: 162, pfam: 'PF03472', interpro: 'IPR005143',
        color: '#58a6ff', desc: 'N-terminal acyl-homoserine lactone binding domain',
        evidence: 'ECO:0000269|PubMed:16855237' },
      { type: 'domain', name: 'HTH DNA-binding domain', start: 169, end: 236, pfam: 'PF00196', interpro: 'IPR000792',
        color: '#3fb950', desc: 'C-terminal LuxR-type HTH — binds las box promoter',
        evidence: 'ECO:0000269|PubMed:16855237' },
      { type: 'binding_site', name: '3OC12-HSL pocket', start: 36, end: 79,
        color: '#ffd43b', desc: 'N-3-oxododecanoyl-homoserine lactone binding site — Trp60, Asp73, Ser129 contacts' },
    ],
    'LuxR': [
      { type: 'domain', name: 'AHL-binding domain', start: 10, end: 156, pfam: 'PF03472',
        color: '#58a6ff', desc: 'N-terminal 3OC6-HSL binding domain' },
      { type: 'domain', name: 'HTH DNA-binding domain', start: 162, end: 230, pfam: 'PF00196',
        color: '#3fb950', desc: 'C-terminal HTH — binds lux box (20 bp inverted repeat)' },
      { type: 'binding_site', name: '3OC6-HSL pocket', start: 30, end: 70,
        color: '#ffd43b', desc: 'Autoinducer binding site' },
    ],
    'LacZ_alpha': [
      { type: 'domain', name: 'β-gal α-peptide', start: 1, end: 68, pfam: 'PF02836',
        color: '#d2a8ff', desc: 'α-complementation fragment — complements ω-fragment for blue/white screening' },
    ],
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — MUTATION ANNOTATION ENGINE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Known mutations in synthetic biology proteins:
  // - Engineered mutations (improved properties)
  // - Resistance mutations (clinical relevance for AmpR)
  // - Functionally characterized residues
  //
  // Each: { position, wt, mut, effect, reference, severity }
  // Source: Primary literature, UniProt variants, ClinVar
  // ═══════════════════════════════════════════════════════════════════════════

  const MUTATION_DB = {
    'GFP': [
      { position: 65, wt: 'S', mut: 'T', effect: 'Enhanced brightness, faster maturation → EGFP', ref: 'Heim et al., Nature 1995', severity: 'beneficial' },
      { position: 65, wt: 'S', mut: 'G', effect: 'Altered excitation peak → GFPmut3b', ref: 'Cormack et al., Gene 1996', severity: 'beneficial' },
      { position: 72, wt: 'S', mut: 'A', effect: 'Enhanced folding at 37°C', ref: 'Cormack et al., Gene 1996', severity: 'beneficial' },
      { position: 203, wt: 'T', mut: 'Y', effect: 'π-stacking → yellow-shifted emission (YFP)', ref: 'Ormö et al., Science 1996', severity: 'beneficial' },
      { position: 66, wt: 'Y', mut: 'W', effect: 'Tryptophan chromophore → cyan emission (CFP)', ref: 'Heim & Tsien, Curr Biol 1996', severity: 'beneficial' },
      { position: 66, wt: 'Y', mut: 'H', effect: 'Histidine chromophore → blue emission (BFP)', ref: 'Heim et al., PNAS 1994', severity: 'beneficial' },
      { position: 145, wt: 'Y', mut: 'F', effect: 'Loss of fluorescence — chromophore environment disrupted', ref: 'Malo et al., BMC Biochem 2006', severity: 'deleterious' },
      { position: 2, wt: 'S', mut: 'R', effect: 'Superfolder GFP mutation 1/6', ref: 'Pédelacq et al., Nat Biotechnol 2006', severity: 'beneficial' },
    ],
    'mCherry': [
      { position: 72, wt: 'K', mut: 'R', effect: 'Monomerization mutation (from DsRed tetramer)', ref: 'Shaner et al., Nat Biotechnol 2004', severity: 'beneficial' },
      { position: 105, wt: 'R', mut: 'E', effect: 'Dimer interface disruption → monomer', ref: 'Shaner et al., 2004', severity: 'beneficial' },
      { position: 163, wt: 'K', mut: 'Q', effect: 'Improved photostability', ref: 'Shaner et al., 2004', severity: 'beneficial' },
      { position: 174, wt: 'S', mut: 'T', effect: 'Enhanced maturation rate', ref: 'Shaner et al., 2004', severity: 'beneficial' },
    ],
    'AmpR': [
      { position: 164, wt: 'R', mut: 'S', effect: 'TEM-2: minor activity change', ref: 'Barthélémy et al., J Antibiot 1988', severity: 'neutral' },
      { position: 164, wt: 'R', mut: 'H', effect: 'TEM-12: ceftazidime hydrolysis (ESBL)', ref: 'Chanal et al., AAC 1992', severity: 'gain-of-function' },
      { position: 238, wt: 'G', mut: 'S', effect: 'TEM-19: expanded-spectrum (ESBL)', ref: 'Petit et al., AAC 1990', severity: 'gain-of-function' },
      { position: 104, wt: 'E', mut: 'K', effect: 'TEM-17: cefotaxime resistance (ESBL)', ref: 'Paul et al., AAC 1989', severity: 'gain-of-function' },
      { position: 69, wt: 'M', mut: 'I', effect: 'Inhibitor-resistant TEM (IRT-1)', ref: 'Belaaouaj et al., AAC 1994', severity: 'gain-of-function' },
      { position: 70, wt: 'S', mut: 'A', effect: 'Catalytic nucleophile knockout — abolishes all activity', ref: 'Strynadka et al., Nature 1992', severity: 'deleterious' },
    ],
    'KanR': [
      { position: 190, wt: 'D', mut: 'N', effect: 'Abolishes phosphotransferase activity → kanamycin sensitive', ref: 'McKay & Wright, J Biol Chem 1995', severity: 'deleterious' },
      { position: 44, wt: 'K', mut: 'A', effect: 'Disrupts ATP binding → loss of resistance', ref: 'Thompson et al., JBC 2002', severity: 'deleterious' },
    ],
    'LacI': [
      { position: 17, wt: 'Y', mut: 'S', effect: 'Reduced DNA binding affinity (~100-fold)', ref: 'Sauer, Nature 1979', severity: 'deleterious' },
      { position: 22, wt: 'R', mut: 'N', effect: 'Loss of operator binding — constitutive expression', ref: 'Müller-Hill, Nature 1966', severity: 'deleterious' },
      { position: 220, wt: 'S', mut: 'F', effect: 'Cannot bind IPTG inducer → non-inducible (lacI^s)', ref: 'Gordon et al., JMB 1988', severity: 'gain-of-function' },
      { position: 274, wt: 'D', mut: 'N', effect: 'Super-repressor — DNA binding insensitive to IPTG', ref: 'Pace et al., TIBS 1997', severity: 'gain-of-function' },
    ],
    'TetR': [
      { position: 100, wt: 'H', mut: 'Y', effect: 'Enhanced tetracycline affinity', ref: 'Schnappinger et al., EMBO J 1998', severity: 'beneficial' },
      { position: 28, wt: 'R', mut: 'A', effect: 'Loss of operator DNA binding', ref: 'Müller et al., Nat Struct Biol 1995', severity: 'deleterious' },
    ],
    'CamR': [
      { position: 195, wt: 'H', mut: 'A', effect: 'Abolishes acetyltransferase — chloramphenicol sensitive', ref: 'Lewendon et al., Biochemistry 1988', severity: 'deleterious' },
    ],
  };

  /**
   * Get all annotations for a protein, combining local DB + optionally
   * fetching from UniProt REST API.
   *
   * @param {string} name - Protein name key
   * @param {string} uniprotId - UniProt accession
   * @param {boolean} fetchRemote - Attempt UniProt API fetch (default: false in offline)
   * @returns {Array} Array of annotation objects
   */
  async function getAnnotations(name, uniprotId, fetchRemote = false) {
    const annotations = [];

    // Local annotations
    const local = ANNOTATION_DB[name] || [];
    annotations.push(...local);

    // Local mutations
    const muts = MUTATION_DB[name];
    if (muts) {
      for (const m of muts) {
        annotations.push({
          type: 'mutation',
          name: `${m.wt}${m.position}${m.mut}`,
          start: m.position,
          end: m.position,
          color: m.severity === 'beneficial' ? '#3fb950' :
                 m.severity === 'deleterious' ? '#f85149' :
                 m.severity === 'gain-of-function' ? '#d29922' : '#8b949e',
          desc: m.effect,
          ref: m.ref,
          severity: m.severity,
        });
      }
    }

    // Remote UniProt annotations (if online)
    if (fetchRemote && uniprotId) {
      try {
        const remote = await _fetchUniProtAnnotations(uniprotId);
        // Merge, avoiding duplicates
        for (const r of remote) {
          const isDup = annotations.some(a =>
            a.type === r.type && a.start === r.start && a.end === r.end
          );
          if (!isDup) annotations.push(r);
        }
      } catch (e) {
        console.warn('[ProteinStructure] UniProt fetch failed:', e.message);
      }
    }

    // Sort by start position
    annotations.sort((a, b) => a.start - b.start);
    return annotations;
  }

  /**
   * Fetch feature annotations from UniProt REST API.
   * Endpoint: https://rest.uniprot.org/uniprotkb/{id}.json
   */
  async function _fetchUniProtAnnotations(uniprotId) {
    const url = `https://rest.uniprot.org/uniprotkb/${uniprotId}.json`;
    const resp = await fetch(url, {
      headers: { 'Accept': 'application/json' },
    });
    if (!resp.ok) return [];

    const data = await resp.json();
    const annotations = [];

    if (data.features) {
      for (const feat of data.features) {
        const typeMap = {
          'Active site': 'active_site',
          'Binding site': 'binding_site',
          'Domain': 'domain',
          'Region': 'motif',
          'Motif': 'motif',
          'Signal peptide': 'signal_peptide',
          'Transit peptide': 'signal_peptide',
          'Disulfide bond': 'disulfide',
          'Modified residue': 'modified_residue',
          'Glycosylation': 'modified_residue',
          'Mutagenesis': 'mutation',
          'Natural variant': 'mutation',
        };

        const annType = typeMap[feat.type];
        if (!annType) continue;

        const colorMap = {
          'active_site': '#f85149',
          'binding_site': '#58a6ff',
          'domain': '#3fb950',
          'motif': '#bc8cff',
          'signal_peptide': '#6e7681',
          'disulfide': '#ffa657',
          'modified_residue': '#e3b341',
          'mutation': '#d29922',
        };

        annotations.push({
          type: annType,
          name: feat.description || feat.type,
          start: feat.location?.start?.value || 0,
          end: feat.location?.end?.value || 0,
          color: colorMap[annType] || '#8b949e',
          desc: feat.description || '',
          evidence: feat.evidences?.[0]?.source || '',
          remote: true,
        });
      }
    }

    return annotations;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — STRUCTURE COLORING SCHEMES
  // ═══════════════════════════════════════════════════════════════════════════

  const COLOR_SCHEMES = {
    plddt: {
      name: 'pLDDT Confidence',
      desc: 'AlphaFold model confidence (per-residue pLDDT score)',
      ranges: [
        { min: 90, max: 100, color: '#0053d6', label: 'Very high (>90)' },
        { min: 70, max: 90,  color: '#65cbf3', label: 'Confident (70-90)' },
        { min: 50, max: 70,  color: '#ffdb13', label: 'Low (50-70)' },
        { min: 0,  max: 50,  color: '#ff7d45', label: 'Very low (<50)' },
      ],
    },
    domain: {
      name: 'Domain Annotation',
      desc: 'Colored by Pfam/InterPro domain assignments',
    },
    hydrophobicity: {
      name: 'Kyte-Doolittle Hydrophobicity',
      desc: 'Residue hydrophobicity (Kyte & Doolittle, 1982)',
    },
    secondary: {
      name: 'Secondary Structure',
      desc: 'α-helices (magenta), β-sheets (yellow), loops (white)',
      ranges: [
        { type: 'helix', color: '#ff00ff', label: 'α-helix' },
        { type: 'sheet', color: '#ffd700', label: 'β-sheet' },
        { type: 'coil',  color: '#cccccc', label: 'Coil/Loop' },
      ],
    },
    chain: {
      name: 'Chain ID',
      desc: 'Colored by polypeptide chain identity',
    },
    bfactor: {
      name: 'B-factor / Temperature Factor',
      desc: 'Atomic displacement parameter (crystallographic B-factor)',
    },
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — HOVER-TO-PREVIEW (CDS Hover)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // When the user hovers over a CDS part in the circuit canvas or editor,
  // show a compact 3D preview popup of the protein structure.
  // ═══════════════════════════════════════════════════════════════════════════

  let _previewEl = null;
  let _previewViewer = null;
  let _previewTimeout = null;
  let _previewActive = false;

  function _createPreviewElement() {
    if (_previewEl) return _previewEl;

    _previewEl = document.createElement('div');
    _previewEl.id = 'protein-3d-preview';
    _previewEl.className = 'prot-preview-popup';
    _previewEl.innerHTML = `
      <div class="prot-preview-header">
        <span class="prot-preview-title" id="prot-preview-title">Protein 3D</span>
        <button class="prot-preview-expand" id="prot-preview-expand" title="Abrir panel completo">⊞</button>
        <button class="prot-preview-close" id="prot-preview-close" title="Cerrar">✕</button>
      </div>
      <div class="prot-preview-viewer" id="prot-preview-viewer"></div>
      <div class="prot-preview-info" id="prot-preview-info"></div>
    `;

    document.body.appendChild(_previewEl);

    _previewEl.querySelector('#prot-preview-close').addEventListener('click', () => {
      hidePreview();
    });

    _previewEl.querySelector('#prot-preview-expand').addEventListener('click', () => {
      hidePreview();
      showPanel();
    });

    return _previewEl;
  }

  /**
   * Show 3D structure preview on CDS hover.
   *
   * @param {string} cdsName - Name of the CDS/gene
   * @param {number} x - Screen X position for popup
   * @param {number} y - Screen Y position for popup
   */
  async function showPreview(cdsName, x, y) {
    const protein = resolveProtein(cdsName);
    if (!protein) return;

    _createPreviewElement();
    _previewActive = true;

    // Position popup
    const pw = 320, ph = 340;
    let px = x + 16, py = y - ph / 2;
    if (px + pw > window.innerWidth) px = x - pw - 16;
    if (py < 10) py = 10;
    if (py + ph > window.innerHeight) py = window.innerHeight - ph - 10;

    _previewEl.style.left = px + 'px';
    _previewEl.style.top = py + 'px';
    _previewEl.style.display = 'flex';

    // Title
    const titleEl = _previewEl.querySelector('#prot-preview-title');
    titleEl.textContent = `${protein.key} — ${protein.organism}`;

    // Info
    const infoEl = _previewEl.querySelector('#prot-preview-info');
    infoEl.innerHTML = `
      <div class="prot-pv-desc">${protein.description}</div>
      <div class="prot-pv-meta">
        <span>UniProt: <b>${protein.uniprot}</b></span>
        <span>${protein.length} aa · ${(protein.mw / 1000).toFixed(1)} kDa</span>
        ${protein.ec ? `<span>EC: ${protein.ec}</span>` : ''}
      </div>
    `;

    // Load viewer
    const viewerContainer = _previewEl.querySelector('#prot-preview-viewer');
    try {
      if (_previewViewer) _previewViewer.destroy();

      _previewViewer = new MolstarViewer(viewerContainer);
      await _previewViewer.loadStructure(protein, { source: 'alphafold' });
    } catch (e) {
      viewerContainer.innerHTML = `
        <div class="prot-preview-fallback">
          <div class="prot-pv-icon">🔬</div>
          <div class="prot-pv-msg">Estructura 3D no disponible offline</div>
          <div class="prot-pv-hint">Requiere conexión para AlphaFold DB</div>
        </div>
      `;
    }
  }

  function hidePreview() {
    _previewActive = false;
    if (_previewEl) _previewEl.style.display = 'none';
    if (_previewViewer) {
      _previewViewer.destroy();
      _previewViewer = null;
    }
  }

  /**
   * Setup CDS hover detection on CircuitCanvas.
   * Listens for hover events on CDS-type parts and triggers preview.
   */
  function setupCanvasHover() {
    const canvasEl = document.querySelector('#circuit-canvas-container canvas') ||
                     document.querySelector('#circuit-canvas');
    if (!canvasEl) return;

    canvasEl.addEventListener('mousemove', (e) => {
      if (_previewTimeout) clearTimeout(_previewTimeout);

      const CC = window.CircuitCanvas;
      if (!CC || typeof CC.getParts !== 'function') return;

      const parts = CC.getParts();
      const rect = canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      // Check if hovering over a CDS/reporter part
      let hoveredCDS = null;
      for (const p of parts) {
        if ((p.type === 'cds' || p.type === 'reporter' || p.type === 'gene') &&
            x >= p.x && x <= p.x + (p.width || 80) &&
            y >= p.y && y <= p.y + (p.height || 40)) {
          hoveredCDS = p;
          break;
        }
      }

      if (hoveredCDS) {
        _previewTimeout = setTimeout(() => {
          if (!_previewActive) {
            showPreview(hoveredCDS.name, e.clientX, e.clientY);
          }
        }, 600); // 600ms hover delay
      } else if (_previewActive) {
        // Check if mouse is over the preview popup itself
        const previewRect = _previewEl?.getBoundingClientRect();
        if (previewRect &&
            (e.clientX < previewRect.left || e.clientX > previewRect.right ||
             e.clientY < previewRect.top || e.clientY > previewRect.bottom)) {
          hidePreview();
        }
      }
    });

    canvasEl.addEventListener('mouseleave', () => {
      if (_previewTimeout) clearTimeout(_previewTimeout);
      // Delay hiding to allow moving to preview
      setTimeout(() => {
        if (_previewActive && _previewEl) {
          const isOverPreview = _previewEl.matches(':hover');
          if (!isOverPreview) hidePreview();
        }
      }, 300);
    });
  }

  /**
   * Setup Monaco editor hover integration.
   * When hovered over a CDS keyword in the editor, show protein preview.
   */
  function setupEditorHover() {
    // Wait for Monaco to be available
    const checkInterval = setInterval(() => {
      if (window.monaco && window.monaco.languages) {
        clearInterval(checkInterval);
        _registerHoverProvider();
      }
    }, 2000);

    setTimeout(() => clearInterval(checkInterval), 30000);
  }

  function _registerHoverProvider() {
    try {
      window.monaco.languages.registerHoverProvider('bioscript', {
        provideHover: (model, position) => {
          const word = model.getWordAtPosition(position);
          if (!word) return null;

          const protein = resolveProtein(word.word);
          if (!protein) return null;

          // Get domain text from DB
          const localAnns = ANNOTATION_DB[protein.key] || [];
          const domains = localAnns.filter(a => a.type === 'domain');
          const activeSites = localAnns.filter(a => a.type === 'active_site');
          const mutations = MUTATION_DB[protein.key] || [];

          let mdContent = `**${protein.key}** — ${protein.description}\n\n`;
          mdContent += `*${protein.organism}* · UniProt: \`${protein.uniprot}\` · ${protein.length} aa · ${(protein.mw / 1000).toFixed(1)} kDa`;

          if (protein.ec) mdContent += ` · EC: ${protein.ec}`;
          mdContent += '\n\n';

          if (domains.length > 0) {
            mdContent += '**Dominios:**\n';
            for (const d of domains) {
              mdContent += `- ${d.name} (${d.start}–${d.end})`;
              if (d.pfam) mdContent += ` [${d.pfam}]`;
              mdContent += `: ${d.desc}\n`;
            }
            mdContent += '\n';
          }

          if (activeSites.length > 0) {
            mdContent += '**Sitios activos:**\n';
            for (const a of activeSites) {
              mdContent += `- ${a.name}: ${a.desc}\n`;
            }
            mdContent += '\n';
          }

          if (mutations.length > 0) {
            mdContent += `**Mutaciones conocidas:** ${mutations.length} variantes\n`;
            const top3 = mutations.slice(0, 3);
            for (const m of top3) {
              const icon = m.severity === 'beneficial' ? '✅' :
                           m.severity === 'deleterious' ? '❌' :
                           m.severity === 'gain-of-function' ? '⚠️' : '➖';
              mdContent += `- ${icon} ${m.wt}${m.position}${m.mut}: ${m.effect}\n`;
            }
            if (mutations.length > 3) mdContent += `- ... +${mutations.length - 3} más\n`;
            mdContent += '\n';
          }

          if (protein.pdb && protein.pdb.length > 0) {
            mdContent += `**PDB:** ${protein.pdb.join(', ')}`;
            if (protein.alphafold) mdContent += ' · AlphaFold ✓';
            mdContent += '\n\n';
          }

          mdContent += '_Ctrl+Shift+3 para abrir panel de estructura 3D_';

          // Also trigger preview popup near cursor
          try {
            const editorDom = document.querySelector('.monaco-editor');
            if (editorDom) {
              const rect = editorDom.getBoundingClientRect();
              const lineHeight = 20;
              const cx = rect.left + rect.width - 360;
              const cy = rect.top + (position.lineNumber * lineHeight) - 40;
              // Delay to not interfere with hover
              setTimeout(() => showPreview(protein.key, cx, cy), 800);
            }
          } catch (e) { /* */ }

          return {
            range: new window.monaco.Range(
              position.lineNumber, word.startColumn,
              position.lineNumber, word.endColumn
            ),
            contents: [{ value: mdContent }],
          };
        }
      });

      _log('Hover de proteínas en editor registrado ✓', 'info');
    } catch (e) {
      console.warn('[ProteinStructure] Editor hover registration failed:', e.message);
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — FULL PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panelEl = null;
  let _panelViewer = null;
  let _panelProtein = null;
  let _initialized = false;

  function initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panelEl = document.createElement('div');
    _panelEl.id = 'protein-structure-panel';
    _panelEl.className = 'prot-panel';
    _panelEl.innerHTML = `
      <div class="prot-panel-header">
        <span class="prot-panel-title">🔬 Estructura 3D de Proteína</span>
        <div class="prot-panel-toolbar">
          <select id="prot-protein-select" class="prot-select" title="Seleccionar proteína">
            <option value="">— Seleccionar proteína —</option>
          </select>
          <span class="prot-sep">│</span>
          <select id="prot-source-select" class="prot-select" title="Fuente de estructura">
            <option value="alphafold">AlphaFold</option>
            <option value="pdb">PDB (experimental)</option>
          </select>
          <select id="prot-color-select" class="prot-select" title="Esquema de color">
            <option value="plddt">pLDDT Confidence</option>
            <option value="domain">Domains</option>
            <option value="secondary">Secondary Structure</option>
            <option value="chain">Chain</option>
          </select>
          <span class="prot-sep">│</span>
          <button class="prot-btn" id="prot-fetch-uniprot" title="Obtener anotaciones de UniProt">📡 UniProt</button>
          <button class="prot-btn" id="prot-export-img" title="Exportar imagen">⬇ Imagen</button>
          <button class="prot-btn" id="prot-open-atlas" title="Abrir identidad en Atlas 3D">Atlas 3D</button>
          <button class="prot-btn prot-close" id="prot-panel-close" title="Cerrar">✕</button>
        </div>
      </div>
      <div class="prot-panel-body">
        <div class="prot-viewer-container" id="prot-viewer-container">
          <div class="prot-viewer-placeholder">
            <div class="prot-ph-icon">🧬</div>
            <div class="prot-ph-text">Selecciona una proteína o haz hover sobre un CDS</div>
            <div class="prot-ph-hint">Compatible con AlphaFold DB y RCSB PDB</div>
          </div>
        </div>
        <div class="prot-sidebar">
          <div class="prot-info-section" id="prot-info-section">
            <div class="prot-info-header">Información</div>
            <div class="prot-info-body" id="prot-info-body">
              <p class="prot-info-empty">Ninguna proteína seleccionada</p>
            </div>
          </div>
          <div class="prot-ann-section" id="prot-ann-section">
            <div class="prot-ann-header">
              <span>Anotaciones</span>
              <div class="prot-ann-filters">
                <label class="prot-ann-filter"><input type="checkbox" checked data-filter="domain"> Dominios</label>
                <label class="prot-ann-filter"><input type="checkbox" checked data-filter="active_site"> Sitios activos</label>
                <label class="prot-ann-filter"><input type="checkbox" checked data-filter="binding_site"> Sitios de unión</label>
                <label class="prot-ann-filter"><input type="checkbox" checked data-filter="mutation"> Mutaciones</label>
                <label class="prot-ann-filter"><input type="checkbox" checked data-filter="motif"> Motifs</label>
              </div>
            </div>
            <div class="prot-ann-list" id="prot-ann-list">
              <p class="prot-ann-empty">Sin anotaciones</p>
            </div>
          </div>
          <div class="prot-mut-section" id="prot-mut-section">
            <div class="prot-mut-header">Mutaciones Conocidas</div>
            <div class="prot-mut-list" id="prot-mut-list"></div>
          </div>
        </div>
      </div>
      <div class="prot-panel-statusbar" id="prot-panel-status">
        <span class="prot-status-text">Listo</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.querySelector('#circuit-canvas-container')?.parentElement ||
                     document.body;
    mainArea.appendChild(_panelEl);

    // Populate protein selector
    _populateProteinSelector();

    // Event handlers
    _panelEl.querySelector('#prot-panel-close').addEventListener('click', () => hidePanel());
    _panelEl.querySelector('#prot-open-atlas').addEventListener('click', () => {
      if (!_panelProtein?.key) { _setStatus('Selecciona una proteina antes de abrir el atlas.'); return; }
      if (window._synbioAPI?.openProteinInAtlas?.(_panelProtein.key)) hidePanel();
    });

    _panelEl.querySelector('#prot-protein-select').addEventListener('change', (e) => {
      if (e.target.value) _loadProteinInPanel(e.target.value);
    });

    _panelEl.querySelector('#prot-source-select').addEventListener('change', (e) => {
      if (_panelProtein) {
        _loadProteinInPanel(_panelProtein.key, { source: e.target.value });
      }
    });

    _panelEl.querySelector('#prot-color-select').addEventListener('change', (e) => {
      if (_panelViewer) _panelViewer.setColorScheme(e.target.value);
    });

    _panelEl.querySelector('#prot-fetch-uniprot').addEventListener('click', async () => {
      if (_panelProtein) {
        _setStatus('Obteniendo anotaciones de UniProt...');
        const anns = await getAnnotations(_panelProtein.key, _panelProtein.uniprot, true);
        _renderAnnotations(anns);
        _setStatus(`${anns.length} anotaciones cargadas desde UniProt ✓`);
      }
    });

    _panelEl.querySelector('#prot-export-img').addEventListener('click', () => {
      _exportImage();
    });

    // Annotation filter checkboxes
    _panelEl.querySelectorAll('.prot-ann-filter input').forEach(cb => {
      cb.addEventListener('change', () => _filterAnnotations());
    });

    // Listen for circuit canvas hover events
    window.addEventListener('cds-hover', (e) => {
      if (e.detail && e.detail.name && isVisible()) {
        _loadProteinInPanel(e.detail.name);
      }
    });

    // Setup external hover integrations
    setTimeout(() => {
      setupCanvasHover();
      setupEditorHover();
    }, 3000);

    _log('Protein Structure Engine cargado ✓', 'info');
  }

  function _populateProteinSelector() {
    const select = _panelEl?.querySelector('#prot-protein-select');
    if (!select) return;

    // Group proteins by category
    const groups = {
      'Fluorescentes': ['GFP', 'BBa_E0040', 'mCherry', 'RFP', 'CFP', 'YFP'],
      'Enzimas / Resistencia': ['KanR', 'AmpR', 'CamR', 'LacZ', 'LacZ_alpha'],
      'Bioluminiscentes': ['LuxAB', 'FLuc', 'RLuc'],
      'Reguladores': ['LacI', 'TetR', 'AraC', 'CI', 'LuxR', 'LasR'],
    };

    for (const [group, names] of Object.entries(groups)) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = group;
      for (const name of names) {
        const p = PROTEIN_IDENTITY_DB[name];
        if (p) {
          const opt = document.createElement('option');
          opt.value = name;
          opt.textContent = `${name} — ${p.description.slice(0, 50)}`;
          optgroup.appendChild(opt);
        }
      }
      select.appendChild(optgroup);
    }

    // Also add proteins from CircuitCanvas
    const CC = window.CircuitCanvas;
    if (CC && typeof CC.getParts === 'function') {
      const parts = CC.getParts().filter(p =>
        p.type === 'cds' || p.type === 'reporter' || p.type === 'gene'
      );
      if (parts.length > 0) {
        const optgroup = document.createElement('optgroup');
        optgroup.label = 'Circuito Actual';
        for (const p of parts) {
          const resolved = resolveProtein(p.name);
          if (resolved) {
            const opt = document.createElement('option');
            opt.value = p.name;
            opt.textContent = `${p.name} — del circuito`;
            optgroup.appendChild(opt);
          }
        }
        if (optgroup.children.length > 0) {
          select.appendChild(optgroup);
        }
      }
    }
  }

  async function _loadProteinInPanel(name, opts = {}) {
    const protein = resolveProtein(name);
    if (!protein) {
      _setStatus(`Proteína "${name}" no encontrada en la base de datos`);
      return;
    }

    _panelProtein = protein;
    _setStatus(`Cargando estructura: ${protein.key}...`);

    // Update info sidebar
    _renderProteinInfo(protein);

    // Update selector
    const select = _panelEl?.querySelector('#prot-protein-select');
    if (select) select.value = protein.key;

    // Update source selector with PDB options
    _updateSourceSelector(protein);

    // Load viewer
    const viewerContainer = _panelEl.querySelector('#prot-viewer-container');
    viewerContainer.innerHTML = ''; // Clear placeholder

    try {
      if (_panelViewer) _panelViewer.destroy();
      _panelViewer = new MolstarViewer(viewerContainer);
      const success = await _panelViewer.loadStructure(protein, opts);

      if (success) {
        _setStatus(`${protein.key} cargado — ${opts.source || 'AlphaFold'} · ${protein.length} residuos`);
      } else {
        _setStatus(`No se pudo cargar estructura para ${protein.key}`);
        _showFallbackView(viewerContainer, protein);
      }
    } catch (e) {
      _setStatus(`Error: ${e.message}`);
      _showFallbackView(viewerContainer, protein);
    }

    // Load annotations
    const anns = await getAnnotations(protein.key, protein.uniprot);
    _renderAnnotations(anns);

    // Load mutations
    _renderMutations(protein.key);

    // Dispatch event for other engines
    window.dispatchEvent(new CustomEvent('protein-structure-loaded', {
      detail: { protein: protein.key, uniprot: protein.uniprot }
    }));
  }

  function _showFallbackView(container, protein) {
    const anns = ANNOTATION_DB[protein.key] || [];
    const domains = anns.filter(a => a.type === 'domain');

    // Draw a simple 2D domain diagram as fallback
    container.innerHTML = `
      <div class="prot-fallback-view">
        <div class="prot-fallback-icon">🔬</div>
        <div class="prot-fallback-msg">Estructura 3D no disponible (requiere conexión)</div>
        <div class="prot-fallback-info">
          <b>${protein.key}</b> · ${protein.organism} · ${protein.length} aa
        </div>
        <canvas id="prot-domain-canvas" width="600" height="100"></canvas>
        <div class="prot-fallback-links">
          ${protein.alphafold ? `<a href="https://alphafold.ebi.ac.uk/entry/${protein.uniprot}" target="_blank" class="prot-link">AlphaFold DB ↗</a>` : ''}
          ${protein.pdb && protein.pdb.length > 0 ? `<a href="https://www.rcsb.org/structure/${protein.pdb[0]}" target="_blank" class="prot-link">RCSB PDB (${protein.pdb[0]}) ↗</a>` : ''}
          <a href="https://www.uniprot.org/uniprot/${protein.uniprot}" target="_blank" class="prot-link">UniProt ↗</a>
        </div>
      </div>
    `;

    // Draw domain diagram on canvas
    const canvas = container.querySelector('#prot-domain-canvas');
    if (canvas) _drawDomainDiagram(canvas, protein, domains, anns);
  }

  /**
   * Draw a 2D linear domain diagram (like SMART/Pfam).
   */
  function _drawDomainDiagram(canvas, protein, domains, allAnns) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = 600, h = 100;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const margin = 30;
    const lineY = 50;
    const pxPerAA = (w - 2 * margin) / protein.length;

    // Background
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, w, h);

    // Backbone line
    ctx.strokeStyle = '#484f58';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(margin, lineY);
    ctx.lineTo(w - margin, lineY);
    ctx.stroke();

    // N/C terminal labels
    ctx.fillStyle = '#6e7681';
    ctx.font = '10px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', margin - 10, lineY + 4);
    ctx.fillText('C', w - margin + 10, lineY + 4);
    ctx.fillText('1', margin, lineY + 18);
    ctx.fillText(protein.length.toString(), w - margin, lineY + 18);

    // Domains as colored rectangles
    for (const d of domains) {
      const x1 = margin + d.start * pxPerAA;
      const x2 = margin + d.end * pxPerAA;
      const dw = x2 - x1;

      ctx.fillStyle = d.color || '#58a6ff';
      ctx.globalAlpha = 0.8;

      // Rounded rectangle
      const rr = 4;
      ctx.beginPath();
      ctx.moveTo(x1 + rr, lineY - 12);
      ctx.lineTo(x1 + dw - rr, lineY - 12);
      ctx.quadraticCurveTo(x1 + dw, lineY - 12, x1 + dw, lineY - 12 + rr);
      ctx.lineTo(x1 + dw, lineY + 12 - rr);
      ctx.quadraticCurveTo(x1 + dw, lineY + 12, x1 + dw - rr, lineY + 12);
      ctx.lineTo(x1 + rr, lineY + 12);
      ctx.quadraticCurveTo(x1, lineY + 12, x1, lineY + 12 - rr);
      ctx.lineTo(x1, lineY - 12 + rr);
      ctx.quadraticCurveTo(x1, lineY - 12, x1 + rr, lineY - 12);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = 1;

      // Domain name
      if (dw > 30) {
        ctx.fillStyle = '#e6edf3';
        ctx.font = 'bold 9px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        const label = d.name.length > 12 ? d.name.slice(0, 11) + '…' : d.name;
        ctx.fillText(label, x1 + dw / 2, lineY + 3);
      }
    }

    // Active sites as triangular markers
    const activeSites = allAnns.filter(a => a.type === 'active_site' || a.type === 'binding_site');
    for (const as of activeSites) {
      const x = margin + ((as.start + as.end) / 2) * pxPerAA;
      const color = as.type === 'active_site' ? '#f85149' : '#58a6ff';

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, lineY - 18);
      ctx.lineTo(x - 3, lineY - 24);
      ctx.lineTo(x + 3, lineY - 24);
      ctx.closePath();
      ctx.fill();
    }

    // Scale bar
    const scaleAA = protein.length > 500 ? 100 : protein.length > 200 ? 50 : 20;
    const scalePx = scaleAA * pxPerAA;
    ctx.strokeStyle = '#6e7681';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(margin, h - 10);
    ctx.lineTo(margin + scalePx, h - 10);
    ctx.stroke();
    ctx.fillStyle = '#6e7681';
    ctx.font = '9px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${scaleAA} aa`, margin + scalePx / 2, h - 2);
  }

  function _renderProteinInfo(protein) {
    const infoEl = _panelEl?.querySelector('#prot-info-body');
    if (!infoEl) return;

    const pdb = protein.pdb && protein.pdb.length > 0
      ? protein.pdb.map(id => `<a href="https://www.rcsb.org/structure/${id}" target="_blank" class="prot-link">${id}</a>`).join(', ')
      : 'Ninguna';

    infoEl.innerHTML = `
      <div class="prot-info-row">
        <span class="prot-info-label">Nombre</span>
        <span class="prot-info-value"><b>${protein.key}</b></span>
      </div>
      <div class="prot-info-row">
        <span class="prot-info-label">Descripción</span>
        <span class="prot-info-value">${protein.description}</span>
      </div>
      <div class="prot-info-row">
        <span class="prot-info-label">Organismo</span>
        <span class="prot-info-value"><i>${protein.organism}</i></span>
      </div>
      <div class="prot-info-row">
        <span class="prot-info-label">UniProt</span>
        <span class="prot-info-value"><a href="https://www.uniprot.org/uniprot/${protein.uniprot}" target="_blank" class="prot-link">${protein.uniprot}</a></span>
      </div>
      <div class="prot-info-row">
        <span class="prot-info-label">Gen</span>
        <span class="prot-info-value">${protein.gene}</span>
      </div>
      ${protein.ec ? `<div class="prot-info-row"><span class="prot-info-label">EC</span><span class="prot-info-value">${protein.ec}</span></div>` : ''}
      <div class="prot-info-row">
        <span class="prot-info-label">Tamaño</span>
        <span class="prot-info-value">${protein.length} aa · ${(protein.mw / 1000).toFixed(1)} kDa</span>
      </div>
      <div class="prot-info-row">
        <span class="prot-info-label">PDB</span>
        <span class="prot-info-value">${pdb}</span>
      </div>
      <div class="prot-info-row">
        <span class="prot-info-label">AlphaFold</span>
        <span class="prot-info-value">${protein.alphafold ? `<a href="https://alphafold.ebi.ac.uk/entry/${protein.uniprot}" target="_blank" class="prot-link">AF-${protein.uniprot}-F1 ✓</a>` : 'No disponible'}</span>
      </div>
    `;
  }

  function _updateSourceSelector(protein) {
    const sourceSelect = _panelEl?.querySelector('#prot-source-select');
    if (!sourceSelect) return;

    // Clear old PDB options
    while (sourceSelect.options.length > 2) sourceSelect.remove(2);

    // Add individual PDB entries
    if (protein.pdb && protein.pdb.length > 0) {
      for (const pdbId of protein.pdb) {
        const opt = document.createElement('option');
        opt.value = `pdb:${pdbId}`;
        opt.textContent = `PDB: ${pdbId}`;
        sourceSelect.appendChild(opt);
      }
    }
  }

  function _renderAnnotations(annotations) {
    const listEl = _panelEl?.querySelector('#prot-ann-list');
    if (!listEl) return;

    if (!annotations || annotations.length === 0) {
      listEl.innerHTML = '<p class="prot-ann-empty">Sin anotaciones</p>';
      return;
    }

    let html = '';
    for (const ann of annotations) {
      const typeIcon = {
        'domain': '🟦', 'active_site': '🔴', 'binding_site': '🔵',
        'motif': '🟣', 'signal_peptide': '⬜', 'mutation': '🟡',
        'disulfide': '🟠', 'modified_residue': '🟤',
      }[ann.type] || '⬜';

      const typeLabel = {
        'domain': 'Dominio', 'active_site': 'Sitio activo', 'binding_site': 'Sitio de unión',
        'motif': 'Motif', 'signal_peptide': 'Señal', 'mutation': 'Mutación',
        'disulfide': 'Disulfuro', 'modified_residue': 'Modificación',
      }[ann.type] || ann.type;

      html += `
        <div class="prot-ann-item" data-type="${ann.type}" data-start="${ann.start}" data-end="${ann.end}">
          <div class="prot-ann-icon">${typeIcon}</div>
          <div class="prot-ann-content">
            <div class="prot-ann-name" style="color: ${ann.color}">${ann.name}</div>
            <div class="prot-ann-type">${typeLabel} · ${ann.start}–${ann.end}</div>
            <div class="prot-ann-desc">${ann.desc || ''}</div>
            ${ann.pfam ? `<div class="prot-ann-id">Pfam: ${ann.pfam}</div>` : ''}
            ${ann.evidence ? `<div class="prot-ann-evidence">${ann.evidence}</div>` : ''}
            ${ann.ref ? `<div class="prot-ann-ref">📚 ${ann.ref}</div>` : ''}
          </div>
          <div class="prot-ann-color" style="background: ${ann.color}"></div>
        </div>
      `;
    }
    listEl.innerHTML = html;

    // Click to highlight in viewer
    listEl.querySelectorAll('.prot-ann-item').forEach(item => {
      item.addEventListener('click', () => {
        const start = parseInt(item.dataset.start);
        const end = parseInt(item.dataset.end);
        const color = item.querySelector('.prot-ann-color')?.style.background;
        if (_panelViewer) {
          _panelViewer.highlightResidues(start, end, color);
        }
      });
      item.addEventListener('mouseleave', () => {
        if (_panelViewer) _panelViewer.clearHighlight();
      });
    });
  }

  function _filterAnnotations() {
    const list = _panelEl?.querySelector('#prot-ann-list');
    if (!list) return;

    const filters = {};
    _panelEl.querySelectorAll('.prot-ann-filter input').forEach(cb => {
      filters[cb.dataset.filter] = cb.checked;
    });

    list.querySelectorAll('.prot-ann-item').forEach(item => {
      const type = item.dataset.type;
      item.style.display = filters[type] !== false ? '' : 'none';
    });
  }

  function _renderMutations(proteinKey) {
    const listEl = _panelEl?.querySelector('#prot-mut-list');
    if (!listEl) return;

    const mutations = MUTATION_DB[proteinKey];
    if (!mutations || mutations.length === 0) {
      listEl.innerHTML = '<p class="prot-ann-empty">Sin mutaciones registradas</p>';
      return;
    }

    let html = '<table class="prot-mut-table"><thead><tr>' +
      '<th>Mutación</th><th>Efecto</th><th>Impacto</th><th>Referencia</th>' +
      '</tr></thead><tbody>';

    for (const m of mutations) {
      const severityColor = {
        'beneficial': '#3fb950',
        'deleterious': '#f85149',
        'gain-of-function': '#d29922',
        'neutral': '#8b949e',
      }[m.severity] || '#8b949e';

      const severityLabel = {
        'beneficial': 'Beneficioso',
        'deleterious': 'Deletéreo',
        'gain-of-function': 'Ganancia de función',
        'neutral': 'Neutral',
      }[m.severity] || m.severity;

      html += `
        <tr class="prot-mut-row" data-pos="${m.position}">
          <td class="prot-mut-name">${m.wt}${m.position}${m.mut}</td>
          <td class="prot-mut-effect">${m.effect}</td>
          <td><span class="prot-mut-severity" style="color:${severityColor}">${severityLabel}</span></td>
          <td class="prot-mut-ref">${m.ref}</td>
        </tr>
      `;
    }
    html += '</tbody></table>';
    listEl.innerHTML = html;

    // Click to highlight
    listEl.querySelectorAll('.prot-mut-row').forEach(row => {
      row.addEventListener('click', () => {
        const pos = parseInt(row.dataset.pos);
        if (_panelViewer) _panelViewer.highlightResidues(pos, pos, '#ffd43b');
      });
    });
  }

  function _exportImage() {
    const container = _panelEl?.querySelector('#prot-viewer-container');
    if (!container) return;
    const canvas = container.querySelector('canvas');
    if (canvas) {
      const link = document.createElement('a');
      link.download = `${_panelProtein?.key || 'protein'}-3d-structure.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      _log('Estructura 3D exportada como PNG ✓', 'success');
    }
  }

  function _setStatus(text) {
    const el = _panelEl?.querySelector('#prot-panel-status .prot-status-text');
    if (el) el.textContent = text;
  }

  function showPanel(proteinName) {
    if (!_initialized) initPanel();
    if (_panelEl) _panelEl.style.display = 'flex';
    if (proteinName) _loadProteinInPanel(proteinName);
  }

  function hidePanel() {
    if (_panelEl) _panelEl.style.display = 'none';
  }

  function isVisible() {
    return _panelEl && _panelEl.style.display !== 'none';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ Protein 3D Structure Engine — 10.5 ═══════ */

/* ─── Full panel ────────────────────────────────── */
.prot-panel {
  display: none;
  flex-direction: column;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  margin: 8px;
  overflow: hidden;
  min-height: 450px;
  max-height: 750px;
  position: relative;
}

.prot-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
  user-select: none;
  flex-wrap: wrap;
  gap: 4px;
}

.prot-panel-title {
  color: #e6edf3;
  font-weight: 600;
  font-size: 13px;
  font-family: "Segoe UI", sans-serif;
  white-space: nowrap;
}

.prot-panel-toolbar {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-wrap: wrap;
}

.prot-sep {
  color: #30363d;
  font-size: 12px;
  margin: 0 2px;
}

.prot-select {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 3px 6px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  max-width: 220px;
}

.prot-select:hover {
  border-color: #484f58;
}

.prot-btn {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 3px 8px;
  font-size: 11px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.prot-btn:hover {
  background: #30363d;
  border-color: #484f58;
  color: #e6edf3;
}

.prot-close {
  background: transparent;
  border: none;
  color: #8b949e;
  font-size: 14px;
  padding: 3px 6px;
}

.prot-close:hover {
  color: #f85149;
}

.prot-panel-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.prot-viewer-container {
  flex: 1;
  min-width: 0;
  background: #0d1117;
  position: relative;
  min-height: 350px;
}

.prot-viewer-container > div {
  width: 100% !important;
  height: 100% !important;
}

.prot-viewer-placeholder, .prot-fallback-view {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #484f58;
  text-align: center;
  gap: 8px;
}

.prot-ph-icon, .prot-fallback-icon {
  font-size: 48px;
  opacity: 0.4;
}

.prot-ph-text, .prot-fallback-msg {
  font-size: 13px;
  color: #6e7681;
}

.prot-ph-hint, .prot-fallback-info {
  font-size: 11px;
  color: #484f58;
}

.prot-fallback-links {
  display: flex;
  gap: 12px;
  margin-top: 8px;
}

/* ─── Sidebar ───────────────────────────────────── */
.prot-sidebar {
  width: 280px;
  min-width: 240px;
  border-left: 1px solid #21262d;
  background: #161b22;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.prot-info-section, .prot-ann-section, .prot-mut-section {
  border-bottom: 1px solid #21262d;
}

.prot-info-header, .prot-ann-header, .prot-mut-header {
  padding: 6px 10px;
  background: #0d1117;
  color: #e6edf3;
  font-weight: 600;
  font-size: 11px;
  font-family: "Segoe UI", sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid #21262d;
}

.prot-ann-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.prot-ann-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.prot-ann-filter {
  font-size: 9px;
  color: #8b949e;
  display: flex;
  align-items: center;
  gap: 2px;
  cursor: pointer;
  font-weight: normal;
  text-transform: none;
  letter-spacing: 0;
}

.prot-ann-filter input {
  width: 10px;
  height: 10px;
}

.prot-info-body {
  padding: 6px 10px;
}

.prot-info-row {
  display: flex;
  justify-content: space-between;
  padding: 2px 0;
  border-bottom: 1px solid #21262d11;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
}

.prot-info-label {
  color: #6e7681;
  min-width: 70px;
}

.prot-info-value {
  color: #c9d1d9;
  text-align: right;
  flex: 1;
  word-break: break-word;
}

.prot-info-empty, .prot-ann-empty {
  color: #484f58;
  font-size: 10px;
  padding: 8px 10px;
  text-align: center;
}

/* ─── Annotation list ───────────────────────────── */
.prot-ann-list {
  max-height: 200px;
  overflow-y: auto;
}

.prot-ann-item {
  display: flex;
  gap: 6px;
  padding: 5px 10px;
  border-bottom: 1px solid #21262d;
  cursor: pointer;
  transition: background 0.1s;
  align-items: flex-start;
}

.prot-ann-item:hover {
  background: #21262d;
}

.prot-ann-icon {
  font-size: 11px;
  flex-shrink: 0;
  margin-top: 1px;
}

.prot-ann-content {
  flex: 1;
  min-width: 0;
}

.prot-ann-name {
  font-size: 11px;
  font-weight: 600;
  font-family: "Segoe UI", sans-serif;
}

.prot-ann-type {
  font-size: 9px;
  color: #6e7681;
  font-family: "Courier New", monospace;
}

.prot-ann-desc {
  font-size: 9px;
  color: #8b949e;
  margin-top: 1px;
  line-height: 1.3;
}

.prot-ann-id, .prot-ann-evidence {
  font-size: 8px;
  color: #484f58;
  font-family: "Courier New", monospace;
}

.prot-ann-ref {
  font-size: 8px;
  color: #58a6ff;
  margin-top: 1px;
}

.prot-ann-color {
  width: 4px;
  flex-shrink: 0;
  border-radius: 2px;
  min-height: 24px;
}

/* ─── Mutation table ────────────────────────────── */
.prot-mut-list {
  max-height: 180px;
  overflow-y: auto;
}

.prot-mut-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 9px;
  font-family: "Segoe UI", sans-serif;
}

.prot-mut-table th {
  background: #0d1117;
  color: #8b949e;
  padding: 3px 6px;
  text-align: left;
  font-weight: 600;
  border-bottom: 1px solid #21262d;
  position: sticky;
  top: 0;
}

.prot-mut-row {
  cursor: pointer;
  transition: background 0.1s;
}

.prot-mut-row:hover {
  background: #21262d;
}

.prot-mut-row td {
  padding: 3px 6px;
  border-bottom: 1px solid #21262d44;
  color: #c9d1d9;
  vertical-align: top;
}

.prot-mut-name {
  font-family: "Courier New", monospace;
  font-weight: bold;
  color: #ffd43b !important;
  white-space: nowrap;
}

.prot-mut-effect {
  font-size: 9px;
  line-height: 1.3;
}

.prot-mut-severity {
  font-weight: bold;
  font-size: 9px;
  white-space: nowrap;
}

.prot-mut-ref {
  color: #6e7681 !important;
  font-size: 8px;
}

/* ─── Status bar ────────────────────────────────── */
.prot-panel-statusbar {
  padding: 3px 12px;
  background: #0d1117;
  border-top: 1px solid #21262d;
  font-size: 10px;
  font-family: "Courier New", monospace;
  color: #6e7681;
}

/* ─── Links ─────────────────────────────────────── */
.prot-link {
  color: #58a6ff;
  text-decoration: none;
  font-size: 10px;
}

.prot-link:hover {
  text-decoration: underline;
  color: #79c0ff;
}

/* ─── Preview popup ─────────────────────────────── */
.prot-preview-popup {
  position: fixed;
  display: none;
  flex-direction: column;
  width: 320px;
  height: 340px;
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 8px;
  z-index: 9999;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}

.prot-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  background: #0d1117;
  border-bottom: 1px solid #21262d;
}

.prot-preview-title {
  color: #c9d1d9;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.prot-preview-expand, .prot-preview-close {
  background: none;
  border: none;
  color: #8b949e;
  font-size: 12px;
  cursor: pointer;
  padding: 2px 4px;
}

.prot-preview-expand:hover { color: #58a6ff; }
.prot-preview-close:hover { color: #f85149; }

.prot-preview-viewer {
  flex: 1;
  min-height: 200px;
  background: #0d1117;
  position: relative;
}

.prot-preview-viewer > div {
  width: 100% !important;
  height: 100% !important;
}

.prot-preview-info {
  padding: 6px 8px;
  background: #161b22;
  border-top: 1px solid #21262d;
}

.prot-pv-desc {
  color: #c9d1d9;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  margin-bottom: 2px;
}

.prot-pv-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 9px;
  font-family: "Courier New", monospace;
  color: #6e7681;
}

.prot-pv-meta b {
  color: #58a6ff;
}

.prot-preview-fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #484f58;
  text-align: center;
  gap: 6px;
}

.prot-pv-icon { font-size: 36px; opacity: 0.3; }
.prot-pv-msg { font-size: 11px; color: #6e7681; }
.prot-pv-hint { font-size: 9px; color: #484f58; }

/* ─── pLDDT legend (inside viewer container) ───── */
.prot-plddt-legend {
  position: absolute;
  bottom: 8px;
  left: 8px;
  background: rgba(13, 17, 23, 0.85);
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 4px 8px;
  font-size: 9px;
  font-family: "Courier New", monospace;
  color: #8b949e;
  pointer-events: none;
}

.prot-plddt-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 1px 0;
}

.prot-plddt-color {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  flex-shrink: 0;
}
`;

  (function injectCSS() {
    if (document.getElementById('protein-structure-css')) return;
    const style = document.createElement('style');
    style.id = 'protein-structure-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — UTILITY FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════

  function _hexToRgb(hex) {
    if (!hex) return { r: 88, g: 166, b: 255 };
    const c = parseInt(hex.replace('#', ''), 16);
    return { r: (c >> 16) & 0xFF, g: (c >> 8) & 0xFF, b: c & 0xFF };
  }

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') {
      window._synbioLog(msg, level);
    }
    console.log(`[ProteinStructure] ${msg}`);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §12 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Panel
    init: initPanel,
    show: showPanel,
    hide: hidePanel,
    isVisible,
    toggle: () => isVisible() ? hidePanel() : showPanel(),

    // Protein resolution
    resolveProtein,
    PROTEIN_IDENTITY_DB,

    // Structure loading
    loadMolstar,
    getAlphaFoldUrl,
    getPdbUrl,
    fetchAlphaFoldInfo,
    fetchPdbInfo,

    // Annotations
    getAnnotations,
    ANNOTATION_DB,
    MUTATION_DB,
    COLOR_SCHEMES,

    // CDS hover preview
    showPreview,
    hidePreview,
    setupCanvasHover,
    setupEditorHover,

    // Viewer
    MolstarViewer,
  };
})();
