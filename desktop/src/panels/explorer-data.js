/* ============================================================================
   SynBio Studio — Explorer & Sidebar Data
   Toolbox (55+ tools), Parts Library (150+), Organisms (30+), Literature (50+)
   ============================================================================ */

window.SynBioData = {

  /* ── Workspace perspectives: Design / Build / Analyze ─────────────────── */
  workspacePerspectives: [
    {
      id: 'design',
      label: 'Modo Diseño',
      shortLabel: 'Diseño',
      icon: '🧬',
      summary: 'Canvas y editor BioScript en primer plano, con sugerencias semánticas para partes y módulos mientras iteras el circuito.',
      actions: [
        { id: 'editor', label: 'BioScript' },
        { id: 'canvas', label: 'Canvas' },
        { id: 'search', label: 'Sugerencias' },
      ],
      suggestedQueries: ['promotores inducibles', 'reporters GFP', 'toggle switch'],
      tools: [
        'Genetic Circuit Workbench',
        'Codon Engineering Studio',
        'Promoter Engineering Studio',
        'RBS Engineering Studio',
        'Plasmid Map Viewer',
        'Restriction Mapping Studio',
        'Gibson Assembly',
        'Golden Gate Planner',
        'Scientific Copilot',
        'Design Rule Checker',
        'iGEM Registry',
      ],
    },
    {
      id: 'build',
      label: 'Modo Construcción (Lab Prep)',
      shortLabel: 'Construcción',
      icon: '🧪',
      summary: 'La interfaz prioriza diluciones, primers, preparación de PCR, protocolos wet-lab y exportación tanto a robots como a checklists humanas.',
      actions: [
        { id: 'build-panel', label: 'Lab Prep' },
        { id: 'primers', label: 'Primers' },
        { id: 'protocol', label: 'Protocolo' },
        { id: 'opentrons', label: 'Opentrons' },
      ],
      suggestedQueries: ['primers Gibson', 'PCR colony', 'OT-2 transfer'],
      tools: [
        'Primer Designer',
        'Tm Calculator',
        'GC Content Analyzer',
        'Protocol Generator',
        'Plate Designer',
        'Opentrons Control',
        'Hamilton STAR',
        'Parts Inventory',
      ],
    },
    {
      id: 'analysis',
      label: 'Modo Análisis',
      shortLabel: 'Análisis',
      icon: '📊',
      summary: 'Se concentra en dashboards, curvas de crecimiento, mapas de calor de expresión y herramientas para importar y revisar datos experimentales.',
      actions: [
        { id: 'analysis-panel', label: 'Dashboard' },
        { id: 'plate-reader', label: 'Plate Reader' },
        { id: 'stats', label: 'Estadística' },
        { id: 'import', label: 'Import Wizard' },
      ],
      suggestedQueries: ['growth curve', 'expression heatmap', 'fluorescence replicates'],
      tools: [
        'Growth Predictor',
        'Statistics Dashboard',
        'Experiment Logger',
        'Import Wizard',
        'Data Moat Manager',
        'Export Manager',
        'Anomaly Detector',
      ],
    },
  ],

  /* ── Toolbox: 55+ tools in 8 categories ─────────────────────────────────── */
  toolbox: [
    {
      category: '🧬 Diseño Genético',
      tools: [
        { name: 'Genetic Circuit Workbench', desc: 'Diseño host-aware con catálogo real, SBOL3 y Circuit Canvas', icon: '🧬' },
        { name: 'Codon Engineering Studio', desc: 'Optimización real de CDS: CAI, host-fit, restricciones y refinado CodonBERT', icon: '🧬' },
        { name: 'Promoter Engineering Studio', desc: 'Ingeniería real de promotores: ranking, arquitectura, operadores y variantes', icon: '▶️' },
        { name: 'RBS Engineering Studio', desc: 'Ingeniería real de iniciación de traducción: TIR, Shine-Dalgarno, spacing y variantes', icon: '🧮' },
        { name: 'Restriction Mapping Studio', desc: 'Mapa real de restricción: digestión, cortadores únicos, fragmentos y topología', icon: '✂️' },
        { name: 'Plasmid Map Viewer', desc: 'Mapa circular de plásmidos', icon: '🔵' },
        { name: 'Gibson Assembly', desc: 'Diseño de primers Gibson', icon: '🔗' },
        { name: 'Golden Gate Planner', desc: 'Planificar Golden Gate Assembly', icon: '⭐' },
      ]
    },
    {
      category: '🔬 Análisis de Secuencias',
      tools: [
        { name: 'BLAST Search', desc: 'Homología contra NCBI', icon: '🔍' },
        { name: 'ORF Finder', desc: 'Encontrar marcos de lectura', icon: '📐' },
        { name: 'GC Content Analyzer', desc: 'Análisis de contenido GC', icon: '📊' },
        { name: 'Primer Designer', desc: 'Diseño de primers PCR', icon: '🧪' },
        { name: 'Sequence Aligner', desc: 'Alineamiento múltiple', icon: '📏' },
        { name: 'Tm Calculator', desc: 'Temperatura de melting', icon: '🌡️' },
        { name: 'Repeat Finder', desc: 'Detectar repeticiones', icon: '🔁' },
      ]
    },
    {
      category: '⚙️ Simulación',
      tools: [
        { name: 'Gillespie SSA', desc: 'Simulación estocástica', icon: '🎲' },
        { name: 'ODE Solver', desc: 'Ecuaciones diferenciales', icon: '📈' },
        { name: 'FBA (Flux Balance)', desc: 'Análisis de balance de flujo', icon: '🔀' },
        { name: 'CRISPR Simulator', desc: 'Simular edición CRISPR', icon: '🧬' },
        { name: 'Growth Predictor', desc: 'Predecir curvas de crecimiento', icon: '📉' },
        { name: 'Circuit Debugger', desc: 'Debug de circuitos genéticos', icon: '🐛' },
        { name: 'Pathway Analyzer', desc: 'Análisis de rutas metabólicas', icon: '🗺️' },
      ]
    },
    {
      category: '🛡️ Seguridad',
      tools: [
        { name: 'Biosecurity Scanner', desc: 'Escaneo dual-use', icon: '🔒' },
        { name: 'BSL Classifier', desc: 'Clasificar nivel BSL', icon: '⚠️' },
        { name: 'Toxin Detector', desc: 'Detectar secuencias tóxicas', icon: '☠️' },
        { name: 'Kill Switch Designer', desc: 'Diseño de kill switches', icon: '🔴' },
        { name: 'Containment Checker', desc: 'Verificar contención', icon: '🏗️' },
        { name: 'Export Compliance', desc: 'Cumplimiento normativo', icon: '📋' },
      ]
    },
    {
      category: '🧫 Laboratorio',
      tools: [
        { name: 'Protocol Generator', desc: 'Generar protocolos wet-lab', icon: '📝' },
        { name: 'ELN Manager', desc: 'Cuaderno electrónico', icon: '📓' },
        { name: 'Parts Inventory', desc: 'Inventario de partes', icon: '📦' },
        { name: 'Plate Designer', desc: 'Diseño de placas 96/384', icon: '🍽️' },
        { name: 'Equipment Tracker', desc: 'Gestión de equipos', icon: '🔧' },
        { name: 'Opentrons Control', desc: 'Control de robots OT-2', icon: '🤖' },
        { name: 'Hamilton STAR', desc: 'Integración Hamilton', icon: '🏭' },
      ]
    },
    {
      category: '🤖 AI/ML',
      tools: [
        { name: 'Scientific Copilot', desc: 'Asistente AI científico', icon: '🧠' },
        { name: 'Auto-Corrector', desc: 'Corrector inteligente', icon: '✨' },
        { name: 'Design Rule Checker', desc: 'Validación de reglas de diseño + termodinámica', icon: '📏' },
        { name: 'Design Optimizer', desc: 'Optimización por ML', icon: '🎯' },
        { name: 'Protein Predictor', desc: 'Predicción de plegamiento', icon: '🔮' },
        { name: 'Anomaly Detector', desc: 'Detector de anomalías', icon: '🚨' },
      ]
    },
    {
      category: '📊 Datos',
      tools: [
        { name: 'Data Moat Manager', desc: 'Gestión de datos propietarios', icon: '🏰' },
        { name: 'Experiment Logger', desc: 'Log de experimentos', icon: '📝' },
        { name: 'Statistics Dashboard', desc: 'Dashboard estadístico', icon: '📊' },
        { name: 'Export Manager', desc: 'SBOL3, FASTA, GenBank', icon: '📤' },
        { name: 'Import Wizard', desc: 'Importar desde registros', icon: '📥' },
        { name: 'Build System', desc: 'synbio.build.yaml y pipeline en tiempo real', icon: '🏗️' },
        { name: 'Benchling Sync', desc: 'Sincronizar con Benchling', icon: '🔄' },
        { name: 'Extension Marketplace', desc: 'Registry, SDK y API pública', icon: '🧩' },
      ]
    },
    {
      category: '📚 Registros',
      tools: [
        { name: 'iGEM Registry', desc: 'Buscar en iGEM Parts', icon: '🦠' },
        { name: 'Addgene Browser', desc: 'Explorar Addgene', icon: '🧫' },
        { name: 'SynBioHub', desc: 'Conectar a SynBioHub', icon: '🌐' },
        { name: 'NCBI GenBank', desc: 'Buscar en GenBank', icon: '🏛️' },
        { name: 'UniProt Search', desc: 'Buscar proteínas', icon: '🔬' },
      ]
    }
  ],

  /* ── Parts Library: 150+ parts in 18 categories ─────────────────────────── */
  partsLibrary: [
    {
      category: '▶️ Promotores',
      parts: [
        { name: 'BBa_J23100', desc: 'Constitutivo fuerte', strength: '★★★★★', type: 'Promoter', seq: 'TTGACGGCTAGCTCAGTCCTAGGTACAGTGCTAGC', len: 35, igem: 'BBa_J23100', organism: 'E. coli', notes: 'Promotor constitutivo más fuerte de la familia Anderson. Uso estándar en biología sintética.' },
        { name: 'BBa_J23101', desc: 'Constitutivo medio-alto', strength: '★★★★', type: 'Promoter', seq: 'TTTACAGCTAGCTCAGTCCTAGGTATTATGCTAGC', len: 35, igem: 'BBa_J23101', organism: 'E. coli', notes: 'Segundo más fuerte de la familia Anderson (~70% de J23100).' },
        { name: 'BBa_J23106', desc: 'Constitutivo medio', strength: '★★★', type: 'Promoter', seq: 'TTTACGGCTAGCTCAGTCCTAGGTATAGTGCTAGC', len: 35, igem: 'BBa_J23106', organism: 'E. coli', notes: 'Fuerza intermedia (~47% de J23100). Ideal para expresión balanceada.' },
        { name: 'BBa_J23118', desc: 'Constitutivo bajo', strength: '★★', type: 'Promoter', seq: 'TTGACAGCTAGCTCAGTCCTAGGGATTGTGCTAGC', len: 35, igem: 'BBa_J23118', organism: 'E. coli', notes: 'Promotor débil (~6% de J23100). Útil para baja expresión basal.' },
        { name: 'BBa_R0010', desc: 'lacI regulado (Plac)', strength: '★★★★', type: 'Promoter', seq: 'CAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGCAGCTGGCACGACAGGTTTCCCGACTGGAAAGCGGGCAGTGAGCGCAACGCAATTAATGTGAGTTAGCTCACTCATTAGGCACCCCAGGCTTTACACTTTATGCTTCCGGCTCGTATGTTGTGTGGAATTGTGAGCGGATAACAATTTCACACA', len: 200, igem: 'BBa_R0010', organism: 'E. coli', notes: 'Promotor regulado por LacI. Inducible con IPTG. Uno de los más usados en biología sintética.' },
        { name: 'BBa_R0040', desc: 'tetR regulado (Ptet)', strength: '★★★★', type: 'Promoter', seq: 'TCCCTATCAGTGATAGAGATTGACATCCCTATCAGTGATAGAGATACTGAGCAC', len: 53, igem: 'BBa_R0040', organism: 'E. coli', notes: 'Promotor regulado por TetR. Inducible con aTc (anhidrotetraciclina).' },
        { name: 'BBa_R0011', desc: 'lacI-regulado híbrido', strength: '★★★★', type: 'Promoter', seq: 'AATTGTGAGCGGATAACAATTGACATTGTGAGCGGATAACAAGATACTGAGCACA', len: 54, igem: 'BBa_R0011', organism: 'E. coli', notes: 'Promotor híbrido lac/trp. Regulación por LacI + IPTG inducible.' },
        { name: 'pT7', desc: 'T7 RNA polymerase', strength: '★★★★★', type: 'Promoter', seq: 'TAATACGACTCACTATAGGG', len: 20, igem: 'N/A', organism: 'T7 phage', notes: 'Promotor del fago T7. Requiere T7 RNAP (BL21-DE3). Muy alta expresión.' },
        { name: 'pBAD', desc: 'Arabinosa-inducible', strength: '★★★★', type: 'Promoter', seq: 'AAGAAACCAATTGTCCATATTGCATCAGACATTGCCGTCACTGCGTCTTTTACTGGCTCTTCTCGCTAACCAAACCGGTAACCCCGCTTATTAAAAGCATTCTGTAACAAAGCGGGACCAAAGCCATGACAAAAACGCGTAACAAAAGTGTCTATAATCACGGCAGAAAAGTCCACATTGATTATTTGCACGGCGTCACACTTTGCTATGCCATAGCATTTTTATCCATAAGATTAGCGGATCCTACCTGACGCTTTTTATCGCAACTCTCTACTGTTTCTCCATA', len: 267, igem: 'BBa_I0500', organism: 'E. coli', notes: 'Promotor de la familia araBAD. Inducible con L-arabinosa. Regulación por AraC.' },
        { name: 'pTrc', desc: 'Trc híbrido IPTG', strength: '★★★★', type: 'Promoter', seq: 'TTGACAATTAATCATCCGGCTCGTATAATGTGTGGAATTGTGAGCGGATAACAATTTCACACAGGAAACAGACC', len: 72, igem: 'N/A', organism: 'E. coli', notes: 'Híbrido trp-lac. Inducible con IPTG. Fuerte en E. coli.' },
      ]
    },
    {
      category: '🔵 RBS',
      parts: [
        { name: 'BBa_B0034', desc: 'RBS estándar fuerte', strength: '★★★★★', type: 'RBS', seq: 'AAAGAGGAGAAA', len: 12, igem: 'BBa_B0034', organism: 'Universal', notes: 'Sitio de unión al ribosoma más utilizado en biología sintética. Secuencia Shine-Dalgarno consenso.' },
        { name: 'BBa_B0032', desc: 'RBS medio', strength: '★★★', type: 'RBS', seq: 'TCACACAGGAAAG', len: 13, igem: 'BBa_B0032', organism: 'Universal', notes: 'RBS de fuerza media. ~30% de la fuerza de B0034.' },
        { name: 'BBa_B0031', desc: 'RBS débil', strength: '★★', type: 'RBS', seq: 'TCACACAGGAAAGTACTAG', len: 19, igem: 'BBa_B0031', organism: 'Universal', notes: 'RBS débil. ~12% de la fuerza de B0034. Ideal para baja traducción.' },
        { name: 'BBa_B0030', desc: 'RBS muy fuerte', strength: '★★★★★', type: 'RBS', seq: 'ATTAAAGAGGAGAAATACTAG', len: 21, igem: 'BBa_B0030', organism: 'Universal', notes: 'RBS muy fuerte. Similar o superior a B0034 en muchos contextos.' },
        { name: 'Bicistronic RBS', desc: 'RBS bicistrónico', strength: '★★★★', type: 'RBS', seq: 'AATTTAAGGAGGTAAAAATG...TAAGGAGGTTAAAA', len: 40, igem: 'N/A', organism: 'Universal', notes: 'RBS bicistrónico para co-expresión de dos ORFs. Reduce variabilidad de expresión por contexto.' },
      ]
    },
    {
      category: '🟦 CDS (Reporteros)',
      parts: [
        { name: 'BBa_E0040', desc: 'GFP', strength: 'Verde', type: 'CDS', seq: 'ATGCGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGTGATGTTAATGGGCACAAATTTTCTGTCAGTGGAGAGGGTGAAGGTGATGCAACATACGGAAAACTTACCCTTAAATTTATTTGCACTACTGGAAAACTACCTGTTCCATGGCCAACACTTGTCACTACTTTCGGTTATGGTGTTCAATGCTTTGCGAGATACCCAGATCATATGAAACAGCATGACTTTTTCAAGAGTGCCATGCCCGAAGGTTATGTACAGGAAAGAACTATATTTTTCAAAGATGACGGGAACTACAAGACACGTGCTGAAGTCAAGTTTGAAGGTGATACCCTTGTTAATAGAATCGAGTTAAAAGGTATTGATTTTAAAGAAGATGGAAACATTCTTGGACACAAATTGGAATACAACTATAACTCACACAATGTATACATCATGGCAGACAAACAAAAGAATGGAATCAAAGTTAACTTCAAAATTAGACACAACATTGAAGATGGAAGCGTTCAACTAGCAGACCATTATCAACAAAATACTCCAATTGGCGATGGCCCTGTCCTTTTACCAGACAACCATTACCTGTCCACACAATCTGCCCTTTCGAAAGATCCCAACGAAAAGAGAGATCACATGGTCCTTCTTGAGTTTGTAACAGCTGCTGGGATTACACATGGCATGGATGAACTATACAAATAATAA', len: 720, igem: 'BBa_E0040', organism: 'A. victoria', notes: 'GFP (Green Fluorescent Protein). Ex/Em: 395,475/509 nm. Reportero más usado en biología.' },
        { name: 'BBa_E1010', desc: 'mRFP1', strength: 'Rojo', type: 'CDS', seq: 'ATGGCGAGTAGCGAAGACGTTATCAAAGAGTTCATGCGTTTCAAAGTTCGTATGGAAGGTTCCGTTAACGGTCACGAGTTCGAAATCGAAGGTGAAGGTGAAGGTCGTCCGTACGAAGGTACCCAGACCGCTAAACTGAAAGTTACCAAAGGTGGTCCGCTGCCGTTCGCTTGGGACATCCTGTCCCCGCAGTTCCAGTACGGTTCCAAAGCTTACGTTAAACACCCGGCTGACATCCCGGACTACCTGAAACTGTCCTTCCCGGAAGGTTTCAAATGGGAACGTGTTATGAACTTCGAAGACGGTGGTGTTGTTACCGTTACCCAGGACTCCTCCCTGCAAGACGGTGAGTTCATCTACAAAGTTAAACTGCGTGGTACCAACTTCCCGTCCGACGGTCCGGTTATGCAGAAAAAAACCATGGGTTGGGAAGCTTCCACCGAACGTATGTACCCGGAAGACGGTGCTCTGAAAGGTGAAATCAAAATGCGTCTGAAACTGAAAGACGGTGGTCACTACGACGCTGAAGTTAAAACCACCTACATGGCTAAAAAACCGGTTCAGCTGCCGGGTGCTTACAAAACCGACATCAAACTGGACATCACCTCCCACAACGAAGACTACACCATCGTTGAACAGTACGAACGTGCTGAAGGTCGTCACTCCACCGGTGCTTAATAA', len: 672, igem: 'BBa_E1010', organism: 'Discosoma sp.', notes: 'mRFP1 (monomeric Red Fluorescent Protein). Ex/Em: 584/607 nm. Rojo monomérico.' },
        { name: 'BBa_K592009', desc: 'mCherry', strength: 'Rojo', type: 'CDS', seq: 'ATGGTGAGCAAGGGCGAGGAGGATAAC...TAA', len: 711, igem: 'BBa_K592009', organism: 'Discosoma sp.', notes: 'mCherry red fluorescent protein. Ex/Em: 587/610 nm. Más brillante y fotoestable que mRFP.' },
        { name: 'BBa_E0020', desc: 'eCFP', strength: 'Cian', type: 'CDS', seq: 'ATGGTGAGCAAGGGCGAGGAG...TAA', len: 717, igem: 'BBa_E0020', organism: 'A. victoria', notes: 'Enhanced Cyan Fluorescent Protein. Ex/Em: 434/477 nm. Útil en FRET con YFP.' },
        { name: 'BBa_E0030', desc: 'eYFP', strength: 'Amarillo', type: 'CDS', seq: 'ATGGTGAGCAAGGGCGAGGAG...TAA', len: 717, igem: 'BBa_E0030', organism: 'A. victoria', notes: 'Enhanced Yellow Fluorescent Protein. Ex/Em: 514/527 nm. Par FRET con CFP.' },
        { name: 'sfGFP', desc: 'Super-folder GFP', strength: 'Verde+', type: 'CDS', seq: 'ATGAGCAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAA...TAA', len: 714, igem: 'BBa_I746916', organism: 'Synthetic', notes: 'Superfolder GFP. Plegamiento muy robusto incluso fusionado a proteínas insolubles.' },
        { name: 'LuxABCDE', desc: 'Bioluminiscencia', strength: 'Luz', type: 'CDS', seq: 'ATGAAATTTGGAAACTTTTTGCTCAC...TAA', len: 6900, igem: 'BBa_K325909', organism: 'V. fischeri', notes: 'Operón completo de bioluminiscencia. luxA+luxB = luciferasa, luxC+D+E = síntesis de aldehído.' },
        { name: 'LacZ alpha', desc: 'Beta-galactosidasa', strength: 'Azul', type: 'CDS', seq: 'ATGACCATGATTACG...TAA', len: 590, igem: 'BBa_I732005', organism: 'E. coli', notes: 'Fragmento alfa de β-galactosidasa. Selección azul/blanco con X-gal + IPTG.' },
      ]
    },
    {
      category: '🧠 Proteínas biomédicas y enfermedad',
      parts: [
        { name: 'Aβ42 / APP fragment', desc: 'Alzheimer · péptido amiloide beta 42', strength: 'Biomarcador', type: 'CDS', seq: '(126 bp coding region; curated target placeholder)', len: 126, igem: 'N/A', organism: 'Human', notes: 'Target biomédico para modelos seguros de agregación, screening in silico y ensayos cell-free. Relacionado con APP, placas amiloides y enfermedad de Alzheimer; no incluye secuencia operativa completa.' },
        { name: 'Tau-MTBD / MAPT repeats', desc: 'Alzheimer/tauopatías · dominio de unión a microtúbulos', strength: 'Neurodegeneración', type: 'CDS', seq: '(~370 bp MAPT repeat-domain coding region; curated target placeholder)', len: 372, igem: 'N/A', organism: 'Human', notes: 'Dominio central para modelar fosforilación, agregación y unión a microtúbulos en tauopatías. Útil para Protein Predictor, anotación estructural y diseño de biosensores de enfermedad.' },
        { name: 'TP53 core domain', desc: 'Cáncer · dominio de unión a DNA p53', strength: 'Supresor tumoral', type: 'CDS', seq: '(~585 bp TP53 DNA-binding domain; curated target placeholder)', len: 585, igem: 'N/A', organism: 'Human', notes: 'Dominio más afectado por mutaciones oncogénicas de TP53. Sirve como referencia de diseño para variantes R175H/R248Q/R273H, clasificación funcional y circuitos reporteros de respuesta a daño.' },
        { name: 'EGFR kinase L858R model', desc: 'Cáncer de pulmón · quinasa EGFR variante L858R', strength: 'Oncología', type: 'CDS', seq: '(~820 bp EGFR kinase-domain model; curated target placeholder)', len: 820, igem: 'N/A', organism: 'Human', notes: 'Modelo biomédico de una alteración frecuente en NSCLC. Pensado para anotación de dominios, comparación de variantes, docking externo y diseño de sensores, sin entregar una construcción terapéutica lista.' },
        { name: 'CFTR NBD1 ΔF508 model', desc: 'Fibrosis quística · dominio NBD1 CFTR', strength: 'Canalopatía', type: 'CDS', seq: '(~780 bp CFTR NBD1 model; curated target placeholder)', len: 780, igem: 'N/A', organism: 'Human', notes: 'Modelo del dominio NBD1 asociado a la variante ΔF508 de CFTR. Útil para estudiar plegamiento, estabilidad, rescate de conformación y priorización computacional en enfermedad grave.' },
      ]
    },
    {
      category: '🔴 Terminadores',
      parts: [
        { name: 'BBa_B0010', desc: 'T1 E. coli rrnB', strength: '★★★★★', type: 'Terminator', seq: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTC', len: 79, igem: 'BBa_B0010', organism: 'E. coli', notes: 'Terminador T1 del operón rrnB. Alta eficiencia de terminación (>95%).' },
        { name: 'BBa_B0012', desc: 'TE T. E. coli', strength: '★★★★', type: 'Terminator', seq: 'TCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA', len: 41, igem: 'BBa_B0012', organism: 'E. coli', notes: 'Terminador TE de E. coli. Eficiencia ~85%. Funcional en muchos contextos.' },
        { name: 'BBa_B0015', desc: 'Doble terminador', strength: '★★★★★', type: 'Terminator', seq: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTCTACTAGAGTCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA', len: 129, igem: 'BBa_B0015', organism: 'E. coli', notes: 'Doble terminador B0010+B0012. >99% eficiencia. El más usado como terminador estándar.' },
        { name: 'BBa_B1002', desc: 'Terminador sintético', strength: '★★★★', type: 'Terminator', seq: 'AACGATCGTTGGCTGTGTTGACAATTAATCATCGGCTCGTATAATGTGTGGA', len: 51, igem: 'BBa_B1002', organism: 'Synthetic', notes: 'Terminador sintético compacto. Buena eficiencia en contexto de alta expresión.' },
        { name: 'BBa_B1006', desc: 'T7 terminador', strength: '★★★', type: 'Terminator', seq: 'ATAAAAAACCCCTCAAGACCCGTTTAGAGGCCCCAAGGGGTTATGCTAG', len: 48, igem: 'BBa_B1006', organism: 'T7 phage', notes: 'Terminador del fago T7. Compatible con T7 RNAP en sistemas BL21(DE3).' },
      ]
    },
    {
      category: '🟡 Orígenes de Replicación',
      parts: [
        { name: 'pUC ori', desc: 'Alto número de copias ~500', strength: '★★★★★', type: 'Origin', seq: '(~700 bp region)', len: 700, igem: 'N/A', organism: 'E. coli', notes: 'Origen de pUC. Mutación en RNAI → ~500 copias/célula. Compatible con resistencia a ampicilina.' },
        { name: 'pMB1', desc: 'Medio ~15-20 copias', strength: '★★★', type: 'Origin', seq: '(~700 bp region)', len: 700, igem: 'BBa_I50042', organism: 'E. coli', notes: 'Origen ColE1 tipo salvaje. ~15-20 copias. Base del vector pBR322.' },
        { name: 'p15A', desc: 'Bajo ~10-12 copias', strength: '★★', type: 'Origin', seq: '(~1.2 kb region)', len: 1200, igem: 'BBa_I50032', organism: 'E. coli', notes: 'Origen p15A. Compatible con ColE1/pMB1 para co-transformación de 2 plásmidos.' },
        { name: 'pSC101', desc: 'Muy bajo ~5 copias', strength: '★', type: 'Origin', seq: '(~3.0 kb region)', len: 3000, igem: 'N/A', organism: 'E. coli', notes: 'Origen pSC101. ~5 copias. Compatible con todos los otros orígenes. Sensible a temperatura (Ts variant).' },
        { name: 'ColE1', desc: 'Medio-alto ~20-40', strength: '★★★★', type: 'Origin', seq: '(~600 bp region)', len: 600, igem: 'N/A', organism: 'E. coli', notes: 'Origen ColE1 clásico. ~20-40 copias. Relacionado a pMB1 pero incompatible.' },
      ]
    },
    {
      category: '🔐 Selección',
      parts: [
        { name: 'AmpR', desc: 'Resistencia a ampicilina', strength: '100 µg/mL', type: 'Resistance', seq: 'ATGAGTATTCAACATTTCCGTGTCGCCCTTATTCCCTTTTTTGCGGCATTTTGCCTTCCTGTTTTTGCTCACCCAGAAACGCTGGTGAAAGTAAAAGATGCTGAAGATCAGTTGGGTGCACGAGTGGGTTACATCGAACTGGATCTCAACAGCGGTAAGATCCTTGAGAGTTTTCGCCCCGAAGAACGTTTTCCAATGATGAGCACTTTTAAAGTTCTGCTATGTGGCGCGGTATTATCCCGTATTGACGCCGGGCAAGAGCAACTCGGTCGCCGCATACACTATTCTCAGAATGACTTGGTTGAGTACTCACCAGTCACAGAAAAGCATCTTACGGATGGCATGACAGTAAGAGAATTATGCAGTGCTGCCATAACCATGAGTGATAACACTGCGGCCAACTTACTTCTGACAACGATCGGAGGACCGAAGGAGCTAACCGCTTTTTTGCACAACATGGGGGATCATGTAACTCGCCTTGATCGTTGGGAACCGGAGCTGAATGAAGCCATACCAAACGACGAGCGTGACACCACGATGCCTGTAGCAATGGCAACAACGTTGCGCAAACTATTAACTGGCGAACTACTTACTCTAGCTTCCCGGCAACAATTAATAGACTGGATGGAGGCGGATAAAGTTGCAGGACCACTTCTGCGCTCGGCCCTTCCGGCTGGCTGGTTTATTGCTGATAAATCTGGAGCCGGTGAGCGTGGGTCTCGCGGTATCATTGCAGCACTGGGGCCAGATGGTAAGCCCTCCCGTATCGTAGTTATCTACACGACGGGGAGTCAGGCAACTATGGATGAACGAAATAGACAGATCGCTGAGATAGGTGCCTCACTGATTAAGCATTGGTAA', len: 861, igem: 'BBa_P1003', organism: 'E. coli', notes: 'Gen bla (β-lactamasa). Confiere resistencia a ampicilina. Concentración: 100 µg/mL.' },
        { name: 'KanR', desc: 'Resistencia a kanamicina', strength: '50 µg/mL', type: 'Resistance', seq: 'ATGATTGAACAAGATGGATTGCACGCAGGTTCTCCG...TAA', len: 816, igem: 'BBa_P1004', organism: 'Tn5', notes: 'Gen aph(3)-Ia (aminoglicósido fosfotransferasa). Resistencia a kanamicina/neomicina. 50 µg/mL.' },
        { name: 'CmR', desc: 'Resistencia a cloranfenicol', strength: '25 µg/mL', type: 'Resistance', seq: 'ATGGAGAAAAAAATCACTGG...TAA', len: 660, igem: 'BBa_P1005', organism: 'Tn9', notes: 'Gen cat (cloranfenicol acetiltransferasa). Resistencia a cloranfenicol. 25 µg/mL en E. coli.' },
        { name: 'TetR', desc: 'Resistencia a tetraciclina', strength: '10 µg/mL', type: 'Resistance', seq: 'ATGTCTAGATTAGATAAAAGTAAAGTG...TAA', len: 1191, igem: 'N/A', organism: 'Tn10', notes: 'Gen tetA (exportador de tetraciclina). Resistencia a tetraciclina. 10 µg/mL.' },
        { name: 'SpecR', desc: 'Resistencia a espectinomicina', strength: '50 µg/mL', type: 'Resistance', seq: 'ATGAGGGAAGCGGTGATCG...TAA', len: 789, igem: 'N/A', organism: 'Tn7', notes: 'Gen aadA. Resistencia a espectinomicina/estreptomicina. 50 µg/mL.' },
      ]
    },
    {
      category: '🧬 Reguladores',
      parts: [
        { name: 'LacI', desc: 'Represor lac operon', strength: 'IPTG', type: 'Regulator', seq: 'ATGAAACCAGTAACGTTATACGATGTCGCAGAGTATGCCGGTGTCTCTTATCAGACCGTTTCCCGCGTGGTGAACCAGGCCAGCCACGTTTCTGCGAAAACGCGGGAAAAAGTGGAAGCGGCGATGGCGGAGCTGAATTACATTCCCAACCGCGTGGCACAACAACTGGCGGGCAAACAGTCGTTGCTGATTGGCGTTGCCACCTCCAGTCTGGCCCTGCACGCGCCGTCGCAAATTGTCGCGGCGATTAAATCTCGCGCCGATCAACTGGGTGCCAGCGTGGTGGTGTCGATGGTAGAACGAAGCGGCGTCGAAGCCTGTAAAGCGGCGGTGCACAATCTTCTCGCGCAACGCGTCAGTGGGCTGATCATTAACTATCCGCTGGATGACCAGGATGCCATTGCTGTGGAAGCTGCCTGCACTAATGTTCCGGCGTTATTTCTTGATGTCTCTGACCAGACACCCATCAACAGTATTATTTTCTCCCATGAAGACGGTACGCGACTGGGCGTGGAGCATCTGGTCGCATTGGGTCACCAGCAAATCGCGCTGTTAGCGGGCCCATTAAGTTCTGTCTCGGCGCGTCTGCGTCTGGCTGGCTGGCATAAATATCTCACTCGCAATCAAATTCAGCCGATAGCGGAACGGGAAGGCGACTGGAGTGCCATGTCCGGTTTTCAACAAACCATGCAAATGCTGAATGAGGGCATCGTTCCCACTGCGATGCTGGTTGCCAACGATCAGATGGCGCTGGGCGCAATGCGCGCCATTACCGAGTCCGGGCTGCGCGTTGGTGCGGATATCTCGGTAGTGGGATACGACGATACCGAAGACAGCTCATGTTATATCCCGCCGTCAACCACCATCAAACAGGATTTTCGCCTGCTGGGGCAAACCAGCGTGGACCGCTTGCTGCAACTCTCTCAGGGCCAGGCGGTGAAGGGCAATCAGCTGTTGCCCGTCTCACTGGTGAAAAGAAAAACCACCCTGGCGCCCAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGCAGCTGGCACGACAGGTTTCCCGA', len: 1083, igem: 'BBa_C0012', organism: 'E. coli', notes: 'Represor LacI del operon lac. Se une a operadores lac. Inducible con IPTG (alolactosa).' },
        { name: 'TetR', desc: 'Represor tetraciclina', strength: 'aTc', type: 'Regulator', seq: 'ATGTCTAGATTAGATAAAAGTAAAGTG...TAA', len: 624, igem: 'BBa_C0040', organism: 'E. coli', notes: 'Represor TetR. Se une a operadores tet. Inducible con aTc (anhidrotetraciclina).' },
        { name: 'AraC', desc: 'Activador arabinosa', strength: 'Ara', type: 'Regulator', seq: 'ATGGCTGAAGCGCAAAATGATCCCCTG...TAA', len: 879, igem: 'BBa_C0080', organism: 'E. coli', notes: 'Regulador dual AraC. Reprime pBAD sin arabinosa, activa con L-arabinosa.' },
        { name: 'CI (Lambda)', desc: 'Represor lambda', strength: 'Temp', type: 'Regulator', seq: 'ATGAGCACAAAAAAGAAACCATTAAC...TAA', len: 714, igem: 'BBa_C0051', organism: 'Lambda phage', notes: 'Represor CI del fago lambda. Sensible a temperatura (ts mutante a 42°C). Base del toggle switch.' },
        { name: 'LuxR', desc: 'Receptor de AHL', strength: 'AHL', type: 'Regulator', seq: 'ATGAAAAACATAAATGCCGACGACACATACAGA...TAA', len: 756, igem: 'BBa_C0062', organism: 'V. fischeri', notes: 'Receptor de quorum sensing LuxR. Se activa con 3OC6HSL (AHL). Activa Plux.' },
        { name: 'LasR', desc: 'Receptor quorum', strength: '3OC12', type: 'Regulator', seq: 'ATGGCCTTGGTTGAT...TAA', len: 720, igem: 'BBa_C0079', organism: 'P. aeruginosa', notes: 'Receptor quorum sensing LasR. Se activa con 3OC12HSL. Sistema las de P. aeruginosa.' },
      ]
    },
    {
      category: '✂️ CRISPR',
      parts: [
        { name: 'SpCas9', desc: 'CRISPR-Cas9 S. pyogenes', strength: 'NGG', type: 'CRISPR', seq: '(4.1 kb CDS)', len: 4104, igem: 'BBa_K1218011', organism: 'S. pyogenes', notes: 'Cas9 de S. pyogenes. PAM: 5\'-NGG-3\'. La nucleasa CRISPR más utilizada. Corte DSB romo.' },
        { name: 'SaCas9', desc: 'CRISPR-Cas9 S. aureus', strength: 'NNGRRT', type: 'CRISPR', seq: '(3.2 kb CDS)', len: 3159, igem: 'N/A', organism: 'S. aureus', notes: 'Cas9 más pequeña (~1kb menos que SpCas9). PAM: 5\'-NNGRRT-3\'. Compatible con AAV delivery.' },
        { name: 'Cas12a', desc: 'Cpf1 endonucleasa', strength: 'TTTV', type: 'CRISPR', seq: '(3.9 kb CDS)', len: 3900, igem: 'N/A', organism: 'Acidaminococcus sp.', notes: 'También llamada Cpf1. PAM: 5\'-TTTV-3\' (upstream). Genera extremos cohesivos 5\'. Procesa su propio crRNA.' },
        { name: 'Cas13a', desc: 'RNA-targeting', strength: 'RNA', type: 'CRISPR', seq: '(3.4 kb CDS)', len: 3450, igem: 'N/A', organism: 'L. shahii', notes: 'CRISPR-Cas13a. Corta RNA, NO DNA. Base de SHERLOCK diagnostics. Actividad colateral ssRNA.' },
        { name: 'dCas9', desc: 'Cas9 catalíticamente muerto', strength: 'CRISPRi', type: 'CRISPR', seq: '(4.1 kb CDS — D10A, H840A)', len: 4104, igem: 'BBa_K1218012', organism: 'S. pyogenes', notes: 'Dead Cas9 (mutaciones D10A + H840A). No corta DNA. Para CRISPRi (represión) y CRISPRa (activación).' },
        { name: 'Base Editor', desc: 'ABE/CBE editor de bases', strength: 'BE', type: 'CRISPR', seq: '(5.2-5.5 kb fusion)', len: 5400, igem: 'N/A', organism: 'Synthetic', notes: 'ABE: A→G (adenina deaminasa + nCas9). CBE: C→T (citidina deaminasa + nCas9). Sin DSB.' },
        { name: 'Prime Editor', desc: 'Editor preciso', strength: 'PE', type: 'CRISPR', seq: '(6.3 kb fusion)', len: 6300, igem: 'N/A', organism: 'Synthetic', notes: 'Prime Editor (nCas9-RT + pegRNA). Inserta, elimina o sustituye sin DSB ni donor DNA. Versiones PE2-PE5.' },
      ]
    },
  ],

  /* ── Organisms: 30+ chassis ─────────────────────────────────────────────── */
  organisms: [
    {
      category: '🦠 Bacterias',
      items: [
        { name: 'E. coli BL21(DE3)', desc: 'Expresión proteínas', bsl: 1 },
        { name: 'E. coli DH5α', desc: 'Clonación general', bsl: 1 },
        { name: 'E. coli MG1655', desc: 'Cepa referencia K-12', bsl: 1 },
        { name: 'E. coli Nissle 1917', desc: 'Probiótico/terapéutico', bsl: 1 },
        { name: 'B. subtilis 168', desc: 'Gram+ modelo', bsl: 1 },
        { name: 'P. putida KT2440', desc: 'Biorremediación', bsl: 1 },
        { name: 'C. glutamicum', desc: 'Aminoácidos industriales', bsl: 1 },
        { name: 'V. natriegens', desc: 'Crecimiento ultrarrápido', bsl: 1 },
        { name: 'Synechocystis PCC6803', desc: 'Cianobacteria modelo', bsl: 1 },
        { name: 'Mycoplasma mycoides', desc: 'Genoma mínimo', bsl: 2 },
      ]
    },
    {
      category: '🍺 Levaduras',
      items: [
        { name: 'S. cerevisiae S288C', desc: 'Levadura de pan', bsl: 1 },
        { name: 'S. cerevisiae W303', desc: 'Investigación', bsl: 1 },
        { name: 'P. pastoris (Komagataella)', desc: 'Expresión secreción', bsl: 1 },
        { name: 'Y. lipolytica', desc: 'Lípidos/oleaginosa', bsl: 1 },
        { name: 'K. marxianus', desc: 'Termotolerante', bsl: 1 },
        { name: 'S. pombe', desc: 'Fisión levadura', bsl: 1 },
      ]
    },
    {
      category: '🧫 Mamíferos',
      items: [
        { name: 'HEK293T', desc: 'Riñón embrionario humano', bsl: 2 },
        { name: 'CHO-K1', desc: 'Ovario hámster chino', bsl: 1 },
        { name: 'HeLa', desc: 'Carcinoma cervical', bsl: 2 },
        { name: 'Jurkat', desc: 'Linfocitos T', bsl: 2 },
        { name: 'iPSC', desc: 'Células madre pluripotentes', bsl: 2 },
      ]
    },
    {
      category: '🌱 Plantas',
      items: [
        { name: 'Arabidopsis thaliana', desc: 'Planta modelo', bsl: 1 },
        { name: 'Nicotiana benthamiana', desc: 'Expresión transitoria', bsl: 1 },
        { name: 'Chlamydomonas', desc: 'Alga verde modelo', bsl: 1 },
        { name: 'Physcomitrella patens', desc: 'Musgo modelo', bsl: 1 },
      ]
    },
    {
      category: '🧪 Cell-Free',
      items: [
        { name: 'PURE system', desc: 'TX-TL reconstituido', bsl: 1 },
        { name: 'E. coli extract S30', desc: 'Extracto bacteriano', bsl: 1 },
        { name: 'Wheat germ extract', desc: 'Extracto de trigo', bsl: 1 },
        { name: 'Rabbit reticulocyte', desc: 'Extracto mamífero', bsl: 1 },
      ]
    },
    {
      category: '🦟 Insectos',
      items: [
        { name: 'Sf9 (Spodoptera)', desc: 'Baculovirus/expresión', bsl: 1 },
        { name: 'S2 (Drosophila)', desc: 'Células Schneider', bsl: 1 },
      ]
    },
  ],

    /* ── Literature: 50 curated papers with verified real metadata ─────────── */
    literature: [
      {
        journal: '🧪 ACS Synthetic Biology',
        papers: [
          { title: 'The Next Generation of Synthetic Biology Chassis: Moving Synthetic Biology from the Laboratory to the Field', year: 2016, doi: '10.1021/acssynbio.6b00256', authors: 'Adams' },
          { title: 'Evolutionary Synthetic Biology', year: 2012, doi: '10.1021/sb300012g', authors: 'Peisajovich' },
          { title: 'Designing Synthetic Biology', year: 2013, doi: '10.1021/sb4001068', authors: 'Agapakis' },
          { title: 'Synthetic Biology and Metabolic Engineering', year: 2012, doi: '10.1021/sb300094q', authors: 'Stephanopoulos' },
          { title: 'Synthetic Biology Continues to Grow', year: 2024, doi: '10.1021/acssynbio.3c00765', authors: 'Zhao' },
          { title: 'Synthetic Biology in Europe', year: 2016, doi: '10.1021/acssynbio.6b00265', authors: 'Ellis, Cai' },
          { title: 'Engineering for the 21st Century: Synthetic Biology', year: 2013, doi: '10.1021/sb400039g', authors: 'Munnelly' },
          { title: 'Synthetic Biology: Research Perspectives from China', year: 2012, doi: '10.1021/sb300057c', authors: 'Chen' },
          { title: 'Hierarchical Modeling for Synthetic Biology', year: 2012, doi: '10.1021/sb300033q', authors: 'Chandran, Sauro' },
          { title: 'Synthetic Toolkit for Complex Genetic Circuit Engineering in Saccharomyces cerevisiae', year: 2018, doi: '10.1021/acssynbio.8b00076', authors: 'Rantasalo, Kuivanen, Penttila et al.' },
          { title: 'CELLM: Bridging Natural Language Processing and Synthetic Genetic Circuit Design with AI', year: 2025, doi: '10.1021/acssynbio.5c00391', authors: 'Abello Castillo, Gutierrez Pescarmona' },
          { title: 'Analysis and Design of a Genetic Circuit for Dynamic Metabolic Engineering', year: 2013, doi: '10.1021/sb300129j', authors: 'Anesiadis, Kobayashi, Cluett et al.' },
          { title: 'Directed Acyclic Graph-Based Technology Mapping of Genetic Circuit Models', year: 2014, doi: '10.1021/sb400135t', authors: 'Roehner, Myers' },
          { title: 'Genetic Circuit Performance under Conditions Relevant for Industrial Bioreactors', year: 2012, doi: '10.1021/sb3000832', authors: 'Moser, Broers, Hartmans et al.' },
          { title: 'Genetic Circuit Dynamics: Hazard and Glitch Analysis', year: 2020, doi: '10.1021/acssynbio.0c00055', authors: 'Fontanarrosa, Doosthosseini, Borujeni et al.' },
          { title: 'Optimal Part and Module Selection for Synthetic Gene Circuit Design Automation', year: 2014, doi: '10.1021/sb400139h', authors: 'Huynh, Tagkopoulos' },
          { title: 'Accurate Predictions of Genetic Circuit Behavior from Part Characterization and Modular Composition', year: 2014, doi: '10.1021/sb500263b', authors: 'Davidsohn, Beal, Kiani et al.' },
          { title: 'Steady-State Operation of a Cell-Free Genetic Band-Detection Circuit', year: 2022, doi: '10.1021/acssynbio.2c00195', authors: 'Jakel, Aufinger, Simmel' },
        ]
      },
      {
        journal: '🧬 Synthetic Biology',
        papers: [
          { title: 'Synthetic bacterial stem cells and their multicellularity for synthetic biology and beyond', year: 2019, doi: '10.1093/synbio/ysz023', authors: 'Bojar' },
          { title: 'Synthetic promoters went green: MinSyns bridge the gap between tunable expression and synthetic biology in plants', year: 2020, doi: '10.1093/synbio/ysaa027', authors: 'Tagliani' },
          { title: 'Sowing the seeds for advanced synthetic plant biology', year: 2022, doi: '10.1093/synbio/ysac021', authors: 'Inckemann' },
          { title: 'Harnessing synthetic biology to expand chemical diversity of antibiotics', year: 2021, doi: '10.1093/synbio/ysaa029', authors: 'Enam' },
          { title: 'Could cells without genomes become the new synthetic biology chassis?', year: 2020, doi: '10.1093/synbio/ysaa003', authors: 'Vavitsas' },
          { title: 'Synthetic biological toggle circuits that respond within seconds and teach us new biology', year: 2021, doi: '10.1093/synbio/ysab027', authors: 'Billerbeck' },
          { title: 'Synthetic Biology: fostering the cyber-biological revolution', year: 2016, doi: '10.1093/synbio/ysw001', authors: 'Peccoud' },
          { title: 'Advancing reproducibility can ease the hard truths of synthetic biology', year: 2023, doi: '10.1093/synbio/ysad014', authors: 'Lux, Strychalski, Vora' },
          { title: 'BioRxToolbox: a computational framework to streamline genetic circuit design in molecular data communications', year: 2024, doi: '10.1093/synbio/ysae015', authors: 'Durmaz, Tulluk, Aksoy et al.' },
          { title: 'Variability in cell-free expression reactions can impact qualitative genetic circuit characterization', year: 2022, doi: '10.1093/synbio/ysac011', authors: 'Rhea, McDonald, Cole et al.' },
        ]
      },
      {
        journal: '🧫 Systems and Synthetic Biology',
        papers: [
          { title: 'Synthetic biology of minimal living cells: primitive cell models and semi-synthetic cells', year: 2010, doi: '10.1007/s11693-010-9054-3', authors: 'Stano' },
          { title: 'Pictures of Synthetic Biology', year: 2009, doi: '10.1007/s11693-009-9038-3', authors: 'Cserer, Seiringer' },
          { title: 'Synthetic biology: ensuring the greatest global value', year: 2013, doi: '10.1007/s11693-013-9115-5', authors: 'Hollis' },
          { title: 'Are we doing synthetic biology?', year: 2012, doi: '10.1007/s11693-012-9101-3', authors: 'Porcar, Pereto' },
          { title: 'Designing sequential transcription logic: a simple genetic circuit for conditional memory', year: 2007, doi: '10.1007/s11693-007-9006-8', authors: 'Fritz, Buchler, Hwa et al.' },
          { title: 'Implementation of a genetic logic circuit: bio-register', year: 2015, doi: '10.1007/s11693-015-9186-6', authors: 'Lin, Kuo, Chen' },
        ]
      },
      {
        journal: '📚 Current Synthetic and Systems Biology',
        papers: [
          { title: 'Challenges and Opportunities for Synthetic Biology in India', year: 2014, doi: '10.4172/2332-0737.1000e112', authors: 'Dhar PK' },
          { title: 'On the Role of Synthetic and Systems Biology in Biological Studies', year: 2013, doi: '10.4172/2332-0737.1000e105', authors: 'Ricard' },
          { title: 'Synthetic Biology Based Biosensors and the Emerging Governance Issues', year: 2013, doi: '10.4172/2332-0737.1000108', authors: 'Archana Chugh' },
          { title: 'Biosafety Considerations of Synthetic Biology: Lessons Learned from Transgenic Technology', year: 2014, doi: '10.4172/2332-0737.1000115', authors: 'Pei L' },
          { title: 'Synthetic and Systems Biology: Toward Achieving Impossible Missions and Deciphering Human Complex Disease Genetics', year: 2014, doi: '10.4172/2332-0737.1000e102', authors: 'Zhang' },
        ]
      },
      {
        journal: '🔬 Developmental Biology',
        papers: [
          { title: 'Developmental and genetic mechanisms of neural circuit evolution', year: 2017, doi: '10.1016/j.ydbio.2017.06.016', authors: 'Tosches' },
          { title: 'Genetic noise controls binary decisions in neural circuit assembly', year: 2009, doi: '10.1016/j.ydbio.2009.05.326', authors: 'Luria' },
          { title: 'Synthetic genetic systems as model systems for quantitative studies of genetic regulation', year: 2006, doi: '10.1016/j.ydbio.2006.04.026', authors: 'Ninfa, Mayo, Forger et al.' },
        ]
      },
      {
        journal: '🧠 Synthetic and Systems Biotechnology',
        papers: [
          { title: 'Synthetic biology in China, UK and US', year: 2016, doi: '10.1016/j.synbio.2016.10.002', authors: 'No author listed in DOI metadata' },
          { title: 'Environment and synthetic biology', year: 2024, doi: '10.1016/j.synbio.2024.03.016', authors: 'Tang, Song' },
        ]
      },
      {
        journal: '🧬 Molecular Systems Biology',
        papers: [
          { title: 'Biomedically relevant circuit-design strategies in mammalian synthetic biology', year: 2013, doi: '10.1038/msb.2013.48', authors: 'Bacchus, Aubel, Fussenegger' },
        ]
      },
      {
        journal: '🧪 Journal of Molecular Cell Biology',
        papers: [
          { title: 'Synthetic Genomes for Synthetic Biology', year: 2010, doi: '10.1093/jmcb/mjq015', authors: 'Wang' },
        ]
      },
      {
        journal: '🧬 Cold Spring Harbor Perspectives in Biology',
        papers: [
          { title: 'Synthetic DNA Synthesis and Assembly: Putting the Synthetic in Synthetic Biology', year: 2017, doi: '10.1101/cshperspect.a023812', authors: 'Hughes, Ellington' },
        ]
      },
      {
        journal: '🧠 iScience',
        papers: [
          { title: 'Optimization-based Eukaryotic Genetic Circuit Design (EuGeneCiD) and modeling (EuGeneCiM) tools: Computational approach to synthetic biology', year: 2021, doi: '10.1016/j.isci.2021.103000', authors: 'Schroeder, Baber, Saha' },
        ]
      },
      {
        journal: '🧪 Methods and Protocols',
        papers: [
          { title: 'Cell-Free Synthetic Biology: Synthetic Biology Meets Cell-Free Protein Synthesis', year: 2019, doi: '10.3390/mps2040080', authors: 'Hong' },
        ]
      },
      {
        journal: '⚗️ ACS Chemical Biology',
        papers: [
          { title: 'Synthetic Biology for Synthetic Chemistry', year: 2008, doi: '10.1021/cb7002434', authors: 'Keasling' },
        ]
      },
    ],

  /* ── External Resources: real databases, tools and communities ──────────── */
  externalResources: [
    {
      category: '🗄️ Bases de Datos Biológicas',
      resources: [
        { name: 'NCBI GenBank', desc: 'Secuencias de nucleótidos anotadas', url: 'https://www.ncbi.nlm.nih.gov/genbank/', icon: '🏛️' },
        { name: 'UniProt', desc: 'Base de datos universal de proteínas', url: 'https://www.uniprot.org/', icon: '🔬' },
        { name: 'PDB (Protein Data Bank)', desc: 'Estructuras 3D de proteínas y ácidos nucleicos', url: 'https://www.rcsb.org/', icon: '🧊' },
        { name: 'KEGG Pathway', desc: 'Rutas metabólicas y redes biológicas', url: 'https://www.genome.jp/kegg/pathway.html', icon: '🗺️' },
        { name: 'BiGG Models', desc: 'Modelos metabólicos a escala genómica', url: 'http://bigg.ucsd.edu/', icon: '📊' },
        { name: 'iGEM Registry of Standard Parts', desc: 'Repositorio de partes biológicas estándar', url: 'http://parts.igem.org/', icon: '🧬' },
        { name: 'Addgene', desc: 'Repositorio sin ánimo de lucro de plásmidos', url: 'https://www.addgene.org/', icon: '🧫' },
        { name: 'SynBioHub', desc: 'Repositorio de diseños SBOL', url: 'https://synbiohub.org/', icon: '🌐' },
        { name: 'InterPro', desc: 'Clasificación funcional de proteínas', url: 'https://www.ebi.ac.uk/interpro/', icon: '🏷️' },
        { name: 'STRING', desc: 'Redes de interacción proteína-proteína', url: 'https://string-db.org/', icon: '🕸️' },
      ]
    },
    {
      category: '🔧 Herramientas Online',
      resources: [
        { name: 'NCBI BLAST', desc: 'Búsqueda de homología de secuencias', url: 'https://blast.ncbi.nlm.nih.gov/Blast.cgi', icon: '🔍' },
        { name: 'Benchling', desc: 'Plataforma de diseño molecular y ELN', url: 'https://www.benchling.com/', icon: '📓' },
        { name: 'SnapGene Viewer', desc: 'Visualizador de mapas de plásmidos', url: 'https://www.snapgene.com/snapgene-viewer', icon: '🔵' },
        { name: 'Primer3', desc: 'Diseño automático de primers PCR', url: 'https://primer3.ut.ee/', icon: '🧪' },
        { name: 'RBS Calculator', desc: 'Predicción de fuerza de RBS', url: 'https://salislab.net/software/forward', icon: '🧮' },
        { name: 'CRISPOR', desc: 'Diseño de guías CRISPR y off-target', url: 'http://crispor.tefor.net/', icon: '✂️' },
        { name: 'AlphaFold DB', desc: 'Predicciones de estructura de AlphaFold', url: 'https://alphafold.ebi.ac.uk/', icon: '🔮' },
        { name: 'Geneious', desc: 'Suite de análisis de biología molecular', url: 'https://www.geneious.com/', icon: '🧬' },
        { name: 'Genome Compiler', desc: 'Diseño de genes y clonación in silico', url: 'https://www.genomecompiler.com/', icon: '💻' },
        { name: 'NEB Tm Calculator', desc: 'Calculadora de Tm para primers NEB', url: 'https://tmcalculator.neb.com/', icon: '🌡️' },
      ]
    },
    {
      category: '🤖 Herramientas AI/ML',
      resources: [
        { name: 'ESMFold (Meta)', desc: 'Predicción de estructura de proteínas con LLM', url: 'https://esmatlas.com/resources?action=fold', icon: '🧠' },
        { name: 'RFdiffusion', desc: 'Diseño de novo de proteínas por difusión', url: 'https://github.com/RosettaCommons/RFdiffusion', icon: '🎲' },
        { name: 'ProteinMPNN', desc: 'Diseño de secuencias de proteínas con ML', url: 'https://github.com/dauparas/ProteinMPNN', icon: '🎯' },
        { name: 'DeepMind AlphaFold', desc: 'Código fuente de AlphaFold', url: 'https://github.com/google-deepmind/alphafold', icon: '🔮' },
        { name: 'Evolutionary Scale Modeling (ESM)', desc: 'Modelos de lenguaje de proteínas', url: 'https://github.com/facebookresearch/esm', icon: '📈' },
      ]
    },
    {
      category: '📐 Estándares y Formatos',
      resources: [
        { name: 'SBOL Standard', desc: 'Synthetic Biology Open Language', url: 'https://sbolstandard.org/', icon: '📜' },
        { name: 'SBML.org', desc: 'Systems Biology Markup Language', url: 'https://sbml.org/', icon: '📋' },
        { name: 'COMBINE Standards', desc: 'Estándares de modelado computacional en biología', url: 'https://co.mbine.org/standards', icon: '📏' },
        { name: 'BioBrick Foundation', desc: 'Estándares abiertos en biología sintética', url: 'https://biobricks.org/', icon: '🧱' },
      ]
    },
    {
      category: '🏫 Comunidades y Educación',
      resources: [
        { name: 'iGEM Foundation', desc: 'Competición internacional de biología sintética', url: 'https://igem.org/', icon: '🏆' },
        { name: 'OpenWetWare', desc: 'Wiki de protocolos y recursos de laboratorio', url: 'https://openwetware.org/', icon: '📖' },
        { name: 'Protocols.io', desc: 'Repositorio abierto de protocolos científicos', url: 'https://www.protocols.io/', icon: '📝' },
        { name: 'BioRxiv (preprints)', desc: 'Servidor de preprints de biología', url: 'https://www.biorxiv.org/', icon: '📄' },
        { name: 'PubMed', desc: 'Buscador de literatura biomédica', url: 'https://pubmed.ncbi.nlm.nih.gov/', icon: '🔎' },
        { name: 'Engineering Biology Research Consortium', desc: 'Consorcio de investigación en ingeniería biológica', url: 'https://ebrc.org/', icon: '🏛️' },
      ]
    },
    {
      category: '🧪 Proveedores de Síntesis',
      resources: [
        { name: 'IDT (Integrated DNA Technologies)', desc: 'Oligos, gBlocks, genes sintéticos', url: 'https://www.idtdna.com/', icon: '🧬' },
        { name: 'Twist Bioscience', desc: 'Síntesis de genes y librerías', url: 'https://www.twistbioscience.com/', icon: '🔄' },
        { name: 'GenScript', desc: 'Síntesis y servicios de biología molecular', url: 'https://www.genscript.com/', icon: '🏭' },
        { name: 'Eurofins Genomics', desc: 'Secuenciación y síntesis de oligos', url: 'https://eurofinsgenomics.com/', icon: '🇪🇺' },
        { name: 'Thermo Fisher Scientific', desc: 'Reactivos, instrumentos y servicios', url: 'https://www.thermofisher.com/', icon: '🔬' },
      ]
    },
  ]
};

(function bootstrapPartDecisionEngine() {
  const data = window.SynBioData;
  if (!data) return;

  let decisionCatalogCache = null;
  const CUSTOM_ORGANISM_STORAGE_KEY = 'synbio.customOrganisms.v1';

  const HOST_ALIASES = {
    'e. coli': 'E. coli',
    'e_coli': 'E. coli',
    'universal': 'Universal',
    'synthetic': 'Synthetic',
    'cell-free': 'Cell-free',
    'mammalian': 'Mammalian',
    'plants': 'Plant',
  };

  const EVIDENCE_LEVELS = {
    low: 1,
    medium: 2,
    high: 3,
  };

  const COST_LEVELS = {
    economy: 1,
    standard: 2,
    advanced: 3,
    premium: 4,
  };

  const RISK_LEVELS = {
    low: 1,
    medium: 2,
    high: 3,
  };

  const BSL_LEVELS = {
    'bsl-1': 1,
    'bsl-2': 2,
    'bsl-3': 3,
  };

  function normalizedText(value) {
    return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function starsToScore(value) {
    const text = String(value || '');
    const stars = (text.match(/★/g) || []).length;
    if (stars) return stars;
    if (/fuerte|high|alto|verde\+|luz/i.test(text)) return 5;
    if (/medio|moderate|balanced/i.test(text)) return 3;
    if (/bajo|debil|débil|weak/i.test(text)) return 2;
    return 3;
  }

  function cleanSequence(value) {
    return String(value || '').toUpperCase().replace(/[^ATGC]/g, '');
  }

  function computeGcContent(part) {
    const sequence = cleanSequence(part.seq);
    if (!sequence.length) return null;
    const gcCount = (sequence.match(/[GC]/g) || []).length;
    return Number(((gcCount / sequence.length) * 100).toFixed(1));
  }

  function classifyLengthBucket(length) {
    const len = Number(length || 0);
    if (!len) return 'unknown';
    if (len <= 60) return 'short';
    if (len <= 300) return 'compact';
    if (len <= 1200) return 'medium';
    if (len <= 4000) return 'long';
    return 'very-long';
  }

  function classifyGcBucket(gcContent) {
    if (typeof gcContent !== 'number' || !Number.isFinite(gcContent)) return 'unknown';
    if (gcContent < 40) return 'low';
    if (gcContent <= 60) return 'balanced';
    return 'high';
  }

  function mapHostList(part) {
    const organism = String(part.organism || '').trim();
    if (!organism || /universal/i.test(organism)) return ['E. coli', 'B. subtilis', 'V. natriegens', 'Cell-free'];
    if (/synthetic/i.test(organism)) return ['E. coli', 'Cell-free', 'Mammalian'];
    if (/t7 phage/i.test(organism)) return ['E. coli BL21(DE3)', 'Cell-free'];
    const aliased = HOST_ALIASES[normalizedText(organism)] || organism;
    return [aliased];
  }

  function inferPrimaryFunction(part) {
    const text = normalizedText(`${part.type} ${part.desc} ${part.notes} ${part.name}`);
    if (part.type === 'Promoter') {
      if (/induc|iptg|atc|arabinosa|quorum|t7/.test(text)) return 'inducible-control';
      return 'constitutive-expression';
    }
    if (part.type === 'RBS') return 'translation-tuning';
    if (part.type === 'CDS') {
      if (/gfp|rfp|yfp|cfp|mcherry|lux|reportero|fluores/i.test(text)) return 'reporting';
      return 'protein-expression';
    }
    if (part.type === 'Terminator') return 'termination-insulation';
    if (part.type === 'Origin') return 'copy-number-control';
    if (part.type === 'Resistance') return 'selection';
    if (part.type === 'Regulator') return 'regulation';
    if (part.type === 'CRISPR') return 'genome-engineering';
    return 'general';
  }

  function inferFunctionTags(part) {
    const text = normalizedText(`${part.desc} ${part.notes} ${part.name}`);
    const tags = new Set([inferPrimaryFunction(part)]);
    if (/constitutiv/.test(text)) tags.add('stable-output');
    if (/induc|iptg|atc|arabinosa|ahl|quorum/.test(text)) tags.add('dynamic-response');
    if (/toggle|repressor|represor|regul/.test(text)) tags.add('circuit-control');
    if (/gfp|rfp|yfp|cfp|mcherry|lux/.test(text)) tags.add('reporting');
    if (/selection|resist/.test(text) || part.type === 'Resistance') tags.add('selection');
    if (/copy|ori/.test(text) || part.type === 'Origin') tags.add('plasmid-maintenance');
    if (/crispr|cas9|cas12|cas13|editor/.test(text)) tags.add('genome-engineering');
    if (/bicistron|context/.test(text)) tags.add('context-buffering');
    if (/alzheimer|amyloid|amiloide|abeta|tau|mapt|cancer|oncolog|tp53|p53|egfr|cftr|fibrosis|disease|enfermedad|biomarcador/.test(text)) {
      tags.add('disease-model');
      tags.add('biomedical-target');
    }
    return Array.from(tags);
  }

  function inferCompatibilityTags(part) {
    const text = normalizedText(`${part.name} ${part.desc} ${part.notes}`);
    const tags = new Set(['standard-assembly']);
    if (part.type === 'Promoter' || part.type === 'RBS' || part.type === 'Terminator') tags.add('expression-cassette');
    if (/t7|de3/.test(text)) tags.add('de3-t7');
    if (/iptg|laci|plac|ptrc/.test(text)) tags.add('iptg-induction');
    if (/atc|tetr|ptet/.test(text)) tags.add('atc-induction');
    if (/arabin|arac|pbad/.test(text)) tags.add('arabinose-induction');
    if (/ahl|luxr|lasr|quorum/.test(text)) tags.add('quorum-sensing');
    if (/co-transform|compatible/.test(text) || /p15a|psc101/.test(text)) tags.add('co-transformation');
    if (/cell-free|pure/.test(text)) tags.add('cell-free');
    if (/bicistronic|bicistron/.test(text)) tags.add('context-buffered');
    if (/mammalian|aav/.test(text)) tags.add('mammalian-delivery');
    if (/human|alzheimer|amyloid|amiloide|tau|mapt|cancer|oncolog|tp53|p53|egfr|cftr|fibrosis/.test(text)) tags.add('mammalian-model');
    if (/biomarcador|screening|in silico|cell-free|protein predictor/.test(text)) tags.add('disease-screening');
    return Array.from(tags);
  }

  function inferRiskLevel(part) {
    const text = normalizedText(`${part.type} ${part.desc} ${part.notes}`);
    if (part.type === 'CRISPR') return /prime|base editor/.test(text) ? 'high' : 'medium';
    if (part.type === 'Resistance') return 'medium';
    if (part.type === 'Origin' && /500|alto numero|high/.test(text)) return 'medium';
    return 'low';
  }

  function inferBiosafetyLevel(part) {
    const text = normalizedText(`${part.name} ${part.desc} ${part.notes} ${part.organism}`);
    if (/toxin|virul|pathogen|lentiv|aav|hela|jurkat|human|therapeutic/.test(text)) return 'bsl-2';
    if (part.type === 'CRISPR' && /prime|base editor|cas9|cas12|cas13/.test(text)) return 'bsl-2';
    if (part.type === 'Resistance') return 'bsl-2';
    return 'bsl-1';
  }

  function inferEvidence(part) {
    const text = normalizedText(`${part.name} ${part.desc} ${part.notes}`);
    const refs = [];
    let level = 'medium';
    if (/anderson|j231/.test(text)) refs.push('Kelly et al. 2009 - Anderson promoter collection');
    if (/b0034|salis|shine-dalgarno/.test(text)) refs.push('Salis et al. 2009 - RBS biophysical model');
    if (/b0015|rrnb/.test(text)) refs.push('Chen et al. 2013 - terminator characterization');
    if (/gfp|mrfp|mcherry|cfp|yfp/.test(text)) refs.push('Shaner et al. fluorescent protein characterization');
    if (/crispr|cas9|cas12|cas13|prime editor|base editor/.test(text)) refs.push('Foundational CRISPR editing literature');
    if (/amyloid|abeta|app|alzheimer/.test(text)) refs.push('UniProt APP/P05067 and Alzheimer amyloid-beta literature');
    if (/tau|mapt/.test(text)) refs.push('UniProt MAPT/P10636 and tauopathy structural literature');
    if (/tp53|p53/.test(text)) refs.push('UniProt TP53/P04637 and cancer variant literature');
    if (/egfr/.test(text)) refs.push('UniProt EGFR/P00533 and NSCLC kinase-variant literature');
    if (/cftr|fibrosis/.test(text)) refs.push('UniProt CFTR/P13569 and cystic fibrosis folding literature');
    if (part.igem && part.igem !== 'N/A') refs.push(`iGEM Registry entry ${part.igem}`);
    if (refs.length >= 2) level = 'high';
    else if (!refs.length) level = 'low';
    return { level, score: EVIDENCE_LEVELS[level], references: refs };
  }

  function inferAvailability(part) {
    if (part.igem && part.igem !== 'N/A') return 'registry';
    if (String(part.seq || '').startsWith('(')) return 'custom';
    if (part.type === 'CRISPR' || part.type === 'Regulator') return 'curated';
    return 'common';
  }

  function inferProvenance(part, evidence) {
    const origin = [];
    if (part.igem && part.igem !== 'N/A') origin.push(`iGEM ${part.igem}`);
    if ((evidence.references || []).length) origin.push(`${evidence.references.length} referencia(s) curadas`);
    if (part.organism) origin.push(`Origen ${part.organism}`);
    if (!origin.length) origin.push('Dataset interno curado');
    return {
      sourceSummary: origin.join(' · '),
      registryId: part.igem && part.igem !== 'N/A' ? part.igem : null,
      evidenceCount: (evidence.references || []).length,
    };
  }

  function inferCostTier(part) {
    const len = Number(part.len || 0);
    if (len <= 60) return 'economy';
    if (len <= 1200) return 'standard';
    if (len <= 4000) return 'advanced';
    return 'premium';
  }

  function inferBurden(part) {
    const strength = starsToScore(part.strength);
    const len = Number(part.len || 0);
    if (part.type === 'Origin' && strength >= 5) return 'high';
    if (part.type === 'CRISPR' || len >= 4000) return 'high';
    if (strength >= 4 || len >= 1000) return 'medium';
    return 'low';
  }

  function inferDynamicProfile(part) {
    const text = normalizedText(`${part.desc} ${part.notes} ${part.name}`);
    if (/induc|iptg|atc|arabinosa|ahl|quorum/.test(text)) return 'inducible';
    if (/constitutiv/.test(text)) return 'stable';
    if (/crispr|editor/.test(text)) return 'editing';
    if (/reporter|gfp|rfp|yfp|cfp|lux/.test(text)) return 'reporting';
    return 'balanced';
  }

  function buildSearchIndex(part) {
    return normalizedText([
      part.name,
      part.desc,
      part.notes,
      part.type,
      part.category,
      part.primaryFunction,
      ...(part.functionTags || []),
      ...(part.hosts || []),
      ...(part.compatibilityTags || []),
      ...(part.experimentalRefs || []),
      part.biosafetyLevel,
      part.lengthBucket,
      part.gcBucket,
      part.provenance?.sourceSummary,
    ].join(' '));
  }

  function enrichPart(part, category) {
    const hosts = mapHostList(part);
    const evidence = inferEvidence(part);
    const sequenceLength = Number(part.len || cleanSequence(part.seq).length || 0);
    const gcContent = computeGcContent(part);
    const enriched = {
      ...part,
      category,
      hosts,
      hostCompatibility: hosts,
      primaryFunction: inferPrimaryFunction(part),
      functionTags: inferFunctionTags(part),
      compatibilityTags: inferCompatibilityTags(part),
      riskLevel: inferRiskLevel(part),
      evidenceLevel: evidence.level,
      evidenceScore: evidence.score,
      experimentalRefs: evidence.references,
      availability: inferAvailability(part),
      costTier: inferCostTier(part),
      burdenLevel: inferBurden(part),
      dynamicProfile: inferDynamicProfile(part),
      strengthScore: starsToScore(part.strength),
      sequenceLength,
      gcContent,
      gcBucket: classifyGcBucket(gcContent),
      lengthBucket: classifyLengthBucket(sequenceLength),
      biosafetyLevel: inferBiosafetyLevel(part),
      provenance: inferProvenance(part, evidence),
    };
    enriched.searchIndex = buildSearchIndex(enriched);
    return enriched;
  }

  function compareTier(actual, desired, levels) {
    if (!desired || desired === 'any' || desired === 'balanced') return true;
    return levels[actual] <= levels[desired];
  }

  function scorePartDecision(part, query = {}) {
    const searchText = normalizedText(query.searchText || '');
    const desiredFunction = normalizedText(query.function || '');
    const desiredHost = normalizedText(query.host || '');
    const desiredCompatibility = normalizedText(query.compatibility || '');
    const desiredBiosafety = normalizedText(query.biosafety || 'any');
    const desiredLengthBucket = normalizedText(query.lengthBucket || 'any');
    const desiredGcBucket = normalizedText(query.gcBucket || 'any');
    const desiredStrength = normalizedText(query.strength || 'balanced');
    const desiredDynamics = normalizedText(query.dynamics || 'balanced');
    const desiredBurden = normalizedText(query.burden || 'balanced');
    const riskMax = normalizedText(query.risk || 'high');
    const evidenceMin = normalizedText(query.evidence || 'any');
    const costMax = normalizedText(query.cost || 'any');
    const availability = normalizedText(query.availability || 'any');

    const reasons = [];
    let score = 45;
    let matched = true;

    if (searchText) {
      if (!part.searchIndex.includes(searchText)) matched = false;
      else {
        score += part.name.toLowerCase().includes(searchText) ? 18 : 10;
        reasons.push('Coincide con la consulta experimental');
      }
    }

    if (desiredFunction) {
      const fnPool = [part.primaryFunction, ...(part.functionTags || [])].map(normalizedText);
      if (!fnPool.some(tag => tag.includes(desiredFunction) || desiredFunction.includes(tag))) matched = false;
      else {
        score += 18;
        reasons.push(`Función alineada con ${query.function}`);
      }
    }

    if (desiredHost && desiredHost !== 'any') {
      const hostPool = (part.hostCompatibility || []).map(normalizedText);
      const hostMatch = hostPool.some(host => host.includes(desiredHost) || desiredHost.includes(host)) || hostPool.includes('universal');
      if (!hostMatch) matched = false;
      else {
        score += 15;
        reasons.push(`Compatible con ${query.host}`);
      }
    }

    if (desiredCompatibility) {
      const compatPool = (part.compatibilityTags || []).map(normalizedText);
      if (!compatPool.some(tag => tag.includes(desiredCompatibility) || desiredCompatibility.includes(tag))) matched = false;
      else {
        score += 12;
        reasons.push(`Compatibilidad ${query.compatibility}`);
      }
    }

    if (desiredBiosafety !== 'any') {
      const partBsl = BSL_LEVELS[part.biosafetyLevel] || 1;
      const queryBsl = BSL_LEVELS[desiredBiosafety] || 1;
      if (partBsl > queryBsl) matched = false;
      else {
        score += 8;
        reasons.push(`Bioseguridad ${part.biosafetyLevel.toUpperCase()}`);
      }
    }

    if (desiredLengthBucket !== 'any') {
      if (normalizedText(part.lengthBucket) !== desiredLengthBucket) matched = false;
      else {
        score += 8;
        reasons.push(`Longitud ${part.lengthBucket}`);
      }
    }

    if (desiredGcBucket !== 'any') {
      if (normalizedText(part.gcBucket) !== desiredGcBucket) matched = false;
      else {
        score += 7;
        reasons.push(`GC ${part.gcBucket}`);
      }
    }

    if (!compareTier(part.riskLevel, riskMax, RISK_LEVELS)) matched = false;
    else if (riskMax !== 'high') {
      score += 6;
      reasons.push(`Riesgo ${part.riskLevel}`);
    }

    if (!compareTier(part.costTier, costMax, COST_LEVELS)) matched = false;
    if (availability !== 'any' && part.availability !== availability) matched = false;
    if (evidenceMin !== 'any' && EVIDENCE_LEVELS[part.evidenceLevel] < EVIDENCE_LEVELS[evidenceMin]) matched = false;

    const strengthTargets = { low: 2, balanced: 3, medium: 3, high: 5 };
    const targetStrength = strengthTargets[desiredStrength] || 3;
    const strengthGap = Math.abs((part.strengthScore || 3) - targetStrength);
    score += Math.max(0, 10 - strengthGap * 3);
    if (strengthGap <= 1) reasons.push(`Fuerza cercana a ${query.strength || 'balanced'}`);

    if (desiredDynamics !== 'balanced') {
      if (normalizedText(part.dynamicProfile).includes(desiredDynamics)) {
        score += 10;
        reasons.push(`Dinámica ${part.dynamicProfile}`);
      } else if (desiredDynamics === 'fast' && /inducible|reporting/.test(part.dynamicProfile)) {
        score += 6;
      }
    }

    if (desiredBurden !== 'balanced') {
      if (part.burdenLevel === desiredBurden) {
        score += 8;
        reasons.push(`Carga celular ${part.burdenLevel}`);
      } else if (desiredBurden === 'low' && part.burdenLevel === 'medium') {
        score += 3;
      }
    }

    score += (part.evidenceScore || 1) * 4;
    score += part.availability === 'registry' ? 4 : part.availability === 'common' ? 3 : 1;

    if (part.primaryFunction === 'inducible-control' && desiredDynamics === 'inducible') score += 8;
    if (part.primaryFunction === 'constitutive-expression' && desiredDynamics === 'stable') score += 8;
    if (part.primaryFunction === 'reporting' && desiredFunction.includes('report')) score += 10;
    if (part.primaryFunction === 'copy-number-control' && desiredBurden === 'low' && part.burdenLevel === 'low') score += 10;

    return {
      matched,
      score: Math.max(1, Math.min(99, Math.round(score))),
      reasons: reasons.slice(0, 4),
    };
  }

  function getPartDecisionCatalog() {
    if (decisionCatalogCache) return decisionCatalogCache;
    decisionCatalogCache = (data.partsLibrary || []).flatMap(cat => (cat.parts || []).map(part => enrichPart(part, cat.category)));
    return decisionCatalogCache;
  }

  function findBestPart(catalog, predicate, query) {
    const matches = catalog
      .filter(predicate)
      .map(part => ({ part, ...scorePartDecision(part, query) }))
      .filter(entry => entry.matched)
      .sort((a, b) => b.score - a.score);
    return matches[0]?.part || null;
  }

  function recommendPartBundles(query = {}) {
    const catalog = getPartDecisionCatalog();
    const host = query.host || 'E. coli';

    const expressionBundle = {
      id: 'expression-core',
      title: 'Cassette equilibrado de expresión',
      rationale: 'Minimiza riesgo y mantiene expresión robusta para diseño inicial o validación de reporter.',
      designIntent: 'stable-expression',
      parts: [
        findBestPart(catalog, part => part.type === 'Promoter' && part.primaryFunction === 'constitutive-expression', { ...query, function: 'constitutive-expression', dynamics: 'stable' }),
        findBestPart(catalog, part => part.type === 'RBS', { ...query, function: 'translation-tuning' }),
        findBestPart(catalog, part => part.type === 'CDS' && part.functionTags.includes('reporting'), { ...query, function: 'reporting' }),
        findBestPart(catalog, part => part.type === 'Terminator', { ...query, function: 'termination-insulation' }),
        findBestPart(catalog, part => part.type === 'Origin' && part.burdenLevel !== 'high', { ...query, function: 'copy-number-control', burden: query.burden || 'low' }),
      ].filter(Boolean),
    };

    const inducibleBundle = {
      id: 'inducible-screening',
      title: 'Bundle inducible para screening',
      rationale: 'Pensado para explorar respuesta dinámica, ventanas de inducción y validación de circuito.',
      designIntent: 'inducible-response',
      parts: [
        findBestPart(catalog, part => part.type === 'Promoter' && part.primaryFunction === 'inducible-control', { ...query, function: 'inducible-control', dynamics: 'inducible' }),
        findBestPart(catalog, part => part.type === 'Regulator', { ...query, function: 'regulation', dynamics: 'inducible' }),
        findBestPart(catalog, part => part.type === 'RBS', { ...query, function: 'translation-tuning', strength: query.strength || 'medium' }),
        findBestPart(catalog, part => part.type === 'CDS' && part.functionTags.includes('reporting'), { ...query, function: 'reporting' }),
        findBestPart(catalog, part => part.type === 'Terminator', { ...query, function: 'termination-insulation' }),
      ].filter(Boolean),
    };

    const lowBurdenBundle = {
      id: 'low-burden-validation',
      title: 'Validación low-burden',
      rationale: 'Prioriza estabilidad plasmídica y baja carga celular para ensayos más largos o comparativos.',
      designIntent: 'low-burden',
      parts: [
        findBestPart(catalog, part => part.type === 'Promoter' && part.burdenLevel !== 'high', { ...query, function: 'constitutive-expression', burden: 'low', strength: 'low' }),
        findBestPart(catalog, part => part.type === 'RBS' && part.burdenLevel === 'low', { ...query, burden: 'low' }),
        findBestPart(catalog, part => part.type === 'Origin' && part.burdenLevel === 'low', { ...query, function: 'copy-number-control', burden: 'low' }),
        findBestPart(catalog, part => part.type === 'Terminator', { ...query }),
        findBestPart(catalog, part => part.type === 'Resistance', { ...query, risk: 'medium' }),
      ].filter(Boolean),
    };

    return [expressionBundle, inducibleBundle, lowBurdenBundle]
      .map(bundle => ({
        ...bundle,
        host,
        score: Math.min(99, Math.round(bundle.parts.reduce((sum, part) => sum + scorePartDecision(part, query).score, 0) / Math.max(1, bundle.parts.length))),
      }))
      .filter(bundle => bundle.parts.length >= 3)
      .sort((a, b) => b.score - a.score);
  }

  function validatePartContext(part, context = {}) {
    const errors = [];
    const warnings = [];
    const desiredHost = normalizedText(context.host || '');
    const maxBiosafety = Number(context.maxBiosafety || 0);
    const requiredCompatibility = Array.isArray(context.requiredCompatibility) ? context.requiredCompatibility.map(normalizedText).filter(Boolean) : [];
    const hostPool = (part.hostCompatibility || []).map(normalizedText);
    const compatPool = (part.compatibilityTags || []).map(normalizedText);
    const partBsl = BSL_LEVELS[part.biosafetyLevel] || 1;

    if (desiredHost && desiredHost !== 'any') {
      const hostMatch = hostPool.includes('universal') || hostPool.some(host => host.includes(desiredHost) || desiredHost.includes(host));
      if (!hostMatch) errors.push(`No compatible con host ${context.host}`);
    }

    if (maxBiosafety && partBsl > maxBiosafety) {
      errors.push(`Requiere ${part.biosafetyLevel.toUpperCase()} y el contexto está limitado a BSL-${maxBiosafety}`);
    }

    if (requiredCompatibility.length && !requiredCompatibility.some(tag => compatPool.includes(tag))) {
      warnings.push(`No declara compatibilidad explícita con ${context.requiredCompatibility.join(', ')}`);
    }

    if (context.existingHostSet && context.existingHostSet.length) {
      const sharedHost = context.existingHostSet.some(host => hostPool.includes(normalizedText(host)) || hostPool.includes('universal'));
      if (!sharedHost) warnings.push('Puede romper la coherencia de host del circuito actual');
    }

    if (context.existingCompatibilityTags && context.existingCompatibilityTags.length) {
      const sharesCompat = compatPool.some(tag => context.existingCompatibilityTags.map(normalizedText).includes(tag));
      if (!sharesCompat && compatPool.length) warnings.push('No comparte compatibilidades declaradas con el contexto actual');
    }

    return {
      ok: errors.length === 0,
      errors,
      warnings,
    };
  }

  data.getPartDecisionCatalog = getPartDecisionCatalog;
  data.findPartByName = function findPartByName(name) {
    return getPartDecisionCatalog().find(part => part.name === name) || null;
  };
  data.registerCustomPart = function registerCustomPart(part = {}) {
    const categoryName = part.category || '🧭 Targets personalizados';
    let category = (data.partsLibrary || []).find(entry => entry.category === categoryName);
    if (!category) {
      category = { category: categoryName, parts: [] };
      data.partsLibrary = data.partsLibrary || [];
      data.partsLibrary.unshift(category);
    }
    const safeName = String(part.name || 'Custom target').trim() || 'Custom target';
    const normalizedName = normalizedText(safeName);
    const customPart = {
      name: safeName,
      desc: part.desc || 'Target personalizado definido por el investigador',
      strength: part.strength || 'Custom',
      type: part.type || 'CDS',
      seq: part.seq || '(custom target; sequence pending)',
      len: Number(part.len || part.length || 0),
      igem: part.igem || 'N/A',
      organism: part.organism || 'Custom',
      notes: part.notes || 'Entrada creada desde Scientific Copilot para exploracion computacional, busqueda externa y trazabilidad de diseno.',
      ...part,
      name: safeName,
    };
    const existingIndex = category.parts.findIndex(entry => normalizedText(entry.name) === normalizedName);
    if (existingIndex >= 0) category.parts[existingIndex] = { ...category.parts[existingIndex], ...customPart };
    else category.parts.unshift(customPart);
    decisionCatalogCache = null;
    return enrichPart(customPart, categoryName);
  };
  function persistCustomOrganisms() {
    try {
      const customOrganisms = (data.organisms || [])
        .flatMap(group => (group.items || []).filter(item => item.custom).map(item => ({ ...item, category: group.category })));
      window.localStorage?.setItem(CUSTOM_ORGANISM_STORAGE_KEY, JSON.stringify(customOrganisms.slice(0, 200)));
    } catch (_) {}
  }

  function upsertCustomOrganism(organism = {}, shouldPersist = true) {
    const safeName = String(organism.name || 'Custom chassis').trim() || 'Custom chassis';
    const categoryName = organism.category || '🧭 Chassis personalizados';
    data.organisms = data.organisms || [];
    let category = data.organisms.find(entry => entry.category === categoryName);
    if (!category) {
      category = { category: categoryName, items: [] };
      data.organisms.unshift(category);
    }
    const customOrganism = {
      name: safeName,
      desc: organism.desc || 'Chassis definido por el investigador',
      bsl: Math.max(1, Number(organism.bsl || 1)),
      custom: true,
      createdAt: organism.createdAt || new Date().toISOString(),
      ...organism,
      name: safeName,
      category: categoryName,
    };
    const wanted = normalizedText(safeName);
    const existingIndex = category.items.findIndex(entry => normalizedText(entry.name) === wanted);
    if (existingIndex >= 0) category.items[existingIndex] = { ...category.items[existingIndex], ...customOrganism };
    else category.items.unshift(customOrganism);
    if (shouldPersist) persistCustomOrganisms();
    return customOrganism;
  }

  data.registerCustomOrganism = function registerCustomOrganism(organism = {}) {
    return upsertCustomOrganism(organism, true);
  };

  try {
    const storedOrganisms = JSON.parse(window.localStorage?.getItem(CUSTOM_ORGANISM_STORAGE_KEY) || '[]');
    if (Array.isArray(storedOrganisms)) storedOrganisms.forEach(organism => upsertCustomOrganism(organism, false));
  } catch (_) {}
  data.scorePartDecision = scorePartDecision;
  data.recommendPartBundles = recommendPartBundles;
  data.validatePartContext = validatePartContext;
  data.inferBurden = inferBurden;
})();
