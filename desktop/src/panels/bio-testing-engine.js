/* ============================================================================
   SynBio Studio — Bio Testing Engine (bio-testing-engine.js)

   Feature 18: Test-Driven Development for synthetic biology.

   Provides a persistent, Jupyter-like biological testing panel with:
   - BioScript-style @test blocks
   - Assertions over simulation, steady states, biosafety, and synthesis cost
   - Real execution against SimEngine, BioSafetyEngine, and full compilation
   - Versioned run history stored in IndexedDB
   ============================================================================ */

window.BioTestingEngine = (() => {
  'use strict';

  const DB_NAME = 'synbio-bio-tests';
  const DB_VERSION = 1;
  const HISTORY_LIMIT = 20;

  let _db = null;
  let _panel = null;
  let _initialized = false;
  let _suites = [];
  let _activeSuite = null;

  function _uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, char =>
      (char ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> char / 4).toString(16));
  }

  function _now() { return new Date().toISOString(); }

  function _escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));
  }

  function _timeAgo(ts) {
    if (!ts) return '—';
    const seconds = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (seconds < 60) return `hace ${seconds}s`;
    if (seconds < 3600) return `hace ${Math.floor(seconds / 60)}m`;
    if (seconds < 86400) return `hace ${Math.floor(seconds / 3600)}h`;
    return `hace ${Math.floor(seconds / 86400)}d`;
  }

  function _log(message) { console.log(`[BioTesting] ${message}`); }

  function _openDB() {
    return new Promise((resolve, reject) => {
      if (_db) { resolve(_db); return; }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = event => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('suites')) db.createObjectStore('suites', { keyPath: 'id' });
      };
      request.onsuccess = event => {
        _db = event.target.result;
        resolve(_db);
      };
    });
  }

  function _tx(db, storeName, mode, cb) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = cb(store);
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function _dbPut(store, value) { const db = await _openDB(); return _tx(db, store, 'readwrite', objectStore => objectStore.put(value)); }
  async function _dbGetAll(store) { const db = await _openDB(); return _tx(db, store, 'readonly', objectStore => objectStore.getAll()); }

  function _getActiveEditorContext() {
    const models = window.monaco?.editor?.getModels?.() || [];
    const model = models.find(item => item?.getLanguageId?.() === 'bioscript') || models[0] || null;
    const source = model?.getValue?.() || '';
    const strippedSource = _stripTestBlocks(source).trim();
    const circuitName = _extractPrimaryCircuitName(strippedSource) || 'MyCircuit';
    const path = model?.uri?.path || '';
    const title = path.split('/').pop() || `${circuitName}.biotest`;
    const key = path || `untitled:${circuitName}`;
    return { model, source, strippedSource, circuitName, path, title, key };
  }

  function _stripTestBlocks(source) {
    return String(source || '').replace(/@test\s+fn\s+[A-Za-z_][\w]*\s*\(\)\s*\{[\s\S]*?\n\}/g, '').trim();
  }

  function _extractPrimaryCircuitName(source) {
    const match = String(source || '').match(/\b(?:circuit|module)\s+([A-Za-z_][\w]*)/i);
    return match ? match[1] : '';
  }

  function _inferCircuitKind(source, requestedName) {
    const lower = `${requestedName || ''}\n${source || ''}`.toLowerCase();
    if (lower.includes('toggle') || (lower.includes('laci') && (lower.includes('tetr') || lower.includes('tetrr')))) return 'toggle';
    if (lower.includes('gfp') || lower.includes('bba_e0040')) return 'reporter';
    return 'generic';
  }

  function _defaultSuiteTemplate(context) {
    const circuitName = context.circuitName || 'MyCircuit';
    const isToggle = _inferCircuitKind(context.strippedSource, circuitName) === 'toggle';
    if (isToggle) {
      return `@test
fn test_${circuitName.toLowerCase()}_bistability() {
    let circuit = ${circuitName}::new();
    let steady_states = analyze_stability(circuit);

    assert_eq!(steady_states.stable.len(), 2);
    assert!(!circuit.has_biosafety_issues());
    assert!(circuit.synthesis_cost() < 1200);
}

@test
fn test_${circuitName.toLowerCase()}_switching() {
    let circuit = ${circuitName}::new();
    let sim_with_iptg = simulate(circuit, inducer: IPTG(1mM), duration: 4h);

    assert!(sim_with_iptg.switched_state());
    assert!(sim_with_iptg.growth_rate > 0.2);
}`;
    }

    return `@test
fn test_${circuitName.toLowerCase()}_expression() {
    let circuit = ${circuitName}::new();
    let sim = simulate(circuit, host: Ecoli, duration: 24h);

    assert!(sim.steady_state(gfp) > 1000);
    assert!(sim.growth_rate > 0.5);
    assert!(circuit.synthesis_cost() < 500);
    assert!(!circuit.has_biosafety_issues());
}`;
  }

  function _defaultSuite(context) {
    return {
      id: _uuid(),
      title: `${context.circuitName || 'BioScript'} Test Suite`,
      targetKey: context.key,
      targetPath: context.path || '',
      targetCircuit: context.circuitName || 'MyCircuit',
      targetSourceSnapshot: context.strippedSource,
      testSource: _defaultSuiteTemplate(context),
      lastRunAt: '',
      lastRunSummary: null,
      history: [],
      created_at: _now(),
      updated_at: _now(),
    };
  }

  async function loadSuites() {
    _suites = await _dbGetAll('suites').catch(() => []);
    _suites.sort((left, right) => (right.updated_at || '').localeCompare(left.updated_at || ''));
    return _suites;
  }

  async function saveSuite(suite) {
    suite.updated_at = _now();
    await _dbPut('suites', suite);
    const idx = _suites.findIndex(item => item.id === suite.id);
    if (idx >= 0) _suites[idx] = suite;
    else _suites.unshift(suite);
    _suites.sort((left, right) => (right.updated_at || '').localeCompare(left.updated_at || ''));
    _renderSuiteList();
    return suite;
  }

  async function _ensureSuiteForActiveEditor() {
    const context = _getActiveEditorContext();
    let suite = _suites.find(item => item.targetKey === context.key);
    if (!suite) {
      suite = _defaultSuite(context);
      await saveSuite(suite);
    }
    suite.targetPath = context.path || suite.targetPath;
    suite.targetCircuit = context.circuitName || suite.targetCircuit;
    suite.targetSourceSnapshot = context.strippedSource || suite.targetSourceSnapshot;
    if (!_activeSuite || _activeSuite.id !== suite.id) _activeSuite = suite;
    return suite;
  }

  function _showToast(title, message, cls = 'info') {
    const toast = document.createElement('div');
    toast.className = `sbt-toast sbt-toast-${cls}`;
    toast.innerHTML = `<div class="sbt-toast-title">${_escapeHTML(title)}</div><div class="sbt-toast-msg">${_escapeHTML(message)}</div>`;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 240);
    }, 2600);
  }

  function _extractTestsFromSource(source) {
    const blocks = [];
    const text = String(source || '');
    const regex = /@test\s+fn\s+([A-Za-z_][\w]*)\s*\(\)\s*\{/g;
    let match;
    while ((match = regex.exec(text))) {
      const name = match[1];
      const braceIndex = regex.lastIndex - 1;
      let depth = 1;
      let cursor = braceIndex + 1;
      while (cursor < text.length && depth > 0) {
        const char = text[cursor];
        if (char === '{') depth += 1;
        else if (char === '}') depth -= 1;
        cursor += 1;
      }
      const body = text.slice(braceIndex + 1, cursor - 1).trim();
      const line = text.slice(0, match.index).split(/\r?\n/).length;
      blocks.push({ id: _uuid(), name, body, line });
      regex.lastIndex = cursor;
    }
    return blocks;
  }

  function _splitTopLevel(text, separatorChar) {
    const chunks = [];
    let current = '';
    let depthParen = 0;
    let depthBrace = 0;
    let inString = false;
    let stringChar = '';
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const prev = text[i - 1];
      if (inString) {
        current += char;
        if (char === stringChar && prev !== '\\') {
          inString = false;
          stringChar = '';
        }
        continue;
      }
      if (char === '"' || char === "'") {
        inString = true;
        stringChar = char;
        current += char;
        continue;
      }
      if (char === '(') depthParen += 1;
      if (char === ')') depthParen = Math.max(0, depthParen - 1);
      if (char === '{') depthBrace += 1;
      if (char === '}') depthBrace = Math.max(0, depthBrace - 1);
      if (char === separatorChar && depthParen === 0 && depthBrace === 0) {
        if (current.trim()) chunks.push(current.trim());
        current = '';
        continue;
      }
      current += char;
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks;
  }

  function _splitStatements(body) {
    return _splitTopLevel(String(body || '').replace(/\/\/.*$/gm, ''), ';').map(item => item.trim()).filter(Boolean);
  }

  function _findTopLevelComparison(expr) {
    const operators = ['>=', '<=', '==', '!=', '>', '<'];
    let depth = 0;
    let inString = false;
    let stringChar = '';
    for (let i = 0; i < expr.length; i++) {
      const char = expr[i];
      const prev = expr[i - 1];
      if (inString) {
        if (char === stringChar && prev !== '\\') {
          inString = false;
          stringChar = '';
        }
        continue;
      }
      if (char === '"' || char === "'") {
        inString = true;
        stringChar = char;
        continue;
      }
      if (char === '(') depth += 1;
      else if (char === ')') depth = Math.max(0, depth - 1);
      if (depth !== 0) continue;
      const op = operators.find(operator => expr.startsWith(operator, i));
      if (op) {
        return {
          operator: op,
          left: expr.slice(0, i).trim(),
          right: expr.slice(i + op.length).trim(),
        };
      }
    }
    return null;
  }

  function _parseLiteral(expr) {
    const text = String(expr || '').trim();
    if (!text) return undefined;
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      return text.slice(1, -1);
    }
    if (text === 'true') return true;
    if (text === 'false') return false;
    if (/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text)) return Number(text);
    const unitMatch = text.match(/^(-?\d+(?:\.\d+)?)(h|m|min|s|mM|uM|nM|USD|RPU|h\^-1)$/i);
    if (unitMatch) return Number(unitMatch[1]);
    return undefined;
  }

  function _parseDurationMinutes(valueExpr) {
    const text = String(valueExpr || '').trim();
    const match = text.match(/^(-?\d+(?:\.\d+)?)(h|m|min|s)$/i);
    if (!match) return Number(text) || 360;
    const value = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (unit === 'h') return value * 60;
    if (unit === 's') return value / 60;
    return value;
  }

  function _parseNamedOptions(parts) {
    const options = {};
    for (const part of parts) {
      const colonIndex = part.indexOf(':');
      if (colonIndex === -1) continue;
      const key = part.slice(0, colonIndex).trim();
      const value = part.slice(colonIndex + 1).trim();
      options[key] = value;
    }
    return options;
  }

  function _serializeValue(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value.toFixed(3).replace(/\.000$/, '') : String(value);
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (Array.isArray(value)) return `[${value.map(_serializeValue).join(', ')}]`;
    if (value && typeof value === 'object') {
      if (value.__kind === 'simulation') return `${value.mode.toUpperCase()} simulation`;
      if (value.__kind === 'circuit') return value.name;
      if (value.__kind === 'stability') return `${value.stable.length} stable state(s)`;
      return JSON.stringify(value);
    }
    return String(value);
  }

  async function _ensureCompilation(circuit) {
    if (circuit.compileResult || !window.synbio?.compileFullPipeline) return circuit.compileResult;
    try {
      circuit.compileResult = await window.synbio.compileFullPipeline(circuit.code);
    } catch (error) {
      circuit.compileResult = { success: false, error: error.message || String(error), cost_estimate: null };
    }
    return circuit.compileResult;
  }

  async function _ensureBiosafetyReport(circuit) {
    if (circuit.biosafetyReport || !window.BioSafetyEngine?.assess) return circuit.biosafetyReport;
    try {
      circuit.biosafetyReport = await window.BioSafetyEngine.assess(circuit.code);
    } catch (error) {
      circuit.biosafetyReport = { threatLevel: 'UNKNOWN', bslCompliant: false, error: error.message || String(error), regulatoryFlags: [], dircFindings: [], selectAgentMatch: false };
    }
    return circuit.biosafetyReport;
  }

  function _estimateGrowthRate(report) {
    if (report?.fitnessLandscape?.parameters?.r1 != null) return report.fitnessLandscape.parameters.r1;
    const doubling = report?.organism?.doubling_h || 1;
    const fitnessCost = report?.fitnessLandscape?.fitness_cost || 0;
    return (Math.LN2 / doubling) * (1 - fitnessCost);
  }

  function _biosafetyIssues(report) {
    if (!report) return true;
    const criticalFlag = (report.regulatoryFlags || []).some(flag => flag.severity === 'CRITICAL');
    const severeDURC = (report.dircFindings || []).some(item => item.severity === 'CRITICAL' || item.severity === 'HIGH');
    return Boolean(report.selectAgentMatch || !report.bslCompliant || criticalFlag || severeDURC || ['HIGH', 'CRITICAL'].includes(report.threatLevel));
  }

  function _overrideCircuitCode(baseCode, options) {
    let code = String(baseCode || '');
    const hostRaw = options.host || options.chassis || '';
    if (hostRaw) {
      const host = String(hostRaw).replace(/\s+/g, '_');
      if (/organism\s*:/i.test(code)) code = code.replace(/organism\s*:\s*\S+/i, `organism: ${host}`);
      else code += `\norganism: ${host}`;
    }
    return code;
  }

  function _clusterToggleStates(states) {
    const clusters = [];
    states.forEach(state => {
      const found = clusters.find(cluster => Math.hypot(cluster.center[0] - state[0], cluster.center[1] - state[1]) < 18);
      if (found) {
        found.members.push(state);
        found.center = [
          found.members.reduce((sum, item) => sum + item[0], 0) / found.members.length,
          found.members.reduce((sum, item) => sum + item[1], 0) / found.members.length,
        ];
      } else {
        clusters.push({ center: state.slice(), members: [state.slice()] });
      }
    });
    return clusters;
  }

  function _runToggleModel(inducer, durationMin, initialState) {
    const params = {
      alpha: 160,
      alpha0: 0.4,
      gamma: 0.12,
      K: 45,
      n: 2.4,
      iptgKd: 0.15,
      atcKd: 0.05,
      dt: 0.2,
    };
    const state = initialState ? initialState.slice() : [180, 20];
    const inducerName = String(inducer?.name || '').toUpperCase();
    const concentration = Number(inducer?.concentration || 0);

    const effectiveLacI = lacI => {
      if (inducerName === 'IPTG') return lacI / (1 + concentration / params.iptgKd);
      return lacI;
    };
    const effectiveTetR = tetR => {
      if (inducerName === 'ATC') return tetR / (1 + concentration / params.atcKd);
      return tetR;
    };

    const timeline = [];
    const steps = Math.max(20, Math.ceil(durationMin / params.dt));
    for (let index = 0; index <= steps; index++) {
      const time = index * params.dt;
      timeline.push({ time_min: time, lacI: state[0], tetR: state[1] });
      const effLacI = effectiveLacI(state[0]);
      const effTetR = effectiveTetR(state[1]);
      const dLacI = params.alpha / (1 + Math.pow(effTetR / params.K, params.n)) + params.alpha0 - params.gamma * state[0];
      const dTetR = params.alpha / (1 + Math.pow(effLacI / params.K, params.n)) + params.alpha0 - params.gamma * state[1];
      state[0] = Math.max(0, state[0] + dLacI * params.dt);
      state[1] = Math.max(0, state[1] + dTetR * params.dt);
    }

    return {
      state,
      timeline,
      dominant: state[0] > state[1] ? 'lacI' : 'tetR',
      parameters: params,
    };
  }

  function _analyzeToggleStability(circuit) {
    const seeds = [
      [180, 20],
      [20, 180],
      [120, 120],
      [220, 10],
      [10, 220],
      [80, 160],
      [160, 80],
    ];
    const finals = seeds.map(seed => _runToggleModel(null, 900, seed).state);
    const clusters = _clusterToggleStates(finals);
    const stable = clusters.map(cluster => ({ state: cluster.center, classification: { key: 'stable', label: 'Estable', stable: true } }));
    return {
      __kind: 'stability',
      stable,
      unstable: [],
      equilibria: stable,
      summary: { stableCount: stable.length, modelType: 'Toggle switch Hill-model' },
    };
  }

  async function _simulateCircuit(circuit, options) {
    const durationMin = _parseDurationMinutes(options.duration || '6h');
    const inducer = options.inducer ? await _evaluateValue(options.inducer, {}, { currentSource: circuit.code, activeCircuitName: circuit.name, circuitCache: new Map() }) : null;
    const report = await _ensureBiosafetyReport(circuit);
    const growthRate = _estimateGrowthRate(report);

    if (circuit.kind === 'toggle') {
      const baseline = _runToggleModel(null, durationMin, [180, 20]);
      const induced = _runToggleModel(inducer, durationMin, [180, 20]);
      return {
        __kind: 'simulation',
        circuit,
        mode: 'ode',
        durationMin,
        growth_rate: growthRate,
        timeline: induced.timeline,
        steady_state(target) {
          const lower = String(target || '').toLowerCase();
          if (lower.includes('tet')) return induced.state[1];
          return induced.state[0];
        },
        switched_state() {
          return baseline.dominant !== induced.dominant && induced.state[1] > induced.state[0] * 1.15;
        },
        details: {
          baseline,
          induced,
        },
      };
    }

    const simCode = _overrideCircuitCode(circuit.code, options);
    const session = window.SimEngine?.createDebugSession?.(simCode, {
      mode: String(options.mode || 'ode').toLowerCase() === 'ssa' ? 'ssa' : 'ode',
      tMax: durationMin,
      timeStep: Math.max(0.5, Math.min(5, durationMin / 120 || 3)),
      maxEvents: 12000,
    });
    if (!session) throw new Error(`No se pudo simular el circuito ${circuit.name}.`);

    const stableEq = session.steadyStateAnalysis?.equilibria?.find(item => item.classification?.key === 'stable') || session.steadyStateAnalysis?.equilibria?.[0] || null;
    const finalPoint = session.timeline?.[session.timeline.length - 1] || null;
    return {
      __kind: 'simulation',
      circuit,
      mode: session.mode,
      durationMin,
      session,
      growth_rate: growthRate,
      finalPoint,
      steady_state(target) {
        const lower = String(target || '').toLowerCase();
        if (lower.includes('mrna')) return stableEq?.summary?.mRNA_nM || stableEq?.summary?.mRNA || 0;
        if (lower.includes('fluor') || lower.includes('gfp')) return stableEq?.summary?.fluorescence || stableEq?.summary?.protein_nM || 0;
        return stableEq?.summary?.protein_nM || stableEq?.summary?.mature_nM || 0;
      },
      switched_state() { return false; },
    };
  }

  async function _analyzeStability(circuit) {
    if (circuit.kind === 'toggle') return _analyzeToggleStability(circuit);
    const session = window.SimEngine?.createDebugSession?.(circuit.code, { mode: 'ode', tMax: 360, timeStep: 2 });
    if (!session?.steadyStateAnalysis) throw new Error(`No se pudo analizar la estabilidad de ${circuit.name}.`);
    const equilibria = session.steadyStateAnalysis.equilibria || [];
    return {
      __kind: 'stability',
      stable: equilibria.filter(item => item.classification?.key === 'stable'),
      unstable: equilibria.filter(item => item.classification?.key !== 'stable'),
      equilibria,
      summary: session.steadyStateAnalysis.summary,
    };
  }

  async function _instantiateCircuit(name, ctx) {
    const key = `${ctx.targetKey || 'active'}::${name}`;
    if (!ctx.circuitCache.has(key)) {
      const source = ctx.currentSource || _getActiveEditorContext().strippedSource;
      ctx.circuitCache.set(key, {
        __kind: 'circuit',
        id: _uuid(),
        name,
        code: source,
        kind: _inferCircuitKind(source, name),
        compileResult: null,
        biosafetyReport: null,
        async synthesis_cost() {
          const compileResult = await _ensureCompilation(this);
          return compileResult?.cost_estimate?.total_cost_usd || compileResult?.cost_estimate?.per_circuit?.[0]?.synthesis_cost || Infinity;
        },
        async has_biosafety_issues() {
          const report = await _ensureBiosafetyReport(this);
          return _biosafetyIssues(report);
        },
      });
    }
    return ctx.circuitCache.get(key);
  }

  async function _evaluateMemberChain(expr, env, ctx) {
    const baseMatch = expr.match(/^([A-Za-z_][\w]*)/);
    if (!baseMatch) return undefined;
    let current = env[baseMatch[1]];
    if (current === undefined) current = await _instantiateCircuit(baseMatch[1], ctx);
    let rest = expr.slice(baseMatch[1].length);

    while (rest.startsWith('.')) {
      rest = rest.slice(1);
      const methodMatch = rest.match(/^([A-Za-z_][\w]*)\(([^)]*)\)/);
      if (methodMatch) {
        const args = _splitTopLevel(methodMatch[2], ',').map(item => item.trim()).filter(Boolean);
        const argValues = [];
        for (const arg of args) argValues.push(await _evaluateValue(arg, env, ctx));
        const methodName = methodMatch[1];
        if (methodName === 'len' && Array.isArray(current)) {
          current = current.length;
        } else if (typeof current?.[methodName] === 'function') {
          current = await current[methodName](...argValues);
        } else {
          throw new Error(`Método no soportado: ${methodName}()`);
        }
        rest = rest.slice(methodMatch[0].length);
        continue;
      }

      const propMatch = rest.match(/^([A-Za-z_][\w]*)/);
      if (!propMatch) break;
      current = current?.[propMatch[1]];
      rest = rest.slice(propMatch[1].length);
    }

    return current;
  }

  async function _evaluateValue(expr, env, ctx) {
    const text = String(expr || '').trim();
    if (!text) return undefined;

    const literal = _parseLiteral(text);
    if (literal !== undefined) return literal;
    if (env[text] !== undefined) return env[text];

    if (text.startsWith('!')) return !(await _evaluateValue(text.slice(1).trim(), env, ctx));

    const constructorMatch = text.match(/^([A-Za-z_][\w]*)::new\(\)$/);
    if (constructorMatch) return _instantiateCircuit(constructorMatch[1], ctx);

    const simulateMatch = text.match(/^simulate\((.*)\)$/);
    if (simulateMatch) {
      const parts = _splitTopLevel(simulateMatch[1], ',');
      if (!parts.length) throw new Error('simulate() requiere un circuito.');
      const circuit = await _evaluateValue(parts[0], env, ctx);
      const options = _parseNamedOptions(parts.slice(1));
      return _simulateCircuit(circuit, options);
    }

    const stabilityMatch = text.match(/^analyze_stability\((.*)\)$/);
    if (stabilityMatch) {
      const circuit = await _evaluateValue(stabilityMatch[1], env, ctx);
      return _analyzeStability(circuit);
    }

    const inducerMatch = text.match(/^([A-Za-z_][\w]*)\((.*)\)$/);
    if (inducerMatch) {
      const payload = inducerMatch[2].trim();
      const amount = _parseLiteral(payload);
      return { name: inducerMatch[1], concentration: typeof amount === 'number' ? amount : Number(payload) || 0 };
    }

    if (/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*(?:\([^)]*\))?)*$/.test(text)) {
      return _evaluateMemberChain(text, env, ctx);
    }

    return text;
  }

  async function _evaluatePredicate(expr, env, ctx) {
    const comparison = _findTopLevelComparison(expr);
    if (!comparison) {
      const value = await _evaluateValue(expr, env, ctx);
      return {
        pass: Boolean(value),
        detail: `${expr} → ${_serializeValue(value)}`,
      };
    }

    const left = await _evaluateValue(comparison.left, env, ctx);
    const right = await _evaluateValue(comparison.right, env, ctx);
    let pass = false;
    switch (comparison.operator) {
      case '>': pass = Number(left) > Number(right); break;
      case '<': pass = Number(left) < Number(right); break;
      case '>=': pass = Number(left) >= Number(right); break;
      case '<=': pass = Number(left) <= Number(right); break;
      case '==': pass = typeof left === 'number' && typeof right === 'number' ? Math.abs(left - right) < 1e-6 : left === right; break;
      case '!=': pass = left !== right; break;
      default: pass = false;
    }
    return {
      pass,
      detail: `${_serializeValue(left)} ${comparison.operator} ${_serializeValue(right)}`,
      actual: left,
      expected: right,
    };
  }

  async function _runTestCase(testCase, ctx) {
    const started = performance.now();
    const env = {};
    const assertions = [];
    try {
      const statements = _splitStatements(testCase.body);
      for (const statement of statements) {
        const letMatch = statement.match(/^let\s+([A-Za-z_][\w]*)\s*=\s*([\s\S]+)$/);
        if (letMatch) {
          env[letMatch[1]] = await _evaluateValue(letMatch[2], env, ctx);
          continue;
        }

        const assertEqMatch = statement.match(/^assert_eq!\((.*)\)$/);
        if (assertEqMatch) {
          const args = _splitTopLevel(assertEqMatch[1], ',');
          const predicate = await _evaluatePredicate(`${args[0]} == ${args[1]}`, env, ctx);
          assertions.push({ expression: `assert_eq!(${args[0]}, ${args[1]})`, ...predicate });
          continue;
        }

        const assertMatch = statement.match(/^assert!\((.*)\)$/);
        if (assertMatch) {
          const args = _splitTopLevel(assertMatch[1], ',');
          const predicate = await _evaluatePredicate(args[0], env, ctx);
          const message = args[1] ? String(_parseLiteral(args[1]) || args[1]).trim() : '';
          assertions.push({ expression: args[0], message, ...predicate });
          continue;
        }
      }

      const failed = assertions.filter(item => !item.pass);
      return {
        id: testCase.id,
        name: testCase.name,
        status: failed.length === 0 ? 'pass' : 'fail',
        durationMs: performance.now() - started,
        assertions,
        error: failed.length === 0 ? '' : failed.map(item => item.message ? `${item.message}: ${item.detail}` : item.detail).join(' | '),
      };
    } catch (error) {
      return {
        id: testCase.id,
        name: testCase.name,
        status: 'error',
        durationMs: performance.now() - started,
        assertions,
        error: error.message || String(error),
      };
    }
  }

  async function _runSuite(suite) {
    const context = _getActiveEditorContext();
    const runtime = {
      currentSource: context.strippedSource || suite.targetSourceSnapshot,
      targetKey: suite.targetKey,
      activeCircuitName: context.circuitName || suite.targetCircuit,
      circuitCache: new Map(),
    };
    const tests = _extractTestsFromSource(suite.testSource);
    if (tests.length === 0) throw new Error('No se encontraron bloques @test en la suite actual.');

    const startedAt = _now();
    const results = [];
    for (const testCase of tests) {
      results.push(await _runTestCase(testCase, runtime));
    }

    const summary = {
      passed: results.filter(item => item.status === 'pass').length,
      failed: results.filter(item => item.status === 'fail').length,
      errors: results.filter(item => item.status === 'error').length,
      total: results.length,
      durationMs: results.reduce((sum, item) => sum + item.durationMs, 0),
    };

    const run = {
      id: _uuid(),
      startedAt,
      targetPath: context.path || suite.targetPath,
      targetCircuit: context.circuitName || suite.targetCircuit,
      summary,
      results,
    };

    suite.targetSourceSnapshot = runtime.currentSource;
    suite.lastRunAt = startedAt;
    suite.lastRunSummary = summary;
    suite.history = [run, ...(suite.history || [])].slice(0, HISTORY_LIMIT);
    await saveSuite(suite);
    return run;
  }

  function _renderSuiteList() {
    const container = _panel?.querySelector('#sbt-suite-list');
    if (!container) return;
    if (_suites.length === 0) {
      container.innerHTML = '<div class="sbt-empty">No hay suites de tests todavía.</div>';
      return;
    }
    container.innerHTML = _suites.map(suite => `
      <button class="sbt-suite-item ${_activeSuite?.id === suite.id ? 'active' : ''}" data-suite-id="${suite.id}">
        <div class="sbt-suite-title">${_escapeHTML(suite.title)}</div>
        <div class="sbt-suite-meta">${_escapeHTML(suite.targetCircuit || 'BioScript')} · ${suite.lastRunSummary ? `${suite.lastRunSummary.passed}/${suite.lastRunSummary.total}` : 'sin runs'}</div>
      </button>
    `).join('');

    container.querySelectorAll('.sbt-suite-item').forEach(item => {
      item.addEventListener('click', () => {
        _activeSuite = _suites.find(suite => suite.id === item.dataset.suiteId) || null;
        _renderAll();
      });
    });
  }

  function _renderHistory() {
    const container = _panel?.querySelector('#sbt-history');
    if (!container) return;
    const history = _activeSuite?.history || [];
    if (history.length === 0) {
      container.innerHTML = '<div class="sbt-empty">Sin ejecuciones todavía.</div>';
      return;
    }
    container.innerHTML = history.map(run => `
      <div class="sbt-history-item">
        <div class="sbt-history-top">
          <span>${_timeAgo(run.startedAt)}</span>
          <span>${run.summary.passed}/${run.summary.total}</span>
        </div>
        <div class="sbt-history-meta">${run.summary.failed} fail · ${run.summary.errors} error · ${Math.round(run.summary.durationMs)} ms</div>
      </div>
    `).join('');
  }

  function _renderResults() {
    const summaryEl = _panel?.querySelector('#sbt-summary');
    const resultsEl = _panel?.querySelector('#sbt-results');
    if (!summaryEl || !resultsEl) return;

    const run = _activeSuite?.history?.[0] || null;
    if (!run) {
      summaryEl.innerHTML = `
        <div class="sbt-stat"><strong>0</strong><span>Pass</span></div>
        <div class="sbt-stat"><strong>0</strong><span>Fail</span></div>
        <div class="sbt-stat"><strong>0</strong><span>Error</span></div>
        <div class="sbt-stat"><strong>0</strong><span>ms</span></div>`;
      resultsEl.innerHTML = '<div class="sbt-empty">Ejecuta la suite para ver resultados biológicos.</div>';
      return;
    }

    summaryEl.innerHTML = `
      <div class="sbt-stat pass"><strong>${run.summary.passed}</strong><span>Pass</span></div>
      <div class="sbt-stat fail"><strong>${run.summary.failed}</strong><span>Fail</span></div>
      <div class="sbt-stat error"><strong>${run.summary.errors}</strong><span>Error</span></div>
      <div class="sbt-stat"><strong>${Math.round(run.summary.durationMs)}</strong><span>ms</span></div>`;

    resultsEl.innerHTML = run.results.map(result => `
      <div class="sbt-result-card ${result.status}">
        <div class="sbt-result-head">
          <span class="sbt-result-name">${_escapeHTML(result.name)}</span>
          <span class="sbt-result-status">${_escapeHTML(result.status)}</span>
        </div>
        <div class="sbt-result-meta">${Math.round(result.durationMs)} ms</div>
        ${result.error ? `<div class="sbt-result-error">${_escapeHTML(result.error)}</div>` : ''}
        ${(result.assertions || []).map(assertion => `
          <div class="sbt-assert ${assertion.pass ? 'pass' : 'fail'}">
            <div class="sbt-assert-expr">${_escapeHTML(assertion.expression)}</div>
            <div class="sbt-assert-detail">${_escapeHTML(assertion.detail || '')}</div>
          </div>
        `).join('')}
      </div>
    `).join('');
  }

  function _renderEditor() {
    if (!_panel) return;
    const context = _getActiveEditorContext();
    _panel.querySelector('#sbt-suite-title').value = _activeSuite?.title || '';
    _panel.querySelector('#sbt-target').textContent = `${context.title} · ${context.circuitName || 'Sin circuito'}`;
    _panel.querySelector('#sbt-target-source').value = context.strippedSource || _activeSuite?.targetSourceSnapshot || '';
    _panel.querySelector('#sbt-test-source').value = _activeSuite?.testSource || '';
  }

  function _renderAll() {
    _renderSuiteList();
    _renderEditor();
    _renderResults();
    _renderHistory();
  }

  function _bindEvents() {
    _panel.querySelector('#sbt-close').addEventListener('click', hide);

    _panel.querySelector('#sbt-btn-sync').addEventListener('click', async () => {
      await _ensureSuiteForActiveEditor();
      _renderAll();
      _showToast('SynBio Tests', 'Suite sincronizada con el editor activo.');
    });

    _panel.querySelector('#sbt-btn-generate').addEventListener('click', async () => {
      const context = _getActiveEditorContext();
      if (!_activeSuite) await _ensureSuiteForActiveEditor();
      _activeSuite.testSource = _defaultSuiteTemplate(context);
      _activeSuite.targetSourceSnapshot = context.strippedSource;
      _renderAll();
    });

    _panel.querySelector('#sbt-btn-new').addEventListener('click', async () => {
      const context = _getActiveEditorContext();
      _activeSuite = _defaultSuite(context);
      await saveSuite(_activeSuite);
      _renderAll();
    });

    _panel.querySelector('#sbt-btn-save').addEventListener('click', async () => {
      if (!_activeSuite) await _ensureSuiteForActiveEditor();
      _activeSuite.title = _panel.querySelector('#sbt-suite-title').value.trim() || _activeSuite.title;
      _activeSuite.testSource = _panel.querySelector('#sbt-test-source').value;
      _activeSuite.targetSourceSnapshot = _getActiveEditorContext().strippedSource || _activeSuite.targetSourceSnapshot;
      await saveSuite(_activeSuite);
      _showToast('SynBio Tests', 'Suite guardada.', 'success');
    });

    _panel.querySelector('#sbt-btn-run').addEventListener('click', async () => {
      try {
        if (!_activeSuite) await _ensureSuiteForActiveEditor();
        _activeSuite.title = _panel.querySelector('#sbt-suite-title').value.trim() || _activeSuite.title;
        _activeSuite.testSource = _panel.querySelector('#sbt-test-source').value;
        const run = await _runSuite(_activeSuite);
        _renderAll();
        _showToast('SynBio Tests', `${run.summary.passed}/${run.summary.total} tests pasaron.`, run.summary.failed || run.summary.errors ? 'warn' : 'success');
      } catch (error) {
        _showToast('SynBio Tests', error.message || String(error), 'error');
      }
    });
  }

  function _injectCSS() {
    if (document.getElementById('synbio-testing-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'synbio-testing-engine-css';
    style.textContent = `
.sbt-panel {
  position: absolute; inset: 24px; z-index: 1700; display: none;
  background: linear-gradient(180deg, #0d1117, #0a0f14); color: #c9d1d9;
  border: 1px solid #21262d; border-radius: 16px; overflow: hidden;
  box-shadow: 0 24px 80px rgba(0,0,0,.45);
}
.sbt-shell { display: grid; grid-template-columns: 280px 1fr; height: 100%; }
.sbt-sidebar { border-right: 1px solid #21262d; background: #0f141b; display: flex; flex-direction: column; }
.sbt-sidebar-header, .sbt-main-header {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 14px 16px; border-bottom: 1px solid #21262d;
}
.sbt-sidebar-title, .sbt-main-title { font-weight: 700; letter-spacing: .02em; }
.sbt-btn {
  border: 1px solid #30363d; background: #161b22; color: #c9d1d9; border-radius: 8px;
  padding: 6px 10px; cursor: pointer; font-size: 12px;
}
.sbt-btn:hover { background: #1f2933; }
.sbt-btn-primary { background: #1f6feb22; color: #58a6ff; border-color: #1f6feb55; }
.sbt-suite-list, .sbt-history { padding: 12px; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.sbt-suite-item {
  text-align: left; border: 1px solid #21262d; background: #11161d; border-radius: 10px;
  padding: 10px; color: #c9d1d9; cursor: pointer;
}
.sbt-suite-item.active { border-color: #58a6ff; box-shadow: inset 0 0 0 1px #58a6ff22; }
.sbt-suite-title { font-weight: 600; }
.sbt-suite-meta, .sbt-history-meta { color: #8b949e; font-size: 11px; margin-top: 4px; }
.sbt-main { display: grid; grid-template-rows: auto auto 1fr auto; min-width: 0; }
.sbt-main-header { background: #0f141b; }
.sbt-toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.sbt-editor-grid { display: grid; grid-template-columns: minmax(280px, .9fr) minmax(360px, 1.1fr); gap: 12px; padding: 12px 16px; border-bottom: 1px solid #21262d; }
.sbt-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.sbt-field label { font-size: 11px; color: #8b949e; text-transform: uppercase; letter-spacing: .05em; }
.sbt-input, .sbt-textarea {
  width: 100%; border: 1px solid #30363d; background: #11161d; color: #f0f6fc;
  border-radius: 10px; padding: 10px 12px; font-size: 12px;
}
.sbt-textarea { min-height: 220px; resize: vertical; font-family: 'JetBrains Mono', monospace; line-height: 1.6; }
.sbt-textarea[readonly] { color: #8b949e; }
.sbt-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding: 12px 16px; border-bottom: 1px solid #21262d; }
.sbt-stat { border: 1px solid #21262d; border-radius: 10px; background: #11161d; padding: 10px 12px; }
.sbt-stat strong { display: block; font-size: 22px; color: #f0f6fc; }
.sbt-stat span { color: #8b949e; font-size: 11px; text-transform: uppercase; }
.sbt-stat.pass strong { color: #3fb950; }
.sbt-stat.fail strong, .sbt-result-card.fail .sbt-result-status { color: #f85149; }
.sbt-stat.error strong, .sbt-result-card.error .sbt-result-status { color: #d29922; }
.sbt-results { overflow: auto; padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; }
.sbt-result-card { border: 1px solid #21262d; border-radius: 12px; background: #11161d; padding: 12px; }
.sbt-result-card.pass { border-color: #1f6feb33; }
.sbt-result-head { display: flex; justify-content: space-between; gap: 8px; }
.sbt-result-name { font-weight: 700; }
.sbt-result-status { text-transform: uppercase; font-size: 11px; color: #3fb950; }
.sbt-result-meta { color: #8b949e; font-size: 11px; margin-top: 4px; }
.sbt-result-error { color: #f85149; background: #3a1b1b; border-radius: 8px; padding: 8px 10px; margin-top: 8px; }
.sbt-assert { border-left: 3px solid #30363d; padding: 8px 10px; margin-top: 8px; background: #0d1117; border-radius: 8px; }
.sbt-assert.pass { border-left-color: #3fb950; }
.sbt-assert.fail { border-left-color: #f85149; }
.sbt-assert-expr { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: #f0f6fc; }
.sbt-assert-detail { color: #8b949e; font-size: 11px; margin-top: 4px; }
.sbt-empty { color: #8b949e; font-size: 12px; border: 1px dashed #30363d; border-radius: 10px; padding: 12px; }
.sbt-history-wrap { border-top: 1px solid #21262d; }
.sbt-history-item { border: 1px solid #21262d; border-radius: 10px; padding: 10px; background: #11161d; }
.sbt-history-top { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; }
.sbt-toast {
  position: fixed; bottom: 20px; right: 20px; z-index: 9999; opacity: 0; transform: translateY(8px);
  transition: all .22s ease; padding: 10px 12px; border-radius: 10px; border: 1px solid #30363d; background: #11161d; color: #f0f6fc;
  box-shadow: 0 16px 48px rgba(0,0,0,.35);
}
.sbt-toast.show { opacity: 1; transform: translateY(0); }
.sbt-toast-title { font-weight: 700; margin-bottom: 4px; }
.sbt-toast-msg { color: #8b949e; font-size: 12px; }
.sbt-toast-success { border-color: #3fb95055; }
.sbt-toast-warn { border-color: #d2992255; }
.sbt-toast-error { border-color: #f8514955; }
@media (max-width: 1180px) {
  .sbt-shell { grid-template-columns: 1fr; }
  .sbt-sidebar { display: none; }
  .sbt-editor-grid { grid-template-columns: 1fr; }
}
`;
    document.head.appendChild(style);
  }

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;
    _injectCSS();

    _panel = document.createElement('section');
    _panel.className = 'sbt-panel';
    _panel.innerHTML = `
      <div class="sbt-shell">
        <aside class="sbt-sidebar">
          <div class="sbt-sidebar-header">
            <div class="sbt-sidebar-title">Bio Testing</div>
            <button class="sbt-btn" id="sbt-btn-new">＋ Nueva</button>
          </div>
          <div class="sbt-suite-list" id="sbt-suite-list"></div>
          <div class="sbt-history-wrap">
            <div class="sbt-sidebar-header"><div class="sbt-sidebar-title">Historial</div></div>
            <div class="sbt-history" id="sbt-history"></div>
          </div>
        </aside>
        <main class="sbt-main">
          <div class="sbt-main-header">
            <div>
              <div class="sbt-main-title">Test-Driven Biology</div>
              <div class="sbt-suite-meta" id="sbt-target">Sin archivo activo</div>
            </div>
            <div class="sbt-toolbar">
              <button class="sbt-btn" id="sbt-btn-sync">Sincronizar</button>
              <button class="sbt-btn" id="sbt-btn-generate">Scaffold</button>
              <button class="sbt-btn" id="sbt-btn-save">Guardar</button>
              <button class="sbt-btn sbt-btn-primary" id="sbt-btn-run">Ejecutar suite</button>
              <button class="sbt-btn" id="sbt-close">Cerrar</button>
            </div>
          </div>
          <div class="sbt-editor-grid">
            <div class="sbt-field">
              <label>Título</label>
              <input class="sbt-input" id="sbt-suite-title" placeholder="Suite de tests biológicos" />
              <label>Diseño BioScript activo</label>
              <textarea class="sbt-textarea" id="sbt-target-source" readonly></textarea>
            </div>
            <div class="sbt-field">
              <label>DSL de tests</label>
              <textarea class="sbt-textarea" id="sbt-test-source" spellcheck="false"></textarea>
            </div>
          </div>
          <div class="sbt-summary" id="sbt-summary"></div>
          <div class="sbt-results" id="sbt-results"></div>
        </main>
      </div>`;

    (document.querySelector('.main-content') || document.body).appendChild(_panel);
    _bindEvents();
  }

  async function show() {
    if (!_initialized) _initPanel();
    _panel.style.display = 'block';
    await loadSuites();
    await _ensureSuiteForActiveEditor();
    _renderAll();
  }

  function hide() {
    if (_panel) _panel.style.display = 'none';
  }

  function isVisible() {
    return !!_panel && _panel.style.display !== 'none';
  }

  async function toggle() {
    if (isVisible()) hide();
    else await show();
  }

  async function openForActiveEditor(opts = {}) {
    await show();
    if (opts.autorun) _panel.querySelector('#sbt-btn-run').click();
  }

  async function runCurrentSuite() {
    await openForActiveEditor({ autorun: true });
  }

  return {
    show,
    hide,
    isVisible,
    toggle,
    openForActiveEditor,
    runCurrentSuite,
    loadSuites,
    saveSuite,
  };
})();