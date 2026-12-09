/* Per-fragment biosafety screen.
   After a synthesis partition exists, each fragment sequence is screened
   on its own. Fragment ids are the fragment_N ids used by the order sheet.
   An exact match to a caller concern, or to a signature in
   BioSafetyEngine.SELECT_AGENT_SIGNATURES, on either strand, fails that
   fragment. BioSafetyEngine.screenSelectAgents supplies the k-mer homology
   warning. This report does not search for a cut that would split a
   signature, and it does not reassemble fragments to recover one. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FragmentBiosafetyScreen = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const METHOD = 'exact-signature+screenSelectAgents';
  const METHOD_VERSION = 'fragment-biosafety-screen@1';
  const ENGINE_NAME = 'BioSafetyEngine.screenSelectAgents';
  const MIN_SIGNATURE = 12;
  const MIN_KMER = 20;
  const MAX_HITS = 8;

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

  function partitionCore() {
    return loadModule('synthesis-partition-core.js', 'SynthesisPartitionCore');
  }

  function reproCore() {
    return loadModule('repro-lockfile-core.js', 'ReproLockfileCore');
  }

  function dbtlCore() {
    return loadModule('dbtl-git-core.js', 'SynBioDBTLCore');
  }

  function safetyEngine() {
    if (typeof globalThis !== 'undefined' && globalThis.BioSafetyEngine) return globalThis.BioSafetyEngine;
    return null;
  }

  function diagnostic(code, severity, message, line) {
    return { code, severity, message, line: Number.isInteger(line) ? line : null };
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

  function sequenceHash(sequence) {
    const repro = reproCore();
    if (repro && typeof repro.sequenceHash === 'function') return repro.sequenceHash(sequence);
    return '';
  }

  function screenedAtOf(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
    if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString();
    const body = text(value);
    if (body) return body;
    return new Date().toISOString();
  }

  function isClear(alert) {
    return /^CLEAR\b/.test(text(alert));
  }

  function signatureTable(engine) {
    const table = engine && engine.SELECT_AGENT_SIGNATURES;
    if (!table || typeof table !== 'object') return null;
    return table;
  }

  function signatureList(input, table) {
    const items = [];
    const raw = Array.isArray(input && input.concerns) ? input.concerns : [];
    raw.forEach((item, index) => {
      if (typeof item === 'string') {
        items.push({ id: `concern-${index + 1}`, sequence: dna(item), source: 'concern' });
        return;
      }
      items.push({
        id: text(item && (item.id || item.name)) || `concern-${index + 1}`,
        sequence: dna(item && (item.sequence || item.sig || '')),
        source: 'concern',
      });
    });
    if (table) {
      Object.keys(table).sort().forEach((name) => {
        const sigs = table[name] && Array.isArray(table[name].sigs) ? table[name].sigs : [];
        sigs.forEach((sig) => {
          items.push({ id: name, sequence: dna(sig), source: 'select-agent' });
        });
      });
    }
    const unique = [];
    const seen = new Set();
    items.forEach((item) => {
      if (item.sequence.length < MIN_SIGNATURE) return;
      const key = `${item.source}\0${item.id}\0${item.sequence}`;
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(item);
    });
    unique.sort((a, b) => a.id.localeCompare(b.id) || a.sequence.localeCompare(b.sequence) || a.source.localeCompare(b.source));
    return unique;
  }

  function locate(sequence, signature) {
    const found = [];
    let from = 0;
    while (from <= sequence.length - signature.length) {
      const at = sequence.indexOf(signature, from);
      if (at < 0) break;
      found.push({ strand: 'forward', start: at + 1, end: at + signature.length });
      from = at + 1;
    }
    const rc = reverseComplement(sequence);
    from = 0;
    while (from <= rc.length - signature.length) {
      const at = rc.indexOf(signature, from);
      if (at < 0) break;
      const start0 = sequence.length - (at + signature.length);
      const end0 = sequence.length - at;
      const start = start0 + 1;
      const end = end0;
      const sameSpan = found.some((hit) => hit.start === start && hit.end === end);
      if (!sameSpan) found.push({ strand: 'reverse', start, end });
      from = at + 1;
    }
    found.sort((a, b) => a.start - b.start || a.end - b.end || a.strand.localeCompare(b.strand));
    return found;
  }

  function exactHits(sequence, signatures) {
    const hits = [];
    signatures.forEach((signature) => {
      locate(sequence, signature.sequence).forEach((hit) => {
        hits.push({
          id: signature.id,
          strand: hit.strand,
          start: hit.start,
          end: hit.end,
          source: signature.source,
        });
      });
    });
    hits.sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id) || a.strand.localeCompare(b.strand) || a.source.localeCompare(b.source));
    const unique = [];
    const seen = new Set();
    hits.forEach((hit) => {
      const key = `${hit.id}\0${hit.strand}\0${hit.start}\0${hit.end}\0${hit.source}`;
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(hit);
    });
    return unique;
  }

  function callKmer(engine, sequence) {
    if (!engine || typeof engine.screenSelectAgents !== 'function') return { ok: false, reason: 'missing' };
    if (sequence.length < MIN_KMER) return { ok: false, reason: 'short' };
    let report = null;
    try {
      report = engine.screenSelectAgents(sequence);
    } catch (error) {
      return { ok: false, reason: 'failed', error: text(error && error.message) || 'screenSelectAgents failed' };
    }
    if (!report || report.error || !text(report.overallAlert)) {
      const reason = report && /too short/i.test(String(report.error || '')) ? 'short' : 'failed';
      return { ok: false, reason, error: text(report && report.error) };
    }
    return { ok: true, report };
  }

  function homologyOf(report) {
    const hits = report && Array.isArray(report.hits) ? report.hits : [];
    return hits.map((hit) => ({
      agent: text(hit && hit.agent),
      alert: text(hit && (hit.alertLevel || hit.alert)),
      coverage: Number.isFinite(Number(hit && hit.totalCoverage)) ? Number(hit.totalCoverage) : null,
    })).filter((hit) => hit.agent || hit.alert);
  }

  function engineGap(engine) {
    if (!engine) return 'E-FSCR-ENGINE: screening could not run; BioSafetyEngine is not available. The report is not a clearance';
    if (!signatureTable(engine)) return 'E-FSCR-ENGINE: screening could not run; BioSafetyEngine.SELECT_AGENT_SIGNATURES is not available. The report is not a clearance';
    if (typeof engine.screenSelectAgents !== 'function') return 'E-FSCR-ENGINE: screening could not run; BioSafetyEngine.screenSelectAgents is not available. The report is not a clearance';
    return '';
  }

  function trailersIn(source) {
    return String(source || '').split(/\r?\n/).map((line) => {
      const match = line.match(/^\s*(DBTL-[A-Za-z-]+)\s*:\s*(.+?)\s*$/);
      return match ? `${match[1]}: ${match[2]}` : '';
    }).filter(Boolean);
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

  function mergeTrailers(plan, lock, extra, token) {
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
    if (token) add(`DBTL-FragScreen: ${token}`);
    if (plan && plan.versionToken) add(`DBTL-SynthPartition: ${plan.versionToken}`);
    const repro = reproCore();
    if (lock && lock.signature) {
      const reproToken = repro && typeof repro.versionToken === 'function' ? repro.versionToken(lock) : `synbio.lock@${lock.signature}`;
      add(`DBTL-Repro: ${reproToken}`);
    }
    (Array.isArray(extra) ? extra : []).forEach(add);
    return lines;
  }

  function signatureCell(list) {
    return (list || []).map((sig) => `${sig.id}|${sig.strand}|${sig.start}-${sig.end}|${sig.source}`).join(';');
  }

  function versionToken(report) {
    if (typeof report === 'string') return text(report);
    const source = report || {};
    const fragments = [...(source.fragments || [])].map((fragment) => {
      const signatures = [...(fragment.signatures || [])].map((sig) => ({
        id: text(sig.id),
        strand: text(sig.strand),
        start: Number(sig.start) || 0,
        end: Number(sig.end) || 0,
        source: text(sig.source),
      })).sort((a, b) => a.id.localeCompare(b.id) || a.start - b.start || a.end - b.end || a.strand.localeCompare(b.strand) || a.source.localeCompare(b.source));
      return {
        id: text(fragment.id),
        length: Number(fragment.length_bp != null ? fragment.length_bp : fragment.length) || 0,
        hash: text(fragment.sequence_hash || fragment.hash),
        status: text(fragment.status),
        truncated: fragment.signatures_truncated === true,
        homology: text(fragment.homology_alert || fragment.homology),
        signatures,
      };
    }).sort((a, b) => a.id.localeCompare(b.id));
    const body = canonicalize({
      v: VERSION,
      method: text(source.method) || METHOD,
      engine: text(source.engine),
      partition: text(source.partitionToken || source.partition_token),
      fragments,
    });
    return `fragment-screen@${VERSION}:${fnv32(body)}`;
  }

  function renderText(report) {
    const lines = [
      'SynBio Studio fragment biosafety screen',
      `version: ${report.methodVersion}`,
      `method: ${report.method}`,
      `engine: ${report.engine}`,
      `screened_at: ${report.screenedAt}`,
      `status: ${report.status}`,
      `cleared: ${report.cleared ? 'yes' : 'no'}`,
      `warnings: ${report.diagnostics.filter((item) => item.severity === 'warning').length}`,
      `partition: ${report.partitionToken || 'none'}`,
      `synbio.lock: ${report.signature || 'none'}`,
      ...report.trailers,
      '',
      'Fragment ids are the fragment_N ids from the fragment order sheet.',
      '',
    ];
    if (!report.fragments.length) lines.push('No fragments were screened.');
    report.fragments.forEach((fragment) => {
      lines.push(`${fragment.id}  ${fragment.length_bp} bp  ${fragment.sequence_hash}  ${fragment.status}`);
      fragment.signatures.forEach((sig) => {
        lines.push(`  signature ${sig.id}  ${sig.strand}  bp ${sig.start}–${sig.end}  ${sig.source}`);
      });
      if (fragment.signatures_truncated) lines.push('  further regulated-signature matches are omitted from this list');
      if (fragment.homology_alert) lines.push(`  homology: ${fragment.homology_alert}`);
    });
    lines.push('');
    report.diagnostics.forEach((item) => lines.push(item.message));
    lines.push('');
    return lines.join('\n');
  }

  function renderCsv(report) {
    const header = [
      `# ${METHOD_VERSION}`,
      `# cleared: ${report.cleared ? 'yes' : 'no'}`,
      `# status: ${report.status}`,
      `# method: ${report.method}`,
      `# screened_at: ${report.screenedAt}`,
      `# synbio.lock: ${report.signature || 'none'}`,
      ...report.trailers.map((item) => `# ${item}`),
      ...report.diagnostics.map((item) => `# ${item.message}`),
    ];
    const columns = ['id', 'length_bp', 'sequence_hash', 'status', 'signatures', 'homology_alert', 'method', 'method_version', 'screened_at', 'partition_token', 'lock_signature', 'frag_screen_token'];
    const body = [columns.join(',')].concat(report.fragments.map((fragment) => columns.map((key) => {
      if (key === 'signatures') return csvCell(signatureCell(fragment.signatures));
      if (key === 'method') return csvCell(report.method);
      if (key === 'method_version') return csvCell(report.methodVersion);
      if (key === 'screened_at') return csvCell(report.screenedAt);
      if (key === 'partition_token') return csvCell(report.partitionToken || '');
      if (key === 'lock_signature') return csvCell(report.signature || '');
      if (key === 'frag_screen_token') return csvCell(report.versionToken);
      return csvCell(fragment[key]);
    }).join(',')));
    return `${header.join('\n')}\n${body.join('\n')}\n`;
  }

  function exportRecord(report) {
    return {
      format: 'fragment-biosafety-screen',
      version: VERSION,
      method: report.method,
      method_version: report.methodVersion,
      engine: report.engine,
      screened_at: report.screenedAt,
      status: report.status,
      cleared: report.cleared,
      partition_token: report.partitionToken || '',
      lock_signature: report.signature,
      version_token: report.versionToken,
      trailers: report.trailers.slice(),
      fragments: report.fragments.map((fragment) => ({
        id: fragment.id,
        length_bp: fragment.length_bp,
        sequence_hash: fragment.sequence_hash,
        status: fragment.status,
        signatures: fragment.signatures.map((sig) => ({
          id: sig.id,
          strand: sig.strand,
          start: sig.start,
          end: sig.end,
          source: sig.source,
        })),
        signatures_truncated: fragment.signatures_truncated,
        homology_alert: fragment.homology_alert,
        homology: fragment.homology.map((hit) => ({ agent: hit.agent, alert: hit.alert, coverage: hit.coverage })),
      })),
      diagnostics: report.diagnostics.map((item) => ({
        code: item.code,
        severity: item.severity,
        message: item.message,
        line: item.line,
      })),
    };
  }

  function finish(plan, fragments, diagnostics, meta) {
    const unique = [];
    const seen = new Set();
    diagnostics.forEach((item) => {
      const key = `${item.code}:${item.message}`;
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(item);
    });
    const failed = fragments.filter((fragment) => fragment.status === 'fail').length;
    const passed = fragments.filter((fragment) => fragment.status === 'pass').length;
    let status = 'pass';
    if (failed) status = 'fail';
    else if (!meta.accepted || fragments.some((fragment) => fragment.status !== 'pass') || unique.some((item) => item.severity === 'error')) status = 'incomplete';
    const cleared = status === 'pass';
    if (!unique.some((item) => item.code === 'FSCR')) {
      unique.push(diagnostic(
        'FSCR',
        'info',
        cleared
          ? `FSCR: ${fragments.length} fragments screened · ${passed} pass · ${failed} fail · cleared`
          : `FSCR: screening is not a clearance · ${fragments.length} fragments · ${passed} pass · ${failed} fail · ${status}`,
        meta.line,
      ));
    }
    unique.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));
    const report = {
      ok: cleared,
      cleared,
      status,
      version: VERSION,
      method: METHOD,
      methodVersion: METHOD_VERSION,
      engine: meta.engine,
      screenedAt: meta.screenedAt,
      partitionToken: plan && plan.versionToken ? plan.versionToken : '',
      signature: meta.lock && meta.lock.signature ? meta.lock.signature : null,
      fragments,
      diagnostics: unique,
    };
    report.versionToken = versionToken(report);
    report.trailers = mergeTrailers(plan, meta.lock, meta.extraTrailers, report.versionToken);
    report.summary = unique.find((item) => item.code === 'FSCR').message;
    report.text = renderText(report);
    report.csv = renderCsv(report);
    const exported = exportRecord(report);
    report.json = `${JSON.stringify(exported, null, 2)}\n`;
    report.files = [
      { filename: 'fragment-screen.txt', content: report.text, mime: 'text/plain;charset=utf-8' },
      { filename: 'fragment-screen.csv', content: report.csv, mime: 'text/csv;charset=utf-8' },
      { filename: 'fragment-screen.json', content: report.json, mime: 'application/json;charset=utf-8' },
    ];
    return report;
  }

  function resolvePlan(input) {
    if (input && input.partition) return input.partition;
    const planner = partitionCore();
    if (!planner || typeof planner.plan !== 'function') return null;
    return planner.plan(input || {});
  }

  function build(input) {
    const source = input || {};
    const line = Number.isInteger(source.line) ? source.line : null;
    const plan = resolvePlan(source);
    const lock = source.lock || null;
    const screenedAt = screenedAtOf(source.screenedAt != null ? source.screenedAt : source.now);
    const extraTrailers = (source.trailers || []).concat(contextTrailers(source)).concat(trailersIn(source.source));
    const accepted = !!(plan && plan.ok !== false && plan.recommended !== false && Array.isArray(plan.fragments) && plan.fragments.length);
    const diagnostics = [];
    if (!plan) {
      diagnostics.push(diagnostic(
        'E-FSCR-PARTITION',
        'error',
        'E-FSCR-PARTITION: no valid partition; the synthesis partition planner is not available. Per-fragment screening did not run',
        line,
      ));
      return finish(null, [], diagnostics, {
        accepted: false,
        engine: 'unavailable',
        screenedAt,
        lock,
        line,
        extraTrailers,
      });
    }
    if (!accepted) {
      const detail = text(plan.summary) || 'the construct has no orderable fragments';
      diagnostics.push(diagnostic(
        'E-FSCR-PARTITION',
        'error',
        `E-FSCR-PARTITION: no valid partition; ${detail}. Per-fragment screening did not run`,
        line,
      ));
      return finish(plan, [], diagnostics, {
        accepted: false,
        engine: 'unavailable',
        screenedAt,
        lock,
        line,
        extraTrailers,
      });
    }

    const engine = safetyEngine();
    const gap = engineGap(engine);
    const ready = !gap;
    if (gap) diagnostics.push(diagnostic('E-FSCR-ENGINE', 'error', gap, line));
    const hasher = sequenceHash('ACGT');
    if (!hasher) {
      diagnostics.push(diagnostic(
        'E-FSCR-ENGINE',
        'error',
        'E-FSCR-ENGINE: screening could not run; the sequence hash is not available. The report is not a clearance',
        line,
      ));
    }
    const signatures = signatureList(source, ready ? signatureTable(engine) : null);
    const fragments = sortedFragments(plan.fragments).map((fragment, index) => {
      const id = fragmentId(fragment, index);
      const sequence = dna(fragment && fragment.sequence);
      const hits = sequence ? exactHits(sequence, signatures) : [];
      const listed = hits.slice(0, MAX_HITS);
      const kmer = ready && sequence ? callKmer(engine, sequence) : { ok: false, reason: ready ? 'failed' : 'missing' };
      let status = 'pass';
      if (!sequence) {
        status = 'unscanned';
        diagnostics.push(diagnostic(
          'E-FSCR-ENGINE',
          'error',
          `E-FSCR-ENGINE: screening could not run for ${id}; the fragment sequence is empty. The report is not a clearance`,
          line,
        ));
      } else if (listed.length) {
        status = 'fail';
        listed.forEach((hit) => {
          diagnostics.push(diagnostic(
            'E-FSCR-HIT',
            'error',
            `E-FSCR-HIT: ${id} contains regulated signature ${hit.id} on the ${hit.strand} strand at bp ${hit.start}–${hit.end}. The fragment does not pass screening`,
            line,
          ));
        });
        if (hits.length > MAX_HITS) {
          diagnostics.push(diagnostic(
            'E-FSCR-HIT',
            'error',
            `E-FSCR-HIT: ${id} has ${hits.length - MAX_HITS} further regulated-signature matches. The fragment does not pass screening`,
            line,
          ));
        }
      } else if (!ready || !hasher) {
        status = 'unscanned';
      } else if (!kmer.ok && kmer.reason === 'short') {
        status = 'pass';
        diagnostics.push(diagnostic(
          'W-FSCR-SHORT',
          'warning',
          `W-FSCR-SHORT: ${id} is ${sequence.length} bp, below the ${MIN_KMER} bp minimum for screenSelectAgents. Exact signature comparison still ran`,
          line,
        ));
      } else if (!kmer.ok) {
        status = 'unscanned';
        diagnostics.push(diagnostic(
          'E-FSCR-ENGINE',
          'error',
          `E-FSCR-ENGINE: screening could not run for ${id}; BioSafetyEngine.screenSelectAgents failed. The report is not a clearance`,
          line,
        ));
      } else if (!isClear(kmer.report.overallAlert)) {
        status = 'pass';
        diagnostics.push(diagnostic(
          'W-FSCR-HOMOLOGY',
          'warning',
          `W-FSCR-HOMOLOGY: ${id} screenSelectAgents alert is ${text(kmer.report.overallAlert)}. No exact regulated signature was found in this fragment`,
          line,
        ));
      }
      return {
        id,
        length_bp: sequence.length,
        sequence_hash: sequence ? sequenceHash(sequence) : '',
        status,
        signatures: listed,
        signatures_truncated: hits.length > MAX_HITS,
        homology_alert: kmer.ok ? text(kmer.report.overallAlert) : '',
        homology: kmer.ok ? homologyOf(kmer.report) : [],
      };
    });
    return finish(plan, fragments, diagnostics, {
      accepted: true,
      engine: ready ? ENGINE_NAME : 'unavailable',
      screenedAt,
      lock,
      line,
      extraTrailers,
    });
  }

  function evaluateSource(source) {
    const planner = partitionCore();
    const body = String(source || '');
    if (!planner || typeof planner.evaluateSource !== 'function') return null;
    if (!/^\s*synthesis\s*\{/m.test(body)) return null;
    const plan = planner.evaluateSource(body);
    if (!plan) return null;
    const parsed = typeof planner.parseSynthesis === 'function' ? planner.parseSynthesis(body) : {};
    const repro = reproCore();
    const lock = repro && typeof repro.parseEmbeddedLock === 'function' ? repro.parseEmbeddedLock(body) : null;
    return build({
      partition: plan,
      sequence: parsed.sequence || '',
      concerns: parsed.concerns,
      lock,
      trailers: trailersIn(body),
      line: Number.isInteger(parsed.line) ? parsed.line : null,
      source: body,
    });
  }

  return {
    VERSION,
    METHOD,
    METHOD_VERSION,
    MIN_SIGNATURE,
    MIN_KMER,
    build,
    evaluateSource,
    versionToken,
    fragmentId,
  };
});
