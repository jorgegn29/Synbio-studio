/* ============================================================================
   SynBio Studio — Biological Diff / Merge Engine
   
   Professional-grade structural diff & biology-aware merge for genetic circuits.

   Features:
   ① Structural diff — compares genetic circuit topology, NOT text
     – Part-level alignment via Longest Common Subsequence (LCS)
     – Detects: insertions, deletions, replacements, reorderings, parameter changes
     – Organism / promoter / terminator / RBS / gene / overlap changes
   ② Visual SBOL diff renderer — Canvas-based side-by-side circuit diagrams
     – Uses SBOL Visual 3.0 glyphs (same palette as circuit-canvas.js)
     – Color-coded: green = added, red = removed, amber = modified, grey = unchanged
   ③ Biology-aware merge — NOT text concatenation
     – Promoter–organism re-verification (σ70 vs eukaryotic, T7 needs DE3, etc.)
     – Overlaps re-check (Gibson Tm via SantaLucia NN model)
     – Part ordering integrity (promoter→RBS→CDS→terminator)
     – Plasmid size re-estimation post-merge
     – Conflict classification: SAFE / WARNING / INCOMPATIBLE
   ④ Version snapshot system — store named snapshots of circuit code

   All biological validation reuses data from BioDiagnostics engine when available.

   References:
   – Shetty RP, Endy D, Knight TF. Engineering BioBrick vectors from BioBrick
     parts. J Biol Eng 2:5 (2008) — part ordering conventions
   – SBOL Visual 3.0, Myers CJ et al. ACS Synth Biol 10(6):1499-1506 (2021)
   – SantaLucia J Jr., PNAS 95:1460-1465 (1998) — Tm calculation
   – Gibson DG et al., Nat Methods 6:343-345 (2009) — overlap assembly
   ============================================================================ */
'use strict';

window.BioDiff = (function () {

  /* ═══════════════════════════════════════════════════════════════════════
     §1 — CONSTANTS & SBOL GLYPH PALETTE (mirrors circuit-canvas.js)
     ═══════════════════════════════════════════════════════════════════════ */
  const DIFF_COLORS = {
    added:     { fill: 'rgba(63,185,80,0.25)',  stroke: '#3fb950', text: '#3fb950' },
    removed:   { fill: 'rgba(248,81,73,0.20)',  stroke: '#f85149', text: '#f85149' },
    modified:  { fill: 'rgba(210,153,34,0.22)', stroke: '#d29922', text: '#d29922' },
    unchanged: { fill: 'rgba(139,148,158,0.08)',stroke: '#484f58', text: '#8b949e' },
    conflict:  { fill: 'rgba(188,140,255,0.20)',stroke: '#bc8cff', text: '#bc8cff' },
  };

  const PART_GLYPHS = {
    promoter:   { color: '#3fb950', label: 'Promoter',   w: 50, h: 36 },
    rbs:        { color: '#58a6ff', label: 'RBS',         w: 28, h: 36 },
    cds:        { color: '#d29922', label: 'CDS',         w: 72, h: 36 },
    gene:       { color: '#d29922', label: 'Gene',        w: 72, h: 36 },
    terminator: { color: '#f85149', label: 'Terminator',  w: 28, h: 36 },
    operator:   { color: '#bc8cff', label: 'Operator',    w: 28, h: 36 },
    reporter:   { color: '#3fb950', label: 'Reporter',    w: 64, h: 36 },
    origin:     { color: '#8b949e', label: 'ORI',         w: 32, h: 36 },
  };

  // Canonical part ordering in a transcription unit (Shetty et al. 2008)
  const CANONICAL_ORDER = ['promoter', 'operator', 'rbs', 'cds', 'gene', 'reporter', 'terminator'];

  const RISK_LEVELS = {
    safe: 0,
    warning: 1,
    high: 2,
    incompatible: 3,
  };

  const BIOSAFETY_ORDER = {
    BSL1: 1,
    BSL2: 2,
    BSL3: 3,
    BSL4: 4,
  };

  /* ═══════════════════════════════════════════════════════════════════════
     §2 — VERSION SNAPSHOT SYSTEM
     Store named snapshots of circuit code for later diff/merge.
     ═══════════════════════════════════════════════════════════════════════ */
  const _snapshots = new Map(); // name → { code, timestamp, parsed }

  function saveSnapshot(name, code) {
    const parsed = _parseCircuitFull(code);
    _snapshots.set(name, {
      code: code,
      timestamp: Date.now(),
      parsed: parsed,
    });
    return parsed;
  }

  function getSnapshot(name) {
    return _snapshots.get(name) || null;
  }

  function listSnapshots() {
    const list = [];
    _snapshots.forEach((val, key) => {
      list.push({
        name: key,
        timestamp: val.timestamp,
        blockCount: val.parsed.blocks.length,
        partCount: val.parsed.blocks.reduce((s, b) => s + b.parts.length, 0),
      });
    });
    list.sort((a, b) => b.timestamp - a.timestamp);
    return list;
  }

  function deleteSnapshot(name) {
    return _snapshots.delete(name);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §3 — ENHANCED CIRCUIT PARSER
     Extracts structured circuit topology for diff comparison.
     Builds on parseBlocks from BioDiagnostics when available, but
     adds part ordering, parameter extraction, and sequence hashing.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Parse full circuit code into a normalized structure for diffing.
   * @param {string} code — BioScript source
   * @returns {{ blocks: CircuitBlock[], globals: object }}
   */
  function _parseCircuitFull(code) {
    if (!code || typeof code !== 'string') {
      return { blocks: [], globals: {} };
    }

    const blocks = [];
    const lines = code.split('\n');
    let cur = null;
    let depth = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const blockStart = line.match(/^\s*(circuit|device|pathway|module)\s+(\w+)\s*\{/i);
      if (blockStart && depth === 0) {
        cur = {
          type: blockStart[1].toLowerCase(),
          name: blockStart[2],
          startLine: i + 1,
          endLine: i + 1,
          organism: null,
          biosafety: null,
          parts: [],        // ordered list of { role, name, line, params }
          sequences: {},     // name → sequence string
          overlaps: [],      // overlap regions
          connections: [],   // regulatory connections
          parameters: {},    // key → value numeric parameters
          raw: '',
        };
        depth = 1;
      } else if (cur) {
        for (const ch of line) {
          if (ch === '{') depth++;
          if (ch === '}') depth--;
        }
        if (depth <= 0) {
          cur.endLine = i + 1;
          cur.raw = lines.slice(cur.startLine - 1, cur.endLine).join('\n');
          _extractParts(cur, lines);
          blocks.push(cur);
          cur = null;
          depth = 0;
        }
      }
    }
    if (cur) {
      cur.endLine = lines.length;
      cur.raw = lines.slice(cur.startLine - 1, cur.endLine).join('\n');
      _extractParts(cur, lines);
      blocks.push(cur);
    }

    // Global-level info
    const globals = {};
    const orgGlobal = code.match(/organism\s*:\s*(\S+)/i);
    if (orgGlobal) globals.organism = orgGlobal[1].replace(/[",;]/g, '');

    return { blocks, globals };
  }

  /**
   * Extract ordered parts and metadata from a circuit block.
   */
  function _extractParts(block, allLines) {
    const partPatterns = [
      { re: /\bpromoter\b\s*(?::|=)?\s*(\w+)/i,   role: 'promoter' },
      { re: /\brbs\b\s*(?::|=)?\s*(\w+)/i,        role: 'rbs' },
      { re: /\bgene\b\s+(\w+)/i,                   role: 'gene' },
      { re: /\bcds\b\s*(?::|=)?\s*(\w+)/i,        role: 'cds' },
      { re: /\bterminator\b\s*(?::|=)?\s*(\w+)/i, role: 'terminator' },
      { re: /\boperator\b\s*(?::|=)?\s*(\w+)/i,   role: 'operator' },
      { re: /\breporter\b\s*(?::|=)?\s*(\w+)/i,   role: 'reporter' },
      { re: /\borigin\b\s*(?::|=)?\s*(\w+)/i,     role: 'origin' },
    ];

    for (let i = block.startLine - 1; i < block.endLine; i++) {
      const line = (allLines[i] || '').replace(/\/\/.*$/, '').trim();

      // Organism
      const orgM = line.match(/organism\s*:\s*(\S+)/i);
      if (orgM) block.organism = orgM[1].replace(/[",;]/g, '');

      // Biosafety
      const bslM = line.match(/biosafety\s*:\s*(\S+)/i);
      if (bslM) block.biosafety = bslM[1].replace(/[",;]/g, '');

      // Parts (ordered by appearance in code)
      for (const pp of partPatterns) {
        const m = line.match(pp.re);
        if (m) {
          block.parts.push({
            role: pp.role,
            name: m[1].replace(/[",;]/g, ''),
            line: i + 1,
            params: _extractInlineParams(line),
          });
        }
      }

      // Sequence literals
      const seqM = line.match(/sequence\s+(\w+)\s*=\s*"([ACGTacgt]+)"/i);
      if (seqM) {
        block.sequences[seqM[1]] = seqM[2].toUpperCase();
      }

      // Overlap regions (Gibson Assembly)
      const ovM = line.match(/overlap\s*:\s*"([ACGTacgt]+)"/i);
      if (ovM) block.overlaps.push(ovM[1].toUpperCase());

      // Regulatory connections
      const connM = line.match(/(represses|activates|inhibits|induces)\s*:\s*(\w+)/i);
      if (connM) {
        block.connections.push({
          type: connM[1].toLowerCase(),
          source: null,
          target: connM[2],
          line: i + 1,
        });
      }

      const arrowConn = line.match(/(\w+)\s*(->|~>|=>|⊣)\s*(\w+)/);
      if (arrowConn) {
        block.connections.push({
          type: arrowConn[2] === '~>' || arrowConn[2] === '⊣' ? 'represses' : 'activates',
          source: arrowConn[1],
          target: arrowConn[3],
          line: i + 1,
        });
      }

      // Numeric parameters
      const paramM = line.match(/(\w+)\s*=\s*([0-9.]+)\s*(nM|uM|mM|copies|min|hr|°C)?/i);
      if (paramM && !seqM) {
        block.parameters[paramM[1]] = {
          value: parseFloat(paramM[2]),
          unit: paramM[3] || '',
        };
      }
    }
  }

  /**
   * Extract inline parameters from a single line like "promoter: pTet strength=0.8"
   */
  function _extractInlineParams(line) {
    const params = {};
    const re = /(\w+)\s*=\s*([0-9.eE+-]+)/g;
    let m;
    while ((m = re.exec(line)) !== null) {
      params[m[1]] = parseFloat(m[2]);
    }
    return params;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §4 — STRUCTURAL DIFF ALGORITHM
     Part-level alignment using Longest Common Subsequence (LCS), then
     classification of each part as added/removed/modified/unchanged.
     Works at the block level (matching blocks by name) and within each
     block at the part level.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Compute full structural diff between two parsed circuits.
   * @param {{ blocks, globals }} left  — "before" (v1)
   * @param {{ blocks, globals }} right — "after"  (v2)
   * @returns {DiffResult}
   */
  function structuralDiff(left, right) {
    const result = {
      globalChanges: [],
      blockDiffs: [],       // per-block diff details
      summary: { added: 0, removed: 0, modified: 0, unchanged: 0 },
      timestamp: Date.now(),
    };

    // 1) Global-level changes
    if ((left.globals.organism || '') !== (right.globals.organism || '')) {
      result.globalChanges.push({
        field: 'organism',
        left: left.globals.organism || '(none)',
        right: right.globals.organism || '(none)',
        severity: 'warning',
      });
    }

    // 2) Match blocks by name (fuzzy: case-insensitive)
    const leftMap = new Map();
    left.blocks.forEach(b => leftMap.set(b.name.toLowerCase(), b));
    const rightMap = new Map();
    right.blocks.forEach(b => rightMap.set(b.name.toLowerCase(), b));

    const allNames = new Set([...leftMap.keys(), ...rightMap.keys()]);

    for (const name of allNames) {
      const lb = leftMap.get(name);
      const rb = rightMap.get(name);

      if (!lb && rb) {
        // Entire block added
        result.blockDiffs.push({
          blockName: rb.name,
          blockType: rb.type,
          status: 'added',
          leftBlock: null,
          rightBlock: rb,
          partDiffs: rb.parts.map(p => ({ status: 'added', left: null, right: p })),
          metaChanges: [],
        });
        result.summary.added += rb.parts.length;
      } else if (lb && !rb) {
        // Entire block removed
        result.blockDiffs.push({
          blockName: lb.name,
          blockType: lb.type,
          status: 'removed',
          leftBlock: lb,
          rightBlock: null,
          partDiffs: lb.parts.map(p => ({ status: 'removed', left: p, right: null })),
          metaChanges: [],
        });
        result.summary.removed += lb.parts.length;
      } else {
        // Block exists on both sides — diff parts within it
        const bd = _diffBlock(lb, rb);
        result.blockDiffs.push(bd);
        result.summary.added += bd.partDiffs.filter(d => d.status === 'added').length;
        result.summary.removed += bd.partDiffs.filter(d => d.status === 'removed').length;
        result.summary.modified += bd.partDiffs.filter(d => d.status === 'modified').length;
        result.summary.unchanged += bd.partDiffs.filter(d => d.status === 'unchanged').length;
      }
    }

    return result;
  }

  /**
   * Diff two blocks that share the same name.
   * Uses LCS on the part identity arrays for optimal alignment.
   */
  function _diffBlock(lb, rb) {
    const bd = {
      blockName: lb.name,
      blockType: lb.type,
      status: 'modified',
      leftBlock: lb,
      rightBlock: rb,
      partDiffs: [],
      metaChanges: [],
      connectionChanges: [],
      parameterChanges: [],
      sequenceChanges: [],
    };

    // 1) Metadata changes
    if ((lb.organism || '') !== (rb.organism || '')) {
      bd.metaChanges.push({
        field: 'organism',
        left: lb.organism || '(none)',
        right: rb.organism || '(none)',
        severity: 'critical',   // organism change is biologically significant
      });
    }
    if ((lb.biosafety || '') !== (rb.biosafety || '')) {
      bd.metaChanges.push({
        field: 'biosafety',
        left: lb.biosafety || '(none)',
        right: rb.biosafety || '(none)',
        severity: 'warning',
      });
    }

    // 2) Part-level diff via LCS
    const leftKeys = lb.parts.map(p => _partKey(p));
    const rightKeys = rb.parts.map(p => _partKey(p));
    const alignment = _lcsAlignment(leftKeys, rightKeys);

    for (const entry of alignment) {
      if (entry.type === 'match') {
        const lp = lb.parts[entry.leftIdx];
        const rp = rb.parts[entry.rightIdx];
        // Check if parameters changed even though identity matches
        const paramDiff = _diffParams(lp.params, rp.params);
        if (paramDiff.length > 0) {
          bd.partDiffs.push({
            status: 'modified',
            left: lp,
            right: rp,
            paramChanges: paramDiff,
          });
        } else {
          bd.partDiffs.push({ status: 'unchanged', left: lp, right: rp });
        }
      } else if (entry.type === 'insert') {
        bd.partDiffs.push({ status: 'added', left: null, right: rb.parts[entry.rightIdx] });
      } else if (entry.type === 'delete') {
        bd.partDiffs.push({ status: 'removed', left: lb.parts[entry.leftIdx], right: null });
      }
    }

    // 3) Connection changes
    const leftConns = new Set(lb.connections.map(_connKey));
    const rightConns = new Set(rb.connections.map(_connKey));
    for (const c of rb.connections) {
      if (!leftConns.has(_connKey(c))) {
        bd.connectionChanges.push({ status: 'added', connection: c });
      }
    }
    for (const c of lb.connections) {
      if (!rightConns.has(_connKey(c))) {
        bd.connectionChanges.push({ status: 'removed', connection: c });
      }
    }

    // 4) Sequence changes
    const allSeqNames = new Set([...Object.keys(lb.sequences), ...Object.keys(rb.sequences)]);
    for (const sn of allSeqNames) {
      const ls = lb.sequences[sn];
      const rs = rb.sequences[sn];
      if (!ls && rs) {
        bd.sequenceChanges.push({ name: sn, status: 'added', left: null, right: rs });
      } else if (ls && !rs) {
        bd.sequenceChanges.push({ name: sn, status: 'removed', left: ls, right: null });
      } else if (ls !== rs) {
        bd.sequenceChanges.push({
          name: sn, status: 'modified',
          left: ls, right: rs,
          editDistance: _seqEditDistance(ls, rs),
          gcLeft: _gcContent(ls),
          gcRight: _gcContent(rs),
        });
      }
    }

    // 5) Parameter changes at block level
    const allParamNames = new Set([
      ...Object.keys(lb.parameters),
      ...Object.keys(rb.parameters),
    ]);
    for (const pn of allParamNames) {
      const lv = lb.parameters[pn];
      const rv = rb.parameters[pn];
      if (!lv && rv) {
        bd.parameterChanges.push({ name: pn, status: 'added', left: null, right: rv });
      } else if (lv && !rv) {
        bd.parameterChanges.push({ name: pn, status: 'removed', left: lv, right: null });
      } else if (lv.value !== rv.value || lv.unit !== rv.unit) {
        bd.parameterChanges.push({ name: pn, status: 'modified', left: lv, right: rv });
      }
    }

    // Check if actually unchanged
    const hasChanges =
      bd.metaChanges.length > 0 ||
      bd.partDiffs.some(d => d.status !== 'unchanged') ||
      bd.connectionChanges.length > 0 ||
      bd.sequenceChanges.length > 0 ||
      bd.parameterChanges.length > 0;

    if (!hasChanges) bd.status = 'unchanged';

    return bd;
  }

  /** Part identity key: role + name (case-insensitive) */
  function _partKey(p) {
    return `${p.role}::${p.name.toLowerCase()}`;
  }

  /** Connection identity key */
  function _connKey(c) {
    return `${c.source || ''}::${c.type}::${c.target.toLowerCase()}`;
  }

  /**
   * LCS-based alignment producing a sequence of match/insert/delete ops.
   * Time: O(m×n) where m, n are the part counts.
   */
  function _lcsAlignment(left, right) {
    const m = left.length;
    const n = right.length;

    // Build LCS table
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (left[i - 1] === right[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
      }
    }

    // Backtrack to produce alignment
    const ops = [];
    let i = m, j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && left[i - 1] === right[j - 1]) {
        ops.push({ type: 'match', leftIdx: i - 1, rightIdx: j - 1 });
        i--; j--;
      } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
        ops.push({ type: 'insert', rightIdx: j - 1 });
        j--;
      } else {
        ops.push({ type: 'delete', leftIdx: i - 1 });
        i--;
      }
    }
    ops.reverse();
    return ops;
  }

  /** Diff two param objects */
  function _diffParams(a, b) {
    const changes = [];
    const allKeys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    for (const k of allKeys) {
      const av = (a || {})[k];
      const bv = (b || {})[k];
      if (av === undefined && bv !== undefined) {
        changes.push({ param: k, left: null, right: bv, status: 'added' });
      } else if (av !== undefined && bv === undefined) {
        changes.push({ param: k, left: av, right: null, status: 'removed' });
      } else if (av !== bv) {
        changes.push({ param: k, left: av, right: bv, status: 'modified' });
      }
    }
    return changes;
  }

  /** GC content percentage */
  function _gcContent(seq) {
    if (!seq) return 0;
    const gc = (seq.match(/[GC]/gi) || []).length;
    return Math.round((gc / seq.length) * 1000) / 10;
  }

  /**
   * Approximate edit distance for DNA sequences (band-limited Levenshtein).
   * Uses banded approach for sequences > 500 bp to keep O(n × bandwidth).
   */
  function _seqEditDistance(a, b) {
    if (!a || !b) return Math.max((a || '').length, (b || '').length);
    const m = a.length, n = b.length;
    // For very long sequences, use a banded approach
    const BAND = Math.min(200, Math.max(m, n));
    if (m > 1000 || n > 1000) {
      // Approximate: count mismatches in aligned region + length difference
      const minLen = Math.min(m, n);
      let mismatches = 0;
      for (let i = 0; i < minLen; i++) {
        if (a[i] !== b[i]) mismatches++;
      }
      return mismatches + Math.abs(m - n);
    }
    // Standard Levenshtein for shorter sequences
    const dp = Array.from({ length: m + 1 }, (_, i) => {
      const row = new Array(n + 1);
      row[0] = i;
      return row;
    });
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + cost
        );
      }
    }
    return dp[m][n];
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §5 — BIOLOGY-AWARE MERGE
     Merge two versions with biological integrity verification.
     NOT text concatenation — validates the merged result.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Merge two circuit versions with biological validation.
   * Attempts automatic merge where safe; flags conflicts where biology disagrees.
   *
   * @param {string} baseCode   — common ancestor code (or empty)
   * @param {string} leftCode   — version A
   * @param {string} rightCode  — version B
   * @returns {MergeResult}
   */
  function bioMerge(baseCode, leftCode, rightCode) {
    const base  = _parseCircuitFull(baseCode || '');
    const left  = _parseCircuitFull(leftCode);
    const right = _parseCircuitFull(rightCode);

    const result = {
      merged: null,          // merged code string (null if unresolvable)
      conflicts: [],         // list of merge conflicts with biological context
      warnings: [],          // biological warnings about the merge
      validations: [],       // post-merge biological checks
      semantic: null,        // semantic interpretation of the merge
      autoResolved: 0,       // count of automatically resolved changes
      strategy: 'three-way', // or 'two-way' if no base
    };

    if (!baseCode) result.strategy = 'two-way';

    // Collect all block names across base, left, right
    const baseMap = new Map();
    base.blocks.forEach(b => baseMap.set(b.name.toLowerCase(), b));
    const leftMap = new Map();
    left.blocks.forEach(b => leftMap.set(b.name.toLowerCase(), b));
    const rightMap = new Map();
    right.blocks.forEach(b => rightMap.set(b.name.toLowerCase(), b));

    const allNames = new Set([...baseMap.keys(), ...leftMap.keys(), ...rightMap.keys()]);
    const mergedBlocks = [];

    for (const name of allNames) {
      const bb = baseMap.get(name);
      const lb = leftMap.get(name);
      const rb = rightMap.get(name);

      // Case 1: Only in left (added in left)
      if (lb && !rb && !bb) {
        mergedBlocks.push({ block: lb, source: 'left', resolution: 'auto' });
        result.autoResolved++;
        continue;
      }
      // Case 2: Only in right (added in right)
      if (rb && !lb && !bb) {
        mergedBlocks.push({ block: rb, source: 'right', resolution: 'auto' });
        result.autoResolved++;
        continue;
      }
      // Case 3: Existed in base, removed in one side only
      if (bb && lb && !rb) {
        // Removed in right — check if left modified it
        if (_blocksEqual(bb, lb)) {
          // Left didn't modify, right removed → accept deletion
          result.autoResolved++;
          continue;
        } else {
          // Left modified, right deleted → CONFLICT
          result.conflicts.push({
            blockName: bb.name,
            type: 'delete_vs_modify',
            description: `Block "${bb.name}" was modified in version A but deleted in version B`,
            left: lb,
            right: null,
            severity: 'critical',
            suggestion: 'Keep the modified version (A) and verify circuit integrity',
          });
        }
        continue;
      }
      if (bb && !lb && rb) {
        if (_blocksEqual(bb, rb)) {
          result.autoResolved++;
          continue;
        } else {
          result.conflicts.push({
            blockName: bb.name,
            type: 'delete_vs_modify',
            description: `Block "${bb.name}" was deleted in version A but modified in version B`,
            left: null,
            right: rb,
            severity: 'critical',
            suggestion: 'Keep the modified version (B) and verify circuit integrity',
          });
        }
        continue;
      }
      // Case 4: Both sides have the block
      if (lb && rb) {
        if (_blocksEqual(lb, rb)) {
          // Identical — no conflict
          mergedBlocks.push({ block: lb, source: 'both', resolution: 'auto' });
          result.autoResolved++;
        } else if (bb && _blocksEqual(bb, lb)) {
          // Only right changed → take right
          mergedBlocks.push({ block: rb, source: 'right', resolution: 'auto' });
          result.autoResolved++;
        } else if (bb && _blocksEqual(bb, rb)) {
          // Only left changed → take left
          mergedBlocks.push({ block: lb, source: 'left', resolution: 'auto' });
          result.autoResolved++;
        } else {
          // Both changed → need to merge or flag conflict
          const mergeAttempt = _mergeBlockParts(lb, rb, bb);
          if (mergeAttempt.success) {
            mergedBlocks.push({ block: mergeAttempt.merged, source: 'merged', resolution: 'auto' });
            result.autoResolved++;
            result.warnings.push(...mergeAttempt.warnings);
          } else {
            result.conflicts.push({
              blockName: lb.name,
              type: 'divergent_modification',
              description: `Block "${lb.name}" was modified differently in both versions`,
              left: lb,
              right: rb,
              severity: 'warning',
              details: mergeAttempt.reasons,
              suggestion: 'Review both versions and choose which parts to keep',
            });
          }
        }
      }
    }

    // Post-merge biological validation
    if (result.conflicts.length === 0 && mergedBlocks.length > 0) {
      result.merged = _reconstructCode(mergedBlocks);
      result.validations = _validateMergedCircuit(mergedBlocks);
    }

    result.semantic = _buildSemanticMergeReport({
      base: base,
      left: left,
      right: right,
      mergedCode: result.merged,
      mergedBlocks: mergedBlocks,
      conflicts: result.conflicts,
      warnings: result.warnings,
      validations: result.validations,
    });

    return result;
  }

  /** Check if two blocks are structurally identical */
  function _blocksEqual(a, b) {
    if (!a || !b) return false;
    if (a.organism !== b.organism) return false;
    if (a.parts.length !== b.parts.length) return false;
    for (let i = 0; i < a.parts.length; i++) {
      if (_partKey(a.parts[i]) !== _partKey(b.parts[i])) return false;
    }
    // Check connections
    const ac = new Set(a.connections.map(_connKey));
    const bc = new Set(b.connections.map(_connKey));
    if (ac.size !== bc.size) return false;
    for (const c of ac) {
      if (!bc.has(c)) return false;
    }
    return true;
  }

  /**
   * Attempt to merge two divergent blocks at the part level.
   * Returns { success, merged, warnings[], reasons[] }
   */
  function _mergeBlockParts(lb, rb, bb) {
    const result = { success: false, merged: null, warnings: [], reasons: [] };

    // If organisms differ, that's a hard conflict
    if (lb.organism && rb.organism && lb.organism !== rb.organism) {
      result.reasons.push(
        `Organism changed: "${lb.organism}" (A) vs "${rb.organism}" (B) — ` +
        'cannot merge circuits targeting different hosts without re-validating ' +
        'all promoter compatibility, codon usage, and expression systems.'
      );
      return result;
    }

    if (_biosafetyRank(lb.biosafety) !== _biosafetyRank(rb.biosafety)) {
      result.warnings.push({
        type: 'biosafety_shift',
        message: `El nivel de biosafety difiere entre versiones (${lb.biosafety || 'sin definir'} vs ${rb.biosafety || 'sin definir'}).`,
        severity: 'warning',
        resolution: 'Mantener el nivel más restrictivo y revalidar contención y permisos.',
      });
    }

    // Try three-way merge on parts list
    const baseParts = bb ? bb.parts.map(_partKey) : [];
    const leftParts = lb.parts.map(_partKey);
    const rightParts = rb.parts.map(_partKey);

    // If one side only added parts (appended), merge is straightforward
    const leftNew = leftParts.filter(p => !baseParts.includes(p));
    const rightNew = rightParts.filter(p => !baseParts.includes(p));
    const leftRemoved = baseParts.filter(p => !leftParts.includes(p));
    const rightRemoved = baseParts.filter(p => !rightParts.includes(p));

    // Check for conflicting removals/additions of same part
    for (const p of leftNew) {
      if (rightRemoved.includes(p)) {
        result.reasons.push(`Part ${p} added in A but its base version was removed in B`);
        return result;
      }
    }
    for (const p of rightNew) {
      if (leftRemoved.includes(p)) {
        result.reasons.push(`Part ${p} added in B but its base version was removed in A`);
        return result;
      }
    }

    // Build merged parts list: base − removals + additions
    const mergedParts = [];
    const removedSet = new Set([...leftRemoved, ...rightRemoved]);

    // Keep base parts that weren't removed
    for (let i = 0; i < baseParts.length; i++) {
      if (!removedSet.has(baseParts[i])) {
        // Use the modified version if available
        const leftVersion = lb.parts.find(p => _partKey(p) === baseParts[i]);
        const rightVersion = rb.parts.find(p => _partKey(p) === baseParts[i]);
        mergedParts.push(leftVersion || rightVersion || bb.parts[i]);
      }
    }
    // Add new parts from left, then right
    for (const pk of leftNew) {
      const part = lb.parts.find(p => _partKey(p) === pk);
      if (part) mergedParts.push(part);
    }
    for (const pk of rightNew) {
      const part = rb.parts.find(p => _partKey(p) === pk);
      if (part) mergedParts.push(part);
    }

    // Validate part ordering (biological constraint)
    const orderIssues = _checkPartOrdering(mergedParts);
    if (orderIssues.length > 0) {
      result.warnings.push(...orderIssues.map(oi => ({
        type: 'part_order',
        message: oi,
        severity: 'warning',
      })));
    }

    // Build merged block
    const merged = {
      type: lb.type,
      name: lb.name,
      startLine: 0,
      endLine: 0,
      organism: lb.organism || rb.organism,
      biosafety: lb.biosafety || rb.biosafety,
      parts: mergedParts,
      sequences: { ...lb.sequences, ...rb.sequences },
      overlaps: [...new Set([...lb.overlaps, ...rb.overlaps])],
      connections: _mergeConnections(lb.connections, rb.connections),
      parameters: { ...lb.parameters, ...rb.parameters },
      raw: '',
    };

    const connectionIssues = _checkConnectionCompatibility(merged.connections, merged.parts);
    if (connectionIssues.length > 0) {
      result.warnings.push(...connectionIssues.map(issue => ({
        type: 'regulatory_logic',
        message: issue.message,
        severity: issue.severity,
        resolution: issue.resolution,
      })));
    }

    result.success = true;
    result.merged = merged;
    return result;
  }

  /** Check biological part ordering constraints */
  function _checkPartOrdering(parts) {
    const issues = [];
    for (let i = 0; i < parts.length - 1; i++) {
      const cur = parts[i];
      const nxt = parts[i + 1];
      const curIdx = CANONICAL_ORDER.indexOf(cur.role);
      const nxtIdx = CANONICAL_ORDER.indexOf(nxt.role);
      if (curIdx >= 0 && nxtIdx >= 0) {
        // RBS must precede CDS
        if (cur.role === 'cds' && nxt.role === 'rbs') {
          issues.push(
            `RBS (${nxt.name}) appears after CDS (${cur.name}) — ` +
            'ribosome binding site must precede the coding sequence for translation initiation'
          );
        }
        // Terminator before promoter is unusual (unless separate TUs)
        if (cur.role === 'terminator' && nxt.role === 'rbs') {
          issues.push(
            `RBS (${nxt.name}) immediately follows terminator (${cur.name}) — ` +
            'missing promoter between transcription units?'
          );
        }
      }
    }
    return issues;
  }

  /** Merge connection lists, deduplicating by key */
  function _mergeConnections(left, right) {
    const map = new Map();
    for (const c of left) map.set(_connKey(c), c);
    for (const c of right) map.set(_connKey(c), c);
    return Array.from(map.values());
  }

  function _checkConnectionCompatibility(connections, parts) {
    const issues = [];
    const partNames = new Map((parts || []).map(part => [String(part.name || '').toLowerCase(), part]));
    const seen = new Set();

    for (const conn of (connections || [])) {
      const key = _connKey(conn);
      if (seen.has(key)) {
        issues.push({
          severity: 'warning',
          message: `La interacción ${key} aparece duplicada en el merge.`,
          resolution: 'Conservar una sola interacción regulatoria y verificar la intención del diseño.',
        });
      }
      seen.add(key);

      if (conn.source && !partNames.has(String(conn.source).toLowerCase())) {
        issues.push({
          severity: 'error',
          message: `La interacción regulatoria referencia una fuente inexistente: ${conn.source}.`,
          resolution: 'Elegir la versión que mantenga una fuente regulatoria válida o restaurar la parte fuente.',
        });
      }
      if (conn.target && !partNames.has(String(conn.target).toLowerCase())) {
        issues.push({
          severity: 'error',
          message: `La interacción regulatoria referencia una diana inexistente: ${conn.target}.`,
          resolution: 'Eliminar la conexión huérfana o restaurar la diana regulatoria antes de aceptar el merge.',
        });
      }
    }

    return issues;
  }

  /**
   * Reconstruct BioScript code from merged blocks.
   */
  function _reconstructCode(mergedBlocks) {
    const lines = [];
    lines.push('// ── Auto-merged by SynBio Studio BioDiff Engine ──');
    lines.push(`// Timestamp: ${new Date().toISOString()}`);
    lines.push('');

    for (const entry of mergedBlocks) {
      const b = entry.block;
      if (b.raw) {
        // Use original raw code if available (preserves formatting)
        lines.push(b.raw);
      } else {
        // Reconstruct from structured data
        lines.push(`${b.type} ${b.name} {`);
        if (b.organism) lines.push(`  organism: ${b.organism}`);
        if (b.biosafety) lines.push(`  biosafety: ${b.biosafety}`);
        for (const p of b.parts) {
          const paramStr = Object.entries(p.params || {})
            .map(([k, v]) => `${k}=${v}`)
            .join(' ');
          lines.push(`  ${p.role}: ${p.name}${paramStr ? ' ' + paramStr : ''}`);
        }
        for (const [name, seq] of Object.entries(b.sequences || {})) {
          lines.push(`  sequence ${name} = "${seq}"`);
        }
        for (const c of (b.connections || [])) {
          if (c.source) {
            const op = c.type === 'represses' || c.type === 'inhibits' ? '~>' : '->';
            lines.push(`  ${c.source} ${op} ${c.target}`);
          } else {
            lines.push(`  ${c.type}: ${c.target}`);
          }
        }
        lines.push('}');
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §6 — POST-MERGE BIOLOGICAL VALIDATION
     Re-verify circuit integrity after merge using real biological rules.
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Validate the merged circuit for biological correctness.
   * Returns an array of validation findings.
   */
  function _validateMergedCircuit(mergedBlocks) {
    const validations = [];

    for (const entry of mergedBlocks) {
      const b = entry.block;

      // 1) Promoter–organism compatibility
      const orgClass = _getOrganismClass(b.organism);
      if (orgClass) {
        for (const p of b.parts.filter(pp => pp.role === 'promoter')) {
          const compat = _getPromoterCompat(p.name);
          if (compat && !compat.hosts.includes(orgClass)) {
            validations.push({
              block: b.name,
              type: 'promoter_incompatible',
              severity: 'error',
              message: `Promoter "${p.name}" (${compat.mechanism}) is incompatible with ` +
                       `${b.organism} (${orgClass}). It requires: ${compat.hosts.join(', ')}`,
              part: p.name,
            });
          }
          if (compat && compat.requires === 'T7_RNAP') {
            validations.push({
              block: b.name,
              type: 'promoter_requires',
              severity: 'warning',
              message: `Promoter "${p.name}" requires T7 RNA polymerase — ` +
                       'ensure host strain expresses T7 RNAP (e.g., BL21(DE3))',
              part: p.name,
            });
          }
        }
      }

      // 2) Part ordering integrity check
      const orderIssues = _checkPartOrdering(b.parts);
      for (const issue of orderIssues) {
        validations.push({
          block: b.name,
          type: 'part_order',
          severity: 'warning',
          message: issue,
        });
      }

      // 3) Gibson overlap Tm verification
      for (const overlap of (b.overlaps || [])) {
        const tm = _calcTm(overlap);
        if (tm < 48) {
          validations.push({
            block: b.name,
            type: 'overlap_tm_low',
            severity: 'error',
            message: `Gibson overlap "${overlap.substring(0, 20)}..." has Tm = ${tm}°C ` +
                     '(requires ≥48°C for efficient assembly, NEB Gibson protocol)',
          });
        } else if (tm > 65) {
          validations.push({
            block: b.name,
            type: 'overlap_tm_high',
            severity: 'warning',
            message: `Gibson overlap "${overlap.substring(0, 20)}..." has Tm = ${tm}°C ` +
                     '(>65°C may cause secondary structure issues)',
          });
        }
      }

      // 4) Duplicate part detection (same CDS twice)
      const geneNames = b.parts
        .filter(p => p.role === 'cds' || p.role === 'gene' || p.role === 'reporter')
        .map(p => p.name.toLowerCase());
      const seen = new Set();
      for (const gn of geneNames) {
        if (seen.has(gn)) {
          validations.push({
            block: b.name,
            type: 'duplicate_cds',
            severity: 'warning',
            message: `Duplicate CDS/gene "${gn}" detected in merged circuit — ` +
                     'may cause resource competition and expression burden',
          });
        }
        seen.add(gn);
      }

      // 5) Multiple promoters without insulation
      const promoterCount = b.parts.filter(p => p.role === 'promoter').length;
      const terminatorCount = b.parts.filter(p => p.role === 'terminator').length;
      if (promoterCount > 1 && terminatorCount < promoterCount) {
        validations.push({
          block: b.name,
          type: 'insulation',
          severity: 'warning',
          message: `${promoterCount} promoters but only ${terminatorCount} terminator(s) — ` +
                   'read-through transcription may cause unintended gene expression ' +
                   '(Mutalik et al., Nat Chem Biol 2013)',
        });
      }

      if (!b.biosafety) {
        validations.push({
          block: b.name,
          type: 'biosafety_missing',
          severity: 'warning',
          message: 'El diseño fusionado no declara biosafety; no se puede evaluar bien el riesgo de contención.',
        });
      }

      const connIssues = _checkConnectionCompatibility(b.connections || [], b.parts || []);
      for (const issue of connIssues) {
        validations.push({
          block: b.name,
          type: 'connection_consistency',
          severity: issue.severity === 'error' ? 'error' : 'warning',
          message: issue.message,
        });
      }
    }

    return validations;
  }

  /** Get organism class for promoter compatibility checking */
  function _getOrganismClass(org) {
    if (!org) return null;
    const CLASSES = {
      'E_coli': 'gram_neg', 'E. coli': 'gram_neg',
      'P_putida': 'gram_neg', 'V_natriegens': 'gram_neg',
      'S_typhimurium': 'gram_neg',
      'B_subtilis': 'gram_pos', 'C_glutamicum': 'gram_pos', 'L_lactis': 'gram_pos',
      'S_cerevisiae': 'yeast', 'P_pastoris': 'yeast',
      'CHO': 'mammalian', 'HEK293': 'mammalian',
      'A_thaliana': 'plant', 'N_benthamiana': 'plant',
    };
    return CLASSES[org] || null;
  }

  /** Get promoter compatibility info */
  function _getPromoterCompat(name) {
    // Reuse BioDiagnostics DB if available, otherwise inline subset
    const DB = {
      'pTet':       { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, TetR', requires: null },
      'pLac':       { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, LacI', requires: null },
      'pBad':       { hosts: ['gram_neg'], mechanism: 'σ70 RNAP, AraC', requires: null },
      'BBa_R0040':  { hosts: ['gram_neg'], mechanism: 'σ70 (=pTet)', requires: null },
      'BBa_J23100': { hosts: ['gram_neg'], mechanism: 'σ70 constitutive', requires: null },
      'BBa_J23119': { hosts: ['gram_neg'], mechanism: 'σ70 constitutive', requires: null },
      'pLux':       { hosts: ['gram_neg'], mechanism: 'σ70, LuxR-AHL', requires: null },
      'pT7':        { hosts: ['gram_neg', 'gram_pos', 'yeast', 'mammalian'], mechanism: 'T7 RNAP', requires: 'T7_RNAP' },
      'Pveg':       { hosts: ['gram_pos'], mechanism: 'B. subtilis σA', requires: null },
      'Pspac':      { hosts: ['gram_pos'], mechanism: 'IPTG-inducible', requires: null },
      'pGAL1':      { hosts: ['yeast'], mechanism: 'Gal4 UASg', requires: null },
      'pTEF1':      { hosts: ['yeast'], mechanism: 'TEF1 constitutive', requires: null },
      'pAOX1':      { hosts: ['yeast'], mechanism: 'Methanol-inducible', requires: null },
      'pCMV':       { hosts: ['mammalian'], mechanism: 'CMV IE (Pol II)', requires: null },
      'pEF1a':      { hosts: ['mammalian'], mechanism: 'EF-1α (Pol II)', requires: null },
      'pCAG':       { hosts: ['mammalian'], mechanism: 'CMV enh + β-actin', requires: null },
      'p35S':       { hosts: ['plant'], mechanism: 'CaMV 35S', requires: null },
      'pUbi':       { hosts: ['plant'], mechanism: 'Maize ubiquitin', requires: null },
    };
    return DB[name] || null;
  }

  /**
   * Tm calculation — use BioDiagnostics NN model if available, else simplified.
   * SantaLucia J. Jr., PNAS 95:1460-1465 (1998).
   */
  function _calcTm(seq) {
    if (window.BioDiagnostics && window.BioDiagnostics.calcTm_NN) {
      return window.BioDiagnostics.calcTm_NN(seq);
    }
    // Fallback: Wallace rule (only for oligos <18 nt), then basic salt-adjusted
    if (!seq || seq.length < 6) return 0;
    const s = seq.toUpperCase();
    const gc = (s.match(/[GC]/g) || []).length;
    const at = (s.match(/[AT]/g) || []).length;
    if (s.length <= 18) return 2 * at + 4 * gc; // Wallace rule
    return 64.9 + 41 * (gc - 16.4) / (gc + at); // Marmur–Doty
  }

  function _buildSemanticMergeReport(context) {
    const report = {
      changes: [],
      impacts: [],
      risks: [],
      resolutions: [],
      riskLevel: 'safe',
      answers: {
        whatChanged: 'Sin cambios biológicos detectables.',
        impact: 'Sin impacto biológico relevante.',
        risk: 'Riesgo bajo.',
        valid: 'No evaluado.',
      },
      validity: {
        status: 'unknown',
        isValid: false,
        blockers: [],
        summary: 'No evaluado.',
      },
    };

    const reference = context.base && context.base.blocks && context.base.blocks.length > 0
      ? context.base
      : context.left;
    const mergedParsed = context.mergedCode ? _parseCircuitFull(context.mergedCode) : { blocks: [], globals: {} };
    const semanticDiff = structuralDiff(reference || { blocks: [], globals: {} }, mergedParsed);

    semanticDiff.globalChanges.forEach(change => {
      report.changes.push({
        category: 'organism',
        block: 'global',
        message: `El organismo de referencia cambió de ${change.left} a ${change.right}.`,
        impact: 'Esto afecta compatibilidad de promotores, burden y estrategia de expresión.',
        risk: 'high',
        resolution: 'Usar un único host o repetir toda la validación biológica para el nuevo organismo.',
      });
    });

    for (const blockDiff of semanticDiff.blockDiffs || []) {
      report.changes.push(..._describeBlockBiology(blockDiff));
    }

    for (const warning of (context.warnings || [])) {
      report.risks.push({
        level: _severityToRisk(warning.severity || 'warning'),
        message: warning.message,
        resolution: warning.resolution || 'Revisar manualmente el merge antes de aceptarlo.',
      });
    }

    for (const validation of (context.validations || [])) {
      report.risks.push({
        level: validation.severity === 'error' ? 'incompatible' : 'warning',
        message: `${validation.block || 'merge'}: ${validation.message}`,
        resolution: _resolutionForValidation(validation),
      });
    }

    for (const conflict of (context.conflicts || [])) {
      report.risks.push({
        level: conflict.severity === 'critical' ? 'incompatible' : 'high',
        message: conflict.description,
        resolution: conflict.suggestion || 'Resolver manualmente el conflicto biológico.',
      });
      report.resolutions.push({
        block: conflict.blockName,
        title: conflict.type,
        recommendation: conflict.suggestion || 'Resolver manualmente el conflicto.',
        details: conflict.details || [],
      });
    }

    report.impacts = report.changes.map(change => ({
      block: change.block,
      message: change.impact,
    }));

    const riskMessages = new Set(report.risks.map(item => item.message));
    for (const change of report.changes) {
      if (change.risk && change.risk !== 'safe' && !riskMessages.has(change.message)) {
        report.risks.push({
          level: change.risk,
          message: change.message,
          resolution: change.resolution,
        });
        riskMessages.add(change.message);
      }
    }

    for (const change of report.changes) {
      report.resolutions.push({
        block: change.block,
        title: change.category,
        recommendation: change.resolution,
        details: [change.message, change.impact],
      });
    }

    report.riskLevel = report.risks.reduce((max, item) => {
      return RISK_LEVELS[item.level] > RISK_LEVELS[max] ? item.level : max;
    }, 'safe');

    const blockers = report.risks.filter(item => item.level === 'incompatible').map(item => item.message);
    if ((context.conflicts || []).length > 0) {
      report.validity = {
        status: 'conflicted',
        isValid: false,
        blockers: blockers,
        summary: 'El merge sigue en conflicto y no puede considerarse biológicamente válido.',
      };
    } else if (blockers.length > 0) {
      report.validity = {
        status: 'invalid',
        isValid: false,
        blockers: blockers,
        summary: 'El merge introduce incompatibilidades biológicas y el diseño no sigue siendo válido.',
      };
    } else if (report.riskLevel === 'high' || report.risks.some(item => item.level === 'warning')) {
      report.validity = {
        status: 'warning',
        isValid: true,
        blockers: [],
        summary: 'El merge es aplicable, pero requiere revisión biológica antes de cerrarlo.',
      };
    } else if (context.mergedCode) {
      report.validity = {
        status: 'valid',
        isValid: true,
        blockers: [],
        summary: 'El diseño fusionado sigue siendo válido con las reglas biológicas actuales.',
      };
    }

    report.answers.whatChanged = _composeSemanticAnswer(report.changes.map(item => item.message), 'No hubo cambios biológicos materiales.');
    report.answers.impact = _composeSemanticAnswer(report.impacts.map(item => item.message), 'Sin impacto funcional significativo.');
    report.answers.risk = _composeSemanticAnswer(report.risks.map(item => item.message), 'Sin riesgos relevantes detectados.');
    report.answers.valid = report.validity.summary;

    return report;
  }

  function _describeBlockBiology(blockDiff) {
    const entries = [];

    for (const meta of (blockDiff.metaChanges || [])) {
      if (meta.field === 'organism') {
        entries.push({
          category: 'host-shift',
          block: blockDiff.blockName,
          message: `El bloque ${blockDiff.blockName} cambia de host: ${meta.left} → ${meta.right}.`,
          impact: 'Puede invalidar promotores, codificación y lógica regulatoria.',
          risk: 'high',
          resolution: 'Alinear el host final y repetir la validación del circuito sobre ese organismo.',
        });
      } else if (meta.field === 'biosafety') {
        entries.push({
          category: 'biosafety',
          block: blockDiff.blockName,
          message: `El bloque ${blockDiff.blockName} cambia biosafety: ${meta.left} → ${meta.right}.`,
          impact: 'Afecta requisitos de contención, aprobación y despliegue experimental.',
          risk: _biosafetyRank(meta.right) > _biosafetyRank(meta.left) ? 'high' : 'warning',
          resolution: 'Mantener el nivel más restrictivo hasta resolver la clasificación final.',
        });
      }
    }

    for (const partDiff of (blockDiff.partDiffs || [])) {
      if (partDiff.status === 'unchanged') continue;
      const part = partDiff.right || partDiff.left;
      if (!part) continue;
      entries.push(_describePartChange(blockDiff.blockName, partDiff.status, part, partDiff));
    }

    for (const connChange of (blockDiff.connectionChanges || [])) {
      const conn = connChange.connection;
      entries.push({
        category: 'regulatory-connection',
        block: blockDiff.blockName,
        message: `La interacción ${conn.source ? conn.source + ' ' : ''}${conn.type} ${conn.target} fue ${connChange.status === 'added' ? 'añadida' : 'eliminada'}.`,
        impact: 'Modifica la lógica regulatoria y puede cambiar el fenotipo esperado.',
        risk: connChange.status === 'removed' ? 'high' : 'warning',
        resolution: 'Verificar que la red regulatoria siga siendo coherente con el objetivo del circuito.',
      });
    }

    for (const seqChange of (blockDiff.sequenceChanges || [])) {
      entries.push({
        category: 'sequence',
        block: blockDiff.blockName,
        message: `La secuencia ${seqChange.name} fue ${seqChange.status === 'modified' ? 'editada' : seqChange.status}.`,
        impact: 'Puede alterar síntesis, ensamblaje, estabilidad o función de la parte afectada.',
        risk: seqChange.editDistance > 25 || Math.abs((seqChange.gcLeft || 0) - (seqChange.gcRight || 0)) > 10 ? 'high' : 'warning',
        resolution: 'Revalidar síntesis, GC y ensamblaje de la secuencia fusionada.',
      });
    }

    return entries;
  }

  function _describePartChange(blockName, status, part, diffEntry) {
    const changeLabel = status === 'added' ? 'Se añade' : status === 'removed' ? 'Se elimina' : 'Se modifica';
    const roleInfo = {
      promoter: ['Cambia el arranque transcripcional y la compatibilidad con el host.', status === 'removed' ? 'high' : 'warning', 'Revisar compatibilidad promotor-host y fuerza esperada.'],
      rbs: ['Cambia la iniciación de traducción y el nivel de expresión.', 'warning', 'Comparar la fuerza del RBS y su impacto en burden y estequiometría.'],
      cds: ['Cambia la función codificante y la salida proteica.', 'high', 'Confirmar que la CDS mergeada mantiene producto y función.'],
      gene: ['Cambia la función codificante y la salida proteica.', 'high', 'Confirmar que el gen mergeado mantiene producto y función.'],
      reporter: ['Cambia la lectura experimental del circuito.', 'warning', 'Verificar que el reporter siga alineado con la señal que se quiere medir.'],
      terminator: ['Cambia el aislamiento transcripcional y el riesgo de read-through.', status === 'removed' ? 'high' : 'warning', 'Asegurar aislamiento suficiente entre unidades transcripcionales.'],
      operator: ['Cambia la lógica regulatoria del diseño.', 'high', 'Revisar que la lógica regulatoria siga siendo coherente.'],
      origin: ['Cambia mantenimiento plasmídico y copy number.', 'high', 'Verificar compatibilidad plasmídica y burden.'],
    };
    const selected = roleInfo[part.role] || ['Cambia un componente biológico del diseño.', 'warning', 'Revisar manualmente el impacto funcional de este componente.'];
    const paramSummary = diffEntry.paramChanges && diffEntry.paramChanges.length
      ? ` Cambios paramétricos: ${diffEntry.paramChanges.map(change => `${change.param} ${change.left}→${change.right}`).join(', ')}.`
      : '';
    return {
      category: part.role,
      block: blockName,
      message: `${changeLabel} ${part.role} ${part.name} en ${blockName}.${paramSummary}`,
      impact: selected[0],
      risk: selected[1],
      resolution: selected[2],
    };
  }

  function _composeSemanticAnswer(messages, fallback) {
    if (!messages || messages.length === 0) return fallback;
    return messages.slice(0, 4).join(' ');
  }

  function _severityToRisk(severity) {
    if (severity === 'error' || severity === 'critical') return 'incompatible';
    if (severity === 'warning') return 'warning';
    return 'safe';
  }

  function _resolutionForValidation(validation) {
    switch (validation.type) {
      case 'promoter_incompatible':
        return 'Elegir un promotor compatible con el host o revertir el cambio de organismo.';
      case 'promoter_requires':
        return 'Confirmar una cepa con T7 RNAP o sustituir el promotor por uno nativo del host.';
      case 'part_order':
        return 'Reordenar la unidad transcripcional antes de aceptar el merge.';
      case 'overlap_tm_low':
      case 'overlap_tm_high':
        return 'Rediseñar los overlaps y repetir la verificación de ensamblaje.';
      case 'duplicate_cds':
        return 'Eliminar la duplicación o justificar explícitamente el burden extra.';
      case 'insulation':
        return 'Añadir terminadores o aislar mejor las unidades transcripcionales.';
      case 'biosafety_missing':
        return 'Declarar biosafety antes de aceptar el merge.';
      case 'connection_consistency':
        return 'Resolver conexiones huérfanas o inconsistentes en la red regulatoria.';
      default:
        return 'Revisar manualmente el hallazgo biológico antes de aceptar el merge.';
    }
  }

  function _biosafetyRank(level) {
    if (!level) return 0;
    return BIOSAFETY_ORDER[String(level).toUpperCase()] || 0;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §7 — VISUAL DIFF RENDERER (SBOL-style Canvas)
     Draws side-by-side circuit diagrams with color-coded differences.
     Uses same glyph language as circuit-canvas.js (SBOL Visual 3.0).
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Render a visual diff onto a <canvas> element.
   * @param {HTMLCanvasElement} canvas
   * @param {DiffResult} diff — output from structuralDiff()
   * @param {object} [opts]
   */
  function renderVisualDiff(canvas, diff, opts = {}) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth || 800;
    const H = canvas.clientHeight || 600;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    // Clear
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    const PAD = 16;
    const HALF_W = (W - PAD * 3) / 2;
    let yOffset = PAD;

    // Title
    ctx.fillStyle = '#e6edf3';
    ctx.font = 'bold 14px "Cascadia Code", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VERSION A (izquierda)', PAD + HALF_W / 2, yOffset + 14);
    ctx.fillText('VERSION B (derecha)', PAD * 2 + HALF_W + HALF_W / 2, yOffset + 14);
    yOffset += 30;

    // Summary bar
    ctx.fillStyle = '#161b22';
    ctx.fillRect(PAD, yOffset, W - PAD * 2, 28);
    ctx.font = '12px "Cascadia Code", monospace';
    ctx.textAlign = 'left';
    const s = diff.summary;
    let sx = PAD + 10;
    ctx.fillStyle = DIFF_COLORS.added.text;
    ctx.fillText(`+${s.added} añadidas`, sx, yOffset + 18); sx += 110;
    ctx.fillStyle = DIFF_COLORS.removed.text;
    ctx.fillText(`−${s.removed} eliminadas`, sx, yOffset + 18); sx += 120;
    ctx.fillStyle = DIFF_COLORS.modified.text;
    ctx.fillText(`~${s.modified} modificadas`, sx, yOffset + 18); sx += 130;
    ctx.fillStyle = DIFF_COLORS.unchanged.text;
    ctx.fillText(`=${s.unchanged} sin cambios`, sx, yOffset + 18);
    yOffset += 40;

    // Draw each block diff
    for (const bd of diff.blockDiffs) {
      yOffset = _renderBlockDiff(ctx, bd, PAD, yOffset, HALF_W, PAD);
      yOffset += 16;

      // Prevent drawing beyond canvas
      if (yOffset > H - 40) {
        ctx.fillStyle = '#8b949e';
        ctx.font = '12px "Cascadia Code", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('... (desplaza para ver más)', W / 2, yOffset + 10);
        break;
      }
    }

    // Global changes footer
    if (diff.globalChanges.length > 0) {
      ctx.fillStyle = DIFF_COLORS.modified.text;
      ctx.font = 'italic 11px "Cascadia Code", monospace';
      ctx.textAlign = 'left';
      for (const gc of diff.globalChanges) {
        ctx.fillText(
          `⚠ Global ${gc.field}: "${gc.left}" → "${gc.right}"`,
          PAD, yOffset + 12
        );
        yOffset += 16;
      }
    }
  }

  /**
   * Render a single block diff (two parallel circuits).
   * Returns the new yOffset after drawing.
   */
  function _renderBlockDiff(ctx, bd, xLeft, yTop, halfW, pad) {
    const xRight = xLeft + halfW + pad;
    let y = yTop;

    // Block header
    const statusColor = bd.status === 'added' ? DIFF_COLORS.added :
                         bd.status === 'removed' ? DIFF_COLORS.removed :
                         bd.status === 'unchanged' ? DIFF_COLORS.unchanged :
                         DIFF_COLORS.modified;

    ctx.fillStyle = statusColor.fill;
    ctx.fillRect(xLeft, y, halfW * 2 + pad, 24);
    ctx.fillStyle = statusColor.text;
    ctx.font = 'bold 12px "Cascadia Code", monospace';
    ctx.textAlign = 'left';
    const statusLabel =
      bd.status === 'added' ? '+ AÑADIDO' :
      bd.status === 'removed' ? '− ELIMINADO' :
      bd.status === 'unchanged' ? '= SIN CAMBIOS' : '~ MODIFICADO';
    ctx.fillText(
      `${bd.blockType || 'circuit'} ${bd.blockName}  [${statusLabel}]`,
      xLeft + 8, y + 16
    );
    y += 32;

    // Meta changes
    for (const mc of (bd.metaChanges || [])) {
      ctx.fillStyle = DIFF_COLORS.modified.text;
      ctx.font = '11px "Cascadia Code", monospace';
      ctx.fillText(`⚠ ${mc.field}: "${mc.left}" → "${mc.right}"`, xLeft + 8, y + 12);
      y += 18;
    }

    // Draw backbone lines for both sides
    const BACKBONE_Y = y + 28;
    const PART_H = 36;

    // Left side backbone
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xLeft + 4, BACKBONE_Y);
    ctx.lineTo(xLeft + halfW - 4, BACKBONE_Y);
    ctx.stroke();

    // Right side backbone
    ctx.beginPath();
    ctx.moveTo(xRight + 4, BACKBONE_Y);
    ctx.lineTo(xRight + halfW - 4, BACKBONE_Y);
    ctx.stroke();

    // Draw parts along the backbones
    let leftX = xLeft + 12;
    let rightX = xRight + 12;

    for (const pd of bd.partDiffs) {
      const color = DIFF_COLORS[pd.status] || DIFF_COLORS.unchanged;

      if (pd.status === 'unchanged' || pd.status === 'modified') {
        // Draw on both sides
        const lp = pd.left;
        const rp = pd.right;
        const glyph = PART_GLYPHS[lp.role] || PART_GLYPHS.cds;
        const pw = glyph.w;

        // Left
        _drawPartGlyph(ctx, lp, leftX, BACKBONE_Y - PART_H, pw, PART_H,
                        pd.status === 'modified' ? DIFF_COLORS.modified : DIFF_COLORS.unchanged);
        leftX += pw + 8;

        // Right
        _drawPartGlyph(ctx, rp, rightX, BACKBONE_Y - PART_H, pw, PART_H,
                        pd.status === 'modified' ? DIFF_COLORS.modified : DIFF_COLORS.unchanged);
        rightX += pw + 8;

        // Connection line for modified parts
        if (pd.status === 'modified') {
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = DIFF_COLORS.modified.stroke;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(leftX - pw / 2 - 4, BACKBONE_Y + 4);
          ctx.lineTo(rightX - pw / 2 - 4, BACKBONE_Y + 4);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (pd.status === 'added') {
        // Only on right side
        const rp = pd.right;
        const glyph = PART_GLYPHS[rp.role] || PART_GLYPHS.cds;
        const pw = glyph.w;
        _drawPartGlyph(ctx, rp, rightX, BACKBONE_Y - PART_H, pw, PART_H, DIFF_COLORS.added);
        rightX += pw + 8;
      } else if (pd.status === 'removed') {
        // Only on left side (with strikethrough)
        const lp = pd.left;
        const glyph = PART_GLYPHS[lp.role] || PART_GLYPHS.cds;
        const pw = glyph.w;
        _drawPartGlyph(ctx, lp, leftX, BACKBONE_Y - PART_H, pw, PART_H, DIFF_COLORS.removed);
        // Strikethrough
        ctx.strokeStyle = DIFF_COLORS.removed.stroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(leftX - 2, BACKBONE_Y - PART_H / 2);
        ctx.lineTo(leftX + pw + 2, BACKBONE_Y - PART_H / 2);
        ctx.stroke();
        leftX += pw + 8;
      }
    }

    // Connection changes
    for (const cc of (bd.connectionChanges || [])) {
      const color = cc.status === 'added' ? DIFF_COLORS.added : DIFF_COLORS.removed;
      ctx.fillStyle = color.text;
      ctx.font = '10px "Cascadia Code", monospace';
      const side = cc.status === 'added' ? xRight : xLeft;
      y = BACKBONE_Y + 10;
      ctx.fillText(
        `${cc.status === 'added' ? '+' : '−'} ${cc.connection.type} → ${cc.connection.target}`,
        side + 8, y + 12
      );
    }

    // Sequence changes summary
    for (const sc of (bd.sequenceChanges || [])) {
      y = BACKBONE_Y + 24 + (bd.connectionChanges || []).length * 14;
      ctx.fillStyle = DIFF_COLORS.modified.text;
      ctx.font = '10px "Cascadia Code", monospace';
      if (sc.status === 'modified') {
        ctx.fillText(
          `Δ seq "${sc.name}": edit dist = ${sc.editDistance}, ` +
          `GC: ${sc.gcLeft}%→${sc.gcRight}%`,
          xLeft + 8, y + 12
        );
      } else {
        const col = sc.status === 'added' ? DIFF_COLORS.added : DIFF_COLORS.removed;
        ctx.fillStyle = col.text;
        ctx.fillText(
          `${sc.status === 'added' ? '+' : '−'} seq "${sc.name}" (${(sc.left || sc.right || '').length} bp)`,
          xLeft + 8, y + 12
        );
      }
    }

    const maxX = Math.max(leftX, rightX);
    const extraRows = (bd.connectionChanges || []).length + (bd.sequenceChanges || []).length;
    return BACKBONE_Y + 16 + extraRows * 14;
  }

  /**
   * Draw a single SBOL-style part glyph (simplified for diff view).
   */
  function _drawPartGlyph(ctx, part, x, y, w, h, diffColor) {
    const glyph = PART_GLYPHS[part.role] || PART_GLYPHS.cds;
    ctx.save();

    // Background highlight
    ctx.fillStyle = diffColor.fill;
    ctx.fillRect(x - 2, y - 2, w + 4, h + 18);

    // Border
    ctx.strokeStyle = diffColor.stroke;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 2, y - 2, w + 4, h + 18);

    // Glyph body
    ctx.fillStyle = glyph.color + '33'; // 20% alpha
    ctx.strokeStyle = glyph.color;
    ctx.lineWidth = 2;

    switch (part.role) {
      case 'promoter':
        // Right-pointing arrow (SBOL Visual 3.0)
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x, y + h * 0.3);
        ctx.lineTo(x + w, y + h * 0.3);
        ctx.stroke();
        // Arrowhead
        ctx.beginPath();
        ctx.moveTo(x + w - 8, y + h * 0.3 - 5);
        ctx.lineTo(x + w, y + h * 0.3);
        ctx.lineTo(x + w - 8, y + h * 0.3 + 5);
        ctx.fill();
        ctx.stroke();
        break;

      case 'rbs':
        // Semicircle on backbone
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h, w / 2, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        break;

      case 'cds': case 'gene': case 'reporter':
        // Pentagon arrow (CDS glyph)
        ctx.beginPath();
        ctx.moveTo(x, y + 4);
        ctx.lineTo(x + w - 12, y + 4);
        ctx.lineTo(x + w, y + h / 2);
        ctx.lineTo(x + w - 12, y + h - 4);
        ctx.lineTo(x, y + h - 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;

      case 'terminator':
        // T-shape
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + h);
        ctx.lineTo(x + w / 2, y + h * 0.3);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.3);
        ctx.lineTo(x + w, y + h * 0.3);
        ctx.stroke();
        break;

      case 'operator':
        // Small rectangle
        ctx.fillRect(x + 2, y + h * 0.4, w - 4, h * 0.5);
        ctx.strokeRect(x + 2, y + h * 0.4, w - 4, h * 0.5);
        break;

      case 'origin':
        // Circle (ORI)
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h * 0.55, w / 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;

      default:
        ctx.fillRect(x, y + 4, w, h - 8);
        ctx.strokeRect(x, y + 4, w, h - 8);
    }

    // Part label
    ctx.fillStyle = diffColor.text;
    ctx.font = '9px "Cascadia Code", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(part.name, x + w / 2, y + h + 12, w + 4);

    ctx.restore();
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §8 — SIDEBAR UI RENDERER
     Builds the diff/merge panel content inside the sidebar.
     ═══════════════════════════════════════════════════════════════════════ */

  let _currentDiff = null;
  let _currentMerge = null;
  let _diffCanvas = null;
  const _uiState = {
    activeTab: 'overview',
    changeFilter: 'all',
    search: '',
  };

  /**
   * Render the diff/merge sidebar panel content.
   * @param {HTMLElement} container — the #diffContent element
   */
  function renderSidebar(container) {
    if (!container) return;

    container.innerHTML = `
      <div class="biodiff-shell">
        <style>
          .biodiff-shell {
            padding: 10px;
            color: #e6edf3;
            font-family: "Segoe UI", "Cascadia Code", sans-serif;
          }
          .biodiff-shell * { box-sizing: border-box; }
          .biodiff-card {
            background: linear-gradient(180deg, rgba(22,27,34,0.98), rgba(13,17,23,0.98));
            border: 1px solid #2b3542;
            border-radius: 14px;
            box-shadow: 0 18px 40px rgba(0, 0, 0, 0.22);
          }
          .biodiff-hero {
            padding: 14px;
            margin-bottom: 12px;
            display: grid;
            gap: 12px;
            background:
              radial-gradient(circle at top right, rgba(31,111,235,0.25), transparent 36%),
              radial-gradient(circle at left bottom, rgba(137,87,229,0.2), transparent 32%),
              linear-gradient(135deg, #111827, #0d1117 56%, #111827);
          }
          .biodiff-eyebrow {
            color: #58a6ff;
            text-transform: uppercase;
            letter-spacing: 0.12em;
            font-size: 10px;
            font-weight: 700;
          }
          .biodiff-title {
            font-size: 20px;
            font-weight: 800;
            line-height: 1.05;
          }
          .biodiff-subtitle {
            color: #9fb0c3;
            font-size: 12px;
            line-height: 1.45;
            max-width: 760px;
          }
          .biodiff-hero-actions,
          .biodiff-button-row,
          .biodiff-toolbar,
          .biodiff-tabbar,
          .biodiff-select-grid,
          .biodiff-metric-grid,
          .biodiff-section-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
          }
          .biodiff-section-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 12px;
            margin-bottom: 12px;
          }
          .biodiff-chip,
          .biodiff-btn,
          .biodiff-pill,
          .biodiff-tab,
          .biodiff-mini-btn {
            border: 1px solid #2f3a49;
            background: #111827;
            color: #dbe7f4;
            border-radius: 999px;
            cursor: pointer;
            transition: transform 120ms ease, background 120ms ease, border-color 120ms ease;
          }
          .biodiff-btn,
          .biodiff-tab,
          .biodiff-mini-btn { font-weight: 700; }
          .biodiff-btn:hover,
          .biodiff-tab:hover,
          .biodiff-mini-btn:hover,
          .biodiff-chip:hover { transform: translateY(-1px); border-color: #58a6ff; }
          .biodiff-btn {
            padding: 9px 12px;
            font-size: 11px;
          }
          .biodiff-btn-primary { background: linear-gradient(135deg, #1f6feb, #3584ff); color: #fff; border-color: #2c6de0; }
          .biodiff-btn-success { background: linear-gradient(135deg, #238636, #2ea043); color: #fff; border-color: #2ea043; }
          .biodiff-btn-accent { background: linear-gradient(135deg, #8957e5, #a371f7); color: #fff; border-color: #8957e5; }
          .biodiff-btn-ghost { background: #161b22; }
          .biodiff-mini-btn {
            padding: 4px 8px;
            font-size: 10px;
          }
          .biodiff-tab {
            padding: 8px 12px;
            font-size: 11px;
          }
          .biodiff-tab.is-active {
            background: linear-gradient(135deg, rgba(31,111,235,0.24), rgba(88,166,255,0.12));
            border-color: #58a6ff;
            color: #ffffff;
          }
          .biodiff-card-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 12px 14px 0;
          }
          .biodiff-card-title {
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.08em;
            color: #9ecbff;
            text-transform: uppercase;
          }
          .biodiff-card-body { padding: 12px 14px 14px; }
          .biodiff-input,
          .biodiff-select,
          .biodiff-search,
          .biodiff-textarea {
            width: 100%;
            background: #0f1722;
            border: 1px solid #2f3a49;
            color: #e6edf3;
            padding: 10px 12px;
            border-radius: 12px;
            font-size: 11px;
            outline: none;
          }
          .biodiff-input:focus,
          .biodiff-select:focus,
          .biodiff-search:focus,
          .biodiff-textarea:focus { border-color: #58a6ff; box-shadow: 0 0 0 3px rgba(88,166,255,0.12); }
          .biodiff-field-label {
            display: block;
            color: #8b9bb0;
            font-size: 10px;
            font-weight: 700;
            margin-bottom: 6px;
            text-transform: uppercase;
            letter-spacing: 0.08em;
          }
          .biodiff-metric-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
          .biodiff-metric {
            padding: 10px;
            border-radius: 12px;
            border: 1px solid #233041;
            background: linear-gradient(180deg, rgba(19,27,38,0.9), rgba(15,23,34,0.9));
          }
          .biodiff-metric-label { color: #8b9bb0; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; }
          .biodiff-metric-value { font-size: 22px; font-weight: 800; margin-top: 6px; }
          .biodiff-metric-meta { color: #9fb0c3; font-size: 10px; margin-top: 4px; }
          .biodiff-status {
            padding: 10px 12px;
            border-radius: 12px;
            margin-bottom: 12px;
            font-size: 11px;
            border: 1px solid #2f3a49;
            background: #111827;
          }
          .biodiff-status.success { border-color: rgba(63,185,80,0.45); color: #9be9a8; background: rgba(35,134,54,0.12); }
          .biodiff-status.warning { border-color: rgba(210,153,34,0.45); color: #ffd580; background: rgba(210,153,34,0.12); }
          .biodiff-status.error { border-color: rgba(248,81,73,0.45); color: #ffb4ad; background: rgba(248,81,73,0.12); }
          .biodiff-status.info { border-color: rgba(88,166,255,0.35); color: #b9d8ff; background: rgba(31,111,235,0.12); }
          .biodiff-snapshot-list,
          .biodiff-results-body {
            display: grid;
            gap: 10px;
          }
          .biodiff-snapshot-card,
          .biodiff-entry-card,
          .biodiff-risk-card,
          .biodiff-resolution-card,
          .biodiff-summary-card {
            border: 1px solid #263345;
            border-radius: 12px;
            padding: 12px;
            background: linear-gradient(180deg, rgba(15,23,34,0.94), rgba(13,17,23,0.94));
          }
          .biodiff-snapshot-head,
          .biodiff-entry-head,
          .biodiff-risk-head {
            display: flex;
            justify-content: space-between;
            gap: 8px;
            align-items: flex-start;
          }
          .biodiff-snapshot-name,
          .biodiff-entry-title,
          .biodiff-risk-title {
            font-size: 12px;
            font-weight: 800;
          }
          .biodiff-snapshot-meta,
          .biodiff-entry-meta,
          .biodiff-muted,
          .biodiff-subtle {
            color: #8b9bb0;
            font-size: 10px;
            line-height: 1.45;
          }
          .biodiff-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 4px 8px;
            font-size: 10px;
          }
          .biodiff-pill.added { color: #7ee787; border-color: rgba(63,185,80,0.4); }
          .biodiff-pill.removed { color: #ffb4ad; border-color: rgba(248,81,73,0.4); }
          .biodiff-pill.modified { color: #ffd580; border-color: rgba(210,153,34,0.4); }
          .biodiff-pill.unchanged { color: #9fb0c3; border-color: rgba(139,148,158,0.25); }
          .biodiff-pill.warning { color: #ffd580; border-color: rgba(210,153,34,0.4); }
          .biodiff-pill.high,
          .biodiff-pill.incompatible,
          .biodiff-pill.error { color: #ffb4ad; border-color: rgba(248,81,73,0.4); }
          .biodiff-pill.valid { color: #7ee787; border-color: rgba(63,185,80,0.4); }
          .biodiff-code-preview {
            width: 100%;
            min-height: 240px;
            resize: vertical;
            font-family: "Cascadia Code", monospace;
            line-height: 1.5;
          }
          .biodiff-kv {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 8px;
          }
          .biodiff-kv > div {
            padding: 10px;
            background: rgba(17,24,39,0.85);
            border: 1px solid #233041;
            border-radius: 10px;
          }
          .biodiff-kv strong { display: block; color: #9ecbff; font-size: 10px; text-transform: uppercase; margin-bottom: 6px; }
          .biodiff-empty {
            border: 1px dashed #34455b;
            border-radius: 12px;
            padding: 18px;
            color: #9fb0c3;
            text-align: center;
            line-height: 1.5;
            background: rgba(17,24,39,0.45);
          }
          .biodiff-canvas-shell {
            border: 1px solid #263345;
            border-radius: 14px;
            padding: 12px;
            background: #0d1117;
          }
          .biodiff-canvas {
            width: 100%;
            height: 520px;
            background: #0d1117;
            border-radius: 10px;
            border: 1px solid #263345;
          }
          .biodiff-grid-two {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
            gap: 10px;
          }
        </style>

        <div class="biodiff-hero biodiff-card">
          <div>
            <div class="biodiff-eyebrow">Version Intelligence Workbench</div>
            <div class="biodiff-title">Biological Diff / Merge Command Center</div>
            <div class="biodiff-subtitle">
              Revisión estructural de circuitos, triaje biológico, diff visual tipo SBOL y merge con verificación de integridad.
              La idea es que esta pestaña sirva para tomar decisiones reales, no para decorar la sidebar.
            </div>
          </div>
          <div class="biodiff-hero-actions">
            <button class="biodiff-btn biodiff-btn-success" data-action="auto-snapshot">Capturar editor</button>
            <button class="biodiff-btn biodiff-btn-primary" data-action="compare-latest">Comparar último snapshot</button>
            <button class="biodiff-btn biodiff-btn-ghost" data-action="refresh-all">Refrescar panel</button>
          </div>
        </div>

        <div id="bioDiffStatus" class="biodiff-status info">Workbench listo. Captura un snapshot o compara el editor actual contra una versión guardada.</div>

        <div class="biodiff-section-grid">
          <section class="biodiff-card">
            <div class="biodiff-card-header">
              <div class="biodiff-card-title">Live Design Fingerprint</div>
            </div>
            <div class="biodiff-card-body" id="bioDiffWorkspaceSummary"></div>
          </section>

          <section class="biodiff-card">
            <div class="biodiff-card-header">
              <div class="biodiff-card-title">Comparison Cockpit</div>
            </div>
            <div class="biodiff-card-body">
              <div class="biodiff-select-grid" style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div>
                  <label class="biodiff-field-label">Versión A</label>
                  <select id="diffLeftSelect" class="biodiff-select"></select>
                </div>
                <div>
                  <label class="biodiff-field-label">Versión B</label>
                  <select id="diffRightSelect" class="biodiff-select"></select>
                </div>
                <div style="grid-column:1 / -1;">
                  <label class="biodiff-field-label">Base para merge de 3 vías</label>
                  <select id="mergeBaseSelect" class="biodiff-select"></select>
                </div>
              </div>
              <div class="biodiff-button-row" style="margin-top:10px;">
                <button class="biodiff-btn biodiff-btn-primary" data-action="run-diff">Structural Diff</button>
                <button class="biodiff-btn biodiff-btn-accent" data-action="run-merge">Biological Merge</button>
                <button class="biodiff-btn biodiff-btn-ghost" data-action="swap-sides">Intercambiar A/B</button>
              </div>
              <div class="biodiff-subtle" style="margin-top:10px;">
                El diff compara topología biológica, parámetros, secuencias y conexiones. El merge no concatena texto: revalida host, biosafety, orden de partes y consistencia regulatoria.
              </div>
            </div>
          </section>
        </div>

        <section class="biodiff-card" style="margin-bottom:12px;">
          <div class="biodiff-card-header">
            <div class="biodiff-card-title">Snapshot Vault</div>
            <div class="biodiff-subtle">Bóveda de versiones listas para comparar, fusionar o promover como baseline.</div>
          </div>
          <div class="biodiff-card-body">
            <div class="biodiff-toolbar" style="margin-bottom:10px; align-items:center;">
              <input type="text" id="diffSnapshotName" class="biodiff-input" placeholder="Nombre de snapshot, por ejemplo host-switch-pre-merge" style="flex:1 1 260px;">
              <button class="biodiff-btn biodiff-btn-success" data-action="save-snapshot">Guardar snapshot</button>
              <button class="biodiff-btn biodiff-btn-ghost" data-action="prefill-snapshot">Autonombre</button>
            </div>
            <div id="diffSnapshotList" class="biodiff-snapshot-list"></div>
          </div>
        </section>

        <section class="biodiff-card">
          <div class="biodiff-card-header">
            <div class="biodiff-card-title">Review Console</div>
            <div class="biodiff-toolbar">
              <div id="bioDiffResultTabs" class="biodiff-tabbar"></div>
            </div>
          </div>
          <div class="biodiff-card-body">
            <div class="biodiff-toolbar" style="margin-bottom:10px; align-items:center;">
              <select id="bioDiffChangeFilter" class="biodiff-select" style="max-width:210px;">
                <option value="all">Todo</option>
                <option value="added">Añadidos</option>
                <option value="removed">Eliminados</option>
                <option value="modified">Modificados</option>
                <option value="unchanged">Sin cambios</option>
                <option value="risky">Solo cambios con riesgo</option>
              </select>
              <input type="search" id="bioDiffSearch" class="biodiff-search" placeholder="Buscar bloque, parte, host, conexión o secuencia..." style="flex:1 1 280px;">
            </div>
            <div id="bioDiffResultsHeader" class="biodiff-results-body" style="margin-bottom:10px;"></div>
            <div id="bioDiffResultsBody" class="biodiff-results-body"></div>
          </div>
        </section>
      </div>
    `;

    _bindSidebarEvents(container);
    _refreshWorkspaceSummary(container);
    _refreshSnapshotList(container);
    _refreshSelects(container);
    _renderResults(container);
  }

  function _bindSidebarEvents(container) {
    const nameInput = container.querySelector('#diffSnapshotName');
    if (nameInput) {
      nameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          _saveSnapshotFromInput(container);
        }
      });
    }

    const filterSelect = container.querySelector('#bioDiffChangeFilter');
    const searchInput = container.querySelector('#bioDiffSearch');
    if (filterSelect) {
      filterSelect.addEventListener('change', () => {
        _uiState.changeFilter = filterSelect.value || 'all';
        _renderResults(container);
      });
    }
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        _uiState.search = searchInput.value || '';
        _renderResults(container);
      });
    }

    container.addEventListener('click', async (event) => {
      const actionEl = event.target.closest('[data-action]');
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      const name = actionEl.dataset.name || '';

      switch (action) {
        case 'save-snapshot':
          _saveSnapshotFromInput(container);
          break;
        case 'prefill-snapshot':
          if (nameInput) nameInput.value = _buildSnapshotName();
          break;
        case 'auto-snapshot':
          _saveSnapshot(container, _buildSnapshotName());
          break;
        case 'refresh-all':
          _refreshWorkspaceSummary(container);
          _refreshSnapshotList(container);
          _refreshSelects(container);
          _renderResults(container);
          _setStatus(container, 'Panel refrescado. Se han recalculado fingerprint, snapshots y consola de revisión.', 'info');
          break;
        case 'compare-latest':
          _compareLatestSnapshot(container);
          break;
        case 'run-diff':
          _performDiff(container);
          break;
        case 'run-merge':
          _performMerge(container);
          break;
        case 'swap-sides':
          _swapSelectedVersions(container);
          break;
        case 'assign-left':
          _assignSnapshot(container, 'left', name);
          break;
        case 'assign-right':
          _assignSnapshot(container, 'right', name);
          break;
        case 'assign-base':
          _assignSnapshot(container, 'base', name);
          break;
        case 'compare-current':
          _assignSnapshot(container, 'left', name);
          _assignSnapshot(container, 'right', '_current');
          _performDiff(container);
          break;
        case 'delete-snapshot':
          deleteSnapshot(name);
          _refreshSnapshotList(container);
          _refreshSelects(container);
          _refreshWorkspaceSummary(container);
          _setStatus(container, `Snapshot ${name} eliminado de la bóveda.`, 'warning');
          break;
        case 'set-tab':
          _uiState.activeTab = actionEl.dataset.tab || 'overview';
          _renderResults(container);
          break;
        case 'apply-merge':
          _applyMergedCode(container);
          break;
        case 'copy-merge':
          await _copyMergedCode(container);
          break;
        case 'save-merged-snapshot':
          _saveMergedSnapshot(container);
          break;
      }
    });
  }

  function _getSnapshotOrEditorCode(name) {
    if (!name || name === '_current') return _getEditorCode();
    const snap = getSnapshot(name);
    return snap ? snap.code : null;
  }

  function _getEditorCode() {
    if (window._synbioState && window._synbioState.editor) {
      const model = window._synbioState.editor.getModel();
      return model ? model.getValue() : null;
    }
    return null;
  }

  function _setStatus(container, message, tone) {
    const statusEl = container.querySelector('#bioDiffStatus');
    if (!statusEl) return;
    statusEl.className = `biodiff-status ${tone || 'info'}`;
    statusEl.textContent = message;
  }

  function _buildSnapshotName() {
    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0'),
    ].join('');
    return `snapshot-${stamp}`;
  }

  function _saveSnapshotFromInput(container) {
    const nameInput = container.querySelector('#diffSnapshotName');
    const name = (nameInput && nameInput.value ? nameInput.value : '').trim() || _buildSnapshotName();
    _saveSnapshot(container, name);
    if (nameInput) nameInput.value = '';
  }

  function _saveSnapshot(container, name) {
    const code = _getEditorCode();
    if (!code) {
      _setStatus(container, 'No hay código activo en el editor para capturar un snapshot.', 'error');
      return;
    }
    saveSnapshot(name, code);
    _refreshWorkspaceSummary(container);
    _refreshSnapshotList(container);
    _refreshSelects(container);
    _setStatus(container, `Snapshot ${name} guardado con éxito. Ya está disponible para diff, merge o baseline.`, 'success');
  }

  function _compareLatestSnapshot(container) {
    const snaps = listSnapshots();
    if (!snaps.length) {
      _setStatus(container, 'No hay snapshots aún. Captura el editor actual para empezar una comparación seria.', 'warning');
      return;
    }
    _assignSnapshot(container, 'left', snaps[0].name);
    _assignSnapshot(container, 'right', '_current');
    _performDiff(container);
  }

  function _assignSnapshot(container, target, value) {
    const selectMap = {
      left: '#diffLeftSelect',
      right: '#diffRightSelect',
      base: '#mergeBaseSelect',
    };
    const select = container.querySelector(selectMap[target]);
    if (!select) return;
    select.value = value;
  }

  function _swapSelectedVersions(container) {
    const leftSel = container.querySelector('#diffLeftSelect');
    const rightSel = container.querySelector('#diffRightSelect');
    if (!leftSel || !rightSel) return;
    const temp = leftSel.value;
    leftSel.value = rightSel.value;
    rightSel.value = temp;
    _setStatus(container, 'Las versiones A y B se han intercambiado para comparar direcciones opuestas del cambio.', 'info');
  }

  function _performDiff(container) {
    const leftSel = container.querySelector('#diffLeftSelect');
    const rightSel = container.querySelector('#diffRightSelect');
    const leftCode = _getSnapshotOrEditorCode(leftSel ? leftSel.value : '_current');
    const rightCode = _getSnapshotOrEditorCode(rightSel ? rightSel.value : '_current');

    if (!leftCode || !rightCode) {
      _setStatus(container, 'No se pudo cargar una o ambas versiones. Revisa las selecciones o captura un snapshot válido.', 'error');
      return;
    }

    _currentDiff = structuralDiff(_parseCircuitFull(leftCode), _parseCircuitFull(rightCode));
    _currentMerge = null;
    _uiState.activeTab = 'overview';
    _renderResults(container);
    _setStatus(container, `Diff completado: ${_currentDiff.blockDiffs.length} bloques analizados y ${_currentDiff.summary.modified + _currentDiff.summary.added + _currentDiff.summary.removed} cambios estructurales relevantes.`, 'success');
  }

  function _performMerge(container) {
    const leftSel = container.querySelector('#diffLeftSelect');
    const rightSel = container.querySelector('#diffRightSelect');
    const baseSel = container.querySelector('#mergeBaseSelect');
    const leftCode = _getSnapshotOrEditorCode(leftSel ? leftSel.value : '_current');
    const rightCode = _getSnapshotOrEditorCode(rightSel ? rightSel.value : '_current');
    const baseCode = _getSnapshotOrEditorCode(baseSel ? baseSel.value : '');

    if (!leftCode || !rightCode) {
      _setStatus(container, 'Para ejecutar merge necesitas dos versiones reales y accesibles.', 'error');
      return;
    }

    _currentDiff = structuralDiff(_parseCircuitFull(leftCode), _parseCircuitFull(rightCode));
    _currentMerge = bioMerge(baseCode || '', leftCode, rightCode);
    _uiState.activeTab = 'merge';
    _renderResults(container);

    const validity = _currentMerge.semantic && _currentMerge.semantic.validity
      ? _currentMerge.semantic.validity
      : { status: 'unknown' };
    const tone = validity.status === 'valid' ? 'success'
      : validity.status === 'warning' ? 'warning'
      : validity.status === 'conflicted' || validity.status === 'invalid' ? 'error'
      : 'info';
    _setStatus(container, `Merge evaluado. Estado biológico: ${String(validity.status || 'unknown').toUpperCase()}.`, tone);
  }

  function _collectParsedMetrics(parsed) {
    const blocks = parsed && Array.isArray(parsed.blocks) ? parsed.blocks : [];
    const partCount = blocks.reduce((sum, block) => sum + ((block.parts || []).length), 0);
    const connectionCount = blocks.reduce((sum, block) => sum + ((block.connections || []).length), 0);
    const sequenceCount = blocks.reduce((sum, block) => sum + Object.keys(block.sequences || {}).length, 0);
    const hosts = Array.from(new Set(blocks.map(block => block.organism).filter(Boolean)));
    const biosafety = Array.from(new Set(blocks.map(block => block.biosafety).filter(Boolean)));
    return {
      blocks: blocks.length,
      parts: partCount,
      connections: connectionCount,
      sequences: sequenceCount,
      hosts,
      biosafety,
      topBlocks: blocks.slice(0, 4).map(block => `${block.name} (${(block.parts || []).length} partes)`),
    };
  }

  function _refreshWorkspaceSummary(container) {
    const summaryEl = container.querySelector('#bioDiffWorkspaceSummary');
    if (!summaryEl) return;

    const code = _getEditorCode();
    if (!code) {
      summaryEl.innerHTML = '<div class="biodiff-empty">No hay modelo activo en el editor. Abre un diseño BioScript para activar fingerprint, snapshots y comparaciones.</div>';
      return;
    }

    const parsed = _parseCircuitFull(code);
    const metrics = _collectParsedMetrics(parsed);
    const snapCount = listSnapshots().length;
    summaryEl.innerHTML = `
      <div class="biodiff-metric-grid">
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Bloques</div>
          <div class="biodiff-metric-value">${metrics.blocks}</div>
          <div class="biodiff-metric-meta">Circuitos, modules o pathways parseados</div>
        </div>
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Partes</div>
          <div class="biodiff-metric-value">${metrics.parts}</div>
          <div class="biodiff-metric-meta">Promoters, CDS, RBS, terminators y más</div>
        </div>
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Conexiones</div>
          <div class="biodiff-metric-value">${metrics.connections}</div>
          <div class="biodiff-metric-meta">Interacciones regulatorias detectadas</div>
        </div>
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Snapshots</div>
          <div class="biodiff-metric-value">${snapCount}</div>
          <div class="biodiff-metric-meta">Versiones listas para diff o merge</div>
        </div>
      </div>
      <div class="biodiff-kv" style="margin-top:10px;">
        <div>
          <strong>Hosts detectados</strong>
          <div>${metrics.hosts.length ? metrics.hosts.map(host => `<span class="biodiff-pill unchanged">${_escHtml(host)}</span>`).join(' ') : '<span class="biodiff-muted">Sin host declarado</span>'}</div>
        </div>
        <div>
          <strong>Biosafety</strong>
          <div>${metrics.biosafety.length ? metrics.biosafety.map(level => `<span class="biodiff-pill modified">${_escHtml(level)}</span>`).join(' ') : '<span class="biodiff-muted">Sin biosafety</span>'}</div>
        </div>
        <div>
          <strong>Bloques líderes</strong>
          <div>${metrics.topBlocks.length ? metrics.topBlocks.map(item => `<div class="biodiff-subtle">• ${_escHtml(item)}</div>`).join('') : '<span class="biodiff-muted">Sin bloques identificados</span>'}</div>
        </div>
      </div>
    `;
  }

  function _refreshSnapshotList(container) {
    const listEl = container.querySelector('#diffSnapshotList');
    if (!listEl) return;

    const snaps = listSnapshots();
    if (snaps.length === 0) {
      listEl.innerHTML = '<div class="biodiff-empty">Todavía no hay snapshots. Captura el editor actual para construir historial, comparar iteraciones y preparar merges de 3 vías.</div>';
      return;
    }

    listEl.innerHTML = snaps.map(s => {
      return `
        <div class="biodiff-snapshot-card">
          <div class="biodiff-snapshot-head">
            <div>
              <div class="biodiff-snapshot-name">${_escHtml(s.name)}</div>
              <div class="biodiff-snapshot-meta">${s.blockCount} bloques · ${s.partCount} partes · ${_formatTimestamp(s.timestamp)}</div>
            </div>
            <span class="biodiff-pill unchanged">vault</span>
          </div>
          <div class="biodiff-button-row" style="margin-top:10px;">
            <button class="biodiff-mini-btn" data-action="assign-left" data-name="${_escHtml(s.name)}">Usar en A</button>
            <button class="biodiff-mini-btn" data-action="assign-right" data-name="${_escHtml(s.name)}">Usar en B</button>
            <button class="biodiff-mini-btn" data-action="assign-base" data-name="${_escHtml(s.name)}">Usar como base</button>
            <button class="biodiff-mini-btn" data-action="compare-current" data-name="${_escHtml(s.name)}">Comparar con editor</button>
            <button class="biodiff-mini-btn" data-action="delete-snapshot" data-name="${_escHtml(s.name)}">Eliminar</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function _refreshSelects(container) {
    const snaps = listSnapshots();
    const leftSel = container.querySelector('#diffLeftSelect');
    const rightSel = container.querySelector('#diffRightSelect');
    const baseSel = container.querySelector('#mergeBaseSelect');
    const previous = {
      left: leftSel ? leftSel.value : '_current',
      right: rightSel ? rightSel.value : '_current',
      base: baseSel ? baseSel.value : '',
    };

    const makeOpts = () => {
      let html = '<option value="_current">Editor actual</option>';
      for (const s of snaps) {
        html += `<option value="${_escHtml(s.name)}">${_escHtml(s.name)} (${s.partCount} partes)</option>`;
      }
      return html;
    };

    if (leftSel) {
      leftSel.innerHTML = makeOpts();
      leftSel.value = _hasOption(leftSel, previous.left) ? previous.left : (snaps[0] ? snaps[0].name : '_current');
    }
    if (rightSel) {
      rightSel.innerHTML = makeOpts();
      rightSel.value = _hasOption(rightSel, previous.right) ? previous.right : '_current';
    }
    if (baseSel) {
      baseSel.innerHTML = '<option value="">Sin base (merge de 2 vías)</option>';
      for (const s of snaps) {
        baseSel.innerHTML += `<option value="${_escHtml(s.name)}">${_escHtml(s.name)}</option>`;
      }
      baseSel.value = _hasOption(baseSel, previous.base) ? previous.base : '';
    }
  }

  function _renderResults(container) {
    const headerEl = container.querySelector('#bioDiffResultsHeader');
    const bodyEl = container.querySelector('#bioDiffResultsBody');
    const tabsEl = container.querySelector('#bioDiffResultTabs');
    if (!headerEl || !bodyEl || !tabsEl) return;

    const hasDiff = !!_currentDiff;
    const hasMerge = !!_currentMerge;
    const tabs = hasMerge
      ? [
          ['overview', 'Overview'],
          ['changes', 'Changes'],
          ['risks', 'Risks'],
          ['visual', 'Visual'],
          ['merge', 'Merge Deck'],
        ]
      : hasDiff
        ? [
            ['overview', 'Overview'],
            ['changes', 'Changes'],
            ['risks', 'Risks'],
            ['visual', 'Visual'],
          ]
        : [];

    if (!tabs.some(([key]) => key === _uiState.activeTab)) {
      _uiState.activeTab = 'overview';
    }

    tabsEl.innerHTML = tabs.map(([key, label]) => `
      <button class="biodiff-tab ${_uiState.activeTab === key ? 'is-active' : ''}" data-action="set-tab" data-tab="${key}">${label}</button>
    `).join('');

    if (!hasDiff && !hasMerge) {
      headerEl.innerHTML = '';
      bodyEl.innerHTML = `
        <div class="biodiff-empty">
          La consola está preparada pero aún no tiene un diff o merge cargado.<br>
          Flujo recomendado: captura snapshot, selecciona A y B, ejecuta Structural Diff y luego pasa a Biological Merge si quieres consolidar versiones.
        </div>
      `;
      return;
    }

    headerEl.innerHTML = _renderSummaryHeader();

    if (_uiState.activeTab === 'overview') {
      bodyEl.innerHTML = _renderOverviewBody();
      return;
    }
    if (_uiState.activeTab === 'changes') {
      bodyEl.innerHTML = _renderChangesBody();
      return;
    }
    if (_uiState.activeTab === 'risks') {
      bodyEl.innerHTML = _renderRisksBody();
      return;
    }
    if (_uiState.activeTab === 'visual') {
      bodyEl.innerHTML = _renderVisualBody();
      const canvasEl = bodyEl.querySelector('#bioDiffCanvas');
      if (canvasEl && _currentDiff) {
        canvasEl.style.height = `${Math.max(460, (_currentDiff.blockDiffs.length || 1) * 130 + 140)}px`;
        renderVisualDiff(canvasEl, _currentDiff);
        _diffCanvas = canvasEl;
      }
      return;
    }
    if (_uiState.activeTab === 'merge') {
      bodyEl.innerHTML = _renderMergeBody();
    }
  }

  function _renderSummaryHeader() {
    const diff = _currentDiff;
    const merge = _currentMerge;
    const semantic = merge && merge.semantic ? merge.semantic : null;
    const validity = semantic ? semantic.validity : null;
    const totalFindings = _flattenDiffEntries(diff).length;
    return `
      <div class="biodiff-metric-grid">
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Added</div>
          <div class="biodiff-metric-value" style="color:${DIFF_COLORS.added.text};">${diff ? diff.summary.added : 0}</div>
          <div class="biodiff-metric-meta">Elementos estructurales incorporados</div>
        </div>
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Removed</div>
          <div class="biodiff-metric-value" style="color:${DIFF_COLORS.removed.text};">${diff ? diff.summary.removed : 0}</div>
          <div class="biodiff-metric-meta">Elementos eliminados o ausentes</div>
        </div>
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Modified</div>
          <div class="biodiff-metric-value" style="color:${DIFF_COLORS.modified.text};">${diff ? diff.summary.modified : 0}</div>
          <div class="biodiff-metric-meta">Cambios paramétricos, secuenciales o topológicos</div>
        </div>
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Review Items</div>
          <div class="biodiff-metric-value">${totalFindings}</div>
          <div class="biodiff-metric-meta">Puntos navegables en esta consola</div>
        </div>
        ${merge ? `
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Merge Verdict</div>
          <div class="biodiff-metric-value" style="font-size:16px; color:${_mergeVerdictColor(validity)};">${String(validity?.status || 'unknown').toUpperCase()}</div>
          <div class="biodiff-metric-meta">${_escHtml(validity?.summary || 'Sin veredicto')}</div>
        </div>
        <div class="biodiff-metric">
          <div class="biodiff-metric-label">Auto-resolved</div>
          <div class="biodiff-metric-value">${merge.autoResolved}</div>
          <div class="biodiff-metric-meta">Bloques decididos sin arbitraje manual</div>
        </div>
        ` : ''}
      </div>
    `;
  }

  function _renderOverviewBody() {
    const diff = _currentDiff;
    const merge = _currentMerge;
    const semantic = merge && merge.semantic ? merge.semantic : null;
    const blockCards = (diff && diff.blockDiffs.length)
      ? diff.blockDiffs.map(block => `
          <div class="biodiff-summary-card">
            <div class="biodiff-entry-head">
              <div>
                <div class="biodiff-entry-title">${_escHtml(block.blockName)}</div>
                <div class="biodiff-entry-meta">${_escHtml(block.blockType || 'block')} · ${block.partDiffs.length} part diffs · ${block.sequenceChanges.length} sequence diffs · ${block.connectionChanges.length} connection diffs</div>
              </div>
              <span class="biodiff-pill ${block.status}">${block.status}</span>
            </div>
            <div class="biodiff-subtle" style="margin-top:8px;">
              ${_escHtml(_summarizeBlock(block))}
            </div>
          </div>
        `).join('')
      : '<div class="biodiff-empty">No hay bloques para resumir.</div>';

    const semanticPanel = semantic ? `
      <div class="biodiff-summary-card">
        <div class="biodiff-entry-title">Executive biological verdict</div>
        <div class="biodiff-kv" style="margin-top:10px;">
          <div><strong>Qué cambió</strong>${_escHtml(semantic.answers.whatChanged)}</div>
          <div><strong>Impacto</strong>${_escHtml(semantic.answers.impact)}</div>
          <div><strong>Riesgo</strong>${_escHtml(semantic.answers.risk)}</div>
          <div><strong>Validez</strong>${_escHtml(semantic.answers.valid)}</div>
        </div>
      </div>
    ` : '';

    return `
      ${semanticPanel}
      <div class="biodiff-grid-two">
        ${blockCards}
      </div>
    `;
  }

  function _renderChangesBody() {
    const entries = _filterEntries(_flattenDiffEntries(_currentDiff));
    if (!entries.length) {
      return '<div class="biodiff-empty">No hay entradas que coincidan con el filtro actual.</div>';
    }
    return entries.map(entry => `
      <div class="biodiff-entry-card">
        <div class="biodiff-entry-head">
          <div>
            <div class="biodiff-entry-title">${_escHtml(entry.title)}</div>
            <div class="biodiff-entry-meta">${_escHtml(entry.block)} · ${_escHtml(entry.category)} · ${_escHtml(entry.status)}</div>
          </div>
          <div class="biodiff-button-row">
            <span class="biodiff-pill ${entry.status}">${entry.status}</span>
            <span class="biodiff-pill ${entry.risk}">${entry.risk}</span>
          </div>
        </div>
        <div class="biodiff-subtle" style="margin-top:8px;">${_escHtml(entry.detail)}</div>
      </div>
    `).join('');
  }

  function _renderRisksBody() {
    const risks = _collectRiskEntries();
    if (!risks.length) {
      return '<div class="biodiff-empty">No se detectan riesgos relevantes con el contexto cargado. Aun así conviene revisar el diff visual antes de cerrar el cambio.</div>';
    }
    return risks.map(risk => `
      <div class="biodiff-risk-card">
        <div class="biodiff-risk-head">
          <div>
            <div class="biodiff-risk-title">${_escHtml(risk.title)}</div>
            <div class="biodiff-entry-meta">${_escHtml(risk.block)} · ${_escHtml(risk.level)}</div>
          </div>
          <span class="biodiff-pill ${risk.level}">${risk.level}</span>
        </div>
        <div class="biodiff-subtle" style="margin-top:8px;">${_escHtml(risk.message)}</div>
        ${risk.resolution ? `<div class="biodiff-subtle" style="margin-top:8px; color:#9ecbff;">Resolución sugerida: ${_escHtml(risk.resolution)}</div>` : ''}
      </div>
    `).join('');
  }

  function _renderVisualBody() {
    const diff = _currentDiff;
    if (!diff) return '<div class="biodiff-empty">No hay diff cargado para renderizar visualmente.</div>';
    return `
      <div class="biodiff-canvas-shell">
        <div class="biodiff-subtle" style="margin-bottom:10px;">
          Vista lateral izquierda/derecha con colorimetría de cambios. Verde = añadido, rojo = eliminado, ámbar = modificado, gris = sin cambios.
        </div>
        <canvas id="bioDiffCanvas" class="biodiff-canvas"></canvas>
      </div>
    `;
  }

  function _renderMergeBody() {
    const merge = _currentMerge;
    if (!merge) return '<div class="biodiff-empty">No hay merge ejecutado todavía. Usa Biological Merge desde el cockpit.</div>';
    const semantic = merge.semantic || null;
    const validity = semantic ? semantic.validity : null;
    const applyDisabled = !merge.merged || (validity && !validity.isValid);

    const conflictsHtml = merge.conflicts.length
      ? merge.conflicts.map(conflict => `
          <div class="biodiff-risk-card">
            <div class="biodiff-risk-head">
              <div>
                <div class="biodiff-risk-title">${_escHtml(conflict.blockName)}</div>
                <div class="biodiff-entry-meta">${_escHtml(conflict.type)} · ${_escHtml(conflict.severity || 'warning')}</div>
              </div>
              <span class="biodiff-pill incompatible">conflict</span>
            </div>
            <div class="biodiff-subtle" style="margin-top:8px;">${_escHtml(conflict.description)}</div>
            <div class="biodiff-subtle" style="margin-top:8px; color:#9ecbff;">Resolución sugerida: ${_escHtml(conflict.suggestion || 'Resolver manualmente el conflicto.')}</div>
            ${(conflict.details || []).map(detail => `<div class="biodiff-subtle" style="margin-top:6px;">• ${_escHtml(detail)}</div>`).join('')}
          </div>
        `).join('')
      : '<div class="biodiff-summary-card"><div class="biodiff-entry-title">Sin conflictos estructurales pendientes</div><div class="biodiff-subtle" style="margin-top:8px;">El motor no detectó colisiones irresolubles a nivel de bloque o ya pudo reconciliarlas automáticamente.</div></div>';

    const validationsHtml = merge.validations.length
      ? merge.validations.map(validation => `
          <div class="biodiff-entry-card">
            <div class="biodiff-entry-head">
              <div>
                <div class="biodiff-entry-title">${_escHtml(validation.block || 'merge')}</div>
                <div class="biodiff-entry-meta">${_escHtml(validation.type)}</div>
              </div>
              <span class="biodiff-pill ${validation.severity}">${validation.severity}</span>
            </div>
            <div class="biodiff-subtle" style="margin-top:8px;">${_escHtml(validation.message)}</div>
          </div>
        `).join('')
      : '<div class="biodiff-empty">No hay validaciones post-merge que mostrar.</div>';

    return `
      <div class="biodiff-grid-two">
        <div class="biodiff-summary-card">
          <div class="biodiff-entry-title">Merge Strategy Deck</div>
          <div class="biodiff-kv" style="margin-top:10px;">
            <div><strong>Estrategia</strong>${merge.strategy === 'three-way' ? 'Three-way merge con baseline' : 'Two-way merge sin baseline'}</div>
            <div><strong>Auto-resueltos</strong>${merge.autoResolved}</div>
            <div><strong>Warnings</strong>${merge.warnings.length}</div>
            <div><strong>Validations</strong>${merge.validations.length}</div>
          </div>
        </div>
        ${semantic ? `
        <div class="biodiff-summary-card">
          <div class="biodiff-entry-title">Biological verdict</div>
          <div class="biodiff-subtle" style="margin-top:8px;">${_escHtml(semantic.answers.valid)}</div>
          <div class="biodiff-button-row" style="margin-top:10px;">
            <span class="biodiff-pill ${validity && validity.isValid ? 'valid' : 'incompatible'}">${_escHtml(validity?.status || 'unknown')}</span>
            <span class="biodiff-pill ${semantic.riskLevel || 'safe'}">${_escHtml(semantic.riskLevel || 'safe')}</span>
          </div>
        </div>` : ''}
      </div>

      <div class="biodiff-grid-two">
        <div>
          <div class="biodiff-card-title" style="margin-bottom:8px;">Conflict Ledger</div>
          ${conflictsHtml}
        </div>
        <div>
          <div class="biodiff-card-title" style="margin-bottom:8px;">Validation Ledger</div>
          ${validationsHtml}
        </div>
      </div>

      ${merge.merged ? `
        <div class="biodiff-summary-card">
          <div class="biodiff-entry-head">
            <div>
              <div class="biodiff-entry-title">Merged code preview</div>
              <div class="biodiff-entry-meta">Vista previa lista para copiar, aplicar al editor o guardar como snapshot consolidado.</div>
            </div>
            <div class="biodiff-button-row">
              <button class="biodiff-btn biodiff-btn-ghost" data-action="copy-merge">Copiar</button>
              <button class="biodiff-btn biodiff-btn-success" data-action="save-merged-snapshot">Guardar snapshot mergeado</button>
              <button class="biodiff-btn biodiff-btn-primary" data-action="apply-merge" ${applyDisabled ? 'disabled' : ''}>${applyDisabled ? 'Merge bloqueado' : 'Aplicar al editor'}</button>
            </div>
          </div>
          <textarea id="bioDiffMergedCode" class="biodiff-textarea biodiff-code-preview" readonly>${_escHtml(merge.merged)}</textarea>
        </div>
      ` : ''}
    `;
  }

  function _flattenDiffEntries(diff) {
    if (!diff) return [];
    const entries = [];
    for (const block of diff.blockDiffs || []) {
      for (const meta of block.metaChanges || []) {
        entries.push({
          block: block.blockName,
          category: meta.field,
          status: 'modified',
          risk: meta.severity === 'critical' ? 'high' : 'warning',
          title: `${block.blockName} · ${meta.field}`,
          detail: `${meta.left} → ${meta.right}`,
        });
      }
      for (const part of block.partDiffs || []) {
        const subject = part.right || part.left;
        if (!subject) continue;
        entries.push({
          block: block.blockName,
          category: subject.role,
          status: part.status,
          risk: _partRisk(subject.role, part.status),
          title: `${block.blockName} · ${subject.role} ${subject.name}`,
          detail: part.paramChanges && part.paramChanges.length
            ? part.paramChanges.map(change => `${change.param}: ${change.left}→${change.right}`).join(', ')
            : `Cambio ${part.status} en ${subject.role}`,
        });
      }
      for (const sequence of block.sequenceChanges || []) {
        entries.push({
          block: block.blockName,
          category: 'sequence',
          status: sequence.status,
          risk: sequence.status === 'modified' && ((sequence.editDistance || 0) > 25 || Math.abs((sequence.gcLeft || 0) - (sequence.gcRight || 0)) > 10) ? 'high' : 'warning',
          title: `${block.blockName} · sequence ${sequence.name}`,
          detail: sequence.status === 'modified'
            ? `Edit distance ${sequence.editDistance}, GC ${sequence.gcLeft}% → ${sequence.gcRight}%`
            : `Sequence ${sequence.status}`,
        });
      }
      for (const connection of block.connectionChanges || []) {
        entries.push({
          block: block.blockName,
          category: 'connection',
          status: connection.status,
          risk: connection.status === 'removed' ? 'high' : 'warning',
          title: `${block.blockName} · ${connection.connection.type} ${connection.connection.target}`,
          detail: `Interacción ${connection.status}${connection.connection.source ? ` desde ${connection.connection.source}` : ''}`,
        });
      }
      for (const parameter of block.parameterChanges || []) {
        entries.push({
          block: block.blockName,
          category: 'parameter',
          status: parameter.status,
          risk: 'warning',
          title: `${block.blockName} · parámetro ${parameter.name}`,
          detail: `${parameter.left ? `${parameter.left.value}${parameter.left.unit || ''}` : '∅'} → ${parameter.right ? `${parameter.right.value}${parameter.right.unit || ''}` : '∅'}`,
        });
      }
    }
    return entries;
  }

  function _filterEntries(entries) {
    const filter = _uiState.changeFilter || 'all';
    const search = _normalizeText(_uiState.search || '');
    return entries.filter(entry => {
      if (filter === 'risky' && !['warning', 'high', 'incompatible', 'error'].includes(entry.risk)) return false;
      if (filter !== 'all' && filter !== 'risky' && entry.status !== filter) return false;
      if (!search) return true;
      const haystack = _normalizeText(`${entry.block} ${entry.category} ${entry.title} ${entry.detail}`);
      return haystack.includes(search);
    });
  }

  function _collectRiskEntries() {
    if (_currentMerge && _currentMerge.semantic) {
      const semantic = _currentMerge.semantic;
      return (semantic.risks || []).map((risk, index) => ({
        title: `Risk ${index + 1}`,
        block: 'merge',
        level: risk.level || 'warning',
        message: risk.message,
        resolution: risk.resolution,
      }));
    }
    return _filterEntries(_flattenDiffEntries(_currentDiff))
      .filter(entry => ['warning', 'high', 'incompatible', 'error'].includes(entry.risk))
      .map(entry => ({
        title: entry.title,
        block: entry.block,
        level: entry.risk,
        message: entry.detail,
        resolution: 'Revisar el cambio estructural y validar su impacto biológico antes de aceptarlo.',
      }));
  }

  function _summarizeBlock(block) {
    const parts = (block.partDiffs || []).filter(item => item.status !== 'unchanged').length;
    const meta = (block.metaChanges || []).length;
    const seqs = (block.sequenceChanges || []).length;
    const conns = (block.connectionChanges || []).length;
    if (block.status === 'unchanged') return 'Sin diferencias estructurales relevantes en este bloque.';
    return `${parts} cambios en partes, ${meta} en metadata, ${seqs} en secuencias y ${conns} en conexiones.`;
  }

  function _mergeVerdictColor(validity) {
    if (!validity) return '#8b949e';
    if (validity.status === 'valid') return '#3fb950';
    if (validity.status === 'warning') return '#d29922';
    return '#f85149';
  }

  function _partRisk(role, status) {
    if (status === 'unchanged') return 'safe';
    if (['cds', 'gene', 'origin', 'operator'].includes(role)) return 'high';
    if (role === 'promoter' && status !== 'unchanged') return 'high';
    return 'warning';
  }

  function _formatTimestamp(timestamp) {
    const date = new Date(timestamp);
    return `${date.toLocaleDateString()} · ${date.toLocaleTimeString()}`;
  }

  function _hasOption(select, value) {
    return !!Array.from(select.options || []).find(option => option.value === value);
  }

  async function _copyMergedCode(container) {
    if (!_currentMerge || !_currentMerge.merged) return;
    const text = _currentMerge.merged;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        _setStatus(container, 'Merged code copiado al portapapeles.', 'success');
        return;
      }
    } catch (_) {}
    _setStatus(container, 'No se pudo copiar automáticamente. El preview sigue disponible para revisión manual.', 'warning');
  }

  function _applyMergedCode(container) {
    if (!_currentMerge || !_currentMerge.merged) return;
    if (window._synbioState && window._synbioState.editor) {
      const model = window._synbioState.editor.getModel();
      if (model) {
        model.pushEditOperations(
          [],
          [{ range: model.getFullModelRange(), text: _currentMerge.merged }],
          () => null
        );
        _refreshWorkspaceSummary(container);
        _setStatus(container, 'Merge aplicado al editor con soporte de undo. Puedes seguir auditándolo desde esta misma consola.', 'success');
      }
    }
  }

  function _saveMergedSnapshot(container) {
    if (!_currentMerge || !_currentMerge.merged) return;
    const name = `merged-${_buildSnapshotName()}`;
    saveSnapshot(name, _currentMerge.merged);
    _refreshSnapshotList(container);
    _refreshSelects(container);
    _refreshWorkspaceSummary(container);
    _setStatus(container, `Snapshot ${name} guardado a partir del merge calculado.`, 'success');
  }

  /** HTML-escape utility */
  function _escHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §9 — CONVENIENCE: Diff from code strings
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Quick diff between two code strings.
   * @param {string} codeA
   * @param {string} codeB
   * @returns {DiffResult}
   */
  function diffCodes(codeA, codeB) {
    const a = _parseCircuitFull(codeA);
    const b = _parseCircuitFull(codeB);
    return structuralDiff(a, b);
  }

  /**
   * Quick diff between a snapshot and current editor code.
   * @param {string} snapshotName
   * @returns {DiffResult|null}
   */
  function diffSnapshotVsCurrent(snapshotName) {
    const snap = getSnapshot(snapshotName);
    if (!snap) return null;
    const code = _getEditorCode();
    if (!code) return null;
    const current = _parseCircuitFull(code);
    return structuralDiff(snap.parsed, current);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §10 — PUBLIC API
     ═══════════════════════════════════════════════════════════════════════ */

  return {
    // Version snapshots
    saveSnapshot,
    getSnapshot,
    listSnapshots,
    deleteSnapshot,

    // Structural diff
    structuralDiff,
    diffCodes,
    diffSnapshotVsCurrent,

    // Biology-aware merge
    bioMerge,

    // Visual rendering
    renderVisualDiff,
    renderSidebar,

    // Internal (for testing / extension)
    _parseCircuitFull,
    _lcsAlignment,
    _validateMergedCircuit,
    _calcTm,
  };

})();
