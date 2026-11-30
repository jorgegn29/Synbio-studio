/* ============================================================================
   SynBio Studio â€” DBTL â†” Git Engine (UI + orchestration)
   ============================================================================
   Semantic layer that turns the Design â†’ Build â†’ Test â†’ Learn cycle into
   versioned Git artifacts. Sits on top of:
     â€¢ SynBioDBTLCore     â€” pure phase model, templates, inference
     â€¢ SynBioGitEngine    â€” real git operations (branch, tag, commit)
     â€¢ SynBioProject      â€” project.synbio manifest (dbtl block)
     â€¢ ProgramMapWorkbenchâ€” Mapa Vivo authority (hypothesis â†’ branch)

   Design principles:
     â€¢ Opt-in: every action is an explicit click. Nothing is auto-committed.
     â€¢ Additive: renders inside the existing SCM panel, never replaces it.
     â€¢ Degrades silently when git / project / map are unavailable.
   ============================================================================ */
window.SynBioDBTL = (function initDbtlGitEngine() {
  'use strict';

  const Core = window.SynBioDBTLCore;

  // â”€â”€ State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  let _phase = 'design';
  let _phaseSource = 'default';
  let _phaseReason = '';
  let _refs = { synthesis: null, validated: null, design: null };
  let _suggestion = null;
  let _context = {};
  let _pendingCommitMessage = '';
  let _lastSyncAt = null;
  let _hint = null;              // transient contextual hint (Fase B)
  let _hintTimer = null;
  let _manifestSyncedKey = '';

  const BIO_EXT_RE = /\.(bio|synbio|dna|fasta|fa|gb|gbk|sbol)$/i;

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§1 â€” Bridges (all defensive)
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  /** Phase descriptor with a guaranteed fallback (never throws in the UI). */
  function phaseMeta(id = _phase) {
    return Core.getPhase(id) || Core.PHASES.design;
  }

  /** Immutable snapshot of the DBTL layer (also the public getState). */
  function getState() {
    return {
      phase: _phase,
      phaseSource: _phaseSource,
      phaseReason: _phaseReason,
      nextPhase: Core.nextPhase(_phase),
      refs: { ..._refs },
      suggestion: _suggestion ? { ..._suggestion } : null,
      hint: _hint ? { ..._hint } : null,
      context: { ..._context },
      pendingCommitMessage: _pendingCommitMessage,
      lastSyncAt: _lastSyncAt,
      cycle: Core.describeCycle(_phase),
    };
  }

  function git() {
    const engine = window.SynBioGitEngine || null;
    // When version control is switched off there is no cycle to track.
    if (engine && engine.isEnabled && engine.isEnabled() === false) return null;
    return engine;
  }

  function project() {
    return window.SynBioProject || null;
  }

  function programMap() {
    return window.ProgramMapWorkbench || null;
  }

  function log(message, level = 'info') {
    try {
      if (typeof window._synbioLog === 'function') return window._synbioLog(message, level);
      if (typeof window.log === 'function') return window.log(message, level);
    } catch (_) { /* noop */ }
    return undefined;
  }

  function toast(message, variant = 'info', timeout = 5200) {
    try {
      if (typeof window._synbioAPI?.showToast === 'function') {
        return window._synbioAPI.showToast(message, variant, timeout);
      }
    } catch (_) { /* noop */ }
    return undefined;
  }

  // Context extraction runs on every SCM refresh, so cap how much of the
  // buffer is parsed. Circuit/organism/biosafety declarations and part IDs
  // live at the top of a BioScript; the tail is bulk sequence data.
  const CONTEXT_PARSE_LIMIT = 200_000;

  function getEditorSource() {
    try {
      const state = window._synbioState;
      const value = state?.editor?.getModel?.()?.getValue?.();
      if (typeof value !== 'string') return '';
      return value.length > CONTEXT_PARSE_LIMIT ? value.slice(0, CONTEXT_PARSE_LIMIT) : value;
    } catch (_) {
      return '';
    }
  }

  function getActiveFileName() {
    try {
      return window._synbioState?.activeFile?.name || '';
    } catch (_) {
      return '';
    }
  }

  function getActiveMapNode() {
    try {
      const state = programMap()?.getState?.();
      if (!state) return null;
      const nodes = Array.isArray(state.nodes) ? state.nodes : [];
      return nodes.find((node) => node.id === state.activeId)
        || nodes.find((node) => node.id === state.selectedId)
        || null;
    } catch (_) {
      return null;
    }
  }

  function getGitState() {
    const engine = git();
    if (!engine || !engine.isRepo) return null;
    return {
      branch: engine.branch || '',
      tags: Array.isArray(engine.tags) ? engine.tags : [],
      commits: Array.isArray(engine.logEntries) ? engine.logEntries : [],
      files: Array.isArray(engine.files) ? engine.files : [],
      ahead: Number(engine.ahead) || 0,
      behind: Number(engine.behind) || 0,
    };
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§2 â€” Sync: read git + project + map, infer phase, refresh UI
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  function buildContext() {
    const mapNode = getActiveMapNode();
    return Core.extractBioContext({
      source: getEditorSource(),
      manifest: project()?.manifest || null,
      fileName: getActiveFileName(),
      mapNode,
    });
  }

  /**
   * Recompute DBTL state from the current workspace. Safe to call often.
   * @param {object} options
   * @param {boolean} options.announce  Log a one-line phase summary.
   * @param {boolean} options.persist   Write the dbtl block into project.synbio.
   */
  function sync(options = {}) {
    const { announce = false, persist = false } = options;
    const gitState = getGitState();

    _context = buildContext();

    if (!gitState) {
      _phase = 'design';
      _phaseSource = 'default';
      _phaseReason = 'Sin repositorio Git activo: el ciclo DBTL funciona en modo local.';
      _refs = { synthesis: null, validated: null, design: null };
      _suggestion = null;
      _lastSyncAt = Date.now();
      renderStatusBadge();
      return getState();
    }

    const inferred = Core.inferDbtlPhase(gitState);
    _phase = inferred.phase;
    _phaseSource = inferred.source;
    _phaseReason = inferred.reason;
    _refs = Core.collectPhaseRefs(gitState.tags);

    const dirty = gitState.files.filter((file) => file && file.status !== 'ignored');
    const bioDirty = dirty.filter((file) => BIO_EXT_RE.test(String(file.path || '')));

    _suggestion = Core.buildPhaseSuggestion({
      phase: _phase,
      branch: gitState.branch,
      dirtyCount: dirty.length,
      bioDirtyCount: bioDirty.length,
      context: _context,
      refs: _refs,
      mapNodeTitle: _context.mapNodeTitle,
      ahead: gitState.ahead,
    });

    _lastSyncAt = Date.now();
    renderStatusBadge();

    if (announce) announcePhase(gitState);
    if (persist) persistManifest({ action: 'sync' });

    return getState();
  }

  function announcePhase(gitState) {
    const meta = phaseMeta(_phase);
    const bits = [`Fase DBTL: ${meta.icon} ${meta.label}`];
    if (gitState?.branch) bits.push(`rama ${gitState.branch}`);
    if (_refs.synthesis) bits.push(`sÃ­ntesis ${_refs.synthesis}`);
    if (_refs.validated) bits.push(`validado ${_refs.validated}`);
    if (gitState?.ahead > 0 && !Core.isMainBranch(gitState.branch)) {
      bits.push(`${gitState.ahead} commit(s) sin integrar`);
    }
    log(`ðŸ§¬ ${bits.join(' Â· ')}`, 'info');
    if (_phaseReason) log(`   â†³ ${_phaseReason}`, 'dim');
  }

  /** Called by app.js right after a workspace folder finishes loading. */
  async function syncFromWorkspace(options = {}) {
    try {
      // Do not call git.refresh() here: that scan blocked Explorer/welcome.
      return sync({ announce: true, persist: options.persist === true });
    } catch (err) {
      log(`⚠ DBTL: no se pudo sincronizar con Git (${err.message})`, 'warning');
      return getState();
    }
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§3 â€” Manifest persistence (project.synbio â†’ dbtl block)
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  async function persistManifest(event = null) {
    const engine = project();
    if (!engine?.manifest || !engine.rootDir) return false;

    try {
      const previous = engine.manifest.dbtl || null;
      const patch = Core.buildManifestPatch({
        phase: _phase,
        branch: git()?.branch || '',
        refs: _refs,
        previous,
        event,
      });

      const key = JSON.stringify([patch.dbtl.phase, patch.dbtl.branch, patch.dbtl.last_synthesis_tag, patch.dbtl.last_validated_tag, patch.dbtl.history.length]);
      if (!event && key === _manifestSyncedKey) return false;
      if (!event && !Core.manifestNeedsUpdate(previous, patch)) return false;

      engine.updateManifest(patch);
      if (typeof engine.saveProject === 'function') {
        await engine.saveProject();
      }
      _manifestSyncedKey = key;
      return true;
    } catch (err) {
      log(`âš  DBTL: no se pudo actualizar project.synbio (${err.message})`, 'warning');
      return false;
    }
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§4 â€” Contextual hints (Fase B â€” guidance, never enforcement)
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  function setHint(hint) {
    _hint = hint ? { ...hint, at: Date.now() } : null;
    if (_hintTimer) clearTimeout(_hintTimer);
    if (_hint) {
      _hintTimer = setTimeout(() => { _hint = null; repaintPanel(); }, 90_000);
    }
    repaintPanel();
  }

  /** Explorer DBTL mode changed (design / build / analysis). */
  function onWorkspaceModeChanged(mode, options = {}) {
    const phase = Core.phaseFromWorkspaceMode(mode);
    if (!phase) return null;

    sync();
    const meta = phaseMeta(phase);
    const gitState = getGitState();

    if (!gitState) {
      setHint({
        phase,
        title: `${meta.icon} Modo ${meta.label} activo`,
        detail: 'Abre una carpeta con repositorio Git para versionar este ciclo DBTL.',
        actionKind: null,
      });
      return _hint;
    }

    const hinted = Core.buildPhaseSuggestion({
      phase,
      branch: gitState.branch,
      dirtyCount: gitState.files.length,
      bioDirtyCount: gitState.files.filter((f) => BIO_EXT_RE.test(String(f.path || ''))).length,
      context: _context,
      refs: _refs,
      mapNodeTitle: _context.mapNodeTitle,
      ahead: gitState.ahead,
    });

    setHint({
      phase,
      title: `${meta.icon} Modo ${meta.label}: ${hinted.title}`,
      detail: hinted.detail,
      actionKind: hinted.kind,
      actionLabel: hinted.actionLabel,
      suggestedRef: hinted.suggestedRef,
    });

    if (options.silent !== true) {
      log(`ðŸ§¬ DBTL ${meta.label}: ${hinted.title}`, 'info');
    }
    return _hint;
  }

  /** Mapa Vivo promoted a node to active authority. */
  function onMapNodePromoted(node) {
    if (!node) return null;
    const phase = Core.phaseFromMapNodeType(node.type) || 'design';
    const meta = phaseMeta(phase);
    sync();

    const gitState = getGitState();
    const suggestedRef = phase === 'design'
      ? Core.buildBranchName(node.title)
      : phase === 'build'
        ? Core.buildSynthesisTagName({ version: '1.0' })
        : '';

    const alreadyOnBranch = gitState
      && suggestedRef
      && String(gitState.branch || '').toLowerCase() === suggestedRef.toLowerCase();

    if (!gitState || alreadyOnBranch) {
      setHint({
        phase,
        title: `${meta.icon} ${node.title}`,
        detail: alreadyOnBranch
          ? `Ya estÃ¡s en la rama ${suggestedRef}: el nodo activo y Git estÃ¡n alineados.`
          : 'Abre una carpeta con Git para versionar esta hipÃ³tesis.',
        actionKind: null,
      });
      return _hint;
    }

    setHint({
      phase,
      title: `${meta.icon} Nodo activo: ${node.title}`,
      detail: phase === 'design'
        ? `Â¿Crear la rama experimental ${suggestedRef} para esta hipÃ³tesis?`
        : `Fase ${meta.label} sugerida por el nodo del Mapa Vivo.`,
      actionKind: phase === 'design' ? 'branch' : (phase === 'build' ? 'tag-synthesis' : 'commit'),
      actionLabel: phase === 'design' ? 'â‘‚ Crear rama experimental' : null,
      suggestedRef,
    });
    return _hint;
  }

  /** Mapa Vivo derived a new variant branch. */
  function onMapNodeBranched(node) {
    if (!node) return null;
    sync();
    const suggestedRef = Core.buildBranchName(node.title, { type: 'experiment' });
    setHint({
      phase: 'design',
      title: `â‘‚ Rama conceptual creada: ${node.title}`,
      detail: `Puedes reflejarla en Git como ${suggestedRef} para versionar la variante por separado.`,
      actionKind: 'branch',
      actionLabel: 'â‘‚ Reflejar en Git',
      suggestedRef,
    });
    return _hint;
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§5 â€” Actions (each one is an explicit user click)
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  /** Run a git ref-creation call, normalizing failures into a result object. */
  async function createRef(operation) {
    try {
      const result = await operation();
      return result || { success: false, error: 'Sin respuesta del motor Git' };
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  }

  function requireRepo() {
    const engine = git();
    if (!engine || !engine.isRepo) {
      log('âš  DBTL: no hay repositorio Git activo en esta carpeta.', 'warning');
      toast('DBTL â†” Git necesita un repositorio Git en la carpeta abierta.', 'warning');
      return null;
    }
    return engine;
  }

  async function runAction(kind, payload = {}) {
    switch (kind) {
      case 'branch':         return openBranchDialog(payload);
      case 'iterate':        return openBranchDialog({ ...payload, iteration: true });
      case 'tag-synthesis':  return openSynthesisDialog(payload);
      case 'tag-validated':  return openValidatedDialog(payload);
      case 'commit':         return applyCommitTemplate(payload);
      case 'refresh':        return syncFromWorkspace();
      case 'trace':          return openTraceabilityDialog();
      default:
        log(`âš  DBTL: acciÃ³n desconocida "${kind}"`, 'warning');
        return null;
    }
  }

  /** Fill the SCM commit box with a phase template (user still presses Commit). */
  function applyCommitTemplate(payload = {}) {
    const phase = Core.isPhase(payload.phase) ? payload.phase : _phase;
    _context = buildContext();

    const message = Core.buildCommitMessage({
      phase,
      context: _context,
      note: payload.note || '',
      metrics: payload.metrics || '',
      detail: payload.detail || '',
    });

    _pendingCommitMessage = message.full;
    const box = document.getElementById('scm-commit-message');
    if (box) {
      box.value = message.full;
      box.focus();
      try { box.setSelectionRange(0, message.subject.length); } catch (_) { /* noop */ }
    }
    log(`ðŸ§¬ Plantilla DBTL ${phase} lista: ${message.subject}`, 'success');
    toast('Plantilla de commit DBTL preparada. RevÃ­sala y pulsa Commit.', 'info', 4200);
    repaintPanel();
    return message;
  }

  async function commitWithTemplate(payload = {}) {
    const engine = requireRepo();
    if (!engine) return null;

    const message = payload.message || _pendingCommitMessage
      || Core.buildCommitMessage({ phase: _phase, context: buildContext() }).full;

    const result = await engine.commit(message);
    if (result?.success) {
      _pendingCommitMessage = '';
      await syncFromWorkspace();
      await persistManifest({ action: 'commit', ref: _phase, note: message.split('\n')[0] });
    }
    return result;
  }

  // â”€â”€ Dialogs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  function openBranchDialog(payload = {}) {
    const engine = requireRepo();
    if (!engine) return null;

    _context = buildContext();
    const node = getActiveMapNode();
    const title = payload.title || node?.title || _context.circuit || _context.project || '';
    const iteration = payload.iteration === true;
    const suggested = payload.suggestedRef
      || (iteration
        ? Core.buildIterationBranchName(title, { iteration: 2 })
        : Core.buildBranchName(title));

    const startPoints = [];
    if (iteration && _refs.validated) startPoints.push(_refs.validated);
    if (_refs.synthesis) startPoints.push(_refs.synthesis);

    const modal = buildModal(iteration ? 'Nueva iteraciÃ³n DBTL' : 'Rama experimental (Design)', `
      <p class="dbtl-dlg-lead">${escapeHtml(iteration
        ? 'Deriva la siguiente iteraciÃ³n desde un tag validado para arrancar con base limpia.'
        : 'AÃ­sla esta hipÃ³tesis en su propia rama para no mezclar iteraciones.')}</p>
      <label class="dbtl-dlg-field">
        <span>Nombre de rama</span>
        <input type="text" id="dbtlBranchName" value="${escapeHtml(suggested)}" spellcheck="false" />
      </label>
      <label class="dbtl-dlg-field">
        <span>HipÃ³tesis / objetivo (va al historial)</span>
        <input type="text" id="dbtlBranchNote" value="${escapeHtml(node?.title || '')}" placeholder="ej: GFP bajo arabinosa supera pLac en burden" />
      </label>
      <label class="dbtl-dlg-field">
        <span>Punto de partida</span>
        <select id="dbtlBranchFrom">
          <option value="">HEAD actual (${escapeHtml(engine.branch || 'HEAD')})</option>
          ${startPoints.map((ref) => `<option value="${escapeHtml(ref)}">${escapeHtml(ref)}</option>`).join('')}
        </select>
      </label>
      ${renderContextSummary()}
    `, 'Crear rama');

    modal.confirm.onclick = async () => {
      const name = String(modal.root.querySelector('#dbtlBranchName').value || '').trim();
      const note = String(modal.root.querySelector('#dbtlBranchNote').value || '').trim();
      const from = String(modal.root.querySelector('#dbtlBranchFrom').value || '').trim() || null;
      if (!name) { log('âš  DBTL: escribe un nombre de rama', 'warning'); return; }

      modal.busy(true);
      const result = await createRef(() => engine.createBranch(name, from));
      modal.busy(false);

      if (!result?.success) {
        log(`âŒ DBTL: error creando rama (${result?.error || 'sin bridge Git'})`, 'error');
        return;
      }

      modal.close();
      log(`ðŸ§¬ DBTL Design â†’ rama ${name} creada${from ? ` desde ${from}` : ''}`, 'success');
      toast(`Rama experimental ${name} activa.`, 'success');
      setHint(null);
      // Sync first so the manifest records the phase *after* the new ref.
      await syncFromWorkspace();
      await persistManifest({ action: 'branch', ref: name, note });
    };

    return modal;
  }

  function openSynthesisDialog(payload = {}) {
    const engine = requireRepo();
    if (!engine) return null;

    _context = buildContext();
    const providers = ['', 'Twist', 'IDT', 'GenScript', 'Eurofins', 'Thermo', 'Azenta'];
    const manifestProvider = project()?.manifest?.build_targets?.synthesis?.provider || '';

    const modal = buildModal('Tag de sÃ­ntesis (Build â†’ Test)', `
      <p class="dbtl-dlg-lead">El tag congela exactamente lo que se envÃ­a a sÃ­ntesis: circuito, manifest, proveedor y fecha.</p>
      <div class="dbtl-dlg-row">
        <label class="dbtl-dlg-field">
          <span>VersiÃ³n</span>
          <input type="text" id="dbtlTagVersion" value="${escapeHtml(payload.version || '1.0')}" spellcheck="false" />
        </label>
        <label class="dbtl-dlg-field">
          <span>NÂº de pedido (opcional)</span>
          <input type="text" id="dbtlTagOrder" placeholder="ej: 42" spellcheck="false" />
        </label>
      </div>
      <label class="dbtl-dlg-field">
        <span>Proveedor</span>
        <select id="dbtlTagProvider">
          ${providers.map((p) => `<option value="${escapeHtml(p)}"${p === manifestProvider ? ' selected' : ''}>${p ? escapeHtml(p) : 'â€” Sin proveedor â€”'}</option>`).join('')}
        </select>
      </label>
      <label class="dbtl-dlg-field">
        <span>Notas del pedido</span>
        <textarea id="dbtlTagNote" rows="2" placeholder="ej: gBlock 2.1 kb Â· codon-optimizado E. coli"></textarea>
      </label>
      <div class="dbtl-dlg-preview" id="dbtlTagPreview"></div>
      ${renderContextSummary()}
    `, 'Crear tag de sÃ­ntesis');

    const refresh = () => {
      const version = modal.root.querySelector('#dbtlTagVersion').value;
      const order = modal.root.querySelector('#dbtlTagOrder').value;
      const provider = modal.root.querySelector('#dbtlTagProvider').value;
      const name = Core.buildSynthesisTagName({ version, order, provider });
      modal.root.querySelector('#dbtlTagPreview').textContent = `ðŸ·ï¸ ${name}`;
      return name;
    };
    ['#dbtlTagVersion', '#dbtlTagOrder', '#dbtlTagProvider'].forEach((sel) => {
      modal.root.querySelector(sel).addEventListener('input', refresh);
      modal.root.querySelector(sel).addEventListener('change', refresh);
    });
    refresh();

    modal.confirm.onclick = async () => {
      const version = String(modal.root.querySelector('#dbtlTagVersion').value || '').trim();
      const order = String(modal.root.querySelector('#dbtlTagOrder').value || '').trim();
      const provider = String(modal.root.querySelector('#dbtlTagProvider').value || '').trim();
      const note = String(modal.root.querySelector('#dbtlTagNote').value || '').trim();
      const name = Core.buildSynthesisTagName({ version, order, provider });

      const message = Core.buildCommitMessage({
        phase: 'build',
        context: _context,
        note: note || `${_context.circuit || 'circuito'} enviado a sÃ­ntesis`,
        provider,
        order,
      });

      modal.busy(true);
      const result = await createRef(() => engine.createTag(name, message.full));
      modal.busy(false);

      if (!result?.success) {
        log(`âŒ DBTL: error creando tag de sÃ­ntesis (${result?.error || 'sin bridge Git'})`, 'error');
        return;
      }

      modal.close();
      log(`ðŸ§ª DBTL Build â†’ tag ${name}${provider ? ` Â· ${provider}` : ''}`, 'success');
      toast(`VersiÃ³n marcada para sÃ­ntesis: ${name}`, 'success', 6000);
      setHint(null);
      _refs = { ..._refs, synthesis: name };
      await syncFromWorkspace();
      await persistManifest({ action: 'synthesis-tag', ref: name, note: note || provider });
    };

    return modal;
  }

  function openValidatedDialog(payload = {}) {
    const engine = requireRepo();
    if (!engine) return null;

    _context = buildContext();

    const modal = buildModal('ValidaciÃ³n (Test â†’ Learn)', `
      <p class="dbtl-dlg-lead">Cierra el ciclo dejando constancia de si la hipÃ³tesis se sostiene.</p>
      <div class="dbtl-dlg-row">
        <label class="dbtl-dlg-field">
          <span>VersiÃ³n</span>
          <input type="text" id="dbtlValVersion" value="${escapeHtml(payload.version || '1.0')}" spellcheck="false" />
        </label>
        <label class="dbtl-dlg-field">
          <span>Resultado</span>
          <select id="dbtlValOutcome">
            <option value="validated">âœ… Validado</option>
            <option value="partial">ðŸŸ¡ Parcial</option>
            <option value="rejected">ðŸ”´ Descartado</option>
          </select>
        </label>
      </div>
      <label class="dbtl-dlg-field">
        <span>MÃ©tricas del ensayo</span>
        <input type="text" id="dbtlValMetrics" placeholder="ej: SSA Î¼=1200 Â±80 Â· growth OK Â· placa P3" spellcheck="false" />
      </label>
      <label class="dbtl-dlg-field">
        <span>Aprendizaje</span>
        <textarea id="dbtlValNote" rows="2" placeholder="ej: pBAD reduce burden 18% frente a pLac"></textarea>
      </label>
      <div class="dbtl-dlg-preview" id="dbtlValPreview"></div>
      ${_refs.synthesis ? `<div class="dbtl-dlg-ref">VersiÃ³n en ensayo: <strong>${escapeHtml(_refs.synthesis)}</strong></div>` : ''}
    `, 'Crear tag de validaciÃ³n');

    const refresh = () => {
      const version = modal.root.querySelector('#dbtlValVersion').value;
      const outcome = modal.root.querySelector('#dbtlValOutcome').value;
      const name = Core.buildValidatedTagName({ version, outcome });
      modal.root.querySelector('#dbtlValPreview').textContent = `ðŸ·ï¸ ${name}`;
      return name;
    };
    ['#dbtlValVersion', '#dbtlValOutcome'].forEach((sel) => {
      modal.root.querySelector(sel).addEventListener('input', refresh);
      modal.root.querySelector(sel).addEventListener('change', refresh);
    });
    refresh();

    modal.confirm.onclick = async () => {
      const version = String(modal.root.querySelector('#dbtlValVersion').value || '').trim();
      const outcome = String(modal.root.querySelector('#dbtlValOutcome').value || 'validated').trim();
      const metrics = String(modal.root.querySelector('#dbtlValMetrics').value || '').trim();
      const note = String(modal.root.querySelector('#dbtlValNote').value || '').trim();
      const name = Core.buildValidatedTagName({ version, outcome });

      const message = Core.buildCommitMessage({
        phase: 'learn',
        context: _context,
        note: note || `${_context.circuit || 'circuito'} ${outcome}`,
        metrics,
      });

      modal.busy(true);
      const result = await createRef(() => engine.createTag(name, message.full));
      modal.busy(false);

      if (!result?.success) {
        log(`âŒ DBTL: error creando tag de validaciÃ³n (${result?.error || 'sin bridge Git'})`, 'error');
        return;
      }

      modal.close();
      log(`ðŸ§  DBTL Learn â†’ tag ${name}${metrics ? ` Â· ${metrics}` : ''}`, 'success');
      toast(`Ciclo DBTL cerrado: ${name}`, 'success', 6000);
      setHint(null);
      _refs = { ..._refs, validated: name };
      await syncFromWorkspace();
      await persistManifest({ action: 'validated-tag', ref: name, note: note || metrics });
    };

    return modal;
  }

  function openTraceabilityDialog() {
    const gitState = getGitState();
    const trace = Core.buildTraceability(gitState || {});

    const rows = trace.entries.slice(0, 60).map((entry) => {
      const meta = phaseMeta(entry.phase);
      const when = entry.at ? new Date(entry.at).toLocaleString() : 'â€”';
      const extras = [
        entry.meta?.circuit ? `circuito ${entry.meta.circuit}` : '',
        entry.meta?.provider ? `proveedor ${entry.meta.provider}` : '',
        entry.meta?.order ? `pedido ${entry.meta.order}` : '',
        entry.meta?.metrics ? entry.meta.metrics : '',
      ].filter(Boolean).join(' Â· ');
      return `
        <div class="dbtl-trace-row">
          <span class="dbtl-trace-phase" style="color:${meta.color}">${meta.icon} ${meta.label}</span>
          <span class="dbtl-trace-ref">${entry.kind === 'tag' ? 'ðŸ·ï¸' : 'âŽ‡'} ${escapeHtml(entry.ref)}</span>
          <span class="dbtl-trace-subject" title="${escapeHtml(entry.subject)}">${escapeHtml(entry.subject)}</span>
          <span class="dbtl-trace-meta">${escapeHtml(extras)}</span>
          <span class="dbtl-trace-when">${escapeHtml(when)}</span>
        </div>`;
    }).join('');

    const counts = Core.PHASE_ORDER.map((id) => {
      const meta = phaseMeta(id);
      return `<span class="dbtl-trace-count" style="border-color:${meta.color}">${meta.icon} ${meta.label}: <strong>${trace.counts[id] || 0}</strong></span>`;
    }).join('');

    return buildModal('Cadena de custodia DBTL', `
      <p class="dbtl-dlg-lead">Historial reconstruido desde commits y tags DBTL: diseÃ±o â†’ pedido â†’ ensayo â†’ aprendizaje.</p>
      <div class="dbtl-trace-counts">${counts}</div>
      <div class="dbtl-trace-summary">${trace.complete
        ? `âœ… Ciclo completo Â· ${trace.cycles} iteraciÃ³n(es) con las cuatro fases`
        : 'ðŸŸ¡ Ciclo incompleto: aÃºn faltan fases por registrar'}</div>
      <div class="dbtl-trace-list">${rows || '<div class="dbtl-trace-empty">Sin artefactos DBTL en el historial todavÃ­a.</div>'}</div>
    `, null);
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§6 â€” Rendering: SCM panel card + status bar badge
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  /** Version control was switched on/off: hide or restore the DBTL surface. */
  function onGitAvailabilityChanged(enabled) {
    if (!enabled) {
      _suggestion = null;
      _hint = null;
      _refs = { synthesis: null, validated: null, design: null };
      _phaseReason = 'Control de versiones desactivado: el ciclo DBTL no se está versionando.';
      const el = document.getElementById('statusDbtl');
      if (el) el.style.display = 'none';
      return getState();
    }
    const el = document.getElementById('statusDbtl');
    if (el) el.style.display = '';
    return sync();
  }

  function renderStatusBadge() {
    const bar = document.querySelector('.statusbar-left');
    if (!bar) return;

    // Nothing to show while version control is off.
    if (!git()) {
      const existing = document.getElementById('statusDbtl');
      if (existing) existing.style.display = 'none';
      return;
    }

    let el = document.getElementById('statusDbtl');
    if (!el) {
      el = document.createElement('span');
      el.id = 'statusDbtl';
      el.className = 'status-item status-item-dbtl';
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => {
        try { window._synbioAPI?.openSidebarPanel?.('scm'); } catch (_) { /* noop */ }
        repaintPanel();
      });
      const anchor = document.getElementById('statusBranch');
      if (anchor?.nextSibling) bar.insertBefore(el, anchor.nextSibling);
      else bar.appendChild(el);
    }

    const meta = phaseMeta(_phase);
    el.textContent = `${meta.icon} DBTL: ${meta.label}`;
    el.title = [
      `Ciclo DBTL â€” fase ${meta.label} (${meta.spanish})`,
      _phaseReason || '',
      _refs.synthesis ? `Ãšltima sÃ­ntesis: ${_refs.synthesis}` : '',
      _refs.validated ? `Ãšltimo validado: ${_refs.validated}` : '',
    ].filter(Boolean).join('\n');
    el.style.color = meta.color;
  }

  function renderContextSummary() {
    const bits = [
      _context.circuit ? `ðŸ§¬ ${escapeHtml(_context.circuit)}` : '',
      _context.organism ? `ðŸ¦  ${escapeHtml(_context.organism)}` : '',
      Number.isFinite(Number(_context.biosafety)) ? `ðŸ›¡ï¸ BSL-${Number(_context.biosafety)}` : '',
      _context.parts?.length ? `ðŸ§© ${escapeHtml(_context.parts.slice(0, 4).join(', '))}` : '',
    ].filter(Boolean);
    if (!bits.length) return '';
    return `<div class="dbtl-dlg-context">${bits.join('<span class="dbtl-dot">Â·</span>')}</div>`;
  }

  function buildCardHtml() {
    const meta = phaseMeta(_phase);
    const engine = git();
    const branch = engine?.branch || '';

    const strip = Core.describeCycle(_phase).map((phase) => `
      <button type="button"
        class="dbtl-step${phase.active ? ' is-active' : ''}"
        data-dbtl-phase="${phase.id}"
        style="--dbtl-color:${phase.color}"
        title="${escapeHtml(phase.summary)}">
        <span class="dbtl-step-icon">${phase.icon}</span>
        <span class="dbtl-step-label">${phase.label}</span>
      </button>`).join('<span class="dbtl-step-arrow">â†’</span>');

    const refChips = [
      _refs.synthesis ? `<span class="dbtl-chip dbtl-chip-synthesis" title="Ãšltimo tag de sÃ­ntesis">ðŸ§ª ${escapeHtml(_refs.synthesis)}</span>` : '',
      _refs.validated ? `<span class="dbtl-chip dbtl-chip-validated" title="Ãšltimo tag validado">âœ… ${escapeHtml(_refs.validated)}</span>` : '',
      engine?.ahead > 0 ? `<span class="dbtl-chip" title="Commits sin integrar">â†‘${engine.ahead}</span>` : '',
      engine?.behind > 0 ? `<span class="dbtl-chip" title="Commits por traer">â†“${engine.behind}</span>` : '',
    ].filter(Boolean).join('');

    const suggestionHtml = _suggestion ? `
      <div class="dbtl-suggestion dbtl-sev-${_suggestion.severity}">
        <div class="dbtl-suggestion-title">${escapeHtml(_suggestion.title)}</div>
        <div class="dbtl-suggestion-detail">${escapeHtml(_suggestion.detail)}</div>
        ${_suggestion.suggestedRef ? `<div class="dbtl-suggestion-ref">${escapeHtml(_suggestion.suggestedRef)}</div>` : ''}
        <div class="dbtl-suggestion-actions">
          <button type="button" class="dbtl-btn dbtl-btn-primary" data-dbtl-action="${_suggestion.kind}">${escapeHtml(_suggestion.actionLabel || 'Aplicar')}</button>
          <button type="button" class="dbtl-btn" data-dbtl-action="commit">ðŸ“ Plantilla commit</button>
        </div>
      </div>` : `
      <div class="dbtl-suggestion dbtl-sev-info">
        <div class="dbtl-suggestion-title">Ciclo DBTL en modo local</div>
        <div class="dbtl-suggestion-detail">${escapeHtml(_phaseReason || 'Abre una carpeta con repositorio Git para versionar el ciclo.')}</div>
      </div>`;

    const hintHtml = _hint ? `
      <div class="dbtl-hint">
        <div class="dbtl-hint-title">${escapeHtml(_hint.title)}</div>
        <div class="dbtl-hint-detail">${escapeHtml(_hint.detail || '')}</div>
        <div class="dbtl-hint-actions">
          ${_hint.actionKind ? `<button type="button" class="dbtl-btn dbtl-btn-ghost" data-dbtl-action="${_hint.actionKind}">${escapeHtml(_hint.actionLabel || 'Aplicar sugerencia')}</button>` : ''}
          <button type="button" class="dbtl-btn dbtl-btn-ghost" data-dbtl-action="dismiss-hint">Ocultar</button>
        </div>
      </div>` : '';

    const pendingHtml = _pendingCommitMessage ? `
      <div class="dbtl-pending" title="${escapeHtml(_pendingCommitMessage)}">
        ðŸ“ Plantilla lista: <code>${escapeHtml(_pendingCommitMessage.split('\n')[0])}</code>
      </div>` : '';

    return `
      <div class="dbtl-card" style="--dbtl-phase-color:${meta.color}">
        <div class="dbtl-card-head">
          <span class="dbtl-phase-badge">${meta.icon} ${meta.label}</span>
          <span class="dbtl-phase-sub">${escapeHtml(meta.spanish)}</span>
          ${branch ? `<span class="dbtl-branch" title="Rama activa">âŽ‡ ${escapeHtml(branch)}</span>` : ''}
          <span class="dbtl-card-actions">
            <button type="button" class="dbtl-icon-btn" data-dbtl-action="trace" title="Cadena de custodia DBTL">ðŸ§¾</button>
            <button type="button" class="dbtl-icon-btn" data-dbtl-action="refresh" title="Recalcular fase DBTL">â†»</button>
          </span>
        </div>
        <div class="dbtl-strip">${strip}</div>
        ${refChips ? `<div class="dbtl-chips">${refChips}</div>` : ''}
        ${suggestionHtml}
        ${hintHtml}
        ${pendingHtml}
      </div>`;
  }

  /**
   * Called by git-engine at the end of _renderSCMPanel. Prepends the DBTL card
   * without touching any existing SCM markup.
   */
  function decorateScmPanel(container) {
    const host = container || document.getElementById('panel-scm-content');
    if (!host) return null;

    injectStyles();
    // The SCM panel re-renders on every git refresh (~5s), so recompute the
    // phase here. sync() is pure DOM/getters — no IPC — so this stays cheap.
    sync();

    host.querySelectorAll('.dbtl-card').forEach((node) => node.remove());

    const wrapper = document.createElement('div');
    wrapper.innerHTML = buildCardHtml();
    const card = wrapper.firstElementChild;
    if (!card) return null;

    card.addEventListener('click', onCardClick);
    host.prepend(card);

    // Restore a pending template if the SCM textarea was rebuilt empty.
    if (_pendingCommitMessage) {
      const box = host.querySelector('#scm-commit-message');
      if (box && !box.value) box.value = _pendingCommitMessage;
    }

    return card;
  }

  function onCardClick(event) {
    const phaseBtn = event.target.closest('[data-dbtl-phase]');
    if (phaseBtn) {
      const phase = phaseBtn.dataset.dbtlPhase;
      const suggestion = Core.buildPhaseSuggestion({
        phase,
        branch: git()?.branch || '',
        dirtyCount: git()?.files?.length || 0,
        context: _context,
        refs: _refs,
        mapNodeTitle: _context.mapNodeTitle,
      });
      const meta = phaseMeta(phase);
      setHint({
        phase,
        title: `${meta.icon} ${meta.label}: ${suggestion.title}`,
        detail: suggestion.detail,
        actionKind: suggestion.kind,
        actionLabel: suggestion.actionLabel,
        suggestedRef: suggestion.suggestedRef,
      });
      return;
    }

    const actionBtn = event.target.closest('[data-dbtl-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.dbtlAction;

    if (action === 'dismiss-hint') { setHint(null); return; }

    const payload = _hint?.actionKind === action && _hint.suggestedRef
      ? { suggestedRef: _hint.suggestedRef, phase: _hint.phase }
      : (_suggestion?.kind === action && _suggestion.suggestedRef
        ? { suggestedRef: _suggestion.suggestedRef, phase: _suggestion.phase }
        : {});

    runAction(action, payload);
  }

  function repaintPanel() {
    const host = document.getElementById('panel-scm-content');
    if (!host || !host.querySelector('.dbtl-card')) return;
    decorateScmPanel(host);
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§7 â€” Modal + helpers
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  function buildModal(title, bodyHtml, confirmLabel) {
    injectStyles();
    const overlay = document.createElement('div');
    overlay.className = 'dbtl-modal-overlay';
    overlay.innerHTML = `
      <div class="dbtl-modal" role="dialog" aria-label="${escapeHtml(title)}">
        <div class="dbtl-modal-head">
          <span>${escapeHtml(title)}</span>
          <button type="button" class="dbtl-icon-btn" data-dbtl-close>âœ•</button>
        </div>
        <div class="dbtl-modal-body">${bodyHtml}</div>
        <div class="dbtl-modal-foot">
          ${confirmLabel ? `<button type="button" class="dbtl-btn dbtl-btn-primary" data-dbtl-confirm>${escapeHtml(confirmLabel)}</button>` : ''}
          <button type="button" class="dbtl-btn" data-dbtl-close>${confirmLabel ? 'Cancelar' : 'Cerrar'}</button>
        </div>
      </div>`;

    const close = () => overlay.remove();
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay || event.target.closest('[data-dbtl-close]')) close();
    });
    document.body.appendChild(overlay);

    const firstInput = overlay.querySelector('input, textarea, select');
    if (firstInput) setTimeout(() => firstInput.focus(), 40);

    const confirmBtn = overlay.querySelector('[data-dbtl-confirm]');
    return {
      root: overlay,
      confirm: confirmBtn || document.createElement('button'),
      close,
      busy(flag) {
        if (!confirmBtn) return;
        confirmBtn.disabled = !!flag;
        confirmBtn.textContent = flag ? 'Trabajandoâ€¦' : (confirmLabel || 'Aceptar');
      },
    };
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function injectStyles() {
    if (document.getElementById('synbio-dbtl-styles')) return;
    const style = document.createElement('style');
    style.id = 'synbio-dbtl-styles';
    style.textContent = `
/* â•â•â• SynBio DBTL â†” Git â•â•â• */
.dbtl-card {
  border-bottom: 1px solid var(--border, #30363d);
  background: linear-gradient(180deg, rgba(13,17,23,.96), rgba(22,27,34,.96));
  padding: 10px; display: grid; gap: 8px;
}
.dbtl-card-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dbtl-phase-badge {
  font-size: 11px; font-weight: 700; letter-spacing: .3px; padding: 2px 8px;
  border-radius: 999px; color: #0d1117; background: var(--dbtl-phase-color, #58a6ff);
}
.dbtl-phase-sub { font-size: 10px; color: var(--fg-muted, #8b949e); }
.dbtl-branch {
  font-size: 10px; font-family: ui-monospace, monospace; color: var(--fg-muted, #8b949e);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;
}
.dbtl-card-actions { margin-left: auto; display: flex; gap: 2px; }
.dbtl-icon-btn {
  background: transparent; border: 1px solid var(--border, #30363d); border-radius: 4px;
  color: var(--fg-muted, #8b949e); cursor: pointer; font-size: 11px; padding: 1px 5px;
}
.dbtl-icon-btn:hover { color: #f0f6fc; border-color: #58a6ff; }

.dbtl-strip { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; }
.dbtl-step {
  display: flex; align-items: center; gap: 4px; padding: 3px 7px; cursor: pointer;
  border: 1px solid var(--border, #30363d); border-radius: 6px; background: transparent;
  color: var(--fg-muted, #8b949e); font-size: 10px; font-weight: 600;
}
.dbtl-step:hover { border-color: var(--dbtl-color, #58a6ff); color: #f0f6fc; }
.dbtl-step.is-active {
  border-color: var(--dbtl-color, #58a6ff); color: #f0f6fc;
  background: color-mix(in srgb, var(--dbtl-color, #58a6ff) 18%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dbtl-color, #58a6ff) 40%, transparent);
}
.dbtl-step-arrow { color: var(--fg-muted, #484f58); font-size: 10px; }

.dbtl-chips { display: flex; gap: 4px; flex-wrap: wrap; }
.dbtl-chip {
  font-size: 9px; font-family: ui-monospace, monospace; padding: 1px 6px;
  border: 1px solid var(--border, #30363d); border-radius: 999px; color: var(--fg-muted, #8b949e);
  max-width: 210px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dbtl-chip-synthesis { color: #f0d67c; border-color: rgba(240,214,124,.4); }
.dbtl-chip-validated { color: #7ee787; border-color: rgba(126,231,135,.4); }

.dbtl-suggestion {
  border: 1px solid var(--border, #30363d); border-left-width: 3px;
  border-radius: 6px; padding: 8px; display: grid; gap: 4px;
  background: rgba(22,27,34,.7);
}
.dbtl-sev-action { border-left-color: #d29922; }
.dbtl-sev-info { border-left-color: #58a6ff; }
.dbtl-sev-warn { border-left-color: #f85149; }
.dbtl-suggestion-title { font-size: 11.5px; font-weight: 650; color: #f0f6fc; }
.dbtl-suggestion-detail { font-size: 10.5px; color: var(--fg-muted, #8b949e); line-height: 1.45; }
.dbtl-suggestion-ref {
  font-family: ui-monospace, monospace; font-size: 10px; color: #7ee787;
  background: rgba(126,231,135,.08); border-radius: 4px; padding: 2px 6px; justify-self: start;
}
.dbtl-suggestion-actions, .dbtl-hint-actions { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 2px; }

.dbtl-btn {
  background: var(--btn-bg, #21262d); color: var(--fg, #c9d1d9);
  border: 1px solid var(--border, #30363d); border-radius: 5px;
  padding: 3px 9px; font-size: 10.5px; cursor: pointer; white-space: nowrap;
}
.dbtl-btn:hover { background: #30363d; color: #f0f6fc; }
.dbtl-btn-primary { background: var(--dbtl-phase-color, #1f6feb); color: #0d1117; font-weight: 650; border-color: transparent; }
.dbtl-btn-primary:hover { filter: brightness(1.12); color: #0d1117; }
.dbtl-btn-primary:disabled { opacity: .6; cursor: progress; }
.dbtl-btn-ghost { background: transparent; }

.dbtl-hint {
  border: 1px dashed rgba(88,166,255,.45); border-radius: 6px; padding: 7px 8px;
  display: grid; gap: 3px; background: rgba(31,111,235,.07);
}
.dbtl-hint-title { font-size: 11px; font-weight: 620; color: #79c0ff; }
.dbtl-hint-detail { font-size: 10.5px; color: var(--fg-muted, #8b949e); line-height: 1.45; }

.dbtl-pending { font-size: 10px; color: var(--fg-muted, #8b949e); }
.dbtl-pending code { font-family: ui-monospace, monospace; color: #7ee787; }

.status-item-dbtl { font-weight: 600; }

/* Modal */
.dbtl-modal-overlay {
  position: fixed; inset: 0; background: rgba(1,4,9,.72); z-index: 10060;
  display: flex; align-items: center; justify-content: center; padding: 24px;
}
.dbtl-modal {
  background: #0d1117; border: 1px solid #30363d; border-radius: 12px;
  width: min(560px, 100%); max-height: 88vh; display: flex; flex-direction: column;
  box-shadow: 0 24px 60px rgba(1,4,9,.6);
}
.dbtl-modal-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 14px; border-bottom: 1px solid #21262d;
  font-size: 13px; font-weight: 650; color: #f0f6fc;
}
.dbtl-modal-body { padding: 14px; overflow-y: auto; display: grid; gap: 10px; }
.dbtl-modal-foot {
  display: flex; gap: 6px; justify-content: flex-end;
  padding: 10px 14px; border-top: 1px solid #21262d;
}
.dbtl-dlg-lead { margin: 0; font-size: 11.5px; color: #8b949e; line-height: 1.5; }
.dbtl-dlg-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.dbtl-dlg-field { display: grid; gap: 4px; }
.dbtl-dlg-field > span { font-size: 10px; text-transform: uppercase; letter-spacing: .4px; color: #8b949e; }
.dbtl-dlg-field input, .dbtl-dlg-field select, .dbtl-dlg-field textarea {
  background: #161b22; color: #c9d1d9; border: 1px solid #30363d; border-radius: 6px;
  padding: 6px 8px; font-size: 12px; font-family: inherit; width: 100%; box-sizing: border-box;
}
.dbtl-dlg-field input:focus, .dbtl-dlg-field select:focus, .dbtl-dlg-field textarea:focus {
  border-color: #58a6ff; outline: none;
}
.dbtl-dlg-preview {
  font-family: ui-monospace, monospace; font-size: 11.5px; color: #7ee787;
  background: rgba(126,231,135,.08); border: 1px solid rgba(126,231,135,.25);
  border-radius: 6px; padding: 6px 8px;
}
.dbtl-dlg-ref, .dbtl-dlg-context { font-size: 10.5px; color: #8b949e; }
.dbtl-dlg-context { border-top: 1px solid #21262d; padding-top: 8px; }
.dbtl-dot { margin: 0 6px; color: #484f58; }

.dbtl-trace-counts { display: flex; gap: 6px; flex-wrap: wrap; }
.dbtl-trace-count {
  font-size: 10px; border: 1px solid #30363d; border-radius: 999px;
  padding: 2px 8px; color: #8b949e;
}
.dbtl-trace-summary { font-size: 11px; color: #c9d1d9; }
.dbtl-trace-list { display: grid; gap: 2px; max-height: 46vh; overflow-y: auto; }
.dbtl-trace-row {
  display: grid; grid-template-columns: 88px 150px minmax(0,1fr) 150px 130px;
  gap: 6px; align-items: center; font-size: 10px; padding: 3px 4px;
  border-bottom: 1px solid #161b22;
}
.dbtl-trace-row > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dbtl-trace-phase { font-weight: 650; }
.dbtl-trace-ref { font-family: ui-monospace, monospace; color: #79c0ff; }
.dbtl-trace-subject { color: #c9d1d9; }
.dbtl-trace-meta, .dbtl-trace-when { color: #6e7681; }
.dbtl-trace-empty { font-size: 11px; color: #6e7681; font-style: italic; padding: 12px 4px; }
    `;
    document.head.appendChild(style);
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // Â§8 â€” Public API
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  return {
    // Lifecycle
    sync,
    syncFromWorkspace,
    decorateScmPanel,
    renderStatusBadge,
    repaintPanel,
    // Hooks (Fase B)
    onGitAvailabilityChanged,
    onWorkspaceModeChanged,
    onMapNodePromoted,
    onMapNodeBranched,
    // Actions
    runAction,
    applyCommitTemplate,
    commitWithTemplate,
    openBranchDialog,
    openSynthesisDialog,
    openValidatedDialog,
    openTraceabilityDialog,
    persistManifest,
    setHint,
    // Introspection
    getState,
    get core() { return Core; },
  };
})();
