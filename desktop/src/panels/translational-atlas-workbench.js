/**
 * SynBio Studio — Atlas Translacional Workbench (pure, testable)
 * ============================================================================
 * Contract for the Translational Atlas tab:
 *
 *   1. Four surfaces: Caso / Evidencia / Decisión / Handoff
 *   2. Every action has a unique job, a surface, and a visible effect
 *   3. Handoffs carry the current case into other Studio engines
 *   4. Living artifacts are structured work objects, not generic markdown dumps
 *
 * No DOM. No IPC. Consumed by app.js and by unit tests.
 * ============================================================================
 */
(function initTranslationalAtlasWorkbench(global) {
  'use strict';

  const SURFACES = [
    {
      id: 'caso',
      label: 'Caso',
      kicker: 'Definición',
      work: 'Cargar indicación, formular hipótesis y armar la cartera de candidatos.',
      legacyTabs: ['command'],
    },
    {
      id: 'evidencia',
      label: 'Evidencia',
      kicker: 'Base científica',
      work: 'Priorizar literatura, biomarcadores, datasets y huecos que bloquean la decisión.',
      legacyTabs: ['desk', 'cockpit', 'matrix'],
    },
    {
      id: 'decision',
      label: 'Decisión',
      kicker: 'Go / no-go',
      work: 'Cerrar gates, triage, ranking y escenarios comparables.',
      legacyTabs: ['scenarios'],
    },
    {
      id: 'handoff',
      label: 'Handoff',
      kicker: 'Entrega',
      work: 'Paquete de comité y motores del Studio con el caso ya inyectado.',
      legacyTabs: ['program', 'memo'],
    },
  ];

  const LEGACY_TAB_TO_SURFACE = SURFACES.reduce((acc, surface) => {
    acc[surface.id] = surface.id;
    (surface.legacyTabs || []).forEach((tab) => { acc[tab] = surface.id; });
    return acc;
  }, {});

  /**
   * Unique action contract.
   * kind: navigate | state | artifact | handoff | utility
   * surface: owning surface, or '*' for the global toolbar
   * job: the one piece of work this button does that no other button does
   */
  const ACTIONS = {
    tab: { id: 'tab', kind: 'navigate', surface: '*', job: 'Cambiar de superficie de trabajo del Atlas.' },
    evaluate: { id: 'evaluate', kind: 'state', surface: '*', job: 'Recalcular score, gates y veredicto del caso activo.' },
    'apply-preset': { id: 'apply-preset', kind: 'state', surface: '*', job: 'Cargar un preset clínico como caso de partida.' },
    'quick-preset': { id: 'quick-preset', kind: 'state', surface: '*', job: 'Aplicar un preset desde chip sin pasar por el selector.' },
    reset: { id: 'reset', kind: 'state', surface: '*', job: 'Restaurar el caso al preset activo sin borrar escenarios guardados.' },
    'save-scenario': { id: 'save-scenario', kind: 'state', surface: '*', job: 'Persistir el caso actual como escenario comparable.' },

    'load-atlas-entry': { id: 'load-atlas-entry', kind: 'state', surface: 'caso', job: 'Crear y guardar un caso de trabajo del catálogo, enlazado a la superficie elegida.' },
    'atlas-circuit': { id: 'atlas-circuit', kind: 'handoff', surface: 'caso', destination: 'circuit-canvas', job: 'Crear el caso y cargar su circuito conceptual único en Circuit Designer.' },
    'clear-atlas-filters': { id: 'clear-atlas-filters', kind: 'state', surface: 'caso', job: 'Limpiar búsqueda, familia y capa del catálogo.' },
    'show-all-atlas': { id: 'show-all-atlas', kind: 'state', surface: 'caso', job: 'Mostrar todos los programas del catálogo filtrado, cada uno con su circuito.' },
    'new-blank': { id: 'new-blank', kind: 'state', surface: 'caso', job: 'Abrir un lienzo vacío conservando el historial de escenarios.' },
    'add-candidate': { id: 'add-candidate', kind: 'state', surface: 'caso', job: 'Meter un target o ruta nueva en la cartera del caso.' },
    'remove-candidate': { id: 'remove-candidate', kind: 'state', surface: 'caso', job: 'Retirar un candidato de la cartera.' },
    'use-candidate': { id: 'use-candidate', kind: 'state', surface: 'caso', job: 'Promover un candidato a target principal del caso.' },
    'duplicate-current': { id: 'duplicate-current', kind: 'state', surface: 'caso', job: 'Clonar el caso vivo como escenario independiente.' },

    'queue-paper': { id: 'queue-paper', kind: 'state', surface: 'evidencia', job: 'Añadir un paper concreto a la cola de revisión.' },
    'unqueue-paper': { id: 'unqueue-paper', kind: 'state', surface: 'evidencia', job: 'Sacar un paper de la cola de revisión.' },
    'queue-top-papers': { id: 'queue-top-papers', kind: 'state', surface: 'evidencia', job: 'Cargar los tres papers locales mejor rankeados.' },
    'add-biomarker': { id: 'add-biomarker', kind: 'state', surface: 'evidencia', job: 'Añadir un biomarcador comparador al board de readouts.' },
    'remove-biomarker': { id: 'remove-biomarker', kind: 'state', surface: 'evidencia', job: 'Retirar un biomarcador comparador.' },
    'use-biomarker': { id: 'use-biomarker', kind: 'state', surface: 'evidencia', job: 'Promover un biomarcador a readout principal.' },
    'add-note': { id: 'add-note', kind: 'state', surface: 'evidencia', job: 'Anclar una nota de hallazgo al desk científico.' },
    'remove-note': { id: 'remove-note', kind: 'state', surface: 'evidencia', job: 'Retirar una nota anclada.' },

    'generate-variants': { id: 'generate-variants', kind: 'state', surface: 'decision', job: 'Crear variantes exploratorias de target, biomarker-first y data-rich.' },
    'load-scenario': { id: 'load-scenario', kind: 'state', surface: 'decision', job: 'Restaurar un escenario guardado como caso vivo.' },
    'compare-with-current': { id: 'compare-with-current', kind: 'state', surface: 'decision', job: 'Diff de un escenario guardado contra el caso vivo.' },
    'compare-latest': { id: 'compare-latest', kind: 'state', surface: 'decision', job: 'Diff del escenario más reciente contra el caso vivo.' },
    'duplicate-scenario': { id: 'duplicate-scenario', kind: 'state', surface: 'decision', job: 'Duplicar un escenario del historial.' },
    'delete-scenario': { id: 'delete-scenario', kind: 'state', surface: 'decision', job: 'Eliminar un escenario del historial.' },

    'triage-board': { id: 'triage-board', kind: 'artifact', surface: 'decision', artifact: 'triage', job: 'Abrir el tablero de triage con bloqueos, cola y gates.' },
    'evidence-gap-plan': { id: 'evidence-gap-plan', kind: 'artifact', surface: 'evidencia', artifact: 'gaps', job: 'Abrir el plan de huecos de evidencia.' },
    'cohort-analysis-plan': { id: 'cohort-analysis-plan', kind: 'artifact', surface: 'evidencia', artifact: 'cohort', job: 'Abrir el plan de análisis de cohorte.' },
    'portfolio-rank-pack': { id: 'portfolio-rank-pack', kind: 'artifact', surface: 'decision', artifact: 'ranking', job: 'Abrir el ranking vivo de cartera.' },
    'committee-agenda': { id: 'committee-agenda', kind: 'artifact', surface: 'handoff', artifact: 'committee', job: 'Abrir la agenda de comité con puntos de decisión.' },
    'decision-register': { id: 'decision-register', kind: 'artifact', surface: 'decision', artifact: 'decision', job: 'Abrir el registro auditable GO / HOLD / PIVOT / STOP.' },
    workplan: { id: 'workplan', kind: 'artifact', surface: 'handoff', artifact: 'workplan', job: 'Abrir el workplan con owners y backlog.' },
    'research-note': { id: 'research-note', kind: 'artifact', surface: 'evidencia', artifact: 'research-note', job: 'Abrir la nota de investigación del día.' },
    'biomarker-brief': { id: 'biomarker-brief', kind: 'artifact', surface: 'evidencia', artifact: 'biomarker', job: 'Abrir el brief de biomarcadores y readouts.' },
    'cohort-brief': { id: 'cohort-brief', kind: 'artifact', surface: 'evidencia', artifact: 'cohort-brief', job: 'Abrir el brief de cohorte y dataset.' },
    'review-pack': { id: 'review-pack', kind: 'artifact', surface: 'handoff', artifact: 'review', job: 'Abrir el paquete ejecutivo de revisión.' },
    'modeling-dossier': { id: 'modeling-dossier', kind: 'artifact', surface: 'handoff', artifact: 'modeling', job: 'Abrir el dossier computacional para FBA, sensibilidad y diseño.' },
    export: { id: 'export', kind: 'artifact', surface: 'handoff', artifact: 'memo', job: 'Materializar el memo ejecutivo o científico como archivo.' },
    bioscript: { id: 'bioscript', kind: 'artifact', surface: 'handoff', artifact: 'bioscript', job: 'Materializar el contexto BioScript del caso.' },
    copy: { id: 'copy', kind: 'utility', surface: 'handoff', job: 'Copiar el memo al portapapeles sin crear archivo.' },
    'export-board': { id: 'export-board', kind: 'utility', surface: '*', job: 'Exportar el tablero vivo abierto a un archivo markdown.' },
    'close-board': { id: 'close-board', kind: 'navigate', surface: '*', job: 'Cerrar el tablero vivo y volver a la superficie.' },

    evidence: { id: 'evidence', kind: 'handoff', surface: 'evidencia', destination: 'evidence-cockpit', job: 'Inyectar enfermedad/target en Evidence Cockpit.' },
    parts: { id: 'parts', kind: 'handoff', surface: 'handoff', destination: 'parts-library', job: 'Buscar partes ligadas al target, host y BSL del caso.' },
    workbench: { id: 'workbench', kind: 'handoff', surface: 'handoff', destination: 'genetic-workbench', job: 'Abrir Genetic Workbench con host, BSL y panel de candidatos.' },
    copilot: { id: 'copilot', kind: 'handoff', surface: 'evidencia', destination: 'scientific-copilot', job: 'Abrir Copilot con prompt de hipótesis, gaps y veredicto.' },
    protein: { id: 'protein', kind: 'handoff', surface: 'handoff', destination: 'protein-predictor', job: 'Enviar el target molecular a Protein Predictor.' },
    optimizer: { id: 'optimizer', kind: 'handoff', surface: 'handoff', destination: 'design-optimizer', job: 'Abrir Design Optimizer con restricciones del caso.' },
    stats: { id: 'stats', kind: 'handoff', surface: 'evidencia', destination: 'statistics-dashboard', job: 'Abrir Statistics con query, dataset y serie del caso.' },
    growth: { id: 'growth', kind: 'handoff', surface: 'handoff', destination: 'growth-predictor', job: 'Abrir Growth Predictor con host y burden del modelo.' },
    import: { id: 'import', kind: 'handoff', surface: 'evidencia', destination: 'import-wizard', job: 'Abrir Import Wizard anclado a enfermedad y readout.' },
    'plate-reader': { id: 'plate-reader', kind: 'handoff', surface: 'evidencia', destination: 'plate-reader', job: 'Abrir Plate Reader pidiendo dataset para el readout del caso.' },
    python: { id: 'python', kind: 'handoff', surface: 'handoff', destination: 'python-api', job: 'Abrir Python API con el caso como contexto de análisis.' },
    fba: { id: 'fba', kind: 'handoff', surface: 'handoff', destination: 'fba', job: 'Abrir FBA con organismo/host del caso.' },
    'risk-dashboard': { id: 'risk-dashboard', kind: 'handoff', surface: 'handoff', destination: 'qbra', job: 'Prefill QBRA con proyecto, organismo, BSL y propósito del caso.' },
    biosecurity: { id: 'biosecurity', kind: 'handoff', surface: 'handoff', destination: 'biosecurity-scanner', job: 'Escanear el BioScript del caso en Biosecurity Scanner.' },
  };

  const LABELS = {
    tab: 'Superficie',
    evaluate: 'Evaluar',
    'apply-preset': 'Cargar preset',
    'quick-preset': 'Preset',
    reset: 'Reset',
    'save-scenario': 'Guardar',
    'load-atlas-entry': 'Crear caso de trabajo',
    'atlas-circuit': 'Abrir circuito',
    'clear-atlas-filters': 'Limpiar filtros',
    'show-all-atlas': 'Mostrar todos',
    'new-blank': 'Lienzo libre',
    'add-candidate': 'Añadir target',
    'remove-candidate': 'Quitar',
    'use-candidate': 'Usar como target',
    'duplicate-current': 'Duplicar caso',
    'queue-paper': 'A cola',
    'unqueue-paper': 'Quitar',
    'queue-top-papers': 'Cargar top papers',
    'add-biomarker': 'Añadir comparador',
    'remove-biomarker': 'Quitar',
    'use-biomarker': 'Usar readout',
    'add-note': 'Anclar nota',
    'remove-note': 'Retirar nota',
    'generate-variants': 'Variantes',
    'load-scenario': 'Cargar escenario',
    'compare-with-current': 'Diff vs actual',
    'compare-latest': 'Diff reciente',
    'duplicate-scenario': 'Duplicar',
    'delete-scenario': 'Eliminar',
    'triage-board': 'Triage board',
    'evidence-gap-plan': 'Plan de huecos',
    'cohort-analysis-plan': 'Plan de cohorte',
    'portfolio-rank-pack': 'Ranking de cartera',
    'committee-agenda': 'Agenda de comité',
    'decision-register': 'Registro de decisión',
    workplan: 'Workplan',
    'research-note': 'Nota de investigación',
    'biomarker-brief': 'Biomarker brief',
    'cohort-brief': 'Cohort brief',
    'review-pack': 'Review pack',
    'modeling-dossier': 'Dossier computacional',
    export: 'Exportar memo',
    bioscript: 'Contexto BioScript',
    copy: 'Copiar memo',
    'export-board': 'Exportar tablero',
    'close-board': 'Cerrar tablero',
    evidence: 'Evidence Cockpit',
    parts: 'Parts Library',
    workbench: 'Genetic Workbench',
    copilot: 'Copilot del caso',
    protein: 'Protein Predictor',
    optimizer: 'Design Optimizer',
    stats: 'Statistics del caso',
    growth: 'Growth Predictor',
    import: 'Import Wizard',
    'plate-reader': 'Plate Reader del caso',
    python: 'Python API',
    fba: 'FBA del caso',
    'risk-dashboard': 'QBRA del caso',
    biosecurity: 'Biosecurity del caso',
  };

  const SURFACE_BODY_ACTIONS = {
    caso: [
      'load-atlas-entry', 'atlas-circuit', 'clear-atlas-filters', 'show-all-atlas', 'new-blank',
      'add-candidate', 'remove-candidate', 'use-candidate', 'duplicate-current',
    ],
    evidencia: [
      'queue-paper', 'unqueue-paper', 'queue-top-papers',
      'add-biomarker', 'remove-biomarker', 'use-biomarker',
      'add-note', 'remove-note',
      'evidence-gap-plan', 'cohort-analysis-plan', 'research-note', 'biomarker-brief', 'cohort-brief',
      'evidence', 'copilot', 'stats', 'import', 'plate-reader',
    ],
    decision: [
      'generate-variants', 'load-scenario', 'compare-with-current', 'compare-latest',
      'duplicate-scenario', 'delete-scenario',
      'triage-board', 'portfolio-rank-pack', 'decision-register',
    ],
    handoff: [
      'committee-agenda', 'review-pack', 'workplan', 'modeling-dossier',
      'export', 'copy', 'bioscript',
      'parts', 'workbench', 'protein', 'optimizer', 'growth',
      'python', 'fba', 'risk-dashboard', 'biosecurity',
    ],
  };

  const HANDOFF_TOOLS = {
    evidence: { name: 'Evidence Cockpit', kind: 'sidebar' },
    parts: { name: 'Parts Library', kind: 'sidebar' },
    workbench: { name: 'Genetic Circuit Workbench', kind: 'panel' },
    copilot: { name: 'Scientific Copilot', kind: 'panel' },
    protein: { name: 'Protein Predictor', kind: 'panel' },
    optimizer: { name: 'Design Optimizer', kind: 'panel' },
    stats: { name: 'Statistics Dashboard', kind: 'panel' },
    growth: { name: 'Growth Predictor', kind: 'panel' },
    import: { name: 'Import Wizard', kind: 'panel' },
    'plate-reader': { name: 'Plate Reader', kind: 'engine' },
    python: { name: 'Python API Engine', kind: 'engine' },
    fba: { name: 'FBA (Flux Balance)', kind: 'engine' },
    'risk-dashboard': { name: 'Risk Assessment Dashboard', kind: 'panel' },
    biosecurity: { name: 'Biosecurity Scanner', kind: 'panel' },
  };

  function normalizeSurface(tab) {
    const key = String(tab || '').trim();
    return LEGACY_TAB_TO_SURFACE[key] || 'caso';
  }

  function surfaceMeta(tab) {
    const id = normalizeSurface(tab);
    return SURFACES.find((item) => item.id === id) || SURFACES[0];
  }

  function actionContract(action) {
    return ACTIONS[String(action || '').trim()] || null;
  }

  function actionLabel(action) {
    const id = String(action || '').trim();
    return LABELS[id] || ACTIONS[id]?.job || id;
  }

  function isKnownAction(action) {
    return Boolean(ACTIONS[String(action || '').trim()]);
  }

  function actionsForSurface(surfaceId) {
    const id = normalizeSurface(surfaceId);
    return [...(SURFACE_BODY_ACTIONS[id] || [])];
  }

  function stageLabel(stageId) {
    return {
      evidence: 'Evidencia',
      model: 'Modelo',
      simulation: 'Modelado',
      compliance: 'Compliance',
      novelty: 'Diferenciación',
      checklist: 'Checklist',
    }[stageId] || stageId;
  }

  function clampScore(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(99, Math.round(n)));
  }

  function text(value, fallback = '') {
    const raw = String(value == null ? '' : value).trim();
    return raw || fallback;
  }

  function caseQuery(input = {}) {
    return [input.disease, input.target].map((part) => text(part)).filter(Boolean).join(' ');
  }

  function sortedStages(analysis = {}) {
    return Object.entries(analysis.stageScores || {})
      .map(([id, score]) => ({ id, label: stageLabel(id), score: clampScore(score) }))
      .sort((left, right) => left.score - right.score);
  }

  function stageState(score) {
    if (score >= 72) return 'estable';
    if (score >= 60) return 'requiere cierre';
    return 'bloqueo';
  }

  function decisionHint(analysis = {}) {
    const score = clampScore(analysis.score);
    const threshold = Number(analysis.threshold) || 72;
    const pending = (analysis.decisionCriteria || []).filter((item) => !item.met).length;
    if (score >= threshold && pending === 0) return 'GO';
    if ((analysis.riskFlags || []).length >= 3 || score < threshold - 18) return 'STOP';
    if (pending >= 2 || score < threshold) return 'HOLD';
    return 'PIVOT';
  }

  function buildHandoffContext(input = {}, analysis = {}, destination = '') {
    const query = caseQuery(input);
    const top = analysis.topCandidate || null;
    const dataset = analysis.datasetImpact || {};
    const nextGate = (analysis.decisionCriteria || []).find((item) => !item.met);
    const gaps = (analysis.decisionCriteria || []).filter((item) => !item.met).map((item) => item.label);
    const candidates = (analysis.candidateProfiles || []).slice(0, 5).map((item) => ({
      name: item.name,
      evidence: item.evidence,
      fit: item.fit,
      risk: item.risk,
    }));
    const prompt = [
      `Caso Atlas: ${text(input.disease, 'indicación abierta')} / ${text(input.target, 'target abierto')}.`,
      `Hipótesis: ${text(input.hypothesis, 'pendiente')}.`,
      `Veredicto ${text(analysis.band?.verdict, 'sin score')} (${clampScore(analysis.score)}/99, umbral ${analysis.threshold || 72}).`,
      `Readout: ${text(input.biomarker, 'pendiente')}. Modelo: ${text(input.model, 'pendiente')}.`,
      nextGate ? `Siguiente gate: ${nextGate.label}.` : 'Gates principales cerrados.',
      `Trabaja sobre este caso. No inventes otra indicación.`,
    ].join(' ');

    return {
      source: 'translational-atlas',
      atlasCase: true,
      destination: String(destination || ''),
      toolName: HANDOFF_TOOLS[destination]?.name || HANDOFF_TOOLS[Object.keys(HANDOFF_TOOLS).find((key) => ACTIONS[key]?.destination === destination)]?.name || '',
      disease: text(input.disease),
      target: text(input.target),
      targetName: text(input.target),
      biomarker: text(input.biomarker),
      pathway: text(input.pathway),
      intervention: text(input.intervention),
      model: text(input.model),
      hypothesis: text(input.hypothesis),
      host: text(analysis.profile?.host, text(input.model, 'host')),
      organism: text(analysis.profile?.host, text(input.model)),
      bsl: text(input.bsl, 'BSL-2'),
      biosafetyLabel: String(input.bsl || 'BSL-2').toLowerCase(),
      ethics: text(input.ethics),
      regulation: text(input.regulation),
      searchText: query,
      query,
      score: clampScore(analysis.score),
      verdict: text(analysis.band?.verdict),
      threshold: Number(analysis.threshold) || 72,
      nextGate: nextGate?.label || '',
      gaps,
      candidates,
      recommendedPartNames: candidates.map((item) => item.name).slice(0, 3),
      topCandidate: top?.name || text(input.target),
      dataset: {
        connected: Boolean(dataset.connected),
        label: dataset.connected ? (dataset.snapshot?.label || 'dataset conectado') : (dataset.effectiveLabel || 'sin dataset'),
        wellCount: Number(dataset.snapshot?.wellCount || 0),
        unit: dataset.snapshot?.unit || 'signal',
      },
      prompt,
      summary: [
        `Atlas Translacional · ${text(input.disease, 'indicación')} / ${text(input.target, 'target')}`,
        `Veredicto: ${text(analysis.band?.verdict)} (${clampScore(analysis.score)}/99)`,
        `Readout: ${text(input.biomarker, 'pendiente')} · Modelo: ${text(input.model, 'pendiente')}`,
        `Dataset: ${dataset.connected ? (dataset.snapshot?.label || 'conectado') : (dataset.effectiveLabel || 'pendiente')}`,
        `BSL ${text(input.bsl, 'BSL-2')} · ${text(input.regulation, 'investigación')}`,
        nextGate ? `Gate abierto: ${nextGate.label}` : 'Gates principales cerrados',
      ].join('\n'),
      project: `${text(input.disease, 'Atlas')} · ${text(input.target, 'caso')}`,
      purpose: /clinical|diagnostic|therapeutic/i.test(String(input.regulation || '')) ? 'medical' : 'research',
      researcher: text(input.scenarioOwners, 'PI / equipo traslacional'),
      scenarioOwners: text(input.scenarioOwners, 'PI / equipo traslacional'),
    };
  }

  function circuitToken(value, fallback = 'part') {
    const token = String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28);
    return token || fallback;
  }

  function stableCircuitHash(value = '') {
    let hash = 2166136261;
    const source = String(value || 'atlas-circuit');
    for (let index = 0; index < source.length; index += 1) {
      hash ^= source.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36).padStart(7, '0').slice(0, 7);
  }

  function deterministicConceptSequence(seed, length = 36) {
    const bases = ['A', 'C', 'G', 'T'];
    let state = parseInt(stableCircuitHash(seed), 36) >>> 0;
    let sequence = '';
    for (let index = 0; index < length; index += 1) {
      state = (Math.imul(state ^ (index + 1), 1664525) + 1013904223) >>> 0;
      sequence += bases[state % bases.length];
    }
    return sequence;
  }

  const ATLAS_ARCHITECTURES = {
    genetics: 'crispr',
    'single-cell': 'dual-reporter',
    'organoid-chip': 'secreted',
    'biomarker-first': 'readout',
    'digital-pathology': 'imaging',
    'longitudinal-omics': 'inducible',
    'ai-causal': 'toggle',
    'precision-program': 'therapy',
  };
  const ATLAS_ARCHITECTURE_KEYS = Object.values(ATLAS_ARCHITECTURES);

  function resolveAtlasArchitecture(entry, hash) {
    const mapped = ATLAS_ARCHITECTURES[String(entry.contextId || '')];
    if (mapped) return mapped;
    const index = parseInt(hash, 36) % ATLAS_ARCHITECTURE_KEYS.length;
    return ATLAS_ARCHITECTURE_KEYS[index];
  }

  function atlasPartName(prefix, ...bits) {
    const body = bits
      .map((bit) => circuitToken(bit, '').slice(0, 12))
      .filter(Boolean)
      .join('_');
    return `${prefix}${body ? `_${body}` : ''}`.slice(0, 32);
  }

  function splitAtlasTerms(value, limit = 3) {
    return Array.from(new Set(String(value || '')
      .replace(/\baxis\b/ig, '')
      .split(/\s*[\/+;,]\s*|\s+y\s+|\s+and\s+/i)
      .map((item) => item.trim())
      .filter((item) => item.length > 1 && !/^(de|del|la|el|los|las|the)$/i.test(item))))
      .slice(0, limit);
  }

  function atlasVariantKit(hashInt) {
    const kits = [
      [{ type: 'origin', prefix: 'ori', width: 86 }],
      [{ type: 'origin', prefix: 'ori', width: 86 }, { type: 'selection_marker', prefix: 'sel', width: 84 }],
      [{ type: 'insulator', prefix: 'ins', width: 80 }, { type: 'origin', prefix: 'ori', width: 86 }],
      [{ type: 'ribozyme', prefix: 'rz', width: 74 }, { type: 'origin', prefix: 'ori', width: 86 }],
      [{ type: 'enhancer', prefix: 'enh', width: 74 }, { type: 'selection_marker', prefix: 'sel', width: 84 }],
    ];
    return kits[hashInt % kits.length];
  }

  /**
   * One conceptual circuit per Atlas program. Topology follows the
   * translational layer, then cargo, readouts and accessories are taken from
   * that program's target, biomarker and id so no two catalog entries share
   * the same visible design.
   */
  function buildAtlasCircuit(entry = {}) {
    const identity = [
      entry.id,
      entry.disease,
      entry.target,
      entry.biomarker,
      entry.contextId || entry.contextLabel,
      entry.family,
    ].join('|');
    const hash = stableCircuitHash(identity);
    const hashInt = parseInt(hash, 36) >>> 0;
    const disease = circuitToken(entry.disease, 'Indication');
    const cargos = splitAtlasTerms(entry.target, 3);
    const readouts = splitAtlasTerms(entry.biomarker, 2);
    if (!cargos.length) cargos.push('Target');
    if (!readouts.length) readouts.push('Readout');
    const primaryTarget = circuitToken(cargos[0], 'Target');
    const primaryReadout = circuitToken(readouts[0], 'Readout');
    const context = circuitToken(entry.contextId || entry.contextLabel, 'Context');
    const architecture = resolveAtlasArchitecture(entry, hash);
    const kit = atlasVariantKit(hashInt);
    const circuitId = `atlas_${architecture}_${disease.slice(0, 12)}_${primaryTarget.slice(0, 12)}_${hash}`;
    const gap = 16;
    const commonProperties = {
      atlasEntryId: String(entry.id || ''),
      disease: String(entry.disease || ''),
      target: String(entry.target || ''),
      biomarker: String(entry.biomarker || ''),
      context: String(entry.contextLabel || entry.contextId || ''),
      architecture,
      designStatus: 'conceptual-prelab',
      validated: false,
    };
    const specs = [];
    const seq = (role, length) => deterministicConceptSequence(`${identity}|${role}`, length);
    const add = (type, name, _width, properties = {}) => {
      specs.push({
        type,
        name,
        properties: { sequence: properties.sequence || seq(name, 28), ...properties },
      });
      return name;
    };
    const names = {};
    cargos.forEach((cargo, index) => {
      names[`cds${index}`] = atlasPartName(index ? 'cds' : 'cds', cargo, index ? hash.slice(0, 3) : '');
    });
    readouts.forEach((readout, index) => {
      names[`rep${index}`] = atlasPartName(index ? 'rep' : 'rep', readout, index ? hash.slice(0, 3) : '');
    });
    names.program = atlasPartName('prg', entry.seedId || entry.id || hash, hash.slice(0, 4));

    if (architecture === 'crispr') {
      names.pCas = add('promoter', atlasPartName('p', primaryTarget), 88, { strength: 'high' });
      add('rbs', atlasPartName('rbs', 'cas', hash.slice(0, 4)), 58);
      names.cas = add('cds', atlasPartName('cas', primaryTarget), 110, { product: `Cas_${primaryTarget}`, sequence: `ATG${seq('cas', 90)}TAA` });
      add('terminator', atlasPartName('t', 'cas', hash.slice(0, 4)), 72);
      names.pG = add('promoter', atlasPartName('pU6', context), 88, { strength: 'medium' });
      cargos.forEach((cargo, index) => {
        names[`g${index}`] = add('sgrna', atlasPartName('g', cargo, hash.slice(0, 3)), 92, { guide: cargo });
      });
      names.rep0 = add('reporter', names.rep0, 114, { registry: primaryReadout, sequence: `ATG${seq('rep', 72)}TAA` });
      add('terminator', atlasPartName('t', 'guide', hash.slice(0, 4)), 72);
    } else if (architecture === 'dual-reporter') {
      names.pCell = add('promoter', atlasPartName('pCell', disease), 90, { strength: 'high' });
      add('rbs', atlasPartName('rbs', 'cell', hash.slice(0, 4)), 58);
      names.cell = add('reporter', atlasPartName('cell', disease), 118, { registry: 'sfGFP', sequence: `ATG${seq('cell', 72)}TAA` });
      add('terminator', atlasPartName('t', 'cell', hash.slice(0, 4)), 72);
      names.pRep = add('promoter', atlasPartName('p', primaryReadout), 90, { strength: 'medium' });
      add('rbs', atlasPartName('rbs', primaryReadout), 58);
      readouts.forEach((_, index) => {
        add('reporter', names[`rep${index}`], 114, { registry: readouts[index], sequence: `ATG${seq(`rep${index}`, 72)}TAA` });
      });
      add('terminator', atlasPartName('t', primaryReadout), 72);
    } else if (architecture === 'secreted') {
      names.pChip = add('promoter', atlasPartName('pChip', context), 90, { strength: 'medium' });
      names.op = add('operator', atlasPartName('op', disease), 78, { role: 'chip gate' });
      add('rbs', atlasPartName('rbs', hash.slice(0, 4)), 58);
      add('signal_peptide', atlasPartName('sec', primaryTarget), 86, { localization: 'secreted' });
      cargos.forEach((_, index) => {
        add('cds', names[`cds${index}`], 108, { product: cargos[index], sequence: `ATG${seq(`cds${index}`, 90)}TAA` });
      });
      add('reporter', names.rep0, 114, { registry: primaryReadout, sequence: `ATG${seq('rep', 72)}TAA` });
      add('terminator', atlasPartName('t', hash.slice(0, 4)), 72);
    } else if (architecture === 'readout') {
      names.pRep = add('promoter', atlasPartName('p', primaryReadout), 92, { strength: 'high' });
      add('rbs', atlasPartName('rbs', primaryReadout), 60);
      readouts.forEach((_, index) => {
        add('reporter', names[`rep${index}`], 118, { registry: readouts[index], sequence: `ATG${seq(`rep${index}`, 72)}TAA` });
      });
      add('terminator', atlasPartName('t', primaryReadout), 74);
    } else if (architecture === 'imaging') {
      names.pImg = add('promoter', atlasPartName('pImg', disease), 90, { strength: 'high' });
      names.enh = add('enhancer', atlasPartName('enh', primaryTarget), 76, { role: 'image contrast' });
      add('rbs', atlasPartName('rbs', hash.slice(0, 4)), 58);
      add('reporter', atlasPartName('img', primaryReadout), 120, { registry: primaryReadout, fluorescence: 'far-red', sequence: `ATG${seq('rep', 72)}TAA` });
      cargos.slice(0, 2).forEach((_, index) => {
        add('cds', names[`cds${index}`], 104, { product: cargos[index], sequence: `ATG${seq(`imgcds${index}`, 72)}TAA` });
      });
      add('terminator', atlasPartName('t', hash.slice(0, 4)), 72);
    } else if (architecture === 'inducible') {
      names.pInd = add('promoter', atlasPartName('pInd', context), 90, { strength: 'inducible', type: 'inducible' });
      names.op = add('operator', atlasPartName('op', primaryTarget), 78, { role: 'time gate' });
      add('rbs', atlasPartName('rbs', 'ind', hash.slice(0, 4)), 58);
      cargos.forEach((_, index) => {
        add('cds', names[`cds${index}`], 108, { product: cargos[index], sequence: `ATG${seq(`cds${index}`, 90)}TAA` });
      });
      add('degron', atlasPartName('deg', hash.slice(0, 4)), 72, { role: 'turnover control' });
      add('terminator', atlasPartName('t', 'ind', hash.slice(0, 4)), 72);
      names.pRep = add('promoter', atlasPartName('p', primaryReadout), 88, { strength: 'medium' });
      add('rbs', atlasPartName('rbs', primaryReadout), 58);
      add('reporter', names.rep0, 114, { registry: primaryReadout, sequence: `ATG${seq('rep', 72)}TAA` });
      add('terminator', atlasPartName('t', primaryReadout), 72);
    } else if (architecture === 'toggle') {
      names.pA = add('promoter', atlasPartName('pA', primaryTarget), 88, { strength: 'high' });
      add('rbs', atlasPartName('rbsA', hash.slice(0, 4)), 58);
      names.repA = add('cds', atlasPartName('repA', primaryTarget), 110, { product: `TetR_${primaryTarget}`, sequence: `ATG${seq('cds', 90)}TAA` });
      add('terminator', atlasPartName('tA', hash.slice(0, 4)), 72);
      names.pB = add('promoter', atlasPartName('pB', primaryReadout), 88, { strength: 'medium' });
      names.opB = add('operator', atlasPartName('opB', primaryTarget), 78, { repressor: primaryTarget });
      add('rbs', atlasPartName('rbsB', hash.slice(0, 4)), 58);
      cargos.slice(1).forEach((_, index) => {
        add('cds', names[`cds${index + 1}`], 104, { product: cargos[index + 1], sequence: `ATG${seq(`tcds${index}`, 72)}TAA` });
      });
      add('reporter', names.rep0, 114, { registry: primaryReadout, sequence: `ATG${seq('rep', 72)}TAA` });
      add('terminator', atlasPartName('tB', hash.slice(0, 4)), 72);
    } else {
      names.pRx = add('promoter', atlasPartName('pRx', context), 88, { strength: 'high' });
      add('rbs', atlasPartName('rbs', 'rx', hash.slice(0, 4)), 58);
      cargos.forEach((_, index) => {
        add('cds', names[`cds${index}`], 108, { product: cargos[index], sequence: `ATG${seq(`cds${index}`, 90)}TAA` });
      });
      add('terminator', atlasPartName('t', 'rx', hash.slice(0, 4)), 72);
      names.pSafe = add('promoter', atlasPartName('pSafe', disease), 88, { strength: 'medium' });
      add('rbs', atlasPartName('rbs', 'safe', hash.slice(0, 4)), 58);
      names.kill = add('enzyme', atlasPartName('kill', primaryTarget, hash.slice(0, 3)), 100, { product: 'containment', sequence: `ATG${seq('kill', 60)}TAA` });
      add('terminator', atlasPartName('t', 'safe', hash.slice(0, 4)), 72);
    }

    kit.forEach((item, index) => {
      add(item.type, atlasPartName(item.prefix, disease, hash.slice(index, index + 3)), item.width);
    });
    add('operator', names.program, 86, { role: `program ${entry.id}`, sequence: seq('program', 18) });
    const moduleType = ['enzyme', 'ribozyme', 'insulator', 'degron', 'sgrna', 'enhancer', 'riboswitch'][hashInt % 7];
    add('promoter', atlasPartName('pMod', primaryTarget, hash.slice(0, 3)), 84, { strength: 'low' });
    add('rbs', atlasPartName('rbsMod', hash.slice(0, 4)), 54);
    add(moduleType, atlasPartName('mod', disease, hash.slice(0, 4)), 112, { role: 'program-specific module', sequence: `ATG${seq('mod', 48)}TAA` });
    add('terminator', atlasPartName('tMod', hash.slice(0, 4)), 70);

    const parts = specs.map((spec, index) => ({
      id: index + 1,
      type: spec.type,
      name: spec.name,
      x: 40 + index * (50 + gap),
      y: 164,
      width: 50,
      height: 36,
      properties: { ...commonProperties, ...spec.properties },
      trace: { source: 'translational-atlas', atlasEntryId: String(entry.id || ''), circuitId, architecture },
    }));

    const byName = (name) => parts.find((part) => part.name === name);
    const link = (fromName, toName, type) => {
      const from = byName(fromName);
      const to = byName(toName);
      if (!from || !to) return null;
      return { type, from: from.id, to: to.id, source: 'translational-atlas' };
    };
    const extraCargoLinks = cargos.slice(1).map((_, index) => {
      const cargoName = names[`cds${index + 1}`];
      const from = names.pCas || names.pChip || names.pInd || names.pRx || names.pImg || names.pRep || names.pA;
      return cargoName && from ? link(from, cargoName, 'activation') : null;
    });
    const rawConnections = architecture === 'crispr'
      ? [
        link(names.pCas, names.cas, 'activation'),
        link(names.g0, names.cas, 'activation'),
        link(names.cas, names.rep0, 'activation'),
      ]
      : architecture === 'dual-reporter'
        ? [link(names.pCell, names.cell, 'activation'), link(names.pRep, names.rep0, 'activation')]
        : architecture === 'secreted'
          ? [link(names.pChip, names.cds0, 'activation'), link(names.op, names.pChip, 'repression'), link(names.cds0, names.rep0, 'activation')]
          : architecture === 'readout'
            ? [link(names.pRep, names.rep0, 'activation')]
            : architecture === 'imaging'
              ? [link(names.pImg, atlasPartName('img', primaryReadout), 'activation'), link(names.enh, names.pImg, 'activation')]
              : architecture === 'inducible'
                ? [link(names.pInd, names.cds0, 'activation'), link(names.op, names.pInd, 'repression'), link(names.pRep, names.rep0, 'activation')]
                : architecture === 'toggle'
                  ? [link(names.pA, names.repA, 'activation'), link(names.repA, names.pB, 'repression'), link(names.pB, names.rep0, 'activation')]
                  : [link(names.pRx, names.cds0, 'activation'), link(names.pSafe, names.kill, 'activation')];
    const connections = [...rawConnections, ...extraCargoLinks].filter(Boolean).map((connection, index) => ({ id: index + 1, ...connection }));

    return {
      id: circuitId,
      name: `Atlas · ${text(entry.disease, 'Indicación')} · ${text(cargos[0], 'Target')} · ${architecture}`,
      atlasEntryId: String(entry.id || ''),
      fingerprint: hash,
      architecture,
      signature: parts.map((part) => `${part.type}:${part.name}`).join('|'),
      status: 'conceptual-prelab',
      description: `Circuito ${architecture} de ${text(entry.disease)} con ${cargos.join(', ')} y readout ${readouts.join(', ')}.`,
      parts,
      connections,
    };
  }

  function artifactShell(kind, title, surface, input, analysis) {
    return {
      kind,
      title,
      surface,
      generatedAt: new Date().toISOString(),
      caseLabel: `${text(input.disease, 'Indicación abierta')} · ${text(input.target, 'target abierto')}`,
      verdict: text(analysis.band?.verdict, 'sin veredicto'),
      score: clampScore(analysis.score),
      threshold: Number(analysis.threshold) || 72,
      hint: decisionHint(analysis),
      columns: [],
      notes: [],
    };
  }

  function buildTriageArtifact(input, analysis) {
    const board = artifactShell('triage', 'Triage board', 'decision', input, analysis);
    const stages = sortedStages(analysis);
    board.columns = [
      {
        id: 'block',
        title: 'Bloqueos',
        items: stages.filter((item) => item.score < 60).map((item) => ({
          title: `${item.label} ${item.score}/99`,
          detail: 'Hay que cerrar esta etapa antes de escalar.',
          state: item.state || stageState(item.score),
        })),
      },
      {
        id: 'close',
        title: 'Cierres',
        items: stages.filter((item) => item.score >= 60 && item.score < 72).map((item) => ({
          title: `${item.label} ${item.score}/99`,
          detail: 'Requiere evidencia o criterio explícito.',
          state: 'requiere cierre',
        })),
      },
      {
        id: 'stable',
        title: 'Estable',
        items: stages.filter((item) => item.score >= 72).map((item) => ({
          title: `${item.label} ${item.score}/99`,
          detail: 'Sostiene la decisión actual.',
          state: 'estable',
        })),
      },
      {
        id: 'gates',
        title: 'Gates',
        items: (analysis.decisionCriteria || []).map((item) => ({
          title: item.label,
          detail: item.detail || '',
          state: item.met ? 'cerrado' : 'pendiente',
        })),
      },
    ];
    board.notes = [
      `Decisión sugerida: ${board.hint}.`,
      `Owner: ${text(input.scenarioOwners, 'PI / equipo traslacional')}.`,
      `Revisión: ${text(input.reviewDate, 'sin fecha')}.`,
    ];
    return board;
  }

  function buildGapsArtifact(input, analysis) {
    const board = artifactShell('gaps', 'Plan de huecos de evidencia', 'evidencia', input, analysis);
    const papers = (analysis.ranked || []).slice(0, 6).map((item) => ({
      title: item.entry?.title || 'Paper',
      detail: `${item.entry?.journal || 'Literatura'} · ${item.entry?.year || 's/f'} · ${item.score}/99`,
      state: 'en revisión',
    }));
    const stageGaps = sortedStages(analysis).slice(0, 3).map((item) => ({
      title: `${item.label} ${item.score}/99`,
      detail: 'Hueco de etapa que mueve el veredicto.',
      state: stageState(item.score),
    }));
    board.columns = [
      { id: 'gaps', title: 'Huecos', items: stageGaps },
      { id: 'literature', title: 'Literatura activa', items: papers },
      {
        id: 'tasks',
        title: 'Tareas de evidencia',
        items: [
          { title: 'Causalidad humana', detail: 'Genética, cohortes o estratificación clínica.', state: 'abierta' },
          { title: 'Readout usable', detail: `Separar ${text(input.biomarker, 'biomarcador')} predictivo vs farmacodinámico.`, state: 'abierta' },
          { title: 'Modelo defendible', detail: text(input.model, 'Modelo por concretar'), state: 'abierta' },
        ],
      },
    ];
    return board;
  }

  function buildCohortArtifact(input, analysis) {
    const board = artifactShell('cohort', 'Plan de análisis de cohorte', 'evidencia', input, analysis);
    const dataset = analysis.datasetImpact || {};
    board.columns = [
      {
        id: 'dataset',
        title: 'Base cuantitativa',
        items: [{
          title: dataset.connected ? (dataset.snapshot?.label || 'Dataset conectado') : 'Dataset pendiente',
          detail: dataset.connected
            ? `${dataset.snapshot?.wellCount || 0} registros · ${dataset.seriesCount || 0} series`
            : `Modo ${dataset.effectiveLabel || input.dataset || 'none'}`,
          state: dataset.connected ? 'conectado' : 'pendiente',
        }],
      },
      {
        id: 'questions',
        title: 'Preguntas',
        items: (analysis.thinkingPrompts || []).slice(0, 5).map((prompt) => ({
          title: 'Pregunta de cohorte',
          detail: prompt,
          state: 'abierta',
        })),
      },
      {
        id: 'variables',
        title: 'Variables mínimas',
        items: [
          { title: 'Identificador seudonimizado', detail: 'Trazabilidad de muestra o paciente.', state: 'requerida' },
          { title: 'Subgrupo clínico/molecular', detail: 'Estratificación que tensiona el target.', state: 'requerida' },
          { title: text(input.biomarker, 'Readout principal'), detail: 'Debe mover el gate de evidencia.', state: 'requerida' },
        ],
      },
    ];
    return board;
  }

  function buildRankingArtifact(input, analysis) {
    const board = artifactShell('ranking', 'Ranking de cartera', 'decision', input, analysis);
    const candidates = (analysis.candidateProfiles || []).map((item, index) => ({
      title: `${index + 1}. ${item.name}`,
      detail: `${item.kindLabel || 'candidato'} · evidencia ${item.evidence}/99 · ajuste ${item.fit}/99 · ${item.risk}`,
      state: analysis.topCandidate?.name === item.name ? 'líder' : 'alternativa',
    }));
    board.columns = [
      { id: 'rank', title: 'Orden actual', items: candidates.length ? candidates : [{ title: 'Sin cartera', detail: 'Añade candidatos en Caso.', state: 'vacío' }] },
      {
        id: 'rules',
        title: 'Reglas',
        items: [
          { title: 'Elevar', detail: 'Mejora evidencia, ajuste y riesgo a la vez.', state: 'regla' },
          { title: 'Mantener', detail: 'Supera umbral y no abre banderas críticas.', state: 'regla' },
          { title: 'Pivotar', detail: 'Otro candidato cierra el bloqueo principal.', state: 'regla' },
        ],
      },
    ];
    return board;
  }

  function buildCommitteeArtifact(input, analysis) {
    const board = artifactShell('committee', 'Agenda de comité', 'handoff', input, analysis);
    const pending = (analysis.decisionCriteria || []).filter((item) => !item.met);
    board.columns = [
      {
        id: 'opening',
        title: 'Lectura de apertura',
        items: [
          { title: board.verdict, detail: `${board.score}/99 · umbral ${board.threshold}`, state: 'apertura' },
          { title: text(analysis.topCandidate?.name, input.target), detail: 'Candidato líder', state: 'apertura' },
          { title: text(input.biomarker, 'Readout pendiente'), detail: 'Readout de decisión', state: 'apertura' },
        ],
      },
      {
        id: 'points',
        title: 'Puntos de decisión',
        items: (pending.length ? pending : analysis.decisionCriteria || []).map((item) => ({
          title: item.label,
          detail: item.detail || '',
          state: item.met ? 'cerrado' : 'voto',
        })),
      },
      {
        id: 'exit',
        title: 'Salida esperada',
        items: [
          { title: board.hint, detail: 'GO / HOLD / PIVOT / STOP con owner y fecha.', state: 'salida' },
          { title: 'Actualizar artefactos', detail: 'Decision register, workplan y review pack.', state: 'salida' },
        ],
      },
    ];
    return board;
  }

  function buildDecisionArtifact(input, analysis) {
    const board = artifactShell('decision', 'Registro de decisión', 'decision', input, analysis);
    board.columns = [
      {
        id: 'verdict',
        title: 'Veredicto vivo',
        items: [{
          title: board.hint,
          detail: `${board.verdict} · ${board.score}/99 vs umbral ${board.threshold}`,
          state: board.hint.toLowerCase(),
        }],
      },
      {
        id: 'criteria',
        title: 'Criterios',
        items: (analysis.decisionCriteria || []).map((item) => ({
          title: item.label,
          detail: item.detail || '',
          state: item.met ? 'cerrado' : 'pendiente',
        })),
      },
      {
        id: 'risks',
        title: 'Riesgos',
        items: (analysis.riskFlags?.length ? analysis.riskFlags : ['Sin banderas críticas']).map((flag) => ({
          title: 'Watchpoint',
          detail: flag,
          state: 'vigilancia',
        })),
      },
    ];
    board.notes = [
      `Responsable: ${text(input.scenarioOwners, 'por asignar')}.`,
      `Fecha de revisión: ${text(input.reviewDate, 'por definir')}.`,
    ];
    return board;
  }

  function buildWorkplanArtifact(input, analysis) {
    const board = artifactShell('workplan', 'Workplan del programa', 'handoff', input, analysis);
    board.columns = [
      {
        id: 'backlog',
        title: 'Backlog inmediato',
        items: (analysis.nextMoves || []).map((move) => ({
          title: move.title,
          detail: `${move.detail} (${move.score}/99)`,
          state: 'backlog',
        })),
      },
      {
        id: 'portfolio',
        title: 'Cartera',
        items: (analysis.candidateProfiles || []).slice(0, 6).map((item) => ({
          title: item.name,
          detail: `evidencia ${item.evidence}/99 · ajuste ${item.fit}/99`,
          state: item.risk || 'activo',
        })),
      },
    ];
    return board;
  }

  function buildReviewArtifact(input, analysis) {
    const board = artifactShell('review', 'Review pack', 'handoff', input, analysis);
    const pending = (analysis.decisionCriteria || []).filter((item) => !item.met);
    board.columns = [
      {
        id: 'exec',
        title: 'Resumen ejecutivo',
        items: [
          { title: board.caseLabel, detail: `${board.verdict} · ${board.score}/99`, state: 'exec' },
          { title: text(input.hypothesis, 'Hipótesis pendiente'), detail: 'Norte científico', state: 'exec' },
        ],
      },
      {
        id: 'queue',
        title: 'Cola de revisión',
        items: (pending.length ? pending : [{ label: 'Cola limpia', detail: 'Criterios principales cerrados', met: true }]).map((item) => ({
          title: item.label,
          detail: item.detail || '',
          state: item.met ? 'cerrado' : 'pendiente',
        })),
      },
    ];
    return board;
  }

  function buildGenericArtifact(kind, title, surface, input, analysis, extraItems) {
    const board = artifactShell(kind, title, surface, input, analysis);
    board.columns = [{ id: 'main', title: title, items: extraItems }];
    return board;
  }

  function buildLivingArtifact(kind, input = {}, analysis = {}) {
    const builders = {
      triage: buildTriageArtifact,
      gaps: buildGapsArtifact,
      cohort: buildCohortArtifact,
      ranking: buildRankingArtifact,
      committee: buildCommitteeArtifact,
      decision: buildDecisionArtifact,
      workplan: buildWorkplanArtifact,
      review: buildReviewArtifact,
      'research-note': (src, ana) => buildGenericArtifact('research-note', 'Nota de investigación', 'evidencia', src, ana, [
        { title: 'Pregunta', detail: `${text(src.disease)} / ${text(src.target)}`, state: 'nota' },
        { title: 'Hipótesis', detail: text(src.hypothesis, 'Pendiente'), state: 'nota' },
        ...((ana.nextMoves || []).slice(0, 4).map((move) => ({ title: move.title, detail: move.detail, state: 'hoy' }))),
      ]),
      biomarker: (src, ana) => buildGenericArtifact('biomarker', 'Biomarker brief', 'evidencia', src, ana, [
        { title: text(src.biomarker, 'Readout pendiente'), detail: 'Readout primario de decisión', state: 'primario' },
        { title: text(src.target, 'Target pendiente'), detail: 'Anclaje mecanístico', state: 'mecanismo' },
      ]),
      'cohort-brief': (src, ana) => buildGenericArtifact('cohort-brief', 'Cohort brief', 'evidencia', src, ana, [
        {
          title: ana.datasetImpact?.connected ? (ana.datasetImpact.snapshot?.label || 'Dataset conectado') : 'Sin dataset',
          detail: `Impacto modelado ${clampScore(ana.stageScores?.simulation)}/99`,
          state: ana.datasetImpact?.connected ? 'conectado' : 'pendiente',
        },
      ]),
      modeling: (src, ana) => buildGenericArtifact('modeling', 'Dossier computacional', 'handoff', src, ana, [
        { title: 'Sensibilidad', detail: `Modelado ${clampScore(ana.stageScores?.simulation)}/99`, state: 'agenda' },
        { title: 'Host', detail: text(ana.profile?.host, src.model), state: 'agenda' },
        { title: 'Candidatos', detail: (ana.candidateProfiles || []).slice(0, 3).map((item) => item.name).join(', ') || src.target, state: 'agenda' },
      ]),
      memo: (src, ana) => buildGenericArtifact('memo', 'Memo translacional', 'handoff', src, ana, [
        { title: ana.band?.verdict || 'Sin veredicto', detail: `${clampScore(ana.score)}/99 · ${text(src.disease)} / ${text(src.target)}`, state: 'memo' },
      ]),
      bioscript: (src, ana) => buildGenericArtifact('bioscript', 'Contexto BioScript', 'handoff', src, ana, [
        { title: 'Validación computacional', detail: `${text(src.disease)} · ${text(src.target)} · ${text(src.bsl, 'BSL-2')}`, state: 'scaffold' },
      ]),
    };
    const builder = builders[kind];
    if (!builder) return null;
    return builder(input, analysis);
  }

  function artifactKindForAction(action) {
    return ACTIONS[String(action || '')]?.artifact || '';
  }

  function renderLivingArtifactMarkdown(board) {
    if (!board) return '';
    const columns = (board.columns || []).map((column) => {
      const items = (column.items || []).map((item) => `- ${item.title}: ${item.detail} (${item.state})`).join('\n') || '- Sin ítems';
      return `## ${column.title}\n${items}`;
    }).join('\n\n');
    const notes = (board.notes || []).map((note) => `- ${note}`).join('\n');
    return `# ${board.title} · Atlas Translacional

## Caso
- ${board.caseLabel}
- Veredicto: ${board.verdict}
- Score: ${board.score}/99
- Umbral: ${board.threshold}
- Decisión sugerida: ${board.hint}

${columns}

${notes ? `## Notas\n${notes}\n` : ''}`.trim();
  }

  function validateContract() {
    const actions = Object.values(ACTIONS);
    const ids = actions.map((item) => item.id);
    const uniqueIds = new Set(ids);
    const jobs = actions.map((item) => item.job);
    const uniqueJobs = new Set(jobs);
    const destinations = actions.filter((item) => item.kind === 'handoff').map((item) => item.destination);
    const uniqueDestinations = new Set(destinations);
    const artifacts = actions.filter((item) => item.kind === 'artifact').map((item) => item.artifact);
    const uniqueArtifacts = new Set(artifacts);
    const seenBody = new Map();
    const duplicates = [];
    Object.entries(SURFACE_BODY_ACTIONS).forEach(([surface, list]) => {
      list.forEach((action) => {
        if (seenBody.has(action)) duplicates.push(`${action} in ${seenBody.get(action)} and ${surface}`);
        else seenBody.set(action, surface);
        const contract = ACTIONS[action];
        if (contract && contract.surface !== '*' && contract.surface !== surface) {
          duplicates.push(`${action} owned by ${contract.surface} listed on ${surface}`);
        }
      });
    });
    return {
      ok: uniqueIds.size === ids.length
        && uniqueJobs.size === jobs.length
        && uniqueDestinations.size === destinations.length
        && uniqueArtifacts.size === artifacts.length
        && duplicates.length === 0
        && seenBody.size === Array.from(seenBody.keys()).filter((id) => ACTIONS[id]).length,
      actionCount: ids.length,
      uniqueIds: uniqueIds.size,
      uniqueJobs: uniqueJobs.size,
      uniqueDestinations: uniqueDestinations.size,
      uniqueArtifacts: uniqueArtifacts.size,
      bodyActionCount: seenBody.size,
      duplicates,
      unknownBodyActions: Array.from(seenBody.keys()).filter((id) => !ACTIONS[id]),
    };
  }

  const api = {
    SURFACES,
    ACTIONS,
    LABELS,
    SURFACE_BODY_ACTIONS,
    HANDOFF_TOOLS,
    LEGACY_TAB_TO_SURFACE,
    normalizeSurface,
    surfaceMeta,
    actionContract,
    actionLabel,
    isKnownAction,
    actionsForSurface,
    buildHandoffContext,
    buildAtlasCircuit,
    buildLivingArtifact,
    artifactKindForAction,
    renderLivingArtifactMarkdown,
    validateContract,
    decisionHint,
    caseQuery,
  };

  global.SynBioTranslationalAtlasWorkbench = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
