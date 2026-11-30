/* ============================================================================
   SynBio Studio — Task Workflows Engine

   Guided, task-first workflows so researchers can work by outcome instead of
   manually opening individual tools.
   ============================================================================ */
'use strict';

window.SynBioWorkflows = (function () {
  const STORAGE_KEY = 'synbio-task-workflows-v1';
  const CONFIG_KEY = 'synbio-task-workflows-config-v1';
  const HISTORY_KEY = 'synbio-task-workflows-history-v1';
  const UI_STATE_KEY = 'synbio-task-workflows-ui-v1';
  let bridge = {};
  let progress = loadProgress();
  let workflowConfigs = loadConfigs();
  let workflowHistory = loadHistory();
  let workflowUiState = loadUiState();
  let activeNotice = null;

  const WORKFLOWS = [
    {
      id: 'biosensor',
      icon: '🧪',
      title: 'Diseñar un biosensor',
      subtitle: 'Desde el circuito sensor hasta protocolo y verificacion',
      persona: 'Investigador que quiere una ruta clara para detectar una molecula o condicion.',
      duration: '25-40 min',
      outcome: 'Terminas con un circuito base, una simulacion inicial, verificacion de bioseguridad y borrador de protocolo.',
      deliverables: ['Starter BioScript', 'Circuito ensamblado', 'Simulacion inicial', 'Chequeo de bioseguridad', 'Protocolo wet-lab'],
      tutorialId: 'project-toggle-switch',
      form: {
        title: 'Configura el biosensor',
        description: 'Define analito, chassis y salida para generar un starter adaptado.',
        fields: [
          { id: 'circuitName', label: 'Nombre del circuito', type: 'text', defaultValue: 'ArsenicBiosensor', placeholder: 'ArsenicBiosensor' },
          { id: 'targetAnalyte', label: 'Analito o condicion a detectar', type: 'text', defaultValue: 'arsenico', placeholder: 'arsenico' },
          { id: 'chassis', label: 'Chassis', type: 'select', defaultValue: 'E_coli', options: ['E_coli', 'B_subtilis', 'P_putida', 'S_cerevisiae'] },
          { id: 'reporter', label: 'Reporter', type: 'select', defaultValue: 'BBa_E0040', options: ['BBa_E0040', 'mCherry', 'LuxABCDE', 'LacZ_alpha'] },
          { id: 'sensingMode', label: 'Modo de sensado', type: 'select', defaultValue: 'transcripcional', options: ['transcripcional', 'CRISPRi', 'quorum-sensing', 'dos-componentes'] },
        ],
      },
      steps: [
        {
          id: 'template',
          title: 'Crear starter de biosensor',
          description: 'Genera un archivo base con chassis, modulo sensor y reporter listos para editar.',
          actionId: 'template-biosensor',
          actionLabel: 'Crear plantilla',
        },
        {
          id: 'parts',
          title: 'Elegir partes sensoras',
          description: 'Abre la biblioteca de partes para decidir promotor, reporter y regulador.',
          actionId: 'open-parts',
          actionLabel: 'Abrir partes',
        },
        {
          id: 'canvas',
          title: 'Montar la arquitectura',
          description: 'Pasa al canvas para visualizar el circuito y revisar el flujo regulatorio.',
          actionId: 'open-canvas',
          actionLabel: 'Abrir canvas',
        },
        {
          id: 'compile',
          title: 'Compilar y revisar salidas',
          description: 'Lanza la compilacion completa para validar semantica y generar outputs.',
          actionId: 'compile',
          actionLabel: 'Compilar ahora',
        },
        {
          id: 'simulate',
          title: 'Simular respuesta del biosensor',
          description: 'Abre la simulacion estocastica para explorar dinamica y sensibilidad.',
          actionId: 'open-simulate',
          actionLabel: 'Abrir simulacion',
        },
        {
          id: 'safety',
          title: 'Escanear bioseguridad',
          description: 'Ejecuta el escaneo de bioseguridad antes de pasar a laboratorio.',
          actionId: 'open-safety',
          actionLabel: 'Abrir bioseguridad',
        },
        {
          id: 'protocol',
          title: 'Preparar protocolo wet-lab',
          description: 'Genera el primer borrador operativo para llevar el biosensor al banco.',
          actionId: 'open-protocol',
          actionLabel: 'Abrir protocolo',
        },
      ],
    },
    {
      id: 'optimize-cds',
      icon: '🧬',
      title: 'Optimizar una CDS',
      subtitle: 'Codones, GC, restricciones y salida compilable',
      persona: 'Usuario que ya tiene una proteina o CDS y quiere dejarla lista para expresion.',
      duration: '15-25 min',
      outcome: 'Obtienes una secuencia preparada para el host objetivo, con chequeos de manufacturabilidad y exportacion.',
      deliverables: ['Plantilla de CDS', 'Optimizacion de codones', 'Chequeo GC', 'Mapa de restriccion', 'Export listo'],
      tutorialId: 'bioscript-testing',
      form: {
        title: 'Configura la optimizacion',
        description: 'Ajusta host, nombre de gen y secuencia inicial para construir la cassette.',
        fields: [
          { id: 'geneName', label: 'Nombre del gen', type: 'text', defaultValue: 'target_cds', placeholder: 'target_cds' },
          { id: 'host', label: 'Host de expresion', type: 'select', defaultValue: 'E_coli', options: ['E_coli', 'S_cerevisiae', 'B_subtilis', 'CHO'] },
          { id: 'expressionGoal', label: 'Objetivo de expresion', type: 'select', defaultValue: 'alta', options: ['alta', 'balanceada', 'soluble', 'screening'] },
          { id: 'codingSequence', label: 'Secuencia codificante inicial', type: 'textarea', defaultValue: 'ATGGCTTCTAACGAAAACCTGTATTTTCAGGGCGATGCC', placeholder: 'ATG...' },
        ],
      },
      steps: [
        {
          id: 'template',
          title: 'Cargar una CDS de partida',
          description: 'Abre una plantilla editable para pegar o adaptar tu secuencia codificante.',
          actionId: 'template-cds',
          actionLabel: 'Crear plantilla',
        },
        {
          id: 'codon',
          title: 'Elegir host y optimizar codones',
          description: 'Abre el optimizador para ajustar uso de codones al organismo destino.',
          actionId: 'open-codon',
          actionLabel: 'Abrir optimizador',
        },
        {
          id: 'gc',
          title: 'Revisar GC y estabilidad',
          description: 'Comprueba si la secuencia cae en un rango razonable de GC para sintesis y expresion.',
          actionId: 'open-gc',
          actionLabel: 'Analizar GC',
        },
        {
          id: 'restriction',
          title: 'Detectar sitios no deseados',
          description: 'Busca sitios de restriccion conflictivos antes de pasar a clonacion o ensamblaje.',
          actionId: 'open-restriction',
          actionLabel: 'Abrir mapa',
        },
        {
          id: 'compile',
          title: 'Compilar y exportar',
          description: 'Verifica que la secuencia y el contexto compilan y deja preparado el export.',
          actionId: 'compile-export',
          actionLabel: 'Compilar y exportar',
        },
      ],
    },
    {
      id: 'validate-circuit',
      icon: '✅',
      title: 'Validar un circuito',
      subtitle: 'Chequeo tecnico, pruebas, simulacion y trazabilidad',
      persona: 'Usuario que ya tiene un diseno y quiere saber si esta listo para avanzar.',
      duration: '20-35 min',
      outcome: 'Sales con un circuito compilado, probado, simulado y con soporte documental para decidir si sigues.',
      deliverables: ['Circuito base', 'Diagnosticos', 'Test suite', 'Simulacion', 'Audit trail'],
      tutorialId: 'wetlab-validation',
      form: {
        title: 'Configura la validacion',
        description: 'Delimita el circuito, host y criterio principal para orientar la revision.',
        fields: [
          { id: 'circuitName', label: 'Nombre del circuito', type: 'text', defaultValue: 'ValidationReference', placeholder: 'ValidationReference' },
          { id: 'host', label: 'Host', type: 'select', defaultValue: 'E_coli', options: ['E_coli', 'B_subtilis', 'S_cerevisiae', 'P_putida'] },
          { id: 'validationFocus', label: 'Foco de validacion', type: 'select', defaultValue: 'estabilidad', options: ['estabilidad', 'expresion', 'bioseguridad', 'fabricabilidad'] },
          { id: 'assayReadout', label: 'Readout experimental', type: 'select', defaultValue: 'fluorescencia', options: ['fluorescencia', 'OD600', 'qPCR', 'actividad enzimatica'] },
        ],
      },
      steps: [
        {
          id: 'template',
          title: 'Preparar circuito de referencia',
          description: 'Si aun no tienes uno abierto, genera un circuito ejemplo con puntos de validacion.',
          actionId: 'template-validation',
          actionLabel: 'Crear circuito',
        },
        {
          id: 'compile',
          title: 'Compilar y resolver diagnosticos',
          description: 'Ejecuta la pipeline para localizar errores, warnings y salidas biologicas.',
          actionId: 'compile',
          actionLabel: 'Compilar',
        },
        {
          id: 'debug',
          title: 'Abrir debugger biologico',
          description: 'Inspecciona reacciones, estados y puntos criticos desde el panel de simulacion.',
          actionId: 'open-debugger',
          actionLabel: 'Abrir debugger',
        },
        {
          id: 'tests',
          title: 'Ejecutar test suite',
          description: 'Lanza pruebas sobre el editor activo para capturar fallos de comportamiento.',
          actionId: 'run-tests',
          actionLabel: 'Lanzar tests',
        },
        {
          id: 'simulate',
          title: 'Simular dinamica del circuito',
          description: 'Ejecuta una simulacion inicial para observar estabilidad, respuesta y sensibilidad.',
          actionId: 'open-simulate',
          actionLabel: 'Abrir simulacion',
        },
        {
          id: 'protocol',
          title: 'Generar protocolo de validacion',
          description: 'Abre el generador de protocolo para fijar el plan experimental de cierre.',
          actionId: 'open-protocol',
          actionLabel: 'Abrir protocolo',
        },
        {
          id: 'audit',
          title: 'Registrar trazabilidad',
          description: 'Deja evidencia operativa en la capa de auditoria y gobierno del diseno.',
          actionId: 'open-audit',
          actionLabel: 'Abrir audit trail',
        },
      ],
    },
    {
      id: 'crispri',
      icon: '🧷',
      title: 'Diseñar un sistema CRISPRi',
      subtitle: 'Target, gRNA, dCas9 y validacion de represion',
      persona: 'Investigador que quiere reprimir genes sin editar permanentemente el genoma.',
      duration: '25-45 min',
      outcome: 'Obtienes un starter CRISPRi con dCas9, gRNA y ruta de validacion funcional.',
      deliverables: ['Plantilla CRISPRi', 'Target definido', 'gRNA design abierto', 'Simulacion de represion', 'Checklist de validacion'],
      tutorialId: 'project-crispri',
      form: {
        title: 'Configura CRISPRi',
        description: 'Elige target, chassis y modo de repression antes de generar el circuito.',
        fields: [
          { id: 'circuitName', label: 'Nombre del circuito', type: 'text', defaultValue: 'CRISPRiRepressor', placeholder: 'CRISPRiRepressor' },
          { id: 'targetGene', label: 'Gen objetivo', type: 'text', defaultValue: 'lacZ', placeholder: 'lacZ' },
          { id: 'chassis', label: 'Chassis', type: 'select', defaultValue: 'E_coli', options: ['E_coli', 'B_subtilis', 'S_cerevisiae'] },
          { id: 'repressionMode', label: 'Modo de repression', type: 'select', defaultValue: 'constitutiva', options: ['constitutiva', 'inducible', 'multiplex'] },
          { id: 'reporter', label: 'Reporter de seguimiento', type: 'select', defaultValue: 'BBa_E0040', options: ['BBa_E0040', 'mCherry', 'LuxABCDE'] },
        ],
      },
      steps: [
        { id: 'template', title: 'Generar starter CRISPRi', description: 'Crea una plantilla con dCas9, gRNA scaffold y target placeholders.', actionId: 'template-crispri', actionLabel: 'Crear starter' },
        { id: 'crispr', title: 'Abrir diseñador CRISPR', description: 'Abre el diseño de gRNA para afinar target y eficiencia.', actionId: 'open-crispr', actionLabel: 'Abrir diseñador' },
        { id: 'parts', title: 'Revisar partes regulatorias', description: 'Abre la biblioteca para escoger promotores, dCas9 y reporteros.', actionId: 'open-parts', actionLabel: 'Abrir partes' },
        { id: 'compile', title: 'Compilar arquitectura CRISPRi', description: 'Verifica consistencia y dependencias del sistema de repression.', actionId: 'compile', actionLabel: 'Compilar' },
        { id: 'simulate', title: 'Simular efecto de repression', description: 'Explora dinamica de knockdown antes de ensayar en laboratorio.', actionId: 'open-simulate', actionLabel: 'Abrir simulacion' },
        { id: 'protocol', title: 'Preparar validacion experimental', description: 'Genera protocolo base para medir repression y controles.', actionId: 'open-protocol', actionLabel: 'Abrir protocolo' },
      ],
    },
    {
      id: 'metabolic-engineering',
      icon: '🏭',
      title: 'Ingenieria metabolica',
      subtitle: 'Objetivo de produccion, ruta y optimizacion por FBA',
      persona: 'Equipo que quiere redirigir flujo metabolico hacia un producto de interes.',
      duration: '35-55 min',
      outcome: 'Queda definida una ruta inicial con objetivo metabolico, simulacion FBA y checklist de implementacion.',
      deliverables: ['Starter de pathway', 'Objetivo de produccion', 'Analisis FBA', 'Optimizacion inicial', 'Protocolo base'],
      tutorialId: 'project-metabolic-engineering',
      form: {
        title: 'Configura la ruta metabolica',
        description: 'Selecciona producto, chassis y fuente de carbono para orientar el diseño.',
        fields: [
          { id: 'pathwayName', label: 'Nombre de la ruta', type: 'text', defaultValue: 'LycopenePathway', placeholder: 'LycopenePathway' },
          { id: 'product', label: 'Producto objetivo', type: 'text', defaultValue: 'licopeno', placeholder: 'licopeno' },
          { id: 'chassis', label: 'Chassis', type: 'select', defaultValue: 'E_coli', options: ['E_coli', 'S_cerevisiae', 'P_putida', 'C_glutamicum'] },
          { id: 'carbonSource', label: 'Fuente de carbono', type: 'select', defaultValue: 'glucosa', options: ['glucosa', 'glicerol', 'acetato', 'lactosa'] },
          { id: 'objective', label: 'Objetivo de optimizacion', type: 'select', defaultValue: 'rendimiento', options: ['rendimiento', 'crecimiento', 'tolerancia', 'productividad'] },
        ],
      },
      steps: [
        { id: 'template', title: 'Generar starter de pathway', description: 'Crea una ruta metabolica base con pasos y enzimas a completar.', actionId: 'template-metabolic', actionLabel: 'Crear pathway' },
        { id: 'fba', title: 'Abrir FBA / Pathway Designer', description: 'Pasa al analisis de flujo para identificar cuellos de botella.', actionId: 'open-fba', actionLabel: 'Abrir FBA' },
        { id: 'parts', title: 'Elegir enzimas y regulacion', description: 'Abre la biblioteca para decidir genes, promotores y modulos de control.', actionId: 'open-parts', actionLabel: 'Abrir partes' },
        { id: 'compile', title: 'Compilar ruta y salidas', description: 'Valida la estructura y genera salidas para simulacion e intercambio.', actionId: 'compile', actionLabel: 'Compilar' },
        { id: 'optimize', title: 'Abrir optimizador de diseño', description: 'Utiliza la capa de optimizacion para proponer ajustes en el circuito/pathway.', actionId: 'open-optimizer', actionLabel: 'Abrir optimizador' },
        { id: 'protocol', title: 'Preparar protocolo experimental', description: 'Genera un borrador de implementacion y medicion del producto.', actionId: 'open-protocol', actionLabel: 'Abrir protocolo' },
      ],
    },
    {
      id: 'plasmid-construction',
      icon: '🧱',
      title: 'Construccion de plásmidos',
      subtitle: 'Backbone, ensamblaje y verificacion de arquitectura',
      persona: 'Usuario que quiere aterrizar un diseño en un vector y preparar el ensamblaje.',
      duration: '20-35 min',
      outcome: 'Obtienes un mapa plasmidico inicial con estrategia de ensamblaje y verificacion de partes.',
      deliverables: ['Starter de plasmido', 'Backbone seleccionado', 'Mapa plasmidico', 'Chequeo de ensamblaje', 'Export listo'],
      tutorialId: 'project-cell-free',
      form: {
        title: 'Configura el plasmido',
        description: 'Elige backbone, marcador y metodo de ensamblaje para generar la construccion inicial.',
        fields: [
          { id: 'plasmidName', label: 'Nombre del plasmido', type: 'text', defaultValue: 'pSynBioConstruct', placeholder: 'pSynBioConstruct' },
          { id: 'backbone', label: 'Backbone / ori', type: 'select', defaultValue: 'p15A', options: ['p15A', 'pUC_ori', 'pSC101', 'pMB1'] },
          { id: 'marker', label: 'Marcador de seleccion', type: 'select', defaultValue: 'AmpR', options: ['AmpR', 'KanR', 'CmR', 'SpecR'] },
          { id: 'assemblyMethod', label: 'Metodo de ensamblaje', type: 'select', defaultValue: 'Gibson', options: ['Gibson', 'Golden Gate', 'Restriction-Ligation'] },
          { id: 'insertGoal', label: 'Inserto principal', type: 'text', defaultValue: 'reporter cassette', placeholder: 'reporter cassette' },
        ],
      },
      steps: [
        { id: 'template', title: 'Generar plasmido base', description: 'Crea una plantilla con backbone, marcador y cassette principal.', actionId: 'template-plasmid', actionLabel: 'Crear plasmido' },
        { id: 'map', title: 'Abrir mapa plasmidico', description: 'Visualiza la arquitectura circular y revisa distribucion de partes.', actionId: 'open-plasmid-map', actionLabel: 'Abrir mapa' },
        { id: 'parts', title: 'Seleccionar componentes y partes', description: 'Abre la biblioteca para elegir origen, marcador y modulos adicionales.', actionId: 'open-parts', actionLabel: 'Abrir partes' },
        { id: 'assembly', title: 'Abrir plan de ensamblaje', description: 'Pasa al asistente de ensamblaje para definir estrategia experimental.', actionId: 'open-assembly', actionLabel: 'Abrir ensamblaje' },
        { id: 'compile', title: 'Compilar y exportar', description: 'Valida estructura y deja listo el export del plasmido.', actionId: 'compile-export', actionLabel: 'Compilar y exportar' },
      ],
    },
  ];

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (_) {}
  }

  function loadConfigs() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveConfigs() {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(workflowConfigs));
    } catch (_) {}
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 80) : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(workflowHistory.slice(0, 80)));
    } catch (_) {}
  }

  function loadUiState() {
    const defaults = { query: '', filter: 'all', sort: 'recommended' };
    try {
      const raw = localStorage.getItem(UI_STATE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? { ...defaults, ...parsed } : defaults;
    } catch (_) {
      return defaults;
    }
  }

  function saveUiState() {
    try {
      localStorage.setItem(UI_STATE_KEY, JSON.stringify(workflowUiState));
    } catch (_) {}
  }

  function updateUiState(patch) {
    workflowUiState = { ...workflowUiState, ...(patch || {}) };
    saveUiState();
  }

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function actionMatches(step, candidates) {
    const actionId = step?.actionId || '';
    return (candidates || []).some(candidate => actionId === candidate || actionId.includes(candidate));
  }

  function workflowHasAction(workflow, candidates) {
    return (workflow.steps || []).some(step => actionMatches(step, candidates));
  }

  function getStepLane(step, index = 0) {
    const actionId = step?.actionId || '';
    if (actionId.startsWith('template')) return { key: 'design', label: 'Diseno', tone: 'info' };
    if (['open-parts', 'open-canvas', 'open-codon', 'open-crispr', 'open-fba', 'open-gc', 'open-restriction', 'open-plasmid-map', 'open-assembly', 'open-optimizer'].some(item => actionId.includes(item))) {
      return { key: 'analysis', label: 'Analisis', tone: 'warn' };
    }
    if (['compile', 'simulate', 'safety', 'debugger', 'tests'].some(item => actionId.includes(item))) {
      return { key: 'validation', label: 'Validacion', tone: 'success' };
    }
    if (['protocol', 'audit', 'export'].some(item => actionId.includes(item))) {
      return { key: 'handoff', label: 'Transferencia', tone: 'neutral' };
    }
    return index < 2 ? { key: 'design', label: 'Diseno', tone: 'info' } : { key: 'analysis', label: 'Analisis', tone: 'warn' };
  }

  function estimateMinutesForStep(step) {
    const actionId = step?.actionId || '';
    if (actionId.startsWith('template')) return 4;
    if (actionId.includes('parts')) return 7;
    if (actionId.includes('canvas') || actionId.includes('plasmid-map')) return 6;
    if (actionId.includes('compile')) return 5;
    if (actionId.includes('simulate') || actionId.includes('fba')) return 10;
    if (actionId.includes('safety') || actionId.includes('tests') || actionId.includes('debugger')) return 8;
    if (actionId.includes('protocol') || actionId.includes('audit') || actionId.includes('export')) return 9;
    return 6;
  }

  function stepArtifact(step) {
    const actionId = step?.actionId || '';
    if (actionId.startsWith('template')) return 'Archivo .bio inicial';
    if (actionId.includes('parts')) return 'Lista de partes candidata';
    if (actionId.includes('canvas')) return 'Arquitectura visual';
    if (actionId.includes('compile')) return 'Diagnosticos y salidas';
    if (actionId.includes('simulate')) return 'Resultado dinamico';
    if (actionId.includes('safety')) return 'Revision BSL';
    if (actionId.includes('protocol')) return 'Handoff wet-lab';
    if (actionId.includes('tests')) return 'Suite de pruebas';
    if (actionId.includes('audit')) return 'Trazabilidad';
    if (actionId.includes('fba')) return 'Objetivo FBA';
    if (actionId.includes('restriction')) return 'Mapa de sitios';
    if (actionId.includes('assembly')) return 'Plan de ensamblaje';
    return 'Decision operativa';
  }

  function stepDependency(workflow, index) {
    if (index === 0) return 'Sin dependencia previa';
    const previous = workflow.steps[index - 1];
    return isStepDone(workflow.id, previous.id)
      ? `Desbloqueado por: ${previous.title}`
      : `Requiere antes: ${previous.title}`;
  }

  function getStepMeta(workflow, step, index) {
    return {
      lane: getStepLane(step, index),
      estimate: estimateMinutesForStep(step),
      artifact: stepArtifact(step),
      dependency: stepDependency(workflow, index),
    };
  }

  function configCompleteness(workflowId) {
    const workflow = getWorkflow(workflowId);
    const fields = workflow.form?.fields || [];
    if (!fields.length) return 100;
    const config = getWorkflowConfig(workflowId);
    const filled = fields.filter(field => String(config[field.id] || '').trim()).length;
    return Math.round((filled / fields.length) * 100);
  }

  function nextStep(workflowId) {
    const workflow = getWorkflow(workflowId);
    const index = workflow.steps.findIndex(step => !isStepDone(workflowId, step.id));
    if (index < 0) return null;
    const step = workflow.steps[index];
    return { workflow, step, index, meta: getStepMeta(workflow, step, index) };
  }

  function remainingMinutes(workflowId) {
    const workflow = getWorkflow(workflowId);
    return workflow.steps.reduce((sum, step, index) => sum + (isStepDone(workflowId, step.id) ? 0 : estimateMinutesForStep(step, index)), 0);
  }

  function getWorkflowGates(workflow) {
    const configScore = configCompleteness(workflow.id);
    const templateStep = workflow.steps.find(step => step.actionId.startsWith('template'));
    const compileStep = workflow.steps.find(step => actionMatches(step, ['compile', 'compile-export']));
    const safetyStep = workflow.steps.find(step => actionMatches(step, ['open-safety']));
    const protocolStep = workflow.steps.find(step => actionMatches(step, ['open-protocol', 'compile-export', 'open-audit']));
    return [
      { label: 'Parametros completos', detail: `${configScore}% del brief`, ok: configScore >= 90 },
      { label: 'Diseno inicial fijado', detail: templateStep ? templateStep.title : 'No requerido', ok: !templateStep || isStepDone(workflow.id, templateStep.id) },
      { label: 'Semantica validada', detail: compileStep ? compileStep.title : 'Validacion indirecta', ok: !compileStep || isStepDone(workflow.id, compileStep.id) },
      { label: 'Riesgo revisado', detail: safetyStep ? safetyStep.title : 'Sin gate dedicado', ok: !safetyStep || isStepDone(workflow.id, safetyStep.id) },
      { label: 'Handoff listo', detail: protocolStep ? protocolStep.title : 'Export operativo', ok: !protocolStep || isStepDone(workflow.id, protocolStep.id) },
    ];
  }

  function getWorkflowRisks(workflow) {
    const risks = [];
    const fields = workflow.form?.fields || [];
    const config = getWorkflowConfig(workflow.id);
    const missing = fields.filter(field => !String(config[field.id] || '').trim());
    const compileStep = workflow.steps.find(step => actionMatches(step, ['compile', 'compile-export']));
    const safetyStep = workflow.steps.find(step => actionMatches(step, ['open-safety']));
    const protocolStep = workflow.steps.find(step => actionMatches(step, ['open-protocol']));

    if (missing.length) {
      risks.push({ tone: 'warn', label: 'Brief incompleto', detail: `${missing.length} parametro${missing.length === 1 ? '' : 's'} sin cerrar` });
    }
    if (compileStep && !isStepDone(workflow.id, compileStep.id)) {
      risks.push({ tone: 'warn', label: 'Sin compilacion confirmada', detail: 'La ruta aun no tiene validacion semantica cerrada' });
    }
    if (safetyStep && !isStepDone(workflow.id, safetyStep.id)) {
      risks.push({ tone: 'high', label: 'Bioseguridad pendiente', detail: 'No avanzar a wet-lab sin revisar este gate' });
    }
    if (protocolStep && !isStepDone(workflow.id, protocolStep.id)) {
      risks.push({ tone: 'info', label: 'Handoff pendiente', detail: 'Falta convertir el resultado en protocolo operativo' });
    }
    if (!risks.length) {
      risks.push({ tone: 'ok', label: 'Ruta controlada', detail: 'No hay bloqueos obvios para el siguiente paso' });
    }
    return risks.slice(0, 4);
  }

  function readinessScore(workflowId) {
    const workflow = getWorkflow(workflowId);
    const gates = getWorkflowGates(workflow);
    const gateScore = Math.round((gates.filter(gate => gate.ok).length / gates.length) * 100);
    const riskPenalty = getWorkflowRisks(workflow).filter(risk => risk.tone === 'high' || risk.tone === 'warn').length * 7;
    return clamp(Math.round(percent(workflowId) * 0.52 + configCompleteness(workflowId) * 0.18 + gateScore * 0.30 - riskPenalty), 0, 100);
  }

  function workflowStage(workflow) {
    const next = nextStep(workflow.id);
    if (!next) return { key: 'complete', label: 'Completo', tone: 'success' };
    return next.meta.lane;
  }

  function workflowPriorityScore(workflow) {
    const riskBoost = getWorkflowRisks(workflow).reduce((sum, risk) => sum + (risk.tone === 'high' ? 26 : risk.tone === 'warn' ? 14 : 0), 0);
    const progressBoost = percent(workflow.id) > 0 ? 18 : 0;
    const nextBoost = nextStep(workflow.id) ? 12 : -40;
    return (100 - readinessScore(workflow.id)) + riskBoost + progressBoost + nextBoost;
  }

  function visibleWorkflows() {
    const query = String(workflowUiState.query || '').trim().toLowerCase();
    const filter = workflowUiState.filter || 'all';
    const sort = workflowUiState.sort || 'recommended';
    const filtered = WORKFLOWS.filter(workflow => {
      const pct = percent(workflow.id);
      const stage = workflowStage(workflow).key;
      const risks = getWorkflowRisks(workflow);
      const matchesQuery = !query || [workflow.title, workflow.subtitle, workflow.persona, workflow.outcome, ...(workflow.deliverables || [])]
        .join(' ')
        .toLowerCase()
        .includes(query);
      const matchesFilter = filter === 'all'
        || (filter === 'active' && pct > 0 && pct < 100)
        || (filter === 'blocked' && risks.some(risk => risk.tone === 'high' || risk.tone === 'warn'))
        || (filter === 'ready' && readinessScore(workflow.id) >= 70 && pct < 100)
        || (filter === 'complete' && pct === 100)
        || filter === stage;
      return matchesQuery && matchesFilter;
    });

    return filtered.sort((left, right) => {
      if (sort === 'progress') return percent(right.id) - percent(left.id) || left.title.localeCompare(right.title);
      if (sort === 'readiness') return readinessScore(right.id) - readinessScore(left.id) || left.title.localeCompare(right.title);
      if (sort === 'duration') return remainingMinutes(left.id) - remainingMinutes(right.id) || left.title.localeCompare(right.title);
      if (sort === 'title') return left.title.localeCompare(right.title);
      return workflowPriorityScore(right) - workflowPriorityScore(left) || left.title.localeCompare(right.title);
    });
  }

  function recommendedWorkflow() {
    return visibleWorkflows()[0] || WORKFLOWS.slice().sort((left, right) => workflowPriorityScore(right) - workflowPriorityScore(left))[0];
  }

  function recordWorkflowEvent(workflowId, type, label) {
    const workflow = getWorkflow(workflowId);
    workflowHistory.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      workflowId,
      workflowTitle: workflow.title,
      type,
      label,
      at: new Date().toISOString(),
    });
    workflowHistory = workflowHistory.slice(0, 80);
    saveHistory();
  }

  function recentWorkflowEvents(workflowId, limit = 5) {
    return workflowHistory.filter(event => event.workflowId === workflowId).slice(0, limit);
  }

  function setNotice(workflowId, message, tone = 'info') {
    activeNotice = { workflowId, message, tone };
  }

  function buildWorkflowReport(workflowId) {
    const workflow = getWorkflow(workflowId);
    const config = getWorkflowConfig(workflowId);
    const next = nextStep(workflowId);
    const gates = getWorkflowGates(workflow);
    const risks = getWorkflowRisks(workflow);
    const lines = [
      `# ${workflow.title}`,
      '',
      `Avance: ${completedCount(workflowId)}/${workflow.steps.length} pasos (${percent(workflowId)}%)`,
      `Preparacion: ${readinessScore(workflowId)}%`,
      `Siguiente accion: ${next ? next.step.title : 'Workflow completado'}`,
      '',
      '## Brief',
      ...(workflow.form?.fields || []).map(field => `- ${field.label}: ${config[field.id] || field.defaultValue || ''}`),
      '',
      '## Gates',
      ...gates.map(gate => `- ${gate.ok ? '[x]' : '[ ]'} ${gate.label}: ${gate.detail}`),
      '',
      '## Riesgos',
      ...risks.map(risk => `- ${risk.label}: ${risk.detail}`),
      '',
      '## Entregables',
      ...(workflow.deliverables || []).map(item => `- ${item}`),
    ];
    return lines.join('\n');
  }

  function getWorkflow(workflowId) {
    return WORKFLOWS.find(item => item.id === workflowId) || WORKFLOWS[0];
  }

  function getWorkflowProgress(workflowId) {
    return progress[workflowId] || {};
  }

  function getDefaultConfig(workflow) {
    return (workflow.form?.fields || []).reduce((acc, field) => {
      acc[field.id] = field.defaultValue || '';
      return acc;
    }, {});
  }

  function getWorkflowConfig(workflowId) {
    const workflow = getWorkflow(workflowId);
    return {
      ...getDefaultConfig(workflow),
      ...(workflowConfigs[workflowId] || {}),
    };
  }

  function saveWorkflowConfig(workflowId, values) {
    workflowConfigs[workflowId] = {
      ...getWorkflowConfig(workflowId),
      ...(values || {}),
    };
    saveConfigs();
  }

  function fieldHtml(workflowId, field, value) {
    if (field.type === 'textarea') {
      return `
        <label class="wf-form-field wf-form-field-full">
          <span>${esc(field.label)}</span>
          <textarea id="wfField-${esc(workflowId)}-${esc(field.id)}" data-wf-field="${esc(field.id)}" rows="4" placeholder="${esc(field.placeholder || '')}">${esc(value || '')}</textarea>
        </label>
      `;
    }
    if (field.type === 'select') {
      return `
        <label class="wf-form-field">
          <span>${esc(field.label)}</span>
          <select id="wfField-${esc(workflowId)}-${esc(field.id)}" data-wf-field="${esc(field.id)}">
            ${(field.options || []).map(option => `<option value="${esc(option)}"${option === value ? ' selected' : ''}>${esc(option)}</option>`).join('')}
          </select>
        </label>
      `;
    }
    return `
      <label class="wf-form-field">
        <span>${esc(field.label)}</span>
        <input id="wfField-${esc(workflowId)}-${esc(field.id)}" data-wf-field="${esc(field.id)}" type="text" value="${esc(value || '')}" placeholder="${esc(field.placeholder || '')}">
      </label>
    `;
  }

  function getRecommendedParts(workflowId, config) {
    switch (workflowId) {
      case 'biosensor':
        return [
          `Chassis sugerido: ${config.chassis}`,
          `Reporter sugerido: ${config.reporter}`,
          `Modulo sensor: ${config.sensingMode} para ${config.targetAnalyte}`,
        ];
      case 'optimize-cds':
        return [
          `Host objetivo: ${config.host}`,
          `Prioridad de expresion: ${config.expressionGoal}`,
          `Gen a optimizar: ${config.geneName}`,
        ];
      case 'validate-circuit':
        return [
          `Host de validacion: ${config.host}`,
          `Foco principal: ${config.validationFocus}`,
          `Readout: ${config.assayReadout}`,
        ];
      case 'crispri':
        return [
          `Target CRISPRi: ${config.targetGene}`,
          `Chassis: ${config.chassis}`,
          `Modo: ${config.repressionMode}`,
        ];
      case 'metabolic-engineering':
        return [
          `Producto: ${config.product}`,
          `Fuente de carbono: ${config.carbonSource}`,
          `Objetivo FBA: ${config.objective}`,
        ];
      case 'plasmid-construction':
        return [
          `Backbone: ${config.backbone}`,
          `Marcador: ${config.marker}`,
          `Ensamblaje: ${config.assemblyMethod}`,
        ];
      default:
        return [];
    }
  }

  function formMarkup(workflow) {
    if (!workflow.form?.fields?.length) return '';
    const config = getWorkflowConfig(workflow.id);
    const recommendations = getRecommendedParts(workflow.id, config);
    const configScore = configCompleteness(workflow.id);
    return `
      <div class="wf-config-panel">
        <div class="wf-config-head">
          <div>
            <h3>${esc(workflow.form.title)}</h3>
            <p>${esc(workflow.form.description)}</p>
          </div>
          <div class="wf-config-score">
            <strong>${configScore}%</strong>
            <span>brief cerrado</span>
          </div>
        </div>
        <div class="wf-form-grid">
          ${workflow.form.fields.map(field => fieldHtml(workflow.id, field, config[field.id])).join('')}
        </div>
        <div class="wf-config-actions">
          <button class="wf-secondary-btn" data-save-config="${esc(workflow.id)}">Guardar parametros</button>
          <button class="wf-primary-btn" data-generate-starter="${workflow.id}">Generar starter adaptado</button>
        </div>
        <div class="wf-recommendations">
          <strong>Filtros y recomendaciones actuales</strong>
          <ul class="wf-detail-list">${recommendations.map(item => `<li>${esc(item)}</li>`).join('')}</ul>
        </div>
      </div>
    `;
  }

  function collectWorkflowFormData(workflowId) {
    const workflow = getWorkflow(workflowId);
    return (workflow.form?.fields || []).reduce((acc, field) => {
      const el = document.getElementById(`wfField-${workflowId}-${field.id}`);
      if (!el) return acc;
      acc[field.id] = String(el.value || '').trim();
      return acc;
    }, {});
  }

  function isStepDone(workflowId, stepId) {
    return !!getWorkflowProgress(workflowId)[stepId];
  }

  function setStepDone(workflowId, stepId, done, options = {}) {
    const workflow = getWorkflow(workflowId);
    const step = workflow.steps.find(item => item.id === stepId);
    if (!progress[workflowId]) progress[workflowId] = {};
    if (done) progress[workflowId][stepId] = true;
    else delete progress[workflowId][stepId];
    saveProgress();
    if (!options.silent && step) {
      recordWorkflowEvent(workflowId, done ? 'done' : 'reopened', `${done ? 'Completado' : 'Reabierto'}: ${step.title}`);
    }
    refreshSidebar();
  }

  function markStepsThrough(workflowId, stepId) {
    const workflow = getWorkflow(workflowId);
    const index = workflow.steps.findIndex(step => step.id === stepId);
    if (index < 0) return;
    if (!progress[workflowId]) progress[workflowId] = {};
    workflow.steps.slice(0, index + 1).forEach(step => {
      progress[workflowId][step.id] = true;
    });
    saveProgress();
    recordWorkflowEvent(workflowId, 'bulk-done', `Completados pasos 1-${index + 1}`);
    refreshSidebar();
  }

  function resetWorkflow(workflowId) {
    delete progress[workflowId];
    saveProgress();
    recordWorkflowEvent(workflowId, 'reset', 'Progreso reiniciado');
    refreshSidebar();
  }

  function completedCount(workflowId) {
    const workflow = getWorkflow(workflowId);
    return workflow.steps.filter(step => isStepDone(workflowId, step.id)).length;
  }

  function percent(workflowId) {
    const workflow = getWorkflow(workflowId);
    if (!workflow.steps.length) return 0;
    return Math.round((completedCount(workflowId) / workflow.steps.length) * 100);
  }

  function totalProgress() {
    const totalSteps = WORKFLOWS.reduce((sum, workflow) => sum + workflow.steps.length, 0);
    const doneSteps = WORKFLOWS.reduce((sum, workflow) => sum + completedCount(workflow.id), 0);
    return {
      totalSteps,
      doneSteps,
      percent: totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0,
    };
  }

  function registerBridge(nextBridge) {
    bridge = nextBridge || {};
  }

  function refreshSidebar() {
    const container = document.getElementById('workflowsContent');
    if (container) renderSidebar(container);
  }

  function showWorkspaceArea() {
    const toolPanel = document.getElementById('toolPanelContainer');
    const welcomeScreen = document.getElementById('welcomeScreen');
    const editorContainer = document.getElementById('editorContainer');
    const canvasContainer = document.getElementById('circuitCanvasContainer');
    if (welcomeScreen) welcomeScreen.style.display = 'none';
    if (editorContainer) editorContainer.style.display = 'none';
    if (canvasContainer) canvasContainer.style.display = 'none';
    if (toolPanel) {
      toolPanel.style.display = 'flex';
      toolPanel.dataset.surface = 'workflow-home';
    }
    return toolPanel;
  }

  function closeHome() {
    const toolPanel = document.getElementById('toolPanelContainer');
    if (toolPanel) {
      toolPanel.style.display = 'none';
      toolPanel.innerHTML = '';
      delete toolPanel.dataset.surface;
    }
    if (window._editorHasFile) {
      document.getElementById('editorContainer').style.display = 'block';
    } else {
      document.getElementById('welcomeScreen').style.display = '';
    }
  }

  function isOpen() {
    const toolPanel = document.getElementById('toolPanelContainer');
    return !!(toolPanel && toolPanel.style.display !== 'none' && toolPanel.dataset.surface === 'workflow-home');
  }

  function workflowCardsMarkup(selectedWorkflowId) {
    const workflows = visibleWorkflows();
    if (!workflows.length) {
      return `
        <div class="wf-empty-state">
          <strong>Sin workflows para este filtro</strong>
          <span>Ajusta busqueda, etapa o estado para recuperar la cola.</span>
        </div>
      `;
    }

    const recommended = recommendedWorkflow();
    return workflows.map(workflow => {
      const done = completedCount(workflow.id);
      const pct = percent(workflow.id);
      const readiness = readinessScore(workflow.id);
      const stage = workflowStage(workflow);
      const next = nextStep(workflow.id);
      const selected = workflow.id === selectedWorkflowId ? ' active' : '';
      const isRecommended = recommended?.id === workflow.id ? ' recommended' : '';
      return `
        <button class="wf-card${selected}${isRecommended}" data-workflow-card="${esc(workflow.id)}">
          <div class="wf-card-head">
            <span class="wf-card-icon">${esc(workflow.icon)}</span>
            <div>
              <div class="wf-card-title">${esc(workflow.title)}</div>
              <div class="wf-card-subtitle">${esc(next ? next.step.title : 'Workflow completado')}</div>
            </div>
          </div>
          <div class="wf-card-next">${esc(workflow.subtitle)}</div>
          <div class="wf-card-meta">
            <span>${esc(stage.label)}</span>
            <span>${readiness}% ready</span>
            <span>${done}/${workflow.steps.length} pasos</span>
            <span>${remainingMinutes(workflow.id)} min restantes</span>
          </div>
          <div class="wf-card-bar"><span style="width:${pct}%"></span></div>
        </button>
      `;
    }).join('');
  }

  function toneClass(tone) {
    return `wf-tone-${tone || 'neutral'}`;
  }

  function noticeMarkup(workflowId) {
    if (!activeNotice || activeNotice.workflowId !== workflowId) return '';
    return `<div class="wf-detail-notice ${toneClass(activeNotice.tone)}">${esc(activeNotice.message)}</div>`;
  }

  function nextActionMarkup(workflow) {
    const next = nextStep(workflow.id);
    if (!next) {
      return `
        <div class="wf-next-action complete">
          <div>
            <span class="wf-mini-label">Estado</span>
            <strong>Workflow completado</strong>
            <p>La ruta esta cerrada y lista para compartir como handoff operativo.</p>
          </div>
          <div class="wf-next-actions">
            <button class="wf-secondary-btn" data-copy-report="${esc(workflow.id)}">Copiar reporte</button>
            <button class="wf-secondary-btn danger" data-reset-workflow="${esc(workflow.id)}">Reiniciar</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="wf-next-action">
        <div class="wf-next-main">
          <span class="wf-mini-label">Siguiente mejor accion</span>
          <strong>${esc(next.step.title)}</strong>
          <p>${esc(next.step.description)}</p>
          <div class="wf-step-meta compact">
            <span>${esc(next.meta.lane.label)}</span>
            <span>${next.meta.estimate} min</span>
            <span>${esc(next.meta.artifact)}</span>
          </div>
        </div>
        <div class="wf-next-actions">
          <button class="wf-primary-btn" id="wfRunNextBtn" data-run-next="${esc(workflow.id)}::${esc(next.step.id)}">${esc(next.step.actionLabel)}</button>
          <button class="wf-secondary-btn" data-copy-report="${esc(workflow.id)}">Copiar reporte</button>
        </div>
      </div>
    `;
  }

  function gatesMarkup(workflow) {
    return `
      <div class="wf-gate-list">
        ${getWorkflowGates(workflow).map(gate => `
          <div class="wf-gate ${gate.ok ? 'ok' : 'pending'}">
            <span>${gate.ok ? 'OK' : 'PEND'}</span>
            <div><strong>${esc(gate.label)}</strong><small>${esc(gate.detail)}</small></div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function risksMarkup(workflow) {
    return `
      <div class="wf-risk-list">
        ${getWorkflowRisks(workflow).map(risk => `
          <div class="wf-risk ${toneClass(risk.tone)}">
            <strong>${esc(risk.label)}</strong>
            <span>${esc(risk.detail)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  function deliverablesMarkup(workflow) {
    const doneRatio = percent(workflow.id) / 100;
    return `
      <div class="wf-deliverables">
        ${(workflow.deliverables || []).map((item, index) => {
          const done = index < Math.ceil(doneRatio * workflow.deliverables.length);
          return `
            <div class="wf-deliverable ${done ? 'done' : ''}">
              <span>${done ? 'OK' : index + 1}</span>
              <strong>${esc(item)}</strong>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function laneBoardMarkup(workflow) {
    const lanes = [
      { key: 'design', label: 'Diseno' },
      { key: 'analysis', label: 'Analisis' },
      { key: 'validation', label: 'Validacion' },
      { key: 'handoff', label: 'Transferencia' },
    ];
    const activeLane = workflowStage(workflow).key;
    return `
      <div class="wf-lanes">
        ${lanes.map(lane => {
          const laneSteps = workflow.steps.filter((step, index) => getStepLane(step, index).key === lane.key);
          const done = laneSteps.filter(step => isStepDone(workflow.id, step.id)).length;
          return `
            <div class="wf-lane ${activeLane === lane.key ? 'active' : ''}">
              <strong>${esc(lane.label)}</strong>
              <span>${done}/${laneSteps.length || 0}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function activityMarkup(workflow) {
    const events = recentWorkflowEvents(workflow.id, 5);
    if (!events.length) {
      return `<div class="wf-activity-empty">Sin actividad registrada todavia.</div>`;
    }
    return `
      <div class="wf-activity-list">
        ${events.map(event => `
          <div class="wf-activity-item">
            <strong>${esc(event.label)}</strong>
            <span>${esc(new Date(event.at).toLocaleString())}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  function workflowActionsMarkup(workflow) {
    return `
      <div class="wf-action-strip">
        ${workflow.tutorialId ? `<button class="wf-secondary-btn" data-open-tutorial="${esc(workflow.tutorialId)}">Tutorial relacionado</button>` : ''}
        <button class="wf-secondary-btn" data-copy-report="${esc(workflow.id)}">Copiar reporte de handoff</button>
        <button class="wf-secondary-btn danger" data-reset-workflow="${esc(workflow.id)}">Reiniciar progreso</button>
      </div>
    `;
  }

  function workflowStepsMarkup(workflow) {
    return workflow.steps.map((step, index) => {
      const done = isStepDone(workflow.id, step.id);
      const meta = getStepMeta(workflow, step, index);
      return `
        <article class="wf-step${done ? ' done' : ''}">
          <div class="wf-step-index">${index + 1}</div>
          <div class="wf-step-body">
            <div class="wf-step-top">
              <div>
                <div class="wf-step-lane ${toneClass(meta.lane.tone)}">${esc(meta.lane.label)}</div>
                <h3>${esc(step.title)}</h3>
                <p>${esc(step.description)}</p>
              </div>
              <span class="wf-step-status ${done ? 'done' : 'pending'}">${done ? 'Hecho' : 'Pendiente'}</span>
            </div>
            <div class="wf-step-meta">
              <span>${meta.estimate} min</span>
              <span>${esc(meta.artifact)}</span>
              <span>${esc(meta.dependency)}</span>
            </div>
            <div class="wf-step-actions">
              <button class="wf-primary-btn" data-run-step="${esc(workflow.id)}::${esc(step.id)}">${esc(step.actionLabel)}</button>
              <button class="wf-secondary-btn" data-toggle-step="${esc(workflow.id)}::${esc(step.id)}">${done ? 'Marcar pendiente' : 'Marcar hecho'}</button>
              <button class="wf-secondary-btn" data-mark-through-step="${esc(workflow.id)}::${esc(step.id)}">Completar hasta aqui</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function workflowDetailMarkup(workflow) {
    const pct = percent(workflow.id);
    const readiness = readinessScore(workflow.id);
    const stage = workflowStage(workflow);
    const rem = remainingMinutes(workflow.id);
    return `
      <section class="wf-detail">
        ${noticeMarkup(workflow.id)}
        <div class="wf-detail-hero">
          <div>
            <div class="wf-detail-kicker">Workflow guiado · ${esc(stage.label)}</div>
            <h2>${esc(workflow.icon)} ${esc(workflow.title)}</h2>
            <p>${esc(workflow.subtitle)}</p>
          </div>
          <div class="wf-detail-stats">
            <div><strong>${esc(workflow.duration)}</strong><span>duracion estimada</span></div>
            <div><strong>${pct}%</strong><span>avance actual</span></div>
            <div><strong>${readiness}%</strong><span>preparacion</span></div>
            <div><strong>${rem}</strong><span>min restantes</span></div>
          </div>
        </div>
        ${nextActionMarkup(workflow)}
        ${workflowActionsMarkup(workflow)}
        <div class="wf-detail-grid wf-detail-grid-three">
          <div class="wf-detail-panel">
            <h3>Contexto operativo</h3>
            <p>${esc(workflow.persona)}</p>
            <h3>Resultado esperado</h3>
            <p>${esc(workflow.outcome)}</p>
          </div>
          <div class="wf-detail-panel">
            <h3>Gates de decision</h3>
            ${gatesMarkup(workflow)}
          </div>
          <div class="wf-detail-panel">
            <h3>Riesgos activos</h3>
            ${risksMarkup(workflow)}
          </div>
        </div>
        ${formMarkup(workflow)}
        <div class="wf-ops-grid">
          <div class="wf-detail-panel">
            <h3>Entregables</h3>
            ${deliverablesMarkup(workflow)}
          </div>
          <div class="wf-detail-panel">
            <h3>Ruta por etapa</h3>
            ${laneBoardMarkup(workflow)}
          </div>
          <div class="wf-detail-panel">
            <h3>Actividad reciente</h3>
            ${activityMarkup(workflow)}
          </div>
        </div>
        <div class="wf-section-head">
          <div>
            <span class="wf-mini-label">Ejecucion</span>
            <h3>Pasos enlazados</h3>
          </div>
          <span>${completedCount(workflow.id)}/${workflow.steps.length} cerrados</span>
        </div>
        <div class="wf-steps">
          ${workflowStepsMarkup(workflow)}
        </div>
      </section>
    `;
  }

  async function copyWorkflowReport(workflowId) {
    const report = buildWorkflowReport(workflowId);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(report);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = report;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
      }
      recordWorkflowEvent(workflowId, 'report', 'Reporte copiado al portapapeles');
      setNotice(workflowId, 'Reporte de handoff copiado al portapapeles.', 'ok');
    } catch (error) {
      setNotice(workflowId, `No se pudo copiar el reporte: ${error?.message || error}`, 'warn');
    }
    openHome(workflowId);
  }

  async function runWorkflowStep(workflowId, stepId, triggerButton = null) {
    const currentWorkflow = getWorkflow(workflowId);
    const step = currentWorkflow.steps.find(item => item.id === stepId);
    if (!step) return;
    if (typeof bridge.performAction !== 'function') {
      setNotice(workflowId, 'El puente de acciones no esta disponible en esta sesion.', 'warn');
      openHome(workflowId);
      return;
    }

    if (triggerButton) triggerButton.disabled = true;
    try {
      const workflowData = getWorkflowConfig(workflowId);
      await bridge.performAction({ workflowId, stepId, actionId: step.actionId, workflowData });
      setStepDone(workflowId, stepId, true, { source: 'action' });
      setNotice(workflowId, `Paso completado: ${step.title}.`, 'ok');
    } catch (error) {
      recordWorkflowEvent(workflowId, 'failed', `Fallo en ${step.title}`);
      setNotice(workflowId, `No se pudo ejecutar "${step.title}": ${error?.message || error}`, 'warn');
    } finally {
      openHome(workflowId);
    }
  }

  function bindHomeActions(workflow) {
    document.getElementById('wfCloseBtn')?.addEventListener('click', closeHome);
    document.getElementById('wfWorkflowSearch')?.addEventListener('input', (event) => {
      updateUiState({ query: event.target.value || '' });
      openHome(workflow.id);
    });
    document.getElementById('wfSortSelect')?.addEventListener('change', (event) => {
      updateUiState({ sort: event.target.value || 'recommended' });
      openHome(workflow.id);
    });
    document.querySelectorAll('[data-wf-filter]').forEach(button => {
      button.addEventListener('click', () => {
        updateUiState({ filter: button.dataset.wfFilter || 'all' });
        openHome(workflow.id);
      });
    });
    document.querySelectorAll('[data-workflow-card]').forEach(button => {
      button.addEventListener('click', () => openHome(button.dataset.workflowCard));
    });
    document.querySelectorAll('[data-toggle-step]').forEach(button => {
      button.addEventListener('click', () => {
        const [workflowId, stepId] = button.dataset.toggleStep.split('::');
        setStepDone(workflowId, stepId, !isStepDone(workflowId, stepId));
        openHome(workflowId);
      });
    });
    document.querySelectorAll('[data-mark-through-step]').forEach(button => {
      button.addEventListener('click', () => {
        const [workflowId, stepId] = button.dataset.markThroughStep.split('::');
        markStepsThrough(workflowId, stepId);
        setNotice(workflowId, 'Se marcaron como completados todos los pasos hasta ese punto.', 'ok');
        openHome(workflowId);
      });
    });
    document.querySelectorAll('[data-save-config]').forEach(button => {
      button.addEventListener('click', () => {
        const workflowId = button.dataset.saveConfig;
        saveWorkflowConfig(workflowId, collectWorkflowFormData(workflowId));
        recordWorkflowEvent(workflowId, 'config', 'Parametros guardados');
        setNotice(workflowId, 'Parametros guardados y recomendaciones recalculadas.', 'ok');
        openHome(workflowId);
      });
    });
    document.querySelectorAll('[data-generate-starter]').forEach(button => {
      button.addEventListener('click', async () => {
        const workflowId = button.dataset.generateStarter;
        const workflowData = collectWorkflowFormData(workflowId);
        saveWorkflowConfig(workflowId, workflowData);
        const workflowDef = getWorkflow(workflowId);
        const firstStep = workflowDef.steps[0];
        if (!firstStep) return;
        await runWorkflowStep(workflowId, firstStep.id, button);
      });
    });
    document.querySelectorAll('[data-run-step]').forEach(button => {
      button.addEventListener('click', async () => {
        const [workflowId, stepId] = button.dataset.runStep.split('::');
        await runWorkflowStep(workflowId, stepId, button);
      });
    });
    document.querySelectorAll('[data-run-next]').forEach(button => {
      button.addEventListener('click', async () => {
        const [workflowId, stepId] = button.dataset.runNext.split('::');
        await runWorkflowStep(workflowId, stepId, button);
      });
    });
    document.querySelectorAll('[data-copy-report]').forEach(button => {
      button.addEventListener('click', () => copyWorkflowReport(button.dataset.copyReport));
    });
    document.querySelectorAll('[data-reset-workflow]').forEach(button => {
      button.addEventListener('click', () => {
        const workflowId = button.dataset.resetWorkflow;
        if (!window.confirm('Reiniciar el progreso de este workflow?')) return;
        resetWorkflow(workflowId);
        setNotice(workflowId, 'Progreso reiniciado. El brief guardado se mantiene.', 'ok');
        openHome(workflowId);
      });
    });
    document.querySelectorAll('[data-open-tutorial]').forEach(button => {
      button.addEventListener('click', () => {
        if (typeof bridge.openTutorial === 'function') {
          bridge.openTutorial({ tutorialId: button.dataset.openTutorial, workflowId: workflow.id });
        }
      });
    });
  }

  function workflowControlsMarkup() {
    const filters = [
      ['all', 'Todos'],
      ['active', 'Activos'],
      ['blocked', 'Con riesgo'],
      ['ready', 'Listos'],
      ['design', 'Diseno'],
      ['analysis', 'Analisis'],
      ['validation', 'Validacion'],
      ['handoff', 'Handoff'],
      ['complete', 'Completos'],
    ];
    return `
      <div class="wf-control-row">
        <label class="wf-search-wrap">
          <span>Buscar</span>
          <input id="wfWorkflowSearch" type="search" value="${esc(workflowUiState.query || '')}" placeholder="biosensor, CRISPRi, plasmido, validacion...">
        </label>
        <div class="wf-filter-group" role="group" aria-label="Filtros de workflow">
          ${filters.map(([id, label]) => `
            <button class="wf-filter-btn${workflowUiState.filter === id ? ' active' : ''}" data-wf-filter="${esc(id)}">${esc(label)}</button>
          `).join('')}
        </div>
        <label class="wf-sort-wrap">
          <span>Orden</span>
          <select id="wfSortSelect">
            ${[
              ['recommended', 'Prioridad'],
              ['readiness', 'Preparacion'],
              ['progress', 'Avance'],
              ['duration', 'Tiempo restante'],
              ['title', 'Nombre'],
            ].map(([id, label]) => `<option value="${esc(id)}"${workflowUiState.sort === id ? ' selected' : ''}>${esc(label)}</option>`).join('')}
          </select>
        </label>
      </div>
    `;
  }

  function openHome(workflowId = WORKFLOWS[0].id) {
    const toolPanel = showWorkspaceArea();
    const summary = totalProgress();
    const requestedWorkflow = getWorkflow(workflowId);
    const visible = visibleWorkflows();
    const workflow = visible.length && !visible.some(item => item.id === requestedWorkflow.id) ? visible[0] : requestedWorkflow;
    if (!toolPanel) return;
    injectStyles();
    toolPanel.innerHTML = `
      <div class="wf-shell">
        <div class="wf-header">
          <div>
            <div class="wf-kicker">Task-first workspace</div>
            <h1>Workflows guiados por tarea</h1>
            <p>Entra por lo que quieres conseguir: biosensores, CRISPRi, rutas metabolicas, optimizacion de CDS, plasmidos o validacion completa.</p>
          </div>
          <div class="wf-header-actions">
            <div class="wf-total-progress">
              <strong>${summary.percent}%</strong>
              <span>${summary.doneSteps}/${summary.totalSteps} pasos completados</span>
            </div>
            <button class="wf-close-btn" id="wfCloseBtn">Cerrar</button>
          </div>
        </div>
        ${workflowControlsMarkup()}
        <div class="wf-layout">
          <aside class="wf-card-list">
            ${workflowCardsMarkup(workflow.id)}
          </aside>
          <main class="wf-main">
            ${workflowDetailMarkup(workflow)}
          </main>
        </div>
      </div>
    `;
    bindHomeActions(workflow);
  }

  function renderSidebar(container) {
    injectStyles();
    const summary = totalProgress();
    const recommended = recommendedWorkflow();
    const recommendedNext = recommended ? nextStep(recommended.id) : null;
    container.innerHTML = `
      <div class="wf-sidebar">
        <div class="wf-sidebar-hero">
          <div class="wf-sidebar-kicker">Entrar por objetivo</div>
          <h3>Workflows de extremo a extremo</h3>
          <p>${recommended ? `Siguiente recomendado: ${esc(recommended.title)}` : 'Rutas concretas para investigadores.'}</p>
          <button class="wf-primary-btn wf-sidebar-btn" id="wfOpenHomeBtn">Abrir centro de workflows</button>
        </div>
        ${recommended ? `
          <button class="wf-sidebar-next" data-open-workflow="${esc(recommended.id)}">
            <span>Next</span>
            <strong>${esc(recommendedNext ? recommendedNext.step.title : 'Workflow completado')}</strong>
            <small>${readinessScore(recommended.id)}% preparacion · ${remainingMinutes(recommended.id)} min restantes</small>
          </button>
        ` : ''}
        <div class="wf-sidebar-summary">
          <span>${summary.doneSteps}/${summary.totalSteps} pasos completados</span>
          <strong>${summary.percent}%</strong>
        </div>
        <div class="wf-sidebar-list">
          ${WORKFLOWS.map(workflow => `
            <button class="wf-sidebar-item" data-open-workflow="${workflow.id}">
              <span class="wf-sidebar-item-icon">${esc(workflow.icon)}</span>
              <span class="wf-sidebar-item-copy">
                <strong>${esc(workflow.title)}</strong>
                <small>${workflowStage(workflow).label} · ${completedCount(workflow.id)}/${workflow.steps.length} pasos</small>
              </span>
              <span class="wf-sidebar-item-pct">${readinessScore(workflow.id)}%</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;

    container.querySelector('#wfOpenHomeBtn')?.addEventListener('click', () => openHome());
    container.querySelectorAll('[data-open-workflow]').forEach(button => {
      button.addEventListener('click', () => openHome(button.dataset.openWorkflow));
    });
  }

  function injectStyles() {
    if (document.getElementById('wfEngineStyles')) return;
    const style = document.createElement('style');
    style.id = 'wfEngineStyles';
    style.textContent = `
      .wf-sidebar { display:flex; flex-direction:column; gap:14px; }
      .wf-sidebar-hero {
        padding:16px;
        border:1px solid rgba(88,166,255,.22);
        border-radius:14px;
        background:linear-gradient(160deg, rgba(31,111,235,.18), rgba(63,185,80,.1));
      }
      .wf-sidebar-kicker, .wf-kicker, .wf-detail-kicker {
        font-size:11px;
        text-transform:uppercase;
        letter-spacing:.14em;
        color:#8b949e;
        margin-bottom:6px;
      }
      .wf-sidebar-hero h3, .wf-header h1 { margin:0 0 8px; color:#f0f6fc; }
      .wf-sidebar-hero p, .wf-header p, .wf-detail-panel p { margin:0; color:#c9d1d9; line-height:1.5; }
      .wf-sidebar-summary {
        display:flex;
        justify-content:space-between;
        align-items:center;
        padding:10px 12px;
        border-radius:12px;
        background:#111827;
        border:1px solid #263042;
        color:#c9d1d9;
      }
      .wf-sidebar-list { display:flex; flex-direction:column; gap:10px; }
      .wf-sidebar-item {
        display:flex;
        align-items:center;
        gap:10px;
        width:100%;
        border:none;
        cursor:pointer;
        text-align:left;
        padding:12px;
        border-radius:12px;
        background:#161b22;
        color:#e6edf3;
      }
      .wf-sidebar-item:hover, .wf-card:hover, .wf-primary-btn:hover, .wf-secondary-btn:hover, .wf-close-btn:hover {
        filter:brightness(1.05);
      }
      .wf-sidebar-item-icon { font-size:18px; }
      .wf-sidebar-item-copy { display:flex; flex-direction:column; gap:2px; flex:1; }
      .wf-sidebar-item-copy small, .wf-sidebar-item-pct { color:#8b949e; }
      .wf-sidebar-next {
        display:flex;
        flex-direction:column;
        gap:4px;
        width:100%;
        border:1px solid rgba(245,158,11,.28);
        border-radius:12px;
        background:#16130b;
        color:#e6edf3;
        text-align:left;
        padding:12px;
        cursor:pointer;
      }
      .wf-sidebar-next span { color:#f59e0b; font-size:11px; text-transform:uppercase; letter-spacing:.12em; }
      .wf-sidebar-next small { color:#c9d1d9; }
      .wf-shell {
        display:flex;
        flex-direction:column;
        gap:18px;
        width:100%;
        height:100%;
        padding:22px;
        color:#e6edf3;
        background:#0d1117;
        overflow:auto;
        min-width:0;
        min-height:0;
        scrollbar-gutter:stable;
      }
      .wf-header {
        display:flex;
        justify-content:space-between;
        align-items:flex-start;
        gap:16px;
        padding:20px;
        border-radius:20px;
        border:1px solid #223149;
        background:linear-gradient(160deg, rgba(17,24,39,.96), rgba(13,17,23,.96));
      }
      .wf-header-actions { display:flex; align-items:center; gap:12px; }
      .wf-total-progress {
        display:flex;
        flex-direction:column;
        align-items:flex-end;
        padding:10px 12px;
        border-radius:14px;
        background:#111827;
        border:1px solid #293548;
      }
      .wf-total-progress strong { font-size:20px; color:#58a6ff; }
      .wf-total-progress span { color:#8b949e; font-size:12px; }
      .wf-close-btn, .wf-primary-btn, .wf-secondary-btn {
        border:none;
        border-radius:8px;
        padding:10px 14px;
        cursor:pointer;
        font-weight:600;
      }
      .wf-close-btn { background:#21262d; color:#f0f6fc; }
      .wf-primary-btn { background:#238636; color:#f0f6fc; }
      .wf-secondary-btn { background:#1f2937; color:#d0d7de; }
      .wf-secondary-btn.danger { color:#fecaca; background:#2a1214; border:1px solid rgba(248,81,73,.25); }
      .wf-sidebar-btn { width:100%; margin-top:12px; }
      .wf-control-row {
        display:grid;
        grid-template-columns:minmax(220px, 1fr) minmax(320px, 2fr) minmax(170px, auto);
        gap:12px;
        align-items:end;
        padding:12px;
        border:1px solid #223149;
        border-radius:14px;
        background:#111827;
      }
      .wf-search-wrap, .wf-sort-wrap { display:flex; flex-direction:column; gap:6px; color:#8b949e; font-size:12px; }
      .wf-search-wrap input, .wf-sort-wrap select {
        width:100%;
        border:1px solid #2d3a4f;
        border-radius:8px;
        background:#0d1117;
        color:#f0f6fc;
        padding:10px 12px;
        font:inherit;
      }
      .wf-filter-group { display:flex; flex-wrap:wrap; gap:8px; }
      .wf-filter-btn {
        border:1px solid #2d3a4f;
        border-radius:999px;
        background:#0d1117;
        color:#c9d1d9;
        padding:8px 10px;
        cursor:pointer;
        font-size:12px;
      }
      .wf-filter-btn.active { border-color:#3fb950; background:#12251a; color:#d8ffe2; }
      .wf-layout {
        display:grid;
        grid-template-columns:minmax(280px, 340px) minmax(0, 1fr);
        gap:18px;
        min-height:0;
        align-items:start;
      }
      .wf-card-list {
        display:flex;
        flex-direction:column;
        gap:12px;
        min-height:0;
        max-height:calc(100vh - 230px);
        overflow:auto;
        padding-right:4px;
        scrollbar-gutter:stable;
      }
      .wf-card {
        width:100%;
        text-align:left;
        border:1px solid #223149;
        border-radius:12px;
        padding:16px;
        background:#111827;
        color:#e6edf3;
        cursor:pointer;
      }
      .wf-card.active { border-color:#58a6ff; box-shadow:0 0 0 1px rgba(88,166,255,.25); }
      .wf-card.recommended { border-color:rgba(245,158,11,.45); }
      .wf-card-head { display:flex; gap:12px; align-items:flex-start; }
      .wf-card-icon { font-size:22px; }
      .wf-card-title { font-weight:700; margin-bottom:4px; }
      .wf-card-subtitle { font-size:13px; color:#8b949e; line-height:1.45; }
      .wf-card-next { margin-top:10px; color:#c9d1d9; font-size:12px; line-height:1.45; }
      .wf-card-meta {
        display:flex;
        gap:8px;
        flex-wrap:wrap;
        margin-top:12px;
        font-size:12px;
        color:#9fb3c8;
      }
      .wf-card-meta span {
        padding:4px 8px;
        border-radius:999px;
        background:#0d1117;
        border:1px solid #253244;
      }
      .wf-card-bar {
        margin-top:12px;
        height:7px;
        border-radius:999px;
        background:#1f2937;
        overflow:hidden;
      }
      .wf-card-bar span { display:block; height:100%; border-radius:999px; background:linear-gradient(90deg, #58a6ff, #3fb950); }
      .wf-main {
        min-width:0;
        min-height:0;
      }
      .wf-detail {
        display:flex;
        flex-direction:column;
        gap:16px;
        border:1px solid #223149;
        border-radius:14px;
        padding:18px;
        background:#111827;
        min-width:0;
        overflow:hidden;
      }
      .wf-detail-hero {
        display:flex;
        justify-content:space-between;
        gap:16px;
        padding-bottom:14px;
        border-bottom:1px solid #223149;
      }
      .wf-detail-hero h2 { margin:0 0 6px; }
      .wf-detail-stats {
        display:grid;
        grid-template-columns:repeat(4, minmax(100px, 1fr));
        gap:10px;
      }
      .wf-detail-stats div {
        display:flex;
        flex-direction:column;
        gap:6px;
        padding:10px 12px;
        border-radius:14px;
        background:#0d1117;
        border:1px solid #253244;
      }
      .wf-detail-stats strong { color:#58a6ff; font-size:18px; }
      .wf-detail-stats span { color:#8b949e; font-size:12px; }
      .wf-detail-grid {
        display:grid;
        grid-template-columns:repeat(2, minmax(0, 1fr));
        gap:14px;
      }
      .wf-detail-grid-three { grid-template-columns:1.15fr 1fr 1fr; }
      .wf-detail-panel {
        padding:14px;
        border-radius:12px;
        background:#0d1117;
        border:1px solid #253244;
        min-width:0;
      }
      .wf-detail-notice {
        padding:10px 12px;
        border-radius:8px;
        border:1px solid #253244;
        background:#0d1117;
        color:#d0d7de;
      }
      .wf-next-action {
        display:flex;
        justify-content:space-between;
        gap:14px;
        padding:14px;
        border-radius:12px;
        border:1px solid rgba(63,185,80,.3);
        background:#0f1f16;
      }
      .wf-next-action.complete { border-color:rgba(88,166,255,.35); background:#0f1a2a; }
      .wf-next-main { min-width:0; }
      .wf-next-main strong, .wf-next-action strong { display:block; font-size:17px; margin-bottom:4px; }
      .wf-next-main p, .wf-next-action p { margin:0; color:#c9d1d9; line-height:1.45; }
      .wf-next-actions { display:flex; align-items:flex-start; gap:10px; flex-wrap:wrap; justify-content:flex-end; }
      .wf-action-strip { display:flex; gap:10px; flex-wrap:wrap; }
      .wf-mini-label {
        display:inline-block;
        color:#8b949e;
        font-size:11px;
        text-transform:uppercase;
        letter-spacing:.12em;
        margin-bottom:6px;
      }
      .wf-ops-grid {
        display:grid;
        grid-template-columns:1fr 1fr 1fr;
        gap:14px;
      }
      .wf-section-head {
        display:flex;
        align-items:flex-end;
        justify-content:space-between;
        gap:12px;
        padding-top:4px;
      }
      .wf-section-head h3 { margin:0; }
      .wf-section-head > span { color:#8b949e; }
      .wf-config-panel {
        padding:16px;
        border-radius:12px;
        background:#0d1117;
        border:1px solid #253244;
        display:flex;
        flex-direction:column;
        gap:14px;
      }
      .wf-config-head {
        display:flex;
        justify-content:space-between;
        gap:12px;
        align-items:flex-start;
      }
      .wf-config-head h3 { margin:0 0 6px; }
      .wf-config-head p { margin:0; color:#8b949e; }
      .wf-config-score {
        display:flex;
        flex-direction:column;
        align-items:flex-end;
        gap:2px;
        padding:8px 10px;
        border:1px solid #253244;
        border-radius:8px;
        background:#111827;
      }
      .wf-config-score strong { color:#3fb950; }
      .wf-config-score span { color:#8b949e; font-size:12px; }
      .wf-form-grid {
        display:grid;
        grid-template-columns:repeat(2, minmax(0, 1fr));
        gap:12px;
      }
      .wf-form-field {
        display:flex;
        flex-direction:column;
        gap:6px;
        color:#c9d1d9;
      }
      .wf-form-field-full { grid-column:1 / -1; }
      .wf-form-field span { font-size:12px; color:#8b949e; }
      .wf-form-field input,
      .wf-form-field select,
      .wf-form-field textarea {
        width:100%;
        border:1px solid #2d3a4f;
        border-radius:8px;
        background:#111827;
        color:#f0f6fc;
        padding:10px 12px;
        font:inherit;
      }
      .wf-form-field textarea { resize:vertical; min-height:104px; }
      .wf-config-actions { display:flex; gap:10px; flex-wrap:wrap; }
      .wf-recommendations {
        padding:12px;
        border-radius:8px;
        background:#111827;
        border:1px solid #253244;
      }
      .wf-recommendations strong { display:block; margin-bottom:8px; }
      .wf-detail-panel h3 { margin:0 0 8px; }
      .wf-detail-list { margin:0; padding-left:18px; color:#c9d1d9; }
      .wf-detail-list li + li { margin-top:6px; }
      .wf-gate-list, .wf-risk-list, .wf-deliverables, .wf-activity-list { display:flex; flex-direction:column; gap:8px; }
      .wf-gate, .wf-risk, .wf-deliverable, .wf-activity-item {
        display:flex;
        gap:10px;
        align-items:flex-start;
        padding:9px 10px;
        border-radius:8px;
        background:#111827;
        border:1px solid #253244;
        min-width:0;
      }
      .wf-gate span, .wf-deliverable span {
        flex:0 0 auto;
        min-width:34px;
        text-align:center;
        border-radius:999px;
        background:#1f2937;
        color:#c9d1d9;
        font-size:11px;
        padding:3px 6px;
      }
      .wf-gate.ok span, .wf-deliverable.done span { background:#12351f; color:#b7f7c5; }
      .wf-gate small, .wf-activity-item span { display:block; color:#8b949e; margin-top:2px; }
      .wf-risk { flex-direction:column; gap:3px; }
      .wf-risk span, .wf-activity-empty { color:#8b949e; line-height:1.4; }
      .wf-deliverable { align-items:center; }
      .wf-deliverable strong { min-width:0; }
      .wf-lanes { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:8px; }
      .wf-lane {
        display:flex;
        justify-content:space-between;
        gap:8px;
        padding:10px;
        border-radius:8px;
        border:1px solid #253244;
        background:#111827;
      }
      .wf-lane.active { border-color:#58a6ff; background:#0f1a2a; }
      .wf-lane span { color:#8b949e; }
      .wf-tone-high { border-color:rgba(248,81,73,.4); background:#2a1214; color:#ffd6d6; }
      .wf-tone-warn { border-color:rgba(245,158,11,.42); background:#251a08; color:#ffe1a6; }
      .wf-tone-info { border-color:rgba(88,166,255,.35); background:#0f1a2a; color:#d5e8ff; }
      .wf-tone-ok, .wf-tone-success { border-color:rgba(63,185,80,.38); background:#0f1f16; color:#d8ffe2; }
      .wf-tone-neutral { border-color:#253244; background:#111827; color:#d0d7de; }
      .wf-steps { display:flex; flex-direction:column; gap:12px; }
      .wf-step {
        display:grid;
        grid-template-columns:52px minmax(0, 1fr);
        gap:12px;
        padding:14px;
        border-radius:12px;
        border:1px solid #253244;
        background:#0d1117;
      }
      .wf-step.done { border-color:rgba(63,185,80,.35); background:linear-gradient(160deg, rgba(20,40,28,.92), #0d1117); }
      .wf-step-index {
        display:flex;
        align-items:center;
        justify-content:center;
        width:52px;
        height:52px;
        border-radius:8px;
        background:#111827;
        border:1px solid #253244;
        font-weight:700;
        color:#58a6ff;
      }
      .wf-step-top {
        display:flex;
        justify-content:space-between;
        gap:12px;
        align-items:flex-start;
      }
      .wf-step-top h3 { margin:0 0 6px; }
      .wf-step-top p { margin:0; color:#8b949e; line-height:1.45; }
      .wf-step-lane {
        display:inline-flex;
        width:max-content;
        padding:3px 7px;
        border-radius:999px;
        font-size:11px;
        margin-bottom:7px;
      }
      .wf-step-status {
        white-space:nowrap;
        padding:4px 8px;
        border-radius:999px;
        background:#111827;
        border:1px solid #253244;
        color:${'#c9d1d9'};
        font-size:12px;
      }
      .wf-step-status.done { color:#b7f7c5; border-color:rgba(63,185,80,.35); }
      .wf-step-status.pending { color:#ffe1a6; border-color:rgba(245,158,11,.35); }
      .wf-step-meta {
        display:flex;
        flex-wrap:wrap;
        gap:8px;
        margin-top:10px;
      }
      .wf-step-meta.compact { margin-top:8px; }
      .wf-step-meta span {
        padding:4px 8px;
        border-radius:999px;
        background:#111827;
        border:1px solid #253244;
        color:#9fb3c8;
        font-size:12px;
      }
      .wf-step-actions { display:flex; gap:10px; margin-top:12px; flex-wrap:wrap; }
      .wf-empty-state {
        display:flex;
        flex-direction:column;
        gap:5px;
        padding:16px;
        border:1px dashed #2d3a4f;
        border-radius:12px;
        color:#c9d1d9;
        background:#111827;
      }
      .wf-empty-state span { color:#8b949e; }
      .wf-shell p,
      .wf-shell li,
      .wf-shell h1,
      .wf-shell h2,
      .wf-shell h3,
      .wf-shell strong,
      .wf-shell span,
      .wf-shell small,
      .wf-shell button {
        overflow-wrap:anywhere;
      }
      @media (max-width: 1120px) {
        .wf-layout, .wf-detail-grid, .wf-detail-grid-three, .wf-form-grid, .wf-ops-grid, .wf-control-row { grid-template-columns:1fr; }
        .wf-detail-hero { flex-direction:column; }
        .wf-detail-stats { grid-template-columns:repeat(2, minmax(0, 1fr)); }
        .wf-card-list {
          max-height:none;
          overflow:visible;
        }
      }
      @media (max-width: 720px) {
        .wf-shell { padding:14px; }
        .wf-header { flex-direction:column; }
        .wf-header-actions { width:100%; justify-content:space-between; }
        .wf-detail-stats { grid-template-columns:1fr; }
        .wf-next-action { flex-direction:column; }
        .wf-next-actions { justify-content:flex-start; }
        .wf-lanes { grid-template-columns:1fr; }
        .wf-step { grid-template-columns:1fr; }
        .wf-step-index { width:44px; height:44px; }
        .wf-step-top { flex-direction:column; }
        .wf-step-status { white-space:normal; }
      }
    `;
    document.head.appendChild(style);
  }

  return {
    registerBridge,
    renderSidebar,
    openHome,
    closeHome,
    isOpen,
    openWorkflow(workflowId) {
      openHome(workflowId);
    },
  };
})();