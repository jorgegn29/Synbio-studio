/* ============================================================================
   SynBio Studio — DBTL ↔ Git Core (pure, testable)
   ============================================================================
   Semantic layer on top of SynBioGitEngine. Turns the Design → Build → Test →
   Learn cycle into versioned Git artifacts:

     Design  → rama       experiment/<hipotesis>
     Build   → tag        synthesis/<version|order>
     Test    → commit     test: <metricas de ensayo>
     Learn   → tag        validated/<version>  + rama de siguiente iteracion

   This module contains NO DOM access and NO IPC calls, so it can be unit
   tested under plain Node. The UI/orchestration layer lives in
   `dbtl-git-engine.js`.
   ============================================================================ */
(function initDbtlGitCore(global) {
  'use strict';

  // ══════════════════════════════════════════════════════════════════════
  // §1 — Phase model
  // ══════════════════════════════════════════════════════════════════════

  const PHASE_ORDER = ['design', 'build', 'test', 'learn'];

  const PHASES = {
    design: {
      id: 'design',
      label: 'Design',
      spanish: 'Diseño',
      icon: '📐',
      color: '#58a6ff',
      artifact: 'branch',
      refPrefix: 'experiment/',
      commitPrefix: 'design',
      summary: 'Formula la hipótesis y define el circuito en una rama experimental.',
    },
    build: {
      id: 'build',
      label: 'Build',
      spanish: 'Construcción',
      icon: '🧪',
      color: '#3fb950',
      artifact: 'tag',
      refPrefix: 'synthesis/',
      commitPrefix: 'build',
      summary: 'Congela la versión que se envía a síntesis con un tag trazable.',
    },
    test: {
      id: 'test',
      label: 'Test',
      spanish: 'Ensayo',
      icon: '🔬',
      color: '#d29922',
      artifact: 'commit',
      refPrefix: '',
      commitPrefix: 'test',
      summary: 'Registra métricas de simulación y de bench sobre la versión sintetizada.',
    },
    learn: {
      id: 'learn',
      label: 'Learn',
      spanish: 'Aprendizaje',
      icon: '🧠',
      color: '#a371f7',
      artifact: 'tag',
      refPrefix: 'validated/',
      commitPrefix: 'learn',
      summary: 'Valida o descarta la hipótesis y abre la siguiente iteración.',
    },
  };

  /** Mapa Vivo node type → DBTL phase. */
  const MAP_NODE_PHASE = {
    hypothesis: 'design',
    construct: 'design',
    variant: 'design',
    order: 'build',
    protocol: 'build',
    simulation: 'test',
    dataset: 'test',
    evidence: 'test',
    risk: 'test',
    approval: 'learn',
    decision: 'learn',
    milestone: 'learn',
  };

  /** Explorer DBTL workspace mode → DBTL phase. */
  const WORKSPACE_MODE_PHASE = {
    design: 'design',
    build: 'build',
    analysis: 'test',
  };

  /**
   * Tag namespace → the phase the project *advances to* once that tag exists.
   * A synthesis/ tag means "sent to the provider, now waiting on bench data",
   * so the project sits in Test. Used for phase inference.
   */
  const TAG_PREFIX_PHASE = [
    { prefix: 'validated/', phase: 'learn' },
    { prefix: 'synthesis/', phase: 'test' },
    { prefix: 'syn/', phase: 'test' },
    { prefix: 'design/', phase: 'build' },
  ];

  /**
   * Tag namespace → the phase that *produced* the tag. Used for the audit
   * trail, where a synthesis/ tag is the Build deliverable.
   */
  const TAG_PREFIX_ARTIFACT_PHASE = [
    { prefix: 'validated/', phase: 'learn' },
    { prefix: 'synthesis/', phase: 'build' },
    { prefix: 'syn/', phase: 'build' },
    { prefix: 'design/', phase: 'design' },
  ];

  /** Branch namespace → phase hint (weakest signal). */
  const BRANCH_PREFIX_PHASE = [
    { prefix: 'experiment/', phase: 'design' },
    { prefix: 'construct/', phase: 'design' },
    { prefix: 'fix/', phase: 'design' },
    { prefix: 'optimize/', phase: 'build' },
    { prefix: 'assay/', phase: 'test' },
    { prefix: 'learn/', phase: 'learn' },
  ];

  const TRAILER_KEYS = {
    phase: 'DBTL-Phase',
    circuit: 'DBTL-Circuit',
    organism: 'DBTL-Organism',
    biosafety: 'DBTL-Biosafety',
    parts: 'DBTL-Parts',
    mapNode: 'DBTL-Map-Node',
    provider: 'DBTL-Provider',
    order: 'DBTL-Order',
    metrics: 'DBTL-Metrics',
    project: 'DBTL-Project',
    bench: 'DBTL-Bench',
    repro: 'DBTL-Repro',
    screen: 'DBTL-Screen',
    synthPartition: 'DBTL-SynthPartition',
    plateAudit: 'DBTL-PlateAudit',
    fragScreen: 'DBTL-FragScreen',
    evoBudget: 'DBTL-EvoBudget',
    coverage: 'DBTL-Coverage',
  };

  function getPhase(phaseId) {
    return PHASES[String(phaseId || '').toLowerCase()] || null;
  }

  function isPhase(phaseId) {
    return !!getPhase(phaseId);
  }

  function nextPhase(phaseId) {
    const index = PHASE_ORDER.indexOf(String(phaseId || '').toLowerCase());
    if (index < 0) return 'design';
    return PHASE_ORDER[(index + 1) % PHASE_ORDER.length];
  }

  function phaseFromWorkspaceMode(mode) {
    return WORKSPACE_MODE_PHASE[String(mode || '').toLowerCase()] || null;
  }

  function phaseFromMapNodeType(type) {
    return MAP_NODE_PHASE[String(type || '').toLowerCase()] || null;
  }

  function describeCycle(activePhase) {
    const active = isPhase(activePhase) ? String(activePhase).toLowerCase() : 'design';
    return PHASE_ORDER.map((id) => ({
      ...PHASES[id],
      active: id === active,
      index: PHASE_ORDER.indexOf(id),
    }));
  }

  // ══════════════════════════════════════════════════════════════════════
  // §2 — Naming helpers
  // ══════════════════════════════════════════════════════════════════════

  function slugify(text, maxLength = 48) {
    const normalized = String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!normalized) return '';
    return normalized.slice(0, maxLength).replace(/-+$/g, '');
  }

  function toDate(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
    if (typeof value === 'number' && Number.isFinite(value)) {
      return new Date(value < 1e12 ? value * 1000 : value);
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  }

  function formatDate(value) {
    const date = toDate(value);
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatMonth(value) {
    return formatDate(value).slice(0, 7);
  }

  function normalizeVersion(version, fallback = 'v0.1.0') {
    const raw = String(version || '').trim();
    if (!raw) return fallback;
    const cleaned = raw.replace(/\s+/g, '');
    return /^v/i.test(cleaned) ? `v${cleaned.replace(/^v/i, '')}` : `v${cleaned}`;
  }

  /**
   * Design → Build: experiment branch derived from the hypothesis title.
   */
  function buildBranchName(title, options = {}) {
    const { type = 'experiment', fallback = 'iteracion' } = options;
    const namespace = String(type || 'experiment').replace(/\/+$/, '');
    const slug = slugify(title) || slugify(fallback) || 'iteracion';
    return `${namespace}/${slug}`;
  }

  /**
   * Build: synthesis tag. Supports both order-driven and version-driven naming.
   *   { order: '42' }                       → synthesis/2026-09-order-42
   *   { version: '1.0', provider: 'Twist' } → synthesis/v1.0-twist-2026-09-03
   */
  function buildSynthesisTagName(options = {}) {
    const { version, provider, order, date } = options;
    if (order) {
      return `synthesis/${formatMonth(date)}-order-${slugify(order, 24) || 'na'}`;
    }
    const providerSlug = provider ? `-${slugify(provider, 20)}` : '';
    return `synthesis/${normalizeVersion(version)}${providerSlug}-${formatDate(date)}`;
  }

  /**
   * Learn: validated tag closing the loop for a hypothesis.
   */
  function buildValidatedTagName(options = {}) {
    const { version, date, outcome } = options;
    const suffix = outcome && outcome !== 'validated' ? `-${slugify(outcome, 16)}` : '';
    if (!version) return `validated/${formatDate(date)}${suffix}`;
    return `validated/${normalizeVersion(version)}${suffix}`;
  }

  /**
   * Learn → Design: next iteration branch seeded from a validated ref.
   */
  function buildIterationBranchName(title, options = {}) {
    const { iteration } = options;
    const base = slugify(title) || 'iteracion';
    const round = Number.isFinite(Number(iteration)) ? Number(iteration) : 2;
    const stripped = base.replace(/-v\d+$/, '');
    return `experiment/${stripped}-v${round}`;
  }

  // ══════════════════════════════════════════════════════════════════════
  // §3 — Biological context extraction
  // ══════════════════════════════════════════════════════════════════════

  const PART_RE = /\bBBa_[A-Z]\d{3,}\b/g;
  const CIRCUIT_RE = /\b(?:circuit|module|device|system)\s+([A-Za-z_][\w-]*)/i;
  const ORGANISM_RE = /\borganism\s*[:=]\s*["']?([\w .\-()]+)["']?/i;
  const BIOSAFETY_RE = /\b(?:biosafety|bsl)\s*[:=]\s*["']?(?:BSL-?)?([1-4])\b/i;

  function extractBioContext(input = {}) {
    const { source = '', manifest = null, fileName = '', mapNode = null } = input;
    const text = String(source || '');

    const parts = [...new Set(text.match(PART_RE) || [])];

    const circuitMatch = text.match(CIRCUIT_RE);
    const circuit = circuitMatch?.[1]
      || (fileName ? String(fileName).replace(/\.[^.]+$/, '') : '')
      || manifest?.name
      || '';

    const organismMatch = text.match(ORGANISM_RE);
    const organism = (organismMatch?.[1] || manifest?.organism || '').trim();

    const biosafetyMatch = text.match(BIOSAFETY_RE);
    const biosafetyRaw = biosafetyMatch?.[1] ?? manifest?.biosafety;
    const biosafety = Number.isFinite(Number(biosafetyRaw)) ? Number(biosafetyRaw) : null;

    let coverage = '';
    if (text.trim()) {
      try {
        const coverageCore = typeof DiagnosticCoverageCore !== 'undefined'
          ? DiagnosticCoverageCore
          : require('./diagnostic-coverage-core');
        if (coverageCore && typeof coverageCore.evaluate === 'function') {
          coverage = coverageCore.evaluate(text, { suggest: false }).seal || '';
        }
      } catch (_) { /* coverage is optional context */ }
    }

    return {
      circuit: String(circuit || '').trim(),
      organism,
      biosafety,
      parts,
      fileName: String(fileName || ''),
      project: manifest?.name || '',
      mapNode: mapNode?.id || '',
      mapNodeTitle: mapNode?.title || '',
      coverage,
    };
  }

  // ══════════════════════════════════════════════════════════════════════
  // §4 — Commit message templates + trailers
  // ══════════════════════════════════════════════════════════════════════

  const SUBJECT_LIMIT = 72;

  function renderSubject(prefix, segments) {
    const clean = segments.map((s) => String(s || '').trim()).filter(Boolean);
    if (!clean.length) return `${prefix}: actualización de diseño`;
    return `${prefix}: ${clean.join(' · ')}`;
  }

  /** Greedy packing: append segments while they fit the 72-char budget. */
  function joinSubject(prefix, segments) {
    const parts = segments.map((s) => String(s || '').trim()).filter(Boolean);
    let subject = `${prefix}:`;
    for (const segment of parts) {
      const candidate = subject === `${prefix}:`
        ? `${subject} ${segment}`
        : `${subject} · ${segment}`;
      if (candidate.length > SUBJECT_LIMIT) break;
      subject = candidate;
    }
    if (subject === `${prefix}:`) {
      subject = `${prefix}: actualización de diseño`;
    }
    return subject;
  }

  /**
   * Compose the subject line keeping the audit-critical bits.
   *
   * Biosafety must survive the 72-char git budget, so the parts list is
   * shrunk (3 → 2 → 1 → none) before the BSL marker is dropped. Naive greedy
   * packing would spend the budget on parts and lose "BSL-n" entirely.
   */
  function composeSubject(prefix, input = {}) {
    const { headline, metrics, parts = [], biosafety } = input;
    const bsl = Number.isFinite(Number(biosafety)) ? `BSL-${Number(biosafety)}` : '';
    const base = [headline, metrics].map((s) => String(s || '').trim()).filter(Boolean);
    const partList = Array.isArray(parts) ? parts.filter(Boolean) : [];

    for (let count = Math.min(partList.length, 3); count >= 0; count -= 1) {
      const partsSegment = count > 0 ? partList.slice(0, count).join(' + ') : '';
      const candidate = renderSubject(prefix, [...base, partsSegment, bsl]);
      if (candidate.length <= SUBJECT_LIMIT) return candidate;
    }

    // Even the headline alone overflows: fall back to greedy truncation.
    return joinSubject(prefix, [...base, partList.slice(0, 3).join(' + '), bsl]);
  }

  function defaultHeadline(phase, context = {}) {
    const circuit = context.circuit || context.project || 'circuito';
    switch (phase) {
      case 'design':  return `circuito ${circuit} listo`;
      case 'build':   return `${circuit} preparado para síntesis`;
      case 'test':    return `ensayo de ${circuit}`;
      case 'learn':   return `conclusiones de ${circuit}`;
      default:        return `actualización de ${circuit}`;
    }
  }

  function buildTrailers(phase, context = {}, extra = {}) {
    const lines = [];
    const push = (key, value) => {
      const text = Array.isArray(value) ? value.join(', ') : String(value ?? '').trim();
      if (text) lines.push(`${key}: ${text}`);
    };

    push(TRAILER_KEYS.phase, phase);
    push(TRAILER_KEYS.circuit, context.circuit);
    push(TRAILER_KEYS.project, context.project);
    push(TRAILER_KEYS.bench, context.bench);
    push(TRAILER_KEYS.repro, context.repro);
    push(TRAILER_KEYS.screen, context.screen);
    push(TRAILER_KEYS.synthPartition, context.synthPartition);
    push(TRAILER_KEYS.plateAudit, context.plateAudit);
    push(TRAILER_KEYS.fragScreen, context.fragScreen);
    push(TRAILER_KEYS.evoBudget, context.evoBudget);
    push(TRAILER_KEYS.coverage, context.coverage);
    push(TRAILER_KEYS.organism, context.organism);
    if (Number.isFinite(Number(context.biosafety))) {
      push(TRAILER_KEYS.biosafety, `BSL-${Number(context.biosafety)}`);
    }
    push(TRAILER_KEYS.parts, context.parts);
    push(TRAILER_KEYS.mapNode, context.mapNode);
    push(TRAILER_KEYS.provider, extra.provider);
    push(TRAILER_KEYS.order, extra.order);
    push(TRAILER_KEYS.metrics, extra.metrics);

    return lines;
  }

  /**
   * Build a full DBTL commit message: conventional subject + audit trailers.
   */
  function buildCommitMessage(input = {}) {
    const phaseId = isPhase(input.phase) ? String(input.phase).toLowerCase() : 'design';
    const phase = PHASES[phaseId];
    const context = input.context || {};
    const note = String(input.note || '').trim();

    const headline = note || defaultHeadline(phaseId, context);
    const subject = composeSubject(phase.commitPrefix, {
      headline,
      metrics: input.metrics,
      parts: context.parts,
      biosafety: context.biosafety,
    });
    const trailers = buildTrailers(phaseId, context, {
      provider: input.provider,
      order: input.order,
      metrics: input.metrics,
    });

    const bodyLines = [];
    if (input.detail) bodyLines.push(String(input.detail).trim(), '');
    if (context.mapNodeTitle) bodyLines.push(`Nodo Mapa Vivo: ${context.mapNodeTitle}`, '');
    if (context.fileName) bodyLines.push(`Archivo: ${context.fileName}`, '');

    const body = [...bodyLines, ...trailers].join('\n').replace(/\n{3,}/g, '\n\n').trim();

    return {
      phase: phaseId,
      subject,
      body,
      full: body ? `${subject}\n\n${body}` : subject,
      trailers,
    };
  }

  /**
   * Read DBTL metadata back out of a commit/tag message (audit trail).
   */
  function parseDbtlTrailers(text) {
    const out = {};
    const lines = String(text || '').split(/\r?\n/);
    const lookup = new Map(Object.entries(TRAILER_KEYS).map(([field, key]) => [key.toLowerCase(), field]));

    for (const line of lines) {
      const match = line.match(/^\s*(DBTL-[A-Za-z-]+)\s*:\s*(.+?)\s*$/);
      if (!match) continue;
      const field = lookup.get(match[1].toLowerCase());
      if (!field) continue;
      const value = match[2].trim();
      if (field === 'parts') {
        out.parts = value.split(',').map((p) => p.trim()).filter(Boolean);
      } else if (field === 'biosafety') {
        const num = value.match(/([1-4])/);
        out.biosafety = num ? Number(num[1]) : value;
      } else {
        out[field] = value;
      }
    }
    return out;
  }

  /** Detect the phase declared by a commit subject or its trailers. */
  function phaseFromCommit(commit) {
    if (!commit) return null;
    const trailers = parseDbtlTrailers(commit.body || '');
    if (isPhase(trailers.phase)) return String(trailers.phase).toLowerCase();
    const subject = String(commit.subject || '');
    const match = subject.match(/^\s*(design|build|test|learn)\b/i);
    if (match) return match[1].toLowerCase();
    return null;
  }

  function phaseFromTagName(name) {
    const tagName = String(name || '');
    for (const entry of TAG_PREFIX_PHASE) {
      if (tagName.toLowerCase().startsWith(entry.prefix)) return entry.phase;
    }
    return null;
  }

  /** Which DBTL phase produced this tag (audit semantics, not inference). */
  function artifactPhaseFromTagName(name) {
    const tagName = String(name || '').toLowerCase();
    for (const entry of TAG_PREFIX_ARTIFACT_PHASE) {
      if (tagName.startsWith(entry.prefix)) return entry.phase;
    }
    return null;
  }

  function phaseFromBranchName(name) {
    const branch = String(name || '').toLowerCase();
    for (const entry of BRANCH_PREFIX_PHASE) {
      if (branch.startsWith(entry.prefix)) return entry.phase;
    }
    return null;
  }

  function isDbtlTag(name) {
    return phaseFromTagName(name) !== null;
  }

  // ══════════════════════════════════════════════════════════════════════
  // §5 — Phase inference from Git state
  // ══════════════════════════════════════════════════════════════════════

  function timestampOf(value) {
    if (value == null) return null;
    const num = Number(value);
    if (Number.isFinite(num) && num > 0) return num < 1e12 ? num * 1000 : num;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  }

  function latestDbtlTag(tags = []) {
    const candidates = (Array.isArray(tags) ? tags : [])
      .filter((tag) => tag && isDbtlTag(tag.name))
      .map((tag) => ({ tag, at: timestampOf(tag.timestamp) }));
    if (!candidates.length) return null;

    const dated = candidates.filter((c) => c.at != null);
    if (dated.length) {
      dated.sort((a, b) => b.at - a.at);
      return dated[0];
    }
    return candidates[candidates.length - 1];
  }

  /**
   * Infer the current DBTL phase from real Git state.
   * Signal precedence: most recent of (commit, tag) → branch namespace → design.
   */
  function inferDbtlPhase(gitState = {}) {
    const { branch = '', tags = [], commits = [] } = gitState;

    const latestCommit = Array.isArray(commits) ? commits[0] : null;
    const commitPhase = phaseFromCommit(latestCommit);
    const commitAt = latestCommit ? timestampOf(latestCommit.timestamp) : null;

    const tagEntry = latestDbtlTag(tags);
    const tagPhase = tagEntry ? phaseFromTagName(tagEntry.tag.name) : null;
    const tagAt = tagEntry ? tagEntry.at : null;

    const candidates = [];
    if (commitPhase) {
      candidates.push({ phase: commitPhase, source: 'commit', at: commitAt, ref: latestCommit?.shortHash || '' });
    }
    if (tagPhase) {
      candidates.push({ phase: tagPhase, source: 'tag', at: tagAt, ref: tagEntry.tag.name });
    }

    if (candidates.length === 2) {
      const [first, second] = candidates;
      if (first.at != null && second.at != null) {
        // Tag wins ties: tagging happens after the commit it points at.
        const winner = second.at >= first.at ? second : first;
        return finalize(winner);
      }
      return finalize(second.at != null ? second : first);
    }

    if (candidates.length === 1) return finalize(candidates[0]);

    const branchPhase = phaseFromBranchName(branch);
    if (branchPhase) {
      return finalize({ phase: branchPhase, source: 'branch', at: null, ref: branch });
    }

    return finalize({ phase: 'design', source: 'default', at: null, ref: branch || 'HEAD' });

    function finalize(winner) {
      return {
        phase: winner.phase,
        source: winner.source,
        ref: winner.ref || '',
        at: winner.at ?? null,
        nextPhase: nextPhase(winner.phase),
        reason: describeSource(winner),
      };
    }
  }

  function describeSource(winner) {
    switch (winner.source) {
      case 'commit': return `Último commit declara fase ${winner.phase}`;
      case 'tag':    return `Tag ${winner.ref} sitúa el proyecto en ${winner.phase}`;
      case 'branch': return `Rama ${winner.ref} sugiere fase ${winner.phase}`;
      default:       return 'Sin señales DBTL en el historial: se asume Design';
    }
  }

  /** Latest tag per DBTL namespace — used for the refs strip and the manifest. */
  function collectPhaseRefs(tags = []) {
    const refs = { synthesis: null, validated: null, design: null };
    const buckets = { synthesis: [], validated: [], design: [] };

    for (const tag of Array.isArray(tags) ? tags : []) {
      const name = String(tag?.name || '').toLowerCase();
      if (name.startsWith('synthesis/') || name.startsWith('syn/')) buckets.synthesis.push(tag);
      else if (name.startsWith('validated/')) buckets.validated.push(tag);
      else if (name.startsWith('design/')) buckets.design.push(tag);
    }

    for (const key of Object.keys(buckets)) {
      const list = buckets[key];
      if (!list.length) continue;
      const dated = list.filter((t) => timestampOf(t.timestamp) != null);
      if (dated.length) {
        dated.sort((a, b) => timestampOf(b.timestamp) - timestampOf(a.timestamp));
        refs[key] = dated[0].name;
      } else {
        refs[key] = list[list.length - 1].name;
      }
    }
    return refs;
  }

  // ══════════════════════════════════════════════════════════════════════
  // §6 — Contextual suggestions (opt-in guidance, never enforced)
  // ══════════════════════════════════════════════════════════════════════

  const MAIN_BRANCHES = new Set(['main', 'master', 'trunk', 'develop']);

  function isMainBranch(branch) {
    return MAIN_BRANCHES.has(String(branch || '').toLowerCase());
  }

  /**
   * Decide what the next natural Git action is for the current DBTL phase.
   * Returns a suggestion descriptor consumed by the UI layer.
   */
  function buildPhaseSuggestion(input = {}) {
    const {
      phase = 'design',
      branch = '',
      dirtyCount = 0,
      bioDirtyCount = 0,
      context = {},
      refs = {},
      mapNodeTitle = '',
      ahead = 0,
    } = input;

    const phaseId = isPhase(phase) ? String(phase).toLowerCase() : 'design';
    const meta = PHASES[phaseId];
    const onMain = isMainBranch(branch);
    const title = mapNodeTitle || context.mapNodeTitle || context.circuit || context.project || '';

    // Design: get onto an experiment branch first, then commit the design.
    if (phaseId === 'design') {
      if (onMain) {
        return suggestion({
          kind: 'branch',
          severity: 'action',
          title: 'Abre una rama experimental para esta hipótesis',
          detail: `Estás en "${branch || 'HEAD'}". Aísla el diseño en ${buildBranchName(title)} para no mezclar iteraciones.`,
          actionLabel: '⑂ Crear rama experimental',
          suggestedRef: buildBranchName(title),
        });
      }
      if (dirtyCount > 0) {
        return suggestion({
          kind: 'commit',
          severity: 'action',
          title: 'Registra el diseño con un commit DBTL',
          detail: `${dirtyCount} archivo(s) sin confirmar${bioDirtyCount ? ` · ${bioDirtyCount} BioScript` : ''}. El commit incluirá partes, organismo y bioseguridad.`,
          actionLabel: '📐 Plantilla de commit Design',
        });
      }
      return suggestion({
        kind: 'tag-synthesis',
        severity: 'info',
        title: 'Diseño limpio: listo para pasar a Build',
        detail: 'Cuando el circuito esté cerrado, marca la versión que se envía a síntesis.',
        actionLabel: '🧪 Marcar versión para síntesis',
        suggestedRef: buildSynthesisTagName({ version: '1.0' }),
      });
    }

    // Build: freeze what goes to the synthesis provider.
    if (phaseId === 'build') {
      if (dirtyCount > 0) {
        return suggestion({
          kind: 'commit',
          severity: 'action',
          title: 'Confirma los cambios antes de congelar la síntesis',
          detail: `${dirtyCount} archivo(s) pendientes. Un tag de síntesis sobre un árbol sucio no es trazable.`,
          actionLabel: '🧪 Plantilla de commit Build',
        });
      }
      return suggestion({
        kind: 'tag-synthesis',
        severity: 'action',
        title: '¿Marcar esta versión para síntesis?',
        detail: 'El tag enlaza el .bio, project.synbio, proveedor y fecha del pedido.',
        actionLabel: '🏷️ Crear tag de síntesis',
        suggestedRef: buildSynthesisTagName({ version: '1.0' }),
      });
    }

    // Test: capture assay + simulation results against the synthesized version.
    if (phaseId === 'test') {
      return suggestion({
        kind: 'commit',
        severity: dirtyCount > 0 ? 'action' : 'info',
        title: 'Registra los resultados del ensayo',
        detail: refs.synthesis
          ? `Versión en ensayo: ${refs.synthesis}. Añade métricas SSA, crecimiento y placa al historial.`
          : 'Añade métricas SSA, crecimiento y placa al historial para cerrar la trazabilidad.',
        actionLabel: '🔬 Plantilla de commit Test',
      });
    }

    // Learn: close the loop and seed the next iteration.
    if (dirtyCount > 0) {
      return suggestion({
        kind: 'commit',
        severity: 'action',
        title: 'Confirma las conclusiones antes de validar',
        detail: `${dirtyCount} archivo(s) pendientes de commit en la fase Learn.`,
        actionLabel: '🧠 Plantilla de commit Learn',
      });
    }
    if (!refs.validated) {
      return suggestion({
        kind: 'tag-validated',
        severity: 'action',
        title: 'Valida la hipótesis con un tag',
        detail: 'El tag validated/ deja constancia de que el constructo pasó el ensayo.',
        actionLabel: '✅ Crear tag validated/',
        suggestedRef: buildValidatedTagName({ version: '1.0' }),
      });
    }
    return suggestion({
      kind: 'iterate',
      severity: 'info',
      title: 'Ciclo cerrado: abre la siguiente iteración',
      detail: `${refs.validated} ya está validado${!onMain && ahead > 0 ? ` · ${ahead} commit(s) sin integrar en main` : ''}. Deriva una rama nueva desde ese tag.`,
      actionLabel: '🔁 Nueva iteración desde validated/',
      suggestedRef: buildIterationBranchName(title, { iteration: 2 }),
    });

    function suggestion(payload) {
      return {
        phase: phaseId,
        phaseLabel: meta.label,
        phaseIcon: meta.icon,
        nextPhase: nextPhase(phaseId),
        suggestedRef: '',
        ...payload,
      };
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  // §7 — Manifest metadata (project.synbio → dbtl block)
  // ══════════════════════════════════════════════════════════════════════

  const MAX_HISTORY = 40;

  /**
   * Build the `dbtl` patch written into project.synbio. Keeps a bounded,
   * append-only history so the manifest doubles as an audit ledger.
   */
  function buildManifestPatch(input = {}) {
    const {
      phase = 'design',
      branch = '',
      refs = {},
      previous = null,
      event = null,
      at = new Date().toISOString(),
    } = input;

    const phaseId = isPhase(phase) ? String(phase).toLowerCase() : 'design';
    const priorHistory = Array.isArray(previous?.history) ? previous.history : [];

    const history = event
      ? [...priorHistory, {
          phase: phaseId,
          action: event.action || 'sync',
          ref: event.ref || '',
          note: event.note || '',
          at,
        }].slice(-MAX_HISTORY)
      : priorHistory.slice(-MAX_HISTORY);

    return {
      dbtl: {
        phase: phaseId,
        updated: at,
        branch: String(branch || ''),
        last_synthesis_tag: refs.synthesis || previous?.last_synthesis_tag || null,
        last_validated_tag: refs.validated || previous?.last_validated_tag || null,
        last_design_tag: refs.design || previous?.last_design_tag || null,
        bench_manifest: input.bench || previous?.bench_manifest || null,
        repro_lock: input.repro || previous?.repro_lock || null,
        screen_plan: input.screen || previous?.screen_plan || null,
        synth_partition: input.synthPartition || previous?.synth_partition || null,
        plate_audit: input.plateAudit || previous?.plate_audit || null,
        frag_screen: input.fragScreen || previous?.frag_screen || null,
        evo_budget: input.evoBudget || previous?.evo_budget || null,
        history,
      },
    };
  }

  /** True when the manifest already reflects this state (avoids noisy writes). */
  function manifestNeedsUpdate(existing, patch) {
    const current = existing || {};
    const next = patch?.dbtl || {};
    if (String(current.phase || '') !== String(next.phase || '')) return true;
    if (String(current.branch || '') !== String(next.branch || '')) return true;
    if ((current.last_synthesis_tag || null) !== (next.last_synthesis_tag || null)) return true;
    if ((current.last_validated_tag || null) !== (next.last_validated_tag || null)) return true;
    if ((current.last_design_tag || null) !== (next.last_design_tag || null)) return true;
    if ((current.bench_manifest || null) !== (next.bench_manifest || null)) return true;
    if ((current.repro_lock || null) !== (next.repro_lock || null)) return true;
    if ((current.screen_plan || null) !== (next.screen_plan || null)) return true;
    if ((current.synth_partition || null) !== (next.synth_partition || null)) return true;
    if ((current.plate_audit || null) !== (next.plate_audit || null)) return true;
    if ((current.frag_screen || null) !== (next.frag_screen || null)) return true;
    if ((current.evo_budget || null) !== (next.evo_budget || null)) return true;
    const currentHistory = Array.isArray(current.history) ? current.history.length : 0;
    const nextHistory = Array.isArray(next.history) ? next.history.length : 0;
    return currentHistory !== nextHistory;
  }

  // ══════════════════════════════════════════════════════════════════════
  // §8 — Traceability report (design → order → plate → result)
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Reconstruct the DBTL chain of custody from commit + tag history.
   */
  function buildTraceability(gitState = {}) {
    const { commits = [], tags = [] } = gitState;
    const entries = [];

    for (const commit of Array.isArray(commits) ? commits : []) {
      const phase = phaseFromCommit(commit);
      if (!phase) continue;
      const trailers = parseDbtlTrailers(commit.body || '');
      entries.push({
        kind: 'commit',
        phase,
        ref: commit.shortHash || commit.hash || '',
        subject: commit.subject || '',
        at: timestampOf(commit.timestamp),
        author: commit.author || '',
        meta: trailers,
      });
    }

    for (const tag of Array.isArray(tags) ? tags : []) {
      const phase = artifactPhaseFromTagName(tag?.name);
      if (!phase) continue;
      entries.push({
        kind: 'tag',
        phase,
        ref: tag.name,
        subject: tag.subject || '',
        at: timestampOf(tag.timestamp),
        author: '',
        meta: parseDbtlTrailers(tag.subject || ''),
      });
    }

    entries.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));

    const counts = PHASE_ORDER.reduce((acc, id) => ({ ...acc, [id]: 0 }), {});
    entries.forEach((entry) => { counts[entry.phase] = (counts[entry.phase] || 0) + 1; });

    return {
      entries,
      counts,
      cycles: Math.min(...PHASE_ORDER.map((id) => counts[id] || 0)),
      complete: PHASE_ORDER.every((id) => (counts[id] || 0) > 0),
    };
  }

  // ══════════════════════════════════════════════════════════════════════
  // §9 — Exports
  // ══════════════════════════════════════════════════════════════════════

  const api = {
    // Model
    PHASES,
    PHASE_ORDER,
    TRAILER_KEYS,
    MAP_NODE_PHASE,
    WORKSPACE_MODE_PHASE,
    getPhase,
    isPhase,
    nextPhase,
    describeCycle,
    phaseFromWorkspaceMode,
    phaseFromMapNodeType,
    // Naming
    slugify,
    formatDate,
    formatMonth,
    normalizeVersion,
    buildBranchName,
    buildSynthesisTagName,
    buildValidatedTagName,
    buildIterationBranchName,
    isDbtlTag,
    isMainBranch,
    // Context + messages
    extractBioContext,
    buildCommitMessage,
    parseDbtlTrailers,
    buildTrailers,
    // Inference
    inferDbtlPhase,
    phaseFromCommit,
    phaseFromTagName,
    artifactPhaseFromTagName,
    phaseFromBranchName,
    collectPhaseRefs,
    // Guidance
    buildPhaseSuggestion,
    // Manifest + audit
    buildManifestPatch,
    manifestNeedsUpdate,
    buildTraceability,
  };

  global.SynBioDBTLCore = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
