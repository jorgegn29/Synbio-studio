/* ============================================================================
   SynBio Studio — Build System Engine
   Real synbio.build.yaml pipeline orchestration with live task status.
   ============================================================================ */
'use strict';

const synbioBuildRoot = typeof window !== 'undefined' ? window : globalThis;
synbioBuildRoot.SynBioBuildEngine = (function () {
  const DEFAULT_CONFIG = {
    version: 1,
    project: {
      name: 'SynBio Build Pipeline',
      organism: 'E_coli',
    },
    pipeline: {
      lint: { enabled: true, strict: true, biosafety: 'strict' },
      optimize: { enabled: true, organism: 'E_coli', threshold: 0.3 },
      assemble: { enabled: true, strategy: 'golden_gate', maxFragmentBp: 1800 },
      export: { enabled: true, formats: ['llvm', 'sbol', 'sbml', 'fasta', 'genbank', 'opentrons'] },
      simulate: { enabled: true, method: 'ode', time: 120, dt: 1 },
      document: { enabled: true, emitProtocol: true, emitReport: true },
    },
  };

  const STAGE_ORDER = ['lint', 'optimize', 'assemble', 'export', 'simulate', 'document'];
  const STATUS_COLORS = {
    idle: '#6e7681',
    queued: '#58a6ff',
    running: '#d29922',
    success: '#3fb950',
    warning: '#d29922',
    failed: '#f85149',
    skipped: '#8b949e',
  };

  const state = {
    config: null,
    configPath: null,
    lastRun: null,
    isRunning: false,
    listeners: new Set(),
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function emit() {
    state.listeners.forEach(listener => {
      try { listener(getState()); } catch (_) {}
    });
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    state.listeners.add(listener);
    return () => state.listeners.delete(listener);
  }

  function getState() {
    return {
      config: state.config ? clone(state.config) : null,
      configPath: state.configPath,
      lastRun: state.lastRun ? clone(state.lastRun) : null,
      isRunning: state.isRunning,
    };
  }

  function getRootDir() {
    const appState = window._synbioState || {};
    if (appState.openFolderPath) return normalizePath(appState.openFolderPath);
    if (appState.activeFile?.path) return dirname(appState.activeFile.path);
    return null;
  }

  function getSourceContext() {
    const appState = window._synbioState || {};
    const editor = appState.editor;
    const model = editor?.getModel?.();
    const source = model?.getValue?.() || '';
    const activePath = appState.activeFile?.path || null;
    return {
      source,
      activePath,
      rootDir: getRootDir(),
    };
  }

  function normalizePath(path) {
    return String(path || '').replace(/\\/g, '/');
  }

  function dirname(path) {
    const normalized = normalizePath(path);
    const idx = normalized.lastIndexOf('/');
    return idx >= 0 ? normalized.slice(0, idx) : normalized;
  }

  function joinPath(base, name) {
    return `${normalizePath(base).replace(/\/$/, '')}/${name}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function safeNumber(value, fallback) {
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
  }

  function parseScalar(raw) {
    const text = String(raw || '').trim();
    if (!text.length) return '';
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      return text.slice(1, -1);
    }
    if (text === 'true') return true;
    if (text === 'false') return false;
    if (text === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
    if (text.startsWith('[') && text.endsWith(']')) {
      return text.slice(1, -1).split(',').map(item => parseScalar(item)).filter(item => item !== '');
    }
    return text;
  }

  function parseBuildYaml(text) {
    const root = {};
    const stack = [{ indent: -1, obj: root }];
    const lines = String(text || '').replace(/\r/g, '').split('\n');

    for (let index = 0; index < lines.length; index++) {
      const rawLine = lines[index];
      if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
      const indent = rawLine.match(/^\s*/)[0].length;
      const line = rawLine.trim();
      const keyMatch = line.match(/^([A-Za-z0-9_-]+):(?:\s*(.*))?$/);
      if (!keyMatch) continue;

      while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
        stack.pop();
      }

      const key = keyMatch[1];
      const rawValue = keyMatch[2] == null ? '' : keyMatch[2];
      const parent = stack[stack.length - 1].obj;

      if (!rawValue.length) {
        parent[key] = {};
        stack.push({ indent, obj: parent[key] });
      } else {
        parent[key] = parseScalar(rawValue);
      }
    }

    return mergeConfig(root);
  }

  function serializeBuildYaml(config) {
    const lines = [
      '# synbio.build.yaml',
      `version: ${config.version}`,
      'project:',
      `  name: ${config.project.name}`,
      `  organism: ${config.project.organism}`,
      'pipeline:',
    ];

    STAGE_ORDER.forEach(stage => {
      const stageConfig = config.pipeline[stage] || {};
      lines.push(`  ${stage}:`);
      Object.entries(stageConfig).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          lines.push(`    ${key}: [${value.join(', ')}]`);
        } else {
          lines.push(`    ${key}: ${value}`);
        }
      });
    });

    return `${lines.join('\n')}\n`;
  }

  function mergeStageConfig(baseStage, nextStage) {
    return { ...(baseStage || {}), ...(nextStage || {}) };
  }

  function mergeConfig(partial) {
    const merged = clone(DEFAULT_CONFIG);
    const input = partial || {};
    merged.version = input.version || merged.version;
    merged.project = { ...merged.project, ...(input.project || {}) };
    merged.pipeline = merged.pipeline || {};
    const inputPipeline = input.pipeline || {};
    STAGE_ORDER.forEach(stage => {
      merged.pipeline[stage] = mergeStageConfig(merged.pipeline[stage], inputPipeline[stage]);
    });
    return merged;
  }

  async function loadConfig() {
    if (state.config && state.configPath) return state.config;

    const rootDir = getRootDir();
    if (!rootDir) {
      state.config = clone(DEFAULT_CONFIG);
      state.configPath = null;
      emit();
      return state.config;
    }

    const configPath = joinPath(rootDir, 'synbio.build.yaml');
    const result = await window.synbio.readFile(configPath);
    if (result?.success) {
      state.config = parseBuildYaml(result.content);
      state.configPath = configPath;
    } else {
      state.config = clone(DEFAULT_CONFIG);
      state.configPath = configPath;
    }
    emit();
    return state.config;
  }

  async function ensureBuildFile() {
    const rootDir = getRootDir();
    if (!rootDir) throw new Error('No hay una carpeta de proyecto activa para crear synbio.build.yaml.');

    const config = await loadConfig();
    const configPath = state.configPath || joinPath(rootDir, 'synbio.build.yaml');
    const write = await window.synbio.writeFile(configPath, serializeBuildYaml(config));
    if (!write?.success) throw new Error(write?.error || 'No se pudo escribir synbio.build.yaml.');
    state.configPath = configPath;
    emit();
    return configPath;
  }

  function makeStageRun(name, order) {
    return {
      name,
      order,
      status: 'queued',
      startedAt: null,
      finishedAt: null,
      durationMs: 0,
      summary: '',
      details: [],
      artifacts: [],
    };
  }

  function setStageStatus(stage, status, summary) {
    stage.status = status;
    if (summary) stage.summary = summary;
    if (status === 'running' && !stage.startedAt) stage.startedAt = nowIso();
    if (['success', 'warning', 'failed', 'skipped'].includes(status)) {
      stage.finishedAt = nowIso();
      if (stage.startedAt) stage.durationMs = new Date(stage.finishedAt) - new Date(stage.startedAt);
    }
  }

  function appendStageDetail(run, stageName, message, level = 'info') {
    const stage = run.stages.find(item => item.name === stageName);
    const entry = { timestamp: nowIso(), stage: stageName, level, message };
    if (stage) stage.details.push(entry);
    run.logs.push(entry);
    emit();
  }

  function summarizeDiagnostics(markers) {
    const items = Array.isArray(markers) ? markers : [];
    const errors = items.filter(item => item.severity === 'error').length;
    const warnings = items.filter(item => item.severity === 'warning').length;
    const infos = items.filter(item => item.severity === 'info').length;
    return { errors, warnings, infos, total: items.length };
  }

  function extractDnaCandidates(source) {
    const candidates = [];
    const matches = String(source || '').match(/[ACGT]{24,}/gi) || [];
    matches.forEach(match => candidates.push(match.toUpperCase()));
    const unique = [];
    const seen = new Set();
    candidates.forEach(item => {
      if (!seen.has(item)) {
        seen.add(item);
        unique.push(item);
      }
    });
    return unique;
  }

  function estimateAssemblyPlan(source, compileResult, config) {
    const stats = compileResult?.stats || {};
    const totalBp = stats.total_bp || Math.max(...extractDnaCandidates(source).map(item => item.length), 0);
    const maxFragmentBp = safeNumber(config.maxFragmentBp, 1800);
    const fragmentCount = Math.max(1, Math.ceil((totalBp || 1) / maxFragmentBp));
    const overlapBp = config.strategy === 'gibson' ? 30 : 4;
    const strategy = config.strategy || 'golden_gate';
    return {
      strategy,
      totalBp,
      fragmentCount,
      overlapBp,
      estimatedHandsOnMinutes: fragmentCount * (strategy === 'gibson' ? 18 : 12),
    };
  }

  async function runLintStage(run, context, stageConfig) {
    const markers = window.BioDiagnostics?.runDiagnostics ? window.BioDiagnostics.runDiagnostics(context.source) : [];
    const diagSummary = summarizeDiagnostics(markers);
    appendStageDetail(run, 'lint', `Diagnósticos biológicos: ${diagSummary.total} hallazgos (${diagSummary.errors} errores, ${diagSummary.warnings} warnings).`);

    let safety = null;
    if (window.BioSafetyEngine?.assess) {
      safety = await window.BioSafetyEngine.assess(context.source);
      appendStageDetail(run, 'lint', `Biosafety: ${safety.threatLevel} (score ${safety.threatScore}).`);
    }

    const shouldFail = diagSummary.errors > 0 || (stageConfig.biosafety === 'strict' && safety && !['SAFE', 'LOW'].includes(safety.threatLevel));
    return {
      status: shouldFail ? 'failed' : (diagSummary.warnings > 0 ? 'warning' : 'success'),
      summary: shouldFail
        ? `Lint bloqueado: ${diagSummary.errors} errores o riesgo biológico elevado.`
        : `Lint completado: ${diagSummary.total} hallazgos y threat level ${safety?.threatLevel || 'N/A'}.`,
      artifacts: [
        { type: 'diagnostics', data: diagSummary },
        safety ? { type: 'biosafety', data: { threatLevel: safety.threatLevel, threatScore: safety.threatScore } } : null,
      ].filter(Boolean),
      data: { markers, diagSummary, safety },
    };
  }

  async function runOptimizeStage(run, context, stageConfig, carry) {
    const sequences = extractDnaCandidates(context.source);
    if (!sequences.length || !window.BioMulticursorEngine?.optimizeCodons) {
      appendStageDetail(run, 'optimize', 'No hay CDS explícitos largas para optimizar o el optimizador no está cargado.', 'warning');
      return {
        status: 'warning',
        summary: 'Optimización parcial: sin CDS explícitas suficientes para recodificar.',
        artifacts: [],
        data: { optimizedSequences: [] },
      };
    }

    const optimizedSequences = sequences.slice(0, 3).map((sequence, index) => {
      const result = window.BioMulticursorEngine.optimizeCodons(sequence, stageConfig.organism || 'E_coli', {
        threshold: safeNumber(stageConfig.threshold, 0.3),
      });
      appendStageDetail(run, 'optimize', `CDS ${index + 1}: ${result.changedCount} codones optimizados, CAI ${result.originalCAI.toFixed(3)} -> ${result.optimizedCAI.toFixed(3)}.`);
      return result;
    });

    const improved = optimizedSequences.filter(item => item.caiImprovement > 0).length;
    return {
      status: improved > 0 ? 'success' : 'warning',
      summary: `Optimización completada sobre ${optimizedSequences.length} CDS; ${improved} con mejora real de CAI.`,
      artifacts: optimizedSequences.map((item, index) => ({
        type: 'optimized-cds',
        name: `cds_${index + 1}`,
        data: { changedCount: item.changedCount, caiImprovement: item.caiImprovement },
      })),
      data: { optimizedSequences, carry },
    };
  }

  function extractAssemblyInputs(source) {
    const lines = String(source || '').split(/\r?\n/);
    let mode = null;
    let method = '';
    let repeatMinBp = null;
    const parts = [];
    const steps = [];
    lines.forEach((line, index) => {
      const open = line.match(/^\s*assembly\s*\{/i);
      if (open && !mode) {
        mode = 'assembly';
        return;
      }
      if (mode && line.includes('}')) {
        mode = null;
        return;
      }
      if (mode !== 'assembly') return;
      const methodMatch = line.match(/\bmethod\s*[:=]\s*([A-Za-z0-9_-]+)/i);
      if (methodMatch) method = methodMatch[1].toLowerCase().replace(/[\s-]+/g, '_');
      const repeatMatch = line.match(/\brepeat\s*[:=]\s*(\d+)/i);
      if (repeatMatch) repeatMinBp = Number(repeatMatch[1]);
      const partMatch = line.match(/\bpart\s+(\S+)\s+(\S+)\s+(\d+)\s+([ACGT]+)\s+([ACGT]+)\s+([ACGT]+)/i);
      if (!partMatch) return;
      const item = {
        id: partMatch[1],
        role: partMatch[2],
        order: Number(partMatch[3]),
        left: partMatch[4].toUpperCase(),
        sequence: partMatch[5].toUpperCase(),
        right: partMatch[6].toUpperCase(),
        line: index + 1,
      };
      parts.push(item);
      steps.push({ id: `assemble-${item.id}`, kind: 'assemble', part: item.id, order: item.order, line: item.line });
    });
    if (!method) {
      const strategy = String(source || '').match(/\bstrategy\s*:\s*([A-Za-z0-9_-]+)/i);
      if (strategy) method = strategy[1].toLowerCase().replace(/[\s-]+/g, '_');
    }
    parts.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    steps.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    if (parts.length) steps.push({ id: 'circularize', kind: 'circularize', order: 1000000, line: null });
    return { method: method || 'golden_gate', repeatMinBp, parts, steps };
  }

  async function runAssembleStage(run, context, stageConfig, carry) {
    const compileResult = carry?.export?.compileResult || (window.synbio?.compileFullPipeline ? await window.synbio.compileFullPipeline(context.source) : null);
    const assemblyPlan = estimateAssemblyPlan(context.source, compileResult, stageConfig);
    const extracted = extractAssemblyInputs(context.source);
    if (extracted.parts.length) {
      assemblyPlan.method = extracted.method;
      assemblyPlan.parts = extracted.parts;
      assemblyPlan.steps = extracted.steps;
      if (extracted.repeatMinBp != null) assemblyPlan.repeatMinBp = extracted.repeatMinBp;
    }
    appendStageDetail(run, 'assemble', `Estrategia ${assemblyPlan.strategy}, ${assemblyPlan.fragmentCount} fragmentos, ${assemblyPlan.totalBp} bp totales.`);
    appendStageDetail(run, 'assemble', `Hands-on estimado: ${assemblyPlan.estimatedHandsOnMinutes} min; solape esperado ${assemblyPlan.overlapBp} bp.`);
    return {
      status: 'success',
      summary: `Assembly plan generado con ${assemblyPlan.fragmentCount} fragmentos usando ${assemblyPlan.strategy}.`,
      artifacts: [{ type: 'assembly-plan', data: assemblyPlan }],
      data: { assemblyPlan, compileResult },
    };
  }

  async function writeArtifact(path, content) {
    const write = await window.synbio.writeFile(path, content);
    if (!write?.success) throw new Error(write?.error || `No se pudo escribir ${path}`);
    return path;
  }

  async function runExportStage(run, context, stageConfig) {
    if (!window.synbio?.compileFullPipeline) {
      throw new Error('El compilador SynBio no está disponible para la etapa export.');
    }

    const compileResult = await window.synbio.compileFullPipeline(context.source);
    if (!compileResult?.success) {
      throw new Error(compileResult?.error || 'La compilación completa ha fallado.');
    }

    const rootDir = context.rootDir || dirname(context.activePath || '');
    const formats = Array.isArray(stageConfig.formats) && stageConfig.formats.length ? stageConfig.formats : DEFAULT_CONFIG.pipeline.export.formats;
    const artifactPaths = [];
    const baseName = context.activePath ? context.activePath.split('/').pop().replace(/\.[^.]+$/, '') : 'synbio-build';

    const outputs = {
      llvm: { ext: 'll', content: compileResult.llvm_ir || '' },
      sbol: { ext: 'sbol.xml', content: compileResult.sbol || '' },
      sbml: { ext: 'sbml.xml', content: compileResult.sbml || '' },
      opentrons: { ext: 'opentrons.py', content: compileResult.opentrons || '' },
      fasta: { ext: 'fasta', content: buildFastaOutput(baseName, context.source) },
      genbank: { ext: 'gb', content: buildGenbankOutput(baseName, context.source, compileResult) },
    };

    if (rootDir) {
      for (const format of formats) {
        const output = outputs[format];
        if (!output || !output.content) continue;
        const outPath = joinPath(rootDir, `${baseName}.build.${output.ext}`);
        await writeArtifact(outPath, output.content);
        artifactPaths.push({ type: format, path: outPath });
        appendStageDetail(run, 'export', `Emitido ${format}: ${outPath}`);
      }
    }

    if (compileResult.cost_estimate) {
      appendStageDetail(run, 'export', `Coste estimado ${compileResult.cost_estimate.total_cost_usd?.toFixed(2) || '0.00'} USD para ${compileResult.cost_estimate.total_bp || 0} bp.`);
    }

    return {
      status: artifactPaths.length ? 'success' : 'warning',
      summary: artifactPaths.length
        ? `Export completado con ${artifactPaths.length} artefactos.`
        : 'Export completado, pero sin ruta de proyecto activa para persistir artefactos.',
      artifacts: artifactPaths,
      data: { compileResult, artifactPaths },
    };
  }

  function buildFastaOutput(name, source) {
    const sequences = extractDnaCandidates(source);
    if (!sequences.length) return '';
    return sequences.map((seq, index) => `>${name}_${index + 1}\n${seq.replace(/(.{1,80})/g, '$1\n').trim()}`).join('\n');
  }

  function buildGenbankOutput(name, source, compileResult) {
    const sequence = extractDnaCandidates(source)[0] || '';
    if (!sequence) return compileResult?.sbol || '';
    return [
      `LOCUS       ${name.padEnd(16)} ${sequence.length} bp    DNA     SYN       ${new Date().toISOString().slice(0, 10)}`,
      'DEFINITION  SynBio Studio build artifact.',
      `ACCESSION   ${name.toUpperCase()}`,
      'FEATURES             Location/Qualifiers',
      '     source          1..' + sequence.length,
      '                     /organism="synthetic construct"',
      'ORIGIN',
      sequence.toLowerCase().replace(/(.{1,60})/g, (chunk, idx) => `${String(Math.max(1, idx)).padStart(9)} ${chunk.match(/.{1,10}/g).join(' ')}\n`),
      '//',
    ].join('\n');
  }

  async function runSimulateStage(run, context, stageConfig) {
    const method = (stageConfig.method || 'ode').toLowerCase();
    if (method === 'fba' && window.FBAEngine?.getEcoliCoreModel && window.FBAEngine?.runFBA) {
      const model = window.FBAEngine.getEcoliCoreModel();
      const result = window.FBAEngine.runFBA(model, 'BIOMASS_Ecoli_core_w_GAM');
      appendStageDetail(run, 'simulate', `FBA ejecutado: objetivo ${result.objectiveValue?.toFixed(4) || '0.0000'}.`);
      return {
        status: result.status === 'optimal' ? 'success' : 'warning',
        summary: `Simulación FBA completada con estado ${result.status}.`,
        artifacts: [{ type: 'fba', data: { status: result.status, objectiveValue: result.objectiveValue } }],
        data: { fba: result },
      };
    }

    if (!window.SimEngine?.parseCircuit || !window.SimEngine?.buildModel) {
      appendStageDetail(run, 'simulate', 'SimEngine no disponible; se omite simulación.', 'warning');
      return {
        status: 'warning',
        summary: 'Simulación omitida: SimEngine no cargado.',
        artifacts: [],
        data: null,
      };
    }

    const circuit = window.SimEngine.parseCircuit(context.source);
    if (!circuit) {
      appendStageDetail(run, 'simulate', 'No se pudo inferir un circuito para simulación.', 'warning');
      return {
        status: 'warning',
        summary: 'Simulación parcial: el circuito actual no tiene estructura suficiente.',
        artifacts: [],
        data: null,
      };
    }

    const model = window.SimEngine.buildModel(circuit);
    const tMax = safeNumber(stageConfig.time, 120);
    const dt = safeNumber(stageConfig.dt, 1);
    const runtime = window.SimulationRuntime;
    const simulationResult = runtime?.runODE
      ? await runtime.runODE(model, { tMax, dt })
      : { backend: 'main-thread-legacy', trajectory: window.SimEngine.solveODE(model, tMax, dt) };
    const trajectory = simulationResult.trajectory || [];
    const steady = window.SimEngine.analyzeSteadyStates ? window.SimEngine.analyzeSteadyStates(model) : null;
    const finalPoint = Array.isArray(trajectory) && trajectory.length ? trajectory[trajectory.length - 1] : null;
    appendStageDetail(run, 'simulate', `ODE completada para ${circuit.name} con ${Array.isArray(trajectory) ? trajectory.length : 0} pasos (${simulationResult.backend || 'worker-pool'}).`);
    return {
      status: 'success',
      summary: `Simulación ${method.toUpperCase()} completada hasta t=${tMax}.`,
      artifacts: [{ type: 'simulation', data: { points: trajectory?.length || 0, finalPoint, steady, backend: simulationResult.backend || 'worker-pool' } }],
      data: { circuit, model, trajectory, steady, backend: simulationResult.backend || 'worker-pool' },
    };
  }

  async function runDocumentStage(run, context, stageConfig, carry) {
    const rootDir = context.rootDir;
    const compileResult = carry?.export?.compileResult || null;
    const lines = [
      '# SynBio Build Report',
      '',
      `Generated: ${nowIso()}`,
      `Project root: ${rootDir || 'editor-only session'}`,
      `Source: ${context.activePath || 'untitled buffer'}`,
      '',
      '## Pipeline Summary',
    ];

    run.stages.forEach(stage => {
      lines.push(`- ${stage.name}: ${stage.status} — ${stage.summary || 'sin resumen'}`);
    });

    if (compileResult?.cost_estimate) {
      lines.push('', '## Cost Estimate');
      lines.push(`- Total bp: ${compileResult.cost_estimate.total_bp || 0}`);
      lines.push(`- Total cost USD: ${(compileResult.cost_estimate.total_cost_usd || 0).toFixed(2)}`);
    }

    let protocolId = null;
    if (stageConfig.emitProtocol && window.LabNotebookEngine?.createProtocol) {
      const protocol = window.LabNotebookEngine.createProtocol('SynBio Build Pipeline');
      protocol.sections = protocol.sections.map(section => {
        if (section.type === 'objective') section.content = 'Ejecutar pipeline de build reproducible para el diseño actual.';
        if (section.type === 'procedure') section.content = STAGE_ORDER.map(name => `- ${name}`).join('\n');
        if (section.type === 'results') section.content = run.stages.map(stage => `${stage.name}: ${stage.status}`).join('\n');
        if (section.type === 'safety') section.content = carry?.lint?.safety ? `Threat level: ${carry.lint.safety.threatLevel}` : 'Sin incidencias críticas';
        return section;
      });
      protocol.metadata.organism = state.config?.project?.organism || 'E_coli';
      protocolId = protocol.id;
      if (window.LabNotebookEngine.saveProtocol) {
        await window.LabNotebookEngine.saveProtocol(protocol);
      }
      if (window.LabNotebookEngine.createTask) {
        const reviewTask = window.LabNotebookEngine.createTask(protocol.id, 'Revisar artefactos del build', {
          description: 'Verificar outputs SBOL/SBML y simulación antes de exportar a laboratorio.',
          priority: 'high',
        });
        if (reviewTask && window.LabNotebookEngine.updateTaskStatus) {
          window.LabNotebookEngine.updateTaskStatus(reviewTask.id, 'in_progress');
        }
      }
      appendStageDetail(run, 'document', `Protocolo de ELN generado con id ${protocol.id}.`);
    }

    const artifacts = [];
    if (stageConfig.emitReport && rootDir) {
      const reportPath = joinPath(rootDir, 'synbio.build.report.md');
      await writeArtifact(reportPath, `${lines.join('\n')}\n`);
      artifacts.push({ type: 'report', path: reportPath });
      appendStageDetail(run, 'document', `Informe Markdown generado en ${reportPath}.`);
    }

    if (protocolId) artifacts.push({ type: 'protocol', id: protocolId });

    return {
      status: artifacts.length ? 'success' : 'warning',
      summary: artifacts.length ? 'Documentación generada para el build.' : 'Documentación generada solo en memoria.',
      artifacts,
      data: { protocolId },
    };
  }

  async function executeStage(run, stageName, context, carry) {
    const stage = run.stages.find(item => item.name === stageName);
    const stageConfig = state.config?.pipeline?.[stageName] || {};
    if (!stageConfig.enabled) {
      setStageStatus(stage, 'skipped', 'Etapa deshabilitada en synbio.build.yaml.');
      emit();
      return { status: 'skipped', summary: stage.summary, artifacts: [], data: null };
    }

    setStageStatus(stage, 'running');
    emit();
    await sleep(30);

    const handlers = {
      lint: () => runLintStage(run, context, stageConfig),
      optimize: () => runOptimizeStage(run, context, stageConfig, carry),
      assemble: () => runAssembleStage(run, context, stageConfig, carry),
      export: () => runExportStage(run, context, stageConfig),
      simulate: () => runSimulateStage(run, context, stageConfig),
      document: () => runDocumentStage(run, context, stageConfig, carry),
    };

    const result = await handlers[stageName]();
    stage.artifacts = result.artifacts || [];
    setStageStatus(stage, result.status || 'success', result.summary || 'Completado.');
    emit();
    return result;
  }

  async function runBuild(options = {}) {
    if (state.isRunning) throw new Error('Ya hay una pipeline de build en ejecución.');

    const context = getSourceContext();
    if (!context.source.trim()) throw new Error('No hay código BioScript en el editor.');

    await loadConfig();
    if (options.ensureConfig !== false && getRootDir()) {
      await ensureBuildFile();
    }

    const run = {
      id: `build_${Date.now()}`,
      startedAt: nowIso(),
      finishedAt: null,
      status: 'running',
      target: options.target || 'all',
      sourcePath: context.activePath,
      configPath: state.configPath,
      stages: STAGE_ORDER.map((name, index) => makeStageRun(name, index + 1)),
      logs: [],
      artifacts: [],
      summary: '',
    };

    state.lastRun = run;
    state.isRunning = true;
    emit();

    const carry = {};
    const onLog = typeof options.onLog === 'function' ? options.onLog : null;
    try {
      for (const stageName of STAGE_ORDER) {
        const result = await executeStage(run, stageName, context, carry);
        carry[stageName] = result.data || null;
        if (result.artifacts?.length) run.artifacts.push(...result.artifacts);
        if (onLog) {
          onLog(stageName, result.status, result.summary, result.artifacts || []);
        }
        if (result.status === 'failed') {
          run.status = 'failed';
          run.summary = `Pipeline detenida en ${stageName}.`;
          break;
        }
      }

      if (run.status !== 'failed') {
        run.status = run.stages.some(stage => stage.status === 'warning') ? 'warning' : 'success';
        run.summary = run.status === 'warning'
          ? 'Pipeline completada con advertencias.'
          : 'Pipeline completada correctamente.';
      }
    } catch (error) {
      run.status = 'failed';
      run.summary = error.message || 'Error inesperado en el sistema de build.';
      run.logs.push({ timestamp: nowIso(), stage: 'build', level: 'error', message: run.summary });
    } finally {
      run.finishedAt = nowIso();
      state.isRunning = false;
      emit();
    }

    return clone(run);
  }

  function statusBadge(status) {
    const color = STATUS_COLORS[status] || STATUS_COLORS.idle;
    return `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:999px;background:${color}22;color:${color};border:1px solid ${color}55;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">${status}</span>`;
  }

  function stageCard(stage) {
    const artifacts = (stage.artifacts || []).map(item => {
      const label = item.path || item.id || item.type;
      return `<div style="font-size:11px;color:#8b949e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">• ${label}</div>`;
    }).join('');
    const details = (stage.details || []).slice(-3).map(item => `<div style="font-size:11px;color:#c9d1d9;line-height:1.4;">${item.message}</div>`).join('');
    return `
      <div style="background:#161b22;border:1px solid #30363d;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div style="font-weight:700;color:#f0f6fc;text-transform:capitalize;">${stage.order}. ${stage.name}</div>
          ${statusBadge(stage.status)}
        </div>
        <div style="font-size:12px;color:#8b949e;">${stage.summary || 'Pendiente.'}</div>
        ${details || '<div style="font-size:11px;color:#6e7681;">Sin eventos todavía.</div>'}
        ${artifacts ? `<div style="display:flex;flex-direction:column;gap:4px;padding-top:4px;border-top:1px solid #21262d;">${artifacts}</div>` : ''}
      </div>`;
  }

  function renderPanelContent() {
    const current = getState();
    const run = current.lastRun;
    const stagesHtml = run ? run.stages.map(stageCard).join('') : `<div style="color:#8b949e;font-size:12px;">Todavía no se ha ejecutado ninguna pipeline.</div>`;
    const configYaml = serializeBuildYaml(current.config || clone(DEFAULT_CONFIG))
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    return `
      <div class="tp-section">
        <h3>🏗️ SynBio Build System</h3>
        <p class="tp-desc">Pipeline reproducible basada en synbio.build.yaml con etapas reales de lint, optimize, assemble, export, simulate y document.</p>
        <div class="tp-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="synbioBuildRun" class="tp-btn tp-btn-primary" ${current.isRunning ? 'disabled' : ''}>▶ Ejecutar Build</button>
          <button id="synbioBuildCreate" class="tp-btn">📝 Crear/Actualizar YAML</button>
          <button id="synbioBuildReload" class="tp-btn">↻ Recargar</button>
        </div>
      </div>
      <div class="tp-section">
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">
          <div class="tp-metric"><span class="tp-metric-val" style="color:${STATUS_COLORS[run?.status || 'idle']};">${run?.status || 'idle'}</span><span class="tp-metric-lbl">Estado</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${run?.artifacts?.length || 0}</span><span class="tp-metric-lbl">Artefactos</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${run?.stages?.filter(stage => stage.status === 'success').length || 0}/${STAGE_ORDER.length}</span><span class="tp-metric-lbl">Etapas OK</span></div>
        </div>
        <div style="margin-top:10px;font-size:12px;color:#8b949e;">
          Config: ${current.configPath || 'sin archivo aún'}
        </div>
      </div>
      <div class="tp-section">
        <h4 style="margin:0 0 8px;color:#f0f6fc;">Pipeline Tasks</h4>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;">${stagesHtml}</div>
      </div>
      <div class="tp-section">
        <h4 style="margin:0 0 8px;color:#f0f6fc;">synbio.build.yaml</h4>
        <pre style="margin:0;background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:12px;color:#c9d1d9;font-size:12px;line-height:1.5;overflow:auto;max-height:280px;">${configYaml}</pre>
      </div>`;
  }

  function bindPanelEvents() {
    document.getElementById('synbioBuildRun')?.addEventListener('click', async () => {
      try {
        await runBuild();
        show();
      } catch (error) {
        const log = window.ToolPanels?._helpers?.log;
        if (log) log(`Build system: ${error.message}`, 'error');
      }
    });
    document.getElementById('synbioBuildCreate')?.addEventListener('click', async () => {
      try {
        await ensureBuildFile();
        show();
      } catch (error) {
        const log = window.ToolPanels?._helpers?.log;
        if (log) log(`No se pudo escribir synbio.build.yaml: ${error.message}`, 'error');
      }
    });
    document.getElementById('synbioBuildReload')?.addEventListener('click', async () => {
      state.config = null;
      await loadConfig();
      show();
    });
  }

  function show() {
    if (!window.ToolPanels?._helpers?.openPanel) return;
    window.ToolPanels._helpers.openPanel('Build System', '🏗️', renderPanelContent());
    bindPanelEvents();
  }

  return {
    DEFAULT_CONFIG: clone(DEFAULT_CONFIG),
    STAGE_ORDER: [...STAGE_ORDER],
    subscribe,
    getState,
    loadConfig,
    ensureBuildFile,
    runBuild,
    show,
    parseBuildYaml,
    serializeBuildYaml,
    extractAssemblyInputs,
  };
})();
if (typeof module === 'object' && module.exports) module.exports = synbioBuildRoot.SynBioBuildEngine;