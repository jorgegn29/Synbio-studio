/* Fragment order sheet.
   Turns a synthesis partition into a per-fragment order: a CSV row, the
   entry and exit overhangs, a junction map, and one SBOL3 document per
   fragment. Prices and complexity come from synth-providers. Junction
   uniqueness uses assembly-screening sharedStretch with the same floor as
   the partition planner. SBOL goes through SBOLExport.exportReviewed. An
   export withheld for E-REPRO makes the sheet not valid. evaluateSource
   records the per-fragment biosafety screen as DBTL-FragScreen. Fragment
   ids in that report are the same fragment_N ids as the sheet. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FragmentOrderSheet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;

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

  function partitionCore() {
    return loadModule('synthesis-partition-core.js', 'SynthesisPartitionCore');
  }

  function screenCore() {
    return loadModule('fragment-biosafety-screen-core.js', 'FragmentBiosafetyScreen');
  }

  function providers() {
    return loadModule('synth-providers.js', 'SynthProviders');
  }

  function screening() {
    return loadModule('assembly-screening-core.js', 'AssemblyScreeningCore');
  }

  function reproCore() {
    return loadModule('repro-lockfile-core.js', 'ReproLockfileCore');
  }

  function sbolExport() {
    return loadModule('sbol-export.js', 'SBOLExport');
  }

  function dbtlCore() {
    return loadModule('dbtl-git-core.js', 'SynBioDBTLCore');
  }

  function diagnostic(code, severity, message, line) {
    return { code, severity, message, line: Number.isInteger(line) ? line : null };
  }

  function providerKey(value) {
    const token = text(value).toLowerCase();
    if (token === 'idt' || token === 'twist' || token === 'genscript') return token;
    return 'any';
  }

  function providerMatches(quote, provider) {
    if (!provider || provider === 'any') return true;
    const name = text(quote && quote.provider).toLowerCase();
    if (provider === 'idt') return name === 'idt';
    if (provider === 'twist') return name.includes('twist');
    if (provider === 'genscript') return name.includes('genscript');
    return true;
  }

  function quoteFor(sequence, provider, catalog) {
    if (!catalog || typeof catalog.estimatePricing !== 'function') return { quote: null, quotes: [], complexity: null };
    const complexity = typeof catalog.analyzeComplexity === 'function' ? catalog.analyzeComplexity(sequence) : null;
    const pricing = catalog.estimatePricing(sequence);
    const quotes = (pricing.quotes || []).filter((quote) => quote && quote.price != null && quote.price !== '');
    const matched = quotes.filter((quote) => providerMatches(quote, provider));
    const quote = complexity && complexity.feasible ? (matched[0] || null) : null;
    return { quote, quotes, complexity };
  }

  function productMax(pricing, quote) {
    if (!pricing || !quote) return null;
    const name = text(quote.provider).toLowerCase();
    const product = text(quote.product).toLowerCase();
    if (name === 'idt' && product.includes('eblock')) return pricing.idt.eBlocks.maxLen;
    if (name === 'idt') return pricing.idt.gBlocks.maxLen;
    if (name.includes('twist') && product.includes('fragment')) return pricing.twist.fragments.maxLen;
    if (name.includes('twist')) return pricing.twist.genes.maxLen;
    if (name.includes('genscript')) return pricing.genscript.genes.maxLen;
    return null;
  }

  function crossMin(overlap, repeatMin) {
    if (overlap <= 8) return Math.max(1, overlap);
    return Math.max(repeatMin, overlap - 6);
  }

  function fragmentId(fragment, index) {
    const number = Number.isInteger(fragment && fragment.index) ? fragment.index : index + 1;
    return `fragment_${number}`;
  }

  function sortedFragments(fragments) {
    return [...(fragments || [])].sort((a, b) => {
      const ai = Number.isInteger(a && a.index) ? a.index : 0;
      const bi = Number.isInteger(b && b.index) ? b.index : 0;
      if (ai !== bi) return ai - bi;
      return (Number(a && a.start) || 0) - (Number(b && b.start) || 0);
    });
  }

  function csvCell(value) {
    const body = value == null ? '' : String(value);
    if (/[",\n\r]/.test(body)) return `"${body.replace(/"/g, '""')}"`;
    return body;
  }

  function trailersIn(source) {
    return String(source || '').split(/\r?\n/).map((line) => {
      const match = line.match(/^\s*(DBTL-[A-Za-z-]+)\s*:\s*(.+?)\s*$/);
      return match ? `${match[1]}: ${match[2]}` : '';
    }).filter(Boolean);
  }

  function fragScreenToken(value) {
    if (!value) return '';
    if (typeof value === 'string') return text(value);
    if (value.versionToken) return text(value.versionToken);
    const screen = screenCore();
    if (screen && typeof screen.versionToken === 'function') return text(screen.versionToken(value));
    return '';
  }

  function mergeTrailers(plan, lock, extra, fragScreen) {
    const lines = [];
    const seen = new Set();
    function add(line) {
      const body = text(line);
      if (!body) return;
      const key = body.split(':')[0].trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      lines.push(body);
    }
    (Array.isArray(extra) ? extra : []).forEach(add);
    if (plan && plan.versionToken) add(`DBTL-SynthPartition: ${plan.versionToken}`);
    const repro = reproCore();
    if (lock && lock.signature) {
      const token = repro && typeof repro.versionToken === 'function' ? repro.versionToken(lock) : `synbio.lock@${lock.signature}`;
      add(`DBTL-Repro: ${token}`);
    }
    const screenToken = fragScreenToken(fragScreen);
    if (screenToken) add(`DBTL-FragScreen: ${screenToken}`);
    return lines;
  }

  function contextTrailers(source) {
    if (!source || !source.context) return [];
    const dbtl = dbtlCore();
    if (!dbtl || typeof dbtl.buildTrailers !== 'function') return [];
    const phase = text(source.phase) || 'build';
    return dbtl.buildTrailers(phase, source.context, {
      provider: source.provider,
      order: source.order,
      metrics: source.metrics,
    });
  }

  function markJunctions(sequence, joins, overlap) {
    const screen = screening();
    const repeatMin = screen && screen.DEFAULT_REPEAT_BP ? screen.DEFAULT_REPEAT_BP : 12;
    const minShare = crossMin(overlap, repeatMin);
    return joins.map((join, index) => {
      const reasons = [];
      const oligo = join.sequence;
      if (overlap > 8 && oligo && sequence) {
        const first = sequence.indexOf(oligo);
        const later = first >= 0 ? sequence.indexOf(oligo, first + 1) : -1;
        if (later !== -1) reasons.push('repeated in the construct');
        else if (Number.isInteger(join.start) && first !== join.start) reasons.push('does not sit on this junction');
        else if (first < 0) reasons.push('absent from the construct');
      }
      if (screen && typeof screen.sharedStretch === 'function' && oligo) {
        joins.forEach((other, otherIndex) => {
          if (otherIndex === index || !other.sequence) return;
          const floor = Math.min(minShare, oligo.length, other.sequence.length);
          const shared = screen.sharedStretch(oligo, other.sequence, floor);
          if (shared && shared.length >= minShare) {
            reasons.push(`shares ${shared.length} bp with ${other.upstream} → ${other.downstream}`);
          }
        });
      }
      return { ...join, unique: reasons.length === 0, reasons };
    });
  }

  function junctionMap(plan, fragments, joins) {
    const order = fragments.map((fragment) => fragment.id).join(' → ') || '(none)';
    const lines = [
      `assembly order: ${order}`,
      `method: ${plan.method || ''}`,
      `overlap: ${plan.overlap || 0} bp`,
    ];
    if (!joins.length) lines.push('junctions: none');
    joins.forEach((join) => {
      const mark = join.unique ? 'unique' : `not unique (${join.reasons.join('; ')})`;
      lines.push(`${join.upstream} → ${join.downstream}  overhang ${join.sequence || '(blunt)'}  ${mark}`);
    });
    return lines.join('\n');
  }

  function exportFragment(fragment, lock, current) {
    const sbol = sbolExport();
    const id = fragment.id;
    if (!sbol || typeof sbol.exportReviewed !== 'function') {
      return {
        id,
        filename: `${id}.sbol.withheld.txt`,
        content: 'synbio.lock withheld this sbol export.\nSBOLExport is not available.\n',
        review: { proceed: false, status: 'blocked', summary: 'SBOLExport is not available.', diagnostics: [] },
        withheld: true,
      };
    }
    const reviewed = sbol.exportReviewed('sbol', {
      namespace: `https://synbio.studio/order/${id}/`,
      name: id,
      version: '1',
      description: `Synthesis fragment ${id}`,
      components: [{
        displayId: id,
        name: id,
        type: 'dna',
        role: 'gene',
        sequence: fragment.sequence,
        description: `Synthesis fragment ${id}, ${fragment.length} bp`,
      }],
      lock: lock || undefined,
      current: current || undefined,
    });
    const withheld = !reviewed.review || reviewed.review.proceed === false;
    return {
      id,
      filename: withheld ? `${id}.sbol.withheld.txt` : `${id}.sbol.xml`,
      content: reviewed.content,
      review: reviewed.review,
      withheld,
    };
  }

  function finish(plan, rows, joins, diagnostics, lock, trailers, line) {
    const unique = [];
    const seen = new Set();
    diagnostics.forEach((item) => {
      const key = `${item.code}:${item.message}`;
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(item);
    });
    unique.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));
    const errors = unique.filter((item) => item.severity === 'error');
    const valid = errors.length === 0;
    if (!unique.some((item) => item.code === 'ORD')) {
      const total = rows.reduce((sum, row) => sum + (Number(row.price_usd) || 0), 0);
      unique.push(diagnostic(
        'ORD',
        'info',
        valid
          ? `ORD: ${rows.length} fragments · $${total.toFixed(2)} · order valid`
          : `ORD: order sheet is not valid (${errors.length} blocking ${errors.length === 1 ? 'error' : 'errors'})`,
        line,
      ));
      unique.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));
    }
    const map = junctionMap(plan, rows, joins);
    const signature = lock && lock.signature ? lock.signature : 'none';
    const header = [
      `# fragment-order-sheet@${VERSION}`,
      `# order_valid: ${valid ? 'yes' : 'no'}`,
      `# synbio.lock: ${signature}`,
      ...trailers.map((item) => `# ${item}`),
      ...unique.map((item) => `# ${item.message}`),
      '# junction-map-begin',
      ...map.split('\n').map((item) => `# ${item}`),
      '# junction-map-end',
    ];
    const columns = ['id', 'length_bp', 'sequence', 'sequence_hash', 'gc', 'complexity_score', 'provider', 'product', 'price_usd', 'entry_overhang', 'exit_overhang'];
    const body = [columns.join(',')].concat(rows.map((row) => columns.map((key) => csvCell(row[key])).join(',')));
    const csv = `${header.join('\n')}\n${body.join('\n')}\n`;
    const sbol = rows.map((row) => row.sbol).filter(Boolean);
    const files = [{ filename: 'fragment-order.csv', content: csv, mime: 'text/csv;charset=utf-8' }].concat(sbol.map((doc) => ({
      filename: doc.filename,
      content: doc.content,
      mime: doc.withheld ? 'text/plain;charset=utf-8' : 'application/xml;charset=utf-8',
    })));
    return {
      ok: valid,
      valid,
      version: VERSION,
      method: plan.method || '',
      overlap: plan.overlap || 0,
      provider: plan.provider || 'any',
      signature: lock && lock.signature ? lock.signature : null,
      trailers,
      rows: rows.map((row) => {
        const copy = { ...row };
        delete copy.sbol;
        return copy;
      }),
      junctions: joins,
      junctionMap: map,
      sbol,
      files,
      csv,
      diagnostics: unique,
      summary: unique.find((item) => item.code === 'ORD').message,
    };
  }

  function build(input) {
    const source = input || {};
    const line = Number.isInteger(source.line) ? source.line : null;
    const planner = partitionCore();
    const catalog = providers();
    let plan = source.partition || null;
    if (!plan) {
      if (!planner || typeof planner.plan !== 'function') {
        const message = 'E-ORD-PARTITION: no valid partition; the synthesis partition planner is not available. The order sheet is not valid';
        return finish({ method: '', overlap: 0, provider: 'any' }, [], [], [diagnostic('E-ORD-PARTITION', 'error', message, line)], null, [], line);
      }
      plan = planner.plan(source);
    }
    const sequence = dna(source.sequence || '');
    const lock = source.lock || null;
    const current = source.current || null;
    const trailers = mergeTrailers(plan, lock, (source.trailers || []).concat(contextTrailers(source)), source.fragScreen);
    const diagnostics = [];
    const accepted = plan && plan.ok !== false && plan.recommended !== false;
    if (!accepted) {
      const detail = text(plan && plan.summary) || 'the construct has no orderable fragments';
      diagnostics.push(diagnostic(
        'E-ORD-PARTITION',
        'error',
        `E-ORD-PARTITION: no valid partition; ${detail}. The order sheet is not valid`,
        line,
      ));
    }

    const overlap = Number.isInteger(plan && plan.overlap) ? plan.overlap : (Number(plan && plan.overlap) || 0);
    const provider = providerKey(plan && plan.provider);
    const fragments = sortedFragments(plan && plan.fragments);
    const prepared = fragments.map((fragment, index) => {
      const id = fragmentId(fragment, index);
      const seq = dna(fragment && fragment.sequence);
      const scored = quoteFor(seq, provider, catalog);
      const complexity = fragment && fragment.complexity ? fragment.complexity : scored.complexity;
      const quote = scored.quote;
      return {
        id,
        index,
        fragment,
        sequence: seq,
        length: seq.length,
        complexity,
        quote,
        quotes: scored.quotes,
      };
    });

    const joins = [];
    for (let i = 1; i < prepared.length; i += 1) {
      const prev = prepared[i - 1];
      const next = prepared[i];
      const entry = overlap > 0 ? next.sequence.slice(0, overlap) : '';
      const exit = overlap > 0 ? prev.sequence.slice(Math.max(0, prev.sequence.length - overlap)) : '';
      const at = Number.isInteger(next.fragment && next.fragment.start) ? next.fragment.start : null;
      const fromConstruct = overlap > 0 && sequence && at != null ? sequence.slice(at, at + overlap) : '';
      joins.push({
        upstream: prev.id,
        downstream: next.id,
        start: at,
        entry,
        exit,
        sequence: fromConstruct || entry || exit,
      });
    }
    const marked = accepted ? markJunctions(sequence, joins, overlap) : joins.map((join) => ({ ...join, unique: true, reasons: [] }));

    const repro = reproCore();
    const rows = [];
    if (accepted) {
      prepared.forEach((item, index) => {
        const isFirst = index === 0;
        const isLast = index === prepared.length - 1;
        const entry = isFirst ? '' : (marked[index - 1] ? marked[index - 1].entry : '');
        const exit = isLast ? '' : (marked[index] ? marked[index].exit : '');
        if (!item.quote) {
          diagnostics.push(diagnostic(
            'E-ORD-PROVIDER',
            'error',
            `E-ORD-PROVIDER: ${item.id} has no provider that accepts it. The order sheet is not valid`,
            line,
          ));
        } else if (catalog && catalog.PRICING) {
          const maxLen = productMax(catalog.PRICING, item.quote);
          const ratio = catalog.PRICING.idt.gBlocks.complexSurcharge;
          const cheapest = item.quotes[0];
          const sameQuote = cheapest && cheapest.provider === item.quote.provider && cheapest.product === item.quote.product;
          if (!sameQuote && cheapest && Number(item.quote.price) > Number(cheapest.price) * ratio) {
            diagnostics.push(diagnostic(
              'W-ORD-PRICE',
              'warning',
              `W-ORD-PRICE: ${item.id} ${item.quote.provider} ${item.quote.product} $${item.quote.price} is above ${cheapest.provider} ${cheapest.product} $${cheapest.price} by more than the catalog complex surcharge (${ratio}×)`,
              line,
            ));
          }
          if (Number.isFinite(maxLen) && item.length <= maxLen && maxLen - item.length <= overlap) {
            diagnostics.push(diagnostic(
              'W-ORD-LENGTH',
              'warning',
              `W-ORD-LENGTH: ${item.id} length ${item.length} bp is within the assembly overlap of ${item.quote.provider} ${item.quote.product} maximum ${maxLen} bp`,
              line,
            ));
          }
        }
        const hash = repro && typeof repro.sequenceHash === 'function' ? repro.sequenceHash(item.sequence) : '';
        const gc = item.complexity && item.complexity.gc != null ? String(item.complexity.gc) : '';
        const score = item.complexity && item.complexity.score != null ? item.complexity.score : '';
        rows.push({
          id: item.id,
          length_bp: item.length,
          sequence: item.sequence,
          sequence_hash: hash,
          gc,
          complexity_score: score,
          provider: item.quote ? item.quote.provider : '',
          product: item.quote ? item.quote.product : '',
          price_usd: item.quote ? item.quote.price : '',
          entry_overhang: entry,
          exit_overhang: exit,
        });
      });
      marked.forEach((join) => {
        if (join.unique) return;
        diagnostics.push(diagnostic(
          'W-ORD-JUNCTION',
          'warning',
          `W-ORD-JUNCTION: junction ${join.upstream} → ${join.downstream} is not unique (${join.reasons.join('; ')})`,
          line,
        ));
      });
    }

    const documents = accepted ? rows.map((row, index) => exportFragment({
      id: row.id,
      sequence: row.sequence,
      length: row.length_bp,
    }, lock, current)) : [];
    documents.forEach((doc, index) => {
      if (rows[index]) rows[index].sbol = doc;
    });
    const withheld = documents.filter((doc) => doc.withheld);
    if (withheld.length) {
      const names = withheld.map((doc) => doc.id).join(', ');
      diagnostics.push(diagnostic(
        'E-ORD-REPRO',
        'error',
        `E-ORD-REPRO: SBOL3 export for ${names} was withheld by E-REPRO. The order sheet is not valid`,
        line,
      ));
    }

    return finish({
      method: plan && plan.method || '',
      overlap,
      provider,
    }, accepted ? rows : [], marked, diagnostics, lock, trailers, line);
  }

  function evaluateSource(source) {
    const planner = partitionCore();
    if (!planner || typeof planner.evaluateSource !== 'function') return null;
    const text = String(source || '');
    if (!/^\s*synthesis\s*\{/m.test(text)) return null;
    const plan = planner.evaluateSource(text);
    if (!plan) return null;
    const parsed = typeof planner.parseSynthesis === 'function' ? planner.parseSynthesis(text) : {};
    const repro = reproCore();
    const lock = repro && typeof repro.parseEmbeddedLock === 'function' ? repro.parseEmbeddedLock(text) : null;
    const current = repro && typeof repro.environmentFromSource === 'function' ? repro.environmentFromSource(text) : null;
    if (current && plan.versionToken && !current.partition) current.partition = plan.versionToken;
    let fragScreen = '';
    const screen = screenCore();
    if (screen && typeof screen.build === 'function') {
      try {
        const report = screen.build({
          partition: plan,
          sequence: parsed.sequence || '',
          concerns: parsed.concerns,
          lock,
          line: Number.isInteger(parsed.line) ? parsed.line : null,
        });
        fragScreen = report && report.versionToken ? report.versionToken : '';
      } catch (_) { /* the order sheet still lists the fragments */ }
    }
    return build({
      partition: plan,
      sequence: parsed.sequence || '',
      lock,
      current,
      trailers: trailersIn(text),
      fragScreen,
      line: Number.isInteger(parsed.line) ? parsed.line : null,
    });
  }

  return {
    VERSION,
    build,
    evaluateSource,
  };
});
