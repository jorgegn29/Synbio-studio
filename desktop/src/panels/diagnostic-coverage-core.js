/* Diagnostic coverage.
   Silence in the diagnostics engine is not a pass. This module inventories
   each existing source and says whether it ran, stayed quiet because a
   field was never declared, does not apply to the declared host, or had
   nothing it could score. It does not re-run those rules, does not rewrite
   a sequence, and does not write synbio.lock. It is not a lab validation. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DiagnosticCoverageCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const INDEX_MIN = 0.8;
  const EXECUTED = 'EJECUTADA';
  const MISSING = 'SILENCIADA POR FALTA DE DECLARACIÓN';
  const NOT_HOST = 'NO APLICABLE AL HUÉSPED';
  const NO_DATA = 'SIN DATO EVALUABLE';
  const HIGH = 3;
  const MED = 2;
  const LOW = 1;

  const FALLBACK_ORGANISM_CLASS = {
    E_coli: 'gram_neg',
    'E. coli': 'gram_neg',
    P_putida: 'gram_neg',
    V_natriegens: 'gram_neg',
    S_typhimurium: 'gram_neg',
    B_subtilis: 'gram_pos',
    C_glutamicum: 'gram_pos',
    L_lactis: 'gram_pos',
    S_cerevisiae: 'yeast',
    P_pastoris: 'yeast',
    CHO: 'mammalian',
    HEK293: 'mammalian',
    A_thaliana: 'plant',
    N_benthamiana: 'plant',
  };

  const ENZYME_NAMES = ['EcoRI', 'EcoRV', 'BamHI', 'HindIII', 'XbaI', 'XhoI', 'SpeI', 'PstI', 'NdeI', 'NcoI', 'NotI', 'SalI', 'SacI', 'KpnI', 'BglII', 'BclI', 'MboI', 'DpnI', 'EcoRII', 'PspGI', 'ClaI', 'BsaI', 'BsmBI', 'BbsI', 'AarI'];
  const INDUCIBLE = /^(pLac|lacUV5|pTac|pTrc|tac|trc|pT7|T7lac|pBAD|pBad|PBAD|pTet|pGAL\d*|GAL\d*|BBa_R0010|BBa_R0040)$/i;

  function visibleSource(text) {
    const src = String(text || '');
    let out = '';
    let i = 0;
    let quote = null;
    while (i < src.length) {
      const ch = src[i];
      const next = src[i + 1];
      if (quote) {
        out += ch;
        if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '/') {
        while (i < src.length && src[i] !== '\n') {
          out += ' ';
          i += 1;
        }
        continue;
      }
      if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
          out += src[i] === '\n' ? '\n' : ' ';
          i += 1;
        }
        if (i < src.length) {
          out += '  ';
          i += 2;
        }
        continue;
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  function organismTable(options) {
    if (options && options.organismClass) return options.organismClass;
    const globalEngine = typeof globalThis !== 'undefined' ? globalThis.BioDiagnostics : null;
    if (globalEngine && globalEngine.ORGANISM_CLASS) return globalEngine.ORGANISM_CLASS;
    try {
      const engine = require('./bio-diagnostics-engine');
      if (engine && engine.ORGANISM_CLASS) return engine.ORGANISM_CLASS;
    } catch (_) { /* classic browser script, or the engine is still loading */ }
    return FALLBACK_ORGANISM_CLASS;
  }

  function promoterTable(options) {
    if (options && options.promoterCompat) return options.promoterCompat;
    const globalEngine = typeof globalThis !== 'undefined' ? globalThis.BioDiagnostics : null;
    if (globalEngine && globalEngine.PROMOTER_COMPAT) return globalEngine.PROMOTER_COMPAT;
    try {
      const engine = require('./bio-diagnostics-engine');
      if (engine && engine.PROMOTER_COMPAT) return engine.PROMOTER_COMPAT;
    } catch (_) { /* classic browser script */ }
    return {};
  }

  function hostProfileFn() {
    if (typeof HostCircuitCore !== 'undefined' && HostCircuitCore.profile) return HostCircuitCore.profile;
    if (typeof globalThis !== 'undefined' && globalThis.HostCircuitCore && globalThis.HostCircuitCore.profile) {
      return globalThis.HostCircuitCore.profile;
    }
    try {
      const mod = require('./host-circuit-core');
      if (mod && mod.profile) return mod.profile;
    } catch (_) { /* classic browser script */ }
    return null;
  }

  function foldToken(token) {
    return String(token || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function isEcoliToken(token, profile) {
    if (profile && profile.ecoli) return true;
    const folded = foldToken(token).toLowerCase().replace(/[._]+/g, ' ');
    return /e\s*\.?\s*coli/.test(folded) || folded.includes('escherichia');
  }

  function classOf(token, table) {
    const raw = String(token || '').trim();
    if (!raw) return null;
    if (table[raw]) return table[raw];
    const key = raw.replace(/[." ]/g, '_');
    return table[key] || null;
  }

  function hostKind(token, table, profileFn) {
    const raw = String(token || '').trim();
    let profile = null;
    if (profileFn) {
      try { profile = profileFn({ name: raw, category: '' }); } catch (_) { profile = null; }
    }
    const cls = classOf(raw, table);
    const family = profile && profile.family;
    if (cls === 'yeast' || family === 'yeast') return 'yeast';
    if (cls === 'mammalian' || family === 'mammalian') return 'mammalian';
    if (cls === 'plant' || family === 'plant') return 'plant';
    if (isEcoliToken(raw, profile)) return 'ecoli';
    if (cls === 'gram_neg' || cls === 'gram_pos' || family === 'bacteria') return 'bacteria';
    return 'unknown';
  }

  function rbsBodies(text) {
    const re = /^\s*rbs(?:\s+[A-Za-z_][\w]*)?(?:\s*\([^)]*\))?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      for (let i = braceAt; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function crisprBodies(text) {
    const re = /^\s*(?:sgrna|grna|crispr)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      for (let i = braceAt; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function fusionBodies(text) {
    const re = /^\s*fusion(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      for (let i = braceAt; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function pcrBodies(text) {
    const re = /^\s*(?:pcr|primers)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      for (let i = braceAt; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function synthBodies(text) {
    const re = /^\s*(?:synthesis|gblock|gene_synthesis)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      for (let i = braceAt; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function degenerateBodies(text) {
    const re = /^\s*(?:mutagenesis|saturation|degenerate)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      for (let i = braceAt; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function synthCatalog(text) {
    const map = new Map();
    const named = /^\s*sequence\s+([A-Za-z_][\w]*)\s*=\s*(["'])([^"']*)\2/gim;
    let match;
    const src = String(text || '');
    while ((match = named.exec(src))) map.set(match[1], match[3]);
    return map;
  }

  function synthLookup(token, catalog) {
    if (!catalog || !token) return null;
    if (catalog.has(token)) return catalog.get(token);
    const folded = String(token).toLowerCase();
    const names = Array.from(catalog.keys());
    for (let i = 0; i < names.length; i += 1) {
      if (names[i].toLowerCase() === folded) return catalog.get(names[i]);
    }
    return null;
  }

  function synthDeclared(raw, catalog) {
    const token = String(raw || '').trim().replace(/^["']+|["']+$/g, '');
    const named = synthLookup(token, catalog);
    const source = named != null ? named : token;
    return !!String(source || '').replace(/[|+\s,;]+/g, '');
  }

  function synthHasSequence(body, text) {
    const catalog = synthCatalog(text);
    const named = /(?:^|[\n{;])\s*sequence\s+[A-Za-z_][\w]*\s*=\s*(["'])([^"']*)\1/gi;
    let match;
    while ((match = named.exec(body))) {
      if (synthDeclared(match[2], catalog)) return true;
    }
    const re = /(?:^|[\n{;,])\s*(?:sequence|seq|dna|data|fragment|insert)\s*[:=]\s*/gi;
    while ((match = re.exec(body))) {
      const rest = body.slice(match.index + match[0].length);
      const quoted = rest.match(/^(["'])([^"']*)\1/);
      if (quoted) {
        if (synthDeclared(quoted[2], catalog)) return true;
        continue;
      }
      const bare = rest.match(/^[^\s,;}\n]+/);
      if (bare && synthDeclared(bare[0], catalog)) return true;
    }
    return false;
  }

  function homologyBodies(text) {
    const re = /^\s*(?:homology|hdr|knockin|recombineering)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      for (let i = braceAt; i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function homologyArmCore() {
    if (typeof SynBioHomologyArm !== 'undefined' && SynBioHomologyArm.hasDeclaredArm) return SynBioHomologyArm;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioHomologyArm && globalThis.SynBioHomologyArm.hasDeclaredArm) {
      return globalThis.SynBioHomologyArm;
    }
    try {
      const mod = require('./homology-arm-core');
      if (mod && mod.hasDeclaredArm) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const HOMOLOGY_FIELD_KEYS = {
    left: true,
    left_arm: true,
    ha_left: true,
    arm_5: true,
    right: true,
    right_arm: true,
    ha_right: true,
    arm_3: true,
    cargo: true,
    insert: true,
    donor: true,
    host: true,
    organism: true,
    codon_host: true,
    format: true,
    donor_format: true,
    template_type: true,
  };

  const HOMOLOGY_ARM_KEYS = {
    left: true,
    left_arm: true,
    ha_left: true,
    arm_5: true,
    right: true,
    right_arm: true,
    ha_right: true,
    arm_3: true,
  };

  function homologyCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function homologyReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !HOMOLOGY_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') i += 1;
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function homologyDeclared(raw, catalog) {
    const token = homologyCleanToken(raw);
    const named = synthLookup(token, catalog);
    const source = named != null ? named : token;
    return !!String(source || '').replace(/[|+\s,;]+/g, '');
  }

  function homologyHasArm(body, text) {
    const catalog = synthCatalog(text);
    const fields = homologyReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!HOMOLOGY_ARM_KEYS[fields[i].key]) continue;
      if (homologyDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function homologySeqOf(text) {
    const core = homologyArmCore();
    if (core) return core.hasDeclaredArm(text);
    return homologyBodies(text).some((body) => homologyHasArm(body, text));
  }

  function signalBodies(text) {
    const re = /^\s*(?:secretion|signal_peptide|signal|export)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function signalPeptideCore() {
    if (typeof SynBioSignalPeptide !== 'undefined' && SynBioSignalPeptide.hasDeclaredSignal) return SynBioSignalPeptide;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioSignalPeptide && globalThis.SynBioSignalPeptide.hasDeclaredSignal) {
      return globalThis.SynBioSignalPeptide;
    }
    try {
      const mod = require('./signal-peptide-core');
      if (mod && mod.hasDeclaredSignal) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const SIGNAL_FIELD_KEYS = {
    peptide: true,
    signal: true,
    protein: true,
    cargo: true,
    mature: true,
    pathway: true,
    route: true,
    host: true,
    organism: true,
    tag: true,
    n_tag: true,
    tag_pos: true,
    terminus: true,
    folded: true,
    folding: true,
    cofactor: true,
    cofactors: true,
    protease: true,
    protease_site: true,
  };

  const SIGNAL_OPEN_KEYS = {
    peptide: true,
    signal: true,
    protein: true,
    cargo: true,
    mature: true,
  };

  function signalCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function signalReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !SIGNAL_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(SIGNAL_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function signalDeclared(raw, catalog) {
    const token = signalCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|aa|protein)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;]+/g, '');
  }

  function signalHasPeptide(body, text) {
    const catalog = synthCatalog(text);
    const fields = signalReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!SIGNAL_OPEN_KEYS[fields[i].key]) continue;
      if (signalDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function signalSeqOf(text) {
    const core = signalPeptideCore();
    if (core) return core.hasDeclaredSignal(text);
    return signalBodies(text).some((body) => signalHasPeptide(body, text));
  }

  function restrictionDigestCore() {
    if (typeof SynBioRestrictionDigest !== 'undefined' && SynBioRestrictionDigest.hasDeclaredDigest) return SynBioRestrictionDigest;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioRestrictionDigest && globalThis.SynBioRestrictionDigest.hasDeclaredDigest) {
      return globalThis.SynBioRestrictionDigest;
    }
    try {
      const mod = require('./restriction-digest-core');
      if (mod && mod.hasDeclaredDigest) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const DIGEST_FIELD_KEYS = {
    enzymes: true,
    enzyme: true,
    enzyme_5: true,
    enzyme_3: true,
    insert: true,
    fragment: true,
    sequence: true,
    vector: true,
    flanking: true,
    ends: true,
    strain: true,
    host: true,
  };

  const DIGEST_INSERT_KEYS = {
    insert: true,
    fragment: true,
    sequence: true,
  };

  const DIGEST_ENZYME_KEYS = {
    enzymes: true,
    enzyme: true,
    enzyme_5: true,
    enzyme_3: true,
  };

  function digestBodies(text) {
    const re = /^\s*(?:digest|restriction_digest|cloning_digest|restriction)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function digestCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function digestReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !DIGEST_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(DIGEST_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function digestDeclared(raw, catalog) {
    const token = digestCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function digestHasInsert(body, text) {
    const catalog = synthCatalog(text);
    const fields = digestReadFields(body);
    let insert = false;
    let enzyme = false;
    for (let i = 0; i < fields.length; i += 1) {
      if (DIGEST_INSERT_KEYS[fields[i].key] && digestDeclared(fields[i].raw, catalog)) insert = true;
      if (DIGEST_ENZYME_KEYS[fields[i].key] && digestDeclared(fields[i].raw, catalog)) enzyme = true;
    }
    return insert && enzyme;
  }

  function digestSeqOf(text) {
    const core = restrictionDigestCore();
    if (core) return core.hasDeclaredDigest(text);
    return digestBodies(text).some((body) => digestHasInsert(body, text));
  }

  function ivtMrnaCore() {
    if (typeof SynBioIvtMrna !== 'undefined' && SynBioIvtMrna.hasDeclaredMrna) return SynBioIvtMrna;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioIvtMrna && globalThis.SynBioIvtMrna.hasDeclaredMrna) {
      return globalThis.SynBioIvtMrna;
    }
    try {
      const mod = require('./ivt-mrna-core');
      if (mod && mod.hasDeclaredMrna) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const MRNA_FIELD_KEYS = {
    sequence: true,
    transcript: true,
    template: true,
    rna: true,
    dna: true,
    insert: true,
    orf: true,
    cds: true,
    coding: true,
    utr5: true,
    five_utr: true,
    '5utr': true,
    utr_5: true,
    utr3: true,
    three_utr: true,
    '3utr': true,
    utr_3: true,
    promoter: true,
    polymerase: true,
    rnap: true,
    plus1: true,
    plus_1: true,
    tss: true,
    start_nt: true,
    polya: true,
    poly_a: true,
    tail: true,
    polya_len: true,
    polya_length: true,
    linearization: true,
    cut: true,
    enzyme: true,
    runoff: true,
    restriction: true,
    host: true,
    organism: true,
    modified: true,
    uridine: true,
    ntp: true,
    bases: true,
    modification: true,
  };

  const MRNA_OPEN_KEYS = {
    sequence: true,
    transcript: true,
    template: true,
    rna: true,
    dna: true,
    insert: true,
    orf: true,
    cds: true,
    coding: true,
    utr5: true,
    five_utr: true,
    '5utr': true,
    utr_5: true,
    utr3: true,
    three_utr: true,
    '3utr': true,
    utr_3: true,
  };

  function mrnaBodies(text) {
    const re = /^\s*(?:in_vitro_transcription|transcript|mrna|ivt)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function mrnaCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function mrnaReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !MRNA_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(MRNA_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function mrnaDeclared(raw, catalog) {
    const token = mrnaCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna|protein)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function mrnaHasSequence(body, text) {
    const catalog = synthCatalog(text);
    const fields = mrnaReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!MRNA_OPEN_KEYS[fields[i].key]) continue;
      if (mrnaDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function mrnaSeqOf(text) {
    const core = ivtMrnaCore();
    if (core) return core.hasDeclaredMrna(text);
    return mrnaBodies(text).some((body) => mrnaHasSequence(body, text));
  }

  function reporterOpticsCore() {
    if (typeof SynBioReporterOptics !== 'undefined' && SynBioReporterOptics.hasDeclaredOptics) return SynBioReporterOptics;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioReporterOptics && globalThis.SynBioReporterOptics.hasDeclaredOptics) {
      return globalThis.SynBioReporterOptics;
    }
    try {
      const mod = require('./reporter-optics-core');
      if (mod && mod.hasDeclaredOptics) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function opticsSeqOf(text) {
    const core = reporterOpticsCore();
    if (core) return core.hasDeclaredOptics(text);
    return /^\s*(?:fluorescence_panel|optics|panel)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text);
  }

  function disulfideRedoxCore() {
    if (typeof SynBioDisulfideRedox !== 'undefined' && SynBioDisulfideRedox.hasDeclaredDisulfide) return SynBioDisulfideRedox;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioDisulfideRedox && globalThis.SynBioDisulfideRedox.hasDeclaredDisulfide) {
      return globalThis.SynBioDisulfideRedox;
    }
    try {
      const mod = require('./disulfide-redox-core');
      if (mod && mod.hasDeclaredDisulfide) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const SS_FIELD_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, orf: true, insert: true,
    bonds: true, disulfides: true, pairs: true, cys: true,
    host: true, strain: true, organism: true, chassis: true,
    compartment: true, location: true, localization: true,
    pathway: true, secretion: true, route: true,
    environment: true, redox: true, folding: true,
    linker: true,
    cleavage: true, protease: true, site: true, tev: true, thrombin: true,
    isomerase: true, dsbc: true, pdi: true, helpers: true, system: true,
    signal: true, peptide: true, chaperone: true, foldase: true,
  };

  const SS_OPEN_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, orf: true, insert: true,
    bonds: true, disulfides: true, pairs: true, cys: true, linker: true,
  };

  function disulfideBodies(text) {
    const re = /^\s*(?:oxidative_folding|disulfide|cysteine|redox)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function disulfideCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function disulfideReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !SS_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(SS_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function disulfideDeclared(raw, catalog) {
    const token = disulfideCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna|protein|aa)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function disulfideHasContent(body, text) {
    const catalog = synthCatalog(text);
    const fields = disulfideReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!SS_OPEN_KEYS[fields[i].key]) continue;
      if (disulfideDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function disulfideSeqOf(text) {
    const core = disulfideRedoxCore();
    if (core) return core.hasDeclaredDisulfide(text);
    return disulfideBodies(text).some((body) => disulfideHasContent(body, text));
  }

  function nDegronCore() {
    if (typeof SynBioNDegron !== 'undefined' && SynBioNDegron.hasDeclaredNdegron) return SynBioNDegron;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioNDegron && globalThis.SynBioNDegron.hasDeclaredNdegron) {
      return globalThis.SynBioNDegron;
    }
    try {
      const mod = require('./n-degron-core');
      if (mod && mod.hasDeclaredNdegron) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const NDEG_FIELD_KEYS = {
    protease: true, enzyme: true, cutter: true,
    site: true, motif: true, recognition: true,
    cargo: true, protein: true, sequence: true, target: true,
    cds: true, dna: true, orf: true, insert: true,
    tag: true, fusion_tag: true, purification_tag: true,
    p1_prime: true, p1p: true, p1prime: true,
    p2_prime: true, p2p: true,
    host: true, organism: true, strain: true, chassis: true,
    buffer: true, redox: true, additives: true,
    disulfides: true, bonds: true,
    spacer: true, linker: true,
    compatibility: true, note: true, notes: true, compatible: true,
    reductant: true, dtt: true, tcep: true,
  };

  const NDEG_OPEN_KEYS = {
    protease: true, enzyme: true, cutter: true,
    site: true, motif: true, recognition: true,
    cargo: true, protein: true, sequence: true, target: true,
    cds: true, dna: true, orf: true, insert: true,
    tag: true, fusion_tag: true, purification_tag: true,
    p1_prime: true, p1p: true, p1prime: true,
    spacer: true, linker: true,
  };

  function ndegronBodies(text) {
    const re = /^\s*(?:tag_removal|ndegron|cleavage|protease)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function ndegronCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function ndegronReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !NDEG_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(NDEG_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function ndegronDeclared(raw, catalog) {
    const token = ndegronCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna|protein|aa)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function ndegronHasContent(body, text) {
    const catalog = synthCatalog(text);
    const fields = ndegronReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!NDEG_OPEN_KEYS[fields[i].key]) continue;
      if (ndegronDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function ndegronSeqOf(text) {
    const core = nDegronCore();
    if (core) return core.hasDeclaredNdegron(text);
    return ndegronBodies(text).some((body) => ndegronHasContent(body, text));
  }

  function viralPackCore() {
    if (typeof SynBioViralPack !== 'undefined' && SynBioViralPack.hasDeclaredViral) return SynBioViralPack;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioViralPack && globalThis.SynBioViralPack.hasDeclaredViral) {
      return globalThis.SynBioViralPack;
    }
    try {
      const mod = require('./viral-packaging-core');
      if (mod && mod.hasDeclaredViral) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const VIR_FIELD_KEYS = {
    type: true, vector: true, system: true, genome: true, class: true,
    payload_bp: true, insert_bp: true, size_bp: true,
    payload: true, insert: true, size: true,
    sequence: true, cassette: true, genome_seq: true, dna: true,
    insert_seq: true, payload_seq: true,
    backbone_bp: true, backbone_size: true, backbone: true,
    stuffer: true, filler: true,
    elements: true, cis: true, features: true, promoters: true, linkers: true,
    orientation: true, strand: true, direction: true,
    cloning_strain: true, strain: true, host: true,
    cloning_temp: true, temp: true,
    intron: true, introns: true,
    wpre: true,
  };

  const VIR_OPEN_KEYS = {
    type: true, vector: true, system: true, genome: true, class: true,
    payload_bp: true, insert_bp: true, size_bp: true,
    payload: true, insert: true, size: true,
    sequence: true, cassette: true, genome_seq: true, dna: true,
    insert_seq: true, payload_seq: true,
    backbone_bp: true, backbone_size: true, backbone: true,
    stuffer: true, filler: true,
    elements: true, cis: true, features: true, promoters: true, linkers: true,
    cloning_strain: true, strain: true, host: true,
    cloning_temp: true, temp: true,
    intron: true, introns: true,
    wpre: true,
  };

  function viralBodies(text) {
    const re = /^\s*(?:viral_vector|lentivirus|retrovirus|scaav|viral|aav)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function viralCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function viralReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !VIR_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(VIR_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function viralDeclared(raw, catalog) {
    const token = viralCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna|protein|aa)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function viralHasContent(body, text) {
    const catalog = synthCatalog(text);
    const fields = viralReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!VIR_OPEN_KEYS[fields[i].key]) continue;
      if (viralDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function viralSeqOf(text) {
    const core = viralPackCore();
    if (core) return core.hasDeclaredViral(text);
    return viralBodies(text).some((body) => viralHasContent(body, text));
  }

  function cellFreeTxTlCore() {
    if (typeof SynBioCellFreeTxTl !== 'undefined' && SynBioCellFreeTxTl.hasDeclaredTxTl) return SynBioCellFreeTxTl;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioCellFreeTxTl && globalThis.SynBioCellFreeTxTl.hasDeclaredTxTl) {
      return globalThis.SynBioCellFreeTxTl;
    }
    try {
      const mod = require('./cell-free-txtl-core');
      if (mod && mod.hasDeclaredTxTl) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const TXTL_FIELD_KEYS = {
    system: true, extract: true, kit: true, platform: true,
    template: true, topology: true, dna_form: true, form: true,
    sequence: true, dna: true,
    protection: true, protect: true, inhibitor: true,
    gams: true, chi6: true, chi: true,
    flank: true, flank_bp: true,
    promoter: true, promoters: true,
    polymerase: true, rnap: true, t7_rnap: true, supplement: true,
    terminator: true, terminators: true, readthrough: true,
    template_nm: true, dna_nm: true, conc_nm: true, concentration: true,
    genes: true, cassettes: true,
    duration: true, time: true,
    format: true, mode: true, reaction: true,
    temp: true, temperature: true,
    disulfides: true, bonds: true,
    additives: true, redox: true, iam: true, iodoacetamide: true,
    gssg: true, glutathione: true, dsbc: true, disulfide_enhancer: true,
    host: true, strain: true,
  };

  const TXTL_OPEN_KEYS = {
    system: true, extract: true, kit: true, platform: true,
    template: true, topology: true, dna_form: true, form: true,
    sequence: true, dna: true,
    protection: true, protect: true, inhibitor: true,
    gams: true, chi6: true, chi: true,
    flank: true, flank_bp: true,
    promoter: true, promoters: true,
    polymerase: true, rnap: true, t7_rnap: true, supplement: true,
    terminator: true, terminators: true, readthrough: true,
    template_nm: true, dna_nm: true, conc_nm: true, concentration: true,
    genes: true, cassettes: true,
    duration: true, time: true,
    format: true, mode: true, reaction: true,
    temp: true, temperature: true,
    disulfides: true, bonds: true,
    additives: true, redox: true, iam: true, iodoacetamide: true,
    gssg: true, glutathione: true, dsbc: true, disulfide_enhancer: true,
  };

  function txtlBodies(text) {
    const re = /^\s*(?:cell_free|cellfree|tx_tl|txtl)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function txtlCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function txtlReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !TXTL_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(TXTL_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function txtlDeclared(raw, catalog) {
    const token = txtlCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna|protein|aa)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function txtlHasContent(body, text) {
    const catalog = synthCatalog(text);
    const fields = txtlReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!TXTL_OPEN_KEYS[fields[i].key]) continue;
      if (txtlDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function txtlSeqOf(text) {
    const core = cellFreeTxTlCore();
    if (core) return core.hasDeclaredTxTl(text);
    return txtlBodies(text).some((body) => txtlHasContent(body, text));
  }

  function inteinSplicingCore() {
    if (typeof SynBioInteinSplicing !== 'undefined' && SynBioInteinSplicing.hasDeclaredIntein) return SynBioInteinSplicing;
    if (typeof globalThis !== 'undefined' && globalThis.SynBioInteinSplicing && globalThis.SynBioInteinSplicing.hasDeclaredIntein) {
      return globalThis.SynBioInteinSplicing;
    }
    try {
      const mod = require('./intein-splicing-core');
      if (mod && mod.hasDeclaredIntein) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const INT_FIELD_KEYS = {
    intein: true, intein_name: true, name: true, system: true, type: true,
    mode: true, reaction: true, mechanism: true,
    sequence: true, protein: true, intein_seq: true, aa: true,
    cds: true, dna: true, orf: true,
    n_extein: true, n_extein_seq: true, nextein: true,
    c_extein: true, c_extein_seq: true, cextein: true,
    plus1: true, plus_1: true, residue_plus1: true,
    c_extein_residue: true, junction: true,
    minus1: true, minus_1: true, residue_minus1: true, n_extein_residue: true,
    n_intein: true, intein_n: true, intn: true,
    c_intein: true, intein_c: true, intc: true,
    fragment: true, fragments: true, split: true,
    inducer: true, buffer: true, cleavage: true, thiol: true,
    ph: true, temp: true, temperature: true,
    host: true, organism: true, strain: true, chassis: true,
  };

  const INT_OPEN_KEYS = {
    intein: true, intein_name: true, name: true, system: true, type: true,
    mode: true, reaction: true, mechanism: true,
    sequence: true, protein: true, intein_seq: true, aa: true,
    cds: true, dna: true, orf: true,
    n_extein: true, n_extein_seq: true, nextein: true,
    c_extein: true, c_extein_seq: true, cextein: true,
    plus1: true, plus_1: true, residue_plus1: true,
    c_extein_residue: true, junction: true,
    minus1: true, minus_1: true, residue_minus1: true, n_extein_residue: true,
    n_intein: true, intein_n: true, intn: true,
    c_intein: true, intein_c: true, intc: true,
    fragment: true, fragments: true, split: true,
    inducer: true, buffer: true, cleavage: true, thiol: true,
    temp: true, temperature: true,
  };

  function inteinBodies(text) {
    const re = /^\s*(?:intein_splicing|self_cleavage|split_intein|intein)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function inteinCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function inteinReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !INT_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(INT_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function inteinDeclared(raw, catalog) {
    const token = inteinCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna|protein|aa)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function inteinHasContent(body, text) {
    const catalog = synthCatalog(text);
    const fields = inteinReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!INT_OPEN_KEYS[fields[i].key]) continue;
      if (inteinDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function inteinSeqOf(text) {
    const core = inteinSplicingCore();
    if (core) return core.hasDeclaredIntein(text);
    return inteinBodies(text).some((body) => inteinHasContent(body, text));
  }

  function transcriptFidelityCore() {
    if (typeof SynBioTranscriptFidelity !== 'undefined' && SynBioTranscriptFidelity.hasDeclaredTranscriptFidelity) {
      return SynBioTranscriptFidelity;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioTranscriptFidelity && globalThis.SynBioTranscriptFidelity.hasDeclaredTranscriptFidelity) {
      return globalThis.SynBioTranscriptFidelity;
    }
    try {
      const mod = require('./transcript-fidelity-core');
      if (mod && mod.hasDeclaredTranscriptFidelity) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function transcriptFidelityStatusOf(text) {
    const core = transcriptFidelityCore();
    if (core && typeof core.coverageStatus === 'function') return core.coverageStatus(text);
    if (core) return core.hasDeclaredTranscriptFidelity(text) ? 'EXECUTED' : 'MISSING';
    if (/^\s*(?:transcript_fidelity|mrna_fidelity|eukaryotic_cassette)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)) {
      return 'EXECUTED';
    }
    return 'MISSING';
  }

  function nGlycanSequonCore() {
    if (typeof SynBioNGlycanSequon !== 'undefined' && SynBioNGlycanSequon.hasDeclaredNGlycan) {
      return SynBioNGlycanSequon;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioNGlycanSequon && globalThis.SynBioNGlycanSequon.hasDeclaredNGlycan) {
      return globalThis.SynBioNGlycanSequon;
    }
    try {
      const mod = require('./n-glycan-sequon-core');
      if (mod && mod.hasDeclaredNGlycan) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const NGLY_FIELD_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, rna: true,
    orf: true, insert: true, seq: true,
    host: true, organism: true, chassis: true, strain: true,
    required: true, glycosylation: true, n_glycan: true,
    expected_sites: true, sites: true, expected: true,
    tag: true, linker: true, tag_pos: true, tag_position: true, terminus: true,
    extra: true, unwanted: true, avoid: true, extra_glycosylation: true,
    avoid_glycosylation: true, glycosylation_extra: true,
    system: true, pgl: true, glycosylation_system: true, pathway: true,
    name: true,
  };

  const NGLY_OPEN_KEYS = {
    sequence: true, protein: true, aa: true, cds: true, dna: true, rna: true,
    orf: true, insert: true, seq: true,
    host: true, organism: true, chassis: true, strain: true,
    required: true, glycosylation: true, n_glycan: true,
    expected_sites: true, sites: true, expected: true,
    tag: true, linker: true, tag_pos: true,
    system: true, pgl: true, glycosylation_system: true,
  };

  function nGlycanBodies(text) {
    const re = /^\s*(?:nglycosylation|n_glycan|glycosylation|sequon)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function nGlycanCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function nGlycanReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !NGLY_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(NGLY_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function nGlycanDeclared(raw, catalog) {
    const token = nGlycanCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna|protein|aa)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function nGlycanHasContent(body, text) {
    const catalog = synthCatalog(text);
    const fields = nGlycanReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!NGLY_OPEN_KEYS[fields[i].key]) continue;
      if (nGlycanDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function nGlycanSeqOf(text) {
    const core = nGlycanSequonCore();
    if (core) return core.hasDeclaredNGlycan(text);
    return nGlycanBodies(text).some((body) => nGlycanHasContent(body, text));
  }

  function toeholdSwitchCore() {
    if (typeof SynBioToeholdSwitch !== 'undefined' && SynBioToeholdSwitch.hasDeclaredToehold) {
      return SynBioToeholdSwitch;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioToeholdSwitch && globalThis.SynBioToeholdSwitch.hasDeclaredToehold) {
      return globalThis.SynBioToeholdSwitch;
    }
    try {
      const mod = require('./toehold-switch-core');
      if (mod && mod.hasDeclaredToehold) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function recombinaseCircuitCore() {
    if (typeof SynBioRecombinaseCircuit !== 'undefined' && SynBioRecombinaseCircuit.hasDeclaredRecombinase) {
      return SynBioRecombinaseCircuit;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioRecombinaseCircuit && globalThis.SynBioRecombinaseCircuit.hasDeclaredRecombinase) {
      return globalThis.SynBioRecombinaseCircuit;
    }
    try {
      const mod = require('./recombinase-circuit-core');
      if (mod && mod.hasDeclaredRecombinase) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  const TOEHOLD_FIELD_KEYS = {
    switch: true, sequence: true, rna: true, trigger: true, toehold: true,
    linker: true, cds: true, dna: true, name: true,
  };

  const TOEHOLD_OPEN_KEYS = {
    switch: true, sequence: true, rna: true, trigger: true, toehold: true,
    linker: true, cds: true, dna: true,
  };

  function toeholdBodies(text) {
    const re = /^\s*(?:riboregulator_toehold|toehold_switch|toehold_sensor|toehold)(?:\s+[A-Za-z_][\w]*)?\s*\{/gim;
    const bodies = [];
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      const braceAt = match.index + match[0].lastIndexOf('{');
      let depth = 0;
      let end = src.length;
      let quote = null;
      for (let i = braceAt; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
      bodies.push(src.slice(braceAt, end));
      re.lastIndex = end;
    }
    return bodies;
  }

  function toeholdCleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function toeholdReadFields(body) {
    const fields = [];
    let i = 0;
    const src = String(body || '');
    while (i < src.length) {
      const ch = src[i];
      if (ch === '{' || ch === '}' || ch === ',' || ch === ';' || /\s/.test(ch)) {
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      if (i === start) {
        i += 1;
        continue;
      }
      const key = src.slice(start, i).toLowerCase();
      while (i < src.length && /\s/.test(src[i])) i += 1;
      const assign = src[i];
      if ((assign !== ':' && assign !== '=') || !TOEHOLD_FIELD_KEYS[key]) {
        while (i < src.length && src[i] !== '\n' && src[i] !== ',' && src[i] !== ';' && src[i] !== '}') i += 1;
        continue;
      }
      i += 1;
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i];
        i += 1;
        const contentAt = i;
        while (i < src.length && src[i] !== quote) i += 1;
        const raw = src.slice(contentAt, i);
        if (i < src.length && src[i] === quote) i += 1;
        fields.push({ key: key, raw: raw });
        continue;
      }
      const bareAt = i;
      const keys = Object.keys(TOEHOLD_FIELD_KEYS).join('|');
      const nextField = new RegExp('^[ \\t]+(?:' + keys + ')\\s*[:=]', 'i');
      while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}' && src[i] !== '{') {
        if (/\s/.test(src[i]) && nextField.test(src.slice(i))) break;
        i += 1;
      }
      const raw = src.slice(bareAt, i).trim().replace(/[;]+$/g, '');
      fields.push({ key: key, raw: raw });
    }
    return fields;
  }

  function toeholdDeclared(raw, catalog) {
    const token = toeholdCleanToken(raw);
    const named = synthLookup(token, catalog);
    let source = named != null ? named : token;
    source = String(source || '').trim().replace(/^(dna|rna)\s*:\s*/i, '').trim();
    return !!String(source || '').replace(/[|+\s,;\-]+/g, '');
  }

  function toeholdHasContent(body, text) {
    const catalog = synthCatalog(text);
    const fields = toeholdReadFields(body);
    for (let i = 0; i < fields.length; i += 1) {
      if (!TOEHOLD_OPEN_KEYS[fields[i].key]) continue;
      if (toeholdDeclared(fields[i].raw, catalog)) return true;
    }
    return false;
  }

  function toeholdSeqOf(text) {
    const core = toeholdSwitchCore();
    if (core) return core.hasDeclaredToehold(text);
    return toeholdBodies(text).some((body) => toeholdHasContent(body, text));
  }

  function recombinaseSeqOf(text) {
    const core = recombinaseCircuitCore();
    if (core) return core.hasDeclaredRecombinase(text);
    return /^\s*(?:site_recombination|landing_pad|recombinase|integrase|rmce)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)
      && /(?:enzyme|integrase|recombinase|attB|attP|attL|attR|lox|frt|operation)\s*[:=]/i.test(text);
  }

  function hammerheadRibozymeCore() {
    if (typeof SynBioHammerheadRibozyme !== 'undefined' && SynBioHammerheadRibozyme.hasDeclaredHammerhead) {
      return SynBioHammerheadRibozyme;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioHammerheadRibozyme && globalThis.SynBioHammerheadRibozyme.hasDeclaredHammerhead) {
      return globalThis.SynBioHammerheadRibozyme;
    }
    try {
      const mod = require('./hammerhead-ribozyme-core');
      if (mod && mod.hasDeclaredHammerhead) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function hammerheadSeqOf(text) {
    const core = hammerheadRibozymeCore();
    if (core) return core.hasDeclaredHammerhead(text);
    return /^\s*(?:hammerhead_ribozyme|ribozyme_hammerhead|hammerhead|hhr)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)
      && /(?:sequence|rna|ribozyme|substrate|target|cleavage|cleavage_site|stem1|stem2|stem3)\s*[:=]/i.test(text);
  }

  function primeEditingPegRnaCore() {
    if (typeof SynBioPrimeEditingPegRna !== 'undefined' && SynBioPrimeEditingPegRna.hasDeclaredPegRna) {
      return SynBioPrimeEditingPegRna;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioPrimeEditingPegRna && globalThis.SynBioPrimeEditingPegRna.hasDeclaredPegRna) {
      return globalThis.SynBioPrimeEditingPegRna;
    }
    try {
      const mod = require('./prime-editing-pegrna-core');
      if (mod && mod.hasDeclaredPegRna) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function pegRnaSeqOf(text) {
    const core = primeEditingPegRnaCore();
    if (core) return core.hasDeclaredPegRna(text);
    return /^\s*(?:prime_editing|prime_edit|pegrna)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)
      && /(?:pbs|primer_binding_site|rtt|rt_template|edit|target|spacer|nicking_sgrna|system)\s*[:=]/i.test(text);
  }

  function baseEditorWindowCore() {
    if (typeof SynBioBaseEditorWindow !== 'undefined' && SynBioBaseEditorWindow.hasDeclaredBaseEditor) {
      return SynBioBaseEditorWindow;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioBaseEditorWindow && globalThis.SynBioBaseEditorWindow.hasDeclaredBaseEditor) {
      return globalThis.SynBioBaseEditorWindow;
    }
    try {
      const mod = require('./base-editor-window-core');
      if (mod && mod.hasDeclaredBaseEditor) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function baseEditorSeqOf(text) {
    const core = baseEditorWindowCore();
    if (core) return core.hasDeclaredBaseEditor(text);
    return /^\s*(?:base_editing|base_editor|cbe|abe)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)
      && /(?:spacer|protospacer|guide|sequence|editor|variant|window|editing_window|position|target_pos|edit|pam|cas)\s*[:=]/i.test(text);
  }

  function riboswitchAuditCore() {
    if (typeof SynBioRiboswitchAudit !== 'undefined' && SynBioRiboswitchAudit.hasDeclaredRiboswitch) {
      return SynBioRiboswitchAudit;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioRiboswitchAudit && globalThis.SynBioRiboswitchAudit.hasDeclaredRiboswitch) {
      return globalThis.SynBioRiboswitchAudit;
    }
    try {
      const mod = require('./riboswitch-audit-core');
      if (mod && mod.hasDeclaredRiboswitch) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function riboswitchSeqOf(text) {
    const core = riboswitchAuditCore();
    if (core) return core.hasDeclaredRiboswitch(text);
    return /^\s*riboswitch(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)
      && /(?:type|ligand|mechanism|kd|dynamic_range|aptamer|sequence|platform|host)\s*[:=]/i.test(text);
  }

  function geneticCodeExpansionCore() {
    if (typeof SynBioGeneticCodeExpansion !== 'undefined' && SynBioGeneticCodeExpansion.hasDeclaredGeneticCodeExpansion) {
      return SynBioGeneticCodeExpansion;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioGeneticCodeExpansion && globalThis.SynBioGeneticCodeExpansion.hasDeclaredGeneticCodeExpansion) {
      return globalThis.SynBioGeneticCodeExpansion;
    }
    try {
      const mod = require('./genetic-code-expansion-core');
      if (mod && mod.hasDeclaredGeneticCodeExpansion) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function geneticCodeExpansionSeqOf(text) {
    const core = geneticCodeExpansionCore();
    if (core) return core.hasDeclaredGeneticCodeExpansion(text);
    return /^\s*(?:genetic_code_expansion|amber_suppression|ncaa_incorporation)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)
      && /(?:cds|sequence|orf|dna|reassigned_codon|codon|orthogonal_pair|pair|aars|synthetase|trna|ncaa|unnatural|assignments|assignment|host|organism|chassis|rf1_deleted|terminal_stop|quadruplet_sites|exon_junctions)\s*[:=]/i.test(text);
  }

  function quorumSensingCore() {
    if (typeof SynBioQuorumSensing !== 'undefined' && SynBioQuorumSensing.hasDeclaredQuorumSensing) {
      return SynBioQuorumSensing;
    }
    if (typeof globalThis !== 'undefined' && globalThis.SynBioQuorumSensing && globalThis.SynBioQuorumSensing.hasDeclaredQuorumSensing) {
      return globalThis.SynBioQuorumSensing;
    }
    try {
      const mod = require('./quorum-sensing-core');
      if (mod && mod.hasDeclaredQuorumSensing) return mod;
    } catch (_) { /* classic browser script, or the core is still loading */ }
    return null;
  }

  function quorumSensingSeqOf(text) {
    const core = quorumSensingCore();
    if (core) return core.hasDeclaredQuorumSensing(text);
    return /^\s*(?:quorum_sensing|cell_signaling|cell_communication|qs)(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text)
      && /(?:synthase|receptor|signal|ahl|host|promoter|degrader|external_signal|system)\s*[:=]/i.test(text);
  }

  function degenerateHasSite(body) {
    const re = /(?:^|[\n{;,])\s*(?:site|codon|codons|position|pos|sites)\s*:\s*/gi;
    let match;
    while ((match = re.exec(body))) {
      const rest = body.slice(match.index + match[0].length);
      const quoted = rest.match(/^(["'])([^"']*)\1/);
      if (quoted) {
        if (String(quoted[2] || '').replace(/[+\s,;]+/g, '')) return true;
        continue;
      }
      const bare = rest.match(/^[^;}\n]+/);
      if (bare && String(bare[0]).replace(/[+\s,;]+/g, '')) return true;
    }
    return false;
  }

  function pcrHasPrimer(body) {
    const re = /(?:^|[\n{;,])\s*(?:forward|fwd|f|reverse|rev|r|primer)\s*:\s*/gi;
    let match;
    while ((match = re.exec(body))) {
      const rest = body.slice(match.index + match[0].length);
      const quoted = rest.match(/^(["'])([^"']*)\1/);
      if (quoted) {
        if (String(quoted[2] || '').replace(/[|+]/g, '').trim()) return true;
        continue;
      }
      const bare = rest.match(/^[^\s,;}\n]+/);
      if (bare && String(bare[0]).replace(/[|+]/g, '').trim()) return true;
    }
    return false;
  }

  function fusionHasSegment(body) {
    const re = /(?:^|[\n{;,])\s*(?:part|domain|segment|cds|linker|tag|peptide2a|2a)\s*:\s*/gi;
    let match;
    while ((match = re.exec(body))) {
      const rest = body.slice(match.index + match[0].length);
      const quoted = rest.match(/^(["'])([^"']*)\1/);
      if (quoted) {
        if (String(quoted[2] || '').trim()) return true;
        continue;
      }
      const bare = rest.match(/^[^\s,;}\n]+/);
      if (bare && String(bare[0]).trim()) return true;
    }
    return false;
  }

  function crisprHasSpacer(body) {
    const quoted = /(?:^|[\n{;])\s*(?:spacer|guide|data|sequence(?:\s+[A-Za-z_][\w]*)?)\s*[:=]\s*(["'])([^"']*)\1/gi;
    let match;
    while ((match = quoted.exec(body))) {
      if (String(match[2] || '').replace(/\s+/g, '')) return true;
    }
    const bare = /(?:^|[\n{;])\s*(?:spacer|guide|data|sequence(?:\s+[A-Za-z_][\w]*)?)\s*[:=]\s*([^\s"'}\n]+)/gi;
    while ((match = bare.exec(body))) {
      if (String(match[1] || '').trim()) return true;
    }
    return false;
  }

  function blockBodies(text, keyword) {
    const lines = String(text || '').split('\n');
    const bodies = [];
    const head = new RegExp('^\\s*' + keyword + '\\b', 'i');
    for (let i = 0; i < lines.length; i += 1) {
      if (!head.test(lines[i])) continue;
      let j = i;
      let opened = lines[i].includes('{');
      if (!opened && i + 1 < lines.length && lines[i + 1].includes('{')) {
        j = i + 1;
        opened = true;
      }
      if (!opened) continue;
      let depth = 0;
      let body = '';
      for (; j < lines.length; j += 1) {
        const line = lines[j];
        body += line + '\n';
        for (let c = 0; c < line.length; c += 1) {
          if (line[c] === '{') depth += 1;
          else if (line[c] === '}') depth -= 1;
        }
        if (depth <= 0) break;
      }
      bodies.push(body);
      i = j;
    }
    return bodies;
  }

  function quotedDna(text) {
    const found = [];
    const re = /"([ACGTUacgtu]+)"/g;
    let match;
    const src = String(text || '');
    while ((match = re.exec(src))) {
      found.push(match[1].toUpperCase().replace(/U/g, 'T'));
    }
    return found;
  }

  function hasKey(text, name) {
    return new RegExp('^\\s*' + name + '\\s*:', 'im').test(text);
  }

  function fieldValue(text, name) {
    const match = String(text || '').match(new RegExp('^\\s*' + name + '\\s*[:=]\\s*["\']?([^"\'\\n,}]+)', 'im'));
    return match ? match[1].trim() : '';
  }

  function namesOf(text, keyword) {
    const names = [];
    const lineRe = new RegExp('^\\s*' + keyword + '\\s*:\\s*["\']?([A-Za-z0-9_.:-]+)', 'gim');
    let match;
    while ((match = lineRe.exec(text))) names.push(match[1]);
    return names;
  }

  function parseFacts(raw, options) {
    const text = visibleSource(typeof raw === 'string' ? raw : '');
    const table = organismTable(options);
    const promotersKnown = promoterTable(options);
    const profile = hostProfileFn();
    const hostTokens = [];
    const hostRe = /^\s*(organism|host|codon_host)\s*[:=]\s*["']?([^"'\n,}]+)/gim;
    let hostMatch;
    while ((hostMatch = hostRe.exec(text))) {
      hostTokens.push({ key: hostMatch[1].toLowerCase(), token: hostMatch[2].trim() });
    }
    const primary = hostTokens.find((item) => item.key === 'organism')
      || hostTokens.find((item) => item.key === 'host')
      || hostTokens[0]
      || null;
    const kind = primary ? hostKind(primary.token, table, profile) : 'unknown';
    const dna = quotedDna(text);
    const promoterBlocks = blockBodies(text, 'promoter');
    const terminatorBlocks = blockBodies(text, 'terminator');
    const promoterSeq = promoterBlocks.some((body) => quotedDna(body).length > 0);
    const terminatorSeq = terminatorBlocks.some((body) => quotedDna(body).length > 0);
    const rbsSeq = rbsBodies(text).some((body) => /(?:sequence|data)(?:\s+[A-Za-z_][\w]*)?\s*[:=]\s*["'][^"']+["']/i.test(body));
    const crisprSeq = crisprBodies(text).some(crisprHasSpacer);
    const fusionSeq = fusionBodies(text).some(fusionHasSegment);
    const primerSeq = pcrBodies(text).some(pcrHasPrimer);
    const degenerateSeq = degenerateBodies(text).some(degenerateHasSite);
    const synthesisSeq = synthBodies(text).some((body) => synthHasSequence(body, text));
    const homologySeq = homologySeqOf(text);
    const signalSeq = signalSeqOf(text);
    const digestSeq = digestSeqOf(text);
    const mrnaSeq = mrnaSeqOf(text);
    const opticsSeq = opticsSeqOf(text);
    const disulfideSeq = disulfideSeqOf(text);
    const ndegronSeq = ndegronSeqOf(text);
    const viralSeq = viralSeqOf(text);
    const txtlSeq = txtlSeqOf(text);
    const inteinSeq = inteinSeqOf(text);
    const transcriptStatus = transcriptFidelityStatusOf(text);
    const nGlycanSeq = nGlycanSeqOf(text);
    const toeholdSeq = toeholdSeqOf(text);
    const recombinaseSeq = recombinaseSeqOf(text);
    const hammerheadSeq = hammerheadSeqOf(text);
    const pegRnaSeq = pegRnaSeqOf(text);
    const baseEditorSeq = baseEditorSeqOf(text);
    const riboswitchSeq = riboswitchSeqOf(text);
    const geneticCodeExpansionSeq = geneticCodeExpansionSeqOf(text);
    const quorumSensingSeq = quorumSensingSeqOf(text);
    const promoters = namesOf(text, 'promoter');
    promoterBlocks.forEach((body) => {
      const named = body.match(/^\s*promoter\s+([A-Za-z0-9_.:-]+)/i);
      if (named) promoters.push(named[1]);
    });
    const genes = namesOf(text, 'gene').concat(namesOf(text, 'cds'));
    const rbs = namesOf(text, 'rbs');
    const terminators = namesOf(text, 'terminator');
    const copyRaw = fieldValue(text, 'copy_number');
    const copyNumber = /^\d+$/.test(copyRaw) ? Number(copyRaw) : null;
    const originName = fieldValue(text, 'origin_organism')
      || fieldValue(text, 'source_organism')
      || fieldValue(text, 'native_organism')
      || fieldValue(text, 'codon_origin');
    const sequenceBases = dna.reduce((sum, seq) => sum + seq.length, 0);
    let estimated = 0;
    if (copyNumber != null) {
      if (copyNumber >= 300) estimated = 2700;
      else if (copyNumber >= 15) estimated = 4400;
      else if (copyNumber >= 3) estimated = 5500;
      else estimated = 7500;
    }
    estimated += promoters.length * 100 + rbs.length * 30 + genes.length * 900 + terminators.length * 60 + sequenceBases;
    const enzymeHit = ENZYME_NAMES.some((name) => new RegExp('\\b' + name + '\\b').test(text))
      || /^\s*enzyme\s*:/im.test(text)
      || /^\s*digest\b/im.test(text);
    const siteHit = dna.some((seq) => /GAATTC|GGATCC|AAGCTT|TCTAGA|CTCGAG|GCGGCCGC|GATC|CC[AT]GG/.test(seq));
    const knownPromoter = promoters.some((name) => Object.prototype.hasOwnProperty.call(promotersKnown, name));
    const inducible = promoters.some((name) => INDUCIBLE.test(name)) || /\bpT7\b|\bpBAD\b|\bpLac\b|\bpTet\b|\bpGAL/i.test(text);
    const t7 = promoters.some((name) => /^pT7$/i.test(name)) || /\bpT7\b/.test(text);
    const inductionContext = /^\s*strain\s*:/im.test(text)
      || /^\s*genotype\s*:/im.test(text)
      || /^\s*(medium|growth_medium|carbon)\s*:/im.test(text)
      || /^\s*inducer\s*:/im.test(text)
      || /^\s*dose\s*:/im.test(text)
      || /^\s*induction\b/im.test(text)
      || (t7 && kind !== 'unknown');
    return {
      text,
      kind,
      hostToken: primary ? primary.token : '',
      dna,
      dnaLong: dna.some((seq) => seq.length >= 20),
      dnaAny: dna.length > 0,
      promoterSeq,
      terminatorSeq,
      rbsSeq,
      crisprSeq,
      fusionSeq,
      primerSeq,
      degenerateSeq,
      synthesisSeq,
      homologySeq,
      signalSeq,
      digestSeq,
      mrnaSeq,
      opticsSeq,
      disulfideSeq,
      ndegronSeq,
      viralSeq,
      txtlSeq,
      inteinSeq,
      transcriptStatus,
      nGlycanSeq,
      toeholdSeq,
      recombinaseSeq,
      hammerheadSeq,
      pegRnaSeq,
      baseEditorSeq,
      riboswitchSeq,
      geneticCodeExpansionSeq,
      quorumSensingSeq,
      promoters,
      genes,
      rbs,
      terminators,
      copyNumber,
      estimated,
      originName,
      knownPromoter,
      enzymeHit,
      siteHit,
      restriction: enzymeHit || siteHit,
      cds: genes.length > 0 || dna.some((seq) => seq.length >= 30 && seq.length % 3 === 0 && seq.startsWith('ATG')),
      inducible,
      inductionContext,
      overlap: /overlap\s*:\s*"([ACGTUacgtu]{6,})"/i.test(text),
      passport: /^\s*(passport|context)\b/im.test(text),
      bench: /^\s*(bench|plan)\s*\{/im.test(text),
      lock: /(?:^|\n)[ \t]*synbio\.lock[ \t]*(?:\r?\n|$)/.test(text) || (text.trim().startsWith('{') && text.includes('"synbio.lock"')),
      assembly: /^\s*assembly\s*\{/im.test(text),
      synthesis: /^\s*synthesis\s*\{/im.test(text),
      doe: /^\s*doe\s*\{/im.test(text),
      evo: /^\s*evo\s*\{/im.test(text),
      library: /^\s*library\b/im.test(text),
      readout: /^\s*readout\b/im.test(text),
      nutrition: /^\s*strain\s*:/im.test(text)
        || /^\s*genotype\s*:/im.test(text)
        || /^\s*(medium|growth_medium)\s*:/im.test(text)
        || /^\s*supplements?\s*:/im.test(text)
        || /^\s*nutrition\b/im.test(text)
        || /^\s*select(?:ion)?\s*:/im.test(text),
      reagents: /^\s*reagents\s*\{/im.test(text),
      protocol: /^\s*protocol(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text),
      goldenGate: /^\s*golden_gate(?:\s+[A-Za-z_][\w]*)?\s*\{/im.test(text),
      plasmid: /^\s*(origin|ori|replicon|rep_origin|marker|resistance|selection_marker|antibiotic)\s*:/im.test(text),
      parts: promoters.length + genes.length + rbs.length + terminators.length,
      arrow: /->/.test(text),
    };
  }

  function eukaryotic(facts) {
    return facts.kind === 'yeast' || facts.kind === 'mammalian' || facts.kind === 'plant';
  }

  function hostPhrase(facts) {
    const label = facts.kind === 'yeast' ? 'levadura' : facts.kind === 'mammalian' ? 'mamífero' : 'planta';
    return (facts.hostToken || label) + ' (' + label + ')';
  }

  function entry(source, rule, status, risk, extra) {
    const info = extra || {};
    return {
      source,
      rule,
      status,
      missingField: info.missingField || null,
      where: info.where || null,
      reason: info.reason || null,
      risk: status === EXECUTED || status === NOT_HOST ? 0 : risk,
    };
  }

  function bacterialGeometry(facts, source, rule, present, missingField, where, reasonNa) {
    if (eukaryotic(facts)) {
      return entry(source, rule, NOT_HOST, 0, { reason: reasonNa + ' no aplica a ' + hostPhrase(facts) + '.' });
    }
    if (present) return entry(source, rule, EXECUTED, 0, { reason: 'La secuencia declarada entra en la comprobación.' });
    return entry(source, rule, MISSING, facts.promoters.length || facts.terminators.length ? MED : LOW, {
      missingField,
      where,
      reason: 'Sin esa secuencia la regla no puntúa.',
    });
  }

  function inventoryOf(facts) {
    const heterologous = facts.cds && (!facts.originName || (facts.hostToken && facts.originName.toLowerCase() !== facts.hostToken.toLowerCase()));
    const rows = [];

    if (facts.dnaLong) rows.push(entry('SynthDiag', 1, EXECUTED, 0, { reason: 'Hay un literal de ADN de al menos 20 bp.' }));
    else if (facts.dnaAny) rows.push(entry('SynthDiag', 1, NO_DATA, LOW, { reason: 'El literal de ADN tiene menos de 20 bp.' }));
    else rows.push(entry('SynthDiag', 1, MISSING, facts.cds ? MED : LOW, {
      missingField: 'sequence',
      where: 'en el circuito, como `sequence: "..."` o `sequence nombre = "..."`.',
      reason: 'GC y repeticiones solo corren sobre un literal de secuencia.',
    }));

    if (facts.overlap) rows.push(entry('GibsonDiag', 3, EXECUTED, 0, { reason: 'Hay un overlap entre comillas.' }));
    else rows.push(entry('GibsonDiag', 3, MISSING, facts.assembly ? HIGH : LOW, {
      missingField: 'overlap',
      where: 'en el circuito, `overlap: "ATGC..."` de al menos 15 bp.',
      reason: 'El Tm de Gibson solo corre si el overlap está escrito.',
    }));

    if (facts.estimated >= 500) rows.push(entry('SizeDiag', 4, EXECUTED, 0, { reason: 'El tamaño estimado llega al mínimo que la regla juzga.' }));
    else if (facts.parts || facts.dnaAny || facts.copyNumber != null) {
      rows.push(entry('SizeDiag', 4, NO_DATA, LOW, { reason: 'Hay partes o secuencia, y el estimado queda por debajo de 500 bp.' }));
    } else {
      rows.push(entry('SizeDiag', 4, MISSING, LOW, {
        missingField: 'copy_number',
        where: 'en el circuito, `copy_number: N`, o suficientes partes para estimar el plásmido.',
        reason: 'Sin partes, sin secuencia y sin copy_number no hay tamaño que juzgar.',
      }));
    }

    if (!facts.hostToken) {
      rows.push(entry('CompatDiag', 5, MISSING, facts.promoters.length ? HIGH : LOW, {
        missingField: 'organism',
        where: 'en el circuito, `organism:`, `host:` o `codon_host:`.',
        reason: 'La compatibilidad promotor–huésped no corre sin huésped.',
      }));
    } else if (facts.kind === 'unknown') {
      rows.push(entry('CompatDiag', 5, NO_DATA, MED, { reason: 'El huésped no está en ORGANISM_CLASS ni en el perfil de host-circuit-core.' }));
    } else if (!facts.promoters.length) {
      rows.push(entry('CompatDiag', 5, MISSING, LOW, {
        missingField: 'promoter',
        where: 'en el circuito, `promoter: nombre`.',
        reason: 'No hay un promotor que comparar con el huésped.',
      }));
    } else if (!facts.knownPromoter) {
      rows.push(entry('CompatDiag', 5, NO_DATA, LOW, { reason: 'Ningún promotor declarado está en la tabla de la regla 5.' }));
    } else {
      rows.push(entry('CompatDiag', 5, EXECUTED, 0, { reason: 'Huésped clasificado y promotor de la tabla.' }));
    }

    rows.push(facts.passport
      ? entry('ContextPassport', 6, EXECUTED, 0, { reason: 'Hay un bloque passport o context.' })
      : entry('ContextPassport', 6, MISSING, LOW, {
        missingField: 'passport',
        where: 'un bloque `passport nombre { ... }` o `context { ... }`.',
        reason: 'La regla 6 no abre sin ese bloque.',
      }));

    rows.push(facts.bench
      ? entry('BenchLint', 7, EXECUTED, 0, { reason: 'Hay un bloque bench o plan.' })
      : entry('BenchLint', 7, MISSING, LOW, {
        missingField: 'bench',
        where: 'un bloque `bench { ... }` o `plan { ... }`.',
        reason: 'La factibilidad de banco no corre sin el banco declarado.',
      }));

    rows.push(facts.lock
      ? entry('ReproLock', 8, EXECUTED, 0, { reason: 'El archivo lleva synbio.lock.' })
      : entry('ReproLock', 8, MISSING, LOW, {
        missingField: 'synbio.lock',
        where: 'una línea `synbio.lock` seguida del JSON del candado.',
        reason: 'La regla 8 no compara un candado que no está.',
      }));

    rows.push(facts.assembly
      ? entry('AssemblyScreen', 9, EXECUTED, 0, { reason: 'Hay un bloque assembly.' })
      : entry('AssemblyScreen', 9, MISSING, facts.restriction ? HIGH : LOW, {
        missingField: 'assembly',
        where: 'un bloque `assembly { ... }` con las enzimas o el plan de verificación.',
        reason: 'El cribado de ensamblaje no corre sin ese bloque.',
      }));

    ['SynthPartition', 'FragmentOrder', 'FragScreen'].forEach((source, index) => {
      const rule = index === 0 ? 10 : index === 1 ? 11 : 13;
      rows.push(facts.synthesis
        ? entry(source, rule, EXECUTED, 0, { reason: 'Hay un bloque synthesis.' })
        : entry(source, rule, MISSING, facts.dnaLong || facts.cds ? MED : LOW, {
          missingField: 'synthesis',
          where: 'un bloque `synthesis { ... }`.',
          reason: 'Partición, hoja de pedido y cribado de fragmento comparten ese bloque.',
        }));
    });

    rows.push(facts.doe
      ? entry('PlateDOE', 12, EXECUTED, 0, { reason: 'Hay un bloque doe.' })
      : entry('PlateDOE', 12, MISSING, LOW, {
        missingField: 'doe',
        where: 'un bloque `doe { ... }` con el diseño de placa.',
        reason: 'La auditoría de placa no corre sin ese bloque.',
      }));

    rows.push(facts.evo
      ? entry('EvoStability', 14, EXECUTED, 0, { reason: 'Hay un bloque evo.' })
      : entry('EvoStability', 14, MISSING, facts.dnaLong ? MED : LOW, {
        missingField: 'evo',
        where: 'un bloque `evo { ... }` con el protocolo de generaciones.',
        reason: 'El presupuesto evolutivo no corre sin ese bloque.',
      }));

    if (facts.originName) rows.push(entry('CodonHarmon', 15, EXECUTED, 0, { reason: 'Hay un organismo de origen.' }));
    else {
      rows.push(entry('CodonHarmon', 15, MISSING, heterologous || facts.cds ? HIGH : LOW, {
        missingField: 'origin_organism',
        where: 'junto a organism o host, `origin_organism:`, `source_organism:`, `native_organism:` o `codon_origin:`.',
        reason: 'Sin organismo de origen no hay codón raro que comparar.',
      }));
    }

    if (facts.promoters.length || facts.genes.length || facts.terminators.length || facts.arrow) {
      rows.push(entry('TxInterference', 16, EXECUTED, 0, { reason: 'Hay partes con las que reconstruir unidades.' }));
    } else {
      rows.push(entry('TxInterference', 16, MISSING, LOW, {
        missingField: 'promoter',
        where: 'líneas `promoter:`, `gene:` y `terminator:`, o una cadena `->`.',
        reason: 'Sin unidades no hay interferencia que mirar.',
      }));
    }

    if (eukaryotic(facts) && !/\bDpnI\b/.test(facts.text)) {
      rows.push(entry('MethylSens', 17, NOT_HOST, 0, {
        reason: 'Dam/Dcm no aplica a ' + hostPhrase(facts) + '.',
      }));
    } else if (facts.dnaAny) {
      rows.push(entry('MethylSens', 17, EXECUTED, 0, { reason: 'Hay secuencia y el huésped no descarta Dam/Dcm.' }));
    } else {
      rows.push(entry('MethylSens', 17, MISSING, facts.restriction ? HIGH : LOW, {
        missingField: 'sequence',
        where: 'un literal `sequence: "..."`, `sequence nombre = "..."` o `data: "..."`.',
        reason: 'Sin secuencia no hay sitio Dam/Dcm que buscar.',
      }));
    }

    rows.push(bacterialGeometry(
      facts,
      'Sigma70',
      18,
      facts.promoterSeq && !eukaryotic(facts),
      'sequence',
      'dentro de un bloque `promoter nombre { sequence: "..." }`.',
      'La geometría σ70 citada para E. coli',
    ));
    rows.push(bacterialGeometry(
      facts,
      'TermGeom',
      19,
      facts.terminatorSeq && !eukaryotic(facts),
      'sequence',
      'dentro de un bloque `terminator nombre { sequence: "..." }`.',
      'La geometría del terminador intrínseco citada para E. coli',
    ));
    rows.push(bacterialGeometry(
      facts,
      'RbsSpacing',
      29,
      facts.rbsSeq && !eukaryotic(facts),
      'sequence',
      'dentro de un bloque `rbs nombre { sequence: "..." }` con la región líder y el codón de inicio.',
      'La geometría Shine-Dalgarno citada para E. coli',
    ));

    rows.push(facts.plasmid
      ? entry('PlasmidCoex', 20, EXECUTED, 0, { reason: 'Hay un origen o un marcador.' })
      : entry('PlasmidCoex', 20, MISSING, LOW, {
        missingField: 'origin',
        where: 'en el plásmido, `origin:` y `marker:` (o `resistance:` / `antibiotic:`).',
        reason: 'Sin replicón ni marcador la coexistencia no corre.',
      }));

    rows.push(facts.library
      ? entry('LibrarySample', 21, EXECUTED, 0, { reason: 'Hay un bloque library.' })
      : entry('LibrarySample', 21, MISSING, LOW, {
        missingField: 'library',
        where: 'un bloque `library { scheme: NNK }` o factores.',
        reason: 'El presupuesto de muestreo no corre sin ese bloque.',
      }));

    if (facts.inductionContext) rows.push(entry('InductionLogic', 22, EXECUTED, 0, { reason: 'Hay cepa, medio, inductor o un T7 con huésped.' }));
    else {
      rows.push(entry('InductionLogic', 22, MISSING, facts.inducible ? HIGH : LOW, {
        missingField: 'inducer',
        where: 'junto al promotor, `strain:`, `genotype:`, `medium:`, `inducer:` o un bloque `induction`.',
        reason: 'El estado de inducción no se juzga sin ese contexto.',
      }));
    }

    rows.push(facts.readout
      ? entry('ReporterReadout', 23, EXECUTED, 0, { reason: 'Hay un bloque readout.' })
      : entry('ReporterReadout', 23, MISSING, facts.cds ? LOW : LOW, {
        missingField: 'readout',
        where: 'un bloque `readout { reporter: ... temperature: ... doubling: ... }`.',
        reason: 'El reloj del reportero no corre sin ese bloque.',
      }));

    rows.push(facts.nutrition
      ? entry('ChassisNutrition', 25, EXECUTED, 0, { reason: 'Hay cepa, genotipo, medio o suplemento.' })
      : entry('ChassisNutrition', 25, MISSING, LOW, {
        missingField: 'medium',
        where: 'junto a la cepa, `strain:`, `genotype:` y `medium:`.',
        reason: 'El presupuesto nutricional no corre sin cepa o medio.',
      }));

    rows.push(facts.reagents
      ? entry('ReagentStability', 26, EXECUTED, 0, { reason: 'Hay un bloque reagents.' })
      : entry('ReagentStability', 26, MISSING, LOW, {
        missingField: 'reagents',
        where: 'un bloque `reagents { reagent nombre { ... } }`.',
        reason: 'El presupuesto de estabilidad no corre sin ese bloque.',
      }));

    rows.push(facts.protocol
      ? entry('ProtocolClock', 27, EXECUTED, 0, { reason: 'Hay un bloque protocol.' })
      : entry('ProtocolClock', 27, MISSING, LOW, {
        missingField: 'protocol',
        where: 'un bloque `protocol { step nombre { duration: ... temperature: ... pause: ... } }`.',
        reason: 'El reloj del banco no corre sin ese bloque.',
      }));

    rows.push(facts.goldenGate
      ? entry('OverhangFidelity', 28, EXECUTED, 0, { reason: 'Hay un bloque golden_gate.' })
      : entry('OverhangFidelity', 28, MISSING, LOW, {
        missingField: 'golden_gate',
        where: 'un bloque `golden_gate { junction nombre: ACGT }`, un overhang de 4 nt por unión.',
        reason: 'La fidelidad de los overhangs no corre sin ese bloque.',
      }));

    rows.push(facts.crisprSeq
      ? entry('CrisprGuide', 30, EXECUTED, 0, { reason: 'Hay un bloque sgrna, grna o crispr con espaciador.' })
      : entry('CrisprGuide', 30, MISSING, LOW, {
        missingField: 'spacer',
        where: 'dentro de un bloque `sgrna`, `grna` o `crispr` con `spacer:`, `guide:`, `sequence:` o `data:`.',
        reason: 'La auditoría del guía no corre sin ese bloque.',
      }));

    rows.push(facts.fusionSeq
      ? entry('FusionFrame', 31, EXECUTED, 0, { reason: 'Hay un bloque fusion con al menos un segmento.' })
      : entry('FusionFrame', 31, MISSING, LOW, {
        missingField: 'fusion',
        where: 'un bloque `fusion` con `cds:`, `linker:`, `tag:`, `part:`, `domain:`, `segment:`, `peptide2a:` o `2a:`.',
        reason: 'La auditoría de la proteína de fusión no corre sin ese bloque.',
      }));

    rows.push(facts.primerSeq
      ? entry('PrimerPair', 32, EXECUTED, 0, { reason: 'Hay un bloque pcr o primers con al menos un cebador.' })
      : entry('PrimerPair', 32, MISSING, LOW, {
        missingField: 'pcr',
        where: 'un bloque `pcr` o `primers` con `forward:`, `fwd:`, `f:`, `reverse:`, `rev:`, `r:` o `primer:`.',
        reason: 'La auditoría de cebadores no corre sin ese bloque.',
      }));

    rows.push(facts.degenerateSeq
      ? entry('DegenerateCodon', 33, EXECUTED, 0, { reason: 'Hay un bloque mutagenesis, saturation o degenerate con al menos un sitio o codón.' })
      : entry('DegenerateCodon', 33, MISSING, LOW, {
        missingField: 'mutagenesis',
        where: 'un bloque `mutagenesis`, `saturation` o `degenerate` con `site:`, `codon:`, `codons:`, `position:`, `pos:` o `sites:`.',
        reason: 'La auditoría de codones degenerados no corre sin ese bloque.',
      }));

    rows.push(facts.synthesisSeq
      ? entry('SynthesisFeasibility', 34, EXECUTED, 0, { reason: 'Hay un bloque synthesis, gblock o gene_synthesis con al menos una secuencia.' })
      : entry('SynthesisFeasibility', 34, MISSING, facts.synthesis || facts.dnaLong || facts.cds ? MED : LOW, {
        missingField: 'synthesis',
        where: 'un bloque `synthesis`, `gblock` o `gene_synthesis` con `sequence:`, `seq:`, `dna:`, `data:`, `fragment:` o `insert:`.',
        reason: 'La auditoría de manufacturabilidad de síntesis no corre sin ese bloque y una secuencia.',
      }));

    rows.push(facts.homologySeq
      ? entry('HomologyArm', 35, EXECUTED, 0, { reason: 'Hay un bloque homology, hdr, knockin o recombineering con al menos un brazo.' })
      : entry('HomologyArm', 35, MISSING, LOW, {
        missingField: 'homology',
        where: 'un bloque `homology`, `hdr`, `knockin` o `recombineering` con `left:`, `left_arm:`, `ha_left:`, `arm_5:`, `right:`, `right_arm:`, `ha_right:` o `arm_3:`.',
        reason: 'La auditoría de brazos de homología no corre sin ese bloque y un brazo.',
      }));

    rows.push(facts.signalSeq
      ? entry('SignalPeptide', 36, EXECUTED, 0, { reason: 'Hay un bloque secretion, signal, signal_peptide o export con al menos un péptido o una carga.' })
      : entry('SignalPeptide', 36, MISSING, LOW, {
        missingField: 'secretion',
        where: 'un bloque `secretion`, `signal`, `signal_peptide` o `export` con `peptide:`, `signal:`, `protein:`, `cargo:` o `mature:`.',
        reason: 'La auditoría del péptido señal no corre sin ese bloque y un péptido o una carga.',
      }));

    rows.push(facts.digestSeq
      ? entry('RestrictionDigest', 37, EXECUTED, 0, { reason: 'Hay un bloque digest, restriction, restriction_digest o cloning_digest con al menos una enzima y un inserto.' })
      : entry('RestrictionDigest', 37, MISSING, LOW, {
        missingField: 'digest',
        where: 'un bloque `digest`, `restriction`, `restriction_digest` o `cloning_digest` con `enzymes:` / `enzyme:` / `enzyme_5:` / `enzyme_3:` y `insert:` / `fragment:` / `sequence:`.',
        reason: 'La auditoría de digestión clásica no corre sin ese bloque, una enzima y un inserto.',
      }));

    rows.push(facts.mrnaSeq
      ? entry('IvtMrna', 38, EXECUTED, 0, { reason: 'Hay un bloque mrna, ivt, in_vitro_transcription o transcript con al menos una secuencia.' })
      : entry('IvtMrna', 38, MISSING, LOW, {
        missingField: 'mrna',
        where: 'un bloque `mrna`, `ivt`, `in_vitro_transcription` o `transcript` con `sequence:` / `transcript:` / `template:` / `rna:` / `dna:` / `insert:` / `orf:` / `cds:` / `utr5:` / `utr3:`.',
        reason: 'La auditoría de ARNm IVT no corre sin ese bloque y una secuencia.',
      }));

    rows.push(facts.opticsSeq
      ? entry('ReporterOptics', 39, EXECUTED, 0, { reason: 'Hay un bloque optics, fluorescence_panel o panel, o al menos dos reporteros fluorescentes conocidos coexpresados.' })
      : entry('ReporterOptics', 39, MISSING, LOW, {
        missingField: 'optics',
        where: 'un bloque `optics`, `fluorescence_panel` o `panel`, o dos reporteros fluorescentes conocidos en `reporter:`, `readout`, `gene:` / `cds:` o `fusion`.',
        reason: 'La auditoría óptica del panel de reporteros no corre sin ese bloque ni sin dos reporteros coexpresados.',
      }));

    rows.push(facts.disulfideSeq
      ? entry('DisulfideRedox', 40, EXECUTED, 0, { reason: 'Hay un bloque disulfide, redox, cysteine u oxidative_folding con una secuencia, un puente o un enlazador.' })
      : entry('DisulfideRedox', 40, MISSING, LOW, {
        missingField: 'disulfide',
        where: 'un bloque `disulfide`, `redox`, `cysteine` u `oxidative_folding` con `sequence:` / `protein:` / `cds:` / `dna:` o `bonds:` / `pairs:` / `cys:` / `linker:`.',
        reason: 'La auditoría de puentes disulfuro no corre sin ese bloque y una secuencia, un puente o un enlazador.',
      }));

    rows.push(facts.ndegronSeq
      ? entry('NDegron', 41, EXECUTED, 0, { reason: 'Hay un bloque cleavage, protease, tag_removal o ndegron con una proteasa, un sitio, una diana, un P1\', un tag o un espaciador.' })
      : entry('NDegron', 41, MISSING, LOW, {
        missingField: 'cleavage',
        where: 'un bloque `cleavage`, `protease`, `tag_removal` o `ndegron` con `protease:` / `enzyme:` / `site:` / `cargo:` / `protein:` / `sequence:` / `p1_prime:` / `spacer:` / `linker:`.',
        reason: 'La auditoría de escisión y N-degron no corre sin ese bloque y una proteasa, un sitio, una diana, un P1\', un tag o un espaciador.',
      }));

    rows.push(facts.viralSeq
      ? entry('ViralPack', 42, EXECUTED, 0, { reason: 'Hay un bloque viral, viral_vector, aav, scaav, lentivirus o retrovirus con un tamaño, una secuencia, un tipo, un elemento cis, un stuffer, un esqueleto, una cepa o una temperatura.' })
      : entry('ViralPack', 42, MISSING, LOW, {
        missingField: 'viral',
        where: 'un bloque `viral`, `viral_vector`, `aav`, `scaav`, `lentivirus` o `retrovirus` con `payload_bp:` / `insert_bp:` / `size_bp:` / `sequence:` / `type:` / `elements:` / `cis:` / `stuffer:` / `backbone_bp:` / `cloning_strain:` / `cloning_temp:`.',
        reason: 'La auditoría de empaquetado viral no corre sin ese bloque y un tamaño, una secuencia, un tipo, un elemento cis, un stuffer, un esqueleto, una cepa o una temperatura.',
      }));

    rows.push(facts.txtlSeq
      ? entry('CellFreeTxTl', 43, EXECUTED, 0, { reason: 'Hay un bloque tx_tl, txtl, cell_free o cellfree con un sistema, un molde, una secuencia, un promotor u otro campo TX-TL.' })
      : entry('CellFreeTxTl', 43, MISSING, LOW, {
        missingField: 'tx_tl',
        where: 'un bloque `tx_tl`, `txtl`, `cell_free` o `cellfree` con `system:` / `template:` / `sequence:` / `promoter:` / `protection:` / `flank:` / `temp:` / `duration:`.',
        reason: 'La auditoría TX-TL no corre sin ese bloque y un sistema, un molde, una secuencia, un promotor u otro campo con contenido.',
      }));

    rows.push(facts.inteinSeq
      ? entry('InteinSplicing', 44, EXECUTED, 0, { reason: 'Hay un bloque intein, intein_splicing, self_cleavage o split_intein con una inteína, un modo, una secuencia, una junta u otro campo de inteína.' })
      : entry('InteinSplicing', 44, MISSING, LOW, {
        missingField: 'intein',
        where: 'un bloque `intein`, `intein_splicing`, `self_cleavage` o `split_intein` con `intein:` / `mode:` / `sequence:` / `c_extein:` / `plus1:` / `n_intein:` / `inducer:` / `temp:`.',
        reason: 'La auditoría de inteínas no corre sin ese bloque y una inteína, un modo, una secuencia, una junta u otro campo con contenido.',
      }));

    if (facts.transcriptStatus === 'EXECUTED') {
      rows.push(entry('TranscriptFidelity', 45, EXECUTED, 0, { reason: 'Hay un bloque transcript_fidelity, mrna_fidelity o eukaryotic_cassette, un huésped eucariota con casete, o un huésped procariota con un intrón espliceosomal declarado.' }));
    } else if (facts.transcriptStatus === 'NOT_HOST') {
      rows.push(entry('TranscriptFidelity', 45, NOT_HOST, 0, { reason: 'El procesamiento nuclear del pre-ARNm no aplica a ' + (facts.hostToken || 'un huésped procariota') + ' sin un intrón espliceosomal declarado.' }));
    } else {
      rows.push(entry('TranscriptFidelity', 45, MISSING, LOW, {
        missingField: 'transcript_fidelity',
        where: 'un bloque `transcript_fidelity`, `mrna_fidelity` o `eukaryotic_cassette`, o un huésped eucariota con un casete (promotor y CDS/secuencia).',
        reason: 'La auditoría de fidelidad del transcrito no corre sin ese bloque, sin un casete eucariota o sin un intrón espliceosomal en un huésped procariota.',
      }));
    }

    rows.push(facts.nGlycanSeq
      ? entry('NGlycanSequon', 46, EXECUTED, 0, { reason: 'Hay un bloque glycosylation, n_glycan, sequon o nglycosylation con una secuencia, un huésped, sitios, una etiqueta u otro campo de N-glicosilación.' })
      : entry('NGlycanSequon', 46, MISSING, LOW, {
        missingField: 'glycosylation',
        where: 'un bloque `glycosylation`, `n_glycan`, `sequon` o `nglycosylation` con `sequence:` / `protein:` / `cds:` / `dna:` / `host:` / `sites:` / `tag:` / `required:`.',
        reason: 'La auditoría de sequones de N-glicosilación no corre sin ese bloque y una secuencia, un huésped, sitios, una etiqueta u otro campo con contenido.',
      }));

    rows.push(facts.toeholdSeq
      ? entry('ToeholdSwitch', 47, EXECUTED, 0, { reason: 'Hay un bloque toehold, toehold_switch, toehold_sensor o riboregulator_toehold con un interruptor, un disparador, un toehold, un enlazador o un CDS.' })
      : entry('ToeholdSwitch', 47, MISSING, LOW, {
        missingField: 'toehold',
        where: 'un bloque `toehold`, `toehold_switch`, `toehold_sensor` o `riboregulator_toehold` con `switch:` / `sequence:` / `rna:` / `trigger:` / `toehold:` / `linker:` / `cds:`.',
        reason: 'La auditoría de toehold switches no corre sin ese bloque y un interruptor, un disparador, un toehold, un enlazador o un CDS con contenido.',
      }));

    rows.push(facts.recombinaseSeq
      ? entry('RecombinaseCircuit', 48, EXECUTED, 0, { reason: 'Hay un bloque recombinase, integrase, landing_pad, rmce o site_recombination con una enzima, un sitio, una operación u otro campo de recombinación.' })
      : entry('RecombinaseCircuit', 48, MISSING, LOW, {
        missingField: 'recombinase',
        where: 'un bloque `recombinase`, `integrase`, `landing_pad`, `rmce` o `site_recombination` con `enzyme:` / `attB:` / `attP:` / `lox:` / `frt:` / `operation:` / `rdf:`.',
        reason: 'La auditoría de recombinasas sitio-específicas no corre sin ese bloque y una enzima, un sitio, una operación u otro campo con contenido.',
      }));

    rows.push(facts.hammerheadSeq
      ? entry('HammerheadRibozyme', 49, EXECUTED, 0, { reason: 'Hay un bloque hammerhead, hammerhead_ribozyme, ribozyme_hammerhead o hhr con una secuencia, un sustrato, un sitio de corte o un tallo.' })
      : entry('HammerheadRibozyme', 49, MISSING, LOW, {
        missingField: 'hammerhead',
        where: 'un bloque `hammerhead`, `hammerhead_ribozyme`, `ribozyme_hammerhead` o `hhr` con `sequence:` / `rna:` / `ribozyme:` / `substrate:` / `target:` / `cleavage:` / `cleavage_site:` / `stem1:` / `stem2:` / `stem3:`.',
        reason: 'La auditoría de ribozimas hammerhead no corre sin ese bloque y una secuencia, un sustrato, un sitio de corte o un tallo con contenido.',
      }));

    rows.push(facts.pegRnaSeq
      ? entry('PrimeEditingPegRna', 50, EXECUTED, 0, { reason: 'Hay un bloque pegrna, prime_editing, prime_edit o pegRNA con un PBS, una RTT, una edición, una diana, un espaciador o un nick.' })
      : entry('PrimeEditingPegRna', 50, MISSING, LOW, {
        missingField: 'pegrna',
        where: 'un bloque `pegrna`, `prime_editing`, `prime_edit` o `pegRNA` con `pbs:` / `rtt:` / `rt_template:` / `edit:` / `target:` / `spacer:` / `nicking_sgrna:` / `system:`.',
        reason: 'La auditoría del pegRNA de prime editing no corre sin ese bloque y un PBS, una RTT, una edición, una diana, un espaciador o un nick con contenido.',
      }));

    rows.push(facts.baseEditorSeq
      ? entry('BaseEditorWindow', 51, EXECUTED, 0, { reason: 'Hay un bloque base_editor, base_editing, cbe o abe con un protospacer, un editor, una ventana, una posición, una edición, un PAM o una Cas.' })
      : entry('BaseEditorWindow', 51, MISSING, LOW, {
        missingField: 'base_editor',
        where: 'un bloque `base_editor`, `base_editing`, `cbe` o `abe` con `spacer:` / `protospacer:` / `editor:` / `window:` / `position:` / `edit:` / `pam:` / `cas:`.',
        reason: 'La auditoría de la ventana de un editor de bases no corre sin ese bloque y un protospacer, un editor, una ventana, una posición, una edición, un PAM o una Cas con contenido.',
      }));

    rows.push(facts.riboswitchSeq
      ? entry('RiboswitchAudit', 52, EXECUTED, 0, { reason: 'Hay un bloque riboswitch con un tipo, un mecanismo, un Kd, un rango, un aptámero, una secuencia, una plataforma o un huésped.' })
      : entry('RiboswitchAudit', 52, MISSING, LOW, {
        missingField: 'riboswitch',
        where: 'un bloque `riboswitch` con `type:` / `ligand:` / `mechanism:` / `kd:` / `dynamic_range:` / `aptamer:` / `sequence:` / `platform:` / `host:`.',
        reason: 'La auditoría de riboswitches no corre sin ese bloque y un tipo, un mecanismo, un Kd, un rango, un aptámero, una secuencia, una plataforma o un huésped con contenido.',
      }));

    rows.push(facts.geneticCodeExpansionSeq
      ? entry('GeneticCodeExpansion', 53, EXECUTED, 0, { reason: 'Hay un bloque genetic_code_expansion, amber_suppression o ncaa_incorporation con un CDS, un codón reasignado, un par, un ncAA, un huésped u otro campo reconocido.' })
      : entry('GeneticCodeExpansion', 53, MISSING, LOW, {
        missingField: 'genetic_code_expansion',
        where: 'un bloque `genetic_code_expansion`, `amber_suppression` o `ncaa_incorporation` con `cds:` / `reassigned_codon:` / `orthogonal_pair:` / `aars:` / `trna:` / `ncaa:` / `assignments:` / `host:`.',
        reason: 'La auditoría de expansión del código genético no corre sin ese bloque y un CDS, un codón reasignado, un par, un ncAA, un huésped u otro campo reconocido con contenido.',
      }));

    rows.push(facts.quorumSensingSeq
      ? entry('QuorumSensing', 54, EXECUTED, 0, { reason: 'Hay un bloque quorum_sensing, cell_signaling, cell_communication o qs con una sintasa, un receptor, una señal, un huésped u otro campo reconocido.' })
      : entry('QuorumSensing', 54, MISSING, LOW, {
        missingField: 'quorum_sensing',
        where: 'un bloque `quorum_sensing`, `cell_signaling`, `cell_communication` o `qs` con `synthase:` / `receptor:` / `signal:` / `host:` / `promoter:` / `degrader:`.',
        reason: 'La auditoría de quorum sensing no corre sin ese bloque y una sintasa, un receptor, una señal, un huésped u otro campo reconocido con contenido.',
      }));

    return rows;
  }

  function roundIndex(executed, applicable) {
    if (!applicable) return 1;
    return executed / applicable;
  }

  function sealOf(report) {
    const rows = report.inventory.map((row) => {
      const code = row.status === EXECUTED ? 'E' : row.status === MISSING ? 'S' : row.status === NOT_HOST ? 'N' : 'D';
      return row.source + '=' + code;
    }).join(',');
    return 'coverage@' + VERSION + ':' + report.executed + '/' + report.applicable + ':'
      + report.index.toFixed(3) + ':r' + report.risk + ':' + rows;
  }

  function summaryOf(executed, silent) {
    return 'Sin problemas en las ' + executed + ' comprobaciones ejecutadas; ' + silent + ' calladas.';
  }

  function buildReport(facts) {
    const inventory = inventoryOf(facts);
    const applicableRows = inventory.filter((row) => row.status !== NOT_HOST);
    const executed = applicableRows.filter((row) => row.status === EXECUTED).length;
    const applicable = applicableRows.length;
    const silent = applicable - executed;
    const notApplicable = inventory.length - applicable;
    const index = roundIndex(executed, applicable);
    const risk = applicableRows.reduce((sum, row) => sum + row.risk, 0);
    const highRisk = applicableRows.some((row) => row.status !== EXECUTED && row.risk >= HIGH);
    const warn = applicable > 0 && (index < INDEX_MIN || highRisk);
    const summary = summaryOf(executed, silent);
    return {
      version: VERSION,
      indexMin: INDEX_MIN,
      inventory,
      executed,
      applicable,
      silent,
      notApplicable,
      index,
      risk,
      warn,
      summary,
      host: { token: facts.hostToken, kind: facts.kind },
    };
  }

  const DECLARATIONS = [
    {
      field: 'sequence',
      where: 'en el circuito, `sequence nombre = "ATGC..."` o `sequence: "..."`.',
      literal: 'sequence gfp = "ATGAAACGTAAACGTAAACGTAAACGTAAACGTAAATGATAA"',
      skip: (facts) => facts.dnaLong,
    },
    {
      field: 'overlap',
      where: 'en el circuito, `overlap: "ATGC..."`.',
      literal: 'overlap: "ATGCATGCATGCATGCATGCATGC"',
      skip: (facts) => facts.overlap,
    },
    {
      field: 'organism',
      where: 'en el circuito, `organism:` (o `host:` / `codon_host:`).',
      literal: 'organism: E_coli',
      skip: (facts) => !!facts.hostToken,
    },
    {
      field: 'sequence',
      where: 'dentro de un bloque `promoter nombre { sequence: "..." }`.',
      literal: 'promoter pCov {\n  sequence: "TTGACATTTTATATTTTTACATATAAT"\n}',
      skip: (facts) => facts.promoterSeq || eukaryotic(facts),
    },
    {
      field: 'sequence',
      where: 'dentro de un bloque `terminator nombre { sequence: "..." }`.',
      literal: 'terminator tCov {\n  sequence: "AAAAACCCCCGGGGGTTTTTT"\n}',
      skip: (facts) => facts.terminatorSeq || eukaryotic(facts),
    },
    {
      field: 'sequence',
      where: 'dentro de un bloque `rbs nombre { sequence: "..." }` con la región líder y el codón de inicio.',
      literal: 'rbs rCov {\n  sequence: "GAGGTAAAAAATG"\n}',
      skip: (facts) => facts.rbsSeq || eukaryotic(facts),
    },
    {
      field: 'origin_organism',
      where: 'junto a organism o host.',
      literal: 'origin_organism: B_subtilis',
      skip: (facts) => !!facts.originName,
    },
    {
      field: 'assembly',
      where: 'un bloque `assembly { ... }`.',
      literal: 'assembly {\n  enzyme: EcoRI\n}',
      skip: (facts) => facts.assembly,
    },
    {
      field: 'synthesis',
      where: 'un bloque `synthesis { ... }`.',
      literal: 'synthesis {\n}',
      skip: (facts) => facts.synthesis,
    },
    {
      field: 'doe',
      where: 'un bloque `doe { ... }`.',
      literal: 'doe {\n}',
      skip: (facts) => facts.doe,
    },
    {
      field: 'evo',
      where: 'un bloque `evo { ... }`.',
      literal: 'evo {\n}',
      skip: (facts) => facts.evo,
    },
    {
      field: 'passport',
      where: 'un bloque `passport nombre { ... }`.',
      literal: 'passport parte {\n  host: E_coli\n}',
      skip: (facts) => facts.passport,
    },
    {
      field: 'bench',
      where: 'un bloque `bench { ... }`.',
      literal: 'bench {\n}',
      skip: (facts) => facts.bench,
    },
    {
      field: 'synbio.lock',
      where: 'una línea `synbio.lock` antes del JSON del candado.',
      literal: 'synbio.lock',
      skip: (facts) => facts.lock,
    },
    {
      field: 'library',
      where: 'un bloque `library { ... }`.',
      literal: 'library {\n  scheme: NNK\n}',
      skip: (facts) => facts.library,
    },
    {
      field: 'readout',
      where: 'un bloque `readout { ... }`.',
      literal: 'readout {\n  reporter: sfGFP\n}',
      skip: (facts) => facts.readout,
    },
    {
      field: 'medium',
      where: 'junto a la cepa, `medium:` o `growth_medium:`.',
      literal: 'medium: M9',
      skip: (facts) => facts.nutrition,
    },
    {
      field: 'reagents',
      where: 'un bloque `reagents { ... }`.',
      literal: 'reagents {\n}',
      skip: (facts) => facts.reagents,
    },
    {
      field: 'protocol',
      where: 'un bloque `protocol { ... }`.',
      literal: 'protocol {\n}',
      skip: (facts) => facts.protocol,
    },
    {
      field: 'golden_gate',
      where: 'un bloque `golden_gate { junction nombre: ACGT }`.',
      literal: 'golden_gate {\n  junction entry: TGCC\n}',
      skip: (facts) => facts.goldenGate,
    },
    {
      field: 'spacer',
      where: 'dentro de un bloque `sgrna`, `grna` o `crispr` con `spacer:`, `guide:`, `sequence:` o `data:`.',
      literal: 'sgrna gCov {\n  spacer: "GGGCGAGGAGCTGTTCACCG"\n}',
      skip: (facts) => facts.crisprSeq,
    },
    {
      field: 'fusion',
      where: 'un bloque `fusion` con `cds:`, `linker:`, `tag:`, `part:`, `domain:`, `segment:`, `peptide2a:` o `2a:`.',
      literal: 'fusion fCov {\n  domain: aa:MKTLLL\n  linker: aa:GGGGS\n}',
      skip: (facts) => facts.fusionSeq,
    },
    {
      field: 'pcr',
      where: 'un bloque `pcr` o `primers` con `forward:`, `reverse:` o `primer:`.',
      literal: 'pcr pCov {\n  forward: "ATGGTGAGCAAGGGCGAGGA"\n}',
      skip: (facts) => facts.primerSeq,
    },
    {
      field: 'mutagenesis',
      where: 'un bloque `mutagenesis`, `saturation` o `degenerate` con `site:`, `codon:` o `codons:`.',
      literal: 'mutagenesis mCov {\n  site: "NDT"\n}',
      skip: (facts) => facts.degenerateSeq,
    },
    {
      field: 'synthesis',
      where: 'un bloque `synthesis`, `gblock` o `gene_synthesis` con `sequence:`, `seq:`, `dna:`, `data:`, `fragment:` o `insert:`.',
      literal: 'synthesis {\n  sequence: "AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAATAGGAACGCATATACCGGTAATTCTATGATTTACGGGTTGGCTGAGCGCCCCCTCAGTCTCGTAGAAGACACCGCGTCTG"\n}',
      skip: (facts) => facts.synthesisSeq,
    },
    {
      field: 'homology',
      where: 'un bloque `homology`, `hdr`, `knockin` o `recombineering` con `left:` / `left_arm:` / `ha_left:` / `arm_5:` y `right:` / `right_arm:` / `ha_right:` / `arm_3:`.',
      literal: 'homology {\n  left: "AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAA"\n  right: "TAGGAACGCATATACCGGTAATTCTATGATTTACGGGTTG"\n}',
      skip: (facts) => facts.homologySeq,
    },
    {
      field: 'secretion',
      where: 'un bloque `secretion`, `signal`, `signal_peptide` o `export` con `peptide:` / `signal:` / `protein:` / `cargo:` / `mature:`.',
      literal: 'secretion {\n  peptide: "MKKLLLLLLLLAAAQA"\n  pathway: sec\n}',
      skip: (facts) => facts.signalSeq,
    },
    {
      field: 'digest',
      where: 'un bloque `digest`, `restriction`, `restriction_digest` o `cloning_digest` con `enzymes:` / `enzyme:` / `enzyme_5:` / `enzyme_3:` y `insert:` / `fragment:` / `sequence:`.',
      literal: 'digest {\n  enzymes: EcoRI, BamHI\n  insert: "GAATTCAAAACCCCTTTTGGGGAAAACCCCGGATCC"\n  flanking: included\n}',
      skip: (facts) => facts.digestSeq,
    },
    {
      field: 'mrna',
      where: 'un bloque `mrna`, `ivt`, `in_vitro_transcription` o `transcript` con `sequence:` / `transcript:` / `template:` / `orf:` / `utr5:` / `utr3:`.',
      literal: 'mrna {\n  promoter: T7\n  sequence: "GGGCUAGCGUUUAAACUUAAGCUUGCCACCAUGGCUAAACCCUUUGGGAAAUAGGCUAGCUAGCUAGCUAGCUAGCUAGAATTC"\n  polya: 110\n  linearization: EcoRI\n}',
      skip: (facts) => facts.mrnaSeq,
    },
    {
      field: 'optics',
      where: 'un bloque `optics`, `fluorescence_panel` o `panel`, o dos reporteros fluorescentes conocidos coexpresados.',
      literal: 'optics {\n  reporters: mTagBFP2, mCherry\n}',
      skip: (facts) => facts.opticsSeq,
    },
    {
      field: 'disulfide',
      where: 'un bloque `disulfide`, `redox`, `cysteine` u `oxidative_folding` con `sequence:` / `protein:` / `cds:` o `bonds:` / `pairs:` / `linker:`.',
      literal: 'disulfide {\n  protein: "ACDEFGHIKLMNPQRSTVWY"\n  host: SHuffle T7 Express\n  compartment: cytoplasm\n}',
      skip: (facts) => facts.disulfideSeq,
    },
    {
      field: 'cleavage',
      where: 'un bloque `cleavage`, `protease`, `tag_removal` o `ndegron` con `protease:` / `site:` / `cargo:` / `sequence:` / `p1_prime:` / `spacer:`.',
      literal: 'cleavage {\n  protease: TEV\n  site: ENLYFQ\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  host: E. coli\n}',
      skip: (facts) => facts.ndegronSeq,
    },
    {
      field: 'viral',
      where: 'un bloque `viral`, `viral_vector`, `aav`, `scaav`, `lentivirus` o `retrovirus` con `payload_bp:` / `sequence:` / `type:` / `elements:` / `stuffer:` / `cloning_strain:`.',
      literal: 'aav {\n  payload_bp: 3200\n  backbone_bp: 5200\n  cloning_strain: Stbl3\n  cloning_temp: 30\n  elements: ITR, CMV, GFP\n}',
      skip: (facts) => facts.viralSeq,
    },
    {
      field: 'tx_tl',
      where: 'un bloque `tx_tl`, `txtl`, `cell_free` o `cellfree` con `system:` / `template:` / `sequence:` / `promoter:` / `protection:` / `temp:`.',
      literal: 'tx_tl {\n  system: myTXTL\n  template: circular\n  promoter: J23100\n  terminator: B0015\n  temp: 29\n}',
      skip: (facts) => facts.txtlSeq,
    },
    {
      field: 'intein',
      where: 'un bloque `intein`, `intein_splicing`, `self_cleavage` o `split_intein` con `intein:` / `mode:` / `sequence:` / `c_extein:` / `plus1:` / `n_intein:` / `inducer:` / `temp:`.',
      literal: 'intein iCov {\n  intein: Mxe GyrA\n  mode: c_cleavage\n  c_extein: CFN\n  inducer: DTT\n}',
      skip: (facts) => facts.inteinSeq,
    },
    {
      field: 'transcript_fidelity',
      where: 'un bloque `transcript_fidelity`, `mrna_fidelity` o `eukaryotic_cassette` con una secuencia, o un huésped eucariota con un casete.',
      literal: 'transcript_fidelity tCov {\n  host: HEK293\n  sequence: "ATGGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCTAA"\n}',
      skip: (facts) => facts.transcriptStatus === 'EXECUTED' || facts.transcriptStatus === 'NOT_HOST',
    },
    {
      field: 'glycosylation',
      where: 'un bloque `glycosylation`, `n_glycan`, `sequon` o `nglycosylation` con `sequence:` / `protein:` / `host:` / `sites:` / `tag:` / `required:`.',
      literal: 'glycosylation gCov {\n  host: HEK293\n  sequence: "MKTAYIAKQRQISFVKSHFSRQ"\n}',
      skip: (facts) => facts.nGlycanSeq,
    },
    {
      field: 'toehold',
      where: 'un bloque `toehold`, `toehold_switch`, `toehold_sensor` o `riboregulator_toehold` con `switch:` / `sequence:` / `rna:` / `trigger:` / `toehold:` / `linker:` / `cds:`.',
      literal: 'toehold_switch tCov {\n  switch: "GGGAAACCCUUUAACCUUGGCCAACCUUGGAGGAGGAUGCCAAGGUUGG"\n  toehold: 12\n}',
      skip: (facts) => facts.toeholdSeq,
    },
    {
      field: 'recombinase',
      where: 'un bloque `recombinase`, `integrase`, `landing_pad`, `rmce` o `site_recombination` con `enzyme:` / `attB:` / `attP:` / `lox:` / `frt:` / `operation:`.',
      literal: 'integrase rCov {\n  enzyme: Bxb1\n  operation: integration\n  attB: GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATCAT\n  attP: GGTTTGTCTGGTCAACCACCGCGGTCTCAGTGGTGTACGGTACAAACC\n}',
      skip: (facts) => facts.recombinaseSeq,
    },
    {
      field: 'hammerhead',
      where: 'un bloque `hammerhead`, `hammerhead_ribozyme`, `ribozyme_hammerhead` o `hhr` con `sequence:` / `rna:` / `ribozyme:` / `substrate:` / `cleavage:` / `stem1:`.',
      literal: 'hammerhead hCov {\n  sequence: "GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC"\n  cleavage: GUC\n}',
      skip: (facts) => facts.hammerheadSeq,
    },
    {
      field: 'pegrna',
      where: 'un bloque `pegrna`, `prime_editing`, `prime_edit` o `pegRNA` con `pbs:` / `rtt:` / `edit:` / `target:` / `spacer:`.',
      literal: 'pegrna pCov {\n  spacer: "GGCCCAGACTGAGCACGTGA"\n  pbs: "CGTGCTCAGTCTG"\n  rtt: "ACGTACATCA"\n  target: "GGCCCAGACTGAGCACGTGATGGACGTACGTA"\n  edit: "TGT"\n}',
      skip: (facts) => facts.pegRnaSeq,
    },
    {
      field: 'base_editor',
      where: 'un bloque `base_editor`, `base_editing`, `cbe` o `abe` con `spacer:` / `editor:` / `window:` / `position:` / `edit:` / `pam:` / `cas:`.',
      literal: 'cbe beCov {\n  editor: BE4max\n  spacer: "TTTATTCGTGGATTTATTTA"\n  position: 7\n  cas: SpCas9\n  pam: NGG\n}',
      skip: (facts) => facts.baseEditorSeq,
    },
    {
      field: 'riboswitch',
      where: 'un bloque `riboswitch` con `type:` / `mechanism:` / `kd:` / `dynamic_range:` / `aptamer:` / `sequence:` / `platform:`.',
      literal: 'riboswitch rCov {\n  type: "theophylline"\n  mechanism: "translational_ON"\n  kd: 0.1\n  dynamic_range: 20\n}',
      skip: (facts) => facts.riboswitchSeq,
    },
    {
      field: 'genetic_code_expansion',
      where: 'un bloque `genetic_code_expansion`, `amber_suppression` o `ncaa_incorporation` con `cds:` / `reassigned_codon:` / `ncaa:` / `host:`.',
      literal: 'genetic_code_expansion gceCov {\n  cds: "ATGAAATAGGCCTAA"\n  reassigned_codon: TAG\n  ncaa: pAzF\n  orthogonal_pair: "Mj-TyrRS/tRNA"\n  host: E_coli\n  rf1_deleted: true\n}',
      skip: (facts) => facts.geneticCodeExpansionSeq,
    },
    {
      field: 'quorum_sensing',
      where: 'un bloque `quorum_sensing`, `cell_signaling`, `cell_communication` o `qs` con `synthase:` / `receptor:` / `signal:` / `host:` / `promoter:`.',
      literal: 'quorum_sensing qCov {\n  synthase: LuxI\n  receptor: LuxR\n  signal: 3-oxo-C6-HSL\n  promoter: pLux\n  host: E_coli\n}',
      skip: (facts) => facts.quorumSensingSeq,
    },
    {
      field: 'inducer',
      where: 'junto al promotor, `inducer:` o `strain:`.',
      literal: 'inducer: IPTG',
      skip: (facts) => facts.inductionContext,
    },
    {
      field: 'origin',
      where: 'en el plásmido, `origin:` y `marker:`.',
      literal: 'origin: pUC\nmarker: AmpR',
      skip: (facts) => facts.plasmid,
    },
    {
      field: 'copy_number',
      where: 'en el circuito, `copy_number: N`.',
      literal: 'copy_number: 20',
      skip: (facts) => facts.estimated >= 500,
    },
    {
      field: 'promoter',
      where: 'en el circuito, `promoter: nombre`.',
      literal: 'promoter: pTet',
      skip: (facts) => facts.promoters.length > 0 || facts.arrow,
    },
  ];

  function insertDeclaration(source, declaration) {
    const literal = String(declaration && (declaration.literal || declaration) || '').replace(/^\n+/, '');
    const base = typeof source === 'string' ? source : '';
    if (!base.trim()) return literal.endsWith('\n') ? literal : literal + '\n';
    return base.replace(/\s*$/, '') + '\n' + literal + (literal.endsWith('\n') ? '' : '\n');
  }

  function executedSet(report) {
    return new Set(report.inventory.filter((row) => row.status === EXECUTED).map((row) => row.source));
  }

  function declarationsFor(source, options, report) {
    const riskOf = new Map(report.inventory.map((row) => [row.source, row.risk]));
    let current = typeof source === 'string' ? source : '';
    let facts = parseFacts(current, options);
    const remaining = new Set(report.inventory.filter((row) => row.status !== EXECUTED && row.status !== NOT_HOST).map((row) => row.source));
    const chosen = [];
    for (let round = 0; round < 8 && remaining.size; round += 1) {
      let best = null;
      DECLARATIONS.forEach((candidate, index) => {
        if (candidate.skip(facts)) return;
        const nextText = insertDeclaration(current, candidate);
        const next = buildReport(parseFacts(nextText, options));
        const gained = [];
        next.inventory.forEach((row) => {
          if (row.status === EXECUTED && remaining.has(row.source) && !executedSet(report).has(row.source) && !executedSet(buildReport(parseFacts(current, options))).has(row.source)) {
            gained.push(row.source);
          }
        });
        if (!gained.length) return;
        const score = gained.reduce((sum, id) => sum + (riskOf.get(id) || 0), 0);
        if (!best || score > best.score || (score === best.score && gained.length > best.gained.length) || (score === best.score && gained.length === best.gained.length && index < best.index)) {
          best = { candidate, gained, score, index };
        }
      });
      if (!best || best.score <= 0) break;
      chosen.push({
        field: best.candidate.field,
        literal: best.candidate.literal,
        where: best.candidate.where,
        unlocks: best.gained.slice(),
      });
      best.gained.forEach((id) => remaining.delete(id));
      current = insertDeclaration(current, best.candidate);
      facts = parseFacts(current, options);
    }
    return chosen;
  }

  function messages(report) {
    const fields = (report.declarations || []).slice(0, 4).map((item) => item.field).join(', ');
    const warning = 'W-COV: índice ' + report.index.toFixed(3) + ' (' + report.executed + '/' + report.applicable
      + '). ' + report.summary + ' El silencio no es un pase.'
      + (fields ? ' Declarar: ' + fields + '.' : '')
      + ' No es una validación de laboratorio.';
    const info = 'I-COV: ' + report.summary + ' ' + report.notApplicable + ' no aplicables al huésped.';
    return { warning, info };
  }

  function evaluate(input, options) {
    const facts = parseFacts(input, options || null);
    const report = buildReport(facts);
    const opt = options || null;
    report.declarations = opt && opt.suggest === false ? [] : declarationsFor(typeof input === 'string' ? input : '', opt, report);
    const text = messages(report);
    report.warning = report.warn ? text.warning : '';
    report.info = text.info;
    report.seal = sealOf(report);
    return report;
  }

  function seal(report) {
    if (report && typeof report.seal === 'string' && report.inventory) return report.seal;
    if (report && Array.isArray(report.inventory)) return sealOf(report);
    return sealOf(evaluate(report));
  }

  return {
    VERSION,
    INDEX_MIN,
    EXECUTED,
    MISSING,
    NOT_HOST,
    NO_DATA,
    evaluate,
    seal,
    insertDeclaration,
    parseFacts,
  };
});
