/* Synthesis partition planner.
   Chooses cut points so each ordered fragment passes synth-providers
   analyzeComplexity, stays inside a provider length and price tier, and
   has overlaps that assembly-screening sharedStretch says are mutually
   unique. A cut that would split a regulated signature across a junction
   is refused. The full construct is screened as well as each fragment.
   This is a defensive check. It does not search for a split that would
   hide a signature from screening. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthesisPartitionCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const FIXED_BLOCK = 1500;
  const GIBSON_OVERLAP = 40;
  const MAX_JUNCTIONS = 10;
  const MAX_FRAGMENTS = 8;

  function loadModule(file, globalName) {
    if (typeof require === 'function') {
      try { return require('./' + file); } catch (_) { /* classic browser script */ }
    }
    if (typeof globalThis !== 'undefined' && globalThis[globalName]) return globalThis[globalName];
    return null;
  }

  function text(value) {
    return String(value ?? '').trim();
  }

  function dna(value) {
    return text(value).toUpperCase().replace(/[^ACGT]/g, '');
  }

  function reverseComplement(sequence) {
    const table = { A: 'T', T: 'A', G: 'C', C: 'G' };
    return sequence.split('').reverse().map((base) => table[base] || 'N').join('');
  }

  function fnv32(value) {
    let hash = 0x811c9dc5;
    const body = String(value);
    for (let i = 0; i < body.length; i++) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function canonicalize(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
  }

  function providers() {
    return loadModule('synth-providers.js', 'SynthProviders');
  }

  function screening() {
    return loadModule('assembly-screening-core.js', 'AssemblyScreeningCore');
  }

  function safetyEngine() {
    if (typeof globalThis !== 'undefined' && globalThis.BioSafetyEngine) return globalThis.BioSafetyEngine;
    return null;
  }

  function normalizeMethod(value) {
    const token = text(value).toLowerCase().replace(/[\s-]+/g, '_');
    if (!token) return '';
    if (token === 'gibson' || token === 'gibson_assembly') return 'gibson';
    if (token === 'golden_gate' || token === 'goldengate' || token === 'type_iis') return 'golden_gate';
    return token;
  }

  function normalizeProvider(value) {
    const token = text(value).toLowerCase();
    if (token === 'idt' || token === 'twist' || token === 'genscript') return token;
    return '';
  }

  function providerMatches(quote, provider) {
    if (!provider) return true;
    const name = text(quote && quote.provider).toLowerCase();
    if (provider === 'idt') return name === 'idt';
    if (provider === 'twist') return name.includes('twist');
    if (provider === 'genscript') return name.includes('genscript');
    return true;
  }

  function cents(quote) {
    const price = Number.parseFloat(quote && quote.price);
    return Number.isFinite(price) ? Math.round(price * 100) : null;
  }

  function boundsFor(pricing, provider, maxLength) {
    const idt = pricing.idt.gBlocks;
    const twistGene = pricing.twist.genes;
    const twistFragment = pricing.twist.fragments;
    const gene = pricing.genscript.genes;
    let min = Math.min(idt.minLen, twistGene.minLen, twistFragment.minLen, gene.minLen);
    let max = Math.max(idt.maxLen, twistGene.maxLen, gene.maxLen);
    if (provider === 'idt') {
      min = idt.minLen;
      max = idt.maxLen;
    } else if (provider === 'twist') {
      min = Math.min(twistGene.minLen, twistFragment.minLen);
      max = Math.max(twistGene.maxLen, twistFragment.maxLen);
    } else if (provider === 'genscript') {
      min = gene.minLen;
      max = gene.maxLen;
    }
    if (Number.isFinite(maxLength) && maxLength > 0) max = Math.min(max, Math.floor(maxLength));
    return { min, max };
  }

  function enzymeOverhang(enzyme) {
    if (!enzyme) return null;
    if (enzyme.name === 'BsaI' || enzyme.name === 'BbsI') return 4;
    if (enzyme.name === 'SmaI') return 0;
    return 4;
  }

  function stockedEnzymes(manifest) {
    const screen = screening();
    if (!screen) return [];
    const names = screen.stockEnzymes(manifest || { stock: [] });
    return names.map((name) => {
      const enzyme = (screen.ENZYMES || []).find((item) => item.name === name);
      if (!enzyme) return null;
      return { name: enzyme.name, site: enzyme.site, cut: enzyme.cut, overhang: enzymeOverhang(enzyme) };
    }).filter(Boolean);
  }

  function resolveContext(input) {
    const source = input || {};
    const build = loadModule('synbio-build-engine.js', 'SynBioBuildEngine');
    const bench = loadModule('bench-capability-core.js', 'BenchCapabilityCore');
    let method = normalizeMethod(source.method);
    if (!method && source.source && build && typeof build.extractAssemblyInputs === 'function') {
      method = normalizeMethod(build.extractAssemblyInputs(source.source).method);
    }
    if (!method) method = 'golden_gate';

    let manifest = source.manifest || null;
    if (!manifest && source.source && bench && typeof bench.parseDeclaredBench === 'function') {
      manifest = bench.parseDeclaredBench(source.source).manifest;
    }
    const enzymes = stockedEnzymes(manifest);
    const typeIis = enzymes.filter((enzyme) => enzyme.name === 'BsaI' || enzyme.name === 'BbsI');
    const requestedOverlap = source.overlap == null || source.overlap === '' ? null : Number(source.overlap);
    const overlap = requestedOverlap == null || !Number.isFinite(requestedOverlap) || requestedOverlap < 0
      ? (method === 'gibson' ? GIBSON_OVERLAP : (typeIis[0] ? typeIis[0].overhang : 4))
      : Math.floor(requestedOverlap);
    const provider = normalizeProvider(source.provider);
    const maxLength = Number(source.maxLength != null ? source.maxLength : source.max);
    return {
      method,
      overlap,
      provider,
      maxLength: Number.isFinite(maxLength) ? maxLength : null,
      enzymes,
      manifest,
      line: Number.isInteger(source.line) ? source.line : null,
    };
  }

  function sequenceOf(input) {
    const source = input || {};
    if (source.sequence) return dna(source.sequence);
    const parts = Array.isArray(source.parts) ? source.parts : [];
    if (!parts.length) return '';
    return [...parts].sort((a, b) => {
      const ao = Number.isFinite(Number(a && a.order)) ? Number(a.order) : 0;
      const bo = Number.isFinite(Number(b && b.order)) ? Number(b.order) : 0;
      if (ao !== bo) return ao - bo;
      return text(a && a.id).localeCompare(text(b && b.id));
    }).map((part) => dna(part && part.sequence)).join('');
  }

  function concernList(input) {
    const raw = Array.isArray(input && input.concerns) ? input.concerns : [];
    const items = raw.map((item, index) => {
      if (typeof item === 'string') return { id: `concern-${index + 1}`, sequence: dna(item) };
      return {
        id: text(item && (item.id || item.name)) || `concern-${index + 1}`,
        sequence: dna(item && (item.sequence || item.sig || '')),
      };
    }).filter((item) => item.sequence.length >= 12);
    const safety = safetyEngine();
    const table = safety && safety.SELECT_AGENT_SIGNATURES;
    if (table && typeof table === 'object') {
      Object.keys(table).sort().forEach((name) => {
        const sigs = table[name] && Array.isArray(table[name].sigs) ? table[name].sigs : [];
        sigs.forEach((sig) => {
          const sequence = dna(sig);
          if (sequence.length >= 12) items.push({ id: name, sequence });
        });
      });
    }
    items.sort((a, b) => a.sequence.localeCompare(b.sequence) || a.id.localeCompare(b.id));
    return items;
  }

  function spansOf(sequence, concerns) {
    const spans = [];
    concerns.forEach((concern) => {
      let from = 0;
      while (from <= sequence.length - concern.sequence.length) {
        const at = sequence.indexOf(concern.sequence, from);
        if (at < 0) break;
        spans.push({
          id: concern.id,
          start: at,
          end: at + concern.sequence.length,
        });
        from = at + 1;
      }
    });
    spans.sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));
    const unique = [];
    spans.forEach((span) => {
      const seen = unique.some((item) => item.id === span.id && item.start === span.start && item.end === span.end);
      if (!seen) unique.push(span);
    });
    return unique;
  }

  function findHairpins(sequence) {
    const n = sequence.length;
    const rc = reverseComplement(sequence);
    const found = [];
    for (let irLen = 20; irLen >= 10; irLen -= 2) {
      const map = new Map();
      for (let i = 0; i + irLen <= n; i++) {
        const mer = rc.slice(i, i + irLen);
        if (!map.has(mer)) map.set(mer, i);
      }
      for (let i = 0; i + irLen <= n; i++) {
        const at = map.get(sequence.slice(i, i + irLen));
        if (at == null) continue;
        const j = n - at - irLen;
        if (Math.abs(j - i) <= 4) continue;
        const left = Math.min(i, j);
        const right = Math.max(i, j);
        found.push({
          kind: 'hairpin',
          pos: left + 1,
          length: irLen,
          left,
          right,
          leftEnd: left + irLen,
          rightEnd: right + irLen,
        });
        break;
      }
    }
    found.sort((a, b) => b.length - a.length || a.left - b.left);
    return found;
  }

  function findDirectRepeats(sequence) {
    const found = [];
    for (let len = 30; len >= 12; len -= 2) {
      const map = new Map();
      let hit = null;
      for (let i = 0; i + len <= sequence.length; i++) {
        const mer = sequence.slice(i, i + len);
        if (!map.has(mer)) {
          map.set(mer, i);
          continue;
        }
        const left = map.get(mer);
        if (i >= left + len) {
          hit = { kind: 'repeat', length: len, left, right: i, leftEnd: left + len };
          break;
        }
      }
      if (hit) found.push(hit);
    }
    return found;
  }

  function hotWindows(sequence) {
    const found = [];
    if (sequence.length < 50) return found;
    for (let i = 0; i + 50 <= sequence.length; i += 5) {
      let gc = 0;
      for (let k = 0; k < 50; k++) {
        const base = sequence[i + k];
        if (base === 'G' || base === 'C') gc += 1;
      }
      if (gc / 50 > 0.8) {
        found.push({ kind: 'gc', start: i, end: i + 50, splitAt: i + 45 });
        if (found.length >= 4) break;
      }
    }
    return found;
  }

  function crossMin(overlap, repeatMin) {
    if (overlap <= 8) return Math.max(1, overlap);
    return Math.max(repeatMin, overlap - 6);
  }

  function materialize(sequence, ends, overlap) {
    if (!ends.length || ends[ends.length - 1] !== sequence.length) return null;
    const fragments = [];
    for (let i = 0; i < ends.length; i++) {
      const end = ends[i];
      const start = i === 0 ? 0 : ends[i - 1] - overlap;
      if (start < 0 || end <= start || end > sequence.length) return null;
      if (i > 0 && end <= ends[i - 1]) return null;
      if (i > 0 && ends[i - 1] - start !== overlap) return null;
      fragments.push({
        index: i + 1,
        start,
        end,
        length: end - start,
        sequence: sequence.slice(start, end),
      });
    }
    return fragments;
  }

  function junctionsOf(sequence, fragments, overlap) {
    const joins = [];
    for (let i = 1; i < fragments.length; i++) {
      const start = fragments[i].start;
      joins.push({
        upstream: fragments[i - 1].index,
        downstream: fragments[i].index,
        start,
        sequence: overlap > 0 ? sequence.slice(start, start + overlap) : '',
      });
    }
    return joins;
  }

  function junctionClashes(sequence, joins, overlap, minShare) {
    const screen = screening();
    if (!screen || typeof screen.sharedStretch !== 'function') {
      return [{ reason: 'unchecked' }];
    }
    const found = [];
    for (let i = 0; i < joins.length; i++) {
      const oligo = joins[i].sequence;
      if (overlap > 8 && oligo) {
        const first = sequence.indexOf(oligo);
        if (first !== joins[i].start || sequence.indexOf(oligo, first + 1) !== -1) {
          found.push({
            downstreamA: joins[i].downstream,
            downstreamB: joins[i].downstream,
            length: oligo.length,
            repeated: true,
          });
        }
      }
      for (let j = i + 1; j < joins.length; j++) {
        const shared = screen.sharedStretch(joins[i].sequence, joins[j].sequence, Math.min(minShare, joins[i].sequence.length, joins[j].sequence.length));
        if (shared && shared.length >= minShare) {
          found.push({
            downstreamA: joins[i].downstream,
            downstreamB: joins[j].downstream,
            length: shared.length,
            repeated: false,
          });
        }
      }
    }
    found.sort((a, b) => b.length - a.length || a.downstreamA - b.downstreamA || a.downstreamB - b.downstreamB);
    return found;
  }

  function splitSpans(spans, fragments) {
    return spans.filter((span) => !fragments.some((fragment) => span.start >= fragment.start && span.end <= fragment.end));
  }

  function fixedEnds(length, overlap, minLen, maxLen) {
    const ends = [];
    let pos = 0;
    while (pos < length) {
      const end = Math.min(pos + FIXED_BLOCK, length);
      ends.push(end);
      if (end === length) break;
      const next = end - overlap;
      if (next <= pos) break;
      pos = next;
    }
    if (ends.length >= 2) {
      const last = ends[ends.length - 1];
      const prev = ends[ends.length - 2];
      const tail = last - (prev - overlap);
      if (tail < minLen && prev - (ends.length >= 3 ? ends[ends.length - 3] - overlap : 0) <= maxLen) {
        const extendedStart = ends.length >= 3 ? ends[ends.length - 3] - overlap : 0;
        if (last - extendedStart <= maxLen) {
          ends.splice(ends.length - 2, 1);
        }
      }
    }
    return ends;
  }

  function selectJunctions(length, overlap, minLen, maxLen, features, spans) {
    const ranked = [];
    function add(pos, rank) {
      const at = Math.floor(pos);
      if (at <= 0 || at >= length) return;
      if (at < minLen && minLen < length) return;
      ranked.push({ pos: at, rank });
    }
    features.forEach((feature) => {
      if (feature.kind === 'hairpin' || feature.kind === 'repeat') {
        const gap = feature.right - feature.leftEnd;
        if (gap > overlap) add(feature.leftEnd + overlap, 0);
      } else if (Number.isFinite(feature.splitAt)) {
        add(feature.splitAt, 1);
      }
    });
    spans.forEach((span) => {
      add(span.end, 0);
      add(span.start, 1);
    });
    const block = Math.min(FIXED_BLOCK, maxLen);
    const step = Math.max(1, block - overlap);
    for (let end = block; end < length; end += step) add(end, 2);
    const grid = ranked.filter((item) => item.rank === 2).map((item) => item.pos);
    const anchors = grid.length ? grid : [Math.min(FIXED_BLOCK, length - 1)];
    anchors.forEach((end) => {
      [-80, -40, -20, 20, 40, 80].forEach((delta) => add(end + delta, 3));
    });
    [500, 1500, 1800, 2000, 3000, 5000].forEach((len) => {
      if (len <= maxLen) add(len, 4);
    });
    const best = new Map();
    ranked.forEach((item) => {
      const prev = best.get(item.pos);
      if (!prev || item.rank < prev.rank || (item.rank === prev.rank && item.pos < prev.pos)) best.set(item.pos, item);
    });
    return [...best.values()]
      .sort((a, b) => a.rank - b.rank || a.pos - b.pos)
      .slice(0, MAX_JUNCTIONS)
      .map((item) => item.pos)
      .sort((a, b) => a - b);
  }

  function screenSequence(sequence, label) {
    const safety = safetyEngine();
    if (!safety || typeof safety.screenSelectAgents !== 'function' || sequence.length < 20) return null;
    let report = null;
    try {
      report = safety.screenSelectAgents(sequence);
    } catch (_) {
      return null;
    }
    if (!report || report.error) return null;
    return { label, alert: text(report.overallAlert || 'CLEAR'), hits: Array.isArray(report.hits) ? report.hits.length : 0 };
  }

  function diagnostic(code, severity, message, line) {
    return { code, severity, message, line: Number.isInteger(line) ? line : null };
  }

  function hairpinInside(hairpin, fragment) {
    return hairpin.left >= fragment.start && hairpin.rightEnd <= fragment.end;
  }

  function describeHairpin(hairpin) {
    return `${hairpin.length} bp hairpin at pos ${hairpin.pos}`;
  }

  function localGc(complexity) {
    const value = Number(complexity && complexity.maxLocalGC);
    return Number.isFinite(value) ? value : 0;
  }

  function quoteFor(fragment, provider, catalog) {
    const pricing = catalog.estimatePricing(fragment.sequence);
    const quotes = (pricing.quotes || []).filter((quote) => providerMatches(quote, provider) && cents(quote) != null);
    return quotes[0] || null;
  }

  function evaluateFragments(sequence, fragments, ctx, catalog, spans, minShare, cache) {
    const joins = junctionsOf(sequence, fragments, ctx.overlap);
    const clashes = junctionClashes(sequence, joins, ctx.overlap, minShare);
    const broken = splitSpans(spans, fragments);
    if (clashes.length) {
      return {
        fragments,
        joins,
        clashes,
        broken,
        cost: Infinity,
        worstGc: 100,
        minScore: 0,
        orderable: false,
        cuts: fragments.slice(0, -1).map((fragment) => fragment.end),
      };
    }
    let cost = 0;
    let worstGc = 0;
    let minScore = 100;
    let orderable = clashes.length === 0 && broken.length === 0;
    const detailed = [];
    for (const fragment of fragments) {
      if (fragment.length < ctx.bounds.min || fragment.length > ctx.bounds.max) {
        orderable = false;
      }
      const key = `${fragment.start}:${fragment.end}`;
      let scored = cache.get(key);
      if (!scored) {
        const complexity = catalog.analyzeComplexity(fragment.sequence);
        const quote = complexity && complexity.feasible ? quoteFor(fragment, ctx.provider, catalog) : null;
        scored = { complexity, quote };
        cache.set(key, scored);
      }
      const price = scored.quote ? cents(scored.quote) : null;
      if (!scored.complexity || !scored.complexity.feasible || price == null) orderable = false;
      if (price != null) cost += price;
      else cost += 1e12;
      worstGc = Math.max(worstGc, localGc(scored.complexity));
      minScore = Math.min(minScore, Number(scored.complexity && scored.complexity.score) || 0);
      detailed.push({ ...fragment, complexity: scored.complexity, quote: scored.quote });
    }
    if (fragments.length > MAX_FRAGMENTS) orderable = false;
    return {
      fragments: detailed,
      joins,
      clashes,
      broken,
      cost: orderable ? cost : Infinity,
      worstGc,
      minScore,
      orderable,
      cuts: fragments.slice(0, -1).map((fragment) => fragment.end),
    };
  }

  function search(sequence, junctions, ctx, catalog, spans, minShare) {
    const cache = new Map();
    let best = null;
    let signatureBlocked = 0;
    const masks = 1 << junctions.length;
    for (let mask = 0; mask < masks; mask++) {
      const ends = [];
      for (let bit = 0; bit < junctions.length; bit++) {
        if (mask & (1 << bit)) ends.push(junctions[bit]);
      }
      if (ends.length + 1 > MAX_FRAGMENTS) continue;
      ends.push(sequence.length);
      const fragments = materialize(sequence, ends, ctx.overlap);
      if (!fragments) continue;
      const lengthsOk = fragments.every((fragment) => fragment.length >= ctx.bounds.min && fragment.length <= ctx.bounds.max);
      if (!lengthsOk) continue;
      const outcome = evaluateFragments(sequence, fragments, ctx, catalog, spans, minShare, cache);
      if (!outcome.orderable && outcome.broken.length && outcome.clashes.length === 0) {
        const complexityOk = outcome.fragments.every((fragment) => fragment.complexity && fragment.complexity.feasible && fragment.quote);
        if (complexityOk) signatureBlocked += 1;
      }
      if (!outcome.orderable) continue;
      const better = !best
        || outcome.cost < best.cost
        || (outcome.cost === best.cost && outcome.fragments.length < best.fragments.length)
        || (outcome.cost === best.cost && outcome.fragments.length === best.fragments.length && outcome.worstGc < best.worstGc)
        || (outcome.cost === best.cost && outcome.fragments.length === best.fragments.length && outcome.worstGc === best.worstGc && outcome.cuts.join(',').localeCompare(best.cuts.join(',')) < 0);
      if (better) best = outcome;
    }
    return { best, signatureBlocked, cache };
  }

  function money(centsValue) {
    return (centsValue / 100).toFixed(2);
  }

  function productLabel(fragments) {
    const names = [...new Set(fragments.map((fragment) => {
      if (!fragment.quote) return '';
      return `${fragment.quote.provider} ${fragment.quote.product}`;
    }).filter(Boolean))];
    if (!names.length) return 'no quote';
    if (names.length === 1) return names[0];
    return 'mixed tiers';
  }

  function plan(input) {
    const ctx = resolveContext(input);
    const sequence = sequenceOf(input);
    const line = ctx.line;
    const catalog = providers();
    const screen = screening();
    const diagnostics = [];
    if (!catalog || typeof catalog.analyzeComplexity !== 'function' || !catalog.PRICING) {
      return {
        ok: false,
        recommended: false,
        method: ctx.method,
        overlap: ctx.overlap,
        provider: ctx.provider || 'any',
        enzymes: ctx.enzymes,
        cuts: [],
        fragments: [],
        diagnostics: [diagnostic('E-SYN', 'error', 'E-SYN: synth-providers is not available', line)],
        summary: 'E-SYN: synth-providers is not available',
        metric: { fragments: 0, cuts: [], synthesizedBp: 0, costUsd: null, minScore: 0, maxLocalGC: 0, orderable: false },
      };
    }
    if (!sequence) {
      const message = 'E-SYN: no valid partition; the construct sequence is empty';
      return failure(ctx, [], diagnostics.concat(diagnostic('E-SYN', 'error', message, line)), message);
    }
    ctx.bounds = boundsFor(catalog.PRICING, ctx.provider, ctx.maxLength);
    if (!(ctx.bounds.max >= ctx.bounds.min) || ctx.bounds.max < 1) {
      const message = 'E-SYN: no valid partition; provider length range is empty';
      return failure(ctx, [], [diagnostic('E-SYN', 'error', message, line)], message);
    }
    const repeatMin = screen && screen.DEFAULT_REPEAT_BP ? screen.DEFAULT_REPEAT_BP : 12;
    const minShare = crossMin(ctx.overlap, repeatMin);
    const concerns = concernList(input);
    const spans = spansOf(sequence, concerns);
    const hairpins = findHairpins(sequence);
    const features = [...hairpins, ...findDirectRepeats(sequence), ...hotWindows(sequence)];
    const junctions = selectJunctions(sequence.length, ctx.overlap, ctx.bounds.min, ctx.bounds.max, features, spans);
    const found = search(sequence, junctions, ctx, catalog, spans, minShare);
    const fixed = materialize(sequence, fixedEnds(sequence.length, ctx.overlap, ctx.bounds.min, ctx.bounds.max), ctx.overlap);
    const fixedOutcome = fixed
      ? evaluateFragments(sequence, fixed, ctx, catalog, spans, minShare, found.cache)
      : null;

    const fullScreen = screenSequence(sequence, 'construct');
    if (fullScreen && fullScreen.alert && !/^CLEAR\b/.test(fullScreen.alert)) {
      diagnostics.push(diagnostic(
        'W-SYN',
        'warning',
        `W-SYN: full-construct screen is ${fullScreen.alert}; fragments are screened too, and no cut that splits a regulated signature is recommended`,
        line,
      ));
    }
    spans.forEach((span) => {
      diagnostics.push(diagnostic(
        'SYN',
        'info',
        `SYN: regulated signature ${span.id} at bp ${span.start + 1}–${span.end} is screened on the full construct`,
        line,
      ));
    });

    if (fixedOutcome && !fixedOutcome.orderable && fixedOutcome.broken.length) {
      const span = fixedOutcome.broken[0];
      const cut = fixedOutcome.cuts[0];
      diagnostics.push(diagnostic(
        'W-SYN',
        'warning',
        `W-SYN: cut at ${cut} bp splits regulated signature ${span.id} at bp ${span.start + 1}–${span.end} across the junction; that cut is not recommended`,
        line,
      ));
    }
    if (fixedOutcome && fixedOutcome.clashes.length && !fixedOutcome.clashes.some((item) => item.reason === 'unchecked')) {
      const clash = fixedOutcome.clashes[0];
      if (clash.downstreamA !== clash.downstreamB) {
        diagnostics.push(diagnostic(
          'W-SYN',
          'warning',
          `W-SYN: overlaps of fragments ${clash.downstreamA} and ${clash.downstreamB} share ${clash.length} identical bp → reassign junction`,
          line,
        ));
      } else if (clash.repeated) {
        diagnostics.push(diagnostic(
          'W-SYN',
          'warning',
          `W-SYN: overlap of fragment ${clash.downstreamA} is repeated in the construct → reassign junction`,
          line,
        ));
      }
    }

    const chosen = found.best;
    if (!chosen) {
      const hairpin = hairpins[0];
      let message;
      if (found.signatureBlocked > 0 && spans.length) {
        const span = spans[0];
        message = `E-SYN: no valid partition; every orderable partition splits regulated signature ${span.id} at bp ${span.start + 1}–${span.end}. That cut is not recommended`;
      } else if (hairpin) {
        message = `E-SYN: no valid partition; ${describeHairpin(hairpin)} remains whole in any fragment ≤${ctx.bounds.max} bp`;
      } else if (fixedOutcome && fixedOutcome.fragments.some((fragment) => fragment.complexity && !fragment.complexity.feasible)) {
        const bad = fixedOutcome.fragments.find((fragment) => !fragment.complexity.feasible);
        const issue = (bad.complexity.issues && bad.complexity.issues[0]) || 'complexity threshold';
        message = `E-SYN: no valid partition; fragment ${bad.index} stays unorderable (${issue})`;
      } else {
        message = `E-SYN: no valid partition within ${ctx.bounds.min}–${ctx.bounds.max} bp`;
      }
      diagnostics.push(diagnostic('E-SYN', 'error', message, line));
      return finish(ctx, sequence, [], [], diagnostics, message, false, null);
    }

    if (fixedOutcome && !fixedOutcome.orderable) {
      const bad = fixedOutcome.fragments.find((fragment) => fragment.complexity && !fragment.complexity.feasible);
      if (bad) {
        const trapped = hairpins.find((hairpin) => hairpinInside(hairpin, bad));
        const why = trapped ? describeHairpin(trapped) : ((bad.complexity && bad.complexity.issues && bad.complexity.issues[0]) || 'complexity threshold');
        const cut = fixedOutcome.cuts[Math.max(0, bad.index - 2)] || fixedOutcome.cuts[0] || FIXED_BLOCK;
        const alternative = chosen.cuts[0];
        diagnostics.push(diagnostic(
          'W-SYN',
          'warning',
          alternative
            ? `W-SYN: fixed cut at ${cut} bp leaves fragment ${bad.index} unorderable (${why}) → alternative cut at ${alternative} bp`
            : `W-SYN: fixed cut at ${cut} bp leaves fragment ${bad.index} unorderable (${why})`,
          line,
        ));
      }
    }
    if (fixedOutcome && chosen.cuts.join(',') !== fixedOutcome.cuts.join(',')) {
      const naiveHot = fixedOutcome.fragments.reduce((worst, fragment) => {
        const gc = localGc(fragment.complexity);
        return gc > worst.gc ? { gc, index: fragment.index, cut: fixedOutcome.cuts[Math.max(0, fragment.index - 2)] || fixedOutcome.cuts[0] } : worst;
      }, { gc: 0, index: 0, cut: fixedOutcome.cuts[0] });
      if (naiveHot.gc >= 80 && chosen.worstGc + 0.5 < naiveHot.gc && chosen.cuts.length) {
        diagnostics.push(diagnostic(
          'W-SYN',
          'warning',
          `W-SYN: cut at ${naiveHot.cut} bp leaves fragment ${naiveHot.index} with local GC ${Math.round(naiveHot.gc)}% → alternative cut at ${chosen.cuts[0]} bp lowers it to ${Math.round(chosen.worstGc)}%`,
          line,
        ));
      }
    }

    chosen.fragments.forEach((fragment) => {
      const fragmentScreen = screenSequence(fragment.sequence, `fragment ${fragment.index}`);
      if (fragmentScreen && fragmentScreen.alert && !/^CLEAR\b/.test(fragmentScreen.alert)) {
        diagnostics.push(diagnostic(
          'W-SYN',
          'warning',
          `W-SYN: fragment ${fragment.index} screen is ${fragmentScreen.alert}; it is ordered intact and was not produced by splitting a signature`,
          line,
        ));
      }
      spans.filter((span) => span.start >= fragment.start && span.end <= fragment.end).forEach((span) => {
        diagnostics.push(diagnostic(
          'SYN',
          'info',
          `SYN: regulated signature ${span.id} stays intact in fragment ${fragment.index}`,
          line,
        ));
      });
    });

    const summary = `${chosen.fragments.length} fragments · cuts ${chosen.cuts.length ? chosen.cuts.join(', ') : 'none'} bp · $${money(chosen.cost)} · ${productLabel(chosen.fragments)}`;
    return finish(ctx, sequence, chosen.fragments, chosen.cuts, diagnostics, summary, true, chosen);
  }

  function failure(ctx, fragments, diagnostics, summary) {
    return finish(ctx, '', fragments, [], diagnostics, summary, false, null);
  }

  function finish(ctx, sequence, fragments, cuts, diagnostics, summary, ok, chosen) {
    const synthesizedBp = fragments.reduce((sum, fragment) => sum + fragment.length, 0);
    const unique = [];
    const seen = new Set();
    diagnostics.forEach((item) => {
      const key = `${item.code}:${item.message}`;
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(item);
    });
    unique.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));
    const result = {
      ok,
      recommended: ok,
      method: ctx.method,
      overlap: ctx.overlap,
      provider: ctx.provider || 'any',
      enzymes: ctx.enzymes,
      cuts: ok ? cuts.slice() : [],
      fragments: ok ? fragments : [],
      diagnostics: unique,
      summary,
      screen: {
        sequenceLength: sequence.length,
        signatures: unique.filter((item) => item.code === 'SYN' || /regulated signature/.test(item.message)).length,
      },
      metric: {
        fragments: ok ? fragments.length : 0,
        cuts: ok ? cuts.slice() : [],
        synthesizedBp: ok ? synthesizedBp : 0,
        costUsd: chosen ? Number(money(chosen.cost)) : null,
        minScore: chosen ? chosen.minScore : 0,
        maxLocalGC: chosen ? Number(chosen.worstGc.toFixed(1)) : 0,
        orderable: ok,
      },
    };
    result.versionToken = versionToken(result);
    return result;
  }

  function versionToken(partition) {
    if (typeof partition === 'string') return text(partition);
    const source = partition || {};
    const fragments = [...(source.fragments || [])].map((fragment) => ({
      start: fragment.start,
      end: fragment.end,
      product: fragment.quote ? `${fragment.quote.provider} ${fragment.quote.product}` : '',
    })).sort((a, b) => a.start - b.start || a.end - b.end || a.product.localeCompare(b.product));
    const cuts = [...(source.cuts || [])].filter((cut) => Number.isFinite(Number(cut))).map((cut) => Number(cut)).sort((a, b) => a - b);
    const body = canonicalize({
      v: VERSION,
      method: source.method || '',
      overlap: source.overlap || 0,
      provider: source.provider || 'any',
      orderable: source.ok !== false && source.recommended !== false,
      cuts,
      fragments,
    });
    return `synth-partition@${VERSION}:${fnv32(body)}`;
  }

  function parseSynthesis(source) {
    const lines = String(source || '').split(/\r?\n/);
    let mode = null;
    const sequence = [];
    const concerns = [];
    let method = '';
    let provider = '';
    let maxLength = null;
    let overlap = null;
    let line = null;
    lines.forEach((raw, index) => {
      if (/^\s*synthesis\s*\{/i.test(raw) && !mode) {
        mode = 'synthesis';
        line = index + 1;
        return;
      }
      if (mode && raw.includes('}')) {
        mode = null;
        return;
      }
      if (mode !== 'synthesis') return;
      const methodMatch = raw.match(/\bmethod\s*[:=]\s*([A-Za-z0-9_-]+)/i);
      if (methodMatch) method = methodMatch[1];
      const providerMatch = raw.match(/\bprovider\s*[:=]\s*([A-Za-z0-9_-]+)/i);
      if (providerMatch) provider = providerMatch[1];
      const maxMatch = raw.match(/\bmax(?:_length)?\s*[:=]\s*(\d+)/i);
      if (maxMatch) maxLength = Number(maxMatch[1]);
      const overlapMatch = raw.match(/\boverlap\s*[:=]\s*(\d+)/i);
      if (overlapMatch) overlap = Number(overlapMatch[1]);
      const concernMatch = raw.match(/\bconcern\s*[:=]\s*([ACGT]+)/i);
      if (concernMatch) concerns.push(concernMatch[1].toUpperCase());
      const sequenceMatch = raw.match(/\bsequence\s*[:=]\s*([ACGT]+)/i);
      if (sequenceMatch) sequence.push(sequenceMatch[1].toUpperCase());
      else if (/^\s*[ACGT]+\s*$/i.test(raw)) sequence.push(raw.trim().toUpperCase());
    });
    return { method, provider, maxLength, overlap, sequence: sequence.join(''), concerns, line };
  }

  function evaluateSource(source) {
    const parsed = parseSynthesis(source);
    if (!parsed.sequence && parsed.line == null) return null;
    return plan({
      sequence: parsed.sequence,
      method: parsed.method,
      provider: parsed.provider,
      maxLength: parsed.maxLength,
      overlap: parsed.overlap,
      concerns: parsed.concerns,
      source,
      line: parsed.line,
    });
  }

  return {
    VERSION,
    FIXED_BLOCK,
    GIBSON_OVERLAP,
    plan,
    versionToken,
    evaluateSource,
    parseSynthesis,
  };
});
