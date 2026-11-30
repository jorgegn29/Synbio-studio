/* ═══════════════════════════════════════════════════════════════════════════════
   SBML I/O ENGINE — 9.4 SBML como Formato Central
   SynBio Studio · Professional SBML Level 3 Import / Export
   ═══════════════════════════════════════════════════════════════════════════════
   Features:
     §1  Namespace & XML Infrastructure
     §2  MathML AST ↔ Content MathML Serializer
     §3  SBML L3v2 Core Writer (internal model → XML)
     §4  SBML L3v2 Core Reader Enhancement (qual + fbc parsing)
     §5  SBML qual Package v1 (Boolean Networks / BoolNet)
     §6  SBML fbc Package v2 (Flux Balance Constraints)
     §7  GPR (Gene-Protein-Reaction) Rule Parser & Serializer
     §8  Bridge: FBAEngine BiGG ↔ SBML fbc
     §9  Bridge: SimAdvanced internal ↔ SBML core
     §10 Bridge: Boolean network ↔ SBML qual
     §11 SBML Structural Validator
     §12 Unified Import (parse any SBML L2/L3 + extensions)
     §13 UI Panel (import/export/preview/validate)
     §14 CSS Injection
     §15 Public API
   ═══════════════════════════════════════════════════════════════════════════════ */
'use strict';

window.SBMLio = (() => {

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — NAMESPACE & XML INFRASTRUCTURE
  // ═══════════════════════════════════════════════════════════════════════════

  const NS = {
    sbml3:   'http://www.sbml.org/sbml/level3/version2/core',
    sbml3v1: 'http://www.sbml.org/sbml/level3/version1/core',
    sbml2:   'http://www.sbml.org/sbml/level2/version4',
    mathml:  'http://www.w3.org/1998/Math/MathML',
    qual:    'http://www.sbml.org/sbml/level3/version1/qual/version1',
    fbc:     'http://www.sbml.org/sbml/level3/version1/fbc/version2',
    fbcv3:   'http://www.sbml.org/sbml/level3/version1/fbc/version3',
    xhtml:   'http://www.w3.org/1999/xhtml',
    rdf:     'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    dc:      'http://purl.org/dc/elements/1.1/',
    vCard:   'http://www.w3.org/2001/vcard-rdf/3.0#',
    bqbiol:  'http://biomodels.net/biology-qualifiers/',
    bqmodel: 'http://biomodels.net/model-qualifiers/',
  };

  /** XML escaping */
  function _esc(s) {
    if (s == null) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                     .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /** Indent helper */
  function _indent(depth) { return '  '.repeat(depth); }

  /** XML attribute builder: only emits non-null values */
  function _attrs(obj) {
    return Object.entries(obj)
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => ` ${k}="${_esc(v)}"`)
      .join('');
  }

  /** Parse XML string → DOM Document */
  function _parseXML(xmlStr) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const err = doc.querySelector('parsererror');
    if (err) throw new Error(`XML parse error: ${err.textContent.substring(0, 300)}`);
    return doc;
  }

  /** Get first child element by local name (namespace-agnostic) */
  function _childEl(parent, localName, nsUri) {
    if (!parent) return null;
    if (nsUri) {
      const el = parent.getElementsByTagNameNS(nsUri, localName)[0];
      if (el) return el;
    }
    for (const ch of parent.children) {
      if (ch.localName === localName) return ch;
    }
    return null;
  }

  /** Get all child elements by local name */
  function _childEls(parent, localName, nsUri) {
    if (!parent) return [];
    const result = [];
    if (nsUri) {
      const els = parent.getElementsByTagNameNS(nsUri, localName);
      for (let i = 0; i < els.length; i++) result.push(els[i]);
      if (result.length > 0) return result;
    }
    for (const ch of parent.children) {
      if (ch.localName === localName) result.push(ch);
    }
    return result;
  }

  /** Safe numeric attribute */
  function _numAttr(el, attr, def) {
    const v = el.getAttribute(attr);
    if (v == null) return def;
    const n = parseFloat(v);
    return isNaN(n) ? def : n;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — MathML AST ↔ CONTENT MATHML SERIALIZER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // The AST format matches SimAdvanced._parseMathML():
  //   { type: 'cn', value: Number }
  //   { type: 'ci', name: String }
  //   { type: 'apply', op: String, args: [AST...] }
  //   { type: 'fn', op: String, args: [AST...] }
  //   { type: 'piecewise', pieces: [{value: AST, condition: AST}...], otherwise: AST|null }
  //   { type: 'lambda', bvars: [String...], body: AST }
  //   { type: 'functionCall', name: String, args: [AST...] }

  const MATHML_OPS = new Set([
    'plus', 'minus', 'times', 'divide', 'power',
    'lt', 'leq', 'gt', 'geq', 'eq', 'neq',
    'and', 'or', 'not', 'xor',
  ]);

  const MATHML_FNS = new Set([
    'abs', 'exp', 'ln', 'log', 'sqrt', 'floor', 'ceiling',
    'sin', 'cos', 'tan', 'arcsin', 'arccos', 'arctan',
    'sinh', 'cosh', 'tanh', 'arcsinh', 'arccosh', 'arctanh',
    'factorial', 'root', 'min', 'max', 'sec', 'csc', 'cot',
    'sech', 'csch', 'coth',
    'arcsec', 'arccsc', 'arccot',
  ]);

  /**
   * Serialize MathML AST → Content MathML XML string.
   * Produces proper <math xmlns="..."> wrapping.
   */
  function serializeMathML(ast, wrapMath = true) {
    const inner = _serializeNode(ast, 3);
    if (!wrapMath) return inner;
    return `${_indent(2)}<math xmlns="${NS.mathml}">\n${inner}\n${_indent(2)}</math>`;
  }

  function _serializeNode(ast, depth) {
    if (!ast) return `${_indent(depth)}<cn>0</cn>`;
    const ind = _indent(depth);
    const ind1 = _indent(depth + 1);

    switch (ast.type) {
      case 'cn': {
        const v = ast.value;
        if (v === Math.PI) return `${ind}<pi/>`;
        if (v === Math.E) return `${ind}<exponentiale/>`;
        if (v === Infinity) return `${ind}<infinity/>`;
        if (Number.isNaN(v)) return `${ind}<notanumber/>`;
        if (v === true || v === 1 && ast._bool) return `${ind}<true/>`;
        if (v === false || v === 0 && ast._bool) return `${ind}<false/>`;
        // Scientific notation
        if (v !== 0 && Math.abs(v) < 0.001 || Math.abs(v) >= 1e6) {
          const exp = Math.floor(Math.log10(Math.abs(v)));
          const man = v / Math.pow(10, exp);
          return `${ind}<cn type="e-notation">${man}<sep/>${exp}</cn>`;
        }
        return `${ind}<cn>${v}</cn>`;
      }

      case 'ci':
        if (ast.name === 'time') {
          return `${ind}<csymbol encoding="text" definitionURL="http://www.sbml.org/sbml/symbols/time">time</csymbol>`;
        }
        return `${ind}<ci>${_esc(ast.name)}</ci>`;

      case 'apply':
      case 'fn': {
        const op = ast.op;
        const args = ast.args || [];

        if (MATHML_OPS.has(op)) {
          let lines = [`${ind}<apply>`, `${ind1}<${op}/>`];
          for (const a of args) lines.push(_serializeNode(a, depth + 1));
          lines.push(`${ind}</apply>`);
          return lines.join('\n');
        }
        if (MATHML_FNS.has(op)) {
          let lines = [`${ind}<apply>`, `${ind1}<${op}/>`];
          for (const a of args) lines.push(_serializeNode(a, depth + 1));
          lines.push(`${ind}</apply>`);
          return lines.join('\n');
        }
        // delay csymbol
        if (op === 'delay') {
          let lines = [`${ind}<apply>`,
            `${ind1}<csymbol encoding="text" definitionURL="http://www.sbml.org/sbml/symbols/delay">delay</csymbol>`];
          for (const a of args) lines.push(_serializeNode(a, depth + 1));
          lines.push(`${ind}</apply>`);
          return lines.join('\n');
        }
        // Generic function call
        let lines = [`${ind}<apply>`, `${ind1}<ci>${_esc(op)}</ci>`];
        for (const a of args) lines.push(_serializeNode(a, depth + 1));
        lines.push(`${ind}</apply>`);
        return lines.join('\n');
      }

      case 'functionCall': {
        let lines = [`${ind}<apply>`, `${ind1}<ci>${_esc(ast.name)}</ci>`];
        for (const a of (ast.args || [])) lines.push(_serializeNode(a, depth + 1));
        lines.push(`${ind}</apply>`);
        return lines.join('\n');
      }

      case 'piecewise': {
        let lines = [`${ind}<piecewise>`];
        for (const p of (ast.pieces || [])) {
          lines.push(`${ind1}<piece>`);
          lines.push(_serializeNode(p.value, depth + 2));
          lines.push(_serializeNode(p.condition, depth + 2));
          lines.push(`${ind1}</piece>`);
        }
        if (ast.otherwise != null) {
          lines.push(`${ind1}<otherwise>`);
          lines.push(_serializeNode(ast.otherwise, depth + 2));
          lines.push(`${ind1}</otherwise>`);
        }
        lines.push(`${ind}</piecewise>`);
        return lines.join('\n');
      }

      case 'lambda': {
        let lines = [`${ind}<lambda>`];
        for (const bv of (ast.bvars || [])) {
          lines.push(`${ind1}<bvar><ci>${_esc(bv)}</ci></bvar>`);
        }
        lines.push(_serializeNode(ast.body, depth + 1));
        lines.push(`${ind}</lambda>`);
        return lines.join('\n');
      }

      default:
        return `${ind}<cn>0</cn>`;
    }
  }

  /**
   * Parse Content MathML DOM element → AST.
   * Reusable standalone parser (mirrors SimAdvanced._parseMathML but also
   * handles qual/fbc extensions like boolean terms).
   */
  function parseMathMLElement(mathEl) {
    if (!mathEl) return { type: 'cn', value: 0 };
    const child = _firstMathChild(mathEl);
    return child ? _parseMathNode(child) : { type: 'cn', value: 0 };
  }

  function _firstMathChild(el) {
    for (const c of el.children) {
      if (c.namespaceURI === NS.mathml || !c.namespaceURI) return c;
    }
    return el.children[0] || null;
  }

  function _parseMathNode(node) {
    if (!node) return { type: 'cn', value: 0 };
    const tag = node.localName;

    switch (tag) {
      case 'cn': {
        const etype = node.getAttribute('type');
        if (etype === 'e-notation') {
          const sep = node.querySelector('sep');
          if (sep) {
            const mantissa = parseFloat(node.childNodes[0].textContent.trim());
            const exponent = parseFloat(sep.nextSibling?.textContent?.trim() || '0');
            return { type: 'cn', value: mantissa * Math.pow(10, exponent) };
          }
        }
        return { type: 'cn', value: parseFloat(node.textContent.trim()) || 0 };
      }
      case 'ci':
        return { type: 'ci', name: node.textContent.trim() };
      case 'csymbol': {
        const url = node.getAttribute('definitionURL') || '';
        if (url.includes('time')) return { type: 'ci', name: 'time' };
        if (url.includes('delay')) return { type: 'fn', op: 'delay', args: [] };
        return { type: 'ci', name: node.textContent.trim() };
      }
      case 'pi': return { type: 'cn', value: Math.PI };
      case 'exponentiale': return { type: 'cn', value: Math.E };
      case 'true': return { type: 'cn', value: 1, _bool: true };
      case 'false': return { type: 'cn', value: 0, _bool: true };
      case 'notanumber': return { type: 'cn', value: NaN };
      case 'infinity': return { type: 'cn', value: Infinity };

      case 'apply': {
        const children = [...node.children];
        if (children.length === 0) return { type: 'cn', value: 0 };
        const opNode = children[0];
        const opName = opNode.localName;
        const args = children.slice(1).map(c => _parseMathNode(c));
        if (MATHML_OPS.has(opName) || MATHML_FNS.has(opName)) {
          return { type: 'apply', op: opName, args };
        }
        if (opName === 'csymbol') {
          const url = opNode.getAttribute('definitionURL') || '';
          if (url.includes('delay')) return { type: 'fn', op: 'delay', args };
          return { type: 'apply', op: opNode.textContent.trim(), args };
        }
        if (opName === 'ci') {
          return { type: 'functionCall', name: opNode.textContent.trim(), args };
        }
        // log, root with logbase/degree
        if (opName === 'log') {
          const logbase = node.querySelector('logbase');
          if (logbase) {
            const base = _parseMathNode(_firstMathChild(logbase));
            return { type: 'apply', op: 'log', args: [base, ...args] };
          }
          return { type: 'apply', op: 'ln', args };
        }
        if (opName === 'root') {
          const degree = node.querySelector('degree');
          if (degree) {
            const deg = _parseMathNode(_firstMathChild(degree));
            return { type: 'apply', op: 'root', args: [deg, ...args] };
          }
          return { type: 'apply', op: 'sqrt', args };
        }
        return { type: 'apply', op: opName, args };
      }

      case 'piecewise': {
        const pieces = [];
        let otherwise = null;
        for (const ch of node.children) {
          if (ch.localName === 'piece') {
            const pChildren = [...ch.children];
            pieces.push({
              value: _parseMathNode(pChildren[0]),
              condition: _parseMathNode(pChildren[1]),
            });
          } else if (ch.localName === 'otherwise') {
            otherwise = _parseMathNode(ch.children[0]);
          }
        }
        return { type: 'piecewise', pieces, otherwise };
      }

      case 'lambda': {
        const bvars = [];
        let body = null;
        for (const ch of node.children) {
          if (ch.localName === 'bvar') {
            const ci = ch.querySelector('ci');
            if (ci) bvars.push(ci.textContent.trim());
          } else {
            body = _parseMathNode(ch);
          }
        }
        return { type: 'lambda', bvars, body: body || { type: 'cn', value: 0 } };
      }

      default:
        return { type: 'cn', value: 0 };
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — SBML L3v2 CORE WRITER
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Serialize an internal model (as returned by SimAdvanced.parseSBML()) to
   * SBML Level 3 Version 2 Core XML string.
   *
   * @param {Object} model - Internal model object
   * @param {Object} [opts] - Options: { qual: qualModel, fbc: fbcModel, indent: 2 }
   * @returns {string} SBML XML string
   */
  function writeCoreSBML(model, opts = {}) {
    const lines = [];
    const hasQual = !!(opts.qual);
    const hasFbc = !!(opts.fbc);

    // XML declaration
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');

    // <sbml> root element
    let sbmlAttrs = `xmlns="${NS.sbml3}" level="3" version="2"`;
    if (hasQual) sbmlAttrs += ` xmlns:qual="${NS.qual}" qual:required="true"`;
    if (hasFbc)  sbmlAttrs += ` xmlns:fbc="${NS.fbc}" fbc:required="false"`;
    lines.push(`<sbml ${sbmlAttrs}>`);

    // <model>
    const modelAttrs = _attrs({
      id: model.id || 'model1',
      name: model.name || '',
      substanceUnits: model.substanceUnits || 'mole',
      timeUnits: model.timeUnits || 'second',
      volumeUnits: model.volumeUnits || 'litre',
      extentUnits: model.extentUnits || 'mole',
    });
    let modelLine = `  <model${modelAttrs}`;
    if (hasFbc) {
      const fbcM = opts.fbc;
      modelLine += ` fbc:strict="${fbcM.strict !== false ? 'true' : 'false'}"`;
    }
    modelLine += '>';
    lines.push(modelLine);

    // ── Function definitions ──
    if (model.functionDefs && model.functionDefs.length > 0) {
      lines.push('    <listOfFunctionDefinitions>');
      for (const fd of model.functionDefs) {
        lines.push(`      <functionDefinition id="${_esc(fd.id)}">`);
        if (fd.math) lines.push(serializeMathML(fd.math, true).replace(/^/gm, '        '));
        lines.push('      </functionDefinition>');
      }
      lines.push('    </listOfFunctionDefinitions>');
    }

    // ── Unit definitions ──
    if (model.unitDefinitions && model.unitDefinitions.length > 0) {
      lines.push('    <listOfUnitDefinitions>');
      for (const ud of model.unitDefinitions) {
        lines.push(`      <unitDefinition id="${_esc(ud.id)}"${ud.name ? ` name="${_esc(ud.name)}"` : ''}>`);
        if (ud.units && ud.units.length > 0) {
          lines.push('        <listOfUnits>');
          for (const u of ud.units) {
            lines.push(`          <unit${_attrs({ kind: u.kind, exponent: u.exponent, scale: u.scale, multiplier: u.multiplier })}/>`)
          }
          lines.push('        </listOfUnits>');
        }
        lines.push('      </unitDefinition>');
      }
      lines.push('    </listOfUnitDefinitions>');
    }

    // ── Compartments ──
    if (model.compartments && model.compartments.length > 0) {
      lines.push('    <listOfCompartments>');
      for (const c of model.compartments) {
        lines.push(`      <compartment${_attrs({
          id: c.id, name: c.name,
          spatialDimensions: c.spatialDimensions != null ? c.spatialDimensions : 3,
          size: c.size != null ? c.size : 1,
          constant: c.constant !== false ? 'true' : 'false',
        })}/>`)
      }
      lines.push('    </listOfCompartments>');
    }

    // ── Species ──
    if (model.species && model.species.length > 0) {
      lines.push('    <listOfSpecies>');
      for (const sp of model.species) {
        let spAttrs = {
          id: sp.id, name: sp.name,
          compartment: sp.compartment || 'default',
          hasOnlySubstanceUnits: sp.hasOnlySubstanceUnits ? 'true' : 'false',
          boundaryCondition: sp.boundaryCondition ? 'true' : 'false',
          constant: sp.constant ? 'true' : 'false',
        };
        if (!isNaN(sp.initialConcentration) && sp.initialConcentration != null) {
          spAttrs.initialConcentration = sp.initialConcentration;
        }
        if (!isNaN(sp.initialAmount) && sp.initialAmount != null) {
          spAttrs.initialAmount = sp.initialAmount;
        }
        let spLine = `      <species${_attrs(spAttrs)}`;
        // fbc charge/formula
        if (hasFbc && opts.fbc._speciesExtras && opts.fbc._speciesExtras[sp.id]) {
          const ex = opts.fbc._speciesExtras[sp.id];
          if (ex.charge != null) spLine += ` fbc:charge="${ex.charge}"`;
          if (ex.chemicalFormula) spLine += ` fbc:chemicalFormula="${_esc(ex.chemicalFormula)}"`;
        }
        spLine += '/>';
        lines.push(spLine);
      }
      lines.push('    </listOfSpecies>');
    }

    // ── Global parameters ──
    const allParams = model.parameters || [];
    // fbc adds bound parameters
    const fbcBoundParams = hasFbc ? (opts.fbc._boundParameters || []) : [];
    const allGlobalParams = [...allParams, ...fbcBoundParams];
    if (allGlobalParams.length > 0) {
      lines.push('    <listOfParameters>');
      for (const p of allGlobalParams) {
        lines.push(`      <parameter${_attrs({
          id: p.id, name: p.name || p.id,
          value: p.value,
          constant: p.constant !== false ? 'true' : 'false',
          units: p.units || undefined,
        })} sboTerm="${p.sboTerm || 'SBO:0000625'}"/>`);
      }
      lines.push('    </listOfParameters>');
    }

    // ── Initial assignments ──
    if (model.initialAssignments && model.initialAssignments.length > 0) {
      lines.push('    <listOfInitialAssignments>');
      for (const ia of model.initialAssignments) {
        lines.push(`      <initialAssignment symbol="${_esc(ia.symbol)}">`);
        if (ia.math) lines.push(serializeMathML(ia.math, true).replace(/^/gm, '        '));
        lines.push('      </initialAssignment>');
      }
      lines.push('    </listOfInitialAssignments>');
    }

    // ── Rules ──
    if (model.rules && model.rules.length > 0) {
      lines.push('    <listOfRules>');
      for (const rule of model.rules) {
        if (rule.type === 'assignment') {
          lines.push(`      <assignmentRule variable="${_esc(rule.variable)}">`);
          if (rule.math) lines.push(serializeMathML(rule.math, true).replace(/^/gm, '        '));
          lines.push('      </assignmentRule>');
        } else if (rule.type === 'rate') {
          lines.push(`      <rateRule variable="${_esc(rule.variable)}">`);
          if (rule.math) lines.push(serializeMathML(rule.math, true).replace(/^/gm, '        '));
          lines.push('      </rateRule>');
        } else if (rule.type === 'algebraic') {
          lines.push('      <algebraicRule>');
          if (rule.math) lines.push(serializeMathML(rule.math, true).replace(/^/gm, '        '));
          lines.push('      </algebraicRule>');
        }
      }
      lines.push('    </listOfRules>');
    }

    // ── Reactions ──
    if (model.reactions && model.reactions.length > 0) {
      lines.push('    <listOfReactions>');
      for (const rxn of model.reactions) {
        let rxnLine = `      <reaction${_attrs({
          id: rxn.id, name: rxn.name,
          reversible: rxn.reversible ? 'true' : 'false',
          fast: 'false',
        })}`;
        // fbc bounds
        if (hasFbc && opts.fbc._reactionBounds && opts.fbc._reactionBounds[rxn.id]) {
          const rb = opts.fbc._reactionBounds[rxn.id];
          if (rb.lower) rxnLine += ` fbc:lowerFluxBound="${_esc(rb.lower)}"`;
          if (rb.upper) rxnLine += ` fbc:upperFluxBound="${_esc(rb.upper)}"`;
        }
        rxnLine += '>';
        lines.push(rxnLine);

        // Reactants
        if (rxn.reactants && rxn.reactants.length > 0) {
          lines.push('        <listOfReactants>');
          for (const sr of rxn.reactants) {
            lines.push(`          <speciesReference species="${_esc(sr.species)}" stoichiometry="${sr.stoichiometry || 1}" constant="true"/>`);
          }
          lines.push('        </listOfReactants>');
        }

        // Products
        if (rxn.products && rxn.products.length > 0) {
          lines.push('        <listOfProducts>');
          for (const sr of rxn.products) {
            lines.push(`          <speciesReference species="${_esc(sr.species)}" stoichiometry="${sr.stoichiometry || 1}" constant="true"/>`);
          }
          lines.push('        </listOfProducts>');
        }

        // Modifiers
        if (rxn.modifiers && rxn.modifiers.length > 0) {
          lines.push('        <listOfModifiers>');
          for (const mr of rxn.modifiers) {
            lines.push(`          <modifierSpeciesReference species="${_esc(mr.species)}"/>`);
          }
          lines.push('        </listOfModifiers>');
        }

        // Kinetic law
        if (rxn.kineticLaw) {
          lines.push('        <kineticLaw>');
          lines.push(serializeMathML(rxn.kineticLaw, true).replace(/^/gm, '          '));
          // Local parameters
          if (rxn.localParameters && rxn.localParameters.length > 0) {
            lines.push('          <listOfLocalParameters>');
            for (const lp of rxn.localParameters) {
              lines.push(`            <localParameter${_attrs({ id: lp.id, value: lp.value, units: lp.units || undefined })}/>`);
            }
            lines.push('          </listOfLocalParameters>');
          }
          lines.push('        </kineticLaw>');
        }

        // fbc:geneProductAssociation
        if (hasFbc && opts.fbc._geneAssociations && opts.fbc._geneAssociations[rxn.id]) {
          const gpa = opts.fbc._geneAssociations[rxn.id];
          lines.push('        <fbc:geneProductAssociation>');
          lines.push(_serializeGPANode(gpa, 5));
          lines.push('        </fbc:geneProductAssociation>');
        }

        lines.push('      </reaction>');
      }
      lines.push('    </listOfReactions>');
    }

    // ── Events ──
    if (model.events && model.events.length > 0) {
      lines.push('    <listOfEvents>');
      for (const evt of model.events) {
        lines.push(`      <event${_attrs({
          id: evt.id, name: evt.name,
          useValuesFromTriggerTime: evt.useValuesFromTriggerTime !== false ? 'true' : 'false',
        })}>`);

        // Trigger
        if (evt.trigger) {
          const trigAttrs = _attrs({
            initialValue: evt.initialValue !== false ? 'true' : 'false',
            persistent: evt.persistent !== false ? 'true' : 'false',
          });
          lines.push(`        <trigger${trigAttrs}>`);
          lines.push(serializeMathML(evt.trigger, true).replace(/^/gm, '          '));
          lines.push('        </trigger>');
        }

        // Delay
        if (evt.delay) {
          lines.push('        <delay>');
          lines.push(serializeMathML(evt.delay, true).replace(/^/gm, '          '));
          lines.push('        </delay>');
        }

        // Event assignments
        if (evt.assignments && evt.assignments.length > 0) {
          lines.push('        <listOfEventAssignments>');
          for (const ea of evt.assignments) {
            lines.push(`          <eventAssignment variable="${_esc(ea.variable)}">`);
            if (ea.math) lines.push(serializeMathML(ea.math, true).replace(/^/gm, '            '));
            lines.push('          </eventAssignment>');
          }
          lines.push('        </listOfEventAssignments>');
        }

        lines.push('      </event>');
      }
      lines.push('    </listOfEvents>');
    }

    // ── fbc extension lists (inside <model>) ──
    if (hasFbc) {
      const fbcM = opts.fbc;

      // Gene products
      if (fbcM.geneProducts && fbcM.geneProducts.length > 0) {
        lines.push('    <fbc:listOfGeneProducts>');
        for (const gp of fbcM.geneProducts) {
          lines.push(`      <fbc:geneProduct${_attrs({
            'fbc:id': gp.id,
            'fbc:label': gp.label || gp.id,
            'fbc:name': gp.name || '',
            'fbc:associatedSpecies': gp.associatedSpecies || undefined,
          })}/>`);
        }
        lines.push('    </fbc:listOfGeneProducts>');
      }

      // Objectives
      if (fbcM.objectives && fbcM.objectives.length > 0) {
        const activeObj = fbcM.activeObjective || fbcM.objectives[0].id;
        lines.push(`    <fbc:listOfObjectives fbc:activeObjective="${_esc(activeObj)}">`);
        for (const obj of fbcM.objectives) {
          lines.push(`      <fbc:objective fbc:id="${_esc(obj.id)}" fbc:type="${obj.type || 'maximize'}">`);
          if (obj.fluxObjectives && obj.fluxObjectives.length > 0) {
            lines.push('        <fbc:listOfFluxObjectives>');
            for (const fo of obj.fluxObjectives) {
              lines.push(`          <fbc:fluxObjective fbc:reaction="${_esc(fo.reaction)}" fbc:coefficient="${fo.coefficient != null ? fo.coefficient : 1}"/>`);
            }
            lines.push('        </fbc:listOfFluxObjectives>');
          }
          lines.push('      </fbc:objective>');
        }
        lines.push('    </fbc:listOfObjectives>');
      }
    }

    // ── qual extension lists (inside <model>) ──
    if (hasQual) {
      const qualM = opts.qual;

      // Qualitative species
      if (qualM.qualitativeSpecies && qualM.qualitativeSpecies.length > 0) {
        lines.push('    <qual:listOfQualitativeSpecies>');
        for (const qs of qualM.qualitativeSpecies) {
          lines.push(`      <qual:qualitativeSpecies${_attrs({
            'qual:id': qs.id,
            'qual:compartment': qs.compartment || 'default',
            'qual:name': qs.name || '',
            'qual:maxLevel': qs.maxLevel != null ? qs.maxLevel : 1,
            'qual:initialLevel': qs.initialLevel != null ? qs.initialLevel : 0,
            'qual:constant': qs.constant ? 'true' : 'false',
          })}/>`);
        }
        lines.push('    </qual:listOfQualitativeSpecies>');
      }

      // Transitions
      if (qualM.transitions && qualM.transitions.length > 0) {
        lines.push('    <qual:listOfTransitions>');
        for (const tr of qualM.transitions) {
          lines.push(`      <qual:transition${_attrs({
            'qual:id': tr.id,
            'qual:name': tr.name || '',
          })}>`);

          // Inputs
          if (tr.inputs && tr.inputs.length > 0) {
            lines.push('        <qual:listOfInputs>');
            for (const inp of tr.inputs) {
              lines.push(`          <qual:input${_attrs({
                'qual:id': inp.id || undefined,
                'qual:qualitativeSpecies': inp.qualitativeSpecies,
                'qual:transitionEffect': inp.transitionEffect || 'none',
                'qual:sign': inp.sign || 'positive',
                'qual:thresholdLevel': inp.thresholdLevel != null ? inp.thresholdLevel : undefined,
              })}/>`);
            }
            lines.push('        </qual:listOfInputs>');
          }

          // Outputs
          if (tr.outputs && tr.outputs.length > 0) {
            lines.push('        <qual:listOfOutputs>');
            for (const out of tr.outputs) {
              lines.push(`          <qual:output${_attrs({
                'qual:id': out.id || undefined,
                'qual:qualitativeSpecies': out.qualitativeSpecies,
                'qual:transitionEffect': out.transitionEffect || 'assignmentLevel',
              })}/>`);
            }
            lines.push('        </qual:listOfOutputs>');
          }

          // Function terms
          if (tr.functionTerms && tr.functionTerms.length > 0) {
            lines.push('        <qual:listOfFunctionTerms>');
            // Default term
            const defTerm = tr.defaultTerm;
            if (defTerm != null) {
              lines.push(`          <qual:defaultTerm qual:resultLevel="${defTerm.resultLevel != null ? defTerm.resultLevel : 0}"/>`);
            }
            for (const ft of tr.functionTerms) {
              lines.push(`          <qual:functionTerm qual:resultLevel="${ft.resultLevel != null ? ft.resultLevel : 1}">`);
              if (ft.math) {
                lines.push(serializeMathML(ft.math, true).replace(/^/gm, '            '));
              }
              lines.push('          </qual:functionTerm>');
            }
            lines.push('        </qual:listOfFunctionTerms>');
          }

          lines.push('      </qual:transition>');
        }
        lines.push('    </qual:listOfTransitions>');
      }
    }

    lines.push('  </model>');
    lines.push('</sbml>');
    return lines.join('\n');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — SBML READER WITH QUAL + FBC EXTENSION PARSING
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse SBML XML string → unified internal model with core + qual + fbc data.
   * Extends SimAdvanced.parseSBML() with qual/fbc package parsing.
   *
   * @param {string} xmlString - SBML XML
   * @returns {{ success: boolean, model?: Object, qual?: Object, fbc?: Object, error?: string }}
   */
  function readSBML(xmlString) {
    try {
      const doc = _parseXML(xmlString);
      const root = doc.documentElement;
      if (root.localName !== 'sbml') {
        return { success: false, error: 'Root element is not <sbml>' };
      }

      const level   = parseInt(root.getAttribute('level')) || 3;
      const version = parseInt(root.getAttribute('version')) || 2;
      const ns = root.namespaceURI || NS.sbml3;

      const modelEl = _childEl(root, 'model', ns) || _childEl(root, 'model');
      if (!modelEl) return { success: false, error: 'No <model> element found' };

      // ── Parse core model ──
      const model = _parseCoreModel(modelEl, ns, level, version);

      // ── Detect and parse qual package ──
      let qualModel = null;
      const qualNs = root.getAttribute('xmlns:qual') || '';
      if (qualNs.includes('qual')) {
        qualModel = _parseQualPackage(modelEl, qualNs || NS.qual);
      }

      // ── Detect and parse fbc package ──
      let fbcModel = null;
      const fbcNs = root.getAttribute('xmlns:fbc') || '';
      if (fbcNs.includes('fbc')) {
        fbcModel = _parseFbcPackage(modelEl, fbcNs || NS.fbc, model);
      }

      return { success: true, model, qual: qualModel, fbc: fbcModel, level, version };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Parse core SBML model (compartments, species, parameters, reactions, rules, events, etc.)
   */
  function _parseCoreModel(modelEl, ns, level, version) {
    const model = {
      id: modelEl.getAttribute('id') || 'unnamed',
      name: modelEl.getAttribute('name') || '',
      level, version,
      substanceUnits: modelEl.getAttribute('substanceUnits') || '',
      timeUnits: modelEl.getAttribute('timeUnits') || '',
      volumeUnits: modelEl.getAttribute('volumeUnits') || '',
      extentUnits: modelEl.getAttribute('extentUnits') || '',
      compartments: [],
      species: [],
      parameters: [],
      reactions: [],
      rules: [],
      events: [],
      functionDefs: [],
      initialAssignments: [],
      unitDefinitions: [],
    };

    // Compartments
    const compListEl = _childEl(modelEl, 'listOfCompartments', ns) || _childEl(modelEl, 'listOfCompartments');
    if (compListEl) {
      for (const c of _childEls(compListEl, 'compartment', ns).concat(_childEls(compListEl, 'compartment'))) {
        if (model.compartments.find(x => x.id === c.getAttribute('id'))) continue;
        model.compartments.push({
          id: c.getAttribute('id'),
          name: c.getAttribute('name') || '',
          spatialDimensions: _numAttr(c, 'spatialDimensions', 3),
          size: _numAttr(c, 'size', _numAttr(c, 'volume', 1)),
          constant: c.getAttribute('constant') !== 'false',
        });
      }
    }
    if (model.compartments.length === 0) {
      model.compartments.push({ id: 'default', name: 'default', spatialDimensions: 3, size: 1, constant: true });
    }

    // Species
    const specListEl = _childEl(modelEl, 'listOfSpecies', ns) || _childEl(modelEl, 'listOfSpecies');
    if (specListEl) {
      for (const s of _childEls(specListEl, 'species', ns).concat(_childEls(specListEl, 'species'))) {
        if (model.species.find(x => x.id === s.getAttribute('id'))) continue;
        const sp = {
          id: s.getAttribute('id'),
          name: s.getAttribute('name') || s.getAttribute('id'),
          compartment: s.getAttribute('compartment') || model.compartments[0].id,
          initialConcentration: _numAttr(s, 'initialConcentration', NaN),
          initialAmount: _numAttr(s, 'initialAmount', NaN),
          boundaryCondition: s.getAttribute('boundaryCondition') === 'true',
          constant: s.getAttribute('constant') === 'true',
          hasOnlySubstanceUnits: s.getAttribute('hasOnlySubstanceUnits') === 'true',
        };
        if (isNaN(sp.initialConcentration) && isNaN(sp.initialAmount)) sp.initialConcentration = 0;
        model.species.push(sp);
      }
    }

    // Parameters
    const paramListEl = _childEl(modelEl, 'listOfParameters', ns) || _childEl(modelEl, 'listOfParameters');
    if (paramListEl) {
      for (const p of _childEls(paramListEl, 'parameter', ns).concat(_childEls(paramListEl, 'parameter'))) {
        if (model.parameters.find(x => x.id === p.getAttribute('id'))) continue;
        model.parameters.push({
          id: p.getAttribute('id'),
          name: p.getAttribute('name') || p.getAttribute('id'),
          value: _numAttr(p, 'value', 0),
          constant: p.getAttribute('constant') !== 'false',
          units: p.getAttribute('units') || '',
          sboTerm: p.getAttribute('sboTerm') || '',
        });
      }
    }

    // Function definitions
    const funcListEl = _childEl(modelEl, 'listOfFunctionDefinitions', ns) || _childEl(modelEl, 'listOfFunctionDefinitions');
    if (funcListEl) {
      for (const fd of _childEls(funcListEl, 'functionDefinition', ns).concat(_childEls(funcListEl, 'functionDefinition'))) {
        if (model.functionDefs.find(x => x.id === fd.getAttribute('id'))) continue;
        const mathEl = fd.getElementsByTagNameNS(NS.mathml, 'math')[0] || fd.querySelector('math');
        model.functionDefs.push({
          id: fd.getAttribute('id'),
          math: mathEl ? parseMathMLElement(mathEl) : null,
        });
      }
    }

    // Reactions
    const rxnListEl = _childEl(modelEl, 'listOfReactions', ns) || _childEl(modelEl, 'listOfReactions');
    if (rxnListEl) {
      for (const r of _childEls(rxnListEl, 'reaction', ns).concat(_childEls(rxnListEl, 'reaction'))) {
        if (model.reactions.find(x => x.id === r.getAttribute('id'))) continue;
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

        const rctListEl = _childEl(r, 'listOfReactants', ns) || _childEl(r, 'listOfReactants');
        if (rctListEl) {
          for (const sr of _childEls(rctListEl, 'speciesReference', ns).concat(_childEls(rctListEl, 'speciesReference'))) {
            rxn.reactants.push({
              species: sr.getAttribute('species'),
              stoichiometry: _numAttr(sr, 'stoichiometry', 1),
            });
          }
        }
        const prdListEl = _childEl(r, 'listOfProducts', ns) || _childEl(r, 'listOfProducts');
        if (prdListEl) {
          for (const sr of _childEls(prdListEl, 'speciesReference', ns).concat(_childEls(prdListEl, 'speciesReference'))) {
            rxn.products.push({
              species: sr.getAttribute('species'),
              stoichiometry: _numAttr(sr, 'stoichiometry', 1),
            });
          }
        }
        const modListEl = _childEl(r, 'listOfModifiers', ns) || _childEl(r, 'listOfModifiers');
        if (modListEl) {
          for (const mr of _childEls(modListEl, 'modifierSpeciesReference', ns).concat(_childEls(modListEl, 'modifierSpeciesReference'))) {
            rxn.modifiers.push({ species: mr.getAttribute('species') });
          }
        }
        const klEl = _childEl(r, 'kineticLaw', ns) || _childEl(r, 'kineticLaw');
        if (klEl) {
          const mathEl = klEl.getElementsByTagNameNS(NS.mathml, 'math')[0] || klEl.querySelector('math');
          rxn.kineticLaw = mathEl ? parseMathMLElement(mathEl) : null;

          const lpListEl = _childEl(klEl, 'listOfLocalParameters', ns) || _childEl(klEl, 'listOfParameters', ns)
                        || _childEl(klEl, 'listOfLocalParameters') || _childEl(klEl, 'listOfParameters');
          if (lpListEl) {
            for (const lp of [...lpListEl.children]) {
              if (lp.localName === 'localParameter' || lp.localName === 'parameter') {
                rxn.localParameters.push({
                  id: lp.getAttribute('id'),
                  value: _numAttr(lp, 'value', 0),
                  units: lp.getAttribute('units') || '',
                });
              }
            }
          }
        }
        model.reactions.push(rxn);
      }
    }

    // Rules
    const ruleListEl = _childEl(modelEl, 'listOfRules', ns) || _childEl(modelEl, 'listOfRules');
    if (ruleListEl) {
      for (const ruleEl of [...ruleListEl.children]) {
        const tag = ruleEl.localName;
        const mathEl = ruleEl.getElementsByTagNameNS(NS.mathml, 'math')[0] || ruleEl.querySelector('math');
        const ast = mathEl ? parseMathMLElement(mathEl) : null;
        if (tag === 'assignmentRule') {
          model.rules.push({ type: 'assignment', variable: ruleEl.getAttribute('variable'), math: ast });
        } else if (tag === 'rateRule') {
          model.rules.push({ type: 'rate', variable: ruleEl.getAttribute('variable'), math: ast });
        } else if (tag === 'algebraicRule') {
          model.rules.push({ type: 'algebraic', math: ast });
        }
      }
    }

    // Initial assignments
    const iaListEl = _childEl(modelEl, 'listOfInitialAssignments', ns) || _childEl(modelEl, 'listOfInitialAssignments');
    if (iaListEl) {
      for (const ia of _childEls(iaListEl, 'initialAssignment', ns).concat(_childEls(iaListEl, 'initialAssignment'))) {
        const mathEl = ia.getElementsByTagNameNS(NS.mathml, 'math')[0] || ia.querySelector('math');
        model.initialAssignments.push({
          symbol: ia.getAttribute('symbol'),
          math: mathEl ? parseMathMLElement(mathEl) : null,
        });
      }
    }

    // Events
    const evtListEl = _childEl(modelEl, 'listOfEvents', ns) || _childEl(modelEl, 'listOfEvents');
    if (evtListEl) {
      for (const evt of _childEls(evtListEl, 'event', ns).concat(_childEls(evtListEl, 'event'))) {
        const event = {
          id: evt.getAttribute('id') || `event_${model.events.length}`,
          name: evt.getAttribute('name') || '',
          useValuesFromTriggerTime: evt.getAttribute('useValuesFromTriggerTime') !== 'false',
          trigger: null, delay: null, assignments: [],
          initialValue: true, persistent: true,
        };

        const triggerEl = _childEl(evt, 'trigger', ns) || _childEl(evt, 'trigger');
        if (triggerEl) {
          const trigMath = triggerEl.getElementsByTagNameNS(NS.mathml, 'math')[0] || triggerEl.querySelector('math');
          event.trigger = trigMath ? parseMathMLElement(trigMath) : null;
          event.initialValue = triggerEl.getAttribute('initialValue') !== 'false';
          event.persistent = triggerEl.getAttribute('persistent') !== 'false';
        }

        const delayEl = _childEl(evt, 'delay', ns) || _childEl(evt, 'delay');
        if (delayEl) {
          const delMath = delayEl.getElementsByTagNameNS(NS.mathml, 'math')[0] || delayEl.querySelector('math');
          event.delay = delMath ? parseMathMLElement(delMath) : null;
        }

        const eaListEl = _childEl(evt, 'listOfEventAssignments', ns) || _childEl(evt, 'listOfEventAssignments');
        if (eaListEl) {
          for (const ea of _childEls(eaListEl, 'eventAssignment', ns).concat(_childEls(eaListEl, 'eventAssignment'))) {
            const eaMath = ea.getElementsByTagNameNS(NS.mathml, 'math')[0] || ea.querySelector('math');
            event.assignments.push({
              variable: ea.getAttribute('variable'),
              math: eaMath ? parseMathMLElement(eaMath) : null,
            });
          }
        }
        model.events.push(event);
      }
    }

    // Unit definitions
    const udListEl = _childEl(modelEl, 'listOfUnitDefinitions', ns) || _childEl(modelEl, 'listOfUnitDefinitions');
    if (udListEl) {
      for (const ud of [...udListEl.children]) {
        if (ud.localName !== 'unitDefinition') continue;
        const udef = { id: ud.getAttribute('id'), name: ud.getAttribute('name') || '', units: [] };
        const luEl = _childEl(ud, 'listOfUnits', ns) || _childEl(ud, 'listOfUnits');
        if (luEl) {
          for (const u of [...luEl.children]) {
            if (u.localName !== 'unit') continue;
            udef.units.push({
              kind: u.getAttribute('kind'), exponent: _numAttr(u, 'exponent', 1),
              scale: _numAttr(u, 'scale', 0), multiplier: _numAttr(u, 'multiplier', 1),
            });
          }
        }
        model.unitDefinitions.push(udef);
      }
    }

    // Lookup maps
    model._speciesMap = {}; for (const sp of model.species) model._speciesMap[sp.id] = sp;
    model._paramMap = {};   for (const p of model.parameters) model._paramMap[p.id] = p;
    model._compMap = {};    for (const c of model.compartments) model._compMap[c.id] = c;

    return model;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — SBML QUAL PACKAGE v1 (Boolean Networks / BoolNet)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse qual:listOfQualitativeSpecies and qual:listOfTransitions from SBML DOM.
   */
  function _parseQualPackage(modelEl, qualNs) {
    const qual = {
      qualitativeSpecies: [],
      transitions: [],
    };

    // Qualitative species
    const qsListEl = modelEl.getElementsByTagNameNS(qualNs, 'listOfQualitativeSpecies')[0];
    if (qsListEl) {
      const qsEls = qsListEl.getElementsByTagNameNS(qualNs, 'qualitativeSpecies');
      for (let i = 0; i < qsEls.length; i++) {
        const qs = qsEls[i];
        qual.qualitativeSpecies.push({
          id: qs.getAttributeNS(qualNs, 'id') || qs.getAttribute('qual:id') || qs.getAttribute('id'),
          compartment: qs.getAttributeNS(qualNs, 'compartment') || qs.getAttribute('qual:compartment') || qs.getAttribute('compartment') || 'default',
          name: qs.getAttributeNS(qualNs, 'name') || qs.getAttribute('qual:name') || qs.getAttribute('name') || '',
          maxLevel: parseInt(qs.getAttributeNS(qualNs, 'maxLevel') || qs.getAttribute('qual:maxLevel') || '1'),
          initialLevel: parseInt(qs.getAttributeNS(qualNs, 'initialLevel') || qs.getAttribute('qual:initialLevel') || '0'),
          constant: (qs.getAttributeNS(qualNs, 'constant') || qs.getAttribute('qual:constant') || 'false') === 'true',
        });
      }
    }

    // Transitions
    const trListEl = modelEl.getElementsByTagNameNS(qualNs, 'listOfTransitions')[0];
    if (trListEl) {
      const trEls = trListEl.getElementsByTagNameNS(qualNs, 'transition');
      for (let i = 0; i < trEls.length; i++) {
        const trEl = trEls[i];
        const tr = {
          id: trEl.getAttributeNS(qualNs, 'id') || trEl.getAttribute('qual:id') || trEl.getAttribute('id') || `tr_${i}`,
          name: trEl.getAttributeNS(qualNs, 'name') || trEl.getAttribute('qual:name') || trEl.getAttribute('name') || '',
          inputs: [],
          outputs: [],
          functionTerms: [],
          defaultTerm: null,
        };

        // Inputs
        const inListEl = trEl.getElementsByTagNameNS(qualNs, 'listOfInputs')[0];
        if (inListEl) {
          const inEls = inListEl.getElementsByTagNameNS(qualNs, 'input');
          for (let j = 0; j < inEls.length; j++) {
            const inp = inEls[j];
            tr.inputs.push({
              id: inp.getAttributeNS(qualNs, 'id') || inp.getAttribute('qual:id') || inp.getAttribute('id') || undefined,
              qualitativeSpecies: inp.getAttributeNS(qualNs, 'qualitativeSpecies') || inp.getAttribute('qual:qualitativeSpecies') || inp.getAttribute('qualitativeSpecies'),
              transitionEffect: inp.getAttributeNS(qualNs, 'transitionEffect') || inp.getAttribute('qual:transitionEffect') || 'none',
              sign: inp.getAttributeNS(qualNs, 'sign') || inp.getAttribute('qual:sign') || 'positive',
              thresholdLevel: parseInt(inp.getAttributeNS(qualNs, 'thresholdLevel') || inp.getAttribute('qual:thresholdLevel') || '1'),
            });
          }
        }

        // Outputs
        const outListEl = trEl.getElementsByTagNameNS(qualNs, 'listOfOutputs')[0];
        if (outListEl) {
          const outEls = outListEl.getElementsByTagNameNS(qualNs, 'output');
          for (let j = 0; j < outEls.length; j++) {
            const out = outEls[j];
            tr.outputs.push({
              id: out.getAttributeNS(qualNs, 'id') || out.getAttribute('qual:id') || out.getAttribute('id') || undefined,
              qualitativeSpecies: out.getAttributeNS(qualNs, 'qualitativeSpecies') || out.getAttribute('qual:qualitativeSpecies') || out.getAttribute('qualitativeSpecies'),
              transitionEffect: out.getAttributeNS(qualNs, 'transitionEffect') || out.getAttribute('qual:transitionEffect') || 'assignmentLevel',
            });
          }
        }

        // Function terms
        const ftListEl = trEl.getElementsByTagNameNS(qualNs, 'listOfFunctionTerms')[0];
        if (ftListEl) {
          // Default term
          const defTermEl = ftListEl.getElementsByTagNameNS(qualNs, 'defaultTerm')[0];
          if (defTermEl) {
            tr.defaultTerm = {
              resultLevel: parseInt(defTermEl.getAttributeNS(qualNs, 'resultLevel') || defTermEl.getAttribute('qual:resultLevel') || '0'),
            };
          }

          // Regular function terms
          const ftEls = ftListEl.getElementsByTagNameNS(qualNs, 'functionTerm');
          for (let j = 0; j < ftEls.length; j++) {
            const ftEl = ftEls[j];
            const mathEl = ftEl.getElementsByTagNameNS(NS.mathml, 'math')[0] || ftEl.querySelector('math');
            tr.functionTerms.push({
              resultLevel: parseInt(ftEl.getAttributeNS(qualNs, 'resultLevel') || ftEl.getAttribute('qual:resultLevel') || '1'),
              math: mathEl ? parseMathMLElement(mathEl) : null,
            });
          }
        }

        qual.transitions.push(tr);
      }
    }

    return qual;
  }

  /**
   * Build a Boolean network definition from qual model.
   * Returns { nodes: [{id, name, initialLevel, maxLevel}], rules: [{target, expression, inputs}] }
   */
  function qualToBooleanNetwork(qualModel) {
    if (!qualModel) return null;
    const nodes = qualModel.qualitativeSpecies.map(qs => ({
      id: qs.id, name: qs.name || qs.id,
      initialLevel: qs.initialLevel, maxLevel: qs.maxLevel,
    }));

    const rules = [];
    for (const tr of qualModel.transitions) {
      for (const out of tr.outputs) {
        const targetId = out.qualitativeSpecies;
        const inputIds = tr.inputs.map(inp => ({
          species: inp.qualitativeSpecies, sign: inp.sign,
        }));

        // Build Boolean expression from function terms
        let expression = '';
        if (tr.functionTerms.length > 0) {
          // Convert MathML AST → Boolean string
          expression = tr.functionTerms.map(ft =>
            ft.math ? _astToBoolString(ft.math) : 'FALSE'
          ).join(' OR ');
        } else if (tr.inputs.length > 0) {
          // Default: AND of all positive inputs, NOT of negative
          expression = tr.inputs.map(inp =>
            inp.sign === 'negative' ? `NOT ${inp.qualitativeSpecies}` : inp.qualitativeSpecies
          ).join(' AND ');
        }

        rules.push({ target: targetId, expression, inputs: inputIds });
      }
    }
    return { nodes, rules };
  }

  /**
   * Convert a Boolean network to qual model.
   * @param {{ nodes: Array, rules: Array }} bn - Boolean network definition
   * @returns {Object} qual model object suitable for writeCoreSBML opts.qual
   */
  function booleanNetworkToQual(bn) {
    const qualModel = {
      qualitativeSpecies: bn.nodes.map(n => ({
        id: n.id,
        name: n.name || n.id,
        compartment: 'default',
        maxLevel: n.maxLevel || 1,
        initialLevel: n.initialLevel || 0,
        constant: false,
      })),
      transitions: [],
    };

    for (const rule of bn.rules) {
      const tr = {
        id: `tr_${rule.target}`,
        name: `Update rule for ${rule.target}`,
        inputs: (rule.inputs || []).map(inp => ({
          qualitativeSpecies: inp.species || inp,
          transitionEffect: 'none',
          sign: inp.sign || 'positive',
          thresholdLevel: 1,
        })),
        outputs: [{
          qualitativeSpecies: rule.target,
          transitionEffect: 'assignmentLevel',
        }],
        functionTerms: [],
        defaultTerm: { resultLevel: 0 },
      };

      // Parse Boolean expression → MathML AST
      if (rule.expression) {
        const ast = _parseBoolString(rule.expression);
        tr.functionTerms.push({ resultLevel: 1, math: ast });
      }

      qualModel.transitions.push(tr);
    }
    return qualModel;
  }

  /** Convert MathML AST → Boolean expression string */
  function _astToBoolString(ast) {
    if (!ast) return 'FALSE';
    switch (ast.type) {
      case 'cn': return ast.value ? 'TRUE' : 'FALSE';
      case 'ci': return ast.name;
      case 'apply':
      case 'fn': {
        const args = (ast.args || []).map(a => _astToBoolString(a));
        switch (ast.op) {
          case 'and': return `(${args.join(' AND ')})`;
          case 'or':  return `(${args.join(' OR ')})`;
          case 'not': return `NOT ${args[0] || 'FALSE'}`;
          case 'xor': return `(${args.join(' XOR ')})`;
          case 'eq':  return `(${args[0]} EQ ${args[1]})`;
          case 'neq': return `(${args[0]} NEQ ${args[1]})`;
          case 'geq': return `(${args[0]} >= ${args[1]})`;
          case 'leq': return `(${args[0]} <= ${args[1]})`;
          case 'gt':  return `(${args[0]} > ${args[1]})`;
          case 'lt':  return `(${args[0]} < ${args[1]})`;
          default:    return args.join(' ');
        }
      }
      case 'piecewise':
        if (ast.pieces && ast.pieces.length > 0) {
          return _astToBoolString(ast.pieces[0].condition);
        }
        return 'FALSE';
      default: return 'FALSE';
    }
  }

  /**
   * Parse Boolean expression string → MathML AST.
   * Supports: AND, OR, NOT, XOR, parentheses, identifiers, >=, <=, >, <
   *
   * Grammar (precedence low→high):
   *   expr     → orExpr
   *   orExpr   → xorExpr ('OR' xorExpr)*
   *   xorExpr  → andExpr ('XOR' andExpr)*
   *   andExpr  → notExpr ('AND' notExpr)*
   *   notExpr  → 'NOT' notExpr | cmpExpr
   *   cmpExpr  → atom (('>=','<=','>','<','EQ','NEQ') atom)?
   *   atom     → '(' expr ')' | 'TRUE' | 'FALSE' | identifier
   */
  function _parseBoolString(str) {
    const tokens = _tokenizeBool(str);
    let pos = 0;

    function peek() { return tokens[pos] || null; }
    function advance() { return tokens[pos++]; }
    function expect(t) {
      if (peek() !== t) throw new Error(`Expected '${t}' but got '${peek()}'`);
      return advance();
    }

    function parseOr() {
      let left = parseXor();
      while (peek() === 'OR') {
        advance();
        const right = parseXor();
        left = { type: 'apply', op: 'or', args: left.type === 'apply' && left.op === 'or' ? [...left.args, right] : [left, right] };
      }
      return left;
    }

    function parseXor() {
      let left = parseAnd();
      while (peek() === 'XOR') {
        advance();
        const right = parseAnd();
        left = { type: 'apply', op: 'xor', args: [left, right] };
      }
      return left;
    }

    function parseAnd() {
      let left = parseNot();
      while (peek() === 'AND') {
        advance();
        const right = parseNot();
        left = { type: 'apply', op: 'and', args: left.type === 'apply' && left.op === 'and' ? [...left.args, right] : [left, right] };
      }
      return left;
    }

    function parseNot() {
      if (peek() === 'NOT') {
        advance();
        return { type: 'apply', op: 'not', args: [parseNot()] };
      }
      return parseCmp();
    }

    function parseCmp() {
      let left = parseAtom();
      const t = peek();
      if (t === '>=' || t === 'GEQ') { advance(); return { type: 'apply', op: 'geq', args: [left, parseAtom()] }; }
      if (t === '<=' || t === 'LEQ') { advance(); return { type: 'apply', op: 'leq', args: [left, parseAtom()] }; }
      if (t === '>')                 { advance(); return { type: 'apply', op: 'gt',  args: [left, parseAtom()] }; }
      if (t === '<')                 { advance(); return { type: 'apply', op: 'lt',  args: [left, parseAtom()] }; }
      if (t === 'EQ')               { advance(); return { type: 'apply', op: 'eq',  args: [left, parseAtom()] }; }
      if (t === 'NEQ')              { advance(); return { type: 'apply', op: 'neq', args: [left, parseAtom()] }; }
      return left;
    }

    function parseAtom() {
      const t = peek();
      if (t === '(') {
        advance();
        const inner = parseOr();
        expect(')');
        return inner;
      }
      if (t === 'TRUE')  { advance(); return { type: 'cn', value: 1, _bool: true }; }
      if (t === 'FALSE') { advance(); return { type: 'cn', value: 0, _bool: true }; }
      if (t != null && t !== ')' && t !== 'AND' && t !== 'OR' && t !== 'NOT' && t !== 'XOR') {
        advance();
        // Numeric literal?
        const num = parseFloat(t);
        if (!isNaN(num)) return { type: 'cn', value: num };
        return { type: 'ci', name: t };
      }
      return { type: 'cn', value: 0, _bool: true };
    }

    if (tokens.length === 0) return { type: 'cn', value: 0, _bool: true };
    const result = parseOr();
    return result;
  }

  function _tokenizeBool(str) {
    if (!str) return [];
    const tokens = [];
    const re = /\s*(>=|<=|>|<|!=|==|\(|\)|[A-Za-z_][\w.:_-]*|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      let tok = m[1];
      // Normalize operators
      const upper = tok.toUpperCase();
      if (upper === 'AND' || upper === '&&') tok = 'AND';
      else if (upper === 'OR' || upper === '||') tok = 'OR';
      else if (upper === 'NOT' || upper === '!') tok = 'NOT';
      else if (upper === 'XOR') tok = 'XOR';
      else if (upper === 'TRUE' || upper === '1') tok = tok === '1' ? '1' : 'TRUE';
      else if (upper === 'FALSE' || upper === '0') tok = tok === '0' ? '0' : 'FALSE';
      else if (tok === '!=') tok = 'NEQ';
      else if (tok === '==') tok = 'EQ';
      else if (tok === '>=') tok = '>=';
      else if (tok === '<=') tok = '<=';
      tokens.push(tok);
    }
    return tokens;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — SBML FBC PACKAGE v2 (Flux Balance Constraints)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse fbc extension data from SBML DOM.
   */
  function _parseFbcPackage(modelEl, fbcNs, coreModel) {
    const fbc = {
      strict: (modelEl.getAttributeNS(fbcNs, 'strict') || modelEl.getAttribute('fbc:strict') || 'true') === 'true',
      geneProducts: [],
      objectives: [],
      activeObjective: '',
      _speciesExtras: {},    // species id → { charge, chemicalFormula }
      _boundParameters: [],  // Bound parameters extracted from species/reactions
      _reactionBounds: {},   // rxnId → { lower, upper }
      _geneAssociations: {}, // rxnId → GPR AST node
    };

    // Species fbc attributes (charge, chemicalFormula)
    if (coreModel && coreModel.species) {
      const specListEl = _childEl(modelEl, 'listOfSpecies') || _childEl(modelEl, 'listOfSpecies', modelEl.namespaceURI);
      if (specListEl) {
        const specEls = [...specListEl.children].filter(c => c.localName === 'species');
        for (const s of specEls) {
          const sid = s.getAttribute('id');
          const charge = s.getAttributeNS(fbcNs, 'charge') || s.getAttribute('fbc:charge');
          const formula = s.getAttributeNS(fbcNs, 'chemicalFormula') || s.getAttribute('fbc:chemicalFormula');
          if (charge != null || formula != null) {
            fbc._speciesExtras[sid] = {
              charge: charge != null ? parseInt(charge) : null,
              chemicalFormula: formula || null,
            };
          }
        }
      }
    }

    // Reaction fbc attributes (lowerFluxBound, upperFluxBound) + geneProductAssociation
    const rxnListEl = _childEl(modelEl, 'listOfReactions') || _childEl(modelEl, 'listOfReactions', modelEl.namespaceURI);
    if (rxnListEl) {
      for (const r of [...rxnListEl.children].filter(c => c.localName === 'reaction')) {
        const rid = r.getAttribute('id');
        const lower = r.getAttributeNS(fbcNs, 'lowerFluxBound') || r.getAttribute('fbc:lowerFluxBound');
        const upper = r.getAttributeNS(fbcNs, 'upperFluxBound') || r.getAttribute('fbc:upperFluxBound');
        if (lower || upper) {
          fbc._reactionBounds[rid] = { lower: lower || null, upper: upper || null };
        }

        // GeneProductAssociation
        const gpaEl = r.getElementsByTagNameNS(fbcNs, 'geneProductAssociation')[0];
        if (gpaEl) {
          fbc._geneAssociations[rid] = _parseGPANode(gpaEl, fbcNs);
        }
      }
    }

    // Gene products
    const gpListEl = modelEl.getElementsByTagNameNS(fbcNs, 'listOfGeneProducts')[0];
    if (gpListEl) {
      const gpEls = gpListEl.getElementsByTagNameNS(fbcNs, 'geneProduct');
      for (let i = 0; i < gpEls.length; i++) {
        const gp = gpEls[i];
        fbc.geneProducts.push({
          id: gp.getAttributeNS(fbcNs, 'id') || gp.getAttribute('fbc:id') || gp.getAttribute('id'),
          label: gp.getAttributeNS(fbcNs, 'label') || gp.getAttribute('fbc:label') || gp.getAttribute('label') || '',
          name: gp.getAttributeNS(fbcNs, 'name') || gp.getAttribute('fbc:name') || gp.getAttribute('name') || '',
          associatedSpecies: gp.getAttributeNS(fbcNs, 'associatedSpecies') || gp.getAttribute('fbc:associatedSpecies') || undefined,
        });
      }
    }

    // Objectives
    const objListEl = modelEl.getElementsByTagNameNS(fbcNs, 'listOfObjectives')[0];
    if (objListEl) {
      fbc.activeObjective = objListEl.getAttributeNS(fbcNs, 'activeObjective')
                         || objListEl.getAttribute('fbc:activeObjective')
                         || '';

      const objEls = objListEl.getElementsByTagNameNS(fbcNs, 'objective');
      for (let i = 0; i < objEls.length; i++) {
        const objEl = objEls[i];
        const obj = {
          id: objEl.getAttributeNS(fbcNs, 'id') || objEl.getAttribute('fbc:id') || objEl.getAttribute('id'),
          type: objEl.getAttributeNS(fbcNs, 'type') || objEl.getAttribute('fbc:type') || 'maximize',
          fluxObjectives: [],
        };

        const foListEl = objEl.getElementsByTagNameNS(fbcNs, 'listOfFluxObjectives')[0];
        if (foListEl) {
          const foEls = foListEl.getElementsByTagNameNS(fbcNs, 'fluxObjective');
          for (let j = 0; j < foEls.length; j++) {
            const fo = foEls[j];
            obj.fluxObjectives.push({
              reaction: fo.getAttributeNS(fbcNs, 'reaction') || fo.getAttribute('fbc:reaction') || fo.getAttribute('reaction'),
              coefficient: parseFloat(fo.getAttributeNS(fbcNs, 'coefficient') || fo.getAttribute('fbc:coefficient') || '1'),
            });
          }
        }
        fbc.objectives.push(obj);
      }
    }

    return fbc;
  }

  /** Parse <fbc:geneProductAssociation> children → GPR AST node */
  function _parseGPANode(el, fbcNs) {
    // Look for fbc:and, fbc:or, fbc:geneProductRef children
    for (const ch of el.children) {
      const ln = ch.localName;
      if (ln === 'and') {
        return { type: 'and', children: [...ch.children].map(c => _parseGPANode(c, fbcNs)) };
      }
      if (ln === 'or') {
        return { type: 'or', children: [...ch.children].map(c => _parseGPANode(c, fbcNs)) };
      }
      if (ln === 'geneProductRef') {
        return {
          type: 'gene',
          geneProduct: ch.getAttributeNS(fbcNs, 'geneProduct') || ch.getAttribute('fbc:geneProduct') || ch.getAttribute('geneProduct'),
        };
      }
    }
    // Self is a leaf?
    if (el.localName === 'geneProductRef') {
      return {
        type: 'gene',
        geneProduct: el.getAttributeNS(fbcNs, 'geneProduct') || el.getAttribute('fbc:geneProduct') || el.getAttribute('geneProduct'),
      };
    }
    if (el.localName === 'and') {
      return { type: 'and', children: [...el.children].map(c => _parseGPANode(c, fbcNs)) };
    }
    if (el.localName === 'or') {
      return { type: 'or', children: [...el.children].map(c => _parseGPANode(c, fbcNs)) };
    }
    return null;
  }

  /** Serialize GPR AST node → fbc XML */
  function _serializeGPANode(node, depth) {
    if (!node) return '';
    const ind = _indent(depth);
    switch (node.type) {
      case 'gene':
        return `${ind}<fbc:geneProductRef fbc:geneProduct="${_esc(node.geneProduct)}"/>`;
      case 'and': {
        let lines = [`${ind}<fbc:and>`];
        for (const ch of (node.children || [])) lines.push(_serializeGPANode(ch, depth + 1));
        lines.push(`${ind}</fbc:and>`);
        return lines.join('\n');
      }
      case 'or': {
        let lines = [`${ind}<fbc:or>`];
        for (const ch of (node.children || [])) lines.push(_serializeGPANode(ch, depth + 1));
        lines.push(`${ind}</fbc:or>`);
        return lines.join('\n');
      }
      default: return '';
    }
  }

  /** Convert GPR AST → human-readable string like "b0001 and (b0002 or b0003)" */
  function gprAstToString(node) {
    if (!node) return '';
    switch (node.type) {
      case 'gene': return node.geneProduct;
      case 'and': {
        const parts = (node.children || []).map(c => {
          const s = gprAstToString(c);
          return c.type === 'or' ? `(${s})` : s;
        });
        return parts.join(' and ');
      }
      case 'or': {
        const parts = (node.children || []).map(c => gprAstToString(c));
        return parts.join(' or ');
      }
      default: return '';
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — GPR (GENE-PROTEIN-REACTION) RULE PARSER & SERIALIZER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Parses GPR strings like "b0116 and b0726 and b0727" or
  // "b1611 or (b1612 and b4122)" into GPR AST nodes.

  /**
   * Parse GPR rule string → GPR AST node.
   * @param {string} gprString - e.g. "b0001 and (b0002 or b0003)"
   * @returns {{ type: 'gene'|'and'|'or', ... }}
   */
  function parseGPRString(gprString) {
    if (!gprString || !gprString.trim()) return null;
    const tokens = _tokenizeGPR(gprString);
    let pos = 0;

    function peek() { return tokens[pos] || null; }
    function advance() { return tokens[pos++]; }

    function parseOrExpr() {
      const parts = [parseAndExpr()];
      while (peek() === 'or') { advance(); parts.push(parseAndExpr()); }
      return parts.length === 1 ? parts[0] : { type: 'or', children: parts };
    }

    function parseAndExpr() {
      const parts = [parseAtom()];
      while (peek() === 'and') { advance(); parts.push(parseAtom()); }
      return parts.length === 1 ? parts[0] : { type: 'and', children: parts };
    }

    function parseAtom() {
      if (peek() === '(') {
        advance();
        const inner = parseOrExpr();
        if (peek() === ')') advance();
        return inner;
      }
      const tok = advance();
      return { type: 'gene', geneProduct: tok || '' };
    }

    const result = parseOrExpr();
    return result;
  }

  function _tokenizeGPR(str) {
    const tokens = [];
    const re = /\s*(\(|\)|[A-Za-z0-9_.:+-]+)\s*/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      const tok = m[1];
      const lower = tok.toLowerCase();
      if (lower === 'and' || lower === '&&') tokens.push('and');
      else if (lower === 'or' || lower === '||') tokens.push('or');
      else tokens.push(tok);
    }
    return tokens;
  }

  /**
   * Collect all gene IDs from GPR AST.
   */
  function collectGeneIds(node) {
    if (!node) return [];
    if (node.type === 'gene') return [node.geneProduct];
    const ids = [];
    for (const ch of (node.children || [])) ids.push(...collectGeneIds(ch));
    return [...new Set(ids)];
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — BRIDGE: FBAEngine BiGG → SBML fbc
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Convert an FBAEngine BiGG model to SBML L3v2 + fbc v2 XML string.
   * The BiGG model has:  { id, metIds, rxnIds, rxnNames, rxnGenes, S, lb, ub, biomassRxn, genes, ... }
   *
   * @param {Object} biggModel - FBAEngine internal model
   * @param {Object} [opts] - { objectiveRxn, objectiveType }
   * @returns {string} SBML XML string
   */
  function biggToSBML(biggModel, opts = {}) {
    if (!biggModel) throw new Error('No FBA model provided');

    const modelId = biggModel.id || 'fba_model';
    const objectiveRxn = opts.objectiveRxn || biggModel.biomassRxn || '';
    const objectiveType = opts.objectiveType || 'maximize';

    // Build core model (compartments, species, reactions)
    const coreModel = {
      id: modelId,
      name: biggModel.name || modelId,
      substanceUnits: 'mole',
      timeUnits: 'second',
      volumeUnits: 'litre',
      extentUnits: 'mole',
      compartments: [],
      species: [],
      parameters: [],
      reactions: [],
      rules: [],
      events: [],
      functionDefs: [],
      initialAssignments: [],
      unitDefinitions: [],
    };

    // Extract compartments from metabolite IDs (e.g., "M_glc__D_c" → compartment "c")
    const compartmentSet = new Set();
    const metCompartments = {};
    for (const metId of biggModel.metIds) {
      const parts = metId.split('_');
      const comp = parts[parts.length - 1];
      if (comp.length <= 2) {
        compartmentSet.add(comp);
        metCompartments[metId] = comp;
      } else {
        compartmentSet.add('c');
        metCompartments[metId] = 'c';
      }
    }
    const COMP_NAMES = { c: 'cytosol', e: 'extracellular', p: 'periplasm', m: 'mitochondria', n: 'nucleus', r: 'endoplasmic_reticulum' };
    for (const comp of compartmentSet) {
      coreModel.compartments.push({
        id: comp, name: COMP_NAMES[comp] || comp,
        spatialDimensions: 3, size: 1, constant: true,
      });
    }
    if (coreModel.compartments.length === 0) {
      coreModel.compartments.push({ id: 'c', name: 'cytosol', spatialDimensions: 3, size: 1, constant: true });
    }

    // Species from metabolite IDs
    for (const metId of biggModel.metIds) {
      coreModel.species.push({
        id: metId,
        name: metId,
        compartment: metCompartments[metId] || 'c',
        initialConcentration: 0,
        hasOnlySubstanceUnits: false,
        boundaryCondition: false,
        constant: false,
      });
    }

    // ── Build fbc model ──
    const fbcModel = {
      strict: true,
      geneProducts: [],
      objectives: [],
      activeObjective: 'obj1',
      _speciesExtras: {},
      _boundParameters: [],
      _reactionBounds: {},
      _geneAssociations: {},
    };

    // Collect all genes and create gene products
    const allGeneIds = new Set();
    if (biggModel.rxnGenes) {
      for (const rxnId of biggModel.rxnIds) {
        const gprStr = biggModel.rxnGenes[rxnId];
        if (gprStr) {
          const gprAst = parseGPRString(gprStr);
          if (gprAst) {
            fbcModel._geneAssociations[rxnId] = gprAst;
            for (const gid of collectGeneIds(gprAst)) allGeneIds.add(gid);
          }
        }
      }
    } else if (biggModel.genes) {
      for (const g of biggModel.genes) allGeneIds.add(g);
    }
    for (const gid of allGeneIds) {
      fbcModel.geneProducts.push({ id: `G_${gid}`, label: gid, name: gid });
    }
    // Fix GPR references to use G_ prefix
    for (const rxnId of Object.keys(fbcModel._geneAssociations)) {
      _prefixGeneRefs(fbcModel._geneAssociations[rxnId]);
    }

    // Create bound parameters and reaction bounds
    let paramCounter = 0;
    const boundParamMap = new Map(); // value → param id
    function getOrCreateBoundParam(value) {
      const key = `${value}`;
      if (boundParamMap.has(key)) return boundParamMap.get(key);
      // Standard names
      let pid;
      if (value === -1000) pid = 'cobra_default_lb';
      else if (value === 1000) pid = 'cobra_default_ub';
      else if (value === 0) pid = 'cobra_0_bound';
      else { pid = `bound_${paramCounter++}`; }
      if (boundParamMap.has(key)) return boundParamMap.get(key); // check again after naming
      boundParamMap.set(key, pid);
      fbcModel._boundParameters.push({
        id: pid, name: pid, value: value,
        constant: true, units: '', sboTerm: 'SBO:0000625',
      });
      return pid;
    }

    // Reactions
    for (let j = 0; j < biggModel.rxnIds.length; j++) {
      const rxnId = biggModel.rxnIds[j];
      const rxn = {
        id: rxnId,
        name: (biggModel.rxnNames && biggModel.rxnNames[rxnId]) || rxnId,
        reversible: (biggModel.lb[j] < 0),
        reactants: [],
        products: [],
        modifiers: [],
        kineticLaw: null,
        localParameters: [],
      };

      // Stoichiometry from S matrix
      for (let i = 0; i < biggModel.metIds.length; i++) {
        const coeff = biggModel.S[i][j];
        if (coeff < 0) {
          rxn.reactants.push({ species: biggModel.metIds[i], stoichiometry: Math.abs(coeff) });
        } else if (coeff > 0) {
          rxn.products.push({ species: biggModel.metIds[i], stoichiometry: coeff });
        }
      }

      coreModel.reactions.push(rxn);

      // Flux bounds
      const lbParam = getOrCreateBoundParam(biggModel.lb[j]);
      const ubParam = getOrCreateBoundParam(biggModel.ub[j]);
      fbcModel._reactionBounds[rxnId] = { lower: lbParam, upper: ubParam };
    }

    // Objective
    if (objectiveRxn) {
      fbcModel.objectives.push({
        id: 'obj1',
        type: objectiveType,
        fluxObjectives: [{ reaction: objectiveRxn, coefficient: 1 }],
      });
    }

    return writeCoreSBML(coreModel, { fbc: fbcModel });
  }

  /** Prefix gene references in GPR AST with "G_" for fbc:geneProduct IDs */
  function _prefixGeneRefs(node) {
    if (!node) return;
    if (node.type === 'gene' && !node.geneProduct.startsWith('G_')) {
      node.geneProduct = `G_${node.geneProduct}`;
    }
    if (node.children) node.children.forEach(c => _prefixGeneRefs(c));
  }

  /**
   * Import SBML fbc model → FBAEngine-compatible BiGG model object.
   *
   * @param {Object} coreModel - Parsed core model
   * @param {Object} fbcModel  - Parsed fbc extension
   * @returns {Object} BiGG-style model for FBAEngine
   */
  function sbmlFbcToBiGG(coreModel, fbcModel) {
    if (!coreModel || !fbcModel) return null;

    const metIds = coreModel.species.map(sp => sp.id);
    const metIndex = {}; metIds.forEach((m, i) => metIndex[m] = i);

    const rxnIds = coreModel.reactions.map(r => r.id);
    const rxnIndex = {}; rxnIds.forEach((r, i) => rxnIndex[r] = i);

    const m = metIds.length;
    const n = rxnIds.length;

    // Build stoichiometric matrix
    const S = [];
    for (let i = 0; i < m; i++) {
      S.push(new Float64Array(n));
    }
    for (let j = 0; j < n; j++) {
      const rxn = coreModel.reactions[j];
      for (const sr of rxn.reactants) {
        const mi = metIndex[sr.species];
        if (mi != null) S[mi][j] = -sr.stoichiometry;
      }
      for (const sr of rxn.products) {
        const mi = metIndex[sr.species];
        if (mi != null) S[mi][j] = sr.stoichiometry;
      }
    }

    // Bounds from parameters
    const lb = new Float64Array(n);
    const ub = new Float64Array(n);
    const paramMap = {};
    for (const p of coreModel.parameters) paramMap[p.id] = p.value;
    // Also include fbc _boundParameters
    if (fbcModel._boundParameters) {
      for (const p of fbcModel._boundParameters) paramMap[p.id] = p.value;
    }

    for (let j = 0; j < n; j++) {
      const rxnId = rxnIds[j];
      const bounds = fbcModel._reactionBounds[rxnId];
      if (bounds) {
        lb[j] = bounds.lower ? (paramMap[bounds.lower] != null ? paramMap[bounds.lower] : -1000) : -1000;
        ub[j] = bounds.upper ? (paramMap[bounds.upper] != null ? paramMap[bounds.upper] :  1000) :  1000;
      } else {
        lb[j] = coreModel.reactions[j].reversible ? -1000 : 0;
        ub[j] = 1000;
      }
    }

    // Genes and GPR rules
    const rxnGenes = {};
    const allGenes = new Set();
    for (const rxnId of rxnIds) {
      const gpaAst = fbcModel._geneAssociations[rxnId];
      if (gpaAst) {
        // Strip G_ prefix from gene references for BiGG compatibility
        const stripped = _stripGenePrefix(JSON.parse(JSON.stringify(gpaAst)));
        rxnGenes[rxnId] = gprAstToString(stripped);
        for (const gid of collectGeneIds(stripped)) allGenes.add(gid);
      }
    }

    // Detect biomass reaction
    let biomassRxn = '';
    if (fbcModel.objectives && fbcModel.objectives.length > 0) {
      const activeObj = fbcModel.objectives.find(o => o.id === fbcModel.activeObjective) || fbcModel.objectives[0];
      if (activeObj.fluxObjectives && activeObj.fluxObjectives.length > 0) {
        biomassRxn = activeObj.fluxObjectives[0].reaction;
      }
    }
    if (!biomassRxn) {
      biomassRxn = rxnIds.find(r => r.toLowerCase().includes('biomass')) || '';
    }

    // Exchange reactions
    const exchangeRxns = rxnIds.filter(r => r.startsWith('EX_') || r.startsWith('R_EX_'));

    return {
      id: coreModel.id,
      name: coreModel.name,
      metIds, metIndex,
      rxnIds, rxnIndex,
      rxnNames: Object.fromEntries(coreModel.reactions.map(r => [r.id, r.name])),
      rxnGenes,
      rxnSubsystems: {},
      S, m, n, lb, ub,
      biomassRxn,
      exchangeRxns,
      genes: [...allGenes],
    };
  }

  function _stripGenePrefix(node) {
    if (!node) return node;
    if (node.type === 'gene' && node.geneProduct.startsWith('G_')) {
      node.geneProduct = node.geneProduct.substring(2);
    }
    if (node.children) node.children.forEach(c => _stripGenePrefix(c));
    return node;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — BRIDGE: SimAdvanced Internal ↔ SBML Core
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Export current SimAdvanced model → SBML L3v2 XML.
   * Falls back to manual model if no SimAdvanced model is loaded.
   */
  function exportSimAdvancedToSBML() {
    const SA = window.SimAdvanced;
    if (!SA || !SA.currentModel) {
      throw new Error('No SimAdvanced model loaded');
    }
    return writeCoreSBML(SA.currentModel);
  }

  /**
   * Import SBML XML → SimAdvanced internal model + compile.
   * @param {string} xmlString
   * @returns {{ success: boolean, model?: Object, compiled?: Object, error?: string }}
   */
  function importSBMLToSimAdvanced(xmlString) {
    const SA = window.SimAdvanced;
    if (!SA) return { success: false, error: 'SimAdvanced engine not available' };

    // Use our enhanced reader
    const result = readSBML(xmlString);
    if (!result.success) return result;

    // Also parse through SimAdvanced for full compatibility
    const saResult = SA.parseSBML(xmlString);
    if (saResult.success) {
      const compiled = SA.compileSBMLModel(saResult.model);
      return { success: true, model: saResult.model, compiled, qual: result.qual, fbc: result.fbc };
    }
    return { success: true, model: result.model, qual: result.qual, fbc: result.fbc };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — BRIDGE: Boolean Network ↔ SBML qual
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Create a Boolean network model and export to SBML L3v2 + qual.
   * @param {{ nodes: Array, rules: Array }} bn
   * @returns {string} SBML XML
   */
  function exportBooleanNetwork(bn) {
    const qualModel = booleanNetworkToQual(bn);
    // Minimal core model with compartment
    const coreModel = {
      id: bn.id || 'boolean_network',
      name: bn.name || 'Boolean Network',
      compartments: [{ id: 'default', name: 'default', spatialDimensions: 3, size: 1, constant: true }],
      species: [], parameters: [], reactions: [], rules: [],
      events: [], functionDefs: [], initialAssignments: [], unitDefinitions: [],
    };
    return writeCoreSBML(coreModel, { qual: qualModel });
  }

  /**
   * Import SBML qual → Boolean network definition.
   * @param {string} xmlString - SBML XML with qual extension
   * @returns {{ success: boolean, network?: Object, error?: string }}
   */
  function importBooleanNetwork(xmlString) {
    const result = readSBML(xmlString);
    if (!result.success) return { success: false, error: result.error };
    if (!result.qual) return { success: false, error: 'No qual package found in SBML' };
    const network = qualToBooleanNetwork(result.qual);
    return { success: true, network };
  }

  /**
   * Simulate Boolean network synchronously for N steps.
   * @param {{ nodes, rules }} bn
   * @param {number} steps
   * @returns {{ trajectory: Array<Object>, steadyState: boolean, period: number }}
   */
  function simulateBooleanNetwork(bn, steps = 50) {
    const state = {};
    for (const n of bn.nodes) {
      state[n.id] = n.initialLevel || 0;
    }

    const trajectory = [{ ...state }];
    const stateStrings = [JSON.stringify(state)];

    for (let t = 1; t <= steps; t++) {
      const newState = { ...state };
      for (const rule of bn.rules) {
        const val = _evaluateBoolExpr(rule.expression, state);
        newState[rule.target] = val ? 1 : 0;
      }
      Object.assign(state, newState);
      trajectory.push({ ...state });

      const stateStr = JSON.stringify(state);
      const prevIdx = stateStrings.indexOf(stateStr);
      if (prevIdx >= 0) {
        return { trajectory, steadyState: true, period: t - prevIdx };
      }
      stateStrings.push(stateStr);
    }
    return { trajectory, steadyState: false, period: 0 };
  }

  function _evaluateBoolExpr(expr, state) {
    if (!expr) return false;
    // Simple recursive evaluation
    const ast = _parseBoolString(expr);
    return _evalBoolAST(ast, state);
  }

  function _evalBoolAST(ast, state) {
    if (!ast) return false;
    switch (ast.type) {
      case 'cn': return !!ast.value;
      case 'ci': return !!(state[ast.name] || 0);
      case 'apply':
      case 'fn':
        switch (ast.op) {
          case 'and': return (ast.args || []).every(a => _evalBoolAST(a, state));
          case 'or':  return (ast.args || []).some(a => _evalBoolAST(a, state));
          case 'not': return !_evalBoolAST(ast.args[0], state);
          case 'xor': {
            let count = 0;
            for (const a of (ast.args || [])) if (_evalBoolAST(a, state)) count++;
            return count % 2 === 1;
          }
          case 'geq': return _evalNumAST(ast.args[0], state) >= _evalNumAST(ast.args[1], state);
          case 'leq': return _evalNumAST(ast.args[0], state) <= _evalNumAST(ast.args[1], state);
          case 'gt':  return _evalNumAST(ast.args[0], state) > _evalNumAST(ast.args[1], state);
          case 'lt':  return _evalNumAST(ast.args[0], state) < _evalNumAST(ast.args[1], state);
          case 'eq':  return _evalNumAST(ast.args[0], state) === _evalNumAST(ast.args[1], state);
          case 'neq': return _evalNumAST(ast.args[0], state) !== _evalNumAST(ast.args[1], state);
          default: return false;
        }
      default: return false;
    }
  }

  function _evalNumAST(ast, state) {
    if (!ast) return 0;
    if (ast.type === 'cn') return ast.value;
    if (ast.type === 'ci') return state[ast.name] || 0;
    return 0;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — SBML STRUCTURAL VALIDATOR
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Validate SBML XML string.
   * @param {string} xmlString
   * @returns {{ valid: boolean, errors: string[], warnings: string[], info: string[] }}
   */
  function validateSBML(xmlString) {
    const errors = [];
    const warnings = [];
    const info = [];

    // 1. XML well-formedness
    try {
      _parseXML(xmlString);
    } catch (e) {
      errors.push(`XML malformado: ${e.message}`);
      return { valid: false, errors, warnings, info };
    }

    // 2. Parse through our reader
    const result = readSBML(xmlString);
    if (!result.success) {
      errors.push(`SBML parse error: ${result.error}`);
      return { valid: false, errors, warnings, info };
    }

    const model = result.model;
    info.push(`SBML Level ${result.level} Version ${result.version}`);
    info.push(`Model: ${model.id} (${model.name || 'sin nombre'})`);
    info.push(`Compartimentos: ${model.compartments.length}, Especies: ${model.species.length}, Reacciones: ${model.reactions.length}`);

    // 3. Check species references
    const speciesIds = new Set(model.species.map(s => s.id));
    const paramIds = new Set(model.parameters.map(p => p.id));
    const compIds = new Set(model.compartments.map(c => c.id));

    for (const sp of model.species) {
      if (!compIds.has(sp.compartment)) {
        errors.push(`Especie '${sp.id}' referencia compartimento inexistente '${sp.compartment}'`);
      }
    }

    for (const rxn of model.reactions) {
      for (const sr of rxn.reactants) {
        if (!speciesIds.has(sr.species)) {
          errors.push(`Reacción '${rxn.id}' reactante '${sr.species}' no existe como especie`);
        }
        if (sr.stoichiometry <= 0) {
          warnings.push(`Reacción '${rxn.id}' reactante '${sr.species}' tiene estequiometría ≤ 0`);
        }
      }
      for (const sr of rxn.products) {
        if (!speciesIds.has(sr.species)) {
          errors.push(`Reacción '${rxn.id}' producto '${sr.species}' no existe como especie`);
        }
      }
      for (const mr of rxn.modifiers) {
        if (!speciesIds.has(mr.species)) {
          warnings.push(`Reacción '${rxn.id}' modificador '${mr.species}' no existe como especie`);
        }
      }
      if (!rxn.kineticLaw && (!result.fbc)) {
        warnings.push(`Reacción '${rxn.id}' sin ley cinética (permitido en modelos fbc)`);
      }
    }

    // 4. Check rules
    for (const rule of model.rules) {
      if (rule.type !== 'algebraic' && rule.variable) {
        if (!speciesIds.has(rule.variable) && !paramIds.has(rule.variable)) {
          errors.push(`Regla ${rule.type} variable '${rule.variable}' no existe como especie ni parámetro`);
        }
      }
    }

    // 5. Check events
    for (const evt of model.events) {
      if (!evt.trigger) {
        warnings.push(`Evento '${evt.id}' no tiene trigger`);
      }
      for (const ea of evt.assignments) {
        if (!speciesIds.has(ea.variable) && !paramIds.has(ea.variable) && !compIds.has(ea.variable)) {
          errors.push(`Evento '${evt.id}' eventAssignment variable '${ea.variable}' no existe`);
        }
      }
    }

    // 6. Validate fbc package
    if (result.fbc) {
      const fbc = result.fbc;
      info.push(`fbc package: ${fbc.geneProducts.length} gene products, ${fbc.objectives.length} objectives`);

      if (fbc.objectives.length === 0) {
        warnings.push('fbc: No se definió ningún objetivo (objective)');
      }
      for (const obj of fbc.objectives) {
        for (const fo of obj.fluxObjectives) {
          if (!model.reactions.find(r => r.id === fo.reaction)) {
            errors.push(`fbc: FluxObjective referencia reacción inexistente '${fo.reaction}'`);
          }
        }
      }

      // Validate gene product refs in associations
      const gpIds = new Set(fbc.geneProducts.map(gp => gp.id));
      for (const rxnId of Object.keys(fbc._geneAssociations)) {
        const gpaAst = fbc._geneAssociations[rxnId];
        if (gpaAst) {
          for (const gid of collectGeneIds(gpaAst)) {
            if (!gpIds.has(gid) && !gpIds.has(`G_${gid}`)) {
              warnings.push(`fbc: Reacción '${rxnId}' referencia geneProduct '${gid}' no declarado`);
            }
          }
        }
      }
    }

    // 7. Validate qual package
    if (result.qual) {
      const qual = result.qual;
      info.push(`qual package: ${qual.qualitativeSpecies.length} qualitative species, ${qual.transitions.length} transitions`);

      const qsIds = new Set(qual.qualitativeSpecies.map(qs => qs.id));
      for (const tr of qual.transitions) {
        for (const inp of tr.inputs) {
          if (!qsIds.has(inp.qualitativeSpecies)) {
            errors.push(`qual: Transición '${tr.id}' input '${inp.qualitativeSpecies}' no es qualitativeSpecies`);
          }
        }
        for (const out of tr.outputs) {
          if (!qsIds.has(out.qualitativeSpecies)) {
            errors.push(`qual: Transición '${tr.id}' output '${out.qualitativeSpecies}' no es qualitativeSpecies`);
          }
        }
        if (tr.functionTerms.length === 0 && !tr.defaultTerm) {
          warnings.push(`qual: Transición '${tr.id}' no tiene function terms`);
        }
      }
    }

    // 8. Duplicate ID checks
    const allIds = new Set();
    const checkDup = (id, context) => {
      if (allIds.has(id)) errors.push(`ID duplicado '${id}' en ${context}`);
      allIds.add(id);
    };
    model.compartments.forEach(c => checkDup(c.id, 'compartments'));
    model.species.forEach(s => checkDup(s.id, 'species'));
    model.parameters.forEach(p => checkDup(p.id, 'parameters'));
    model.reactions.forEach(r => checkDup(r.id, 'reactions'));

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      info,
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §12 — UNIFIED IMPORT (parse any SBML L2/L3 + extensions)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * One-stop import: detects type and returns relevant structures.
   * @param {string} xmlString
   * @returns {{ success, type: 'core'|'fbc'|'qual'|'hybrid', model, fbc, qual, biggModel, boolNetwork, error }}
   */
  function importSBML(xmlString) {
    const result = readSBML(xmlString);
    if (!result.success) return { success: false, error: result.error };

    const output = {
      success: true,
      level: result.level,
      version: result.version,
      model: result.model,
      fbc: result.fbc,
      qual: result.qual,
      biggModel: null,
      boolNetwork: null,
      type: 'core',
    };

    // Auto-detect type
    if (result.fbc && result.qual) {
      output.type = 'hybrid';
    } else if (result.fbc) {
      output.type = 'fbc';
    } else if (result.qual) {
      output.type = 'qual';
    }

    // Convert fbc → BiGG model
    if (result.fbc) {
      output.biggModel = sbmlFbcToBiGG(result.model, result.fbc);
    }

    // Convert qual → Boolean network
    if (result.qual) {
      output.boolNetwork = qualToBooleanNetwork(result.qual);
    }

    return output;
  }

  /**
   * Export internal state → SBML XML.
   * Automatically detects what engines are loaded and what to export.
   * @param {string} mode - 'core', 'fbc', 'qual', 'auto'
   * @param {Object} [customOpts] - Override options
   * @returns {string} SBML XML
   */
  function exportSBML(mode = 'auto', customOpts = {}) {
    if (mode === 'fbc' || (mode === 'auto' && window.FBAEngine)) {
      // Export FBA model
      const FBA = window.FBAEngine;
      if (FBA) {
        const models = FBA.getLoadedModels ? FBA.getLoadedModels() : {};
        const modelKeys = Object.keys(models);
        const modelId = customOpts.modelId || modelKeys[0];
        const model = modelId ? models[modelId] : FBA.getEcoliCoreModel();
        if (model) {
          return biggToSBML(model, customOpts);
        }
      }
      // Fallback to E. coli core
      if (FBA && FBA.getEcoliCoreModel) {
        return biggToSBML(FBA.getEcoliCoreModel(), customOpts);
      }
    }

    if (mode === 'qual' && customOpts.booleanNetwork) {
      return exportBooleanNetwork(customOpts.booleanNetwork);
    }

    if (mode === 'core' || mode === 'auto') {
      const SA = window.SimAdvanced;
      if (SA && SA.currentModel) {
        return writeCoreSBML(SA.currentModel, customOpts);
      }
    }

    throw new Error('No model available for export');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §13 — UI PANEL
  // ═══════════════════════════════════════════════════════════════════════════

  let _panelEl = null;
  let _currentResult = null;

  function renderPanel(container) {
    if (!container) return;
    _panelEl = container;
    _injectCSS();

    container.innerHTML = `
      <div class="sbmlio-root">
        <!-- Header + toolbar -->
        <div class="sbmlio-toolbar">
          <span class="sbmlio-title">📄 SBML I/O — Formato Central L3v2</span>
          <div class="sbmlio-actions">
            <button class="sbmlio-btn sbmlio-btn-import" title="Importar SBML">⬆ Importar</button>
            <button class="sbmlio-btn sbmlio-btn-export" title="Exportar SBML Core">⬇ Core</button>
            <button class="sbmlio-btn sbmlio-btn-fbc" title="Exportar SBML + fbc">⬇ fbc</button>
            <button class="sbmlio-btn sbmlio-btn-qual" title="Exportar SBML + qual">⬇ qual</button>
            <button class="sbmlio-btn sbmlio-btn-validate" title="Validar SBML">✓ Validar</button>
          </div>
        </div>

        <!-- Info bar -->
        <div class="sbmlio-info" id="sbmlioInfo">
          <span class="sbmlio-info-badge">SBML L3v2</span>
          <span class="sbmlio-info-badge sbmlio-badge-fbc">fbc v2</span>
          <span class="sbmlio-info-badge sbmlio-badge-qual">qual v1</span>
          <span class="sbmlio-info-status" id="sbmlioStatus">Listo</span>
        </div>

        <!-- Tabs -->
        <div class="sbmlio-tabs">
          <button class="sbmlio-tab active" data-tab="preview">📖 Preview XML</button>
          <button class="sbmlio-tab" data-tab="summary">📊 Resumen</button>
          <button class="sbmlio-tab" data-tab="validation">✓ Validación</button>
          <button class="sbmlio-tab" data-tab="boolean">🔁 Boolean Net</button>
          <button class="sbmlio-tab" data-tab="convert">🔄 Convertir</button>
        </div>

        <!-- Tab content -->
        <div class="sbmlio-tab-content" id="sbmlioContent">
          <!-- Preview -->
          <div class="sbmlio-pane active" data-pane="preview">
            <pre class="sbmlio-xml" id="sbmlioXmlPreview">&lt;!-- Importe o exporte un modelo SBML --&gt;</pre>
          </div>

          <!-- Summary -->
          <div class="sbmlio-pane" data-pane="summary">
            <div id="sbmlioSummary" class="sbmlio-summary">
              <p class="sbmlio-placeholder">Sin modelo cargado</p>
            </div>
          </div>

          <!-- Validation -->
          <div class="sbmlio-pane" data-pane="validation">
            <div id="sbmlioValidation" class="sbmlio-validation">
              <p class="sbmlio-placeholder">Pulse "Validar" para verificar un archivo SBML</p>
            </div>
          </div>

          <!-- Boolean network -->
          <div class="sbmlio-pane" data-pane="boolean">
            <div class="sbmlio-bool-header">
              <span>Red Booleana (SBML qual)</span>
              <button class="sbmlio-btn sbmlio-btn-sm" id="sbmlioBoolSim">▶ Simular</button>
              <button class="sbmlio-btn sbmlio-btn-sm" id="sbmlioBoolExport">⬇ Exportar SBML</button>
            </div>
            <div class="sbmlio-bool-editor">
              <textarea id="sbmlioBoolDef" class="sbmlio-textarea" rows="8" placeholder="# Definir red booleana (BoolNet)
# Formato: target, expression
# Ejemplo:
GeneA, GeneB AND NOT GeneC
GeneB, GeneA OR GeneD
GeneC, NOT GeneA
GeneD, GeneB AND GeneC"></textarea>
            </div>
            <div id="sbmlioBoolResult" class="sbmlio-bool-result"></div>
          </div>

          <!-- Convert -->
          <div class="sbmlio-pane" data-pane="convert">
            <div class="sbmlio-convert-grid">
              <div class="sbmlio-convert-card">
                <h4>FBA → SBML fbc</h4>
                <p>Exportar modelo FBA actual (E. coli core / cargado) a SBML Level 3 con paquete fbc v2</p>
                <button class="sbmlio-btn" id="sbmlioFbaToSbml">Convertir FBA → SBML</button>
              </div>
              <div class="sbmlio-convert-card">
                <h4>SBML fbc → FBA</h4>
                <p>Importar SBML con paquete fbc y cargar en FBAEngine para análisis</p>
                <button class="sbmlio-btn" id="sbmlioSbmlToFba">Importar SBML fbc</button>
              </div>
              <div class="sbmlio-convert-card">
                <h4>SimAdvanced → SBML</h4>
                <p>Exportar modelo ODE actual (cargado en SimAdvanced) a SBML L3v2 core</p>
                <button class="sbmlio-btn" id="sbmlioSaToSbml">Exportar ODE → SBML</button>
              </div>
              <div class="sbmlio-convert-card">
                <h4>SBML → SimAdvanced</h4>
                <p>Importar SBML core y compilar para simulación ODE / eventos</p>
                <button class="sbmlio-btn" id="sbmlioSbmlToSa">Importar SBML → ODE</button>
              </div>
              <div class="sbmlio-convert-card">
                <h4>BoolNet → SBML qual</h4>
                <p>Definir red booleana en pestaña "Boolean Net" y exportar como SBML L3 + qual</p>
                <button class="sbmlio-btn" id="sbmlioBoolToSbml">Convertir Bool → SBML</button>
              </div>
              <div class="sbmlio-convert-card">
                <h4>SBML qual → BoolNet</h4>
                <p>Importar SBML con paquete qual y extraer red booleana</p>
                <button class="sbmlio-btn" id="sbmlioSbmlToBool">Importar SBML qual</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Hidden file input -->
        <input type="file" id="sbmlioFileInput" accept=".xml,.sbml" style="display:none">
      </div>
    `;

    _bindEvents(container);
  }

  function _bindEvents(container) {
    const $ = s => container.querySelector(s);
    const $$ = s => container.querySelectorAll(s);

    // Tabs
    for (const tab of $$('.sbmlio-tab')) {
      tab.addEventListener('click', () => {
        $$('.sbmlio-tab').forEach(t => t.classList.remove('active'));
        $$('.sbmlio-pane').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        const pane = container.querySelector(`[data-pane="${tab.dataset.tab}"]`);
        if (pane) pane.classList.add('active');
      });
    }

    // Import
    $('.sbmlio-btn-import').addEventListener('click', () => {
      $('#sbmlioFileInput').click();
    });

    $('#sbmlioFileInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const xml = ev.target.result;
        _handleImport(xml, container);
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Export core
    $('.sbmlio-btn-export').addEventListener('click', () => {
      try {
        const xml = exportSBML('core');
        _showPreview(xml, container);
        _downloadXML(xml, 'model_core.sbml.xml');
        _setStatus('Exportado SBML core ✓', container);
      } catch (err) {
        _setStatus(`Error: ${err.message}`, container, true);
      }
    });

    // Export fbc
    $('.sbmlio-btn-fbc').addEventListener('click', () => {
      try {
        const xml = exportSBML('fbc');
        _showPreview(xml, container);
        _downloadXML(xml, 'model_fbc.sbml.xml');
        _setStatus('Exportado SBML + fbc ✓', container);
      } catch (err) {
        _setStatus(`Error: ${err.message}`, container, true);
      }
    });

    // Export qual
    $('.sbmlio-btn-qual').addEventListener('click', () => {
      const bn = _parseBoolNetDef(container);
      if (!bn) {
        _setStatus('Defina la red booleana en la pestaña "Boolean Net"', container, true);
        return;
      }
      try {
        const xml = exportBooleanNetwork(bn);
        _showPreview(xml, container);
        _downloadXML(xml, 'model_qual.sbml.xml');
        _setStatus('Exportado SBML + qual ✓', container);
      } catch (err) {
        _setStatus(`Error: ${err.message}`, container, true);
      }
    });

    // Validate
    $('.sbmlio-btn-validate').addEventListener('click', () => {
      const previewEl = $('#sbmlioXmlPreview');
      const xml = previewEl ? previewEl.textContent : '';
      if (!xml || xml.includes('Importe o exporte')) {
        _setStatus('Primero importe o exporte un modelo', container, true);
        return;
      }
      const report = validateSBML(xml);
      _showValidation(report, container);
      // Switch to validation tab
      $$('.sbmlio-tab').forEach(t => t.classList.remove('active'));
      $$('.sbmlio-pane').forEach(p => p.classList.remove('active'));
      const vTab = container.querySelector('[data-tab="validation"]');
      const vPane = container.querySelector('[data-pane="validation"]');
      if (vTab) vTab.classList.add('active');
      if (vPane) vPane.classList.add('active');
    });

    // Boolean sim
    if ($('#sbmlioBoolSim')) {
      $('#sbmlioBoolSim').addEventListener('click', () => {
        const bn = _parseBoolNetDef(container);
        if (!bn) { _setStatus('Red booleana inválida', container, true); return; }
        const result = simulateBooleanNetwork(bn, 30);
        _showBoolResult(result, bn, container);
      });
    }

    // Boolean export
    if ($('#sbmlioBoolExport')) {
      $('#sbmlioBoolExport').addEventListener('click', () => {
        const bn = _parseBoolNetDef(container);
        if (!bn) { _setStatus('Red booleana inválida', container, true); return; }
        const xml = exportBooleanNetwork(bn);
        _showPreview(xml, container);
        _downloadXML(xml, 'boolean_net_qual.sbml.xml');
        _setStatus('Red booleana exportada como SBML + qual ✓', container);
      });
    }

    // Convert buttons
    if ($('#sbmlioFbaToSbml')) {
      $('#sbmlioFbaToSbml').addEventListener('click', () => {
        try {
          const xml = exportSBML('fbc');
          _showPreview(xml, container);
          _downloadXML(xml, 'fba_model_fbc.sbml.xml');
          _setStatus('FBA → SBML fbc exportado ✓', container);
        } catch (e) { _setStatus(`Error: ${e.message}`, container, true); }
      });
    }

    if ($('#sbmlioSbmlToFba')) {
      $('#sbmlioSbmlToFba').addEventListener('click', () => {
        const input = document.createElement('input');
        input.type = 'file'; input.accept = '.xml,.sbml';
        input.addEventListener('change', (ev) => {
          const file = ev.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (e2) => {
            const xml = e2.target.result;
            const result = importSBML(xml);
            if (result.success && result.biggModel) {
              // Load into FBAEngine
              const FBA = window.FBAEngine;
              if (FBA && FBA.parseModel) {
                _setStatus(`SBML fbc importado: ${result.biggModel.rxnIds.length} rxns, ${result.biggModel.metIds.length} mets ✓`, container);
                _showPreview(xml, container);
                _showSummary(result, container);
              }
            } else {
              _setStatus(`Error importando fbc: ${result.error || 'Sin datos fbc'}`, container, true);
            }
          };
          reader.readAsText(file);
        });
        input.click();
      });
    }

    if ($('#sbmlioSaToSbml')) {
      $('#sbmlioSaToSbml').addEventListener('click', () => {
        try {
          const xml = exportSimAdvancedToSBML();
          _showPreview(xml, container);
          _downloadXML(xml, 'ode_model_core.sbml.xml');
          _setStatus('SimAdvanced → SBML core exportado ✓', container);
        } catch (e) { _setStatus(`Error: ${e.message}`, container, true); }
      });
    }

    if ($('#sbmlioSbmlToSa')) {
      $('#sbmlioSbmlToSa').addEventListener('click', () => {
        const input = document.createElement('input');
        input.type = 'file'; input.accept = '.xml,.sbml';
        input.addEventListener('change', (ev) => {
          const file = ev.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (e2) => {
            const xml = e2.target.result;
            const result = importSBMLToSimAdvanced(xml);
            if (result.success) {
              _showPreview(xml, container);
              _setStatus(`SBML importado en SimAdvanced: ${result.model.species.length} especies, ${result.model.reactions.length} reacciones ✓`, container);
            } else {
              _setStatus(`Error: ${result.error}`, container, true);
            }
          };
          reader.readAsText(file);
        });
        input.click();
      });
    }

    if ($('#sbmlioBoolToSbml')) {
      $('#sbmlioBoolToSbml').addEventListener('click', () => {
        const bn = _parseBoolNetDef(container);
        if (!bn) { _setStatus('Defina la red booleana primero', container, true); return; }
        const xml = exportBooleanNetwork(bn);
        _showPreview(xml, container);
        _downloadXML(xml, 'bool_network_qual.sbml.xml');
        _setStatus('BoolNet → SBML qual exportado ✓', container);
      });
    }

    if ($('#sbmlioSbmlToBool')) {
      $('#sbmlioSbmlToBool').addEventListener('click', () => {
        const input = document.createElement('input');
        input.type = 'file'; input.accept = '.xml,.sbml';
        input.addEventListener('change', (ev) => {
          const file = ev.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (e2) => {
            const xml = e2.target.result;
            const result = importBooleanNetwork(xml);
            if (result.success) {
              _showPreview(xml, container);
              // Fill the boolean def textarea
              const ta = container.querySelector('#sbmlioBoolDef');
              if (ta && result.network) {
                ta.value = result.network.rules.map(r => `${r.target}, ${r.expression}`).join('\n');
              }
              _setStatus(`SBML qual importado: ${result.network.nodes.length} nodos, ${result.network.rules.length} reglas ✓`, container);
            } else {
              _setStatus(`Error: ${result.error}`, container, true);
            }
          };
          reader.readAsText(file);
        });
        input.click();
      });
    }
  }

  // ── UI Helpers ──

  function _handleImport(xml, container) {
    const result = importSBML(xml);
    _currentResult = result;

    if (!result.success) {
      _setStatus(`Error importando: ${result.error}`, container, true);
      return;
    }

    _showPreview(xml, container);
    _showSummary(result, container);

    // Auto-validate
    const report = validateSBML(xml);
    _showValidation(report, container);

    const typeMap = { core: 'SBML core', fbc: 'SBML + fbc', qual: 'SBML + qual', hybrid: 'SBML + fbc + qual' };
    _setStatus(`Importado ${typeMap[result.type] || 'SBML'}: ${result.model.species.length} spp, ${result.model.reactions.length} rxns ✓`, container);

    // If it has bool network, fill textarea
    if (result.boolNetwork && result.boolNetwork.rules.length > 0) {
      const ta = container.querySelector('#sbmlioBoolDef');
      if (ta) ta.value = result.boolNetwork.rules.map(r => `${r.target}, ${r.expression}`).join('\n');
    }
  }

  function _showPreview(xml, container) {
    const el = container.querySelector('#sbmlioXmlPreview');
    if (el) el.textContent = xml;
  }

  function _showSummary(result, container) {
    const el = container.querySelector('#sbmlioSummary');
    if (!el) return;

    const m = result.model;
    let html = `
      <table class="sbmlio-table">
        <tr><th colspan="2">📋 Modelo: ${_esc(m.id)} ${m.name ? `(${_esc(m.name)})` : ''}</th></tr>
        <tr><td>SBML Level</td><td>${result.level || m.level || 3}</td></tr>
        <tr><td>Compartimentos</td><td>${m.compartments.length}</td></tr>
        <tr><td>Especies</td><td>${m.species.length}</td></tr>
        <tr><td>Parámetros globales</td><td>${m.parameters.length}</td></tr>
        <tr><td>Reacciones</td><td>${m.reactions.length}</td></tr>
        <tr><td>Reglas</td><td>${m.rules.length}</td></tr>
        <tr><td>Eventos</td><td>${m.events.length}</td></tr>
        <tr><td>Defined functions</td><td>${m.functionDefs.length}</td></tr>
        <tr><td>Initial assignments</td><td>${m.initialAssignments.length}</td></tr>
    `;

    if (result.fbc) {
      const fbc = result.fbc;
      html += `
        <tr><th colspan="2">🧬 Paquete fbc v2</th></tr>
        <tr><td>Gene products</td><td>${fbc.geneProducts.length}</td></tr>
        <tr><td>Objectives</td><td>${fbc.objectives.length}</td></tr>
        <tr><td>Active objective</td><td>${_esc(fbc.activeObjective)}</td></tr>
        <tr><td>Reactions with bounds</td><td>${Object.keys(fbc._reactionBounds).length}</td></tr>
        <tr><td>Reactions with GPR</td><td>${Object.keys(fbc._geneAssociations).length}</td></tr>
        <tr><td>Strict</td><td>${fbc.strict ? 'Sí' : 'No'}</td></tr>
      `;
    }

    if (result.qual) {
      const qual = result.qual;
      html += `
        <tr><th colspan="2">🔁 Paquete qual v1</th></tr>
        <tr><td>Qualitative species</td><td>${qual.qualitativeSpecies.length}</td></tr>
        <tr><td>Transitions</td><td>${qual.transitions.length}</td></tr>
      `;
    }

    if (result.biggModel) {
      const bg = result.biggModel;
      html += `
        <tr><th colspan="2">📊 Modelo FBA (BiGG)</th></tr>
        <tr><td>Metabolitos</td><td>${bg.m}</td></tr>
        <tr><td>Reacciones</td><td>${bg.n}</td></tr>
        <tr><td>Genes</td><td>${bg.genes.length}</td></tr>
        <tr><td>Reacción biomasa</td><td>${_esc(bg.biomassRxn)}</td></tr>
        <tr><td>Reacciones de intercambio</td><td>${bg.exchangeRxns.length}</td></tr>
      `;
    }

    html += '</table>';

    // Species list (compact)
    if (m.species.length > 0 && m.species.length <= 200) {
      html += '<details class="sbmlio-details"><summary>Lista de especies (' + m.species.length + ')</summary><ul class="sbmlio-list">';
      for (const sp of m.species) {
        html += `<li><code>${_esc(sp.id)}</code> ${sp.name !== sp.id ? '— ' + _esc(sp.name) : ''} [${_esc(sp.compartment)}]</li>`;
      }
      html += '</ul></details>';
    }

    // Reactions list
    if (m.reactions.length > 0 && m.reactions.length <= 200) {
      html += '<details class="sbmlio-details"><summary>Lista de reacciones (' + m.reactions.length + ')</summary><ul class="sbmlio-list">';
      for (const rxn of m.reactions) {
        const reacts = rxn.reactants.map(r => `${r.stoichiometry > 1 ? r.stoichiometry + ' ' : ''}${r.species}`).join(' + ');
        const prods = rxn.products.map(p => `${p.stoichiometry > 1 ? p.stoichiometry + ' ' : ''}${p.species}`).join(' + ');
        const arrow = rxn.reversible ? '⇌' : '→';
        html += `<li><code>${_esc(rxn.id)}</code>: ${_esc(reacts)} ${arrow} ${_esc(prods)}</li>`;
      }
      html += '</ul></details>';
    }

    el.innerHTML = html;
  }

  function _showValidation(report, container) {
    const el = container.querySelector('#sbmlioValidation');
    if (!el) return;

    let html = '';
    const total = report.errors.length + report.warnings.length;

    if (report.valid) {
      html += '<div class="sbmlio-val-ok">✅ Documento SBML válido</div>';
    } else {
      html += `<div class="sbmlio-val-error">❌ Documento SBML inválido (${report.errors.length} errores)</div>`;
    }

    for (const info of report.info) {
      html += `<div class="sbmlio-val-info">ℹ ${_esc(info)}</div>`;
    }
    for (const err of report.errors) {
      html += `<div class="sbmlio-val-err">❌ ${_esc(err)}</div>`;
    }
    for (const warn of report.warnings) {
      html += `<div class="sbmlio-val-warn">⚠ ${_esc(warn)}</div>`;
    }

    if (total === 0 && report.info.length === 0) {
      html += '<div class="sbmlio-val-info">Sin comentarios adicionales</div>';
    }

    el.innerHTML = html;
  }

  function _showBoolResult(result, bn, container) {
    const el = container.querySelector('#sbmlioBoolResult');
    if (!el) return;

    let html = `<div class="sbmlio-bool-info">`;
    html += `<strong>${result.steadyState ? '🔄 Estado estacionario' : '📈 Simulación completa'}</strong>`;
    if (result.steadyState) html += ` — Período: ${result.period} pasos`;
    html += `<br>Pasos simulados: ${result.trajectory.length - 1}`;
    html += `</div>`;

    // Trajectory table
    const nodeIds = bn.nodes.map(n => n.id);
    html += '<div class="sbmlio-bool-trajectory"><table class="sbmlio-table sbmlio-bool-table"><tr><th>t</th>';
    for (const nid of nodeIds) html += `<th>${_esc(nid)}</th>`;
    html += '</tr>';

    const maxRows = Math.min(result.trajectory.length, 35);
    for (let t = 0; t < maxRows; t++) {
      const state = result.trajectory[t];
      html += `<tr><td>${t}</td>`;
      for (const nid of nodeIds) {
        const v = state[nid] || 0;
        html += `<td class="${v ? 'sbmlio-bool-on' : 'sbmlio-bool-off'}">${v}</td>`;
      }
      html += '</tr>';
    }
    if (result.trajectory.length > maxRows) {
      html += `<tr><td colspan="${nodeIds.length + 1}">... (${result.trajectory.length - maxRows} más)</td></tr>`;
    }
    html += '</table></div>';

    el.innerHTML = html;
  }

  function _parseBoolNetDef(container) {
    const ta = container.querySelector('#sbmlioBoolDef');
    if (!ta || !ta.value.trim()) return null;

    const lines = ta.value.trim().split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
    if (lines.length === 0) return null;

    const nodes = [];
    const rules = [];
    const nodeSet = new Set();

    for (const line of lines) {
      const parts = line.split(',');
      if (parts.length < 2) continue;
      const target = parts[0].trim();
      const expression = parts.slice(1).join(',').trim();
      if (!target || !expression) continue;

      if (!nodeSet.has(target)) {
        nodeSet.add(target);
        nodes.push({ id: target, name: target, initialLevel: 0, maxLevel: 1 });
      }

      // Extract referenced nodes
      const refs = expression.match(/[A-Za-z_]\w*/g) || [];
      for (const ref of refs) {
        if (!['AND', 'OR', 'NOT', 'XOR', 'TRUE', 'FALSE'].includes(ref.toUpperCase()) && !nodeSet.has(ref)) {
          nodeSet.add(ref);
          nodes.push({ id: ref, name: ref, initialLevel: 0, maxLevel: 1 });
        }
      }

      rules.push({ target, expression, inputs: refs.filter(r => !['AND', 'OR', 'NOT', 'XOR', 'TRUE', 'FALSE'].includes(r.toUpperCase())).map(r => ({ species: r, sign: 'positive' })) });
    }

    return { id: 'boolean_net', name: 'Boolean Network', nodes, rules };
  }

  function _setStatus(msg, container, isError = false) {
    const el = container.querySelector('#sbmlioStatus');
    if (el) {
      el.textContent = msg;
      el.className = 'sbmlio-info-status' + (isError ? ' sbmlio-status-error' : '');
    }
  }

  function _downloadXML(xml, filename) {
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §14 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  let _cssInjected = false;
  function _injectCSS() {
    if (_cssInjected) return;
    _cssInjected = true;
    const style = document.createElement('style');
    style.textContent = `
/* ── SBML I/O Engine Styles ── */
.sbmlio-root {
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  font-size: 12px;
  color: #ccc;
  background: #1e1e1e;
}
.sbmlio-toolbar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 6px 10px; background: #252526; border-bottom: 1px solid #333;
}
.sbmlio-title {
  font-weight: 600; color: #4fc3f7; font-size: 13px;
}
.sbmlio-actions { display: flex; gap: 4px; }
.sbmlio-btn {
  padding: 3px 10px; border: 1px solid #555; border-radius: 3px;
  background: #2d2d30; color: #ccc; font-size: 11px; cursor: pointer;
  transition: background .15s;
}
.sbmlio-btn:hover { background: #3e3e42; border-color: #4fc3f7; color: #fff; }
.sbmlio-btn-sm { padding: 2px 8px; font-size: 10px; }
.sbmlio-info {
  display: flex; align-items: center; gap: 8px;
  padding: 4px 10px; background: #1a1a2e; border-bottom: 1px solid #333;
}
.sbmlio-info-badge {
  padding: 1px 8px; border-radius: 9px; font-size: 10px; font-weight: 600;
  background: #0d47a1; color: #90caf9;
}
.sbmlio-badge-fbc { background: #1b5e20; color: #a5d6a7; }
.sbmlio-badge-qual { background: #4a148c; color: #ce93d8; }
.sbmlio-info-status { margin-left: auto; font-size: 11px; color: #81c784; }
.sbmlio-status-error { color: #ef5350; }
.sbmlio-tabs {
  display: flex; gap: 0; background: #252526; border-bottom: 1px solid #333;
}
.sbmlio-tab {
  padding: 5px 14px; border: none; background: transparent; color: #888;
  font-size: 11px; cursor: pointer; border-bottom: 2px solid transparent;
  transition: all .15s;
}
.sbmlio-tab:hover { color: #ccc; background: #2a2a2e; }
.sbmlio-tab.active { color: #4fc3f7; border-bottom-color: #4fc3f7; }
.sbmlio-tab-content { position: relative; }
.sbmlio-pane { display: none; padding: 8px; }
.sbmlio-pane.active { display: block; }
.sbmlio-xml {
  background: #1a1a2e; border: 1px solid #333; border-radius: 4px;
  padding: 10px; font-family: 'Cascadia Code', 'Fira Code', 'Consolas', monospace;
  font-size: 11px; color: #e0e0e0; max-height: 420px; overflow: auto;
  white-space: pre; tab-size: 2; line-height: 1.5;
  user-select: text;
}
.sbmlio-placeholder { color: #666; text-align: center; padding: 40px 0; }
.sbmlio-table {
  width: 100%; border-collapse: collapse;
}
.sbmlio-table th, .sbmlio-table td {
  padding: 4px 8px; border: 1px solid #333; text-align: left; font-size: 11px;
}
.sbmlio-table th { background: #252526; color: #4fc3f7; font-weight: 600; }
.sbmlio-details { margin: 6px 0; }
.sbmlio-details summary {
  cursor: pointer; color: #81c784; font-size: 11px; font-weight: 500;
  padding: 4px 0;
}
.sbmlio-list { padding-left: 20px; max-height: 200px; overflow: auto; }
.sbmlio-list li { font-size: 11px; margin: 2px 0; color: #aaa; }
.sbmlio-list code { color: #4fc3f7; font-size: 11px; }
.sbmlio-val-ok { padding: 8px; background: #1b5e20; color: #a5d6a7; border-radius: 4px; margin: 4px 0; }
.sbmlio-val-error { padding: 8px; background: #b71c1c; color: #ef9a9a; border-radius: 4px; margin: 4px 0; }
.sbmlio-val-info { padding: 4px 8px; color: #90caf9; font-size: 11px; margin: 2px 0; }
.sbmlio-val-err { padding: 4px 8px; color: #ef5350; font-size: 11px; margin: 2px 0; background: #2c1010; border-radius: 3px; }
.sbmlio-val-warn { padding: 4px 8px; color: #ffb74d; font-size: 11px; margin: 2px 0; background: #2c2010; border-radius: 3px; }
.sbmlio-convert-grid {
  display: grid; grid-template-columns: 1fr 1fr; gap: 10px;
}
.sbmlio-convert-card {
  background: #252526; border: 1px solid #333; border-radius: 6px; padding: 12px;
}
.sbmlio-convert-card h4 { margin: 0 0 6px; color: #4fc3f7; font-size: 12px; }
.sbmlio-convert-card p { margin: 0 0 8px; color: #888; font-size: 10.5px; line-height: 1.4; }
.sbmlio-textarea {
  width: 100%; background: #1a1a2e; border: 1px solid #333; border-radius: 4px;
  color: #e0e0e0; font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 11px;
  padding: 8px; resize: vertical; box-sizing: border-box;
}
.sbmlio-bool-header {
  display: flex; align-items: center; gap: 8px; margin-bottom: 6px;
  font-size: 12px; font-weight: 600; color: #ce93d8;
}
.sbmlio-bool-editor { margin-bottom: 8px; }
.sbmlio-bool-result { margin-top: 6px; }
.sbmlio-bool-info { padding: 6px 10px; background: #1a1a2e; border-radius: 4px; margin-bottom: 6px; color: #ce93d8; }
.sbmlio-bool-trajectory { max-height: 280px; overflow: auto; }
.sbmlio-bool-table td, .sbmlio-bool-table th { text-align: center; padding: 2px 6px; }
.sbmlio-bool-on  { background: #1b5e20; color: #a5d6a7; font-weight: 700; }
.sbmlio-bool-off { background: #37474f; color: #90a4ae; }
.sbmlio-summary { max-height: 400px; overflow: auto; }
.sbmlio-validation { max-height: 350px; overflow: auto; }
`;
    document.head.appendChild(style);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §15 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Core read/write
    readSBML,
    writeCoreSBML,
    importSBML,
    exportSBML,
    validateSBML,

    // MathML
    serializeMathML,
    parseMathMLElement,

    // fbc
    biggToSBML,
    sbmlFbcToBiGG,
    parseGPRString,
    gprAstToString,
    collectGeneIds,

    // qual (Boolean)
    booleanNetworkToQual,
    qualToBooleanNetwork,
    exportBooleanNetwork,
    importBooleanNetwork,
    simulateBooleanNetwork,

    // Bridges
    exportSimAdvancedToSBML,
    importSBMLToSimAdvanced,

    // UI
    renderPanel,

    // Namespaces (for external use)
    NS,
  };
})();
