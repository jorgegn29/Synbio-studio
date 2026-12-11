/* Transcriptional interference between neighbouring transcription units.
   The older checks only notice a missing part: DRC-002 (a gene and no
   terminator anywhere) and DRC-003 (two promoter lines a few rows apart).
   This module rebuilds each unit in source order — promoter, intermediate
   parts, terminator — and looks at the junction with the next unit.

   Syntax is only what the repo already parses:
   - Canvas lines `promoter:`, `rbs:`, `gene:`, `cds:`, `terminator:`,
     `operator:`, `reporter:`, `origin:`, `insulator:`, `spacer:`
     (sbol-visual-engine parseBioScript and the Export Manager collector).
   - The same words as a block, `promoter pLac { ... }`, including the
     one-line gene block in client/snippets/bioscript.json
     (`gene lacI { promoter: pTet, rbs: B0034, terminator: B0015 }`).
   - `sequence name = "ATGC..."` and `sequence: "ATGC..."` (client/README,
     snippets, codon-harmonization-core).
   - Arrow chains `pLambda -> B0034 -> LacI -> B0015`. `~>` stays a
     regulatory link, as in examples/repressilator/repressilator.bio.
   - `let name: Promoter = pLac` when the file has no arrow chain
     (tool-panels-ext collectExportParts).
   - Strand inside a block: `strand: +`, `-`, `forward`, `reverse`, or
     `complement` (plasmid-map-engine parseBioScript). A unit with no
     strand is the forward strand, and the report says so.
   - A terminator is bidirectional when the block says `bidirectional: true`
     or `type: bidirectional` (the completion in ai-design-assistant and
     the canvas presets), or when the registry id is one the repo already
     marks: BBa_B0010 (parts library), BBa_B0012 (intellisense), BBa_B0015
     and L3S2P21 (circuit-canvas presets). `name:` and `registry:` inside
     the terminator block are the registry id, not the local name.
   - `promoter Name;` with a semicolon and no colon is a declaration, not
     a placed part (examples/test-lsp-real.bio). It does not open a unit.
   - `let alias: Terminator = term_B0015` resolves in a later `->` chain.
     term_rrnB and term_T1 are BBa_B0010, the mapping in
     plasmid-assembly-engine.ts and protocol-generator.ts.
   - Neighbours and the circular junction stay inside one circuit, module,
     device, pathway, system, or plasmid. A blank line may sit between a
     block header and its `{`. Divergent promoters are head-to-head only
     when the written part order has nothing between those promoters.
   - The design is circular when it declares `plasmid`, an `origin` part
     or `origin:` property (the plasmid snippet), or a GenBank LOCUS line
     marked circular (plasmid-map-engine parseGenBank).

   Read-through fractions come from SimEngine.PARAMS.terminatorLeakage.
   They are registry estimates, not a measurement of this design.
   Nothing here rewrites a sequence. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TranscriptionInterferenceCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PART_HEAD = /^(promoter|rbs|cds|gene|terminator|operator|reporter|origin|insulator|riboswitch|aptamer|spacer|coding)\b/i;
  const CONTAINER_HEAD = /^(?:safe\s+)?(circuit|device|pathway|system|plasmid|module|chassis)\s+([A-Za-z_][\w]*)\b/i;
  /* Ids the repo already calls bidirectional. Matched on the registry id,
     so B0015, BBa_B0015 and term_B0015 are the same part. */
  const BIDIRECTIONAL_IDS = ['B0010', 'B0012', 'B0015', 'L3S2P21'];
  /* Terminator names already mapped in plasmid-assembly-engine.ts and
     protocol-generator.ts. rrnB T1 is BBa_B0010 (parts library, explorer-data). */
  const TERMINATOR_ALIASES = {
    termt1: 'BBa_B0010',
    termrrnb: 'BBa_B0010',
    rrnbt1: 'BBa_B0010',
    termb0010: 'BBa_B0010',
    termb0012: 'BBa_B0012',
    termb0015: 'BBa_B0015',
    dblterm: 'BBa_B0015',
  };
  const ESTIMATE = 'Es una estimación a partir de la tabla terminatorLeakage del registro iGEM (sim-engine.js), no una medida.';

  function emptyReport() {
    return {
      units: [],
      diagnostics: [],
      assumptions: [],
      circular: false,
      leakageSource: null,
    };
  }

  function uncomment(text) {
    const src = String(text || '').replace(/\r/g, '');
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

  function leakageTable() {
    const scope = typeof globalThis !== 'undefined' ? globalThis : {};
    const live = scope.SimEngine && scope.SimEngine.PARAMS && scope.SimEngine.PARAMS.terminatorLeakage;
    if (live) return live;
    if (typeof require === 'function') {
      try {
        const sim = require('./sim-engine.js');
        if (sim && sim.PARAMS && sim.PARAMS.terminatorLeakage) return sim.PARAMS.terminatorLeakage;
      } catch (_) { /* classic browser script */ }
    }
    return null;
  }

  function compactName(name) {
    return String(name || '').replace(/_\d+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function containsBounded(compact, id) {
    if (!id) return false;
    let from = 0;
    while (from <= compact.length - id.length) {
      const at = compact.indexOf(id, from);
      if (at < 0) return false;
      const before = at > 0 ? compact[at - 1] : '';
      const after = compact[at + id.length] || '';
      if (!/\d/.test(before) && !/\d/.test(after)) return true;
      from = at + 1;
    }
    return false;
  }

  function matchTableKey(name, table) {
    if (!table) return null;
    const compact = compactName(name);
    const keys = Object.keys(table).filter((key) => key !== '_default');
    let best = null;
    keys.forEach((key) => {
      const full = key.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const short = full.replace(/^BBA/, '');
      if (!short || !containsBounded(compact, short)) return;
      if (!best || short.length > best.short.length) best = { key, short };
    });
    return best ? best.key : null;
  }

  function formatFraction(value) {
    const rounded = Math.round(Number(value) * 10000) / 10000;
    return String(rounded);
  }

  function leakageFor(name, table) {
    const data = table || leakageTable();
    if (!data) return null;
    const aliased = TERMINATOR_ALIASES[foldAlias(name)] || name;
    const key = matchTableKey(aliased, data);
    const recognized = !!key;
    const leakage = recognized ? Number(data[key]) : Number(data._default);
    const cutoff = Number(data._default);
    return {
      name: String(name || ''),
      key,
      leakage,
      recognized,
      usedDefault: !recognized,
      weak: recognized && leakage > cutoff,
    };
  }

  function registryBidirectional(name) {
    const compact = compactName(name);
    return BIDIRECTIONAL_IDS.some((id) => containsBounded(compact, id));
  }

  function terminatorIsBidirectional(part) {
    if (!part || part.type !== 'terminator') return false;
    if (part.bidirectional === false) return false;
    if (part.bidirectional === true) return true;
    if (String(part.typeProp || '').toLowerCase() === 'bidirectional') return true;
    if (part.registry && registryBidirectional(part.registry)) return true;
    return registryBidirectional(part.name);
  }

  function cleanValue(raw) {
    return String(raw || '').trim().replace(/[;,]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function parseStrand(value) {
    const token = cleanValue(value).toLowerCase();
    if (token === '-' || token === 'reverse' || token === 'complement') return '-';
    if (token === '+' || token === 'forward') return '+';
    return null;
  }

  function parseBool(value) {
    const token = cleanValue(value).toLowerCase();
    if (token === 'true' || token === 'yes' || token === '1') return true;
    if (token === 'false' || token === 'no' || token === '0') return false;
    return null;
  }

  function makePart(spec) {
    return {
      type: spec.type,
      name: spec.name,
      line: spec.line,
      strand: spec.strand || null,
      strandDeclared: !!spec.strandDeclared,
      bidirectional: spec.bidirectional == null ? null : spec.bidirectional,
      typeProp: spec.typeProp || null,
      sequenceLength: spec.sequenceLength || 0,
    };
  }

  function splitFields(text) {
    const parts = [];
    let buf = '';
    let quote = null;
    const flush = () => {
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
    };
    for (const ch of String(text || '')) {
      if (quote) {
        buf += ch;
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        buf += ch;
        continue;
      }
      if (ch === ',' || ch === ';') {
        flush();
        continue;
      }
      buf += ch;
    }
    flush();
    return parts;
  }

  function fieldsOf(inner) {
    const fields = [];
    inner.forEach((row) => {
      splitFields(row.text).forEach((chunk) => {
        const match = chunk.match(/^([A-Za-z_][\w]*)\s*[:=]\s*(.+)$/);
        if (!match) return;
        fields.push({ key: match[1].toLowerCase(), value: cleanValue(match[2]), line: row.n });
      });
    });
    return fields;
  }

  function applyStrand(part, fields) {
    const strandField = fields.find((field) => field.key === 'strand');
    if (!strandField) return part;
    const strand = parseStrand(strandField.value);
    if (!strand) return part;
    part.strand = strand;
    part.strandDeclared = true;
    return part;
  }

  function applyTerminatorFlags(part, fields) {
    const flag = fields.find((field) => field.key === 'bidirectional');
    const kind = fields.find((field) => field.key === 'type');
    if (flag) part.bidirectional = parseBool(flag.value);
    if (kind) part.typeProp = cleanValue(kind.value).toLowerCase();
    const named = fields.find((field) => field.key === 'name' || field.key === 'registry' || field.key === 'registryid');
    if (named && named.value) part.registry = named.value;
    const sequence = fields.find((field) => field.key === 'sequence');
    if (sequence) part.sequenceLength = sequence.value.replace(/\s+/g, '').length;
    return part;
  }

  function headerName(text) {
    const match = text.match(PART_HEAD);
    if (!match) return null;
    let type = match[1].toLowerCase();
    if (type === 'coding') type = 'cds';
    const rest = text.slice(match[0].length).replace(/\{[\s\S]*$/, '').trim();
    const sep = rest.match(/^([:=])\s*(.*)$/);
    let name = sep ? sep[2] : rest;
    name = cleanValue(name).replace(/\s+.*$/, '');
    if (!name) return null;
    return { type, name };
  }

  function consumeBlock(lines, start) {
    let depth = 0;
    let opened = false;
    const inner = [];
    for (let k = start; k < lines.length; k += 1) {
      const row = lines[k];
      let piece = '';
      for (const ch of row.text) {
        if (ch === '{') {
          depth += 1;
          if (depth === 1) {
            opened = true;
            continue;
          }
        } else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            if (piece.trim()) inner.push({ n: row.n, text: piece });
            return { inner, next: k + 1 };
          }
        }
        if (opened && depth >= 1) piece += ch;
      }
      if (opened && depth >= 1 && piece.trim()) inner.push({ n: row.n, text: piece });
    }
    return { inner, next: Math.max(start + 1, lines.length) };
  }

  function braceAhead(lines, index) {
    if (lines[index].text.includes('{')) return true;
    for (let k = index + 1; k < lines.length; k += 1) {
      const trimmed = lines[k].text.trim();
      if (!trimmed) continue;
      return trimmed.startsWith('{');
    }
    return false;
  }

  function foldAlias(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function splitStrandSuffix(token) {
    const match = String(token || '').trim().match(/^(.*?)(?:\(([-+]|forward|reverse|complement)\))$/i);
    if (!match || !match[1]) return { name: String(token || '').trim(), strand: null };
    return { name: match[1], strand: parseStrand(match[2]) };
  }

  function resolveToken(token, aliases) {
    const split = splitStrandSuffix(token);
    let name = split.name;
    const seen = new Set();
    while (aliases && aliases[name] && !seen.has(name)) {
      seen.add(name);
      name = aliases[name];
    }
    const folded = foldAlias(name);
    if (TERMINATOR_ALIASES[folded]) name = TERMINATOR_ALIASES[folded];
    return { name, strand: split.strand, source: split.name };
  }

  function isBareDeclaration(text) {
    return /^(promoter|rbs|cds|gene|terminator|operator|reporter|origin|insulator|spacer|coding)\s+[A-Za-z_][\w]*\s*;\s*$/i.test(text);
  }

  function looksLikePromoter(name) {
    const token = String(name || '').trim();
    if (/promoter/i.test(token)) return true;
    if (/^p[A-Za-z][\w]*$/.test(token)) return true;
    if (/^BBa_[RJ]/i.test(token)) return true;
    return false;
  }

  function looksLikeRbs(name) {
    const token = String(name || '').trim();
    return /^rbs/i.test(token) || /BBa_B003/i.test(token) || /^B003\d/i.test(token) || /^bcd/i.test(token);
  }

  function looksLikeTerminator(name, table) {
    const token = String(name || '').trim();
    if (matchTableKey(token, table)) return true;
    return /terminator/i.test(token) || /^term(?:inator)?(?:[_\W]|$)/i.test(token);
  }

  function resolveStrand(parts) {
    const promoter = parts.find((part) => part.type === 'promoter');
    if (promoter && promoter.strandDeclared) return { strand: promoter.strand, declared: true };
    const any = parts.find((part) => part.strandDeclared);
    if (any) return { strand: any.strand, declared: true };
    return { strand: '+', declared: false };
  }

  function buildUnit(promoter, intermediates, terminator, gapBefore) {
    const parts = [promoter, ...intermediates];
    if (terminator) parts.push(terminator);
    const strand = resolveStrand(parts);
    const genes = intermediates
      .filter((part) => part.type === 'gene' || part.type === 'cds' || part.type === 'reporter')
      .map((part) => part.name);
    return {
      promoter: promoter.name,
      promoterLine: promoter.line,
      genes,
      intermediates: intermediates.map((part) => part.name),
      terminator: terminator ? (terminator.registry || terminator.name) : null,
      terminatorLine: terminator ? terminator.line : null,
      terminatorBidirectional: terminator ? terminatorIsBidirectional(terminator) : false,
      line: terminator ? terminator.line : promoter.line,
      strand: strand.strand,
      strandDeclared: strand.declared,
      gapBefore: gapBefore || [],
    };
  }

  function unitsFromArrow(tokens, line, table, aliases) {
    const parts = tokens.map((token) => {
      const resolved = resolveToken(token, aliases);
      let type = 'gene';
      if (looksLikePromoter(resolved.name) || looksLikePromoter(resolved.source)) type = 'promoter';
      else if (looksLikeTerminator(resolved.name, table)) type = 'terminator';
      else if (looksLikeRbs(resolved.name)) type = 'rbs';
      const part = makePart({ type, name: resolved.name, line });
      if (resolved.strand) {
        part.strand = resolved.strand;
        part.strandDeclared = true;
      }
      return part;
    });
    if (!parts.length || parts[0].type !== 'promoter') return [];
    const groups = [];
    let current = null;
    parts.forEach((part) => {
      if (part.type === 'promoter') {
        if (current) groups.push(current);
        current = { promoter: part, intermediates: [], terminator: null };
        return;
      }
      if (!current) return;
      if (part.type === 'terminator' && !current.terminator) {
        current.terminator = part;
        return;
      }
      current.intermediates.push(part);
    });
    if (current) groups.push(current);
    return groups.map((group) => buildUnit(group.promoter, group.intermediates, group.terminator, []));
  }

  function unitFromGeneBlock(name, line, fields) {
    const promoterField = fields.find((field) => field.key === 'promoter');
    if (!promoterField) return null;
    const promoter = makePart({
      type: 'promoter',
      name: promoterField.value,
      line: promoterField.line,
    });
    applyStrand(promoter, fields);
    const intermediates = [];
    fields.forEach((field) => {
      if (field.key === 'rbs') {
        intermediates.push(makePart({ type: 'rbs', name: field.value, line: field.line }));
      } else if (field.key === 'cds' || field.key === 'gene') {
        intermediates.push(makePart({ type: 'gene', name: field.value, line: field.line }));
      }
    });
    if (!intermediates.some((part) => part.type === 'gene')) {
      intermediates.push(makePart({ type: 'gene', name, line }));
    }
    const terminatorField = fields.find((field) => field.key === 'terminator');
    let terminator = null;
    if (terminatorField) {
      terminator = makePart({ type: 'terminator', name: terminatorField.value, line: terminatorField.line });
      applyTerminatorFlags(terminator, fields);
      applyStrand(terminator, fields);
    }
    return buildUnit(promoter, intermediates, terminator, []);
  }

  function arrowTokens(text) {
    if (!text.includes('->')) return null;
    const neutral = text.replace(/<->/g, ' ').replace(/~>/g, ' ');
    if (!neutral.includes('->')) return null;
    const tokens = neutral.split('->').map((token) => cleanValue(token).replace(/\s+.*$/, '')).filter(Boolean);
    if (tokens.length < 2) return null;
    return tokens;
  }

  function sequenceLiteral(text) {
    const match = text.match(/^(?:sequence|cds)(?:\s+([A-Za-z_][\w]*))?\s*[:=]\s*["']([ACGTUacgtu\s]+)["']/i);
    if (!match) return null;
    return {
      name: match[1] || 'sequence',
      sequenceLength: match[2].replace(/\s+/g, '').length,
    };
  }

  function letPart(text) {
    const match = text.match(/^let\s+([A-Za-z_][\w]*)\s*:\s*(Promoter|RBS|Gene|Protein|Terminator|CDS|Origin|Insulator)\s*=\s*([A-Za-z_][\w]*)/i);
    if (!match) return null;
    const typeMap = {
      promoter: 'promoter',
      rbs: 'rbs',
      gene: 'gene',
      protein: 'gene',
      terminator: 'terminator',
      cds: 'cds',
      origin: 'origin',
      insulator: 'insulator',
    };
    const part = makePart({
      type: typeMap[match[2].toLowerCase()] || 'gene',
      name: match[3],
      line: 0,
    });
    part.alias = match[1];
    return part;
  }

  function collectDirectAliases(lines) {
    const aliases = Object.create(null);
    let depth = 0;
    lines.forEach((row) => {
      const opens = (row.text.match(/\{/g) || []).length;
      const closes = (row.text.match(/\}/g) || []).length;
      if (depth === 0) {
        const declared = letPart(row.text.trim());
        if (declared && declared.alias) aliases[declared.alias] = declared.name;
      }
      depth += opens - closes;
      if (depth < 0) depth = 0;
    });
    return aliases;
  }

  function parseScope(lines, table, inheritedCircular) {
    const scope = {
      events: [],
      circular: !!inheritedCircular,
      children: [],
      aliases: collectDirectAliases(lines),
    };
    let i = 0;
    while (i < lines.length) {
      const row = lines[i];
      const text = row.text.trim();
      if (!text) {
        i += 1;
        continue;
      }
      if (/^LOCUS\s+\S+\s+\d+\s+bp\s+\S+\s+circular\b/i.test(text)) scope.circular = true;
      if (isBareDeclaration(text)) {
        i += 1;
        continue;
      }
      const container = text.match(CONTAINER_HEAD);
      const head = headerName(text);
      const block = braceAhead(lines, i) && (container || head || text.includes('{'));
      if (block) {
        const body = consumeBlock(lines, i);
        if (!body.next || body.next <= i) body.next = i + 1;
        if (container) {
          const kind = container[1].toLowerCase();
          const child = parseScope(body.inner, table, scope.circular || kind === 'plasmid');
          if (kind === 'plasmid') child.circular = true;
          scope.children.push(child);
        } else if (head && (head.type === 'gene' || head.type === 'cds' || head.type === 'reporter')) {
          const fields = fieldsOf(body.inner);
          const asUnit = unitFromGeneBlock(head.name, row.n, fields);
          if (asUnit) scope.events.push({ kind: 'tu', source: 'block', tu: asUnit });
          else {
            const part = makePart({ type: head.type === 'reporter' ? 'reporter' : 'gene', name: head.name, line: row.n });
            applyStrand(part, fields);
            const sequence = fields.find((field) => field.key === 'sequence');
            if (sequence) part.sequenceLength = sequence.value.replace(/\s+/g, '').length;
            scope.events.push({ kind: 'part', source: 'block', part });
          }
          if (fields.some((field) => field.key === 'origin' && field.value)) scope.circular = true;
        } else if (head) {
          const fields = fieldsOf(body.inner);
          const part = makePart({ type: head.type, name: head.name, line: row.n });
          applyStrand(part, fields);
          applyTerminatorFlags(part, fields);
          if (part.type === 'origin' || fields.some((field) => field.key === 'origin' && field.value)) scope.circular = true;
          scope.events.push({ kind: 'part', source: 'block', part });
        }
        i = body.next;
        continue;
      }
      const literal = sequenceLiteral(text);
      if (literal) {
        scope.events.push({
          kind: 'part',
          source: 'sequence',
          part: makePart({
            type: 'cds',
            name: literal.name,
            line: row.n,
            sequenceLength: literal.sequenceLength,
          }),
        });
        i += 1;
        continue;
      }
      const declared = letPart(text);
      if (declared) {
        if (declared.alias) scope.aliases[declared.alias] = declared.name;
        if (declared.type === 'origin') scope.circular = true;
        i += 1;
        continue;
      }
      const chain = arrowTokens(text);
      if (chain) {
        unitsFromArrow(chain, row.n, table, scope.aliases).forEach((tu) => {
          scope.events.push({ kind: 'tu', source: 'arrow', tu });
        });
        i += 1;
        continue;
      }
      if (head) {
        const part = makePart({ type: head.type, name: head.name, line: row.n });
        if (part.type === 'origin') scope.circular = true;
        scope.events.push({ kind: 'part', source: 'colon', part });
      }
      i += 1;
    }
    function propagate(node) {
      node.children.forEach((child) => {
        child.circular = true;
        propagate(child);
      });
    }
    if (scope.circular) propagate(scope);
    return scope;
  }

  function groupEvents(events) {
    const units = [];
    let current = null;
    let gap = [];
    function closeOpen() {
      if (!current) return;
      units.push(buildUnit(current.promoter, current.intermediates, current.terminator, current.gapBefore));
      current = null;
    }
    events.forEach((event) => {
      if (event.kind === 'tu') {
        closeOpen();
        event.tu.gapBefore = gap;
        gap = [];
        units.push(event.tu);
        return;
      }
      const part = event.part;
      if (part.type === 'promoter') {
        closeOpen();
        current = { promoter: part, intermediates: [], terminator: null, gapBefore: gap };
        gap = [];
        return;
      }
      if (!current) {
        gap.push(part);
        return;
      }
      if (part.type === 'terminator' && !current.terminator) {
        current.terminator = part;
        closeOpen();
        return;
      }
      current.intermediates.push(part);
    });
    closeOpen();
    return { units, trailing: gap };
  }

  function selectEvents(events) {
    const hasColon = events.some((event) => event.source === 'colon');
    if (hasColon) return events.filter((event) => event.source !== 'arrow');
    return events;
  }

  function effectiveStrand(unit) {
    return unit.strandDeclared ? unit.strand : '+';
  }

  function downstreamIndex(index, units, circular) {
    const strand = effectiveStrand(units[index]);
    if (strand === '+') {
      if (index + 1 < units.length) return index + 1;
      if (circular) return 0;
      return -1;
    }
    if (index - 1 >= 0) return index - 1;
    if (circular) return units.length - 1;
    return -1;
  }

  function wraps(index, next, units, circular) {
    if (!circular || next < 0) return false;
    if (units.length === 1) return true;
    const strand = effectiveStrand(units[index]);
    if (strand === '+') return next <= index;
    return next >= index;
  }

  function unitText(unit) {
    const genes = unit.genes.length ? `, gen ${unit.genes.join(', ')}` : '';
    return `${unit.promoter} (línea ${unit.promoterLine}${genes})`;
  }

  function assumptionSentence(unit) {
    return `${unit.promoter} no declara orientación; se asume la hebra directa.`;
  }

  function assumptionClause(list) {
    const seen = new Set();
    const missing = [];
    list.forEach((unit) => {
      if (!unit || unit.strandDeclared) return;
      const id = `${unit.promoterLine}:${unit.promoter}`;
      if (seen.has(id)) return;
      seen.add(id);
      missing.push(unit);
    });
    if (!missing.length) return '';
    return ` ${missing.map(assumptionSentence).join(' ')}`;
  }

  function termLabel(info) {
    if (!info) return '';
    if (!info.key || compactName(info.name) === compactName(info.key)) return info.key || info.name;
    return `${info.name} (${info.key})`;
  }

  function gapParts(left, right, units, trailing, circularPair) {
    if (!circularPair) return right.gapBefore || [];
    return trailing.concat(units[0].gapBefore || []);
  }

  function diagnoseScope(scope, table, into) {
    const selected = selectEvents(scope.events);
    const grouped = groupEvents(selected);
    const units = grouped.units;
    const circular = !!scope.circular;
    if (circular) into.circular = true;
    const diagnostics = [];
    const assumptions = [];
    units.forEach((unit) => {
      if (unit.strandDeclared) return;
      assumptions.push({
        code: 'I-TXI',
        severity: 'info',
        line: unit.promoterLine,
        parts: [unit.promoter],
        message: `I-TXI: la unidad ${unitText(unit)} no declara orientación. Se asume la hebra directa.`,
      });
    });

    function push(diagnostic) {
      diagnostics.push(diagnostic);
    }

    units.forEach((unit, index) => {
      const nextIndex = downstreamIndex(index, units, circular);
      if (nextIndex < 0) return;
      const next = units[nextIndex];
      if (effectiveStrand(unit) !== effectiveStrand(next)) return;
      const circularJunction = wraps(index, nextIndex, units, circular);
      const where = circularJunction ? ' Cierre circular: la última unidad lee hacia la primera.' : '';
      const assumed = assumptionClause([unit, next]);
      if (!unit.terminator) {
        push({
          code: 'W-TXI-READTHROUGH',
          severity: 'warning',
          line: unit.promoterLine,
          parts: [unit.promoter, next.promoter],
          message: `W-TXI-READTHROUGH: la unidad ${unitText(unit)} no tiene terminador. El transcrito sigue por completo hacia ${unitText(next)}.${where}${assumed}`,
        });
        return;
      }
      const leak = leakageFor(unit.terminator, table);
      if (!leak || (!leak.weak && !leak.usedDefault)) return;
      const why = leak.usedDefault
        ? `El terminador ${unit.terminator} no está en la tabla; se usa el valor por defecto ${formatFraction(leak.leakage)}.`
        : `El terminador ${termLabel(leak)} es débil: fracción estimada que se escapa ${formatFraction(leak.leakage)}.`;
      push({
        code: 'W-TXI-READTHROUGH',
        severity: 'warning',
        line: unit.terminatorLine || unit.promoterLine,
        parts: [unit.promoter, unit.terminator, next.promoter],
        message: `W-TXI-READTHROUGH: la unidad ${unitText(unit)} termina en ${termLabel(leak) || unit.terminator} y lee hacia ${unitText(next)} en la misma hebra. ${why} ${ESTIMATE}${where}${assumed}`,
      });
    });

    function oppositePair(left, right, gap, circularJunction) {
      if (left === right) return;
      if (!left.strandDeclared || !right.strandDeclared) return;
      const leftEdge = left.strand === '+' ? 'tail' : 'head';
      const rightEdge = right.strand === '+' ? 'head' : 'tail';
      const where = circularJunction ? ' Cierre circular: la última unidad lee hacia la primera.' : '';
      if (leftEdge === 'tail' && rightEdge === 'tail') {
        const between = [];
        if (left.terminator) between.push(left.terminator);
        if (right.terminator) between.push(right.terminator);
        const gapCovered = (gap || []).some((part) => terminatorIsBidirectional(part));
        const covered = left.terminatorBidirectional || right.terminatorBidirectional || gapCovered;
        if (covered) return;
        const named = between.length ? between.join(', ') : 'ninguno';
        push({
          code: 'W-TXI-CONVERGENT',
          severity: 'warning',
          line: right.promoterLine,
          parts: [left.promoter, right.promoter].concat(between),
          message: `W-TXI-CONVERGENT: ${unitText(left)} y ${unitText(right)} están en hebras opuestas y terminan una frente a la otra, sin un terminador bidireccional entre ellas (${named}). Eso deja ARN antisentido y choque de polimerasas.${where}`,
        });
        return;
      }
      if (leftEdge === 'head' && rightEdge === 'head') {
        const between = (left.intermediates || [])
          .concat(left.terminator ? [left.terminator] : [])
          .concat((gap || []).map((part) => part.name).filter(Boolean));
        if (between.length || (gap || []).length) return;
        push({
          code: 'W-TXI-DIVERGENT',
          severity: 'warning',
          line: right.promoterLine,
          parts: [left.promoter, right.promoter],
          message: `W-TXI-DIVERGENT: los promotores ${left.promoter} (línea ${left.promoterLine}) y ${right.promoter} (línea ${right.promoterLine}) arrancan en sentidos opuestos y quedan cabeza con cabeza, sin partes entre ellos.${where}`,
        });
      }
    }

    for (let index = 0; index < units.length - 1; index += 1) {
      oppositePair(units[index], units[index + 1], units[index + 1].gapBefore || [], false);
    }
    if (circular && units.length >= 2) {
      const gap = gapParts(units[units.length - 1], units[0], units, grouped.trailing, true);
      oppositePair(units[units.length - 1], units[0], gap, true);
    }

    into.units.push(...units);
    into.diagnostics.push(...diagnostics);
    into.assumptions.push(...assumptions);
    scope.children.forEach((child) => diagnoseScope(child, table, into));
  }

  function diagnose(text) {
    const table = leakageTable();
    const numbered = uncomment(text).split('\n').map((line, index) => ({ n: index + 1, text: line }));
    const root = parseScope(numbered, table, false);
    const into = {
      units: [],
      diagnostics: [],
      assumptions: [],
      circular: false,
      leakageSource: table ? 'sim-engine.js terminatorLeakage' : null,
    };
    diagnoseScope(root, table, into);
    return into;
  }

  function evaluateSource(text) {
    if (typeof text !== 'string' || !text.trim()) return emptyReport();
    try {
      return diagnose(text);
    } catch (_) {
      return emptyReport();
    }
  }

  return {
    evaluateSource,
    leakageFor(name) {
      return leakageFor(name, leakageTable());
    },
    ESTIMATE,
  };
});
