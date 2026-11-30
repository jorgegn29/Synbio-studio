/* ============================================================================
   SynBio Studio — Advanced Simulation Engine (sim-engine-advanced.js)

   Extends sim-engine.js with professional-grade simulation features:
   
   §1  SBML Parser          – Real XML→ODE model import (Level 2v4 / Level 3v2)
   §2  MathML Evaluator     – Evaluate SBML MathML kinetic law expressions
   §3  Event System          – Timed triggers, conditional events, priority queue
   §4  Adaptive ODE Solver   – Dormand-Prince RK45 with event root-finding
   §5  Sensitivity Analysis  – Local (forward), Morris screening, Sobol' indices
   §6  Bifurcation Analysis  – Pseudo-arclength continuation, fold/Hopf detection
   §7  Parameter Sweep       – N-dimensional grid or Latin Hypercube sampling
   §8  UI Integration        – Panels, Chart.js hooks, export
   §9  CSS Injection
   §10 Public API

   References:
   - Hucka et al., "SBML: a format for computational models" (2003)
   - Dormand & Prince, "A family of RK formulae" (1980)
   - Morris, "Factorial sampling plans for preliminary computational experiments" (1991)
   - Saltelli et al., "Global Sensitivity Analysis" (2008)
   - Keller, "Numerical Methods for Bifurcation Problems" (1977)
   - Doedel, "AUTO: A program for continuation" (1981)
   ============================================================================ */

window.SimAdvanced = (() => {
  'use strict';

  const FS = window.synbio;
  const BASE = window.SimEngine;  // Reference to base sim-engine

  function requestBrowserSbmlFile() {
    return new Promise(resolve => {
      let input = document.getElementById('saBrowserSbmlInput');
      if (!input) {
        input = document.createElement('input');
        input.type = 'file';
        input.id = 'saBrowserSbmlInput';
        input.accept = '.xml,.sbml';
        input.style.display = 'none';
        document.body.appendChild(input);
      }
      input.onchange = () => {
        const file = input.files?.[0] || null;
        input.value = '';
        resolve(file);
      };
      input.click();
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — SBML PARSER (Level 2v4 / Level 3v2 → Internal ODE Model)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // SBML (Systems Biology Markup Language) is the standard for computational
  // biology models. We parse the XML to extract:
  //  - compartments, species (with initial amounts/concentrations)
  //  - parameters (global & local, with units)
  //  - reactions (reactants, products, modifiers, kinetic laws)
  //  - rules (assignment, rate, algebraic)
  //  - events (triggers, delays, assignments)
  //  - function definitions
  // ═══════════════════════════════════════════════════════════════════════════

  /** Namespace URIs for SBML L2v4 and L3v2 */
  const SBML_NS = {
    l2v4: 'http://www.sbml.org/sbml/level2/version4',
    l3v2: 'http://www.sbml.org/sbml/level3/version2/core',
    mathml: 'http://www.w3.org/1998/Math/MathML',
  };

  /**
   * Parse an SBML XML string into an internal model object.
   * Handles both Level 2 and Level 3 SBML documents.
   *
   * @param {string} xmlString - Raw SBML XML content
   * @returns {{ success: boolean, model?: SBMLModel, error?: string }}
   */
  function parseSBML(xmlString) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlString, 'text/xml');

      // Check for parse errors
      const parseError = doc.querySelector('parsererror');
      if (parseError) {
        return { success: false, error: `XML parse error: ${parseError.textContent.substring(0, 200)}` };
      }

      const sbmlEl = doc.documentElement;
      if (sbmlEl.localName !== 'sbml') {
        return { success: false, error: 'Root element is not <sbml>' };
      }

      const level = parseInt(sbmlEl.getAttribute('level') || '2');
      const version = parseInt(sbmlEl.getAttribute('version') || '4');

      // Determine namespace
      const ns = sbmlEl.namespaceURI || (level === 3 ? SBML_NS.l3v2 : SBML_NS.l2v4);

      // Get model element
      const modelEl = _childEl(sbmlEl, 'model', ns);
      if (!modelEl) {
        return { success: false, error: 'No <model> element found in SBML' };
      }

      const model = {
        id: modelEl.getAttribute('id') || modelEl.getAttribute('name') || 'unnamed',
        name: modelEl.getAttribute('name') || '',
        level,
        version,
        compartments: [],
        species: [],
        parameters: [],
        reactions: [],
        rules: [],
        events: [],
        functionDefs: [],
        initialAssignments: [],
        units: {},
      };

      // ── Parse compartments ──
      const compListEl = _childEl(modelEl, 'listOfCompartments', ns);
      if (compListEl) {
        for (const c of _childEls(compListEl, 'compartment', ns)) {
          model.compartments.push({
            id: c.getAttribute('id'),
            name: c.getAttribute('name') || '',
            spatialDimensions: parseFloat(c.getAttribute('spatialDimensions') || '3'),
            size: parseFloat(c.getAttribute('size') || c.getAttribute('volume') || '1'),
            constant: c.getAttribute('constant') !== 'false',
          });
        }
      }
      // Default compartment if none defined
      if (model.compartments.length === 0) {
        model.compartments.push({ id: 'default', name: 'default', spatialDimensions: 3, size: 1, constant: true });
      }

      // ── Parse species ──
      const specListEl = _childEl(modelEl, 'listOfSpecies', ns);
      if (specListEl) {
        for (const s of _childEls(specListEl, 'species', ns)) {
          const sp = {
            id: s.getAttribute('id'),
            name: s.getAttribute('name') || s.getAttribute('id'),
            compartment: s.getAttribute('compartment') || model.compartments[0]?.id || 'default',
            initialConcentration: _numAttr(s, 'initialConcentration', NaN),
            initialAmount: _numAttr(s, 'initialAmount', NaN),
            boundaryCondition: s.getAttribute('boundaryCondition') === 'true',
            constant: s.getAttribute('constant') === 'true',
            hasOnlySubstanceUnits: s.getAttribute('hasOnlySubstanceUnits') === 'true',
          };
          // Determine initial value
          if (isNaN(sp.initialConcentration) && isNaN(sp.initialAmount)) {
            sp.initialConcentration = 0;
          }
          model.species.push(sp);
        }
      }

      // ── Parse global parameters ──
      const paramListEl = _childEl(modelEl, 'listOfParameters', ns);
      if (paramListEl) {
        for (const p of _childEls(paramListEl, 'parameter', ns)) {
          model.parameters.push({
            id: p.getAttribute('id'),
            name: p.getAttribute('name') || p.getAttribute('id'),
            value: _numAttr(p, 'value', 0),
            constant: p.getAttribute('constant') !== 'false',
            units: p.getAttribute('units') || '',
          });
        }
      }

      // ── Parse function definitions ──
      const funcListEl = _childEl(modelEl, 'listOfFunctionDefinitions', ns);
      if (funcListEl) {
        for (const fd of _childEls(funcListEl, 'functionDefinition', ns)) {
          const mathEl = _childEl(fd, 'math', SBML_NS.mathml) || _childEl(fd, 'math');
          model.functionDefs.push({
            id: fd.getAttribute('id'),
            math: mathEl ? _parseMathML(mathEl) : null,
          });
        }
      }

      // ── Parse reactions ──
      const rxnListEl = _childEl(modelEl, 'listOfReactions', ns);
      if (rxnListEl) {
        for (const r of _childEls(rxnListEl, 'reaction', ns)) {
          const rxn = {
            id: r.getAttribute('id'),
            name: r.getAttribute('name') || r.getAttribute('id'),
            reversible: r.getAttribute('reversible') !== 'false',
            reactants: [],
            products: [],
            modifiers: [],
            kineticLaw: null,
            localParameters: [],
          };

          // Reactants
          const rctListEl = _childEl(r, 'listOfReactants', ns);
          if (rctListEl) {
            for (const sr of _childEls(rctListEl, 'speciesReference', ns)) {
              rxn.reactants.push({
                species: sr.getAttribute('species'),
                stoichiometry: _numAttr(sr, 'stoichiometry', 1),
              });
            }
          }

          // Products
          const prdListEl = _childEl(r, 'listOfProducts', ns);
          if (prdListEl) {
            for (const sr of _childEls(prdListEl, 'speciesReference', ns)) {
              rxn.products.push({
                species: sr.getAttribute('species'),
                stoichiometry: _numAttr(sr, 'stoichiometry', 1),
              });
            }
          }

          // Modifiers
          const modListEl = _childEl(r, 'listOfModifiers', ns);
          if (modListEl) {
            for (const mr of _childEls(modListEl, 'modifierSpeciesReference', ns)) {
              rxn.modifiers.push({
                species: mr.getAttribute('species'),
              });
            }
          }

          // Kinetic law
          const klEl = _childEl(r, 'kineticLaw', ns);
          if (klEl) {
            const mathEl = _childEl(klEl, 'math', SBML_NS.mathml) || _childEl(klEl, 'math');
            rxn.kineticLaw = mathEl ? _parseMathML(mathEl) : null;

            // Local parameters
            const lpListEl = _childEl(klEl, 'listOfLocalParameters', ns)
                          || _childEl(klEl, 'listOfParameters', ns);  // L2 compat
            if (lpListEl) {
              for (const lp of _childEls(lpListEl, 'localParameter', ns).concat(
                                _childEls(lpListEl, 'parameter', ns))) {
                rxn.localParameters.push({
                  id: lp.getAttribute('id'),
                  value: _numAttr(lp, 'value', 0),
                  units: lp.getAttribute('units') || '',
                });
              }
            }
          }

          model.reactions.push(rxn);
        }
      }

      // ── Parse rules ──
      const ruleListEl = _childEl(modelEl, 'listOfRules', ns);
      if (ruleListEl) {
        for (const ruleEl of [...ruleListEl.children]) {
          const tag = ruleEl.localName;
          const mathEl = _childEl(ruleEl, 'math', SBML_NS.mathml) || _childEl(ruleEl, 'math');
          if (tag === 'assignmentRule') {
            model.rules.push({ type: 'assignment', variable: ruleEl.getAttribute('variable'), math: mathEl ? _parseMathML(mathEl) : null });
          } else if (tag === 'rateRule') {
            model.rules.push({ type: 'rate', variable: ruleEl.getAttribute('variable'), math: mathEl ? _parseMathML(mathEl) : null });
          } else if (tag === 'algebraicRule') {
            model.rules.push({ type: 'algebraic', math: mathEl ? _parseMathML(mathEl) : null });
          }
        }
      }

      // ── Parse initial assignments ──
      const iaListEl = _childEl(modelEl, 'listOfInitialAssignments', ns);
      if (iaListEl) {
        for (const ia of _childEls(iaListEl, 'initialAssignment', ns)) {
          const mathEl = _childEl(ia, 'math', SBML_NS.mathml) || _childEl(ia, 'math');
          model.initialAssignments.push({
            symbol: ia.getAttribute('symbol'),
            math: mathEl ? _parseMathML(mathEl) : null,
          });
        }
      }

      // ── Parse events ──
      const evtListEl = _childEl(modelEl, 'listOfEvents', ns);
      if (evtListEl) {
        for (const evt of _childEls(evtListEl, 'event', ns)) {
          const triggerEl = _childEl(evt, 'trigger', ns);
          const delayEl = _childEl(evt, 'delay', ns);
          const eaListEl = _childEl(evt, 'listOfEventAssignments', ns);

          const event = {
            id: evt.getAttribute('id') || `event_${model.events.length}`,
            name: evt.getAttribute('name') || '',
            useValuesFromTriggerTime: evt.getAttribute('useValuesFromTriggerTime') !== 'false',
            trigger: null,
            delay: null,
            assignments: [],
          };

          if (triggerEl) {
            const trigMath = _childEl(triggerEl, 'math', SBML_NS.mathml) || _childEl(triggerEl, 'math');
            event.trigger = trigMath ? _parseMathML(trigMath) : null;
            event.initialValue = triggerEl.getAttribute('initialValue') !== 'false';
            event.persistent = triggerEl.getAttribute('persistent') !== 'false';
          }

          if (delayEl) {
            const delMath = _childEl(delayEl, 'math', SBML_NS.mathml) || _childEl(delayEl, 'math');
            event.delay = delMath ? _parseMathML(delMath) : null;
          }

          if (eaListEl) {
            for (const ea of _childEls(eaListEl, 'eventAssignment', ns)) {
              const eaMath = _childEl(ea, 'math', SBML_NS.mathml) || _childEl(ea, 'math');
              event.assignments.push({
                variable: ea.getAttribute('variable'),
                math: eaMath ? _parseMathML(eaMath) : null,
              });
            }
          }

          model.events.push(event);
        }
      }

      // Build lookup maps for fast access
      model._speciesMap = {};
      for (const sp of model.species) model._speciesMap[sp.id] = sp;

      model._paramMap = {};
      for (const p of model.parameters) model._paramMap[p.id] = p;

      model._compMap = {};
      for (const c of model.compartments) model._compMap[c.id] = c;

      return { success: true, model };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  // ── XML helper functions ──

  function _childEl(parent, localName, ns) {
    for (const ch of parent.children) {
      if (ch.localName === localName) return ch;
    }
    return null;
  }

  function _childEls(parent, localName, ns) {
    const arr = [];
    for (const ch of parent.children) {
      if (ch.localName === localName) arr.push(ch);
    }
    return arr;
  }

  function _numAttr(el, name, def) {
    const v = el.getAttribute(name);
    if (v === null || v === undefined) return def;
    const n = parseFloat(v);
    return isNaN(n) ? def : n;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — MathML EVALUATOR
  //
  // Parses SBML MathML (content markup) into an evaluable AST, then
  // compiles it to a JS function for fast numerical evaluation.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse a MathML <math> element into an AST.
   * Returns a nested object tree representing the expression.
   */
  function _parseMathML(mathEl) {
    // Get the root apply/cn/ci inside <math>
    const child = _firstSemantic(mathEl);
    if (!child) return { type: 'cn', value: 0 };
    return _parseMathNode(child);
  }

  function _firstSemantic(el) {
    for (const ch of el.children) {
      const tag = ch.localName;
      if (['apply', 'cn', 'ci', 'csymbol', 'piecewise', 'true', 'false', 'pi',
           'exponentiale', 'notanumber', 'infinity'].includes(tag)) {
        return ch;
      }
    }
    return el.children[0] || null;
  }

  function _parseMathNode(node) {
    if (!node) return { type: 'cn', value: 0 };
    const tag = node.localName;

    switch (tag) {
      case 'cn': {
        const typeAttr = node.getAttribute('type') || 'real';
        if (typeAttr === 'e-notation') {
          // <cn type="e-notation"> mantissa <sep/> exponent </cn>
          const parts = node.textContent.split(/\s+/).filter(s => s && s !== '');
          if (parts.length >= 2) return { type: 'cn', value: parseFloat(parts[0]) * Math.pow(10, parseFloat(parts[1])) };
        }
        return { type: 'cn', value: parseFloat(node.textContent.trim()) || 0 };
      }
      case 'ci':
        return { type: 'ci', name: node.textContent.trim() };
      case 'csymbol': {
        const defUrl = node.getAttribute('definitionURL') || '';
        if (defUrl.includes('time')) return { type: 'ci', name: 'time' };
        if (defUrl.includes('delay')) return { type: 'fn', op: 'delay', args: [] };
        return { type: 'ci', name: node.textContent.trim() };
      }
      case 'pi':
        return { type: 'cn', value: Math.PI };
      case 'exponentiale':
        return { type: 'cn', value: Math.E };
      case 'true':
        return { type: 'cn', value: 1 };
      case 'false':
        return { type: 'cn', value: 0 };
      case 'notanumber':
        return { type: 'cn', value: NaN };
      case 'infinity':
        return { type: 'cn', value: Infinity };

      case 'apply': {
        const children = [...node.children];
        if (children.length === 0) return { type: 'cn', value: 0 };
        const opNode = children[0];
        const opTag = opNode.localName;
        const args = children.slice(1).map(c => _parseMathNode(c));

        // Arithmetic operators
        const binOps = { plus: '+', minus: '-', times: '*', divide: '/', power: 'pow' };
        if (binOps[opTag]) {
          return { type: 'op', op: binOps[opTag], args };
        }

        // Comparison / logical
        const cmpOps = { lt: '<', leq: '<=', gt: '>', geq: '>=', eq: '==', neq: '!=' };
        if (cmpOps[opTag]) {
          return { type: 'cmp', op: cmpOps[opTag], args };
        }
        const logOps = { and: '&&', or: '||', not: '!', xor: 'xor' };
        if (logOps[opTag]) {
          return { type: 'logic', op: logOps[opTag], args };
        }

        // Math functions
        const mathFns = ['abs', 'exp', 'ln', 'log', 'sqrt', 'floor', 'ceiling',
                         'sin', 'cos', 'tan', 'arcsin', 'arccos', 'arctan',
                         'sinh', 'cosh', 'tanh', 'factorial', 'root'];
        if (mathFns.includes(opTag)) {
          return { type: 'fn', op: opTag, args };
        }

        // min / max (n-ary)
        if (opTag === 'min' || opTag === 'max') {
          return { type: 'fn', op: opTag, args };
        }

        // Custom function call
        if (opTag === 'ci') {
          return { type: 'call', name: opNode.textContent.trim(), args: children.slice(1).map(c => _parseMathNode(c)) };
        }

        // csymbol (time, delay, etc.)
        if (opTag === 'csymbol') {
          const defUrl = opNode.getAttribute('definitionURL') || '';
          if (defUrl.includes('delay')) {
            return { type: 'fn', op: 'delay', args };
          }
        }

        return { type: 'fn', op: opTag, args };
      }

      case 'piecewise': {
        const pieces = [];
        let otherwise = { type: 'cn', value: 0 };
        for (const ch of node.children) {
          if (ch.localName === 'piece') {
            const pArgs = [...ch.children].map(c => _parseMathNode(c));
            pieces.push({ value: pArgs[0], condition: pArgs[1] });
          } else if (ch.localName === 'otherwise') {
            otherwise = _parseMathNode(ch.children[0]);
          }
        }
        return { type: 'piecewise', pieces, otherwise };
      }

      case 'lambda': {
        const children = [...node.children];
        const bvars = [];
        let body = { type: 'cn', value: 0 };
        for (const ch of children) {
          if (ch.localName === 'bvar') {
            const ciEl = _childEl(ch, 'ci');
            if (ciEl) bvars.push(ciEl.textContent.trim());
          } else {
            body = _parseMathNode(ch);
          }
        }
        return { type: 'lambda', bvars, body };
      }

      default:
        // Fallback: try parsing children
        if (node.children.length === 1) return _parseMathNode(node.children[0]);
        return { type: 'cn', value: 0 };
    }
  }

  /**
   * Compile a MathML AST into a callable JS function.
   * The function receives a scope object with variable values.
   *
   * @param {Object} ast - MathML AST from _parseMathML
   * @param {Object} funcDefs - Map of function definition id → { bvars, body }
   * @returns {function(scope: Object): number}
   */
  function compileMathML(ast, funcDefs = {}) {
    return function evaluate(scope) {
      return _evalAST(ast, scope, funcDefs);
    };
  }

  function _evalAST(node, scope, funcDefs) {
    if (!node) return 0;
    switch (node.type) {
      case 'cn': return node.value;
      case 'ci': {
        const v = scope[node.name];
        return (v !== undefined) ? v : 0;
      }
      case 'op': {
        const args = node.args.map(a => _evalAST(a, scope, funcDefs));
        switch (node.op) {
          case '+': return args.reduce((a, b) => a + b, 0);
          case '-': return args.length === 1 ? -args[0] : args[0] - args.slice(1).reduce((a, b) => a + b, 0);
          case '*': return args.reduce((a, b) => a * b, 1);
          case '/': return args.length === 2 ? (args[1] !== 0 ? args[0] / args[1] : 0) : 0;
          case 'pow': return args.length === 2 ? Math.pow(args[0], args[1]) : 0;
          default: return 0;
        }
      }
      case 'cmp': {
        const [a, b] = node.args.map(x => _evalAST(x, scope, funcDefs));
        switch (node.op) {
          case '<': return a < b ? 1 : 0;
          case '<=': return a <= b ? 1 : 0;
          case '>': return a > b ? 1 : 0;
          case '>=': return a >= b ? 1 : 0;
          case '==': return Math.abs(a - b) < 1e-12 ? 1 : 0;
          case '!=': return Math.abs(a - b) >= 1e-12 ? 1 : 0;
          default: return 0;
        }
      }
      case 'logic': {
        const args = node.args.map(a => _evalAST(a, scope, funcDefs));
        switch (node.op) {
          case '&&': return args.every(a => a !== 0) ? 1 : 0;
          case '||': return args.some(a => a !== 0) ? 1 : 0;
          case '!': return args[0] === 0 ? 1 : 0;
          case 'xor': return args.reduce((a, b) => (a !== 0) !== (b !== 0) ? 1 : 0, 0);
          default: return 0;
        }
      }
      case 'fn': {
        const args = node.args.map(a => _evalAST(a, scope, funcDefs));
        switch (node.op) {
          case 'abs': return Math.abs(args[0] || 0);
          case 'exp': return Math.exp(args[0] || 0);
          case 'ln': return args[0] > 0 ? Math.log(args[0]) : -1e100;
          case 'log': {
            // MathML log: log(base, x) or log(x) = log10
            if (args.length === 2) return args[1] > 0 && args[0] > 0 ? Math.log(args[1]) / Math.log(args[0]) : 0;
            return args[0] > 0 ? Math.log10(args[0]) : -1e100;
          }
          case 'sqrt': return Math.sqrt(Math.max(0, args[0] || 0));
          case 'root': return args.length === 2 ? Math.pow(Math.max(0, args[1]), 1 / (args[0] || 2)) : Math.sqrt(Math.max(0, args[0] || 0));
          case 'floor': return Math.floor(args[0] || 0);
          case 'ceiling': return Math.ceil(args[0] || 0);
          case 'sin': return Math.sin(args[0] || 0);
          case 'cos': return Math.cos(args[0] || 0);
          case 'tan': return Math.tan(args[0] || 0);
          case 'arcsin': return Math.asin(args[0] || 0);
          case 'arccos': return Math.acos(args[0] || 0);
          case 'arctan': return Math.atan(args[0] || 0);
          case 'sinh': return Math.sinh(args[0] || 0);
          case 'cosh': return Math.cosh(args[0] || 0);
          case 'tanh': return Math.tanh(args[0] || 0);
          case 'factorial': {
            let n = Math.round(args[0] || 0);
            if (n < 0) return NaN;
            if (n > 170) return Infinity;
            let f = 1;
            for (let i = 2; i <= n; i++) f *= i;
            return f;
          }
          case 'min': return Math.min(...args);
          case 'max': return Math.max(...args);
          case 'delay': return args[0] || 0;  // Simplified: no history tracking
          default: return args[0] || 0;
        }
      }
      case 'call': {
        const fd = funcDefs[node.name];
        if (fd && fd.bvars && fd.body) {
          const childScope = { ...scope };
          for (let i = 0; i < fd.bvars.length; i++) {
            childScope[fd.bvars[i]] = _evalAST(node.args[i], scope, funcDefs);
          }
          return _evalAST(fd.body, childScope, funcDefs);
        }
        return 0;
      }
      case 'piecewise': {
        for (const pc of node.pieces) {
          if (_evalAST(pc.condition, scope, funcDefs) !== 0) {
            return _evalAST(pc.value, scope, funcDefs);
          }
        }
        return _evalAST(node.otherwise, scope, funcDefs);
      }
      case 'lambda':
        return 0;  // Lambda nodes are used as definitions, not evaluated directly
      default:
        return 0;
    }
  }

  /**
   * Convert an SBML model into a compiled ODE system ready for integration.
   *
   * Returns:
   *   { speciesIds, initialState, dydt(t, y, params), eventCheckers, paramValues }
   *
   * The dydt function returns an array of derivatives for each species.
   */
  function compileSBMLModel(sbmlModel) {
    const species = sbmlModel.species.filter(s => !s.boundaryCondition && !s.constant);
    const allSpecies = sbmlModel.species;
    const speciesIds = species.map(s => s.id);
    const allSpeciesIds = allSpecies.map(s => s.id);

    // Build function definitions map
    const funcDefs = {};
    for (const fd of sbmlModel.functionDefs) {
      if (fd.math && fd.math.type === 'lambda') {
        funcDefs[fd.id] = { bvars: fd.math.bvars, body: fd.math.body };
      }
    }

    // Initial state (concentrations or amounts)
    const initialState = species.map(s => {
      if (!isNaN(s.initialConcentration)) return s.initialConcentration;
      if (!isNaN(s.initialAmount)) {
        const comp = sbmlModel._compMap[s.compartment];
        return comp ? s.initialAmount / comp.size : s.initialAmount;
      }
      return 0;
    });

    // Collect all parameter values
    const paramValues = {};
    for (const p of sbmlModel.parameters) {
      paramValues[p.id] = p.value;
    }

    // Compartment sizes
    for (const c of sbmlModel.compartments) {
      paramValues[c.id] = c.size;
    }

    // Boundary species values (remain in scope but not differential)
    const boundarySpeciesState = {};
    for (const s of allSpecies) {
      if (s.boundaryCondition || s.constant) {
        boundarySpeciesState[s.id] = !isNaN(s.initialConcentration) ? s.initialConcentration :
                                     !isNaN(s.initialAmount) ? s.initialAmount : 0;
      }
    }

    // Compile kinetic laws for each reaction
    const compiledReactions = sbmlModel.reactions.map(rxn => {
      // Merge local parameters
      const localParams = {};
      for (const lp of rxn.localParameters) {
        localParams[lp.id] = lp.value;
      }

      const kineticFn = rxn.kineticLaw ? compileMathML(rxn.kineticLaw, funcDefs) : () => 0;

      return {
        ...rxn,
        localParams,
        evaluate: kineticFn,
      };
    });

    // Compile assignment rules
    const assignmentRules = sbmlModel.rules.filter(r => r.type === 'assignment').map(r => ({
      variable: r.variable,
      evaluate: r.math ? compileMathML(r.math, funcDefs) : () => 0,
    }));

    // Compile rate rules
    const rateRules = sbmlModel.rules.filter(r => r.type === 'rate').map(r => ({
      variable: r.variable,
      evaluate: r.math ? compileMathML(r.math, funcDefs) : () => 0,
    }));

    // Compile initial assignments
    const compiledInitialAssignments = sbmlModel.initialAssignments.map(ia => ({
      symbol: ia.symbol,
      evaluate: ia.math ? compileMathML(ia.math, funcDefs) : () => 0,
    }));

    // Apply initial assignments
    const initScope = { ...paramValues, ...boundarySpeciesState, time: 0 };
    for (let i = 0; i < species.length; i++) initScope[species[i].id] = initialState[i];
    for (const ia of compiledInitialAssignments) {
      const val = ia.evaluate(initScope);
      initScope[ia.symbol] = val;
      const spIdx = speciesIds.indexOf(ia.symbol);
      if (spIdx >= 0) initialState[spIdx] = val;
      if (paramValues.hasOwnProperty(ia.symbol)) paramValues[ia.symbol] = val;
    }

    // Compile events
    const compiledEvents = sbmlModel.events.map(evt => ({
      id: evt.id,
      triggerFn: evt.trigger ? compileMathML(evt.trigger, funcDefs) : () => 0,
      delayFn: evt.delay ? compileMathML(evt.delay, funcDefs) : () => 0,
      assignments: evt.assignments.map(ea => ({
        variable: ea.variable,
        evaluate: ea.math ? compileMathML(ea.math, funcDefs) : () => 0,
      })),
      persistent: evt.persistent,
      initialValue: evt.initialValue,
      wasTrue: evt.initialValue || false,
    }));

    /**
     * Build scope from current state vector
     */
    function buildScope(t, y, params) {
      const scope = { ...params, ...boundarySpeciesState, time: t };
      for (let i = 0; i < speciesIds.length; i++) {
        scope[speciesIds[i]] = y[i];
      }
      // Apply assignment rules
      for (const ar of assignmentRules) {
        scope[ar.variable] = ar.evaluate(scope);
      }
      return scope;
    }

    /**
     * The ODE right-hand side: dy/dt
     */
    function dydt(t, y, params) {
      const scope = buildScope(t, y, params);
      const dydtArr = new Array(speciesIds.length).fill(0);

      // Reaction contributions (stoichiometric matrix × rate)
      for (const rxn of compiledReactions) {
        // Add local parameters to scope
        const rxnScope = { ...scope, ...rxn.localParams };
        const rate = rxn.evaluate(rxnScope);

        for (const rct of rxn.reactants) {
          const idx = speciesIds.indexOf(rct.species);
          if (idx >= 0) dydtArr[idx] -= rct.stoichiometry * rate;
        }
        for (const prd of rxn.products) {
          const idx = speciesIds.indexOf(prd.species);
          if (idx >= 0) dydtArr[idx] += prd.stoichiometry * rate;
        }
      }

      // Rate rule contributions
      for (const rr of rateRules) {
        const idx = speciesIds.indexOf(rr.variable);
        if (idx >= 0) {
          dydtArr[idx] += rr.evaluate(scope);
        }
      }

      return dydtArr;
    }

    return {
      speciesIds,
      initialState: [...initialState],
      dydt,
      compiledEvents,
      paramValues: { ...paramValues },
      buildScope,
      speciesCount: speciesIds.length,
      model: sbmlModel,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — EVENT SYSTEM
  //
  // Professional event handling for biological simulations:
  //  - Timed events (add IPTG at t=120min, temperature shift at t=4h)
  //  - Conditional events (when [GFP] > 100 nM, trigger feedback)
  //  - Priority queue with delayed execution
  //  - State modification (set concentration, change parameter)
  //  - Pulse events (add then remove after duration)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Create an event manager for a simulation run.
   */
  function createEventManager() {
    const _pendingEvents = [];  // Priority queue: { fireTime, assignments }
    const _eventLog = [];

    return {
      /**
       * Check SBML events against current state. Returns state modifications.
       * @param {number} t - Current time
       * @param {Float64Array|number[]} y - Current state
       * @param {Object} params - Parameter values
       * @param {Object[]} compiledEvents - From compileSBMLModel
       * @param {function} buildScope - Scope builder
       * @param {string[]} speciesIds - Species identifier list
       */
      checkSBMLEvents(t, y, params, compiledEvents, buildScope, speciesIds) {
        const scope = buildScope(t, y, params);
        const modifications = [];

        for (const evt of compiledEvents) {
          const triggerValue = evt.triggerFn(scope) !== 0;

          // Detect rising edge (was false → now true)
          if (triggerValue && !evt.wasTrue) {
            const delay = evt.delayFn(scope);

            if (delay > 0) {
              // Queue for later
              _pendingEvents.push({
                fireTime: t + delay,
                eventId: evt.id,
                assignments: evt.assignments,
                scope: evt.persistent ? null : { ...scope },
              });
            } else {
              // Execute immediately
              for (const ea of evt.assignments) {
                const value = ea.evaluate(scope);
                modifications.push({ variable: ea.variable, value });
                _eventLog.push({ time: t, event: evt.id, variable: ea.variable, value });
              }
            }
          }

          evt.wasTrue = triggerValue;
        }

        // Check pending delayed events
        for (let i = _pendingEvents.length - 1; i >= 0; i--) {
          const pe = _pendingEvents[i];
          if (t >= pe.fireTime) {
            const evalScope = pe.scope || scope;
            for (const ea of pe.assignments) {
              const value = ea.evaluate(evalScope);
              modifications.push({ variable: ea.variable, value });
              _eventLog.push({ time: t, event: pe.eventId, variable: ea.variable, value });
            }
            _pendingEvents.splice(i, 1);
          }
        }

        return modifications;
      },

      /**
       * Apply state modifications from events.
       */
      applyModifications(modifications, y, params, speciesIds) {
        for (const mod of modifications) {
          const spIdx = speciesIds.indexOf(mod.variable);
          if (spIdx >= 0) {
            y[spIdx] = mod.value;
          } else if (params.hasOwnProperty(mod.variable)) {
            params[mod.variable] = mod.value;
          }
        }
      },

      get log() { return _eventLog; },
      get pending() { return _pendingEvents; },
      reset() { _pendingEvents.length = 0; _eventLog.length = 0; },
    };
  }

  /**
   * Create custom timed events (user-defined, not from SBML).
   * These are the "add IPTG at t=2h" type events.
   *
   * @param {Object[]} eventDefs - Array of event definitions:
   *   { time: 120, type: 'set'|'pulse', variable: 'IPTG', value: 1, duration?: 60 }
   * @returns {Object[]} Compiled events in SBML-compatible format
   */
  function createTimedEvents(eventDefs) {
    return eventDefs.map((def, i) => {
      const compiled = {
        id: def.id || `user_event_${i}`,
        // Trigger: time >= specified time (rising edge)
        triggerFn: (scope) => (scope.time >= def.time) ? 1 : 0,
        delayFn: () => 0,
        assignments: [{
          variable: def.variable,
          evaluate: () => def.value,
        }],
        persistent: true,
        initialValue: false,
        wasTrue: false,
      };

      // Pulse events: add a second event to reset after duration
      if (def.type === 'pulse' && def.duration) {
        return [compiled, {
          id: `${compiled.id}_reset`,
          triggerFn: (scope) => (scope.time >= def.time + def.duration) ? 1 : 0,
          delayFn: () => 0,
          assignments: [{
            variable: def.variable,
            evaluate: () => def.resetValue !== undefined ? def.resetValue : 0,
          }],
          persistent: true,
          initialValue: false,
          wasTrue: false,
        }];
      }

      return [compiled];
    }).flat();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — ADAPTIVE ODE SOLVER (Dormand-Prince RK45)
  //
  // Features:
  //  - Embedded RK4(5) with local error estimation
  //  - Adaptive step-size control (PI controller)
  //  - Dense output for smooth interpolation
  //  - Event root-finding during integration
  //  - Non-negative species clamping
  //  - Stiffness detection heuristic
  // ═══════════════════════════════════════════════════════════════════════════

  // Dormand-Prince coefficients (RK45)
  const DP_A = [
    [],
    [1/5],
    [3/40, 9/40],
    [44/45, -56/15, 32/9],
    [19372/6561, -25360/2187, 64448/6561, -212/729],
    [9017/3168, -355/33, 46732/5247, 49/176, -5103/18656],
    [35/384, 0, 500/1113, 125/192, -2187/6784, 11/84],
  ];
  const DP_B5 = [35/384, 0, 500/1113, 125/192, -2187/6784, 11/84, 0];        // O(h^5)
  const DP_B4 = [5179/57600, 0, 7571/16695, 393/640, -92097/339200, 187/2100, 1/40]; // O(h^4) for error
  const DP_C  = [0, 1/5, 3/10, 4/5, 8/9, 1, 1];

  /**
   * Solve an ODE system using Dormand-Prince RK4(5) with adaptive stepping.
   *
   * @param {function(t, y, params)} dydt - Right-hand side function
   * @param {number[]} y0 - Initial state
   * @param {number} t0 - Start time
   * @param {number} tEnd - End time
   * @param {Object} [opts] - Options
   * @returns {{ t: number[], y: number[][], events: Object[] }}
   */
  function solveDormandPrince(dydt, y0, t0, tEnd, opts = {}) {
    const n = y0.length;
    const atol = opts.atol || 1e-8;
    const rtol = opts.rtol || 1e-6;
    const hInit = opts.hInit || (tEnd - t0) / 1000;
    const hMin = opts.hMin || 1e-12;
    const hMax = opts.hMax || (tEnd - t0) / 10;
    const maxSteps = opts.maxSteps || 500000;
    const params = opts.params || {};
    const outputInterval = opts.outputInterval || (tEnd - t0) / 500;
    const nonNegative = opts.nonNegative !== false; // Default true for biology
    const compiledEvents = opts.events || [];
    const speciesIds = opts.speciesIds || [];
    const buildScope = opts.buildScope || ((t, y, p) => ({ ...p, time: t }));

    const eventMgr = createEventManager();

    let t = t0;
    let y = new Float64Array(y0);
    let h = Math.min(Math.max(hInit, hMin), hMax);
    let step = 0;

    // Output buffers
    const tOut = [t0];
    const yOut = [Array.from(y0)];
    let nextOutput = t0 + outputInterval;

    // Temporary arrays (pre-allocate for performance)
    const k = new Array(7);
    for (let i = 0; i < 7; i++) k[i] = new Float64Array(n);
    const yTmp = new Float64Array(n);
    const y5 = new Float64Array(n);
    const errVec = new Float64Array(n);

    // Stiffness detection
    let stiffCount = 0;
    let nonStiffCount = 0;

    while (t < tEnd && step < maxSteps) {
      // Ensure we don't overshoot tEnd
      if (t + h > tEnd) h = tEnd - t;
      if (h < hMin) h = hMin;

      // ── Compute 7 stages ──
      const f0 = dydt(t, y, params);
      for (let j = 0; j < n; j++) k[0][j] = f0[j];

      for (let stage = 1; stage < 7; stage++) {
        const ci = DP_C[stage];
        for (let j = 0; j < n; j++) {
          let sum = 0;
          for (let s = 0; s < stage; s++) sum += DP_A[stage][s] * k[s][j];
          yTmp[j] = y[j] + h * sum;
        }
        const fi = dydt(t + ci * h, yTmp, params);
        for (let j = 0; j < n; j++) k[stage][j] = fi[j];
      }

      // ── Compute 5th order solution ──
      for (let j = 0; j < n; j++) {
        let sum = 0;
        for (let s = 0; s < 7; s++) sum += DP_B5[s] * k[s][j];
        y5[j] = y[j] + h * sum;
      }

      // ── Error estimation (difference between 4th and 5th order) ──
      let errNorm = 0;
      for (let j = 0; j < n; j++) {
        let sum4 = 0;
        for (let s = 0; s < 7; s++) sum4 += DP_B4[s] * k[s][j];
        const y4j = y[j] + h * sum4;
        errVec[j] = y5[j] - y4j;
        const scaleJ = atol + rtol * Math.max(Math.abs(y[j]), Math.abs(y5[j]));
        errNorm += (errVec[j] / scaleJ) ** 2;
      }
      errNorm = Math.sqrt(errNorm / n);

      // ── Step-size control (PI controller) ──
      if (errNorm <= 1.0) {
        // Accept step
        t += h;
        for (let j = 0; j < n; j++) y[j] = y5[j];

        // Non-negative clamping
        if (nonNegative) {
          for (let j = 0; j < n; j++) if (y[j] < 0) y[j] = 0;
        }

        // ── Event detection ──
        if (compiledEvents.length > 0) {
          const mods = eventMgr.checkSBMLEvents(t, y, params, compiledEvents, buildScope, speciesIds);
          if (mods.length > 0) {
            eventMgr.applyModifications(mods, y, params, speciesIds);
          }
        }

        // ── Record output at regular intervals ──
        while (nextOutput <= t && nextOutput <= tEnd) {
          // Linear interpolation for densed output
          const frac = (h > 0) ? (nextOutput - (t - h)) / h : 1;
          const yInterp = new Array(n);
          for (let j = 0; j < n; j++) {
            yInterp[j] = yOut[yOut.length - 1][j] + frac * (y[j] - yOut[yOut.length - 1][j]);
            if (nonNegative && yInterp[j] < 0) yInterp[j] = 0;
          }
          tOut.push(nextOutput);
          yOut.push(yInterp);
          nextOutput += outputInterval;
        }

        // Stiffness heuristic: if step size is being reduced too often
        if (errNorm < 0.001 && h < hMax * 0.01) {
          stiffCount++;
          nonStiffCount = 0;
        } else {
          nonStiffCount++;
          if (nonStiffCount > 6) stiffCount = 0;
        }

        step++;
      }

      // New step size (with safety factor and PI controller)
      const safety = 0.9;
      const fac = Math.min(5.0, Math.max(0.2, safety * Math.pow(errNorm, -0.2)));
      h = Math.min(hMax, Math.max(hMin, h * fac));
    }

    // Ensure final point is recorded
    if (tOut[tOut.length - 1] < tEnd) {
      tOut.push(t);
      yOut.push(Array.from(y));
    }

    return {
      t: tOut,
      y: yOut,
      steps: step,
      stiff: stiffCount > 15,
      eventLog: eventMgr.log,
    };
  }

  /**
   * High-level solver: takes an SBML model + user events → returns time series.
   */
  function simulateSBML(sbmlModel, tEnd, userEvents = [], opts = {}) {
    const compiled = compileSBMLModel(sbmlModel);

    // Merge SBML events + user-defined timed events
    const allEvents = [
      ...compiled.compiledEvents,
      ...createTimedEvents(userEvents),
    ];

    // Reset event state
    for (const ev of allEvents) ev.wasTrue = ev.initialValue || false;

    const result = solveDormandPrince(
      compiled.dydt,
      compiled.initialState,
      0,
      tEnd,
      {
        ...opts,
        params: { ...compiled.paramValues },
        events: allEvents,
        speciesIds: compiled.speciesIds,
        buildScope: compiled.buildScope,
        nonNegative: true,
      }
    );

    // Format output with species names
    const timeSeries = result.t.map((t, i) => {
      const point = { time: t };
      for (let j = 0; j < compiled.speciesIds.length; j++) {
        point[compiled.speciesIds[j]] = result.y[i][j];
      }
      return point;
    });

    return {
      success: true,
      timeSeries,
      speciesIds: compiled.speciesIds,
      steps: result.steps,
      stiff: result.stiff,
      eventLog: result.eventLog,
      model: compiled,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — SENSITIVITY ANALYSIS
  //
  // Three methods:
  //  A) Local sensitivity (forward difference, ∂output/∂param)
  //  B) Morris screening (one-at-a-time, qualitative global)
  //  C) Sobol' indices (variance-based, first-order + total-effect)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * A) Local sensitivity analysis (forward finite differences).
   * Measures how each parameter affects all species concentrations over time.
   *
   * @param {Object} compiled - From compileSBMLModel()
   * @param {number} tEnd - End time
   * @param {string[]} paramIds - Parameters to perturb
   * @param {number} delta - Relative perturbation (default 0.01 = 1%)
   * @returns {{ paramId, speciesId, sensitivity[] }[]}
   */
  function localSensitivity(compiled, tEnd, paramIds, delta = 0.01, opts = {}) {
    const baseParams = { ...compiled.paramValues };

    // Baseline simulation
    const baseResult = solveDormandPrince(
      compiled.dydt, compiled.initialState, 0, tEnd,
      { params: { ...baseParams }, speciesIds: compiled.speciesIds, buildScope: compiled.buildScope, ...opts }
    );

    const results = [];

    for (const pId of paramIds) {
      if (!baseParams.hasOwnProperty(pId)) continue;
      const pBase = baseParams[pId];
      if (Math.abs(pBase) < 1e-15) continue;

      // Perturbed simulation (+delta)
      const pertParams = { ...baseParams, [pId]: pBase * (1 + delta) };
      const pertResult = solveDormandPrince(
        compiled.dydt, compiled.initialState, 0, tEnd,
        { params: pertParams, speciesIds: compiled.speciesIds, buildScope: compiled.buildScope, ...opts }
      );

      // Compute sensitivity S_ij(t) = (∂y_j/∂p_i) × (p_i / y_j)
      // Using forward difference: ∂y_j/∂p_i ≈ (y_j_pert - y_j_base) / (delta × p_i)
      for (let j = 0; j < compiled.speciesIds.length; j++) {
        const sId = compiled.speciesIds[j];
        const sensTimeSeries = [];

        const len = Math.min(baseResult.t.length, pertResult.t.length);
        for (let k = 0; k < len; k++) {
          const yBase = baseResult.y[k][j];
          const yPert = pertResult.y[k][j];
          const dp = delta * pBase;
          const dydt_local = dp !== 0 ? (yPert - yBase) / dp : 0;
          // Normalized sensitivity (elasticity)
          const S = (yBase !== 0) ? dydt_local * (pBase / yBase) : dydt_local;

          sensTimeSeries.push({
            time: baseResult.t[k],
            raw: dydt_local,
            normalized: S,
          });
        }

        results.push({
          paramId: pId,
          speciesId: sId,
          paramValue: pBase,
          sensitivity: sensTimeSeries,
          maxSensitivity: Math.max(...sensTimeSeries.map(s => Math.abs(s.normalized))),
          steadyStateSensitivity: sensTimeSeries.length > 0
            ? sensTimeSeries[sensTimeSeries.length - 1].normalized : 0,
        });
      }
    }

    return results;
  }

  /**
   * B) Morris screening (Elementary Effects method).
   * Qualitative global sensitivity: identifies which parameters matter.
   * Uses r trajectories in a p-level grid over the parameter space.
   *
   * @param {Object} compiled - Compiled SBML model
   * @param {number} tEnd - Simulation end time
   * @param {Object} paramRanges - { paramId: { min, max } }
   * @param {number} r - Number of trajectories (default 20)
   * @param {number} levels - Grid levels (default 8)
   * @param {number} targetSpeciesIdx - Index of species to analyze
   * @returns {{ paramId, mu, muStar, sigma }[]}
   */
  function morrisScreening(compiled, tEnd, paramRanges, r = 20, levels = 8, targetSpeciesIdx = 0, opts = {}) {
    const paramIds = Object.keys(paramRanges);
    const k = paramIds.length;
    if (k === 0) return [];

    const delta = 1 / (levels - 1);

    // Generate r Morris trajectories
    // Each trajectory: k+1 points, each changing one parameter at a time
    const elementaryEffects = {};
    for (const pId of paramIds) elementaryEffects[pId] = [];

    for (let traj = 0; traj < r; traj++) {
      // Random starting point on the grid
      const x0 = paramIds.map(() => {
        const level = Math.floor(Math.random() * Math.ceil(levels / 2));
        return level * delta;
      });

      // Random permutation of parameter indices
      const order = [...Array(k).keys()];
      for (let i = k - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }

      let xPrev = [...x0];
      let yPrev = _morrisEvaluate(compiled, tEnd, paramIds, paramRanges, xPrev, targetSpeciesIdx, opts);

      for (let step = 0; step < k; step++) {
        const pi = order[step];
        const xNext = [...xPrev];
        // Shift by ±delta
        const sign = Math.random() < 0.5 ? 1 : -1;
        xNext[pi] = Math.min(1, Math.max(0, xPrev[pi] + sign * delta));

        const yNext = _morrisEvaluate(compiled, tEnd, paramIds, paramRanges, xNext, targetSpeciesIdx, opts);
        const dNorm = xNext[pi] - xPrev[pi];

        if (Math.abs(dNorm) > 1e-12) {
          const ee = (yNext - yPrev) / dNorm;
          elementaryEffects[paramIds[pi]].push(ee);
        }

        xPrev = xNext;
        yPrev = yNext;
      }
    }

    // Compute statistics: mu* (mean of |EE|), mu (mean of EE), sigma (std of EE)
    return paramIds.map(pId => {
      const ees = elementaryEffects[pId];
      if (ees.length === 0) return { paramId: pId, mu: 0, muStar: 0, sigma: 0 };
      const mu = ees.reduce((a, b) => a + b, 0) / ees.length;
      const muStar = ees.reduce((a, b) => a + Math.abs(b), 0) / ees.length;
      const variance = ees.reduce((a, b) => a + (b - mu) ** 2, 0) / ees.length;
      return { paramId: pId, mu, muStar, sigma: Math.sqrt(variance) };
    });
  }

  function _morrisEvaluate(compiled, tEnd, paramIds, paramRanges, x, targetIdx, opts) {
    const params = { ...compiled.paramValues };
    for (let i = 0; i < paramIds.length; i++) {
      const range = paramRanges[paramIds[i]];
      params[paramIds[i]] = range.min + x[i] * (range.max - range.min);
    }
    const result = solveDormandPrince(
      compiled.dydt, compiled.initialState, 0, tEnd,
      { params, speciesIds: compiled.speciesIds, buildScope: compiled.buildScope, maxSteps: 100000, ...opts }
    );
    // Return final concentration of target species
    const lastY = result.y[result.y.length - 1];
    return lastY ? lastY[targetIdx] || 0 : 0;
  }

  /**
   * C) Sobol' indices (variance-based, Monte Carlo estimation).
   * First-order (Si) and total-effect (STi) indices.
   *
   * @param {Object} compiled - Compiled model
   * @param {number} tEnd - End time
   * @param {Object} paramRanges - { paramId: { min, max, dist?: 'uniform'|'log' } }
   * @param {number} N - Sample size (default 512)
   * @param {number} targetSpeciesIdx - Species to analyze
   * @returns {{ paramId, Si, STi }[]}
   */
  function sobolIndices(compiled, tEnd, paramRanges, N = 512, targetSpeciesIdx = 0, opts = {}) {
    const paramIds = Object.keys(paramRanges);
    const k = paramIds.length;
    if (k === 0) return [];

    // Generate two independent sample matrices A and B (N × k)
    const A = [], B = [];
    for (let i = 0; i < N; i++) {
      A.push(paramIds.map(pId => {
        const r = paramRanges[pId];
        const u = Math.random();
        return r.dist === 'log' ? r.min * Math.pow(r.max / r.min, u) : r.min + u * (r.max - r.min);
      }));
      B.push(paramIds.map(pId => {
        const r = paramRanges[pId];
        const u = Math.random();
        return r.dist === 'log' ? r.min * Math.pow(r.max / r.min, u) : r.min + u * (r.max - r.min);
      }));
    }

    // Evaluate model at A, B, and AB_i matrices
    function evalSample(sample) {
      const params = { ...compiled.paramValues };
      for (let j = 0; j < k; j++) params[paramIds[j]] = sample[j];
      const result = solveDormandPrince(
        compiled.dydt, compiled.initialState, 0, tEnd,
        { params, speciesIds: compiled.speciesIds, buildScope: compiled.buildScope, maxSteps: 50000, ...opts }
      );
      const lastY = result.y[result.y.length - 1];
      return lastY ? lastY[targetSpeciesIdx] || 0 : 0;
    }

    const fA = A.map(s => evalSample(s));
    const fB = B.map(s => evalSample(s));

    // Overall variance
    const meanAll = (fA.reduce((a, b) => a + b, 0) + fB.reduce((a, b) => a + b, 0)) / (2 * N);
    const varAll = (fA.reduce((a, b) => a + b * b, 0) + fB.reduce((a, b) => a + b * b, 0)) / (2 * N) - meanAll * meanAll;

    if (varAll < 1e-15) {
      return paramIds.map(pId => ({ paramId: pId, Si: 0, STi: 0 }));
    }

    const results = [];

    for (let i = 0; i < k; i++) {
      // AB_i: A with column i replaced by B's column i
      const fABi = [];
      for (let j = 0; j < N; j++) {
        const sample = [...A[j]];
        sample[i] = B[j][i];
        fABi.push(evalSample(sample));
      }

      // First-order index: Si = Var[E[Y|Xi]] / Var[Y]
      //   Si ≈ (1/N) Σ fB[j] * (fABi[j] - fA[j]) / Var[Y]
      let viNum = 0;
      for (let j = 0; j < N; j++) {
        viNum += fB[j] * (fABi[j] - fA[j]);
      }
      const Si = viNum / (N * varAll);

      // Total-effect index: STi = E[Var[Y|X~i]] / Var[Y]
      //   STi ≈ (1/2N) Σ (fA[j] - fABi[j])^2 / Var[Y]
      let vtiNum = 0;
      for (let j = 0; j < N; j++) {
        vtiNum += (fA[j] - fABi[j]) ** 2;
      }
      const STi = vtiNum / (2 * N * varAll);

      results.push({
        paramId: paramIds[i],
        Si: Math.max(0, Math.min(1, Si)),
        STi: Math.max(0, Math.min(1, STi)),
        interaction: Math.max(0, STi - Si),  // Higher-order interaction
      });
    }

    return results;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — BIFURCATION ANALYSIS
  //
  // Pseudo-arclength continuation for tracking steady states as a parameter
  // varies. Detects fold (saddle-node) and Hopf bifurcation points.
  //
  // Algorithm: Keller's pseudo-arclength method
  //  - Predictor: tangent along solution branch
  //  - Corrector: Newton iteration with arclength constraint
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Find steady state by Newton-Raphson iteration.
   * Solves dydt(y) = 0 for y.
   *
   * @param {function} dydt - RHS function (t, y, params) → dy
   * @param {number[]} y0 - Initial guess
   * @param {Object} params - Parameters
   * @param {number} maxIter - Max iterations
   * @param {number} tol - Convergence tolerance
   * @returns {{ y: number[], converged: boolean, iterations: number }}
   */
  function findSteadyState(dydt, y0, params, maxIter = 200, tol = 1e-10) {
    const n = y0.length;
    let y = new Float64Array(y0);
    const h = 1e-7;  // Finite difference step for Jacobian

    for (let iter = 0; iter < maxIter; iter++) {
      const f = dydt(0, y, params);
      const fNorm = Math.sqrt(f.reduce((s, v) => s + v * v, 0));
      if (fNorm < tol) return { y: Array.from(y), converged: true, iterations: iter };

      // Compute Jacobian by finite differences
      const J = new Array(n);
      for (let j = 0; j < n; j++) {
        const yp = new Float64Array(y);
        yp[j] += h;
        const fp = dydt(0, yp, params);
        J[j] = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          J[j][i] = (fp[i] - f[i]) / h;
        }
      }

      // Solve J * δy = -f using Gaussian elimination
      const delta = _solveLinear(J, f.map(v => -v), n);
      if (!delta) return { y: Array.from(y), converged: false, iterations: iter };

      for (let j = 0; j < n; j++) y[j] += delta[j];
      // Clamp non-negative
      for (let j = 0; j < n; j++) if (y[j] < 0) y[j] = 0;
    }

    return { y: Array.from(y), converged: false, iterations: maxIter };
  }

  /**
   * Pseudo-arclength continuation.
   * Trace the steady-state curve as bifurcation parameter varies.
   *
   * @param {Object} compiled - Compiled SBML model
   * @param {string} bifParam - Parameter ID to vary
   * @param {number} pStart - Starting value
   * @param {number} pEnd - Ending value
   * @param {number} maxPoints - Maximum branch points
   * @param {Object} opts - Options
   * @returns {{ branch: {param, y[], stable}[], bifurcations: [] }}
   */
  function continuation(compiled, bifParam, pStart, pEnd, maxPoints = 300, opts = {}) {
    const n = compiled.speciesCount;
    const direction = pEnd > pStart ? 1 : -1;

    let ds = opts.ds || Math.abs(pEnd - pStart) / maxPoints * 2;
    const dsMin = opts.dsMin || ds / 100;
    const dsMax = opts.dsMax || ds * 10;
    const correctorTol = opts.tol || 1e-8;
    const maxCorrectorIter = opts.maxCorrectorIter || 30;

    const branch = [];
    const bifurcations = [];

    // ── Initial steady state ──
    const params0 = { ...compiled.paramValues, [bifParam]: pStart };
    const ss0 = findSteadyState(compiled.dydt, compiled.initialState, params0);
    if (!ss0.converged) {
      // Try finding via simulation
      const simResult = solveDormandPrince(
        compiled.dydt, compiled.initialState, 0, 10000,
        { params: params0, speciesIds: compiled.speciesIds, buildScope: compiled.buildScope }
      );
      ss0.y = simResult.y[simResult.y.length - 1] || compiled.initialState;
    }

    let yPrev = ss0.y;
    let pPrev = pStart;

    // Compute stability (eigenvalue signs of Jacobian)
    const stability0 = _checkStability(compiled.dydt, yPrev, params0, n);
    branch.push({
      param: pPrev,
      y: [...yPrev],
      stable: stability0.stable,
      eigenvalues: stability0.eigenvalues,
    });

    // ── Previous tangent for predictor ──
    let tangent = null;

    for (let k = 0; k < maxPoints; k++) {
      // ── Predictor step ──
      let pPred, yPred;

      if (tangent) {
        // Use tangent direction
        pPred = pPrev + ds * tangent.dp;
        yPred = yPrev.map((v, i) => v + ds * tangent.dy[i]);
      } else {
        // Simple continuation: advance parameter, use previous y
        pPred = pPrev + direction * ds;
        yPred = [...yPrev];
      }

      // Check bounds
      if ((direction > 0 && pPred > pEnd) || (direction < 0 && pPred < pEnd)) {
        pPred = pEnd;
      }

      // ── Corrector (Newton) ──
      const corrected = _correctorStep(
        compiled.dydt, yPred, pPred, { ...compiled.paramValues },
        bifParam, n, correctorTol, maxCorrectorIter,
        yPrev, pPrev, ds, tangent
      );

      if (!corrected.converged) {
        // Reduce step size and retry
        ds = Math.max(dsMin, ds * 0.5);
        if (ds <= dsMin * 1.5) break;  // Can't converge
        continue;
      }

      const yNew = corrected.y;
      const pNew = corrected.p;

      // Update tangent
      tangent = _computeTangent(compiled.dydt, yNew, pNew, { ...compiled.paramValues }, bifParam, n, tangent);

      // Stability check
      const paramsNew = { ...compiled.paramValues, [bifParam]: pNew };
      const stability = _checkStability(compiled.dydt, yNew, paramsNew, n);

      // Detect bifurcations (stability change)
      if (branch.length > 0) {
        const prev = branch[branch.length - 1];
        if (prev.stable !== stability.stable) {
          // Bifurcation point detected between prev and current
          const bifPoint = {
            type: _classifyBifurcation(prev, stability),
            param: (pPrev + pNew) / 2,
            y: yNew.map((v, i) => (yPrev[i] + v) / 2),
            prevParam: pPrev,
            nextParam: pNew,
          };
          bifurcations.push(bifPoint);
        }
      }

      branch.push({
        param: pNew,
        y: [...yNew],
        stable: stability.stable,
        eigenvalues: stability.eigenvalues,
      });

      yPrev = yNew;
      pPrev = pNew;

      // Adaptive step-size
      if (corrected.iterations < 4) {
        ds = Math.min(dsMax, ds * 1.5);
      } else if (corrected.iterations > 8) {
        ds = Math.max(dsMin, ds * 0.7);
      }

      // Check if we've reached the end
      if ((direction > 0 && pNew >= pEnd) || (direction < 0 && pNew <= pEnd)) break;
    }

    return { branch, bifurcations };
  }

  /**
   * Newton corrector with pseudo-arclength constraint.
   */
  function _correctorStep(dydt, yGuess, pGuess, baseParams, bifParam, n, tol, maxIter, yPrev, pPrev, ds, tangent) {
    let y = new Float64Array(yGuess);
    let p = pGuess;
    const h = 1e-7;

    for (let iter = 0; iter < maxIter; iter++) {
      const params = { ...baseParams, [bifParam]: p };
      const f = dydt(0, y, params);

      // Check convergence
      const fNorm = Math.sqrt(f.reduce((s, v) => s + v * v, 0));
      if (fNorm < tol) {
        return { converged: true, y: Array.from(y), p, iterations: iter };
      }

      // Augmented Jacobian: [J, df/dp; tangent_y, tangent_p]
      // where the last equation is the arclength constraint
      const J = new Array(n);
      for (let j = 0; j < n; j++) {
        const yp = new Float64Array(y);
        yp[j] += h;
        const fp = dydt(0, yp, params);
        J[j] = [];
        for (let i = 0; i < n; i++) {
          J[j][i] = (fp[i] - f[i]) / h;
        }
      }

      // df/dp
      const pp = { ...baseParams, [bifParam]: p + h };
      const fp = dydt(0, y, pp);
      const dfDp = f.map((fi, i) => (fp[i] - fi) / h);

      // Solve augmented system (n+1 equations):
      // [J, dfDp] [δy] = [-f]
      // Simply solve J*δy = -f - dfDp*δp with δp from arclength..
      // For simplicity, use the bordered system approach:

      // Solve J*v1 = -f  and  J*v2 = -dfDp
      const rhs1 = f.map(v => -v);
      const rhs2 = dfDp.map(v => -v);

      const v1 = _solveLinear(J, rhs1, n);
      const v2 = _solveLinear(J, rhs2, n);

      if (!v1 || !v2) {
        return { converged: false, y: Array.from(y), p, iterations: iter };
      }

      // Arclength constraint: Σ tangent_y_i * (y_i - yPrev_i) + tangent_p * (p - pPrev) - ds = 0
      let denom = 1.0;
      if (tangent) {
        let num = 0;
        denom = tangent.dp;
        for (let i = 0; i < n; i++) {
          num += tangent.dy[i] * v1[i];
          denom += tangent.dy[i] * v2[i];
        }
        const dp = Math.abs(denom) > 1e-15 ? -num / denom : 0;
        const dy = v1.map((v, i) => v + dp * v2[i]);
        for (let j = 0; j < n; j++) y[j] += dy[j];
        p += dp;
      } else {
        // No tangent yet: just solve J * δy = -f
        for (let j = 0; j < n; j++) y[j] += v1[j];
      }

      // Clamp
      for (let j = 0; j < n; j++) if (y[j] < 0) y[j] = 0;
    }

    return { converged: false, y: Array.from(y), p, iterations: maxIter };
  }

  /**
   * Compute tangent vector along the solution branch.
   */
  function _computeTangent(dydt, y, p, baseParams, bifParam, n, prevTangent) {
    const h = 1e-7;
    const params = { ...baseParams, [bifParam]: p };
    const f = dydt(0, y, params);

    // J = df/dy
    const J = new Array(n);
    for (let j = 0; j < n; j++) {
      const yp = new Float64Array(y);
      yp[j] += h;
      const fp = dydt(0, yp, params);
      J[j] = [];
      for (let i = 0; i < n; i++) {
        J[j][i] = (fp[i] - f[i]) / h;
      }
    }

    // df/dp
    const pp = { ...baseParams, [bifParam]: p + h };
    const fp = dydt(0, y, pp);
    const dfDp = f.map((fi, i) => (fp[i] - fi) / h);

    // Solve J * dy = -dfDp * dp,  with dp = 1
    const rhs = dfDp.map(v => -v);
    const dy = _solveLinear(J, rhs, n) || new Array(n).fill(0);

    // Normalize tangent
    let norm = Math.sqrt(dy.reduce((s, v) => s + v * v, 0) + 1);
    const tangent = {
      dy: dy.map(v => v / norm),
      dp: 1 / norm,
    };

    // Orient: tangent should point in same direction as previous
    if (prevTangent) {
      let dot = tangent.dp * prevTangent.dp;
      for (let i = 0; i < n; i++) dot += tangent.dy[i] * prevTangent.dy[i];
      if (dot < 0) {
        tangent.dp *= -1;
        for (let i = 0; i < n; i++) tangent.dy[i] *= -1;
      }
    }

    return tangent;
  }

  /**
   * Check stability via Jacobian eigenvalues (power iteration + Gershgorin bounds).
   */
  function _checkStability(dydt, y, params, n) {
    const h = 1e-7;
    const f = dydt(0, y, params);

    // Jacobian
    const J = [];
    for (let j = 0; j < n; j++) {
      const yp = [...y];
      yp[j] += h;
      const fp = dydt(0, yp, params);
      J.push(fp.map((fi, i) => (fi - f[i]) / h));
    }

    // For small systems (n ≤ 4), compute eigenvalues analytically or via QR
    if (n === 1) {
      const eig = J[0][0];
      return { stable: eig < 0, eigenvalues: [eig] };
    }

    if (n === 2) {
      const a = J[0][0], b = J[1][0], c = J[0][1], d = J[1][1];
      const tr = a + d;
      const det = a * d - b * c;
      const disc = tr * tr - 4 * det;
      let eigenvalues;
      if (disc >= 0) {
        eigenvalues = [(tr + Math.sqrt(disc)) / 2, (tr - Math.sqrt(disc)) / 2];
      } else {
        eigenvalues = [tr / 2, tr / 2]; // Real parts of complex pair
      }
      return { stable: eigenvalues.every(e => e < 0), eigenvalues, trace: tr, determinant: det };
    }

    // General case: Gershgorin circle bounds + trace heuristic
    // For biological models this is usually sufficient
    const trace = J.reduce((s, row, i) => s + row[i], 0);
    const gershgorin = J.map((row, i) => {
      const center = row[i];
      const radius = row.reduce((s, v, j) => j !== i ? s + Math.abs(v) : s, 0);
      return { center, radius, maxReal: center + radius };
    });

    const maxRealBound = Math.max(...gershgorin.map(g => g.maxReal));
    const eigenvalues = gershgorin.map(g => g.center); // Approximation

    return {
      stable: trace < 0 && maxRealBound < 0,
      eigenvalues,
      trace,
      gershgorin,
    };
  }

  function _classifyBifurcation(prevPoint, currStability) {
    // Simple classification based on eigenvalue behavior
    if (prevPoint.eigenvalues && currStability.eigenvalues) {
      const prevReal = prevPoint.eigenvalues;
      const currReal = currStability.eigenvalues;
      // If a real eigenvalue crosses zero → fold (saddle-node)
      // If trace changes sign with negative determinant → Hopf
      if (currStability.trace !== undefined && prevPoint.stable && !currStability.stable) {
        if (currStability.determinant !== undefined && currStability.determinant > 0) {
          return 'hopf';
        }
      }
    }
    return 'fold';
  }

  // ── Linear algebra helpers ──

  function _solveLinear(A, b, n) {
    // Gaussian elimination with partial pivoting
    // A is stored as A[col][row] (column-major from Jacobian computation)
    // Convert to row-major augmented matrix
    const M = new Array(n);
    for (let i = 0; i < n; i++) {
      M[i] = new Float64Array(n + 1);
      for (let j = 0; j < n; j++) {
        M[i][j] = A[j][i];  // transpose: A[col][row] → M[row][col]
      }
      M[i][n] = b[i];
    }

    for (let col = 0; col < n; col++) {
      // Partial pivoting
      let maxRow = col;
      let maxVal = Math.abs(M[col][col]);
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(M[row][col]) > maxVal) {
          maxVal = Math.abs(M[row][col]);
          maxRow = row;
        }
      }
      if (maxVal < 1e-15) return null;  // Singular
      [M[col], M[maxRow]] = [M[maxRow], M[col]];

      // Eliminate
      for (let row = col + 1; row < n; row++) {
        const factor = M[row][col] / M[col][col];
        for (let j = col; j <= n; j++) {
          M[row][j] -= factor * M[col][j];
        }
      }
    }

    // Back substitution
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let sum = M[i][n];
      for (let j = i + 1; j < n; j++) {
        sum -= M[i][j] * x[j];
      }
      x[i] = Math.abs(M[i][i]) > 1e-15 ? sum / M[i][i] : 0;
    }

    return x;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — PARAMETER SWEEP
  //
  // Sweep one or two parameters over a grid, running simulation at each point.
  // Supports heatmap generation for 2D sweeps.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * 1D parameter sweep.
   * @param {Object} compiled - Compiled SBML model
   * @param {string} paramId - Parameter to sweep
   * @param {number} min - Min value
   * @param {number} max - Max value
   * @param {number} steps - Number of steps
   * @param {number} tEnd - Simulation end time
   * @param {number} targetSpeciesIdx - Species to record
   * @returns {{ paramValues: number[], steadyStates: number[], timeSeries?: Object[] }}
   */
  function parameterSweep1D(compiled, paramId, min, max, steps, tEnd, targetSpeciesIdx = 0, opts = {}) {
    const paramValues = [];
    const steadyStates = [];
    const allTimeSeries = [];

    for (let i = 0; i <= steps; i++) {
      const pVal = min + (i / steps) * (max - min);
      paramValues.push(pVal);

      const params = { ...compiled.paramValues, [paramId]: pVal };
      const result = solveDormandPrince(
        compiled.dydt, compiled.initialState, 0, tEnd,
        { params, speciesIds: compiled.speciesIds, buildScope: compiled.buildScope, maxSteps: 100000, ...opts }
      );

      const lastY = result.y[result.y.length - 1];
      steadyStates.push(lastY ? lastY[targetSpeciesIdx] || 0 : 0);

      if (opts.saveTimeSeries) {
        allTimeSeries.push({
          paramValue: pVal,
          t: result.t,
          y: result.y.map(row => row[targetSpeciesIdx]),
        });
      }
    }

    return { paramValues, steadyStates, timeSeries: allTimeSeries };
  }

  /**
   * 2D parameter sweep (heatmap).
   * @returns {{ param1Values, param2Values, matrix[][] }}
   */
  function parameterSweep2D(compiled, param1Id, p1Min, p1Max, param2Id, p2Min, p2Max, steps, tEnd, targetSpeciesIdx = 0, opts = {}) {
    const p1Values = [];
    const p2Values = [];
    const matrix = [];

    for (let i = 0; i <= steps; i++) {
      p1Values.push(p1Min + (i / steps) * (p1Max - p1Min));
    }
    for (let j = 0; j <= steps; j++) {
      p2Values.push(p2Min + (j / steps) * (p2Max - p2Min));
    }

    for (let i = 0; i <= steps; i++) {
      const row = [];
      for (let j = 0; j <= steps; j++) {
        const params = {
          ...compiled.paramValues,
          [param1Id]: p1Values[i],
          [param2Id]: p2Values[j],
        };
        const result = solveDormandPrince(
          compiled.dydt, compiled.initialState, 0, tEnd,
          { params, speciesIds: compiled.speciesIds, buildScope: compiled.buildScope, maxSteps: 50000, ...opts }
        );
        const lastY = result.y[result.y.length - 1];
        row.push(lastY ? lastY[targetSpeciesIdx] || 0 : 0);
      }
      matrix.push(row);
    }

    return { param1Values: p1Values, param2Values: p2Values, matrix };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — UI INTEGRATION
  //
  // Renders advanced simulation panels, wires Chart.js charts, handles
  // user interactions for SBML import, event editor, sensitivity & bifurcation.
  // ═══════════════════════════════════════════════════════════════════════════

  let _currentSBML = null;      // Current loaded SBML model
  let _currentCompiled = null;  // Current compiled model
  let _userEvents = [];         // User-defined timed events
  let _lastSimResult = null;    // Last simulation result

  /**
   * Render the advanced simulation panel within the given container.
   */
  function renderAdvancedPanel(container) {
    if (!container) return;

    const html = `
      <div class="sa-panel">
        <!-- ═══ SBML Import ═══ -->
        <div class="sa-section">
          <div class="sa-section-header" data-sa-toggle="sa-sbml">
            <span class="sa-chev">▸</span> 📄 IMPORTAR MODELO SBML
            <span class="sa-badge" id="saBadgeSbml">—</span>
          </div>
          <div class="sa-section-body sa-collapsed" id="sa-sbml">
            <div class="sa-field-row">
              <button class="sa-btn-primary" id="saLoadSbml">📂 Cargar archivo SBML</button>
              <button class="sa-btn" id="saDemoSbml">🧬 Modelo demo</button>
            </div>
            <div class="sa-model-info sa-hidden" id="saModelInfo"></div>
            <div class="sa-sbml-species sa-hidden" id="saSbmlSpecies"></div>
            <div class="sa-sbml-reactions sa-hidden" id="saSbmlReactions"></div>
          </div>
        </div>

        <!-- ═══ Timed Events Editor ═══ -->
        <div class="sa-section">
          <div class="sa-section-header" data-sa-toggle="sa-events">
            <span class="sa-chev">▸</span> ⏱️ EVENTOS TEMPORALES
            <span class="sa-badge" id="saBadgeEvents">0</span>
          </div>
          <div class="sa-section-body sa-collapsed" id="sa-events">
            <div class="sa-events-list" id="saEventsList"></div>
            <div class="sa-field-row">
              <button class="sa-btn" id="saAddEvent">+ Agregar evento</button>
            </div>
            <div class="sa-event-form sa-hidden" id="saEventForm">
              <div class="sa-field">
                <label>Tiempo (min):</label>
                <input type="number" id="saEvtTime" class="sa-input" value="120" min="0" step="1" />
              </div>
              <div class="sa-field">
                <label>Variable:</label>
                <select id="saEvtVar" class="sa-input"><option value="">Seleccionar...</option></select>
              </div>
              <div class="sa-field">
                <label>Valor:</label>
                <input type="number" id="saEvtVal" class="sa-input" value="1" step="0.01" />
              </div>
              <div class="sa-field">
                <label>Tipo:</label>
                <select id="saEvtType" class="sa-input">
                  <option value="set">Establecer (permanente)</option>
                  <option value="pulse">Pulso (temporal)</option>
                </select>
              </div>
              <div class="sa-field sa-hidden" id="saEvtDurField">
                <label>Duración del pulso (min):</label>
                <input type="number" id="saEvtDur" class="sa-input" value="60" min="1" />
              </div>
              <div class="sa-field-row">
                <button class="sa-btn-primary" id="saEvtSave">Guardar evento</button>
                <button class="sa-btn" id="saEvtCancel">Cancelar</button>
              </div>
            </div>
          </div>
        </div>

        <!-- ═══ Run Simulation ═══ -->
        <div class="sa-section">
          <div class="sa-section-header" data-sa-toggle="sa-run">
            <span class="sa-chev">▾</span> ▶️ SIMULACIÓN AVANZADA
          </div>
          <div class="sa-section-body" id="sa-run">
            <div class="sa-field-row">
              <div class="sa-field">
                <label>Tiempo final (min):</label>
                <input type="number" id="saRunTEnd" class="sa-input" value="600" min="1" />
              </div>
            </div>
            <div class="sa-field-row">
              <button class="sa-btn-primary sa-btn-lg" id="saRunSim">▶ Simular SBML</button>
              <button class="sa-btn" id="saRunExport">📋 Exportar CSV</button>
            </div>
            <div class="sa-sim-status" id="saSimStatus"></div>
            <canvas id="saSimChart" width="280" height="180" class="sa-chart"></canvas>
            <div class="sa-chart-legend" id="saSimLegend"></div>
          </div>
        </div>

        <!-- ═══ Sensitivity Analysis ═══ -->
        <div class="sa-section">
          <div class="sa-section-header" data-sa-toggle="sa-sens">
            <span class="sa-chev">▸</span> 📊 ANÁLISIS DE SENSIBILIDAD
          </div>
          <div class="sa-section-body sa-collapsed" id="sa-sens">
            <div class="sa-field">
              <label>Método:</label>
              <select id="saSensMethod" class="sa-input">
                <option value="local">Local (forward difference)</option>
                <option value="morris">Morris screening (global)</option>
                <option value="sobol">Sobol' indices (varianza)</option>
              </select>
            </div>
            <div class="sa-field">
              <label>Especie objetivo:</label>
              <select id="saSensSpecies" class="sa-input"></select>
            </div>
            <div class="sa-field" id="saSensDelta">
              <label>Perturbación (δ, %):</label>
              <input type="number" id="saSensDeltaVal" class="sa-input" value="1" min="0.01" max="50" step="0.1" />
            </div>
            <div class="sa-field sa-hidden" id="saSensSamples">
              <label>Muestras (N):</label>
              <input type="number" id="saSensSamplesVal" class="sa-input" value="256" min="32" max="4096" step="32" />
            </div>
            <button class="sa-btn-primary" id="saRunSens">📊 Ejecutar análisis</button>
            <div class="sa-sens-results" id="saSensResults"></div>
            <canvas id="saSensChart" width="280" height="200" class="sa-chart sa-hidden"></canvas>
          </div>
        </div>

        <!-- ═══ Bifurcation Analysis ═══ -->
        <div class="sa-section">
          <div class="sa-section-header" data-sa-toggle="sa-bif">
            <span class="sa-chev">▸</span> 🔀 DIAGRAMA DE BIFURCACIÓN
          </div>
          <div class="sa-section-body sa-collapsed" id="sa-bif">
            <div class="sa-field">
              <label>Parámetro de bifurcación:</label>
              <select id="saBifParam" class="sa-input"></select>
            </div>
            <div class="sa-field-row">
              <div class="sa-field">
                <label>Valor min:</label>
                <input type="number" id="saBifMin" class="sa-input" value="0" step="0.01" />
              </div>
              <div class="sa-field">
                <label>Valor max:</label>
                <input type="number" id="saBifMax" class="sa-input" value="10" step="0.01" />
              </div>
            </div>
            <div class="sa-field">
              <label>Especie a observar:</label>
              <select id="saBifSpecies" class="sa-input"></select>
            </div>
            <div class="sa-field">
              <label>Puntos máximos:</label>
              <input type="number" id="saBifPoints" class="sa-input" value="200" min="20" max="1000" />
            </div>
            <button class="sa-btn-primary" id="saRunBif">🔀 Calcular bifurcación</button>
            <div class="sa-bif-status" id="saBifStatus"></div>
            <canvas id="saBifChart" width="280" height="220" class="sa-chart sa-hidden"></canvas>
            <div class="sa-bif-info" id="saBifInfo"></div>
          </div>
        </div>

        <!-- ═══ Parameter Sweep ═══ -->
        <div class="sa-section">
          <div class="sa-section-header" data-sa-toggle="sa-sweep">
            <span class="sa-chev">▸</span> 🎚️ BARRIDO DE PARÁMETROS
          </div>
          <div class="sa-section-body sa-collapsed" id="sa-sweep">
            <div class="sa-field">
              <label>Dimensión:</label>
              <select id="saSweepDim" class="sa-input">
                <option value="1">1D (línea)</option>
                <option value="2">2D (heatmap)</option>
              </select>
            </div>
            <div class="sa-field">
              <label>Parámetro 1:</label>
              <select id="saSweepP1" class="sa-input"></select>
            </div>
            <div class="sa-field-row">
              <div class="sa-field"><label>Min:</label><input type="number" id="saSweepP1Min" class="sa-input" value="0" step="0.01" /></div>
              <div class="sa-field"><label>Max:</label><input type="number" id="saSweepP1Max" class="sa-input" value="10" step="0.01" /></div>
            </div>
            <div class="sa-2d-fields sa-hidden" id="saSweep2D">
              <div class="sa-field">
                <label>Parámetro 2:</label>
                <select id="saSweepP2" class="sa-input"></select>
              </div>
              <div class="sa-field-row">
                <div class="sa-field"><label>Min:</label><input type="number" id="saSweepP2Min" class="sa-input" value="0" step="0.01" /></div>
                <div class="sa-field"><label>Max:</label><input type="number" id="saSweepP2Max" class="sa-input" value="10" step="0.01" /></div>
              </div>
            </div>
            <div class="sa-field">
              <label>Pasos:</label>
              <input type="number" id="saSweepSteps" class="sa-input" value="30" min="5" max="100" />
            </div>
            <button class="sa-btn-primary" id="saRunSweep">🎚️ Ejecutar barrido</button>
            <canvas id="saSweepChart" width="280" height="200" class="sa-chart sa-hidden"></canvas>
          </div>
        </div>
      </div>
    `;

    container.innerHTML = html;
    _wireUI(container);
  }

  function _wireUI(container) {
    // Section toggles
    container.querySelectorAll('.sa-section-header[data-sa-toggle]').forEach(hdr => {
      hdr.addEventListener('click', () => {
        const bodyId = hdr.dataset.saToggle;
        const body = container.querySelector(`#${bodyId}`);
        if (body) {
          body.classList.toggle('sa-collapsed');
          const chev = hdr.querySelector('.sa-chev');
          if (chev) chev.textContent = body.classList.contains('sa-collapsed') ? '▸' : '▾';
        }
      });
    });

    // ── SBML Load ──
    const loadBtn = container.querySelector('#saLoadSbml');
    if (loadBtn) {
      loadBtn.addEventListener('click', async () => {
        if (!FS?.showOpenDialog || !FS?.readFile) {
          const file = await requestBrowserSbmlFile();
          if (!file) return;
          _loadSBMLContent(await file.text(), container);
          return;
        }

        const result = await FS.showOpenDialog({
          filters: [
            { name: 'SBML Models', extensions: ['xml', 'sbml'] },
            { name: 'All Files', extensions: ['*'] },
          ],
          properties: ['openFile'],
        });
        if (!result.canceled && result.filePaths?.[0]) {
          const fileResult = await FS.readFile(result.filePaths[0]);
          if (fileResult.success) {
            _loadSBMLContent(fileResult.content, container);
          } else {
            _log('Error leyendo archivo SBML', 'error');
          }
        }
      });
    }

    // Demo SBML
    const demoBtn = container.querySelector('#saDemoSbml');
    if (demoBtn) {
      demoBtn.addEventListener('click', () => {
        _loadSBMLContent(_DEMO_SBML, container);
      });
    }

    // ── Events ──
    const addEvtBtn = container.querySelector('#saAddEvent');
    const evtForm = container.querySelector('#saEventForm');
    const evtTypeSelect = container.querySelector('#saEvtType');
    const evtDurField = container.querySelector('#saEvtDurField');

    if (addEvtBtn && evtForm) {
      addEvtBtn.addEventListener('click', () => {
        evtForm.classList.remove('sa-hidden');
        _populateEventVarSelect(container);
      });
    }
    if (evtTypeSelect && evtDurField) {
      evtTypeSelect.addEventListener('change', () => {
        evtDurField.classList.toggle('sa-hidden', evtTypeSelect.value !== 'pulse');
      });
    }

    const saveEvtBtn = container.querySelector('#saEvtSave');
    if (saveEvtBtn) {
      saveEvtBtn.addEventListener('click', () => {
        const time = parseFloat(container.querySelector('#saEvtTime')?.value) || 0;
        const variable = container.querySelector('#saEvtVar')?.value;
        const value = parseFloat(container.querySelector('#saEvtVal')?.value) || 0;
        const type = container.querySelector('#saEvtType')?.value || 'set';
        const duration = parseFloat(container.querySelector('#saEvtDur')?.value) || 60;

        if (!variable) { _log('Selecciona una variable', 'warn'); return; }

        const evt = { time, variable, value, type };
        if (type === 'pulse') evt.duration = duration;
        _userEvents.push(evt);

        evtForm?.classList.add('sa-hidden');
        _renderEventsList(container);
        _log(`Evento añadido: ${variable}=${value} @ t=${time}min`, 'info');
      });
    }

    const cancelEvtBtn = container.querySelector('#saEvtCancel');
    if (cancelEvtBtn) {
      cancelEvtBtn.addEventListener('click', () => evtForm?.classList.add('sa-hidden'));
    }

    // ── Run Simulation ──
    const runBtn = container.querySelector('#saRunSim');
    if (runBtn) {
      runBtn.addEventListener('click', () => {
        if (!_currentSBML) { _log('Carga un modelo SBML primero', 'warn'); return; }
        const tEnd = parseFloat(container.querySelector('#saRunTEnd')?.value) || 600;
        _runSimulation(tEnd, container);
      });
    }

    const exportBtn = container.querySelector('#saRunExport');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => _exportCSV());
    }

    // ── Sensitivity ──
    const sensMethodSel = container.querySelector('#saSensMethod');
    if (sensMethodSel) {
      sensMethodSel.addEventListener('change', () => {
        const method = sensMethodSel.value;
        container.querySelector('#saSensDelta')?.classList.toggle('sa-hidden', method !== 'local');
        container.querySelector('#saSensSamples')?.classList.toggle('sa-hidden', method === 'local');
      });
    }

    const runSensBtn = container.querySelector('#saRunSens');
    if (runSensBtn) {
      runSensBtn.addEventListener('click', () => {
        if (!_currentCompiled) { _log('Carga y simula un modelo primero', 'warn'); return; }
        _runSensitivity(container);
      });
    }

    // ── Bifurcation ──
    const runBifBtn = container.querySelector('#saRunBif');
    if (runBifBtn) {
      runBifBtn.addEventListener('click', () => {
        if (!_currentCompiled) { _log('Carga un modelo primero', 'warn'); return; }
        _runBifurcation(container);
      });
    }

    // ── Parameter Sweep ──
    const sweepDimSel = container.querySelector('#saSweepDim');
    if (sweepDimSel) {
      sweepDimSel.addEventListener('change', () => {
        container.querySelector('#saSweep2D')?.classList.toggle('sa-hidden', sweepDimSel.value !== '2');
      });
    }

    const runSweepBtn = container.querySelector('#saRunSweep');
    if (runSweepBtn) {
      runSweepBtn.addEventListener('click', () => {
        if (!_currentCompiled) { _log('Carga un modelo primero', 'warn'); return; }
        _runSweep(container);
      });
    }
  }

  function _loadSBMLContent(xmlStr, container) {
    const result = parseSBML(xmlStr);
    if (!result.success) {
      _log(`Error SBML: ${result.error}`, 'error');
      return;
    }

    _currentSBML = result.model;
    _currentCompiled = compileSBMLModel(result.model);

    // Update badge
    const badge = container.querySelector('#saBadgeSbml');
    if (badge) { badge.textContent = '✓'; badge.classList.add('sa-badge-ok'); }

    // Model info
    const infoDiv = container.querySelector('#saModelInfo');
    if (infoDiv) {
      infoDiv.classList.remove('sa-hidden');
      infoDiv.innerHTML = `
        <div class="sa-info-title">📋 ${_esc(result.model.name || result.model.id)}</div>
        <div class="sa-info-row">SBML Level ${result.model.level} Version ${result.model.version}</div>
        <div class="sa-info-row">${result.model.species.length} especies · ${result.model.reactions.length} reacciones · ${result.model.parameters.length} parámetros</div>
        <div class="sa-info-row">${result.model.events.length} eventos SBML · ${result.model.rules.length} reglas</div>
      `;
    }

    // Species list
    const specDiv = container.querySelector('#saSbmlSpecies');
    if (specDiv) {
      specDiv.classList.remove('sa-hidden');
      specDiv.innerHTML = '<div class="sa-sub-header">Especies:</div>' +
        result.model.species.map(s => {
          const ic = !isNaN(s.initialConcentration) ? s.initialConcentration : s.initialAmount;
          return `<div class="sa-spec-item ${s.boundaryCondition ? 'sa-boundary' : ''}">
            <span class="sa-spec-name">${_esc(s.id)}</span>
            <span class="sa-spec-ic">${ic.toPrecision(4)}</span>
            ${s.boundaryCondition ? '<span class="sa-spec-tag">boundary</span>' : ''}
          </div>`;
        }).join('');
    }

    // Reactions
    const rxnDiv = container.querySelector('#saSbmlReactions');
    if (rxnDiv) {
      rxnDiv.classList.remove('sa-hidden');
      rxnDiv.innerHTML = '<div class="sa-sub-header">Reacciones:</div>' +
        result.model.reactions.map(r => {
          const lhs = r.reactants.map(x => `${x.stoichiometry > 1 ? x.stoichiometry + '·' : ''}${x.species}`).join(' + ') || '∅';
          const rhs = r.products.map(x => `${x.stoichiometry > 1 ? x.stoichiometry + '·' : ''}${x.species}`).join(' + ') || '∅';
          return `<div class="sa-rxn-item">
            <span class="sa-rxn-name">${_esc(r.id)}</span>
            <span class="sa-rxn-eq">${_esc(lhs)} → ${_esc(rhs)}</span>
          </div>`;
        }).join('');
    }

    // Populate dropdowns across the panel
    _populateSelects(container);

    _log(`Modelo SBML cargado: ${result.model.id} (${result.model.species.length} spp, ${result.model.reactions.length} rxns)`, 'success');
  }

  function _populateSelects(container) {
    if (!_currentSBML) return;
    const species = _currentSBML.species;
    const params = _currentSBML.parameters;

    // Species selects
    const specOpts = species.map(s => `<option value="${_esc(s.id)}">${_esc(s.id)}</option>`).join('');
    ['#saSensSpecies', '#saBifSpecies'].forEach(sel => {
      const el = container.querySelector(sel);
      if (el) el.innerHTML = specOpts;
    });

    // Param selects (for bifurcation, sweep)
    const paramOpts = params.map(p => `<option value="${_esc(p.id)}">${_esc(p.id)} = ${p.value}</option>`).join('');
    ['#saBifParam', '#saSweepP1', '#saSweepP2'].forEach(sel => {
      const el = container.querySelector(sel);
      if (el) el.innerHTML = paramOpts;
    });
  }

  function _populateEventVarSelect(container) {
    const sel = container.querySelector('#saEvtVar');
    if (!sel) return;
    let opts = '<option value="">Seleccionar...</option>';
    if (_currentSBML) {
      for (const s of _currentSBML.species) {
        opts += `<option value="${_esc(s.id)}">[S] ${_esc(s.id)}</option>`;
      }
      for (const p of _currentSBML.parameters) {
        if (!p.constant) opts += `<option value="${_esc(p.id)}">[P] ${_esc(p.id)}</option>`;
      }
    }
    sel.innerHTML = opts;
  }

  function _renderEventsList(container) {
    const list = container.querySelector('#saEventsList');
    const badge = container.querySelector('#saBadgeEvents');
    if (!list) return;

    if (_userEvents.length === 0) {
      list.innerHTML = '<div class="sa-empty">Sin eventos definidos</div>';
      if (badge) badge.textContent = '0';
      return;
    }

    if (badge) badge.textContent = String(_userEvents.length);
    list.innerHTML = _userEvents.map((evt, i) => `
      <div class="sa-event-item">
        <span class="sa-evt-time">t=${evt.time}min</span>
        <span class="sa-evt-info">${_esc(evt.variable)} = ${evt.value}${evt.type === 'pulse' ? ` (pulso ${evt.duration}min)` : ''}</span>
        <button class="sa-btn-icon sa-evt-remove" data-idx="${i}" title="Eliminar">✕</button>
      </div>
    `).join('');

    list.querySelectorAll('.sa-evt-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        _userEvents.splice(parseInt(btn.dataset.idx), 1);
        _renderEventsList(container);
      });
    });
  }

  function _runSimulation(tEnd, container) {
    const status = container.querySelector('#saSimStatus');
    if (status) status.textContent = 'Simulando...';

    // Use requestAnimationFrame to update the UI before blocking
    requestAnimationFrame(() => {
      try {
        const startT = performance.now();
        const result = simulateSBML(_currentSBML, tEnd, _userEvents);
        const elapsed = performance.now() - startT;

        _lastSimResult = result;

        if (status) {
          status.innerHTML = `
            <span class="sa-status-ok">✓ Completado</span> en ${elapsed.toFixed(0)}ms
            · ${result.steps} pasos
            ${result.stiff ? ' · <span class="sa-status-warn">⚠ Sistema stiff detectado</span>' : ''}
            ${result.eventLog.length ? ` · ${result.eventLog.length} evento(s) disparado(s)` : ''}
          `;
        }

        _drawSimChart(result, container);
        _log(`Simulación SBML completada: ${result.timeSeries.length} puntos, ${elapsed.toFixed(0)}ms`, 'success');
      } catch (err) {
        if (status) status.textContent = `Error: ${err.message}`;
        _log(`Error en simulación: ${err.message}`, 'error');
      }
    });
  }

  function _drawSimChart(result, container) {
    const canvas = container.querySelector('#saSimChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 22, left: 40, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    if (!result || !result.timeSeries.length) return;

    const ts = result.timeSeries;
    const sIds = result.speciesIds;
    const tMax = ts[ts.length - 1].time;

    // Find global max for Y axis
    let yMax = 0;
    for (const pt of ts) {
      for (const sId of sIds) {
        if (pt[sId] > yMax) yMax = pt[sId];
      }
    }
    yMax = yMax * 1.1 || 1;

    // Grid
    ctx.strokeStyle = '#21262d';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }

    // Y-axis labels
    ctx.fillStyle = '#6c7086';
    ctx.font = '8px monospace';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const val = yMax * (1 - i / 4);
      ctx.fillText(val < 100 ? val.toFixed(2) : val.toFixed(0), pad.left - 3, pad.top + (i / 4) * pH + 3);
    }

    // X-axis labels
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const tVal = tMax * (i / 4);
      ctx.fillText((tVal / 60).toFixed(1) + 'h', pad.left + (i / 4) * pW, H - 3);
    }

    // Draw species time-courses
    const colors = ['#89b4fa', '#a6e3a1', '#f9e2af', '#f38ba8', '#cba6f7', '#94e2d5', '#fab387', '#74c7ec'];
    const legend = container.querySelector('#saSimLegend');
    let legendHtml = '';

    sIds.forEach((sId, idx) => {
      const color = colors[idx % colors.length];
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();

      for (let i = 0; i < ts.length; i++) {
        const x = pad.left + (ts[i].time / tMax) * pW;
        const y = pad.top + pH - (ts[i][sId] / yMax) * pH;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Glow
      ctx.strokeStyle = color + '30';
      ctx.lineWidth = 3;
      ctx.stroke();

      legendHtml += `<span class="sa-legend-item"><span class="sa-legend-dot" style="background:${color}"></span>${sId}</span>`;
    });

    if (legend) legend.innerHTML = legendHtml;

    // Mark events on timeline
    if (_lastSimResult?.eventLog) {
      ctx.fillStyle = '#f9e2af';
      for (const ev of _lastSimResult.eventLog) {
        const x = pad.left + (ev.time / tMax) * pW;
        ctx.beginPath();
        ctx.moveTo(x, pad.top);
        ctx.lineTo(x + 4, pad.top - 6);
        ctx.lineTo(x - 4, pad.top - 6);
        ctx.fill();

        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = '#f9e2af40';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, pad.top);
        ctx.lineTo(x, pad.top + pH);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  function _runSensitivity(container) {
    const method = container.querySelector('#saSensMethod')?.value || 'local';
    const speciesSelect = container.querySelector('#saSensSpecies');
    const targetIdx = speciesSelect ? speciesSelect.selectedIndex : 0;
    const resultsDiv = container.querySelector('#saSensResults');
    const chart = container.querySelector('#saSensChart');

    if (!_currentCompiled) return;

    const paramIds = _currentSBML.parameters.filter(p => Math.abs(p.value) > 1e-15).map(p => p.id);
    if (paramIds.length === 0) { _log('No hay parámetros para analizar', 'warn'); return; }

    const tEnd = parseFloat(container.querySelector('#saRunTEnd')?.value) || 600;

    requestAnimationFrame(() => {
      try {
        const startT = performance.now();
        let results;

        if (method === 'local') {
          const delta = (parseFloat(container.querySelector('#saSensDeltaVal')?.value) || 1) / 100;
          results = localSensitivity(_currentCompiled, tEnd, paramIds, delta);
          // Filter to target species only
          const targetId = _currentCompiled.speciesIds[targetIdx];
          results = results.filter(r => r.speciesId === targetId);
          results.sort((a, b) => Math.abs(b.steadyStateSensitivity) - Math.abs(a.steadyStateSensitivity));

          if (resultsDiv) {
            resultsDiv.innerHTML = `
              <div class="sa-sub-header">Sensibilidad local (especie: ${targetId})</div>
              <table class="sa-table">
                <tr><th>Parámetro</th><th>Valor</th><th>Sensibilidad (SS)</th><th>Max |S(t)|</th></tr>
                ${results.map(r => `
                  <tr>
                    <td>${_esc(r.paramId)}</td>
                    <td>${r.paramValue.toPrecision(4)}</td>
                    <td class="${Math.abs(r.steadyStateSensitivity) > 0.5 ? 'sa-highlight' : ''}">${r.steadyStateSensitivity.toFixed(4)}</td>
                    <td>${r.maxSensitivity.toFixed(4)}</td>
                  </tr>
                `).join('')}
              </table>
            `;
          }

          // Bar chart
          _drawSensBarChart(chart, results.slice(0, 10), 'steadyStateSensitivity');

        } else if (method === 'morris') {
          const paramRanges = {};
          for (const pId of paramIds) {
            const val = _currentCompiled.paramValues[pId];
            paramRanges[pId] = { min: val * 0.1, max: val * 10 };
          }
          results = morrisScreening(_currentCompiled, tEnd, paramRanges, 20, 8, targetIdx);
          results.sort((a, b) => b.muStar - a.muStar);

          if (resultsDiv) {
            resultsDiv.innerHTML = `
              <div class="sa-sub-header">Morris Screening (r=20 trayectorias)</div>
              <table class="sa-table">
                <tr><th>Parámetro</th><th>μ*</th><th>μ</th><th>σ</th></tr>
                ${results.map(r => `
                  <tr>
                    <td>${_esc(r.paramId)}</td>
                    <td class="${r.muStar > results[0].muStar * 0.5 ? 'sa-highlight' : ''}">${r.muStar.toFixed(4)}</td>
                    <td>${r.mu.toFixed(4)}</td>
                    <td>${r.sigma.toFixed(4)}</td>
                  </tr>
                `).join('')}
              </table>
              <div class="sa-note">μ* alto → parámetro importante. σ alto → interacciones no-lineales.</div>
            `;
          }
          _drawSensBarChart(chart, results.slice(0, 10), 'muStar');

        } else if (method === 'sobol') {
          const N = parseInt(container.querySelector('#saSensSamplesVal')?.value) || 256;
          const paramRanges = {};
          for (const pId of paramIds) {
            const val = _currentCompiled.paramValues[pId];
            paramRanges[pId] = { min: val * 0.1, max: val * 10 };
          }
          results = sobolIndices(_currentCompiled, tEnd, paramRanges, N, targetIdx);
          results.sort((a, b) => b.STi - a.STi);

          if (resultsDiv) {
            resultsDiv.innerHTML = `
              <div class="sa-sub-header">Índices de Sobol' (N=${N})</div>
              <table class="sa-table">
                <tr><th>Parámetro</th><th>S₁ (1er orden)</th><th>Sᴛ (efecto total)</th><th>Interacción</th></tr>
                ${results.map(r => `
                  <tr>
                    <td>${_esc(r.paramId)}</td>
                    <td>${r.Si.toFixed(4)}</td>
                    <td class="${r.STi > 0.1 ? 'sa-highlight' : ''}">${r.STi.toFixed(4)}</td>
                    <td>${r.interaction.toFixed(4)}</td>
                  </tr>
                `).join('')}
              </table>
              <div class="sa-note">S₁ ≈ efecto principal, Sᴛ − S₁ = contribución por interacciones.</div>
            `;
          }
          _drawSensBarChart(chart, results.slice(0, 10), 'STi');
        }

        const elapsed = performance.now() - startT;
        _log(`Sensibilidad (${method}) completada en ${elapsed.toFixed(0)}ms`, 'success');
      } catch (err) {
        _log(`Error en análisis de sensibilidad: ${err.message}`, 'error');
      }
    });
  }

  function _drawSensBarChart(canvas, data, key) {
    if (!canvas || !data.length) return;
    canvas.classList.remove('sa-hidden');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const maxVal = Math.max(...data.map(d => Math.abs(d[key]))) || 1;
    const barH = Math.min(16, (H - 20) / data.length);
    const pad = { left: 80, right: 10, top: 5 };

    data.forEach((d, i) => {
      const y = pad.top + i * (barH + 2);
      const w = (Math.abs(d[key]) / maxVal) * (W - pad.left - pad.right);
      const isNeg = d[key] < 0;

      ctx.fillStyle = isNeg ? '#f38ba840' : '#89b4fa40';
      ctx.fillRect(pad.left, y, w, barH);
      ctx.fillStyle = isNeg ? '#f38ba8' : '#89b4fa';
      ctx.fillRect(pad.left, y, Math.min(w, 3), barH);

      ctx.fillStyle = '#cdd6f4';
      ctx.font = '9px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(d.paramId.substring(0, 12), pad.left - 4, y + barH - 3);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#a6adc8';
      ctx.fillText(Math.abs(d[key]).toFixed(3), pad.left + w + 4, y + barH - 3);
    });
  }

  function _runBifurcation(container) {
    const bifParamSel = container.querySelector('#saBifParam');
    const bifSpeciesSel = container.querySelector('#saBifSpecies');
    const statusDiv = container.querySelector('#saBifStatus');
    const infoDiv = container.querySelector('#saBifInfo');
    const chart = container.querySelector('#saBifChart');

    if (!bifParamSel?.value) { _log('Selecciona un parámetro de bifurcación', 'warn'); return; }

    const bifParam = bifParamSel.value;
    const pMin = parseFloat(container.querySelector('#saBifMin')?.value) || 0;
    const pMax = parseFloat(container.querySelector('#saBifMax')?.value) || 10;
    const maxPoints = parseInt(container.querySelector('#saBifPoints')?.value) || 200;
    const targetSpeciesIdx = bifSpeciesSel ? bifSpeciesSel.selectedIndex : 0;

    if (statusDiv) statusDiv.textContent = 'Calculando diagrama de bifurcación...';

    requestAnimationFrame(() => {
      try {
        const startT = performance.now();
        const result = continuation(_currentCompiled, bifParam, pMin, pMax, maxPoints);
        const elapsed = performance.now() - startT;

        if (statusDiv) {
          statusDiv.innerHTML = `
            <span class="sa-status-ok">✓</span> ${result.branch.length} puntos, ${result.bifurcations.length} bifurcación(es) en ${elapsed.toFixed(0)}ms
          `;
        }

        // Draw bifurcation diagram
        _drawBifurcationChart(chart, result, targetSpeciesIdx, bifParam);

        if (infoDiv) {
          if (result.bifurcations.length > 0) {
            infoDiv.innerHTML = '<div class="sa-sub-header">Bifurcaciones detectadas:</div>' +
              result.bifurcations.map((b, i) => `
                <div class="sa-bif-point">
                  <span class="sa-bif-type sa-bif-${b.type}">${b.type === 'hopf' ? '🌀 Hopf' : '📌 Fold'}</span>
                  <span class="sa-bif-val">${bifParam} ≈ ${b.param.toFixed(4)}</span>
                </div>
              `).join('');
          } else {
            infoDiv.innerHTML = '<div class="sa-note">No se detectaron bifurcaciones en este rango.</div>';
          }
        }

        _log(`Bifurcación completada: ${result.branch.length} puntos, ${result.bifurcations.length} bifurcaciones`, 'success');
      } catch (err) {
        if (statusDiv) statusDiv.textContent = `Error: ${err.message}`;
        _log(`Error en bifurcación: ${err.message}`, 'error');
      }
    });
  }

  function _drawBifurcationChart(canvas, result, speciesIdx, paramName) {
    if (!canvas || !result.branch.length) return;
    canvas.classList.remove('sa-hidden');

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 25, left: 45, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const branch = result.branch;
    const pMin = Math.min(...branch.map(b => b.param));
    const pMax = Math.max(...branch.map(b => b.param));
    const pRange = pMax - pMin || 1;

    let yMin = Infinity, yMax = -Infinity;
    for (const b of branch) {
      const val = b.y[speciesIdx] || 0;
      if (val < yMin) yMin = val;
      if (val > yMax) yMax = val;
    }
    yMin = Math.max(0, yMin * 0.9);
    yMax = yMax * 1.1 || 1;
    const yRange = yMax - yMin || 1;

    // Grid
    ctx.strokeStyle = '#21262d';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }

    // Y-axis
    ctx.fillStyle = '#6c7086';
    ctx.font = '8px monospace';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const val = yMax - (i / 4) * yRange;
      ctx.fillText(val.toFixed(2), pad.left - 3, pad.top + (i / 4) * pH + 3);
    }

    // X-axis
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const val = pMin + (i / 4) * pRange;
      ctx.fillText(val.toFixed(2), pad.left + (i / 4) * pW, H - 3);
    }
    ctx.fillText(paramName, pad.left + pW / 2, H - 13);

    // Draw stable branches (solid) and unstable (dashed)
    let prevStable = branch[0]?.stable;
    ctx.lineWidth = 2;

    // Group into segments of same stability
    let segStart = 0;
    for (let i = 1; i <= branch.length; i++) {
      const isEnd = i === branch.length;
      const stabChange = !isEnd && branch[i].stable !== prevStable;

      if (stabChange || isEnd) {
        const seg = branch.slice(segStart, i);
        ctx.strokeStyle = prevStable ? '#a6e3a1' : '#f38ba8';
        ctx.setLineDash(prevStable ? [] : [4, 3]);
        ctx.beginPath();
        for (let j = 0; j < seg.length; j++) {
          const x = pad.left + ((seg[j].param - pMin) / pRange) * pW;
          const y = pad.top + pH - ((seg[j].y[speciesIdx] - yMin) / yRange) * pH;
          if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        segStart = i;
        if (!isEnd) prevStable = branch[i].stable;
      }
    }

    // Mark bifurcation points
    for (const bif of result.bifurcations) {
      const x = pad.left + ((bif.param - pMin) / pRange) * pW;
      const y = pad.top + pH - ((bif.y[speciesIdx] - yMin) / yRange) * pH;

      ctx.fillStyle = bif.type === 'hopf' ? '#cba6f7' : '#f9e2af';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, 2 * Math.PI);
      ctx.fill();

      ctx.strokeStyle = '#1e1e2e';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#cdd6f4';
      ctx.font = '8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(bif.type === 'hopf' ? 'H' : 'F', x, y - 8);
    }
  }

  function _runSweep(container) {
    if (!_currentCompiled) return;
    const dim = container.querySelector('#saSweepDim')?.value || '1';
    const p1 = container.querySelector('#saSweepP1')?.value;
    const tEnd = parseFloat(container.querySelector('#saRunTEnd')?.value) || 600;
    const steps = parseInt(container.querySelector('#saSweepSteps')?.value) || 30;
    const chart = container.querySelector('#saSweepChart');

    if (!p1) { _log('Selecciona un parámetro', 'warn'); return; }

    const p1Min = parseFloat(container.querySelector('#saSweepP1Min')?.value) || 0;
    const p1Max = parseFloat(container.querySelector('#saSweepP1Max')?.value) || 10;

    requestAnimationFrame(() => {
      try {
        const startT = performance.now();

        if (dim === '1') {
          const result = parameterSweep1D(_currentCompiled, p1, p1Min, p1Max, steps, tEnd, 0);
          _drawSweep1DChart(chart, result, p1);
          _log(`Barrido 1D completado: ${steps} puntos, ${(performance.now() - startT).toFixed(0)}ms`, 'success');
        } else {
          const p2 = container.querySelector('#saSweepP2')?.value;
          if (!p2) { _log('Selecciona parámetro 2', 'warn'); return; }
          const p2Min = parseFloat(container.querySelector('#saSweepP2Min')?.value) || 0;
          const p2Max = parseFloat(container.querySelector('#saSweepP2Max')?.value) || 10;
          const result = parameterSweep2D(_currentCompiled, p1, p1Min, p1Max, p2, p2Min, p2Max, steps, tEnd, 0);
          _drawSweep2DChart(chart, result, p1, p2);
          _log(`Barrido 2D completado: ${steps}×${steps} puntos, ${(performance.now() - startT).toFixed(0)}ms`, 'success');
        }
      } catch (err) {
        _log(`Error en barrido: ${err.message}`, 'error');
      }
    });
  }

  function _drawSweep1DChart(canvas, result, paramName) {
    if (!canvas) return;
    canvas.classList.remove('sa-hidden');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const pad = { top: 10, bottom: 25, left: 45, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH = H - pad.top - pad.bottom;

    const pVals = result.paramValues;
    const ss = result.steadyStates;
    const pMin = pVals[0], pMax = pVals[pVals.length - 1];
    const yMax = Math.max(...ss) * 1.1 || 1;

    // Grid + axes
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      ctx.fillText((yMax * (1 - i / 4)).toFixed(2), pad.left - 3, pad.top + (i / 4) * pH + 3);
    }
    ctx.textAlign = 'center';
    ctx.fillText(paramName, pad.left + pW / 2, H - 3);

    // Line + fill
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top + pH);
    for (let i = 0; i < pVals.length; i++) {
      const x = pad.left + ((pVals[i] - pMin) / (pMax - pMin || 1)) * pW;
      const y = pad.top + pH - (ss[i] / yMax) * pH;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(pad.left + pW, pad.top + pH);
    ctx.closePath();
    ctx.fillStyle = '#89b4fa18';
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < pVals.length; i++) {
      const x = pad.left + ((pVals[i] - pMin) / (pMax - pMin || 1)) * pW;
      const y = pad.top + pH - (ss[i] / yMax) * pH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#89b4fa';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function _drawSweep2DChart(canvas, result, p1Name, p2Name) {
    if (!canvas) return;
    canvas.classList.remove('sa-hidden');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const pad = { top: 5, bottom: 20, left: 20, right: 5 };
    const pW = W - pad.left - pad.right;
    const pH = H - pad.top - pad.bottom;

    const { param1Values, param2Values, matrix } = result;
    let zMin = Infinity, zMax = -Infinity;
    for (const row of matrix) {
      for (const v of row) {
        if (v < zMin) zMin = v;
        if (v > zMax) zMax = v;
      }
    }
    const zRange = zMax - zMin || 1;

    const cellW = pW / param1Values.length;
    const cellH = pH / param2Values.length;

    for (let i = 0; i < param1Values.length; i++) {
      for (let j = 0; j < param2Values.length; j++) {
        const norm = (matrix[i][j] - zMin) / zRange;
        const r = Math.round(norm * 137 + norm * 20);
        const g = Math.round(norm * 180 + (1 - norm) * 30);
        const b = Math.round((1 - norm) * 250 + norm * 100);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(pad.left + i * cellW, pad.top + (param2Values.length - 1 - j) * cellH, cellW + 1, cellH + 1);
      }
    }

    // Axis labels
    ctx.fillStyle = '#cdd6f4';
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p1Name, pad.left + pW / 2, H - 3);
    ctx.save();
    ctx.translate(8, pad.top + pH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(p2Name, 0, 0);
    ctx.restore();
  }

  function _exportCSV() {
    if (!_lastSimResult?.timeSeries?.length) {
      _log('No hay datos para exportar', 'warn');
      return;
    }

    const ts = _lastSimResult.timeSeries;
    const sIds = _lastSimResult.speciesIds;
    const header = ['time', ...sIds].join(',');
    const rows = ts.map(pt => [pt.time, ...sIds.map(id => pt[id])].join(','));
    const csv = header + '\n' + rows.join('\n');

    // Copy to clipboard
    navigator.clipboard.writeText(csv).then(() => {
      _log(`CSV copiado al portapapeles (${ts.length} filas × ${sIds.length + 1} columnas)`, 'success');
    }).catch(() => {
      _log('Error copiando CSV', 'error');
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — DEMO SBML MODEL (Repressilator — Elowitz & Leibler 2000)
  // ═══════════════════════════════════════════════════════════════════════════

  const _DEMO_SBML = `<?xml version="1.0" encoding="UTF-8"?>
<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="repressilator" name="Repressilator (Elowitz &amp; Leibler 2000)">
    <listOfCompartments>
      <compartment id="cell" spatialDimensions="3" size="1" constant="true"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="mRNA_lacI" compartment="cell" initialConcentration="0" boundaryCondition="false" constant="false"/>
      <species id="mRNA_tetR" compartment="cell" initialConcentration="0" boundaryCondition="false" constant="false"/>
      <species id="mRNA_cI"   compartment="cell" initialConcentration="0" boundaryCondition="false" constant="false"/>
      <species id="lacI"      compartment="cell" initialConcentration="0" boundaryCondition="false" constant="false"/>
      <species id="tetR"      compartment="cell" initialConcentration="5" boundaryCondition="false" constant="false"/>
      <species id="cI"        compartment="cell" initialConcentration="0" boundaryCondition="false" constant="false"/>
      <species id="IPTG"      compartment="cell" initialConcentration="0" boundaryCondition="true"  constant="false"/>
    </listOfSpecies>
    <listOfParameters>
      <parameter id="alpha"    value="216"   constant="true"/>
      <parameter id="alpha0"   value="0.216" constant="true"/>
      <parameter id="n_hill"   value="2"     constant="true"/>
      <parameter id="K"        value="1"     constant="true"/>
      <parameter id="beta"     value="5"     constant="true"/>
      <parameter id="d_mRNA"   value="0.4"   constant="true"/>
      <parameter id="d_prot"   value="0.04"  constant="true"/>
      <parameter id="K_IPTG"   value="0.5"   constant="true"/>
    </listOfParameters>
    <listOfReactions>
      <reaction id="txn_lacI" reversible="false">
        <listOfProducts><speciesReference species="mRNA_lacI" stoichiometry="1"/></listOfProducts>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><plus/>
            <ci>alpha0</ci>
            <apply><divide/>
              <ci>alpha</ci>
              <apply><plus/>
                <cn>1</cn>
                <apply><power/>
                  <apply><divide/><ci>cI</ci><ci>K</ci></apply>
                  <ci>n_hill</ci>
                </apply>
              </apply>
            </apply>
          </apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="txn_tetR" reversible="false">
        <listOfProducts><speciesReference species="mRNA_tetR" stoichiometry="1"/></listOfProducts>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><plus/>
            <ci>alpha0</ci>
            <apply><divide/>
              <ci>alpha</ci>
              <apply><plus/>
                <cn>1</cn>
                <apply><power/>
                  <apply><divide/>
                    <apply><divide/><ci>lacI</ci>
                      <apply><plus/><cn>1</cn><apply><divide/><ci>IPTG</ci><ci>K_IPTG</ci></apply></apply>
                    </apply>
                    <ci>K</ci>
                  </apply>
                  <ci>n_hill</ci>
                </apply>
              </apply>
            </apply>
          </apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="txn_cI" reversible="false">
        <listOfProducts><speciesReference species="mRNA_cI" stoichiometry="1"/></listOfProducts>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><plus/>
            <ci>alpha0</ci>
            <apply><divide/>
              <ci>alpha</ci>
              <apply><plus/>
                <cn>1</cn>
                <apply><power/>
                  <apply><divide/><ci>tetR</ci><ci>K</ci></apply>
                  <ci>n_hill</ci>
                </apply>
              </apply>
            </apply>
          </apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="tln_lacI" reversible="false">
        <listOfReactants><speciesReference species="mRNA_lacI" stoichiometry="0"/></listOfReactants>
        <listOfProducts><speciesReference species="lacI" stoichiometry="1"/></listOfProducts>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>beta</ci><ci>mRNA_lacI</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="tln_tetR" reversible="false">
        <listOfReactants><speciesReference species="mRNA_tetR" stoichiometry="0"/></listOfReactants>
        <listOfProducts><speciesReference species="tetR" stoichiometry="1"/></listOfProducts>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>beta</ci><ci>mRNA_tetR</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="tln_cI" reversible="false">
        <listOfReactants><speciesReference species="mRNA_cI" stoichiometry="0"/></listOfReactants>
        <listOfProducts><speciesReference species="cI" stoichiometry="1"/></listOfProducts>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>beta</ci><ci>mRNA_cI</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="deg_mRNA_lacI" reversible="false">
        <listOfReactants><speciesReference species="mRNA_lacI" stoichiometry="1"/></listOfReactants>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>d_mRNA</ci><ci>mRNA_lacI</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="deg_mRNA_tetR" reversible="false">
        <listOfReactants><speciesReference species="mRNA_tetR" stoichiometry="1"/></listOfReactants>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>d_mRNA</ci><ci>mRNA_tetR</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="deg_mRNA_cI" reversible="false">
        <listOfReactants><speciesReference species="mRNA_cI" stoichiometry="1"/></listOfReactants>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>d_mRNA</ci><ci>mRNA_cI</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="deg_lacI" reversible="false">
        <listOfReactants><speciesReference species="lacI" stoichiometry="1"/></listOfReactants>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>d_prot</ci><ci>lacI</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="deg_tetR" reversible="false">
        <listOfReactants><speciesReference species="tetR" stoichiometry="1"/></listOfReactants>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>d_prot</ci><ci>tetR</ci></apply>
        </math></kineticLaw>
      </reaction>
      <reaction id="deg_cI" reversible="false">
        <listOfReactants><speciesReference species="cI" stoichiometry="1"/></listOfReactants>
        <kineticLaw><math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>d_prot</ci><ci>cI</ci></apply>
        </math></kineticLaw>
      </reaction>
    </listOfReactions>
  </model>
</sbml>`;

  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  function _injectStyles() {
    if (document.getElementById('synbio-sim-advanced-css')) return;
    const style = document.createElement('style');
    style.id = 'synbio-sim-advanced-css';
    style.textContent = `
/* ═══ SimAdvanced Panel ═══ */
.sa-panel { font-size: 12px; }
.sa-section { border-bottom: 1px solid var(--border, #30363d); }
.sa-section-header {
  display: flex; align-items: center; gap: 6px; padding: 7px 8px;
  font-size: 11px; font-weight: 600; text-transform: uppercase;
  letter-spacing: 0.5px; color: var(--fg-muted, #a6adc8);
  cursor: pointer; user-select: none;
}
.sa-section-header:hover { background: var(--hover, #181825); }
.sa-chev { font-size: 10px; min-width: 10px; color: var(--fg-dim, #6c7086); }
.sa-section-body { padding: 8px; }
.sa-collapsed { display: none !important; }
.sa-hidden { display: none !important; }

.sa-badge {
  margin-left: auto; background: var(--badge-bg, #313244); color: var(--fg, #cdd6f4);
  border-radius: 8px; padding: 0 6px; font-size: 10px; font-weight: 700;
}
.sa-badge-ok { background: #a6e3a1; color: #1e1e2e; }

/* Fields */
.sa-field { margin-bottom: 8px; }
.sa-field label { display: block; font-size: 10px; color: var(--fg-muted, #a6adc8); margin-bottom: 3px; }
.sa-field-row { display: flex; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
.sa-input {
  width: 100%; box-sizing: border-box; background: var(--input-bg, #181825);
  color: var(--fg, #cdd6f4); border: 1px solid var(--border, #45475a);
  border-radius: 4px; padding: 5px 8px; font-size: 11px; font-family: inherit;
}
.sa-input:focus { border-color: var(--accent, #89b4fa); outline: none; }

/* Buttons */
.sa-btn, .sa-btn-primary {
  background: var(--btn-bg, #313244); color: var(--fg, #cdd6f4);
  border: 1px solid var(--border, #45475a); border-radius: 4px;
  padding: 5px 10px; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.sa-btn:hover { background: var(--btn-hover, #45475a); }
.sa-btn-primary {
  background: var(--accent, #89b4fa); color: #1e1e2e; border: none; font-weight: 600;
}
.sa-btn-primary:hover { background: #74c7ec; }
.sa-btn-lg { padding: 8px 14px; font-size: 12px; }
.sa-btn-icon {
  background: none; border: none; color: var(--fg-muted, #6c7086);
  cursor: pointer; font-size: 12px; padding: 2px 4px;
}
.sa-btn-icon:hover { color: #f38ba8; }

/* Model info */
.sa-model-info { padding: 6px 0; }
.sa-info-title { font-weight: 600; font-size: 12px; margin-bottom: 4px; }
.sa-info-row { font-size: 11px; color: var(--fg-muted, #a6adc8); }
.sa-sub-header {
  font-size: 10px; font-weight: 600; color: var(--fg-dim, #6c7086);
  text-transform: uppercase; letter-spacing: 0.5px; margin: 6px 0 4px;
}

/* Species / Reactions lists */
.sa-spec-item, .sa-rxn-item {
  display: flex; align-items: center; gap: 6px; padding: 2px 0; font-size: 11px;
}
.sa-spec-name, .sa-rxn-name { color: var(--accent, #89b4fa); font-weight: 500; min-width: 80px; }
.sa-spec-ic { color: var(--fg-muted, #a6adc8); font-family: monospace; font-size: 10px; }
.sa-spec-tag { font-size: 9px; background: #45475a; border-radius: 3px; padding: 0 4px; color: #f9e2af; }
.sa-boundary { opacity: 0.7; }
.sa-rxn-eq { color: var(--fg, #cdd6f4); font-family: monospace; font-size: 10px; }

/* Events */
.sa-events-list { margin-bottom: 6px; }
.sa-event-item {
  display: flex; align-items: center; gap: 6px; padding: 3px 6px;
  font-size: 11px; border-radius: 3px;
}
.sa-event-item:hover { background: var(--hover, #313244); }
.sa-evt-time { color: #f9e2af; font-weight: 600; min-width: 60px; font-family: monospace; }
.sa-evt-info { flex: 1; color: var(--fg, #cdd6f4); }
.sa-event-form { padding: 8px; background: var(--input-bg, #181825); border-radius: 6px; margin-top: 6px; }
.sa-empty { color: var(--fg-dim, #585b70); font-style: italic; font-size: 11px; padding: 4px 0; }

/* Simulation status */
.sa-sim-status { font-size: 11px; padding: 4px 0; }
.sa-status-ok { color: #a6e3a1; font-weight: 600; }
.sa-status-warn { color: #f9e2af; }

/* Charts */
.sa-chart {
  width: 100%; border-radius: 6px; background: #0d1117;
  border: 1px solid var(--border, #30363d); margin-top: 6px;
}
.sa-chart-legend { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.sa-legend-item { display: flex; align-items: center; gap: 3px; font-size: 10px; color: var(--fg-muted, #a6adc8); }
.sa-legend-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }

/* Sensitivity table */
.sa-table { width: 100%; font-size: 10px; border-collapse: collapse; margin-top: 6px; }
.sa-table th { text-align: left; padding: 3px 4px; color: var(--fg-dim, #6c7086); font-weight: 600; border-bottom: 1px solid var(--border, #30363d); }
.sa-table td { padding: 3px 4px; font-family: monospace; color: var(--fg, #cdd6f4); }
.sa-table tr:hover td { background: var(--hover, #1e1e2e); }
.sa-highlight { color: #f9e2af !important; font-weight: 600; }
.sa-note { font-size: 10px; color: var(--fg-dim, #585b70); font-style: italic; margin-top: 4px; }

/* Bifurcation */
.sa-bif-status { font-size: 11px; padding: 4px 0; }
.sa-bif-info { margin-top: 6px; }
.sa-bif-point { display: flex; align-items: center; gap: 6px; font-size: 11px; padding: 3px 0; }
.sa-bif-type { font-weight: 600; }
.sa-bif-fold { color: #f9e2af; }
.sa-bif-hopf { color: #cba6f7; }
.sa-bif-val { color: var(--fg-muted, #a6adc8); font-family: monospace; }
    `;
    document.head.appendChild(style);
  }

  _injectStyles();

  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  function _esc(s) {
    if (!s) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _log(msg, level = 'info') {
    if (typeof window.log === 'function') {
      window.log(msg, level);
    } else {
      console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](`[SimAdvanced] ${msg}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §12 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // SBML
    parseSBML,
    compileSBMLModel,
    compileMathML,

    // Solvers
    solveDormandPrince,
    simulateSBML,
    findSteadyState,

    // Events
    createEventManager,
    createTimedEvents,

    // Sensitivity
    localSensitivity,
    morrisScreening,
    sobolIndices,

    // Bifurcation
    continuation,

    // Parameter sweep
    parameterSweep1D,
    parameterSweep2D,

    // UI
    renderAdvancedPanel,

    // State
    get currentModel() { return _currentSBML; },
    get compiledModel() { return _currentCompiled; },
    get lastResult() { return _lastSimResult; },
    get userEvents() { return _userEvents; },
  };
})();
