/* ============================================================================
   SynBio Studio — Project Engine (.synbio Manifest System)
   ============================================================================
   Professional project management for biological engineering:
   - .synbio manifest format (JSON): metadata, parts, experiments, simulations,
     build targets, dependencies, version control hooks
   - Project scaffolding (directory structure generator)
   - Manifest validation with semantic checks
   - Dependency resolution against BiGG, iGEM, GenBank
   - Watcher for dirty-state detection
   - Recent-projects persistence (via localStorage)
   - Full CRUD lifecycle: create → open → save → close
   ============================================================================ */

window.SynBioProject = (function () {
    'use strict';
  
    // ════════════════════════════════════════════════════════════════════════════
    // §1 — Constants & Schema
    // ════════════════════════════════════════════════════════════════════════════
  
    const MANIFEST_FILENAME  = 'project.synbio';
    const MANIFEST_VERSION   = '1.0.0';            // schema version
    const LOCKFILE_NAME      = 'project.synbio.lock';
    const RECENT_KEY         = 'synbio_recent_projects';
    const MAX_RECENT         = 12;
    const FS = window.synbio;                       // IPC bridge

    function hasNativeFsDialog() {
        return !!(FS && typeof FS.showOpenDialog === 'function');
    }

    function getBrowserImport() {
        return window.SynBioBrowserImport || null;
    }

    function normalizeBrowserPath(filePath) {
        return String(filePath || '').replace(/\\/g, '/');
    }

    async function openProjectFromBrowserFiles(files) {
        const selectedFiles = Array.from(files || []).filter(Boolean);
        if (!selectedFiles.length) return null;

        const firstRelativePath = normalizeBrowserPath(selectedFiles[0].webkitRelativePath || selectedFiles[0].name);
        const rootLabel = firstRelativePath.split('/').filter(Boolean)[0] || 'browser-project';
        const rootDir = `browser://${rootLabel}`;

        const manifestFile = selectedFiles.find(file => {
            const relativePath = normalizeBrowserPath(file.webkitRelativePath || file.name);
            return relativePath === MANIFEST_FILENAME || relativePath.endsWith(`/${MANIFEST_FILENAME}`);
        });

        if (!manifestFile) {
            return { rootDir, hasManifest: false, manifest: null, validation: null, lockData: null };
        }

        let manifest;
        try {
            manifest = JSON.parse(await manifestFile.text());
        } catch (e) {
            throw new Error(`Invalid JSON in ${MANIFEST_FILENAME}: ${e.message}`);
        }

        const validation = validateManifest(manifest);
        const lockFile = selectedFiles.find(file => {
            const relativePath = normalizeBrowserPath(file.webkitRelativePath || file.name);
            return relativePath === `.synbio/${LOCKFILE_NAME}` || relativePath.endsWith(`/.synbio/${LOCKFILE_NAME}`);
        });

        let lockData = null;
        if (lockFile) {
            try {
                lockData = JSON.parse(await lockFile.text());
            } catch {
                lockData = null;
            }
        }

        _project  = manifest;
        _rootDir  = rootDir;
        _lockData = lockData;
        _explorerModelCache = null;
        _dirty    = false;

        _notifyWatchers('project-opened', { manifest, rootDir, validation });

        return { manifest, rootDir, validation, lockData, hasManifest: true };
    }
  
    // ── JSON Schema for validation ──────────────────────────────────────────
    // Instead of pulling in AJV, we do hand-written structural + semantic checks.
    const REQUIRED_FIELDS = ['name', 'version', 'schema_version'];
  
    const VALID_ORGANISMS = new Set([
        'E. coli K-12 MG1655', 'E. coli DH5α', 'E. coli BL21(DE3)',
        'E. coli TOP10', 'E. coli Nissle 1917',
        'B. subtilis 168', 'B. subtilis PY79',
        'S. cerevisiae S288C', 'S. cerevisiae BY4741', 'S. cerevisiae CEN.PK',
        'P. putida KT2440', 'P. pastoris X-33', 'P. pastoris GS115',
        'C. glutamicum ATCC 13032',
        'Synechocystis PCC 6803', 'Synechococcus UTEX 2973',
        'V. natriegens ATCC 14048',
        'HEK293T', 'CHO-K1', 'Jurkat', 'HeLa',
        'M. pneumoniae',
        'Custom',
    ]);
  
    const VALID_BSL = [1, 2, 3, 4];
  
    const VALID_SYNTHESIS_PROVIDERS = new Set([
        'IDT', 'Twist', 'GenScript', 'Eurofins', 'DNA2.0',
        'Thermo Fisher', 'Atum', 'SGI-DNA', 'Custom',
    ]);
  
    const VALID_REGISTRIES = new Set([
        'iGEM', 'Addgene', 'SynBioHub', 'NCBI', 'UniProt', 'DSMZ', 'ATCC', 'Custom',
    ]);
  
    const VALID_EXPORT_FORMATS = new Set([
        'sbol3', 'sbol2', 'genbank', 'fasta', 'sbml', 'csv', 'json', 'gff3',
    ]);
  
    // ── Default scaffold directories ────────────────────────────────────────
    const SCAFFOLD_DIRS = [
        'src/parts',
        'src/circuits',
        'src/modules',
        'experiments',
        'simulations',
        'protocols',
        'data',
        'docs',
        'build',
        '.synbio',      // internal metadata (lockfile, cache)
    ];
  
    const SCAFFOLD_FILES = {
        'src/parts/.gitkeep':      '',
        'src/circuits/.gitkeep':   '',
        'experiments/.gitkeep':    '',
        'simulations/.gitkeep':    '',
        'protocols/.gitkeep':      '',
        'data/.gitkeep':           '',
        'docs/README.md':          null, // will be generated from project name
        '.gitignore':              generateGitignore(),
    };
  
    // ════════════════════════════════════════════════════════════════════════════
    // §2 — Current Project State
    // ════════════════════════════════════════════════════════════════════════════
  
    let _project   = null;   // parsed manifest object
    let _rootDir   = null;   // absolute path to project root
    let _dirty     = false;  // has unsaved manifest changes
    let _lockData  = null;   // resolved lock-file data
    let _explorerModelCache = null;
    let _watchers  = [];     // change-listener callbacks
  
    // ════════════════════════════════════════════════════════════════════════════
    // §3 — Template Factory
    // ════════════════════════════════════════════════════════════════════════════
  
    /** Create a fresh manifest object with sensible defaults. */
    function createManifest(opts = {}) {
        const now = new Date().toISOString();
        return {
            // ── Identity ─────────────────────────────────────────────────────
            name:           opts.name           || 'Untitled SynBio Project',
            version:        opts.version        || '0.1.0',
            schema_version: MANIFEST_VERSION,
            description:    opts.description    || '',
            authors:        opts.authors        || [],
            license:        opts.license        || 'MIT',
            created:        now,
            modified:       now,
  
            // ── Biological Context ───────────────────────────────────────────
            organism:       opts.organism       || 'E. coli K-12 MG1655',
            biosafety:      opts.biosafety      || 1,
            chassis:        opts.chassis        || null,
  
            // ── Source Files ─────────────────────────────────────────────────
            parts: {
                local:      opts.localParts     || ['src/parts/*.bio'],
                registry:   opts.registryParts  || [],
            },
            circuits:       opts.circuits       || ['src/circuits/*.bio'],
            modules:        opts.modules        || ['src/modules/*.bio'],
  
            // ── Experiments & Simulations ─────────────────────────────────────
            experiments:    opts.experiments     || ['experiments/*.eln'],
            simulations:    opts.simulations     || ['simulations/*.sbml'],
            protocols:      opts.protocols       || ['protocols/*.md'],
  
            // ── Build Targets ────────────────────────────────────────────────
            build_targets: {
                synthesis: {
                    provider:  opts.synthProvider  || 'IDT',
                    max_price: opts.maxPrice       || 500,
                    codon_opt: opts.codonOpt       || true,
                    organism:  opts.synthOrganism  || null,
                },
                transformation: {
                    strain:           opts.strain          || 'DH5α',
                    competent_cells:  opts.competentCells  || 1e8,
                    method:           opts.transMethod     || 'chemical',
                },
                export_formats: opts.exportFormats || ['sbol3', 'genbank', 'fasta'],
            },
  
            // ── Dependencies ─────────────────────────────────────────────────
            dependencies:   opts.dependencies   || {},
  
            // ── Compiler & Simulation Settings ───────────────────────────────
            compiler: {
                target:      opts.compilerTarget   || 'llvm',
                optimize:    opts.optimize         || true,
                strict_mode: opts.strictMode       || true,
                warnings_as_errors: opts.warningsAsErrors || false,
            },
            simulation: {
                default_method: opts.simMethod    || 'gillespie',
                time:           opts.simTime      || 1000,
                steps:          opts.simSteps     || 10000,
                seed:           opts.simSeed      || null,
            },
  
            // ── Metadata ─────────────────────────────────────────────────────
            tags:           opts.tags           || [],
            repository:     opts.repository     || null,
            doi:            opts.doi            || null,
  
            // ── Scripts (like npm scripts) ────────────────────────────────────
            scripts: {
                build:      opts.buildScript    || 'synbio build src/**/*.bio --target all',
                test:       opts.testScript     || 'synbio validate src/**/*.bio --rules biobrick,biosafety',
                simulate:   opts.simScript      || 'synbio simulate src/circuits/*.bio --method gillespie --time 1000',
                lint:       opts.lintScript     || 'synbio validate src/**/*.bio --strict',
            },
        };
    }
  
    // ── Pre-built project templates ─────────────────────────────────────────
    const TEMPLATES = {
        'blank': {
            label: 'Proyecto en Blanco',
            icon: '📄',
            category: 'General',
            desc: 'Scaffold mínimo con estructura estándar, manifiesto y archivos guía.',
            deliverables: ['Manifest project.synbio', 'Circuito base', 'README', 'Quickstart', 'Protocolo inicial'],
            fields: [],
            create: (name, opts = {}) => createManifest({
                name,
                description: opts.description || 'Proyecto SynBio en blanco listo para definir circuitos, partes y experimentos.',
            }),
        },
        'biosensor': {
            label: 'Biosensor',
            icon: '📡',
            category: 'Sensing',
            desc: 'Starter para detección de analito con sensor regulatorio, reporter y plan experimental inicial.',
            deliverables: ['Circuito sensor-reporter', 'Catálogo de partes', 'Protocolo de calibración', 'Ensayo inicial', 'SBML base'],
            fields: [
                { id: 'analyte', label: 'Analito', type: 'text', defaultValue: 'lactato', placeholder: 'lactato, arsénico, IPTG' },
                { id: 'reporter', label: 'Reporter', type: 'select', defaultValue: 'sfGFP', options: ['sfGFP', 'mCherry', 'LuxABCDE', 'LacZ'] },
                { id: 'sensorPromoter', label: 'Promotor sensor', type: 'text', defaultValue: 'pSensor', placeholder: 'pSensor' },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || `${capitalizeLabel(opts.analyte || 'Metabolito')} Biosensor`,
                organism: opts.organism || 'E. coli K-12 MG1655',
                registryParts: ['BBa_K206000@iGEM', 'BBa_E0040@iGEM', 'BBa_B0034@iGEM', 'BBa_B0015@iGEM'],
                tags: mergeUnique(['biosensor', 'reporter', 'sensing'], [slugifyLabel(opts.analyte)]),
                description: opts.description || `Biosensor para detectar ${opts.analyte || 'un analito objetivo'} con salida ${opts.reporter || 'sfGFP'}.`,
                simMethod: 'ode',
            }),
        },
        'crispri': {
            label: 'CRISPRi',
            icon: '🧬',
            category: 'Regulation',
            desc: 'Starter de represión transcripcional con dCas9, gRNA, reporter de seguimiento y validación funcional.',
            deliverables: ['Circuito dCas9-gRNA', 'Diseño de targets', 'Plan de validación', 'Protocolo de inducción', 'Simulación regulatoria'],
            fields: [
                { id: 'targetGene', label: 'Gen diana', type: 'text', defaultValue: 'lacZ', placeholder: 'lacZ' },
                { id: 'guideCount', label: 'Número de gRNAs', type: 'select', defaultValue: '2', options: ['1', '2', '3'] },
                { id: 'crisprReporter', label: 'Reporter de seguimiento', type: 'select', defaultValue: 'sfGFP', options: ['sfGFP', 'mCherry', 'LuxABCDE'] },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || `CRISPRi ${String(opts.targetGene || 'Target').toUpperCase()}`,
                biosafety: opts.biosafety || 2,
                organism: opts.organism || 'E. coli K-12 MG1655',
                registryParts: ['BBa_K2656002@iGEM', 'dCas9@Addgene', 'sgRNA_scaffold@Custom'],
                dependencies: {
                    dcas9_plasmid: 'Addgene:44249',
                    guide_design: 'NCBI:CRISPRi-target-selection',
                },
                tags: mergeUnique(['crispri', 'regulation', 'dcas9'], [slugifyLabel(opts.targetGene)]),
                description: opts.description || `Sistema CRISPRi orientado a reprimir ${opts.targetGene || 'el gen objetivo'} con ${opts.guideCount || '2'} guías.`,
                simMethod: 'ode',
            }),
        },
        'pathway': {
            label: 'Pathway',
            icon: '🛤️',
            category: 'Metabolic',
            desc: 'Arranque rápido para una ruta biosintética con enzimas, objetivo de producción y análisis base.',
            deliverables: ['Ruta metabólica base', 'Módulo enzimático', 'Brief de producción', 'Ensayo de screening', 'SBML inicial'],
            fields: [
                { id: 'product', label: 'Producto objetivo', type: 'text', defaultValue: 'licopeno', placeholder: 'licopeno, succinato, violaceína' },
                { id: 'pathwaySteps', label: 'Número de pasos', type: 'select', defaultValue: '3', options: ['2', '3', '4', '5'] },
                { id: 'carbonSource', label: 'Fuente de carbono', type: 'select', defaultValue: 'glucosa', options: ['glucosa', 'glicerol', 'acetato', 'lactosa'] },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || `${capitalizeLabel(opts.product || 'Producto')} Pathway`,
                organism: opts.organism || 'E. coli K-12 MG1655',
                dependencies: {
                    host_genome: 'GCF_000005845.2',
                    production_model: 'BiGG:e_coli_core',
                },
                tags: mergeUnique(['pathway', 'biosynthesis', 'metabolic-engineering'], [slugifyLabel(opts.product)]),
                description: opts.description || `Proyecto de construcción de ruta para producir ${opts.product || 'un metabolito objetivo'}.`,
                simMethod: 'fba',
            }),
        },
        'reporter-assay': {
            label: 'Reporter Assay',
            icon: '📈',
            category: 'Assay',
            desc: 'Proyecto base para cuantificar expresión con reporter, controles, réplicas y condiciones de ensayo.',
            deliverables: ['Constructo reporter', 'Diseño de controles', 'Hoja de ensayo', 'Protocolo de lectura', 'Simulación temporal'],
            fields: [
                { id: 'assayReporter', label: 'Reporter', type: 'select', defaultValue: 'sfGFP', options: ['sfGFP', 'mCherry', 'NanoLuc', 'LacZ'] },
                { id: 'assayInducer', label: 'Inductor / condición', type: 'text', defaultValue: 'IPTG gradient', placeholder: 'IPTG gradient' },
                { id: 'assayReadout', label: 'Lectura', type: 'select', defaultValue: 'plate-reader', options: ['plate-reader', 'flow-cytometry', 'luminescence', 'colorimetric'] },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || `${opts.assayReporter || 'Reporter'} Assay`,
                organism: opts.organism || 'E. coli K-12 MG1655',
                registryParts: ['BBa_E0040@iGEM', 'BBa_B0034@iGEM', 'BBa_B0015@iGEM'],
                tags: mergeUnique(['reporter-assay', 'screening', 'quantification'], [slugifyLabel(opts.assayReporter)]),
                description: opts.description || `Ensayo cuantitativo de reporter ${opts.assayReporter || 'sfGFP'} bajo ${opts.assayInducer || 'una condición experimental'}.`,
                simMethod: 'ode',
            }),
        },
        'kill-switch': {
            label: 'Kill Switch',
            icon: '⚡',
            category: 'Containment',
            desc: 'Starter para biocontención con disparador, módulo tóxico y barreras iniciales contra escape.',
            deliverables: ['Circuito de contención', 'Checklist de bioseguridad', 'Plan de escape mutants', 'Protocolo de inducción', 'Modelo de fallo'],
            fields: [
                { id: 'triggerSignal', label: 'Señal disparadora', type: 'text', defaultValue: 'absence_of_arabinose', placeholder: 'absence_of_arabinose' },
                { id: 'toxinGene', label: 'Gen tóxico', type: 'select', defaultValue: 'ccdB', options: ['ccdB', 'mazF', 'hokD', 'barnase'] },
                { id: 'failSafeLayers', label: 'Capas de contención', type: 'select', defaultValue: '2', options: ['1', '2', '3'] },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || `${String(opts.toxinGene || 'Kill').toUpperCase()} Kill Switch`,
                biosafety: opts.biosafety || 2,
                organism: opts.organism || 'E. coli K-12 MG1655',
                registryParts: ['ccdB@Addgene', 'mazF@Addgene', 'BBa_B0015@iGEM'],
                tags: mergeUnique(['kill-switch', 'biocontainment', 'safety'], [slugifyLabel(opts.toxinGene)]),
                description: opts.description || `Kill switch disparado por ${opts.triggerSignal || 'una señal ambiental'} con ${opts.failSafeLayers || '2'} capas de contención.`,
                simMethod: 'stochastic',
            }),
        },
        'ecoli-expression': {
            label: 'Expresión en E. coli',
            icon: '🧫',
            category: 'Expression',
            desc: 'Proyecto listo para expresar una proteína en E. coli con host, promotor, tag y protocolo de producción.',
            deliverables: ['Cassette de expresión', 'Módulo de producción', 'Ensayo de inducción', 'Purificación inicial', 'Quickstart'],
            fields: [
                { id: 'expressionGene', label: 'Proteína / gen', type: 'text', defaultValue: 'protein_of_interest', placeholder: 'protein_of_interest' },
                { id: 'ecoliHost', label: 'Host', type: 'select', defaultValue: 'E. coli BL21(DE3)', options: ['E. coli BL21(DE3)', 'E. coli K-12 MG1655', 'E. coli DH5α', 'E. coli TOP10'] },
                { id: 'expressionTag', label: 'Tag', type: 'select', defaultValue: '6xHis', options: ['6xHis', 'Strep-tag', 'MBP', 'GST', 'none'] },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || `${capitalizeLabel(opts.expressionGene || 'Protein')} in E. coli`,
                organism: opts.ecoliHost || opts.organism || 'E. coli BL21(DE3)',
                registryParts: ['T7_promoter@Custom', 'BBa_B0034@iGEM', 'BBa_B0015@iGEM'],
                tags: mergeUnique(['ecoli-expression', 'protein-production'], [slugifyLabel(opts.expressionGene), slugifyLabel(opts.expressionTag)]),
                description: opts.description || `Expresión heteróloga de ${opts.expressionGene || 'una proteína'} en ${opts.ecoliHost || 'E. coli BL21(DE3)'}.`,
                simMethod: 'ode',
            }),
        },
        'yeast-expression': {
            label: 'Expresión en Levadura',
            icon: '🍺',
            category: 'Expression',
            desc: 'Sistema de expresión heteróloga en levadura con promotor, secreción opcional y plan de cultivo.',
            deliverables: ['Cassette de expresión en levadura', 'Módulo de secreción', 'Protocolo de cultivo', 'Ensayo inicial', 'Documentación de diseño'],
            fields: [
                { id: 'yeastGene', label: 'Proteína / gen', type: 'text', defaultValue: 'protein_of_interest', placeholder: 'protein_of_interest' },
                { id: 'yeastStrain', label: 'Cepa', type: 'select', defaultValue: 'S. cerevisiae BY4741', options: ['S. cerevisiae BY4741', 'S. cerevisiae S288C', 'S. cerevisiae CEN.PK', 'P. pastoris X-33'] },
                { id: 'yeastPromoter', label: 'Promotor', type: 'select', defaultValue: 'pGAL1', options: ['pGAL1', 'pTEF1', 'pAOX1', 'pGPD'] },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || `${capitalizeLabel(opts.yeastGene || 'Protein')} in Yeast`,
                organism: opts.yeastStrain || opts.organism || 'S. cerevisiae BY4741',
                dependencies: {
                    yeast_genome: 'GCF_000146045.2',
                },
                registryParts: ['pGAL1@Custom', 'CYC1_terminator@Custom'],
                tags: mergeUnique(['yeast-expression', 'heterologous-expression'], [slugifyLabel(opts.yeastGene), slugifyLabel(opts.yeastPromoter)]),
                description: opts.description || `Expresión de ${opts.yeastGene || 'una proteína'} en ${opts.yeastStrain || 'levadura'} usando ${opts.yeastPromoter || 'pGAL1'}.`,
                simMethod: 'ode',
            }),
        },
        'toggle-switch': {
            label: 'Toggle Switch',
            icon: '🔀',
            category: 'Regulation',
            desc: 'Interruptor genético bistable con dos estados reportables y estructura lista para prueba.',
            deliverables: ['Circuito bistable', 'Módulo regulatorio', 'Ensayo de conmutación', 'Protocolo de validación', 'README'],
            fields: [],
            create: (name, opts = {}) => createManifest({
                name: name || 'GFP Toggle Switch',
                organism: opts.organism || 'E. coli K-12 MG1655',
                registryParts: ['BBa_R0040@iGEM', 'BBa_R0011@iGEM', 'BBa_E0040@iGEM', 'BBa_E1010@iGEM', 'BBa_B0034@iGEM', 'BBa_B0015@iGEM'],
                tags: ['toggle-switch', 'reporter', 'fluorescence'],
                description: opts.description || 'Interruptor genético bistable con GFP y mCherry.',
            }),
        },
        'metabolic-engineering': {
            label: 'Ingeniería Metabólica',
            icon: '🔬',
            category: 'Metabolic',
            desc: 'Optimización de producción y balance de flujo sobre un host metabólico.',
            deliverables: ['Ruta optimizada', 'Suposiciones FBA', 'Plan experimental', 'Protocolo', 'Modelo inicial'],
            fields: [
                { id: 'targetMetabolite', label: 'Metabolito objetivo', type: 'text', defaultValue: 'succinato', placeholder: 'succinato' },
                { id: 'fedBatchMode', label: 'Estrategia', type: 'select', defaultValue: 'batch', options: ['batch', 'fed-batch', 'continuous'] },
            ],
            create: (name, opts = {}) => createManifest({
                name: name || 'Metabolic Pathway Optimization',
                organism: opts.organism || 'E. coli K-12 MG1655',
                dependencies: {
                    ecoli_genome: 'GCF_000005845.2',
                    core_model: 'BiGG:e_coli_core',
                },
                simMethod: 'fba',
                tags: mergeUnique(['metabolic-engineering', 'fba', 'pathway'], [slugifyLabel(opts.targetMetabolite)]),
                description: opts.description || `Optimización metabólica orientada a ${opts.targetMetabolite || 'un metabolito objetivo'}.`,
            }),
        },
        'mammalian-cell': {
            label: 'Célula de Mamífero',
            icon: '🧪',
            category: 'Expression',
            desc: 'Plantilla para diseño de circuito en células HEK293T/CHO con documentación y ensayo base.',
            deliverables: ['Circuito base', 'Brief experimental', 'Ensayo inicial', 'Protocolo', 'README'],
            fields: [],
            create: (name, opts = {}) => createManifest({
                name: name || 'Mammalian Circuit Design',
                organism: opts.organism || 'HEK293T',
                biosafety: opts.biosafety || 2,
                tags: ['mammalian', 'hek293t', 'circuit'],
                description: opts.description || 'Circuito genético para célula de mamífero.',
            }),
        },
    };
  
    // ════════════════════════════════════════════════════════════════════════════
    // §4 — Validation Engine
    // ════════════════════════════════════════════════════════════════════════════
  
    /**
     * Validate a manifest object. Returns { valid, errors[], warnings[] }.
     */
    function validateManifest(manifest) {
        const errors   = [];
        const warnings = [];
  
        if (!manifest || typeof manifest !== 'object') {
            return { valid: false, errors: ['Manifest is not an object'], warnings };
        }
  
        // ── Required fields ─────────────────────────────────────────────────
        for (const field of REQUIRED_FIELDS) {
            if (!manifest[field]) {
                errors.push(`Missing required field: "${field}"`);
            }
        }
  
        // ── name ─────────────────────────────────────────────────────────────
        if (manifest.name && typeof manifest.name !== 'string') {
            errors.push('"name" must be a string');
        } else if (manifest.name && manifest.name.length > 128) {
            errors.push('"name" must be ≤ 128 characters');
        }
  
        // ── version (semver) ─────────────────────────────────────────────────
        if (manifest.version) {
            if (!/^\d+\.\d+\.\d+(-[\w.]+)?(\+[\w.]+)?$/.test(manifest.version)) {
                errors.push(`"version" must be valid semver (got "${manifest.version}")`);
            }
        }
  
        // ── schema_version ──────────────────────────────────────────────────
        if (manifest.schema_version && manifest.schema_version !== MANIFEST_VERSION) {
            warnings.push(`Schema version mismatch: expected ${MANIFEST_VERSION}, got ${manifest.schema_version}`);
        }
  
        // ── organism ─────────────────────────────────────────────────────────
        if (manifest.organism) {
            if (!VALID_ORGANISMS.has(manifest.organism) && manifest.organism !== 'Custom') {
                warnings.push(`Unknown organism "${manifest.organism}". Consider adding it to the registry or using "Custom".`);
            }
        }
  
        // ── biosafety ────────────────────────────────────────────────────────
        if (manifest.biosafety !== undefined) {
            if (!VALID_BSL.includes(manifest.biosafety)) {
                errors.push(`"biosafety" must be 1–4 (got ${manifest.biosafety})`);
            }
            if (manifest.biosafety >= 3) {
                warnings.push('⚠ BSL-3+ projects require institutional review and dedicated facilities');
            }
        }
  
        // ── parts ────────────────────────────────────────────────────────────
        if (manifest.parts) {
            if (manifest.parts.registry && Array.isArray(manifest.parts.registry)) {
                for (const ref of manifest.parts.registry) {
                    if (typeof ref !== 'string') {
                        errors.push('parts.registry entries must be strings');
                        break;
                    }
                    if (!ref.includes('@')) {
                        warnings.push(`Registry part "${ref}" should use format "PartID@Registry" (e.g. "BBa_E0040@iGEM")`);
                    } else {
                        const registry = ref.split('@')[1];
                        if (!VALID_REGISTRIES.has(registry)) {
                            warnings.push(`Unknown registry "${registry}" in part "${ref}"`);
                        }
                    }
                }
            }
        }
  
        // ── build_targets.synthesis.provider ─────────────────────────────────
        if (manifest.build_targets?.synthesis?.provider) {
            if (!VALID_SYNTHESIS_PROVIDERS.has(manifest.build_targets.synthesis.provider)) {
                warnings.push(`Unknown synthesis provider "${manifest.build_targets.synthesis.provider}"`);
            }
        }
  
        // ── build_targets.export_formats ─────────────────────────────────────
        if (manifest.build_targets?.export_formats) {
            for (const fmt of manifest.build_targets.export_formats) {
                if (!VALID_EXPORT_FORMATS.has(fmt)) {
                    warnings.push(`Unknown export format "${fmt}"`);
                }
            }
        }
  
        // ── dependencies ─────────────────────────────────────────────────────
        if (manifest.dependencies && typeof manifest.dependencies === 'object') {
            for (const [key, value] of Object.entries(manifest.dependencies)) {
                if (typeof value !== 'string') {
                    errors.push(`Dependency "${key}" value must be a string`);
                }
            }
        }
  
        // ── compiler ─────────────────────────────────────────────────────────
        if (manifest.compiler) {
            const validTargets = ['llvm', 'sbol', 'sbml', 'opentrons', 'all'];
            if (manifest.compiler.target && !validTargets.includes(manifest.compiler.target)) {
                warnings.push(`Unknown compiler target "${manifest.compiler.target}"`);
            }
        }
  
        // ── simulation ──────────────────────────────────────────────────────
        if (manifest.simulation) {
            const validMethods = ['gillespie', 'ode', 'fba', 'hybrid', 'stochastic'];
            if (manifest.simulation.default_method && !validMethods.includes(manifest.simulation.default_method)) {
                warnings.push(`Unknown simulation method "${manifest.simulation.default_method}"`);
            }
        }
  
        // ── scripts ──────────────────────────────────────────────────────────
        if (manifest.scripts && typeof manifest.scripts !== 'object') {
            errors.push('"scripts" must be an object');
        }

        // ── dbtl (Design → Build → Test → Learn cycle metadata) ──────────────
        if (manifest.dbtl) {
            if (typeof manifest.dbtl !== 'object' || Array.isArray(manifest.dbtl)) {
                errors.push('"dbtl" must be an object');
            } else {
                const validPhases = ['design', 'build', 'test', 'learn'];
                if (manifest.dbtl.phase && !validPhases.includes(String(manifest.dbtl.phase).toLowerCase())) {
                    warnings.push(`Unknown DBTL phase "${manifest.dbtl.phase}" (expected design|build|test|learn)`);
                }
                if (manifest.dbtl.history !== undefined && !Array.isArray(manifest.dbtl.history)) {
                    errors.push('"dbtl.history" must be an array');
                }
            }
        }
  
        return {
            valid: errors.length === 0,
            errors,
            warnings,
        };
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §5 — File I/O (via Electron IPC)
    // ════════════════════════════════════════════════════════════════════════════
  
    /** Read and parse the manifest from disk. */
    async function readManifest(rootDir) {
        const manifestPath = joinPath(rootDir, MANIFEST_FILENAME);
        const result = await FS.readFile(manifestPath);
        if (!result.success) {
            throw new Error(`Cannot read ${MANIFEST_FILENAME}: ${result.error || 'file not found'}`);
        }
        try {
            const raw = String(result.content || '').replace(/^\uFEFF/, '');
            return JSON.parse(raw);
        } catch (e) {
            throw new Error(`Invalid JSON in ${MANIFEST_FILENAME}: ${e.message}`);
        }
    }
  
    /** Write the manifest to disk (pretty-printed). */
    async function writeManifest(rootDir, manifest) {
        manifest.modified = new Date().toISOString();
        const manifestPath = joinPath(rootDir, MANIFEST_FILENAME);
        const json = JSON.stringify(manifest, null, 2) + '\n';
        const result = await FS.writeFile(manifestPath, json);
        if (!result.success) {
            throw new Error(`Failed to write ${MANIFEST_FILENAME}: ${result.error}`);
        }
        return result;
    }
  
    /** Read the lock-file (resolved dependency versions). */
    async function readLockfile(rootDir) {
        const lockPath = joinPath(rootDir, '.synbio', LOCKFILE_NAME);
        const result = await FS.readFile(lockPath);
        if (!result.success) return null;
        try {
            return JSON.parse(result.content);
        } catch {
            return null;
        }
    }
  
    /** Write the lock-file. */
    async function writeLockfile(rootDir, lockData) {
        const lockPath = joinPath(rootDir, '.synbio', LOCKFILE_NAME);
        const json = JSON.stringify(lockData, null, 2) + '\n';
        await FS.createFile(lockPath, json);
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §6 — Project Lifecycle (Create / Open / Save / Close)
    // ════════════════════════════════════════════════════════════════════════════
  
    /**
     * Create a new project on disk.
     * @param {string} rootDir  — absolute path where the project will be created
     * @param {object} opts     — { template, name, organism, ... }
     * @returns {{ manifest, rootDir, validation }}
     */
    async function createProject(rootDir, opts = {}) {
        // 1) Generate manifest from template or blank
        const templateKey = opts.template || 'blank';
        const tmpl = TEMPLATES[templateKey] || TEMPLATES['blank'];
        const manifest = tmpl.create(opts.name, opts);
  
        // Apply overrides
        if (opts.organism)    manifest.organism    = opts.organism;
        if (opts.description) manifest.description = opts.description;
        if (opts.biosafety)   manifest.biosafety   = opts.biosafety;
        if (opts.authors)     manifest.authors     = opts.authors;
        if (opts.license)     manifest.license     = opts.license;
  
        // 2) Validate
        const validation = validateManifest(manifest);
        if (!validation.valid) {
            throw new Error(`Invalid manifest: ${validation.errors.join('; ')}`);
        }
  
        // 3) Scaffold directory structure
        for (const dir of SCAFFOLD_DIRS) {
            const dirPath = joinPath(rootDir, dir);
            await FS.createFile(joinPath(dirPath, '.gitkeep'), '');
        }
  
        // 4) Scaffold files
        for (const [relPath, content] of Object.entries(SCAFFOLD_FILES)) {
            const filePath = joinPath(rootDir, relPath);
            const fileContent = content !== null ? content : generateReadme(manifest);
            await FS.createFile(filePath, fileContent);
        }
  
        // 5) Write manifest
        await writeManifest(rootDir, manifest);
  
        // 6) Generate initial lockfile
        const lockData = generateLockfile(manifest);
        await writeLockfile(rootDir, lockData);
  
        // 7) Generate starter bundle
        const starterBundle = generateStarterBundle(templateKey, manifest, opts, tmpl);
        for (const file of starterBundle) {
            await FS.createFile(joinPath(rootDir, file.path), file.content);
        }
  
        // 8) Set as current project
        _project  = manifest;
        _rootDir  = rootDir;
        _lockData = lockData;
        _explorerModelCache = null;
        _dirty    = false;
  
        // 9) Add to recent projects
        addRecent(rootDir, manifest.name);
  
        // 10) Notify watchers
        _notifyWatchers('project-created', { manifest, rootDir });
  
        return { manifest, rootDir, validation };
    }
  
    /**
     * Open an existing project from a directory containing project.synbio.
     * @param {string} rootDir — absolute path to project root
     * @returns {{ manifest, rootDir, validation, lockData }}
     */
    async function openProject(rootDir) {
        // 1) Read manifest
        const manifest = await readManifest(rootDir);
  
        // 2) Validate
        const validation = validateManifest(manifest);
  
        // 3) Read lockfile (optional)
        const lockData = await readLockfile(rootDir);
  
        // 4) Set as current project
        _project  = manifest;
        _rootDir  = rootDir;
        _lockData = lockData;
        _explorerModelCache = null;
        _dirty    = false;
  
        // 5) Add to recent
        addRecent(rootDir, manifest.name);
  
        // 6) Notify watchers
        _notifyWatchers('project-opened', { manifest, rootDir, validation });
  
        return { manifest, rootDir, validation, lockData };
    }
  
    /**
     * Save the current in-memory manifest to disk.
     */
    async function saveProject() {
        if (!_project || !_rootDir) {
            throw new Error('No project is currently open');
        }
        await writeManifest(_rootDir, _project);
        _explorerModelCache = null;
        _dirty = false;
        _notifyWatchers('project-saved', { manifest: _project, rootDir: _rootDir });
    }
  
    /**
     * Close the current project (in-memory only — no disk changes).
     */
    function closeProject() {
        const wasDirty = _dirty;
        const name = _project?.name;
        _project  = null;
        _rootDir  = null;
        _lockData = null;
        _explorerModelCache = null;
        _dirty    = false;
        _notifyWatchers('project-closed', { name, wasDirty });
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §7 — Manifest Mutations (with dirty tracking)
    // ════════════════════════════════════════════════════════════════════════════
  
    /** Update one or more fields in the manifest. Deep-merges objects. */
    function updateManifest(patch) {
        if (!_project) throw new Error('No project open');
        deepMerge(_project, patch);
        _project.modified = new Date().toISOString();
        _explorerModelCache = null;
        _dirty = true;
        _notifyWatchers('manifest-changed', { patch, manifest: _project });
        return _project;
    }
  
    /** Add a registry part reference (e.g. "BBa_E0040@iGEM"). */
    function addRegistryPart(partRef) {
        if (!_project) throw new Error('No project open');
        if (!_project.parts) _project.parts = { local: [], registry: [] };
        if (!_project.parts.registry.includes(partRef)) {
            _project.parts.registry.push(partRef);
            _explorerModelCache = null;
            _dirty = true;
            _notifyWatchers('part-added', { partRef });
        }
        return _project.parts.registry;
    }
  
    /** Remove a registry part reference. */
    function removeRegistryPart(partRef) {
        if (!_project?.parts?.registry) return;
        const idx = _project.parts.registry.indexOf(partRef);
        if (idx >= 0) {
            _project.parts.registry.splice(idx, 1);
            _explorerModelCache = null;
            _dirty = true;
            _notifyWatchers('part-removed', { partRef });
        }
    }
  
    /** Add a dependency (key → value), e.g. ("ecoli_genome", "GCF_000005845.2"). */
    function addDependency(key, value) {
        if (!_project) throw new Error('No project open');
        if (!_project.dependencies) _project.dependencies = {};
        _project.dependencies[key] = value;
        _explorerModelCache = null;
        _dirty = true;
        _notifyWatchers('dependency-added', { key, value });
    }
  
    /** Remove a dependency by key. */
    function removeDependency(key) {
        if (!_project?.dependencies) return;
        delete _project.dependencies[key];
        _explorerModelCache = null;
        _dirty = true;
        _notifyWatchers('dependency-removed', { key });
    }
  
    /** Set a project script. */
    function setScript(name, command) {
        if (!_project) throw new Error('No project open');
        if (!_project.scripts) _project.scripts = {};
        _project.scripts[name] = command;
        _explorerModelCache = null;
        _dirty = true;
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §8 — Dependency Resolution & Lockfile
    // ════════════════════════════════════════════════════════════════════════════
  
    /**
     * Generate a lockfile from the current manifest.
     * This records the exact versions/accessions of all dependencies and
     * registry parts so that the project is reproducible.
     */
    function generateLockfile(manifest) {
        const lock = {
            generated:      new Date().toISOString(),
            schema_version: MANIFEST_VERSION,
            resolved: {},
        };
  
        // Resolve registry parts
        if (manifest.parts?.registry) {
            for (const ref of manifest.parts.registry) {
                const [partId, registry] = ref.includes('@') ? ref.split('@') : [ref, 'unknown'];
                lock.resolved[ref] = {
                    type:     'part',
                    id:       partId,
                    registry: registry,
                    status:   'unresolved',
                    url:      resolveRegistryUrl(partId, registry),
                };
            }
        }
  
        // Resolve dependencies
        if (manifest.dependencies) {
            for (const [key, value] of Object.entries(manifest.dependencies)) {
                lock.resolved[key] = {
                    type:   'dependency',
                    value:  value,
                    status: 'unresolved',
                    url:    resolveDependencyUrl(key, value),
                };
            }
        }
  
        return lock;
    }
  
    /** Build the canonical URL for a registry part. */
    function resolveRegistryUrl(partId, registry) {
        switch (registry) {
            case 'iGEM':
                return `http://parts.igem.org/Part:${partId}`;
            case 'Addgene':
                return `https://www.addgene.org/${partId.replace('Addgene:', '')}/`;
            case 'SynBioHub':
                return `https://synbiohub.org/public/${partId}/1`;
            case 'NCBI':
                return `https://www.ncbi.nlm.nih.gov/nuccore/${partId}`;
            case 'UniProt':
                return `https://rest.uniprot.org/uniprotkb/${partId}`;
            default:
                return null;
        }
    }
  
    /** Build the canonical URL for a dependency reference. */
    function resolveDependencyUrl(key, value) {
        if (value.startsWith('GCF_') || value.startsWith('GCA_')) {
            return `https://www.ncbi.nlm.nih.gov/datasets/genome/${value}/`;
        }
        if (value.startsWith('BiGG:')) {
            const modelId = value.replace('BiGG:', '');
            return `http://bigg.ucsd.edu/models/${modelId}`;
        }
        if (value.startsWith('Addgene:')) {
            const id = value.replace('Addgene:', '');
            return `https://www.addgene.org/${id}/`;
        }
        return null;
    }
  
    /**
     * Attempt to resolve all unresolved items in the lockfile by querying
     * remote registries. This fetches metadata (not full sequences) to verify
     * the reference exists and capture its current version.
     */
    async function resolveDependencies() {
        if (!_project || !_rootDir) throw new Error('No project open');
        const lock = _lockData || generateLockfile(_project);
        let resolved = 0;
        let failed   = 0;
  
        for (const [ref, entry] of Object.entries(lock.resolved)) {
            if (entry.status === 'resolved') continue;
            if (!entry.url) {
                entry.status = 'skipped';
                continue;
            }
            try {
                const resp = await FS.fetchUrl(entry.url, { timeout: 10000 });
                if (resp.success) {
                    entry.status      = 'resolved';
                    entry.http_status = resp.status;
                    entry.resolved_at = new Date().toISOString();
                    resolved++;
                } else {
                    entry.status     = 'failed';
                    entry.error      = resp.error || `HTTP ${resp.status}`;
                    failed++;
                }
            } catch (e) {
                entry.status = 'failed';
                entry.error  = e.message;
                failed++;
            }
        }
  
        // Persist
        _lockData = lock;
        _explorerModelCache = null;
        await writeLockfile(_rootDir, lock);
        _notifyWatchers('dependencies-resolved', { resolved, failed, lock });
  
        return { resolved, failed, lock };
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §9 — Project Discovery & Recent Projects
    // ════════════════════════════════════════════════════════════════════════════
  
    /**
     * Scan a directory to see if it contains a project.synbio manifest.
     */
    async function detectProject(dirPath) {
        const manifestPath = joinPath(dirPath, MANIFEST_FILENAME);
        try {
            const stat = await FS.getFileStat(manifestPath);
            return stat && stat.success;
        } catch {
            return false;
        }
    }
  
    /** Get list of recent projects from localStorage. */
    function getRecentProjects() {
        try {
            const data = localStorage.getItem(RECENT_KEY);
            return data ? JSON.parse(data) : [];
        } catch {
            return [];
        }
    }
  
    /** Add entry to recent projects. */
    function addRecent(rootDir, name) {
        let recent = getRecentProjects();
        recent = recent.filter(r => r.path !== rootDir);
        recent.unshift({ path: rootDir, name, lastOpened: new Date().toISOString() });
        if (recent.length > MAX_RECENT) recent = recent.slice(0, MAX_RECENT);
        localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    }
  
    /** Remove entry from recent projects. */
    function removeRecent(rootDir) {
        let recent = getRecentProjects();
        recent = recent.filter(r => r.path !== rootDir);
        localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    }
  
    /** Clear all recent projects. */
    function clearRecent() {
        localStorage.removeItem(RECENT_KEY);
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §10 — Glob Pattern Matching (for parts.local, circuits, etc.)
    // ════════════════════════════════════════════════════════════════════════════
  
    /**
     * Given an array of glob patterns relative to the project root,
     * return a flat list of matching files by scanning the file tree.
     */
    async function resolveGlobs(patterns) {
        if (!_rootDir || !patterns || patterns.length === 0) return [];
        const matches = [];
  
        // Get full recursive listing
        const result = await FS.listDirectoryRecursive(_rootDir, 6);
        if (!result.success) return [];
  
        const allFiles = flattenTree(result.entries, _rootDir);
  
        for (const pattern of patterns) {
            const regex = globToRegex(pattern);
            for (const file of allFiles) {
                const relPath = file.replace(/\\/g, '/');
                if (regex.test(relPath)) {
                    matches.push(file);
                }
            }
        }
        return [...new Set(matches)];
    }
  
    /** Flatten recursive file listing into relative paths. */
    function flattenTree(entries, rootDir, prefix = '') {
        const results = [];
        for (const entry of entries) {
            const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.isDirectory && entry.children) {
                results.push(...flattenTree(entry.children, rootDir, relPath));
            } else if (!entry.isDirectory) {
                results.push(relPath);
            }
        }
        return results;
    }
  
    /** Convert a simple glob pattern to a regex.
     *  Supports: *, **, ?, {a,b} (brace expansion is simplified)
     */
    function globToRegex(pattern) {
        let re = pattern
            .replace(/\./g, '\\.')
            .replace(/\*\*/g, '§§')
            .replace(/\*/g, '[^/]*')
            .replace(/§§/g, '.*')
            .replace(/\?/g, '.');
        return new RegExp(`^${re}$`);
    }  
  
    // ════════════════════════════════════════════════════════════════════════════
    // §11 — Project Statistics & Summary
    // ════════════════════════════════════════════════════════════════════════════
  
    /** Compute project stats by scanning the file tree. */
    async function getProjectStats() {
        if (!_project || !_rootDir) return null;
  
        const result = await FS.listDirectoryRecursive(_rootDir, 6);
        if (!result.success) return null;
  
        const allFiles = flattenTree(result.entries, _rootDir);
  
        const stats = {
            totalFiles:       allFiles.length,
            bioScriptFiles:   allFiles.filter(f => f.endsWith('.bio')).length,
            fastaFiles:       allFiles.filter(f => /\.(fasta|fa|fna)$/.test(f)).length,
            genbankFiles:     allFiles.filter(f => /\.(gb|gbk)$/.test(f)).length,
            sbolFiles:        allFiles.filter(f => /\.(sbol|xml)$/.test(f)).length,
            sbmlFiles:        allFiles.filter(f => /\.sbml$/.test(f)).length,
            protocolFiles:    allFiles.filter(f => f.startsWith('protocols/')).length,
            experimentFiles:  allFiles.filter(f => f.startsWith('experiments/')).length,
            simulationFiles:  allFiles.filter(f => f.startsWith('simulations/')).length,
            registryParts:    _project.parts?.registry?.length || 0,
            dependencies:     Object.keys(_project.dependencies || {}).length,
        };
  
        return stats;
    }
  
    /**
     * Get a human-readable summary of the current project.
     */
    function getProjectSummary() {
        if (!_project) return null;
        return {
            name:          _project.name,
            version:       _project.version,
            organism:      _project.organism,
            biosafety:     `BSL-${_project.biosafety || 1}`,
            description:   _project.description || '(no description)',
            authors:       (_project.authors || []).join(', ') || '(none)',
            license:       _project.license || '(none)',
            created:       _project.created,
            modified:      _project.modified,
            registryParts: _project.parts?.registry?.length || 0,
            dependencies:  Object.keys(_project.dependencies || {}).length,
            compiler:      _project.compiler?.target || 'llvm',
            simMethod:     _project.simulation?.default_method || 'gillespie',
            tags:          (_project.tags || []).join(', '),
            dirty:         _dirty,
        };
    }

    async function getProjectExplorerModel(force = false) {
        if (!_project || !_rootDir) return null;
        const cacheKey = JSON.stringify({
            root: _rootDir,
            modified: _project.modified,
            dirty: _dirty,
            lockGenerated: _lockData?.generated || null,
        });

        if (!force && _explorerModelCache?.key === cacheKey) {
            return _explorerModelCache.model;
        }

        const files = await collectProjectArtifactFiles();
        const bioFiles = files.filter(file => /\.(bio|md|eln|sbml|ipynb)$/i.test(file.relPath));
        const filePayloads = await Promise.all(bioFiles.map(async (file) => {
            const absPath = joinPath(_rootDir, file.relPath);
            try {
                const result = await FS.readFile(absPath);
                return {
                    ...file,
                    content: result?.success ? String(result.content || '') : '',
                };
            } catch {
                return { ...file, content: '' };
            }
        }));

        const nodes = filePayloads.map((file) => buildExplorerNode(file)).filter(Boolean);
        const knownNames = nodes.map(node => node.name).filter(Boolean);

        nodes.forEach((node) => {
            node.dependencies = inferNodeDependencies(node, nodes, knownNames);
        });

        const systemMap = new Map();
        nodes.forEach((node) => {
            if (!systemMap.has(node.system)) {
                systemMap.set(node.system, { id: node.system, label: formatSystemLabel(node.system), count: 0, states: new Set(), entities: [] });
            }
            const bucket = systemMap.get(node.system);
            bucket.count += 1;
            bucket.states.add(node.experimentalState);
            bucket.entities.push({ name: node.name, kind: node.kind, relPath: node.relPath });
        });

        const modules = nodes.filter(node => node.kind === 'module');
        const nodeByPath = new Map(nodes.map(node => [node.relPath, node]));
        const edges = [];
        nodes.forEach((node) => {
            (node.dependencies || []).forEach((dep) => {
                if (nodeByPath.has(dep.relPath)) {
                    edges.push({ from: node.relPath, to: dep.relPath, type: dep.type, label: dep.label });
                }
            });
        });

        const dependencySummary = nodes.filter(node => (node.dependencies || []).length).slice(0, 12).map((node) => ({
            source: node,
            targets: node.dependencies.slice(0, 4).map(dep => ({ ...dep, node: nodeByPath.get(dep.relPath) || null })),
        }));

        const model = {
            generatedAt: new Date().toISOString(),
            summary: {
                systems: systemMap.size,
                nodes: nodes.length,
                modules: modules.length,
                dependencies: edges.length,
                notebooks: nodes.filter(node => node.kind === 'notebook').length,
            },
            systems: Array.from(systemMap.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
            modules: modules.sort((a, b) => compareStatusPriority(a.experimentalState, b.experimentalState) || a.name.localeCompare(b.name)),
            nodes,
            dependencySummary,
            externalDependencies: Object.entries(_project.dependencies || {}).map(([key, value]) => ({ key, value })),
        };

        _explorerModelCache = { key: cacheKey, model };
        return model;
    }

    async function collectProjectArtifactFiles() {
        if (!_rootDir) return [];
        const result = await FS.listDirectoryRecursive(_rootDir, 6);
        if (!result.success) return [];
        const allFiles = flattenTree(result.entries, _rootDir);
        return allFiles.map((relPath) => ({ relPath, kind: inferArtifactKind(relPath) }));
    }

    function inferArtifactKind(relPath) {
        const normalized = String(relPath || '').replace(/\\/g, '/').toLowerCase();
        if (normalized.startsWith('src/modules/')) return 'module';
        if (normalized.startsWith('src/circuits/')) return 'circuit';
        if (normalized.startsWith('src/plasmids/')) return 'plasmid';
        if (normalized.startsWith('src/parts/')) return 'part';
        if (normalized.startsWith('protocols/')) return 'protocol';
        if (normalized.startsWith('experiments/')) return 'experiment';
        if (normalized.startsWith('simulations/')) return 'simulation';
        if (normalized.endsWith('.ipynb')) return 'notebook';
        if (normalized.endsWith('.sbml')) return 'simulation';
        return 'artifact';
    }

    function buildExplorerNode(file) {
        const relPath = file.relPath;
        const content = String(file.content || '');
        const bioEntity = extractPrimaryBioEntity(content);
        const kind = bioEntity?.kind || file.kind;
        const name = bioEntity?.name || stripFileExtension(relPath.split('/').pop() || relPath);
        const organism = extractFieldValue(content, /organism\s*:\s*([^\n]+)/i) || _project.organism;
        const biosafetyText = extractFieldValue(content, /biosafety\s*:\s*BSL-?([0-9]+)/i);
        const biosafety = biosafetyText ? `BSL-${biosafetyText}` : `BSL-${_project.biosafety || 1}`;
        const system = inferBiologicalSystem(kind, name, content, relPath);
        const experimentalState = inferExperimentalState(kind, relPath, content);
        const directAction = inferPrimaryAction(kind);

        return {
            id: relPath,
            relPath,
            kind,
            name,
            organism,
            biosafety,
            system,
            experimentalState,
            content,
            desc: describeExplorerNode(kind, content),
            directAction,
        };
    }

    function extractPrimaryBioEntity(content) {
        const match = String(content || '').match(/^\s*(circuit|module|pathway|plasmid|protocol)\s+([A-Za-z_][A-Za-z0-9_]*)/m);
        if (!match) return null;
        const kindMap = { circuit: 'circuit', module: 'module', pathway: 'circuit', plasmid: 'plasmid', protocol: 'protocol' };
        return { kind: kindMap[match[1]] || match[1], name: match[2] };
    }

    function extractFieldValue(content, regex) {
        const match = String(content || '').match(regex);
        return match ? String(match[1] || '').trim().replace(/["';]/g, '') : '';
    }

    function stripFileExtension(name) {
        return String(name || '').replace(/\.[^.]+$/, '');
    }

    function inferBiologicalSystem(kind, name, content, relPath) {
        const text = `${kind} ${name} ${relPath} ${content}`.toLowerCase();
        if (/biosensor|sensor|reporter|fluores|readout|analyte/.test(text)) return 'sensing';
        if (/crispr|regul|repressor|toggle|switch|guide|dcas9/.test(text)) return 'regulation';
        if (/pathway|metabolic|enzyme|product|flux/.test(text)) return 'metabolic';
        if (/kill|containment|toxin|failsafe|biosafety/.test(text)) return 'containment';
        if (/protocol|experiment|notebook|eln|simulation|sbml/.test(text)) return 'operations';
        if (/plasmid|origin|vector/.test(text)) return 'vector';
        return 'expression';
    }

    function inferExperimentalState(kind, relPath, content) {
        const text = `${relPath} ${content}`.toLowerCase();
        if (/validated|verified|pass(ed)?|q[c|a] complete|accepted/.test(text)) return 'validated';
        if (/wet-?lab|executed|measured|assay|screen|plate reader|culture/.test(text) || kind === 'experiment') return 'experimental';
        if (/simulate|gillespie|ode|sbml|digital twin/.test(text) || kind === 'simulation') return 'simulated';
        if (/protocol|procedure|opentrons|workflow/.test(text) || kind === 'protocol') return 'protocol-ready';
        if (/draft|todo|placeholder|design|module/.test(text) || kind === 'module') return 'design';
        return 'planned';
    }

    function inferPrimaryAction(kind) {
        if (kind === 'simulation') return 'simulate';
        if (kind === 'protocol' || kind === 'notebook') return 'open';
        if (kind === 'circuit' || kind === 'module' || kind === 'plasmid') return 'canvas';
        return 'validate';
    }

    function describeExplorerNode(kind, content) {
        const text = String(content || '');
        const comment = text.split(/\r?\n/).find(line => /^\s*(\/\/|#)/.test(line));
        if (comment) return comment.replace(/^\s*(\/\/|#)\s*/, '').trim();
        const presets = {
            circuit: 'Circuito ensamblable y navegable desde el Explorer',
            module: 'Módulo reutilizable con estado experimental',
            plasmid: 'Vector/plásmido con integración de partes y backbone',
            protocol: 'Protocolo operativo vinculado al diseño',
            notebook: 'Notebook de análisis o validación',
            simulation: 'Modelo de simulación asociado al proyecto',
            experiment: 'Registro experimental y resultados',
            part: 'Catálogo de partes locales del proyecto',
        };
        return presets[kind] || 'Artefacto biológico del proyecto';
    }

    function inferNodeDependencies(node, nodes, knownNames) {
        const deps = [];
        const text = String(node.content || '');
        const lowerText = text.toLowerCase();
        const ownPath = node.relPath;
        const seen = new Set();

        nodes.forEach((candidate) => {
            if (candidate.relPath === ownPath) return;
            const namePattern = candidate.name && new RegExp(`\\b${escapeRegExp(candidate.name)}\\b`, 'i');
            const sameStem = stripFileExtension(candidate.relPath.split('/').pop()) === stripFileExtension(node.relPath.split('/').pop());
            const kindHint = node.kind === 'simulation' && /circuit|module|plasmid/.test(candidate.kind);
            const referenced = namePattern?.test(text) || lowerText.includes(candidate.relPath.toLowerCase()) || (sameStem && kindHint);
            if (!referenced) return;
            if (seen.has(candidate.relPath)) return;
            seen.add(candidate.relPath);
            deps.push({
                relPath: candidate.relPath,
                label: candidate.name,
                type: dependencyTypeFor(node.kind, candidate.kind),
            });
        });

        if ((node.kind === 'protocol' || node.kind === 'notebook') && !deps.length) {
            const fallback = nodes.find(candidate => candidate.kind === 'circuit' || candidate.kind === 'module');
            if (fallback) {
                deps.push({ relPath: fallback.relPath, label: fallback.name, type: 'context-link' });
            }
        }

        return deps;
    }

    function dependencyTypeFor(sourceKind, targetKind) {
        if (sourceKind === 'protocol' || sourceKind === 'experiment') return 'execution-link';
        if (sourceKind === 'simulation') return 'model-link';
        if (sourceKind === 'notebook') return 'analysis-link';
        if (targetKind === 'module') return 'module-link';
        if (targetKind === 'plasmid') return 'vector-link';
        return 'design-link';
    }

    function formatSystemLabel(system) {
        const labels = {
            sensing: 'Sensing',
            regulation: 'Regulation',
            metabolic: 'Metabolic',
            containment: 'Containment',
            operations: 'Operations',
            vector: 'Vector Systems',
            expression: 'Expression',
        };
        return labels[system] || humanizeLabel(system);
    }

    function compareStatusPriority(left, right) {
        const order = { experimental: 1, validated: 2, simulated: 3, 'protocol-ready': 4, design: 5, planned: 6 };
        return (order[left] || 99) - (order[right] || 99);
    }

    function renderStateBadge(state) {
        const palette = {
            experimental: '#3fb950',
            validated: '#56d4dd',
            simulated: '#79c0ff',
            'protocol-ready': '#d29922',
            design: '#bc8cff',
            planned: '#8b949e',
        };
        const color = palette[state] || '#8b949e';
        return `<span style="display:inline-flex;align-items:center;padding:3px 8px;border-radius:999px;border:1px solid ${color}55;background:${color}18;color:${color};font-size:10px;font-weight:600;">${escHtml(humanizeLabel(state))}</span>`;
    }

    function renderKindBadge(kind) {
        const icons = { circuit: '🧬', module: '🧩', plasmid: '🌀', protocol: '🔬', notebook: '📓', simulation: '📈', experiment: '🧪', part: '🧱', artifact: '📄' };
        return `<span style="display:inline-flex;align-items:center;gap:4px;color:#8b949e;font-size:10px;">${icons[kind] || '📄'} ${escHtml(humanizeLabel(kind))}</span>`;
    }

    function renderExplorerActionButton(action, relPath, label) {
        return `<button data-proj-entity-action="${escHtml(action)}" data-rel-path="${escHtml(relPath)}" style="padding:4px 8px;background:#161b22;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;cursor:pointer;font-size:10px;">${label}</button>`;
    }

    function renderExplorerHydratedSections(model) {
        const systemsHTML = model.systems.map(system => `
            <article style="border:1px solid #30363d;border-radius:10px;padding:10px;background:#0d1117;display:grid;gap:6px;">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                    <div style="font-size:12px;font-weight:600;color:#f0f6fc;">${escHtml(system.label)}</div>
                    <span style="font-size:11px;color:#8b949e;">${system.count}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">${Array.from(system.states).map(renderStateBadge).join('')}</div>
                <div style="font-size:11px;color:#8b949e;line-height:1.4;">${system.entities.slice(0, 3).map(entity => entity.name).join(' · ') || 'Sin entidades'}</div>
            </article>`).join('') || '<div style="color:#8b949e;font-size:11px;">No se detectaron sistemas biológicos todavía.</div>';

        const moduleHTML = model.modules.slice(0, 8).map(node => `
            <article style="border:1px solid #30363d;border-radius:10px;padding:10px;background:#0d1117;display:grid;gap:6px;">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
                    <div>
                        <div style="font-size:12px;font-weight:600;color:#f0f6fc;">${escHtml(node.name)}</div>
                        <div style="font-size:10px;color:#8b949e;">${escHtml(node.organism)} · ${escHtml(node.biosafety)}</div>
                    </div>
                    ${renderStateBadge(node.experimentalState)}
                </div>
                <div style="font-size:11px;color:#8b949e;line-height:1.45;">${escHtml(node.desc)}</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    ${renderKindBadge(node.kind)}
                    <span style="font-size:10px;color:#79c0ff;">${escHtml(formatSystemLabel(node.system))}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    ${renderExplorerActionButton('open', node.relPath, 'Abrir')}
                    ${renderExplorerActionButton('canvas', node.relPath, 'Canvas')}
                    ${renderExplorerActionButton('validate', node.relPath, 'Validar')}
                </div>
            </article>`).join('') || '<div style="color:#8b949e;font-size:11px;">No hay módulos detectados en el proyecto.</div>';

        const dependencyHTML = model.dependencySummary.map(entry => `
            <article style="border:1px solid #30363d;border-radius:10px;padding:10px;background:#0d1117;display:grid;gap:8px;">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
                    <div>
                        <div style="font-size:12px;font-weight:600;color:#f0f6fc;">${escHtml(entry.source.name)}</div>
                        <div style="font-size:10px;color:#8b949e;">${escHtml(entry.source.relPath)}</div>
                    </div>
                    ${renderKindBadge(entry.source.kind)}
                </div>
                <div style="display:grid;gap:6px;">
                    ${entry.targets.map(target => `
                        <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;background:#11161d;border-radius:8px;padding:8px;">
                            <div>
                                <div style="font-size:11px;color:#c9d1d9;">${escHtml(target.label)}</div>
                                <div style="font-size:10px;color:#8b949e;">${escHtml(humanizeLabel(target.type))}</div>
                            </div>
                            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                ${renderExplorerActionButton('open', target.relPath, 'Abrir')}
                                ${target.node && /circuit|module|plasmid/.test(target.node.kind) ? renderExplorerActionButton('canvas', target.relPath, 'Canvas') : ''}
                                ${target.node && /simulation|circuit|module/.test(target.node.kind) ? renderExplorerActionButton('simulate', target.relPath, 'Simular') : ''}
                            </div>
                        </div>`).join('')}
                </div>
            </article>`).join('') || '<div style="color:#8b949e;font-size:11px;">No se detectaron enlaces entre circuitos, módulos, protocolos y notebooks.</div>';

        return {
            systemsHTML,
            moduleHTML,
            dependencyHTML,
        };
    }

    async function hydrateProjectExplorer(container) {
        const systemsEl = container.querySelector('#proj-system-view');
        const modulesEl = container.querySelector('#proj-module-state');
        const depsEl = container.querySelector('#proj-dependency-map');
        if (!systemsEl || !modulesEl || !depsEl) return;

        systemsEl.innerHTML = '<div style="font-size:11px;color:#8b949e;">Analizando sistemas biológicos…</div>';
        modulesEl.innerHTML = '<div style="font-size:11px;color:#8b949e;">Indexando estado experimental de módulos…</div>';
        depsEl.innerHTML = '<div style="font-size:11px;color:#8b949e;">Resolviendo dependencias entre artefactos…</div>';

        try {
            const model = await getProjectExplorerModel();
            if (!model) return;
            const rendered = renderExplorerHydratedSections(model);
            systemsEl.innerHTML = rendered.systemsHTML;
            modulesEl.innerHTML = rendered.moduleHTML;
            depsEl.innerHTML = rendered.dependencyHTML;

            const summarySystems = container.querySelector('#proj-system-count');
            const summaryModules = container.querySelector('#proj-module-count');
            const summaryDeps = container.querySelector('#proj-dependency-count');
            if (summarySystems) summarySystems.textContent = String(model.summary.systems);
            if (summaryModules) summaryModules.textContent = String(model.summary.modules);
            if (summaryDeps) summaryDeps.textContent = String(model.summary.dependencies);
        } catch (err) {
            const message = `No se pudo construir el mapa biológico: ${err.message}`;
            systemsEl.innerHTML = `<div style="font-size:11px;color:#f85149;">${escHtml(message)}</div>`;
            modulesEl.innerHTML = '<div style="font-size:11px;color:#8b949e;">Mapa no disponible</div>';
            depsEl.innerHTML = '<div style="font-size:11px;color:#8b949e;">Dependencias no disponibles</div>';
        }
    }

    async function executeExplorerEntityAction(action, relPath, hooks = {}, statusEl = null) {
        const log = hooks.onLog || (() => {});
        const openInEditor = hooks.onOpenFile || (() => {});
        const switchToCanvas = hooks.onSwitchToCanvas || (() => {});
        const runSimulation = hooks.onSimulate || (() => {});
        const runValidation = hooks.onValidate || (() => {});
        const absPath = relPath ? joinPath(_rootDir, relPath) : null;

        try {
            if (absPath && action !== 'simulate-global' && action !== 'validate-global' && action !== 'canvas-global') {
                await openInEditor(absPath);
            }
            if (action === 'open') {
                if (statusEl) statusEl.innerHTML = `<span style="color:#58a6ff;">📂 ${escHtml(relPath)}</span>`;
                return;
            }
            if (action === 'canvas' || action === 'canvas-global') {
                switchToCanvas(absPath);
                if (statusEl) statusEl.innerHTML = '<span style="color:#3fb950;">🧬 Vista canvas abierta</span>';
                return;
            }
            if (action === 'simulate' || action === 'simulate-global') {
                runSimulation(absPath);
                if (statusEl) statusEl.innerHTML = '<span style="color:#3fb950;">📈 Simulación lanzada</span>';
                return;
            }
            if (action === 'validate' || action === 'validate-global') {
                runValidation(absPath);
                if (statusEl) statusEl.innerHTML = '<span style="color:#3fb950;">✅ Validación lanzada</span>';
                return;
            }
        } catch (err) {
            log(`❌ Acción ${action} falló: ${err.message}`, 'error');
            if (statusEl) statusEl.innerHTML = `<span style="color:#f85149;">❌ ${escHtml(err.message)}</span>`;
        }
    }

    function escapeRegExp(value) {
        return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §12 — Watcher / Event System
    // ════════════════════════════════════════════════════════════════════════════
  
    function onProjectEvent(callback) {
        if (typeof callback === 'function') _watchers.push(callback);
        return () => { _watchers = _watchers.filter(w => w !== callback); };
    }
  
    function _notifyWatchers(event, data) {
        for (const cb of _watchers) {
            try { cb(event, data); } catch (e) {
                console.error('[ProjectEngine] watcher error:', e);
            }
        }
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §13 — Generators (scaffolding helpers)
    // ════════════════════════════════════════════════════════════════════════════
  
    function generateGitignore() {
        return [
            '# SynBio Studio',
            'build/',
            '.synbio/cache/',
            '.synbio/*.lock',
            '*.pyc',
            '__pycache__/',
            'node_modules/',
            '.DS_Store',
            'Thumbs.db',
            '',
            '# Compiled outputs',
            '*.ll',
            '*.bc',
            '*.o',
            '',
            '# Temporary',
            '*.tmp',
            '*.bak',
            '~*',
            '',
        ].join('\n');
    }
  
    function generateReadme(manifest) {
        return [
            `# ${manifest.name}`,
            '',
            manifest.description || '_No description provided._',
            '',
            '## Overview',
            '',
            `- **Organism:** ${manifest.organism || 'N/A'}`,
            `- **Biosafety Level:** BSL-${manifest.biosafety || 1}`,
            `- **Schema Version:** ${manifest.schema_version}`,
            '',
            '## Directory Structure',
            '',
            '```',
            '├── project.synbio          # Project manifest',
            '├── src/',
            '│   ├── parts/             # Biological parts (.bio)',
            '│   ├── circuits/          # Genetic circuits (.bio)',
            '│   └── modules/           # Reusable modules (.bio)',
            '├── experiments/            # ELN experiments (.eln)',
            '├── simulations/            # SBML models (.sbml)',
            '├── protocols/              # Lab protocols (.md)',
            '├── data/                   # Raw data',
            '├── docs/                   # Documentation',
            '└── build/                  # Compiled outputs',
            '```',
            '',
            '## Getting Started',
            '',
            '1. Open this folder in SynBio Studio',
            '2. The project manifest will be auto-detected',
            `3. Revisa docs/quickstart.md para el recorrido guiado del starter`,
            `4. Run \`synbio build\` to compile all circuits`,
            `5. Run \`synbio simulate\` to run simulations`,
            '',
            `## Dependencies`,
            '',
            ...(manifest.dependencies
                ? Object.entries(manifest.dependencies).map(([k, v]) => `- **${k}**: ${v}`)
                : ['_None_']),
            '',
            '## Registry Parts',
            '',
            ...(manifest.parts?.registry?.length
                ? manifest.parts.registry.map(r => `- ${r}`)
                : ['_None_']),
            '',
            '---',
            `_Generated by SynBio Studio on ${new Date().toISOString().split('T')[0]}_`,
            '',
        ].join('\n');
    }
  
    function generateStarterBioScript(manifest, templateKey = 'blank', opts = {}) {
        const safeProjectName = sanitizeSymbol(manifest.name || 'main_project');
        const safeOrganism = sanitizeSymbol(manifest.organism || 'E_coli');
        const simulationMethod = manifest.simulation?.default_method || 'gillespie';
        const simulationTime = manifest.simulation?.time || 1000;
        const provider = manifest.build_targets?.synthesis?.provider || 'IDT';
        const context = getTemplateContext(templateKey, manifest, opts);

        const header = [
            `// ============================================================================`,
            `// ${manifest.name || 'Main Circuit'} — Starter generado por SynBio Studio`,
            `// Template: ${templateKey}`,
            `// ============================================================================`,
            ``,
        ];

        switch (templateKey) {
            case 'biosensor':
                return header.concat([
                    `circuit ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 1}`,
                    ``,
                    `    // Sensor input`,
                    `    promoter: ${sanitizeSymbol(context.sensorPromoter)}`,
                    `    rbs: BBa_B0034`,
                    `    reporter: ${sanitizeSymbol(context.reporter)}`,
                    `    terminator: BBa_B0015`,
                    ``,
                    `    // Objective: detect ${context.analyte}`,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
            case 'crispri':
                return header.concat([
                    `module dCas9_controller {`,
                    `    promoter: pTet`,
                    `    gene: dCas9`,
                    `    terminator: BBa_B0015`,
                    `}`,
                    ``,
                    `circuit ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 2}`,
                    ``,
                    `    gene: ${sanitizeSymbol(context.targetGene)}`,
                    `    reporter: ${sanitizeSymbol(context.crisprReporter)}`,
                    `    // TODO: diseñar ${context.guideCount} guías frente a ${context.targetGene}`,
                    ``,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
            case 'pathway':
            case 'metabolic-engineering':
                return header.concat([
                    `pathway ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 1}`,
                    ``,
                    `    metabolite: ${sanitizeSymbol(context.product)}`,
                    `    // Define ${context.pathwaySteps} pathway steps below`,
                    ...buildIndexedLines(Number(context.pathwaySteps || 3), (index) => `    enzyme: enzyme_step_${index + 1}`),
                    ``,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
            case 'reporter-assay':
                return header.concat([
                    `circuit ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 1}`,
                    ``,
                    `    promoter: pAssay`,
                    `    rbs: BBa_B0034`,
                    `    reporter: ${sanitizeSymbol(context.assayReporter)}`,
                    `    terminator: BBa_B0015`,
                    ``,
                    `    // Assay readout: ${context.assayReadout}`,
                    `    // Condition: ${context.assayInducer}`,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
            case 'kill-switch':
                return header.concat([
                    `module containment_layer {`,
                    `    promoter: pContainment`,
                    `    gene: ${sanitizeSymbol(context.toxinGene)}`,
                    `    terminator: BBa_B0015`,
                    `}`,
                    ``,
                    `circuit ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 2}`,
                    ``,
                    `    gene: ${sanitizeSymbol(context.toxinGene)}`,
                    `    // Trigger: ${context.triggerSignal}`,
                    `    // Layers: ${context.failSafeLayers}`,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
            case 'ecoli-expression':
                return header.concat([
                    `circuit ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 1}`,
                    ``,
                    `    promoter: T7_promoter`,
                    `    rbs: BBa_B0034`,
                    `    gene: ${sanitizeSymbol(context.expressionGene)}`,
                    `    terminator: BBa_B0015`,
                    `    // Purification tag: ${context.expressionTag}`,
                    ``,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
            case 'yeast-expression':
                return header.concat([
                    `circuit ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 1}`,
                    ``,
                    `    promoter: ${sanitizeSymbol(context.yeastPromoter)}`,
                    `    gene: ${sanitizeSymbol(context.yeastGene)}`,
                    `    terminator: CYC1_terminator`,
                    `    // Strain: ${context.yeastStrain}`,
                    ``,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
            default:
                return header.concat([
                    `circuit ${safeProjectName} {`,
                    `    organism: ${safeOrganism}`,
                    `    biosafety: BSL-${manifest.biosafety || 1}`,
                    ``,
                    `    // Define your parts here`,
                    `    // promoter: BBa_J23100`,
                    `    // rbs: BBa_B0034`,
                    `    // gene: your_gene`,
                    `    // terminator: BBa_B0015`,
                    ``,
                    `    @simulate(method="${simulationMethod}", time=${simulationTime})`,
                    `    @build(provider="${provider}")`,
                    `}`,
                    ``,
                ]).join('\n');
        }
    }

    function generateStarterBundle(templateKey, manifest, opts = {}, tmpl = TEMPLATES[templateKey] || TEMPLATES.blank) {
        const templateSlug = templateKey.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
        return [
            { path: 'src/circuits/main.bio', content: generateStarterBioScript(manifest, templateKey, opts) },
            { path: `src/parts/${templateSlug}-parts.bio`, content: generateStarterPartsCatalog(manifest, templateKey, opts) },
            { path: `src/modules/${templateSlug}-module.bio`, content: generateStarterModuleBio(manifest, templateKey, opts) },
            { path: 'protocols/01_project_setup.md', content: generateStarterProtocol(manifest, templateKey, opts, tmpl) },
            { path: 'experiments/01_initial_screen.eln', content: generateStarterExperiment(manifest, templateKey, opts, tmpl) },
            { path: 'simulations/baseline.sbml', content: generateStarterSimulation(manifest, templateKey, opts) },
            { path: 'docs/design-brief.md', content: generateStarterDesignBrief(manifest, templateKey, opts, tmpl) },
            { path: 'docs/quickstart.md', content: generateStarterQuickstart(manifest, templateKey, opts, tmpl) },
        ];
    }

    function generateStarterPartsCatalog(manifest, templateKey, opts = {}) {
        const context = getTemplateContext(templateKey, manifest, opts);
        const registryParts = manifest.parts?.registry || [];
        return [
            `// Parts catalog for ${manifest.name}`,
            `// Template: ${templateKey}`,
            '',
            ...(registryParts.length ? registryParts.map(part => `part: ${part.split('@')[0]}  // source ${part.split('@')[1] || 'Custom'}`) : ['// Add local parts here']),
            '',
            `// Template context`,
            ...Object.entries(context)
                .filter(([, value]) => value !== undefined && value !== null && value !== '')
                .map(([key, value]) => `// ${key}: ${value}`),
            '',
        ].join('\n');
    }

    function generateStarterModuleBio(manifest, templateKey, opts = {}) {
        const context = getTemplateContext(templateKey, manifest, opts);
        const moduleName = sanitizeSymbol(`${templateKey}_module`);
        return [
            `module ${moduleName} {`,
            `    // Reusable module for ${manifest.name}`,
            `    // Customize these placeholders before assembling the final circuit`,
            ...Object.entries(context)
                .filter(([, value]) => value !== undefined && value !== null && value !== '')
                .slice(0, 4)
                .map(([key, value]) => `    // ${key}: ${value}`),
            `}`,
            '',
        ].join('\n');
    }

    function generateStarterProtocol(manifest, templateKey, opts = {}, tmpl = TEMPLATES[templateKey] || TEMPLATES.blank) {
        const context = getTemplateContext(templateKey, manifest, opts);
        return [
            `# 01 Project Setup — ${manifest.name}`,
            '',
            `Template: ${tmpl.label}`,
            `Organism: ${manifest.organism}`,
            `Biosafety: BSL-${manifest.biosafety || 1}`,
            '',
            '## Objective',
            '',
            manifest.description || `Arrancar el proyecto ${manifest.name} y preparar el primer ciclo diseño-construcción-test.`,
            '',
            '## Initial Materials',
            '',
            '- Starter construct map from src/circuits/main.bio',
            '- Parts list from src/parts/',
            '- Experimental notebook entry experiments/01_initial_screen.eln',
            '- Controls: negativo, positivo, blanco de medio',
            '',
            '## Template-Specific Inputs',
            '',
            ...Object.entries(context).map(([key, value]) => `- ${humanizeLabel(key)}: ${value}`),
            '',
            '## First Actions',
            '',
            '1. Revisar y completar el circuito base en src/circuits/main.bio.',
            '2. Confirmar partes disponibles y dependencias externas.',
            '3. Ejecutar build y validación en SynBio Studio.',
            '4. Documentar las primeras hipótesis en docs/design-brief.md.',
            '5. Planificar controles y réplicas antes de wet-lab.',
            '',
        ].join('\n');
    }

    function generateStarterExperiment(manifest, templateKey, opts = {}, tmpl = TEMPLATES[templateKey] || TEMPLATES.blank) {
        const context = getTemplateContext(templateKey, manifest, opts);
        return [
            `EXPERIMENT: Initial Screen`,
            `PROJECT: ${manifest.name}`,
            `TEMPLATE: ${tmpl.label}`,
            `DATE: ${new Date().toISOString().split('T')[0]}`,
            '',
            'OBJECTIVE',
            manifest.description || `Validar el starter ${tmpl.label} en su primera iteración.`,
            '',
            'VARIABLES',
            ...Object.entries(context).map(([key, value]) => `${humanizeLabel(key)}: ${value}`),
            '',
            'CONTROLS',
            'negative_control: empty_vector',
            'positive_control: known_positive_construct',
            'technical_replicates: 3',
            '',
            'SUCCESS CRITERIA',
            '- Señal separable del fondo',
            '- Constructo consistente con el diseño',
            '- Registro completo de condiciones y observaciones',
            '',
            'NOTES',
            '- Completar con lotes, OD inicial, medio, temperatura e inducción.',
            '',
        ].join('\n');
    }

    function generateStarterSimulation(manifest, templateKey, opts = {}) {
        const context = getTemplateContext(templateKey, manifest, opts);
        const modelId = sanitizeSymbol(`${manifest.name || templateKey}_baseline`);
        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">',
            `  <model id="${modelId}" name="${escapeXml(manifest.name || templateKey)}">`,
            '    <notes>',
            `      <p>Starter simulation for ${escapeXml(manifest.name || templateKey)}</p>`,
            `      <p>Template: ${escapeXml(templateKey)}</p>`,
            ...Object.entries(context).map(([key, value]) => `      <p>${escapeXml(humanizeLabel(key))}: ${escapeXml(String(value))}</p>`),
            '    </notes>',
            '  </model>',
            '</sbml>',
            '',
        ].join('\n');
    }

    function generateStarterDesignBrief(manifest, templateKey, opts = {}, tmpl = TEMPLATES[templateKey] || TEMPLATES.blank) {
        const context = getTemplateContext(templateKey, manifest, opts);
        return [
            `# Design Brief — ${manifest.name}`,
            '',
            `Starter: ${tmpl.icon} ${tmpl.label}`,
            '',
            '## Goal',
            '',
            manifest.description || `Definir y ejecutar el proyecto ${manifest.name}.`,
            '',
            '## Deliverables',
            '',
            ...(tmpl.deliverables || []).map(item => `- ${item}`),
            '',
            '## Initial Assumptions',
            '',
            ...Object.entries(context).map(([key, value]) => `- ${humanizeLabel(key)}: ${value}`),
            '',
            '## Risks To Review',
            '',
            '- Compatibilidad del host con las partes seleccionadas.',
            '- Carga metabólica o toxicidad del circuito.',
            '- Disponibilidad real de plasmidios, partes o reactivos.',
            '',
        ].join('\n');
    }

    function generateStarterQuickstart(manifest, templateKey, opts = {}, tmpl = TEMPLATES[templateKey] || TEMPLATES.blank) {
        return [
            `# Quickstart — ${manifest.name}`,
            '',
            `Este starter viene con una estructura ya preparada para ${tmpl.label.toLowerCase()}.`,
            '',
            '## Qué editar primero',
            '',
            '1. src/circuits/main.bio',
            '2. src/parts/*.bio',
            '3. docs/design-brief.md',
            '4. experiments/01_initial_screen.eln',
            '',
            '## Qué ejecutar después',
            '',
            '1. Validar el proyecto desde SynBio Studio.',
            '2. Abrir las herramientas de simulación y partes.',
            '3. Ajustar el protocolo inicial para tu setup real.',
            '4. Registrar resultados y actualizar el manifest si cambian dependencias.',
            '',
        ].join('\n');
    }

    function getTemplateContext(templateKey, manifest, opts = {}) {
        switch (templateKey) {
            case 'biosensor':
                return {
                    analyte: opts.analyte || 'lactato',
                    reporter: opts.reporter || 'sfGFP',
                    sensorPromoter: opts.sensorPromoter || 'pSensor',
                };
            case 'crispri':
                return {
                    targetGene: opts.targetGene || 'lacZ',
                    guideCount: opts.guideCount || '2',
                    crisprReporter: opts.crisprReporter || 'sfGFP',
                };
            case 'pathway':
                return {
                    product: opts.product || 'licopeno',
                    pathwaySteps: opts.pathwaySteps || '3',
                    carbonSource: opts.carbonSource || 'glucosa',
                };
            case 'metabolic-engineering':
                return {
                    targetMetabolite: opts.targetMetabolite || 'succinato',
                    fedBatchMode: opts.fedBatchMode || 'batch',
                    product: opts.targetMetabolite || 'succinato',
                    pathwaySteps: '3',
                };
            case 'reporter-assay':
                return {
                    assayReporter: opts.assayReporter || 'sfGFP',
                    assayInducer: opts.assayInducer || 'IPTG gradient',
                    assayReadout: opts.assayReadout || 'plate-reader',
                };
            case 'kill-switch':
                return {
                    triggerSignal: opts.triggerSignal || 'absence_of_arabinose',
                    toxinGene: opts.toxinGene || 'ccdB',
                    failSafeLayers: opts.failSafeLayers || '2',
                };
            case 'ecoli-expression':
                return {
                    expressionGene: opts.expressionGene || 'protein_of_interest',
                    ecoliHost: opts.ecoliHost || manifest.organism || 'E. coli BL21(DE3)',
                    expressionTag: opts.expressionTag || '6xHis',
                };
            case 'yeast-expression':
                return {
                    yeastGene: opts.yeastGene || 'protein_of_interest',
                    yeastStrain: opts.yeastStrain || manifest.organism || 'S. cerevisiae BY4741',
                    yeastPromoter: opts.yeastPromoter || 'pGAL1',
                };
            default:
                return {
                    organism: manifest.organism,
                    biosafety: `BSL-${manifest.biosafety || 1}`,
                };
        }
    }

    function renderTemplateFields(templateKey) {
        const tmpl = TEMPLATES[templateKey] || TEMPLATES.blank;
        if (!tmpl.fields?.length) {
            return '<div style="font-size:12px;color:#8b949e;">Esta plantilla no necesita parámetros extra. El starter se genera con la estructura recomendada por defecto.</div>';
        }
        return `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                ${tmpl.fields.map(field => renderTemplateField(field)).join('')}
            </div>`;
    }

    function renderTemplateField(field) {
        const baseStyle = 'width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:13px;';
        const label = `<label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">${field.label}</label>`;
        if (field.type === 'select') {
            return `
                <div>
                    ${label}
                    <select data-template-field="${field.id}" style="${baseStyle}">
                        ${field.options.map(option => `<option value="${escHtml(option)}" ${option === field.defaultValue ? 'selected' : ''}>${escHtml(option)}</option>`).join('')}
                    </select>
                </div>`;
        }
        if (field.type === 'textarea') {
            return `
                <div style="grid-column:span 2;">
                    ${label}
                    <textarea data-template-field="${field.id}" rows="3" style="${baseStyle}resize:vertical;" placeholder="${escHtml(field.placeholder || '')}">${escHtml(field.defaultValue || '')}</textarea>
                </div>`;
        }
        return `
            <div>
                ${label}
                <input data-template-field="${field.id}" type="text" value="${escHtml(field.defaultValue || '')}" placeholder="${escHtml(field.placeholder || '')}" style="${baseStyle}">
            </div>`;
    }

    function humanizeLabel(value) {
        return String(value || '')
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/^./, char => char.toUpperCase());
    }

    function capitalizeLabel(value) {
        const text = String(value || '').trim();
        return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
    }

    function slugifyLabel(value) {
        return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }

    function mergeUnique(base = [], extras = []) {
        return [...new Set([...(base || []), ...(extras || []).filter(Boolean)])];
    }

    function sanitizeSymbol(value) {
        return String(value || '')
            .replace(/[^A-Za-z0-9_]/g, '_')
            .replace(/_+/g, '_')
            .replace(/^([^A-Za-z_])/, '_$1')
            .replace(/^_+$/, 'placeholder');
    }

    function buildIndexedLines(count, factory) {
        const total = Number.isFinite(count) ? count : Number.parseInt(count, 10);
        const safeCount = Number.isFinite(total) && total > 0 ? total : 3;
        return Array.from({ length: safeCount }, (_, index) => factory(index));
    }

    function escapeXml(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §14 — UI Integration: New Project Dialog Renderer
    // ════════════════════════════════════════════════════════════════════════════
  
    /**
     * Render the "New Project" dialog as an HTML panel.
     * @param {HTMLElement} container — target container
     * @param {Function}    onDone    — callback({ rootDir, manifest }) when created
     */
    function renderNewProjectDialog(container, onDone) {
        container.innerHTML = `
        <div class="synbio-dialog" style="padding:16px;color:#c9d1d9;font-family:var(--font-family);">
            <h3 style="color:#58a6ff;margin:0 0 16px;">🧬 Nuevo Proyecto SynBio</h3>
            <div style="margin:0 0 16px;padding:12px 14px;background:linear-gradient(135deg,#0f1f33,#161b22);border:1px solid #1f6feb;border-radius:10px;">
                <div style="font-size:13px;color:#e6edf3;font-weight:600;margin-bottom:6px;">Quick Starts Profesionales</div>
                <div style="font-size:12px;color:#8b949e;line-height:1.6;">Selecciona un starter vertical y SynBio Studio generará el circuito base, catálogo de partes, protocolo inicial, documentación y ensayo de arranque.</div>
            </div>
  
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                <!-- Name -->
                <div style="grid-column:span 2;">
                    <label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">Nombre del Proyecto *</label>
                    <input id="np-name" type="text" value="My SynBio Project"
                           style="width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:14px;">
                </div>
  
                <!-- Description -->
                <div style="grid-column:span 2;">
                    <label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">Descripción</label>
                    <textarea id="np-desc" rows="2"
                              style="width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:13px;resize:vertical;"
                              placeholder="Optional project description..."></textarea>
                </div>
  
                <!-- Template -->
                <div>
                    <label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">Plantilla</label>
                    <select id="np-template"
                            style="width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:13px;">
                        ${Object.entries(TEMPLATES).map(([key, tmpl]) =>
                            `<option value="${key}">${tmpl.icon} ${tmpl.label}</option>`
                        ).join('')}
                    </select>
                </div>
  
                <!-- Organism -->
                <div>
                    <label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">Organismo</label>
                    <select id="np-organism"
                            style="width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:13px;">
                        ${[...VALID_ORGANISMS].map(o =>
                            `<option value="${o}" ${o === 'E. coli K-12 MG1655' ? 'selected' : ''}>${o}</option>`
                        ).join('')}
                    </select>
                </div>
  
                <!-- Biosafety -->
                <div>
                    <label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">Nivel Bioseguridad</label>
                    <select id="np-bsl"
                            style="width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:13px;">
                        <option value="1" selected>BSL-1</option>
                        <option value="2">BSL-2</option>
                        <option value="3">BSL-3 ⚠</option>
                        <option value="4">BSL-4 ☠</option>
                    </select>
                </div>
  
                <!-- License -->
                <div>
                    <label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">Licencia</label>
                    <select id="np-license"
                            style="width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:13px;">
                        <option value="MIT" selected>MIT</option>
                        <option value="Apache-2.0">Apache 2.0</option>
                        <option value="BSD-3-Clause">BSD 3-Clause</option>
                        <option value="GPL-3.0">GPL 3.0</option>
                        <option value="CC-BY-4.0">CC BY 4.0</option>
                        <option value="CC-BY-SA-4.0">CC BY-SA 4.0</option>
                        <option value="Proprietary">Proprietary</option>
                        <option value="OpenMTA">OpenMTA</option>
                        <option value="UBMTA">UBMTA</option>
                    </select>
                </div>
  
                <!-- Authors -->
                <div style="grid-column:span 2;">
                    <label style="font-size:12px;color:#8b949e;display:block;margin-bottom:4px;">Autores (separados por coma)</label>
                    <input id="np-authors" type="text"
                           style="width:100%;padding:8px 12px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;font-size:13px;"
                           placeholder="Jane Doe, John Smith">
                </div>
            </div>
  
            <!-- Template description -->
            <div id="np-tmpl-desc" style="margin-top:12px;padding:12px;background:#161b22;border:1px solid #21262d;border-radius:8px;font-size:12px;color:#8b949e;"></div>

            <div style="margin-top:12px;padding:12px;background:#0f141b;border:1px solid #21262d;border-radius:8px;">
                <div style="font-size:12px;color:#58a6ff;font-weight:700;margin-bottom:8px;">CONFIGURACIÓN DEL STARTER</div>
                <div id="np-template-fields"></div>
            </div>
  
            <!-- Actions -->
            <div style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end;">
                <button id="np-cancel" class="btn-secondary"
                        style="padding:8px 16px;background:#21262d;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;cursor:pointer;font-size:13px;">
                    Cancelar
                </button>
                <button id="np-create" class="btn-primary"
                        style="padding:8px 20px;background:#238636;border:none;border-radius:6px;color:#fff;cursor:pointer;font-weight:600;font-size:13px;">
                    📁 Crear Proyecto
                </button>
            </div>
  
            <!-- Status -->
            <div id="np-status" style="margin-top:8px;font-size:12px;min-height:18px;"></div>
        </div>`;
  
        // ── Wire up events ──
        const nameEl     = container.querySelector('#np-name');
        const descEl     = container.querySelector('#np-desc');
        const templateEl = container.querySelector('#np-template');
        const organismEl = container.querySelector('#np-organism');
        const bslEl      = container.querySelector('#np-bsl');
        const licenseEl  = container.querySelector('#np-license');
        const authorsEl  = container.querySelector('#np-authors');
        const tmplDescEl = container.querySelector('#np-tmpl-desc');
        const templateFieldsEl = container.querySelector('#np-template-fields');
        const statusEl   = container.querySelector('#np-status');
        const createBtn  = container.querySelector('#np-create');
        const cancelBtn  = container.querySelector('#np-cancel');
        let organismTouched = false;

        organismEl.addEventListener('change', () => { organismTouched = true; });
  
        function updateTemplateDesc() {
            const tmpl = TEMPLATES[templateEl.value];
            if (tmpl) {
                tmplDescEl.innerHTML = `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px;">
                        <div>
                            <div style="font-size:14px;color:#e6edf3;font-weight:700;">${tmpl.icon} ${tmpl.label}</div>
                            <div style="font-size:11px;color:#58a6ff;margin-top:2px;">${tmpl.category || 'General'}</div>
                        </div>
                        <div style="font-size:11px;color:#8b949e;">${tmpl.fields?.length || 0} parámetros</div>
                    </div>
                    <div style="line-height:1.6;">${tmpl.desc}</div>
                    ${(tmpl.deliverables || []).length ? `
                        <div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                            ${tmpl.deliverables.map(item => `<div style="padding:6px 8px;background:#0d1117;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;">${item}</div>`).join('')}
                        </div>` : ''}`;
                templateFieldsEl.innerHTML = renderTemplateFields(templateEl.value);
                if (!organismTouched && tmpl.create) {
                    const previewManifest = tmpl.create(nameEl.value.trim() || undefined, {});
                    if (previewManifest?.organism) organismEl.value = previewManifest.organism;
                }
            }
        }
        templateEl.addEventListener('change', updateTemplateDesc);
        updateTemplateDesc();
  
        cancelBtn.addEventListener('click', () => {
            container.innerHTML = '';
            if (typeof onDone === 'function') onDone(null);
        });
  
        createBtn.addEventListener('click', async () => {
            const name = nameEl.value.trim();
            if (!name) {
                statusEl.innerHTML = '<span style="color:#f85149;">⚠ El nombre del proyecto es obligatorio</span>';
                return;
            }
  
            statusEl.innerHTML = '<span style="color:#58a6ff;">⏳ Selecciona la carpeta destino...</span>';
  
            try {
                // Ask user to pick a directory
                const dialogResult = await FS.showOpenDialog({
                    title: 'Seleccionar carpeta para el proyecto',
                    properties: ['openDirectory', 'createDirectory'],
                });
                if (dialogResult.canceled || !dialogResult.filePaths.length) {
                    statusEl.innerHTML = '<span style="color:#8b949e;">Cancelado</span>';
                    return;
                }
  
                const baseDir = dialogResult.filePaths[0];
                const rootDir = joinPath(baseDir, sanitizeFilename(name));
                const templateValues = {};
                container.querySelectorAll('[data-template-field]').forEach(fieldEl => {
                    const key = fieldEl.dataset.templateField;
                    templateValues[key] = fieldEl.value;
                });
  
                statusEl.innerHTML = '<span style="color:#58a6ff;">⏳ Creando proyecto...</span>';
                createBtn.disabled = true;
  
                const result = await createProject(rootDir, {
                    template:    templateEl.value,
                    name,
                    description: descEl.value.trim(),
                    organism:    organismEl.value,
                    biosafety:   parseInt(bslEl.value),
                    license:     licenseEl.value,
                    authors:     authorsEl.value ? authorsEl.value.split(',').map(a => a.trim()).filter(Boolean) : [],
                    ...templateValues,
                });
  
                const warnHTML = result.validation.warnings.length
                    ? `<br><span style="color:#d29922;">⚠ ${result.validation.warnings.length} warning(s)</span>`
                    : '';
  
                statusEl.innerHTML = `<span style="color:#3fb950;">✅ Proyecto creado en ${rootDir}</span>${warnHTML}`;
  
                if (typeof onDone === 'function') {
                    onDone({ rootDir, manifest: result.manifest });
                }
            } catch (err) {
                statusEl.innerHTML = `<span style="color:#f85149;">❌ Error: ${err.message}</span>`;
                createBtn.disabled = false;
            }
        });
    }
  
    /**
     * Render the project info panel (shown in the Explorer sidebar).
     * @param {HTMLElement} container
     */
    function renderProjectInfo(container) {
        if (!_project) {
            container.innerHTML = `
                <div style="padding:12px;color:#8b949e;font-size:12px;">
                    <p>No hay proyecto abierto.</p>
                    <p style="margin-top:8px;">
                        <button id="proj-new-btn" style="padding:6px 12px;background:#238636;border:none;border-radius:6px;color:#fff;cursor:pointer;font-size:12px;font-weight:600;">
                            📁 Nuevo Proyecto
                        </button>
                        <button id="proj-open-btn" style="padding:6px 12px;background:#21262d;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;cursor:pointer;font-size:12px;margin-left:6px;">
                            📂 Abrir Proyecto
                        </button>
                    </p>
                    ${renderRecentProjectsList()}
                </div>`;
            return;
        }
  
        const summary = getProjectSummary();
        const partsHTML = (_project.parts?.registry || []).map(r => {
            const [id, reg] = r.includes('@') ? r.split('@') : [r, '?'];
            return `<span style="display:inline-block;padding:2px 6px;background:#21262d;border-radius:4px;margin:2px;font-size:11px;">
                        ${id} <span style="color:#8b949e;">@${reg}</span>
                    </span>`;
        }).join('');
  
        const depsHTML = Object.entries(_project.dependencies || {}).map(([k, v]) =>
            `<div style="font-size:11px;padding:2px 0;"><span style="color:#79c0ff;">${k}</span>: <span style="color:#8b949e;">${v}</span></div>`
        ).join('') || '<span style="color:#8b949e;font-size:11px;">Ninguna</span>';
  
        const dirtyBadge = _dirty
            ? ' <span style="color:#d29922;font-size:10px;">● sin guardar</span>'
            : '';
  
        container.innerHTML = `
        <div style="padding:8px 12px;color:#c9d1d9;font-size:12px;">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                <span style="font-size:20px;">🧬</span>
                <div>
                    <div style="font-weight:600;font-size:14px;">${escHtml(summary.name)}${dirtyBadge}</div>
                    <div style="color:#8b949e;font-size:11px;">v${summary.version} · ${summary.organism} · ${summary.biosafety}</div>
                </div>
            </div>
  
            ${summary.description !== '(no description)' ? `<div style="color:#8b949e;font-size:11px;margin-bottom:8px;">${escHtml(summary.description)}</div>` : ''}

            <section style="border:1px solid #30363d;border-radius:12px;padding:10px;background:linear-gradient(180deg, rgba(17,24,39,0.96), rgba(13,17,23,0.96));margin-bottom:10px;display:grid;gap:10px;">
                <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
                    <div>
                        <div style="font-size:12px;font-weight:700;color:#f0f6fc;">Navegador biológico del proyecto</div>
                        <div style="font-size:11px;color:#8b949e;line-height:1.45;margin-top:4px;">Vista operacional por sistemas biológicos, módulos experimentales y dependencias entre circuitos, plasmids, protocolos, simulaciones y notebooks.</div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
                        <button data-proj-entity-action="canvas-global" style="padding:5px 10px;background:#161b22;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;cursor:pointer;font-size:11px;">🧬 Canvas</button>
                        <button data-proj-entity-action="simulate-global" style="padding:5px 10px;background:#161b22;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;cursor:pointer;font-size:11px;">📈 Simular</button>
                        <button data-proj-entity-action="validate-global" style="padding:5px 10px;background:#161b22;border:1px solid #30363d;border-radius:6px;color:#c9d1d9;cursor:pointer;font-size:11px;">✅ Validar</button>
                    </div>
                </div>
                <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">
                    <div style="background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:10px;">
                        <div style="font-size:10px;color:#8b949e;margin-bottom:4px;">SISTEMAS</div>
                        <div id="proj-system-count" style="font-size:16px;font-weight:700;color:#79c0ff;">—</div>
                    </div>
                    <div style="background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:10px;">
                        <div style="font-size:10px;color:#8b949e;margin-bottom:4px;">MÓDULOS</div>
                        <div id="proj-module-count" style="font-size:16px;font-weight:700;color:#3fb950;">—</div>
                    </div>
                    <div style="background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:10px;">
                        <div style="font-size:10px;color:#8b949e;margin-bottom:4px;">DEPENDENCIAS</div>
                        <div id="proj-dependency-count" style="font-size:16px;font-weight:700;color:#d29922;">—</div>
                    </div>
                </div>
            </section>
  
            <!-- Stats grid -->
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;margin-bottom:10px;">
                <div><span style="color:#8b949e;">Autor:</span> ${escHtml(summary.authors)}</div>
                <div><span style="color:#8b949e;">Licencia:</span> ${summary.license}</div>
                <div><span style="color:#8b949e;">Compilador:</span> ${summary.compiler}</div>
                <div><span style="color:#8b949e;">Simulación:</span> ${summary.simMethod}</div>
            </div>
  
            <!-- Registry Parts -->
            <div style="margin-bottom:8px;">
                <div style="font-size:11px;color:#58a6ff;font-weight:600;margin-bottom:4px;">PARTES DE REGISTRO (${summary.registryParts})</div>
                <div style="max-height:80px;overflow-y:auto;">${partsHTML || '<span style="color:#8b949e;font-size:11px;">Ninguna</span>'}</div>
            </div>
  
            <!-- Dependencies -->
            <div style="margin-bottom:8px;">
                <div style="font-size:11px;color:#58a6ff;font-weight:600;margin-bottom:4px;">DEPENDENCIAS (${summary.dependencies})</div>
                <div style="max-height:80px;overflow-y:auto;">${depsHTML}</div>
            </div>
  
            ${summary.tags ? `<div style="margin-bottom:8px;">
                <div style="font-size:11px;color:#58a6ff;font-weight:600;margin-bottom:4px;">TAGS</div>
                <div style="font-size:11px;color:#8b949e;">${escHtml(summary.tags)}</div>
            </div>` : ''}

            <section style="margin-bottom:10px;display:grid;gap:10px;">
                <div>
                    <div style="font-size:11px;color:#58a6ff;font-weight:600;margin-bottom:6px;">VISTA POR SISTEMA BIOLÓGICO</div>
                    <div id="proj-system-view" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;"></div>
                </div>
                <div>
                    <div style="font-size:11px;color:#58a6ff;font-weight:600;margin-bottom:6px;">ESTADO EXPERIMENTAL POR MÓDULO</div>
                    <div id="proj-module-state" style="display:grid;gap:8px;"></div>
                </div>
                <div>
                    <div style="font-size:11px;color:#58a6ff;font-weight:600;margin-bottom:6px;">DEPENDENCIAS OPERATIVAS</div>
                    <div id="proj-dependency-map" style="display:grid;gap:8px;"></div>
                </div>
            </section>
  
            <!-- Actions -->
            <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:8px;">
                <button id="proj-save-btn" style="padding:4px 10px;background:#238636;border:none;border-radius:4px;color:#fff;cursor:pointer;font-size:11px;" ${!_dirty ? 'disabled' : ''}>
                    💾 Guardar
                </button>
                <button id="proj-validate-btn" style="padding:4px 10px;background:#21262d;border:1px solid #30363d;border-radius:4px;color:#c9d1d9;cursor:pointer;font-size:11px;">
                    ✅ Validar
                </button>
                <button id="proj-resolve-btn" style="padding:4px 10px;background:#21262d;border:1px solid #30363d;border-radius:4px;color:#c9d1d9;cursor:pointer;font-size:11px;">
                    🔗 Resolver Deps
                </button>
                <button id="proj-stats-btn" style="padding:4px 10px;background:#21262d;border:1px solid #30363d;border-radius:4px;color:#c9d1d9;cursor:pointer;font-size:11px;">
                    📊 Stats
                </button>
                <button id="proj-edit-btn" style="padding:4px 10px;background:#21262d;border:1px solid #30363d;border-radius:4px;color:#c9d1d9;cursor:pointer;font-size:11px;">
                    ✏️ Editar Manifest
                </button>
                <button id="proj-close-btn" style="padding:4px 10px;background:#21262d;border:1px solid #30363d;border-radius:4px;color:#c9d1d9;cursor:pointer;font-size:11px;">
                    ✖ Cerrar
                </button>
            </div>
  
            <div id="proj-action-status" style="margin-top:6px;min-height:16px;font-size:11px;"></div>
        </div>`;
    }
  
    /**
     * Render the "Recent Projects" section.
     */
    function renderRecentProjectsList() {
        const recent = getRecentProjects();
        if (!recent.length) return '';
  
        return `
        <div style="margin-top:12px;">
            <div style="font-size:11px;color:#58a6ff;font-weight:600;margin-bottom:6px;">PROYECTOS RECIENTES</div>
            ${recent.map(r => `
                <div class="recent-project-item" data-path="${escHtml(r.path)}"
                     style="padding:6px 8px;margin-bottom:2px;border-radius:4px;cursor:pointer;display:flex;align-items:center;gap:6px;"
                     onmouseenter="this.style.background='#21262d'" onmouseleave="this.style.background='transparent'">
                    <span>📁</span>
                    <div style="overflow:hidden;">
                        <div style="font-size:12px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;">${escHtml(r.name)}</div>
                        <div style="font-size:10px;color:#8b949e;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;">${escHtml(r.path)}</div>
                    </div>
                </div>
            `).join('')}
        </div>`;
    }
  
    /**
     * Wire up all interactive elements in the project panel.
     * Should be called after renderProjectInfo or renderNewProjectDialog.
     * @param {HTMLElement} container
     * @param {object}      hooks    — { onLog, onRefreshExplorer, onOpenFile }
     */
    function wireProjectPanel(container, hooks = {}) {
        const log    = hooks.onLog || (() => {});
        const refresh = hooks.onRefreshExplorer || (() => {});
        const openInEditor = hooks.onOpenFile || (() => {});
  
        // ── "New Project" button (when no project is open) ──
        const newBtn = container.querySelector('#proj-new-btn');
        if (newBtn) {
            newBtn.addEventListener('click', () => {
                renderNewProjectDialog(container, async (result) => {
                    if (result) {
                        log(`✅ Proyecto creado: ${result.manifest.name}`, 'success');
                        // Open folder in explorer
                        if (window._synbioState) window._synbioState.openFolderPath = result.rootDir;
                        refresh(result.rootDir);
                        renderProjectInfo(container);
                        wireProjectPanel(container, hooks);
                    } else {
                        renderProjectInfo(container);
                        wireProjectPanel(container, hooks);
                    }
                });
            });
        }
  
        // ── "Open Project" button ──
        const openBtn = container.querySelector('#proj-open-btn');
        if (openBtn) {
            openBtn.addEventListener('click', async () => {
                try {
                    if (!hasNativeFsDialog()) {
                        const browserImport = getBrowserImport();
                        if (!browserImport?.requestFiles || !browserImport?.registerFiles) {
                            throw new Error('Importación de carpetas no disponible en este runtime');
                        }

                        const files = await browserImport.requestFiles('browserOpenProjectInput', {
                            directory: true,
                            multiple: false,
                        });
                        if (!files.length) return;

                        const registration = browserImport.registerFiles(files, {
                            directory: true,
                            reset: true,
                        });
                        const result = await openProjectFromBrowserFiles(files);

                        if (!result?.hasManifest) {
                            log(`⚠ No se encontró ${MANIFEST_FILENAME} en la carpeta seleccionada`, 'warning');
                            if (window._synbioState) window._synbioState.openFolderPath = registration.rootPath;
                            refresh(registration.rootPath);
                            return;
                        }

                        log(`📂 Proyecto abierto: ${result.manifest.name} v${result.manifest.version}`, 'success');
                        if (result.validation.warnings.length) {
                            for (const warning of result.validation.warnings) log(`  ⚠ ${warning}`, 'warning');
                        }
                        if (!result.validation.valid) {
                            for (const error of result.validation.errors) log(`  ❌ ${error}`, 'error');
                        }

                        if (window._synbioState) window._synbioState.openFolderPath = result.rootDir;
                        refresh(result.rootDir);
                        renderProjectInfo(container);
                        wireProjectPanel(container, hooks);
                        return;
                    }

                    const dialogResult = await FS.showOpenDialog({
                        title:      'Abrir Proyecto SynBio',
                        properties: ['openDirectory'],
                    });
                    if (dialogResult.canceled || !dialogResult.filePaths.length) return;
                    const dir = dialogResult.filePaths[0];
  
                    // Check for manifest
                    const hasManifest = await detectProject(dir);
                    if (!hasManifest) {
                        log(`⚠ No se encontró ${MANIFEST_FILENAME} en ${dir}`, 'warning');
                        // Still open as a folder for browsing
                        if (window._synbioState) window._synbioState.openFolderPath = dir;
                        refresh(dir);
                        return;
                    }
  
                    const result = await openProject(dir);
                    log(`📂 Proyecto abierto: ${result.manifest.name} v${result.manifest.version}`, 'success');
                    if (result.validation.warnings.length) {
                        for (const w of result.validation.warnings) log(`  ⚠ ${w}`, 'warning');
                    }
                    if (!result.validation.valid) {
                        for (const e of result.validation.errors) log(`  ❌ ${e}`, 'error');
                    }
  
                    if (window._synbioState) window._synbioState.openFolderPath = dir;
                    refresh(dir);
                    renderProjectInfo(container);
                    wireProjectPanel(container, hooks);
                } catch (err) {
                    log(`❌ Error abriendo proyecto: ${err.message}`, 'error');
                }
            });
        }
  
        // ── Recent project items ──
        container.querySelectorAll('.recent-project-item').forEach(item => {
            item.addEventListener('click', async () => {
                const dir = item.dataset.path;
                try {
                    const hasManifest = await detectProject(dir);
                    if (hasManifest) {
                        const result = await openProject(dir);
                        log(`📂 Proyecto abierto: ${result.manifest.name}`, 'success');
                        if (window._synbioState) window._synbioState.openFolderPath = dir;
                        refresh(dir);
                    } else {
                        log(`⚠ ${MANIFEST_FILENAME} no encontrado — abriendo como carpeta`, 'warning');
                        if (window._synbioState) window._synbioState.openFolderPath = dir;
                        refresh(dir);
                    }
                    renderProjectInfo(container);
                    wireProjectPanel(container, hooks);
                } catch (err) {
                    log(`❌ Error: ${err.message}`, 'error');
                }
            });
        });
  
        // ── Action buttons (when project IS open) ──
        const saveBtn     = container.querySelector('#proj-save-btn');
        const validateBtn = container.querySelector('#proj-validate-btn');
        const resolveBtn  = container.querySelector('#proj-resolve-btn');
        const statsBtn    = container.querySelector('#proj-stats-btn');
        const editBtn     = container.querySelector('#proj-edit-btn');
        const closeBtn    = container.querySelector('#proj-close-btn');
        const statusEl    = container.querySelector('#proj-action-status');
  
        if (saveBtn) {
            saveBtn.addEventListener('click', async () => {
                try {
                    await saveProject();
                    log('💾 Proyecto guardado', 'success');
                    renderProjectInfo(container);
                    wireProjectPanel(container, hooks);
                } catch (err) {
                    if (statusEl) statusEl.innerHTML = `<span style="color:#f85149;">❌ ${err.message}</span>`;
                }
            });
        }
  
        if (validateBtn) {
            validateBtn.addEventListener('click', () => {
                const v = validateManifest(_project);
                if (v.valid && v.warnings.length === 0) {
                    log('✅ Manifest válido — sin errores ni warnings', 'success');
                    if (statusEl) statusEl.innerHTML = '<span style="color:#3fb950;">✅ Válido</span>';
                } else {
                    for (const e of v.errors) log(`❌ ${e}`, 'error');
                    for (const w of v.warnings) log(`⚠ ${w}`, 'warning');
                    if (statusEl) statusEl.innerHTML = v.valid
                        ? `<span style="color:#d29922;">⚠ ${v.warnings.length} warning(s)</span>`
                        : `<span style="color:#f85149;">❌ ${v.errors.length} error(s)</span>`;
                }
            });
        }
  
        if (resolveBtn) {
            resolveBtn.addEventListener('click', async () => {
                if (statusEl) statusEl.innerHTML = '<span style="color:#58a6ff;">⏳ Resolviendo dependencias...</span>';
                try {
                    const r = await resolveDependencies();
                    log(`🔗 Dependencias resueltas: ${r.resolved} OK, ${r.failed} fallidas`, r.failed ? 'warning' : 'success');
                    if (statusEl) statusEl.innerHTML = `<span style="color:${r.failed ? '#d29922' : '#3fb950'};">✅ ${r.resolved} resueltas, ${r.failed} fallidas</span>`;
                } catch (err) {
                    if (statusEl) statusEl.innerHTML = `<span style="color:#f85149;">❌ ${err.message}</span>`;
                }
            });
        }
  
        if (statsBtn) {
            statsBtn.addEventListener('click', async () => {
                if (statusEl) statusEl.innerHTML = '<span style="color:#58a6ff;">⏳ Calculando...</span>';
                const stats = await getProjectStats();
                if (stats) {
                    const lines = [
                        `📊 Estadísticas del proyecto:`,
                        `  Total archivos: ${stats.totalFiles}`,
                        `  BioScript: ${stats.bioScriptFiles}`,
                        `  FASTA: ${stats.fastaFiles} | GenBank: ${stats.genbankFiles} | SBOL: ${stats.sbolFiles} | SBML: ${stats.sbmlFiles}`,
                        `  Protocolos: ${stats.protocolFiles} | Experimentos: ${stats.experimentFiles}`,
                        `  Partes registro: ${stats.registryParts} | Dependencias: ${stats.dependencies}`,
                    ];
                    lines.forEach(l => log(l, 'info'));
                    if (statusEl) statusEl.innerHTML = `<span style="color:#3fb950;">📊 ${stats.totalFiles} archivos (ver Output)</span>`;
                }
            });
        }
  
        if (editBtn) {
            editBtn.addEventListener('click', () => {
                // Open the manifest in the editor
                if (_rootDir) {
                    const manifestPath = joinPath(_rootDir, MANIFEST_FILENAME);
                    openInEditor(manifestPath);
                }
            });
        }
  
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                if (_dirty) {
                    if (!confirm('Hay cambios sin guardar en el manifest. ¿Cerrar de todos modos?')) return;
                }
                closeProject();
                log('Proyecto cerrado', 'info');
                renderProjectInfo(container);
                wireProjectPanel(container, hooks);
            });
        }

        if (!container.dataset.projectExplorerDelegated) {
            container.dataset.projectExplorerDelegated = 'true';
            container.addEventListener('click', async (event) => {
                const actionBtn = event.target.closest('[data-proj-entity-action]');
                if (!actionBtn) return;
                const action = actionBtn.dataset.projEntityAction;
                const relPath = actionBtn.dataset.relPath || null;
                const statusNode = container.querySelector('#proj-action-status');
                await executeExplorerEntityAction(action, relPath, hooks, statusNode);
            });
        }

        hydrateProjectExplorer(container);
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §15 — Utility Helpers
    // ════════════════════════════════════════════════════════════════════════════
  
    function joinPath(...parts) {
        const cleaned = parts
            .filter(Boolean)
            .map((part) => String(part).replace(/^[\\/]+|[\\/]+$/g, ''));
        if (!cleaned.length) return '';
        const sep = cleaned[0].includes('\\') ? '\\' : '/';
        return cleaned.join(sep);
    }
  
    function sanitizeFilename(name) {
        return name.replace(/[<>:"/\\|?*]/g, '_').replace(/\s+/g, '-').substring(0, 64);
    }
  
    function escHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
  
    function deepMerge(target, source) {
        for (const key of Object.keys(source)) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])
                && target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
                deepMerge(target[key], source[key]);
            } else {
                target[key] = source[key];
            }
        }
        return target;
    }
  
    // ════════════════════════════════════════════════════════════════════════════
    // §16 — Public API
    // ════════════════════════════════════════════════════════════════════════════
  
    return {
        // Lifecycle
        createProject,
        openProject,
        saveProject,
        closeProject,
  
        // Manifest
        createManifest,
        validateManifest,
        updateManifest,
        getProjectSummary,
        getProjectStats,
        getProjectExplorerModel,
  
        // Parts & Dependencies
        addRegistryPart,
        removeRegistryPart,
        addDependency,
        removeDependency,
        setScript,
        resolveDependencies,
  
        // Glob resolution
        resolveGlobs,
  
        // Discovery
        detectProject,
        getRecentProjects,
        addRecent,
        removeRecent,
        clearRecent,
  
        // Events
        onProjectEvent,
  
        // Templates
        TEMPLATES,
        VALID_ORGANISMS,
        VALID_REGISTRIES,
        VALID_SYNTHESIS_PROVIDERS,
  
        // UI renderers
        renderNewProjectDialog,
        renderProjectInfo,
        wireProjectPanel,
  
        // Getters
        get manifest()  { return _project; },
        get rootDir()   { return _rootDir; },
        get isDirty()   { return _dirty; },
        get lockData()  { return _lockData; },
  
        // Constants
        MANIFEST_FILENAME,
        MANIFEST_VERSION,
    };
  
  })();
  
  console.log('[SynBio Studio] ProjectEngine loaded ✓ (.synbio manifest, templates, validation, scaffolding)');
