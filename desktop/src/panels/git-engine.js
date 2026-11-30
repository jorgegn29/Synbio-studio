// ============================================================================
// SynBio Studio — Git Engine (Real Git Integration with Biology Awareness)
// ============================================================================
// Provides:
//  • Full repository state management (status, log, diff, blame)
//  • Biology-aware auto-commit messages (detects part/codon/promoter changes)
//  • Experiment branches (hypothesis-driven branching workflow)
//  • Synthesis tags (version tagging for DNA synthesis orders)
//  • Codon-level blame overlays (who changed which biological element)
//  • SCM panel renderer with staged/modified/untracked groups
// ============================================================================

window.SynBioGitEngine = (() => {
    'use strict';

    // ── State ────────────────────────────────────────────────────────────
    let _cwd = null;          // Current working directory (repo root)
    let _isRepo = false;      // Is the cwd a git repo?
    let _gitInstalled = false; // Is git available?
    let _branch = 'main';     // Current branch
    let _ahead = 0;
    let _behind = 0;
    let _files = [];          // Current status files
    let _branches = [];       // All branches
    let _tags = [];           // All tags
    let _refreshTimer = null; // Auto-refresh interval
    let _blameCache = {};     // Keyed by filePath

    // ── Opt-in model / performance ───────────────────────────────────────
    // Version control is OPT-IN. On a fresh profile the engine spawns exactly
    // zero `git` child processes: no `git --version`, no status, and therefore
    // no chance of the Windows console shim flashing a black window at startup.
    // The user enables it from the Source Control panel and the choice sticks.
    //
    // Once enabled, every refresh() spawns four `git` processes, so polling is
    // gated on the SCM panel actually being visible.
    const ENABLED_STORAGE_KEY = 'synbio.git.enabled';
    const REFRESH_INTERVAL = 15000;   // only ticks while the SCM panel is visible
    let _lastSignature = null;        // skips redundant DOM rebuilds
    let _wasPanelVisible = false;     // detects the hidden → visible transition
    let _refreshInFlight = false;     // prevents overlapping git batches
    let _initCwd = null;              // last cwd, so re-enabling can re-init
    let _enabled = _loadEnabledPreference();
    let _offNoticeLogged = false;     // the opt-in hint is logged only once

    /** True when the user has actually made a choice (vs. untouched default). */
    function _hasStoredPreference() {
        try { return localStorage.getItem(ENABLED_STORAGE_KEY) !== null; }
        catch (_) { return false; }
    }

    function _loadEnabledPreference() {
        try {
            // No stored value → disabled. Git never starts unattended.
            return localStorage.getItem(ENABLED_STORAGE_KEY) === 'true';
        } catch (_) {
            return false;
        }
    }

    function _saveEnabledPreference(flag) {
        try { localStorage.setItem(ENABLED_STORAGE_KEY, flag ? 'true' : 'false'); }
        catch (_) { /* storage unavailable — preference stays in-memory */ }
    }

    /** True when the Source Control panel is actually on screen. */
    function _isPanelVisible() {
        if (typeof document === 'undefined') return false;
        if (document.hidden) return false;
        const panel = document.getElementById('panel-scm');
        if (!panel) return false;
        // offsetParent is null for anything display:none, including ancestors.
        return panel.offsetParent !== null;
    }

    /** Cheap fingerprint of the repo state — used to skip pointless re-renders. */
    function _stateSignature() {
        return JSON.stringify([
            _branch, _ahead, _behind,
            _files.map(f => `${f.path}:${f.status}:${f.staged ? 1 : 0}`),
            _branches.map(b => `${b.name}:${b.hash}:${b.current ? 1 : 0}`),
            _tags.map(t => `${t.name}:${t.hash}`),
            (_log_entries || []).slice(0, 5).map(c => c.hash),
        ]);
    }

    // ── Biology-Aware Patterns ──────────────────────────────────────────
    const BIO_PATTERNS = {
        promoter:    /\b(promoter|pLac|pTet|pBAD|pAra|pT7|pTrc|pConst|BBa_[JKRBC]\d+)\b/gi,
        rbs:         /\b(rbs|ribosome.?binding|shine.?dalgarno|kozak|BBa_B\d+)\b/gi,
        cds:         /\b(cds|coding.?sequence|orf|open.?reading|gene\s+\w+)\b/gi,
        terminator:  /\b(terminator|tTerminator|rrnB|T7term|BBa_B\d+)\b/gi,
        codon:       /\b(ATG|TAA|TAG|TGA|codon|start.?codon|stop.?codon)\b/gi,
        plasmid:     /\b(plasmid|vector|pUC|pET|pBR322|pACYC|pSB[1-4][ACKT]\d+)\b/gi,
        enzyme:      /\b(enzyme|restriction|EcoRI|BamHI|HindIII|XbaI|SpeI|PstI|NotI|NdeI)\b/gi,
        crispr:      /\b(crispr|cas9|cas12|guide.?rna|sgRNA|crRNA|PAM|spacer)\b/gi,
        origin:      /\b(origin|ori|ColE1|pMB1|p15A|pSC101|CEN\/ARS)\b/gi,
        resistance:  /\b(resistance|ampR|kanR|chlorR|tetR|specR|hygR|ampicillin|kanamycin)\b/gi,
        sequence:    /\b[ATCG]{12,}\b/g,
        biobrick:    /\bBBa_[A-Z]\d{4,}\b/g,
        protein:     /\b(GFP|RFP|YFP|CFP|mCherry|luciferase|lacZ|LacI|TetR|AraC)\b/gi,
    };

    // ── Initialization ──────────────────────────────────────────────────
    async function init(cwd) {
        _cwd = cwd;
        _initCwd = cwd;

        // Opt-in short-circuit: not a single git process is spawned.
        if (!_enabled) {
            _stopAutoRefresh();
            _resetRepoState();
            _updatePanelState('disabled');
            _clearStatusBar();
            if (!_offNoticeLogged) {
                _offNoticeLogged = true;
                _log(_hasStoredPreference()
                    ? 'Git desactivado por preferencia — control de versiones en pausa'
                    : 'Control de versiones inactivo (opt-in): actívalo en el panel Control de versiones si quieres versionar el ciclo DBTL', 'info');
            }
            _notifyDbtl();
            return false;
        }

        if (!_cwd || !window.synbio?.gitCheck) {
            _updatePanelState('idle');
            _log('Git engine en modo navegador: no hay CWD ni bridge IPC disponible', 'info');
            return false;
        }

        const check = await window.synbio.gitCheck(_cwd);
        _gitInstalled = check.installed;
        _isRepo = check.isRepo;
        if (check.repoRoot) _cwd = check.repoRoot;

        if (!_gitInstalled) {
            _log('Git no está instalado en este sistema', 'warn');
            _updatePanelState('no-git');
            return false;
        }

        if (!_isRepo) {
            _log(`Directorio no es un repositorio Git: ${_cwd}`, 'info');
            _updatePanelState('no-repo');
            return false;
        }

        _log(`Repositorio Git detectado (git ${check.version})`, 'info');
        _startAutoRefresh();
        // Do not scan the whole tree at attach time: `git status -uall` on a
        // large repo freezes the welcome/explorer. Full refresh happens when
        // the Source Control panel is actually visible.
        if (_isPanelVisible()) {
            await refresh({ force: true });
        } else {
            _renderStatusBarPending();
        }
        return true;
    }

    // ── Auto-refresh (visibility-gated) ─────────────────────────────────
    // The tick itself is free; the expensive git batch only runs when the
    // Source Control panel is actually visible. Opening the panel triggers an
    // immediate refresh via the hidden → visible transition.
    function _startAutoRefresh() {
        _stopAutoRefresh();
        _wasPanelVisible = _isPanelVisible();
        _refreshTimer = setInterval(_autoRefreshTick, REFRESH_INTERVAL);
    }

    function _stopAutoRefresh() {
        if (_refreshTimer) { clearInterval(_refreshTimer); _refreshTimer = null; }
        _wasPanelVisible = false;
    }

    function _autoRefreshTick() {
        if (!_enabled || !_isRepo || !_cwd) return;
        const visible = _isPanelVisible();
        if (!visible) { _wasPanelVisible = false; return; }
        const justOpened = !_wasPanelVisible;
        _wasPanelVisible = true;
        refresh({ force: justOpened });
    }

    /** Refresh immediately — called when the user opens the SCM panel. */
    function notifyPanelShown() {
        if (!_enabled || !_isRepo || !_cwd) return;
        _wasPanelVisible = true;
        refresh({ force: true });
    }

    // ── Full refresh ────────────────────────────────────────────────────
    async function refresh(options = {}) {
        if (!_enabled || !_isRepo || !_cwd) return;
        if (_refreshInFlight) return;   // a slow repo must not queue up batches
        _refreshInFlight = true;
        try {
            const [status, branches, tags, log] = await Promise.all([
                window.synbio.gitStatus(_cwd),
                window.synbio.gitBranchList(_cwd),
                window.synbio.gitTagList(_cwd),
                window.synbio.gitLog(_cwd, { maxCount: 50 }),
            ]);

            if (status.success) {
                _files = status.files;
                _branch = status.branch;
                _ahead = status.ahead;
                _behind = status.behind;
            }
            if (branches.success) _branches = branches.branches;
            if (tags.success) _tags = tags.tags;
            if (log.success) _log_entries = log.commits;

            // Rebuilding the SCM DOM (and re-running the DBTL sync) on every
            // tick was pure waste when nothing in the repo changed.
            const signature = _stateSignature();
            const changed = signature !== _lastSignature;
            _lastSignature = signature;

            if (changed || options.force) {
                _renderStatusBar();
                _renderSCMPanel();
            }
        } catch (err) {
            _log(`Error refrescando estado git: ${err.message}`, 'error');
        } finally {
            _refreshInFlight = false;
        }
    }

    // ── Enable / disable ────────────────────────────────────────────────
    function _resetRepoState() {
        _isRepo = false;
        _files = [];
        _branches = [];
        _tags = [];
        _log_entries = [];
        _ahead = 0;
        _behind = 0;
        _lastSignature = null;
    }

    function _clearStatusBar() {
        const el = document.getElementById('statusBranch');
        if (el) {
            el.textContent = '🚫 Git off';
            el.title = 'Control de versiones desactivado — clic para activarlo';
            el.style.cursor = 'pointer';
            el.onclick = () => setEnabled(true);
            // Nobody asked for Git on a fresh profile, so the status bar must
            // not wear a "disabled" scar. The chip only appears once the user
            // has explicitly switched version control off.
            el.style.display = _hasStoredPreference() ? '' : 'none';
        }
        const dbtl = document.getElementById('statusDbtl');
        if (dbtl) dbtl.style.display = 'none';
    }

    function _renderStatusBarPending() {
        const el = document.getElementById('statusBranch');
        if (!el) return;
        el.style.display = '';
        el.textContent = '🧬 Git';
        el.title = 'Repositorio detectado. Abre Control de versiones para cargar ramas, historial y DBTL (no se escanea en segundo plano).';
        el.style.cursor = 'pointer';
        el.onclick = () => {
            try { window._synbioAPI?.openSidebarPanel?.('scm'); } catch (_) { /* noop */ }
        };
    }

    function _notifyDbtl() {
        try { window.SynBioDBTL?.onGitAvailabilityChanged?.(_enabled); } catch (_) { /* noop */ }
    }

    /**
     * Turn version control on or off. The preference persists across restarts.
     * Disabling stops every git child process — nothing polls in the background.
     */
    async function setEnabled(flag, options = {}) {
        const next = !!flag;
        if (next === _enabled && options.force !== true) return _enabled;

        _enabled = next;
        if (options.persist !== false) _saveEnabledPreference(_enabled);

        if (!_enabled) {
            _stopAutoRefresh();
            _resetRepoState();
            _offNoticeLogged = true;   // the explicit log below is enough
            _updatePanelState('disabled');
            _clearStatusBar();
            _log('Git desactivado — no se lanzarán más procesos git en segundo plano', 'success');
            _notifyDbtl();
            return _enabled;
        }

        const dbtl = document.getElementById('statusDbtl');
        if (dbtl) dbtl.style.display = '';
        _offNoticeLogged = false;
        _log('Control de versiones activado — comprobando repositorio…', 'info');
        _notifyDbtl();
        // The engine may have been enabled before any folder was attached, so
        // fall back to whatever workspace the app currently has open.
        let cwd = _initCwd;
        if (!cwd) {
            try { cwd = window._synbioState?.openFolderPath || null; } catch (_) { cwd = null; }
        }
        await init(cwd);
        return _enabled;
    }

    function isEnabled() {
        return _enabled;
    }

    // ── Status bar ──────────────────────────────────────────────────────
    function _renderStatusBar() {
        const el = document.getElementById('statusBranch');
        if (!el) return;
        el.style.display = '';

        const icon = _branch.startsWith('experiment/') ? '🧬🔬' : '🧬';
        let text = `${icon} ${_branch}`;
        const badges = [];
        if (_ahead > 0) badges.push(`↑${_ahead}`);
        if (_behind > 0) badges.push(`↓${_behind}`);
        const changedCount = _files.length;
        if (changedCount > 0) badges.push(`±${changedCount}`);
        if (badges.length) text += ` (${badges.join(' ')})`;

        el.textContent = text;
        el.title = `Branch: ${_branch}\nAhead: ${_ahead} | Behind: ${_behind}\nChanged files: ${changedCount}`;
        el.style.cursor = 'pointer';
        el.onclick = () => _showBranchQuickPick();
    }

    // ── SCM Panel Rendering ─────────────────────────────────────────────
    function _renderSCMPanel() {
        const container = document.getElementById('panel-scm-content');
        if (!container) return;

        const staged     = _files.filter(f => f.staged);
        const modified   = _files.filter(f => !f.staged && f.status !== 'untracked');
        const untracked  = _files.filter(f => f.status === 'untracked');

        container.innerHTML = '';

        // ── Commit input area ──
        const commitArea = _el('div', 'scm-commit-area');
        const commitInput = _el('textarea', 'scm-commit-input');
        commitInput.id = 'scm-commit-message';
        commitInput.placeholder = 'Mensaje de commit (Enter para confirmar)';
        commitInput.rows = 3;
        commitInput.spellcheck = false;

        const commitActions = _el('div', 'scm-commit-actions');

        const btnAutoMsg = _elBtn('🧬 Auto', 'Generar mensaje biológico', async () => {
            const msg = await generateBioCommitMessage();
            commitInput.value = msg;
            commitInput.focus();
        });
        btnAutoMsg.classList.add('scm-btn-auto');

        const btnCommit = _elBtn('✓ Commit', 'Hacer commit', async () => {
            const msg = commitInput.value.trim();
            if (!msg) { _log('Escribe un mensaje de commit', 'warn'); return; }
            await commit(msg);
            commitInput.value = '';
        });
        btnCommit.classList.add('scm-btn-commit');

        const btnStageAll = _elBtn('+A', 'Stage All', () => stageAll());
        btnStageAll.classList.add('scm-btn-small');

        const btnUnstageAll = _elBtn('-A', 'Unstage All', () => unstageAll());
        btnUnstageAll.classList.add('scm-btn-small');

        commitActions.append(btnAutoMsg, btnCommit, btnStageAll, btnUnstageAll);
        commitArea.append(commitInput, commitActions);
        container.appendChild(commitArea);

        // ── Branch / tag toolbar ──
        const toolbar = _el('div', 'scm-toolbar');

        const btnNewBranch = _elBtn('⑂ Branch', 'Crear rama experimental', () => _showNewBranchDialog());
        const btnNewTag    = _elBtn('🏷️ Tag', 'Crear tag de síntesis', () => _showNewTagDialog());
        const btnStash     = _elBtn('📦 Stash', 'Guardar cambios temporalmente', () => stash('push'));
        const btnRefresh   = _elBtn('↻', 'Refrescar', () => refresh({ force: true }));
        const btnDisable   = _elBtn('🚫 Git off', 'Desactivar control de versiones (para acelerar el IDE en repos grandes)', () => setEnabled(false));
        btnDisable.classList.add('scm-btn-off');

        toolbar.append(btnNewBranch, btnNewTag, btnStash, btnRefresh, btnDisable);
        container.appendChild(toolbar);

        // ── File groups ──
        if (staged.length) {
            container.appendChild(_renderFileGroup('Cambios preparados (Staged)', staged, true));
        }
        if (modified.length) {
            container.appendChild(_renderFileGroup('Cambios sin preparar', modified, false));
        }
        if (untracked.length) {
            container.appendChild(_renderFileGroup('Archivos sin seguimiento', untracked, false));
        }
        if (_files.length === 0) {
            const empty = _el('div', 'scm-empty');
            empty.textContent = 'Árbol de trabajo limpio — sin cambios pendientes';
            container.appendChild(empty);
        }

        // ── Recent commits ──
        if (_log_entries && _log_entries.length > 0) {
            container.appendChild(_renderCommitLog());
        }

        // ── Branches section ──
        if (_branches.length > 0) {
            container.appendChild(_renderBranchesSection());
        }

        // ── Tags section ──
        if (_tags.length > 0) {
            container.appendChild(_renderTagsSection());
        }

        // ── DBTL ↔ Git semantic layer (additive, prepends its own card) ──
        try { window.SynBioDBTL?.decorateScmPanel?.(container); } catch (_) { /* noop */ }
    }

    function _renderFileGroup(title, files, isStaged) {
        const group = _el('div', 'scm-group');
        const header = _el('div', 'scm-group-header');
        header.innerHTML = `<span class="scm-group-title">${title}</span><span class="scm-badge">${files.length}</span>`;
        group.appendChild(header);

        const list = _el('div', 'scm-file-list');
        for (const file of files) {
            list.appendChild(_renderFileItem(file, isStaged));
        }
        group.appendChild(list);
        return group;
    }

    function _renderFileItem(file, isStaged) {
        const item = _el('div', 'scm-file-item');

        const statusIcon = _getStatusIcon(file.status);
        const bioIcon = _getBioFileIcon(file.path);

        const nameSpan = _el('span', 'scm-file-name');
        nameSpan.textContent = `${bioIcon} ${_basename(file.path)}`;
        nameSpan.title = file.path;

        const statusSpan = _el('span', `scm-file-status scm-status-${file.status}`);
        statusSpan.textContent = statusIcon;

        const actions = _el('span', 'scm-file-actions');

        if (isStaged) {
            const btnUnstage = _elBtn('−', 'Quitar del stage', () => unstage([file.path]));
            actions.appendChild(btnUnstage);
        } else {
            const btnStage = _elBtn('+', 'Añadir al stage', () => stage([file.path]));
            const btnDiscard = _elBtn('↺', 'Descartar cambios', () => discard([file.path]));
            actions.append(btnStage, btnDiscard);
        }

        const btnDiff = _elBtn('◑', 'Ver diff', () => showDiff(file.path, isStaged));
        const btnBlame = _elBtn('👤', 'Ver blame', () => showBlame(file.path));
        actions.append(btnDiff, btnBlame);

        item.append(statusSpan, nameSpan, actions);
        // Click to open file
        item.addEventListener('dblclick', () => {
            if (typeof window.openFile === 'function') window.openFile(file.path);
        });
        return item;
    }

    function _renderCommitLog() {
        const section = _el('div', 'scm-section');
        const header = _el('div', 'scm-section-header');
        header.innerHTML = '📜 Historial de commits';
        header.style.cursor = 'pointer';
        const list = _el('div', 'scm-commit-list');
        list.style.display = 'none';
        header.onclick = () => { list.style.display = list.style.display === 'none' ? 'block' : 'none'; };
        section.appendChild(header);

        for (const c of (_log_entries || []).slice(0, 30)) {
            const entry = _el('div', 'scm-commit-entry');
            const date = new Date(c.timestamp);
            const timeStr = _relativeTime(date);
            const isBio = _hasBioContent(c.subject);

            entry.innerHTML = `
                <span class="scm-commit-hash" title="${c.hash}">${c.shortHash}</span>
                <span class="scm-commit-msg ${isBio ? 'scm-bio-commit' : ''}" title="${_escHtml(c.body || c.subject)}">${_escHtml(c.subject)}</span>
                <span class="scm-commit-author" title="${c.email}">${c.author}</span>
                <span class="scm-commit-time" title="${date.toLocaleString()}">${timeStr}</span>
            `;
            entry.addEventListener('click', () => {
                _showCommitDetail(c);
            });
            list.appendChild(entry);
        }
        section.appendChild(list);
        return section;
    }

    function _renderBranchesSection() {
        const section = _el('div', 'scm-section');
        const header = _el('div', 'scm-section-header');
        header.innerHTML = '⑂ Ramas';
        header.style.cursor = 'pointer';
        const list = _el('div', 'scm-branch-list');
        list.style.display = 'none';
        header.onclick = () => { list.style.display = list.style.display === 'none' ? 'block' : 'none'; };
        section.appendChild(header);

        const localBranches = _branches.filter(b => !b.remote);
        const remoteBranches = _branches.filter(b => b.remote);

        for (const b of localBranches) {
            const entry = _el('div', `scm-branch-entry ${b.current ? 'scm-branch-current' : ''}`);
            const icon = b.name.startsWith('experiment/') ? '🔬' : (b.current ? '●' : '○');
            entry.innerHTML = `
                <span class="scm-branch-icon">${icon}</span>
                <span class="scm-branch-name" title="${b.hash}">${b.name}</span>
                ${b.upstream ? `<span class="scm-branch-upstream">→ ${b.upstream}</span>` : ''}
            `;
            entry.addEventListener('dblclick', () => checkout(b.name));
            if (!b.current) {
                const btnDel = _elBtn('🗑', 'Eliminar rama', (e) => {
                    e.stopPropagation();
                    deleteBranch(b.name);
                });
                entry.appendChild(btnDel);
            }
            list.appendChild(entry);
        }

        if (remoteBranches.length) {
            const remoteHeader = _el('div', 'scm-branch-remote-header');
            remoteHeader.textContent = `  Remotas (${remoteBranches.length})`;
            list.appendChild(remoteHeader);
            for (const b of remoteBranches) {
                const entry = _el('div', 'scm-branch-entry scm-branch-remote');
                entry.innerHTML = `<span class="scm-branch-icon">☁</span><span class="scm-branch-name">${b.name}</span>`;
                entry.addEventListener('dblclick', () => checkout(b.name));
                list.appendChild(entry);
            }
        }

        section.appendChild(list);
        return section;
    }

    function _renderTagsSection() {
        const section = _el('div', 'scm-section');
        const header = _el('div', 'scm-section-header');
        header.innerHTML = '🏷️ Tags de síntesis';
        header.style.cursor = 'pointer';
        const list = _el('div', 'scm-tag-list');
        list.style.display = 'none';
        header.onclick = () => { list.style.display = list.style.display === 'none' ? 'block' : 'none'; };
        section.appendChild(header);

        for (const t of _tags) {
            const entry = _el('div', 'scm-tag-entry');
            const isSynthesis = t.name.startsWith('synthesis/') || t.name.startsWith('syn/');
            const icon = isSynthesis ? '🧪' : '🏷️';
            const date = t.timestamp ? new Date(t.timestamp) : null;
            entry.innerHTML = `
                <span class="scm-tag-icon">${icon}</span>
                <span class="scm-tag-name ${isSynthesis ? 'scm-synthesis-tag' : ''}">${t.name}</span>
                <span class="scm-tag-hash">${t.hash}</span>
                ${date ? `<span class="scm-tag-date">${_relativeTime(date)}</span>` : ''}
            `;
            const btnDel = _elBtn('🗑', 'Eliminar tag', (e) => {
                e.stopPropagation();
                deleteTag(t.name);
            });
            entry.appendChild(btnDel);
            list.appendChild(entry);
        }

        section.appendChild(list);
        return section;
    }

    // ── Panel State (no-git / no-repo / active) ─────────────────────────
    function _updatePanelState(state) {
        const container = document.getElementById('panel-scm-content');
        if (!container) return;

        if (state === 'idle') {
            container.innerHTML = `
                <div class="scm-placeholder">
                    <div class="scm-placeholder-icon">🧬</div>
                    <div class="scm-placeholder-title">Source control listo para enlazar</div>
                    <div class="scm-placeholder-desc">Abre una carpeta de proyecto o deja que SynBio Studio detecte automáticamente el repositorio activo para mostrar historial, ramas experimentales, cambios staged y trazabilidad biológica.</div>
                </div>`;
        } else if (state === 'no-git') {
            container.innerHTML = `
                <div class="scm-placeholder">
                    <div class="scm-placeholder-icon">⚠️</div>
                    <div class="scm-placeholder-title">Git no encontrado</div>
                    <div class="scm-placeholder-desc">Instala Git para usar el control de versiones, o vuelve a desactivarlo para que SynBio Studio no lo intente.</div>
                    <a href="https://git-scm.com/downloads" class="scm-placeholder-link" target="_blank">Descargar Git</a>
                    <div><button class="scm-btn-init" onclick="SynBioGitEngine.setEnabled(false)">Desactivar control de versiones</button></div>
                </div>`;
        } else if (state === 'no-repo') {
            container.innerHTML = `
                <div class="scm-placeholder">
                    <div class="scm-placeholder-icon">📁</div>
                    <div class="scm-placeholder-title">No es un repositorio Git</div>
                    <div class="scm-placeholder-desc">Inicializa un repositorio para empezar a rastrear cambios.</div>
                    <button class="scm-btn-init" onclick="SynBioGitEngine.initRepo()">Inicializar Repositorio</button>
                </div>`;
        } else if (state === 'disabled') {
            // Two readings of the same state: "never turned on" (the factory
            // default) must not look like a fault, while "you turned it off"
            // should confirm the action.
            const untouched = !_hasStoredPreference();
            container.innerHTML = `
                <div class="scm-placeholder scm-optin">
                    <div class="scm-placeholder-icon">${untouched ? '🧬' : '🚫'}</div>
                    <div class="scm-placeholder-title">Control de versiones desactivado</div>
                    <div class="scm-placeholder-desc">${untouched
                        ? 'Viene desactivado de fábrica: SynBio Studio no ejecuta ningún proceso <code>git</code> ni abre consolas al arrancar. Actívalo solo si quieres versionar el ciclo DBTL.'
                        : 'Lo has desactivado: no se ejecutará ningún proceso <code>git</code> en segundo plano. El editor, la simulación y el Mapa Vivo funcionan con normalidad.'}</div>
                    <ul class="scm-optin-list">
                        <li>Commits biológicos con partes, organismo y BSL</li>
                        <li>Ramas <code>experiment/</code> por hipótesis</li>
                        <li>Tags <code>synthesis/</code> y <code>validated/</code></li>
                        <li>Ciclo DBTL versionado con cadena de custodia</li>
                    </ul>
                    <button class="scm-btn-init" onclick="SynBioGitEngine.setEnabled(true)">Activar control de versiones</button>
                    <div class="scm-optin-foot">Requiere Git instalado en el sistema. Puedes desactivarlo otra vez cuando quieras.</div>
                </div>`;
        }

        // The DBTL card has no meaning without an active repository.
        if (state !== 'active') {
            try { window.SynBioDBTL?.renderStatusBadge?.(); } catch (_) { /* noop */ }
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // GIT OPERATIONS (delegated to main process via IPC)
    // ══════════════════════════════════════════════════════════════════════

    async function initRepo() {
        if (!_cwd) return;
        const result = await window.synbio.gitInit(_cwd);
        if (result.success) {
            _isRepo = true;
            _log('Repositorio Git inicializado correctamente', 'success');
            await refresh();
            _startAutoRefresh();
            _updatePanelState('active');
        } else {
            _log(`Error inicializando repositorio: ${result.error}`, 'error');
        }
    }

    async function stage(files) {
        const result = await window.synbio.gitStage(_cwd, files || []);
        if (result.success) await refresh();
        else _log(`Error staging: ${result.error}`, 'error');
    }

    async function stageAll() {
        return stage([]);
    }

    async function unstage(files) {
        const result = await window.synbio.gitUnstage(_cwd, files || []);
        if (result.success) await refresh();
        else _log(`Error unstaging: ${result.error}`, 'error');
    }

    async function unstageAll() {
        return unstage([]);
    }

    async function discard(files) {
        const count = files ? files.length : 'todos los';
        if (!confirm(`¿Descartar cambios en ${count} archivo(s)? Esta acción no se puede deshacer.`)) return;
        const result = await window.synbio.gitDiscard(_cwd, files || []);
        if (result.success) {
            _log(`Cambios descartados`, 'info');
            await refresh();
        } else {
            _log(`Error descartando: ${result.error}`, 'error');
        }
    }

    async function commit(message) {
        // Stage check: if nothing staged, stage all modified
        const staged = _files.filter(f => f.staged);
        if (staged.length === 0) {
            _log('No hay cambios staged. Staging todos los cambios...', 'info');
            await stageAll();
        }

        const result = await window.synbio.gitCommit(_cwd, message);
        if (result.success) {
            _log(`Commit exitoso: ${message.substring(0, 60)}${message.length > 60 ? '...' : ''}`, 'success');
            await refresh();
        } else {
            _log(`Error en commit: ${result.error || result.stderr}`, 'error');
        }
        return result;
    }

    async function checkout(ref) {
        const result = await window.synbio.gitCheckout(_cwd, ref);
        if (result.success) {
            _log(`Switched to ${ref}`, 'success');
            await refresh();
        } else {
            _log(`Error checkout: ${result.error}`, 'error');
        }
    }

    async function stash(action, message) {
        const result = await window.synbio.gitStash(_cwd, action, message);
        if (result.success) {
            _log(`Stash ${action}: OK`, 'success');
            await refresh();
        } else {
            _log(`Error stash: ${result.error}`, 'error');
        }
    }

    async function deleteBranch(name) {
        if (!confirm(`¿Eliminar la rama "${name}"?`)) return;
        const result = await window.synbio.gitBranchDelete(_cwd, name, false);
        if (result.success) {
            _log(`Rama "${name}" eliminada`, 'info');
            await refresh();
        } else {
            _log(`Error eliminando rama: ${result.error}`, 'error');
        }
    }

    async function deleteTag(name) {
        if (!confirm(`¿Eliminar el tag "${name}"?`)) return;
        const result = await window.synbio.gitTagDelete(_cwd, name);
        if (result.success) {
            _log(`Tag "${name}" eliminado`, 'info');
            await refresh();
        } else {
            _log(`Error eliminando tag: ${result.error}`, 'error');
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // BIOLOGY-AWARE COMMIT MESSAGE GENERATOR
    // ══════════════════════════════════════════════════════════════════════

    async function generateBioCommitMessage() {
        // Get the diff of staged files (or all if nothing staged)
        const staged = _files.filter(f => f.staged);
        const useStaged = staged.length > 0;
        const targetFiles = useStaged ? staged : _files;

        if (targetFiles.length === 0) return 'chore: no changes detected';

        // Gather diff content for biology analysis
        let fullDiff = '';
        for (const file of targetFiles.slice(0, 10)) { // Cap at 10 files for perf
            const diff = await window.synbio.gitDiff(_cwd, file.path, useStaged);
            if (diff.success && diff.stdout) {
                fullDiff += diff.stdout + '\n';
            }
        }

        // Analyze biological content in the diff
        const bioChanges = _analyzeBioDiff(fullDiff);
        const fileChanges = _categorizeFileChanges(targetFiles);

        return _composeBioMessage(bioChanges, fileChanges, targetFiles);
    }

    function _analyzeBioDiff(diffText) {
        const found = {
            promoters: new Set(),
            rbs: new Set(),
            cds: new Set(),
            terminators: new Set(),
            codons: new Set(),
            plasmids: new Set(),
            enzymes: new Set(),
            crispr: new Set(),
            origins: new Set(),
            resistance: new Set(),
            sequences: 0,
            biobricks: new Set(),
            proteins: new Set(),
        };

        // Only analyze added/changed lines
        const addedLines = diffText.split('\n')
            .filter(l => l.startsWith('+') && !l.startsWith('+++'))
            .join('\n');

        const removedLines = diffText.split('\n')
            .filter(l => l.startsWith('-') && !l.startsWith('---'))
            .join('\n');

        const allChangedText = addedLines + '\n' + removedLines;

        for (const [key, pattern] of Object.entries(BIO_PATTERNS)) {
            const matches = allChangedText.match(pattern);
            if (matches) {
                if (key === 'sequence') {
                    found.sequences += matches.length;
                } else {
                    for (const m of matches) {
                        const setKey = key === 'promoter' ? 'promoters' :
                                       key === 'terminator' ? 'terminators' :
                                       key === 'enzyme' ? 'enzymes' :
                                       key === 'origin' ? 'origins' :
                                       key === 'codon' ? 'codons' :
                                       key === 'plasmid' ? 'plasmids' :
                                       key === 'biobrick' ? 'biobricks' :
                                       key === 'protein' ? 'proteins' :
                                       key === 'resistance' ? 'resistance' :
                                       key === 'crispr' ? 'crispr' :
                                       key;
                        if (found[setKey] instanceof Set) {
                            found[setKey].add(m.trim());
                        }
                    }
                }
            }
        }

        return found;
    }

    function _categorizeFileChanges(files) {
        const cats = { bio: [], data: [], config: [], docs: [], other: [] };
        for (const f of files) {
            const ext = f.path.split('.').pop().toLowerCase();
            if (['bio', 'dna', 'fasta', 'fa', 'gb', 'gbk', 'gff', 'sbol', 'genbank'].includes(ext)) {
                cats.bio.push(f);
            } else if (['json', 'csv', 'tsv', 'xml', 'yaml', 'yml'].includes(ext)) {
                cats.data.push(f);
            } else if (['toml', 'ini', 'cfg', 'conf', 'synbio'].includes(ext)) {
                cats.config.push(f);
            } else if (['md', 'txt', 'rst', 'pdf'].includes(ext)) {
                cats.docs.push(f);
            } else {
                cats.other.push(f);
            }
        }
        return cats;
    }

    function _composeBioMessage(bio, cats, files) {
        const parts = [];

        // Determine commit type prefix (conventional commits style with bio flavor)
        let prefix = 'chore';
        if (cats.bio.length > 0) {
            const hasAdded = cats.bio.some(f => f.status === 'added' || f.status === 'untracked');
            const hasModified = cats.bio.some(f => f.status === 'modified');
            const hasDeleted = cats.bio.some(f => f.status === 'deleted');
            if (hasAdded && !hasModified && !hasDeleted) prefix = 'feat(bio)';
            else if (hasModified && !hasAdded) prefix = 'refactor(bio)';
            else if (hasDeleted) prefix = 'remove(bio)';
            else prefix = 'feat(bio)';
        } else if (cats.config.length > 0) {
            prefix = 'config';
        } else if (cats.docs.length > 0) {
            prefix = 'docs';
        } else if (files.some(f => f.status === 'added' || f.status === 'untracked')) {
            prefix = 'feat';
        } else if (files.every(f => f.status === 'deleted')) {
            prefix = 'remove';
        } else {
            prefix = 'refactor';
        }

        // Build subject line describing bio changes
        const subjects = [];

        if (bio.promoters.size) subjects.push(`promoter${bio.promoters.size > 1 ? 's' : ''} ${[...bio.promoters].slice(0, 3).join(', ')}`);
        if (bio.proteins.size)  subjects.push(`${[...bio.proteins].slice(0, 3).join(', ')}`);
        if (bio.cds.size)       subjects.push(`CDS ${[...bio.cds].slice(0, 2).join(', ')}`);
        if (bio.crispr.size)    subjects.push(`CRISPR ${[...bio.crispr].slice(0, 2).join(', ')}`);
        if (bio.biobricks.size) subjects.push(`parts ${[...bio.biobricks].slice(0, 3).join(', ')}`);
        if (bio.plasmids.size)  subjects.push(`vector ${[...bio.plasmids].slice(0, 2).join(', ')}`);
        if (bio.enzymes.size)   subjects.push(`enzymes ${[...bio.enzymes].slice(0, 2).join(', ')}`);
        if (bio.resistance.size) subjects.push(`resistance ${[...bio.resistance].slice(0, 2).join(', ')}`);
        if (bio.terminators.size) subjects.push(`terminator ${[...bio.terminators].slice(0, 2).join(', ')}`);
        if (bio.origins.size)   subjects.push(`origin ${[...bio.origins].slice(0, 2).join(', ')}`);
        if (bio.sequences > 0)  subjects.push(`${bio.sequences} sequence change${bio.sequences > 1 ? 's' : ''}`);
        if (bio.codons.size)    subjects.push(`codon ${[...bio.codons].slice(0, 3).join(', ')}`);

        let subject = '';
        if (subjects.length > 0) {
            subject = subjects.slice(0, 3).join(', ');
        } else {
            // Fallback: describe files
            const names = files.slice(0, 3).map(f => _basename(f.path));
            subject = `update ${names.join(', ')}`;
        }

        // Truncate subject to 72 chars (git convention)
        const fullSubject = `${prefix}: ${subject}`;
        const truncated = fullSubject.length > 72 ? fullSubject.substring(0, 69) + '...' : fullSubject;

        // Build body with detail
        const bodyLines = [];
        if (bio.promoters.size)  bodyLines.push(`Promoters: ${[...bio.promoters].join(', ')}`);
        if (bio.proteins.size)   bodyLines.push(`Proteins: ${[...bio.proteins].join(', ')}`);
        if (bio.biobricks.size)  bodyLines.push(`BioBrick parts: ${[...bio.biobricks].join(', ')}`);
        if (bio.plasmids.size)   bodyLines.push(`Vectors: ${[...bio.plasmids].join(', ')}`);
        if (bio.crispr.size)     bodyLines.push(`CRISPR elements: ${[...bio.crispr].join(', ')}`);
        if (bio.resistance.size) bodyLines.push(`Resistance markers: ${[...bio.resistance].join(', ')}`);

        bodyLines.push('');
        bodyLines.push(`Files changed: ${files.length}`);
        if (cats.bio.length)    bodyLines.push(`  Bio files: ${cats.bio.map(f => _basename(f.path)).join(', ')}`);
        if (cats.config.length) bodyLines.push(`  Config: ${cats.config.map(f => _basename(f.path)).join(', ')}`);

        return truncated + (bodyLines.length > 2 ? '\n\n' + bodyLines.join('\n') : '');
    }

    // ══════════════════════════════════════════════════════════════════════
    // EXPERIMENT BRANCHES (hypothesis-driven branching workflow)
    // ══════════════════════════════════════════════════════════════════════

    function _showNewBranchDialog() {
        const modal = _createModal('Nueva Rama Experimental', (container) => {
            container.innerHTML = `
                <div class="scm-dialog-field">
                    <label>Tipo de rama:</label>
                    <select id="dlg-branch-type" class="scm-select">
                        <option value="experiment">🔬 experiment/ — Hipótesis experimental</option>
                        <option value="construct">🧬 construct/ — Nuevo constructo genético</option>
                        <option value="optimize">⚡ optimize/ — Optimización de secuencia</option>
                        <option value="fix">🔧 fix/ — Corrección de diseño</option>
                        <option value="feature">✨ feature/ — Nueva funcionalidad</option>
                        <option value="custom">📝 Personalizado</option>
                    </select>
                </div>
                <div class="scm-dialog-field">
                    <label>Nombre (sin espacios):</label>
                    <input type="text" id="dlg-branch-name" class="scm-input" placeholder="ej: toggle-switch-v2" />
                </div>
                <div class="scm-dialog-field">
                    <label>Descripción (opcional):</label>
                    <input type="text" id="dlg-branch-desc" class="scm-input" placeholder="ej: Probar promotor pT7 en vez de pLac" />
                </div>
                <div class="scm-dialog-field">
                    <label>Desde:</label>
                    <select id="dlg-branch-from" class="scm-select">
                        <option value="">HEAD actual (${_branch})</option>
                        ${_branches.filter(b => !b.remote).map(b => `<option value="${b.name}">${b.name}</option>`).join('')}
                    </select>
                </div>
                <div class="scm-dialog-actions">
                    <button class="scm-btn-primary" id="dlg-branch-ok">Crear Rama</button>
                    <button class="scm-btn-cancel" id="dlg-branch-cancel">Cancelar</button>
                </div>
            `;
        });

        modal.querySelector('#dlg-branch-ok').onclick = async () => {
            const type = modal.querySelector('#dlg-branch-type').value;
            const name = modal.querySelector('#dlg-branch-name').value.trim().replace(/\s+/g, '-');
            const from = modal.querySelector('#dlg-branch-from').value || null;

            if (!name) { _log('Escribe un nombre para la rama', 'warn'); return; }

            const fullName = type === 'custom' ? name : `${type}/${name}`;
            const result = await window.synbio.gitBranchCreate(_cwd, fullName, from);
            if (result.success) {
                _log(`Rama "${fullName}" creada y activada`, 'success');
                modal.remove();
                await refresh();
            } else {
                _log(`Error creando rama: ${result.error}`, 'error');
            }
        };
        modal.querySelector('#dlg-branch-cancel').onclick = () => modal.remove();
    }

    // ══════════════════════════════════════════════════════════════════════
    // SYNTHESIS TAGS (version tagging for DNA synthesis orders)
    // ══════════════════════════════════════════════════════════════════════

    function _showNewTagDialog() {
        const now = new Date();
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        const modal = _createModal('Nuevo Tag de Síntesis', (container) => {
            container.innerHTML = `
                <div class="scm-dialog-field">
                    <label>Tipo de tag:</label>
                    <select id="dlg-tag-type" class="scm-select">
                        <option value="synthesis">🧪 synthesis/ — Enviado a síntesis</option>
                        <option value="design">📐 design/ — Versión de diseño aprobada</option>
                        <option value="validated">✅ validated/ — Validado experimentalmente</option>
                        <option value="release">📦 release/ — Release de producción</option>
                        <option value="custom">📝 Personalizado</option>
                    </select>
                </div>
                <div class="scm-dialog-field">
                    <label>Versión / nombre:</label>
                    <input type="text" id="dlg-tag-name" class="scm-input" placeholder="ej: v1.0.0" />
                </div>
                <div class="scm-dialog-field">
                    <label>Proveedor de síntesis:</label>
                    <select id="dlg-tag-provider" class="scm-select">
                        <option value="">— Sin proveedor —</option>
                        <option value="IDT">IDT (Integrated DNA Technologies)</option>
                        <option value="Twist">Twist Bioscience</option>
                        <option value="GenScript">GenScript</option>
                        <option value="Eurofins">Eurofins Genomics</option>
                        <option value="Thermo">Thermo Fisher (GeneArt)</option>
                        <option value="Azenta">Azenta (GENEWIZ)</option>
                        <option value="other">Otro</option>
                    </select>
                </div>
                <div class="scm-dialog-field">
                    <label>Mensaje / notas:</label>
                    <textarea id="dlg-tag-message" class="scm-input" rows="3" placeholder="ej: Toggle switch v2 — orden #12345 — IDT gBlock"></textarea>
                </div>
                <div class="scm-dialog-actions">
                    <button class="scm-btn-primary" id="dlg-tag-ok">Crear Tag</button>
                    <button class="scm-btn-cancel" id="dlg-tag-cancel">Cancelar</button>
                </div>
            `;
        });

        modal.querySelector('#dlg-tag-ok').onclick = async () => {
            const type     = modal.querySelector('#dlg-tag-type').value;
            const version  = modal.querySelector('#dlg-tag-name').value.trim();
            const provider = modal.querySelector('#dlg-tag-provider').value;
            const message  = modal.querySelector('#dlg-tag-message').value.trim();

            if (!version) { _log('Escribe una versión o nombre para el tag', 'warn'); return; }

            let fullName;
            if (type === 'custom') {
                fullName = version;
            } else {
                const suffix = provider ? `-${provider}-${dateStr}` : `-${dateStr}`;
                fullName = `${type}/${version}${suffix}`;
            }

            const fullMessage = message || `${type} tag: ${version}${provider ? ` via ${provider}` : ''}`;

            const result = await window.synbio.gitTagCreate(_cwd, fullName, fullMessage);
            if (result.success) {
                _log(`Tag "${fullName}" creado`, 'success');
                modal.remove();
                await refresh();
            } else {
                _log(`Error creando tag: ${result.error}`, 'error');
            }
        };
        modal.querySelector('#dlg-tag-cancel').onclick = () => modal.remove();
    }

    // ══════════════════════════════════════════════════════════════════════
    // CODON-LEVEL BLAME (biology-aware annotation overlay)
    // ══════════════════════════════════════════════════════════════════════

    async function showBlame(filePath) {
        if (!_cwd || !filePath) return;

        const result = await window.synbio.gitBlame(_cwd, filePath);
        if (!result.success) {
            _log(`Error obteniendo blame: ${result.error}`, 'error');
            return;
        }

        _blameCache[filePath] = result.blame;
        _renderBlameOverlay(filePath, result.blame);
    }

    function _renderBlameOverlay(filePath, blameData) {
        // Create or update a blame panel next to the editor
        let panel = document.getElementById('blame-overlay-panel');
        if (!panel) {
            panel = _el('div', 'blame-overlay-panel');
            panel.id = 'blame-overlay-panel';
            const editorArea = document.querySelector('.editor-area') || document.body;
            editorArea.appendChild(panel);
        }
        panel.style.display = 'flex';

        const header = _el('div', 'blame-header');
        header.innerHTML = `
            <span class="blame-title">👤 Blame: ${_basename(filePath)}</span>
            <button class="blame-close" onclick="document.getElementById('blame-overlay-panel').style.display='none'">✕</button>
        `;

        const content = _el('div', 'blame-content');

        // Group consecutive lines by same commit
        const groups = [];
        let currentGroup = null;

        for (const entry of blameData) {
            if (!currentGroup || currentGroup.hash !== entry.hash) {
                currentGroup = { ...entry, lines: [entry] };
                groups.push(currentGroup);
            } else {
                currentGroup.lines.push(entry);
            }
        }

        for (const group of groups) {
            const row = _el('div', 'blame-row');
            const date = group.timestamp ? new Date(group.timestamp) : null;
            const timeStr = date ? _relativeTime(date) : '';

            // Detect biological content in lines
            const bioAnnotations = [];
            for (const line of group.lines) {
                const annotations = _detectBioElements(line.content);
                if (annotations.length) bioAnnotations.push(...annotations);
            }

            const bioLabel = bioAnnotations.length > 0
                ? `<span class="blame-bio-tag" title="${bioAnnotations.join(', ')}">🧬 ${bioAnnotations[0]}${bioAnnotations.length > 1 ? ` +${bioAnnotations.length - 1}` : ''}</span>`
                : '';

            row.innerHTML = `
                <span class="blame-line-range">${group.line}${group.lines.length > 1 ? `-${group.line + group.lines.length - 1}` : ''}</span>
                <span class="blame-hash ${group.isUncommitted ? 'blame-uncommitted' : ''}" title="${group.hash}">${group.isUncommitted ? 'sin commit' : group.shortHash}</span>
                <span class="blame-author" title="${group.email}">${group.isUncommitted ? 'tú' : group.author}</span>
                <span class="blame-time">${group.isUncommitted ? 'ahora' : timeStr}</span>
                <span class="blame-summary" title="${_escHtml(group.summary)}">${_escHtml(group.summary || '')}</span>
                ${bioLabel}
            `;

            // Highlight codon regions
            if (bioAnnotations.length > 0) {
                row.classList.add('blame-row-bio');
            }

            row.addEventListener('click', () => {
                if (!group.isUncommitted) _showCommitDetail({ hash: group.hash, shortHash: group.shortHash, author: group.author, email: group.email, timestamp: group.timestamp, subject: group.summary });
            });

            content.appendChild(row);
        }

        panel.innerHTML = '';
        panel.append(header, content);
    }

    function _detectBioElements(text) {
        const results = [];
        if (!text) return results;
        for (const [type, pattern] of Object.entries(BIO_PATTERNS)) {
            const p = new RegExp(pattern.source, pattern.flags);
            const match = text.match(p);
            if (match) {
                const label = type === 'sequence' ? 'DNA seq' :
                              type === 'codon' ? `codon(${match[0]})` :
                              type === 'biobrick' ? match[0] :
                              type === 'protein' ? match[0] :
                              type;
                results.push(label);
            }
        }
        return results;
    }

    // ══════════════════════════════════════════════════════════════════════
    // DIFF VIEWER
    // ══════════════════════════════════════════════════════════════════════

    async function showDiff(filePath, staged = false) {
        const result = await window.synbio.gitDiff(_cwd, filePath, staged);
        if (!result.success) {
            _log(`Error obteniendo diff: ${result.error}`, 'error');
            return;
        }

        if (!result.stdout) {
            _log('Sin diferencias para este archivo', 'info');
            return;
        }

        _renderDiffPanel(filePath, result.stdout, staged);
    }

    function _renderDiffPanel(filePath, diffText, staged) {
        let panel = document.getElementById('git-diff-panel');
        if (!panel) {
            panel = _el('div', 'git-diff-panel');
            panel.id = 'git-diff-panel';
            const editorArea = document.querySelector('.editor-area') || document.body;
            editorArea.appendChild(panel);
        }
        panel.style.display = 'flex';

        const lines = diffText.split('\n');
        let html = `<div class="diff-header">
            <span class="diff-title">◑ ${staged ? 'Staged' : 'Working'} diff: ${_basename(filePath)}</span>
            <button class="diff-close" onclick="document.getElementById('git-diff-panel').style.display='none'">✕</button>
        </div><div class="diff-content">`;

        for (const line of lines) {
            const escaped = _escHtml(line);
            if (line.startsWith('+++') || line.startsWith('---')) {
                html += `<div class="diff-line diff-meta">${escaped}</div>`;
            } else if (line.startsWith('@@')) {
                html += `<div class="diff-line diff-hunk">${escaped}</div>`;
            } else if (line.startsWith('+')) {
                const bio = _detectBioElements(line);
                const bioTag = bio.length ? `<span class="diff-bio-tag">🧬 ${bio.join(', ')}</span>` : '';
                html += `<div class="diff-line diff-add">${escaped}${bioTag}</div>`;
            } else if (line.startsWith('-')) {
                const bio = _detectBioElements(line);
                const bioTag = bio.length ? `<span class="diff-bio-tag">🧬 ${bio.join(', ')}</span>` : '';
                html += `<div class="diff-line diff-del">${escaped}${bioTag}</div>`;
            } else {
                html += `<div class="diff-line diff-ctx">${escaped}</div>`;
            }
        }
        html += '</div>';
        panel.innerHTML = html;
    }

    // ══════════════════════════════════════════════════════════════════════
    // COMMIT DETAIL VIEWER
    // ══════════════════════════════════════════════════════════════════════

    async function _showCommitDetail(commit) {
        const log = await window.synbio.gitLog(_cwd, { maxCount: 1 });
        // Get the diff for this commit
        // Use git show for the commit diff
        const diffResult = await window.synbio.gitShow(_cwd, commit.hash, '');

        let panel = document.getElementById('git-commit-detail');
        if (!panel) {
            panel = _el('div', 'git-commit-detail');
            panel.id = 'git-commit-detail';
            const editorArea = document.querySelector('.editor-area') || document.body;
            editorArea.appendChild(panel);
        }
        panel.style.display = 'flex';

        const date = commit.timestamp ? new Date(commit.timestamp) : null;

        panel.innerHTML = `
            <div class="commit-detail-header">
                <span class="commit-detail-title">📋 Commit ${commit.shortHash}</span>
                <button class="commit-detail-close" onclick="document.getElementById('git-commit-detail').style.display='none'">✕</button>
            </div>
            <div class="commit-detail-content">
                <div class="commit-detail-meta">
                    <div><strong>Hash:</strong> ${commit.hash}</div>
                    <div><strong>Autor:</strong> ${commit.author} &lt;${commit.email}&gt;</div>
                    <div><strong>Fecha:</strong> ${date ? date.toLocaleString() : 'N/A'}</div>
                    <div><strong>Mensaje:</strong></div>
                    <div class="commit-detail-message">${_escHtml(commit.subject)}${commit.body ? '\n\n' + _escHtml(commit.body) : ''}</div>
                </div>
            </div>
        `;
    }

    // ══════════════════════════════════════════════════════════════════════
    // BRANCH QUICK PICK (status bar click)
    // ══════════════════════════════════════════════════════════════════════

    function _showBranchQuickPick() {
        const modal = _createModal('Cambiar Rama', (container) => {
            const local = _branches.filter(b => !b.remote);
            let html = '<div class="scm-quickpick-list">';
            for (const b of local) {
                const icon = b.current ? '●' : (b.name.startsWith('experiment/') ? '🔬' : '○');
                html += `<div class="scm-quickpick-item ${b.current ? 'scm-quickpick-current' : ''}" data-branch="${_escHtml(b.name)}">
                    <span class="scm-branch-icon">${icon}</span>
                    <span class="scm-branch-name">${_escHtml(b.name)}</span>
                    <span class="scm-branch-hash">${b.hash}</span>
                </div>`;
            }
            html += '</div>';
            html += `<div class="scm-dialog-actions">
                <button class="scm-btn-primary" id="qp-new-branch">+ Nueva Rama</button>
                <button class="scm-btn-cancel" id="qp-cancel">Cerrar</button>
            </div>`;
            container.innerHTML = html;
        });

        modal.querySelectorAll('.scm-quickpick-item').forEach(item => {
            item.onclick = async () => {
                const name = item.dataset.branch;
                modal.remove();
                await checkout(name);
            };
        });
        modal.querySelector('#qp-new-branch').onclick = () => { modal.remove(); _showNewBranchDialog(); };
        modal.querySelector('#qp-cancel').onclick = () => modal.remove();
    }

    // ══════════════════════════════════════════════════════════════════════
    // UTILITY HELPERS
    // ══════════════════════════════════════════════════════════════════════

    function _el(tag, cls) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        return e;
    }

    function _elBtn(text, title, onclick) {
        const btn = _el('button', 'scm-btn');
        btn.textContent = text;
        btn.title = title;
        btn.onclick = (e) => { e.stopPropagation(); onclick(e); };
        return btn;
    }

    function _createModal(title, buildContent) {
        const overlay = _el('div', 'scm-modal-overlay');
        const dialog = _el('div', 'scm-modal-dialog');
        const header = _el('div', 'scm-modal-header');
        header.textContent = title;
        const content = _el('div', 'scm-modal-content');
        buildContent(content);
        dialog.append(header, content);
        overlay.appendChild(dialog);
        overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
        document.body.appendChild(overlay);
        // Focus first input
        const firstInput = content.querySelector('input, textarea');
        if (firstInput) setTimeout(() => firstInput.focus(), 50);
        return overlay;
    }

    function _basename(filepath) {
        return filepath.replace(/\\/g, '/').split('/').pop();
    }

    function _escHtml(text) {
        if (!text) return '';
        return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function _relativeTime(date) {
        const diff = Date.now() - date.getTime();
        const secs = Math.floor(diff / 1000);
        if (secs < 60) return 'ahora';
        const mins = Math.floor(secs / 60);
        if (mins < 60) return `hace ${mins}m`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `hace ${hours}h`;
        const days = Math.floor(hours / 24);
        if (days < 30) return `hace ${days}d`;
        const months = Math.floor(days / 30);
        if (months < 12) return `hace ${months} mes${months > 1 ? 'es' : ''}`;
        return `hace ${Math.floor(months / 12)}a`;
    }

    function _hasBioContent(text) {
        if (!text) return false;
        for (const pattern of Object.values(BIO_PATTERNS)) {
            if (new RegExp(pattern.source, pattern.flags).test(text)) return true;
        }
        return false;
    }

    function _getStatusIcon(status) {
        switch (status) {
            case 'added':     return 'A';
            case 'modified':  return 'M';
            case 'deleted':   return 'D';
            case 'renamed':   return 'R';
            case 'copied':    return 'C';
            case 'untracked': return 'U';
            case 'conflict':  return '⚡';
            default:          return '?';
        }
    }

    function _getBioFileIcon(filepath) {
        const ext = filepath.split('.').pop().toLowerCase();
        const icons = {
            bio: '🧬', dna: '🧬', fasta: '📊', fa: '📊',
            gb: '📋', gbk: '📋', gff: '📋', genbank: '📋',
            sbol: '⬡', json: '{}', csv: '📊', xml: '📄',
            synbio: '⚙️', md: '📝', txt: '📝', py: '🐍',
            rs: '🦀', js: '📜', toml: '⚙️', yaml: '⚙️',
        };
        return icons[ext] || '📄';
    }

    function _log(msg, level = 'info') {
        if (typeof window.log === 'function') {
            window.log(msg, level);
        } else {
            console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](`[Git] ${msg}`);
        }
    }

    // ── CSS injection ───────────────────────────────────────────────────
    function _injectStyles() {
        if (document.getElementById('synbio-git-styles')) return;
        const style = document.createElement('style');
        style.id = 'synbio-git-styles';
        style.textContent = `
/* ═══ SynBio Git Engine Styles ═══ */
.scm-commit-area { padding: 8px; border-bottom: 1px solid var(--border, #333); }
.scm-commit-input {
    width: 100%; box-sizing: border-box; background: var(--input-bg, #1e1e2e);
    color: var(--fg, #cdd6f4); border: 1px solid var(--border, #45475a);
    border-radius: 4px; padding: 6px 8px; font-family: inherit; font-size: 12px;
    resize: vertical; min-height: 48px;
}
.scm-commit-input:focus { border-color: var(--accent, #89b4fa); outline: none; }
.scm-commit-actions { display: flex; gap: 4px; margin-top: 6px; flex-wrap: wrap; }
.scm-btn {
    background: var(--btn-bg, #313244); color: var(--fg, #cdd6f4);
    border: 1px solid var(--border, #45475a); border-radius: 3px;
    padding: 2px 6px; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.scm-btn:hover { background: var(--btn-hover, #45475a); }
.scm-btn-auto { color: #a6e3a1; }
.scm-btn-commit { background: var(--accent, #89b4fa); color: #1e1e2e; font-weight: 600; }
.scm-btn-commit:hover { background: #74c7ec; }
.scm-btn-small { padding: 2px 5px; font-size: 10px; }
.scm-btn-off { color: #f38ba8; margin-left: auto; }
.scm-btn-off:hover { background: rgba(243, 139, 168, 0.15); }
.scm-placeholder-desc code {
    font-family: ui-monospace, monospace; background: rgba(137,180,250,.12);
    padding: 1px 4px; border-radius: 3px;
}
.scm-btn-primary {
    background: var(--accent, #89b4fa); color: #1e1e2e; font-weight: 600;
    padding: 6px 16px; border-radius: 4px; border: none; cursor: pointer;
}
.scm-btn-primary:hover { background: #74c7ec; }
.scm-btn-cancel {
    background: transparent; color: var(--fg, #cdd6f4);
    padding: 6px 16px; border-radius: 4px; border: 1px solid var(--border, #45475a); cursor: pointer;
}
.scm-btn-init {
    background: var(--accent, #89b4fa); color: #1e1e2e;
    padding: 8px 20px; border-radius: 4px; border: none; cursor: pointer; font-weight: 600; margin-top: 8px;
}

.scm-toolbar {
    display: flex; gap: 4px; padding: 6px 8px;
    border-bottom: 1px solid var(--border, #333); flex-wrap: wrap;
}

.scm-group { margin-bottom: 4px; }
.scm-group-header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 4px 8px; background: var(--header-bg, #181825);
    font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;
    color: var(--fg-muted, #a6adc8);
}
.scm-badge {
    background: var(--accent, #89b4fa); color: #1e1e2e;
    border-radius: 8px; padding: 0 6px; font-size: 10px; font-weight: 700;
}

.scm-file-list { }
.scm-file-item {
    display: flex; align-items: center; gap: 6px; padding: 3px 8px;
    font-size: 12px; cursor: pointer; border-left: 3px solid transparent;
}
.scm-file-item:hover { background: var(--hover, #313244); }
.scm-file-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scm-file-status { font-weight: 700; font-size: 11px; min-width: 14px; text-align: center; }
.scm-status-added { color: #a6e3a1; }
.scm-status-modified { color: #f9e2af; }
.scm-status-deleted { color: #f38ba8; }
.scm-status-renamed { color: #89b4fa; }
.scm-status-untracked { color: #6c7086; }
.scm-status-conflict { color: #fab387; }
.scm-file-actions { display: flex; gap: 2px; opacity: 0; transition: opacity 0.15s; }
.scm-file-item:hover .scm-file-actions { opacity: 1; }

.scm-empty {
    padding: 20px; text-align: center; color: var(--fg-muted, #6c7086);
    font-size: 12px; font-style: italic;
}

.scm-placeholder {
    padding: 30px 20px; text-align: center; color: var(--fg-muted, #a6adc8);
}
.scm-placeholder-icon { font-size: 32px; margin-bottom: 8px; }
.scm-placeholder-title { font-size: 14px; font-weight: 600; margin-bottom: 4px; }
.scm-placeholder-desc { font-size: 12px; color: var(--fg-muted, #6c7086); margin-bottom: 12px; }
.scm-placeholder-link { color: var(--accent, #89b4fa); text-decoration: none; }

.scm-optin { padding: 26px 18px; }
.scm-optin-list {
    list-style: none; margin: 0 0 14px; padding: 12px 14px; text-align: left;
    border: 1px solid var(--border, #313244); border-radius: 8px;
    background: rgba(137, 180, 250, 0.06);
    font-size: 11.5px; line-height: 1.6; color: var(--fg-muted, #a6adc8);
}
.scm-optin-list li { position: relative; padding-left: 16px; }
.scm-optin-list li::before {
    content: '·'; position: absolute; left: 4px; top: -1px;
    color: var(--accent, #89b4fa); font-weight: 700;
}
.scm-optin-list code {
    font-size: 11px; padding: 0 3px; border-radius: 3px;
    background: rgba(137, 180, 250, 0.14); color: var(--accent, #89b4fa);
}
.scm-optin-foot { margin-top: 10px; font-size: 10.5px; color: var(--fg-muted, #6c7086); }

.scm-section { border-top: 1px solid var(--border, #333); }
.scm-section-header {
    padding: 6px 8px; font-size: 11px; font-weight: 600;
    color: var(--fg-muted, #a6adc8); background: var(--header-bg, #181825);
}

.scm-commit-list { max-height: 300px; overflow-y: auto; }
.scm-commit-entry {
    display: grid; grid-template-columns: 55px 1fr auto auto;
    gap: 6px; padding: 3px 8px; font-size: 11px; cursor: pointer; align-items: center;
}
.scm-commit-entry:hover { background: var(--hover, #313244); }
.scm-commit-hash { color: var(--accent, #89b4fa); font-family: monospace; font-size: 10px; }
.scm-commit-msg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scm-bio-commit { color: #a6e3a1; }
.scm-commit-author { color: var(--fg-muted, #6c7086); font-size: 10px; white-space: nowrap; }
.scm-commit-time { color: var(--fg-muted, #585b70); font-size: 10px; white-space: nowrap; }

.scm-branch-list { max-height: 250px; overflow-y: auto; }
.scm-branch-entry {
    display: flex; align-items: center; gap: 6px; padding: 3px 8px;
    font-size: 12px; cursor: pointer;
}
.scm-branch-entry:hover { background: var(--hover, #313244); }
.scm-branch-current { background: rgba(137, 180, 250, 0.1); border-left: 3px solid var(--accent, #89b4fa); }
.scm-branch-icon { min-width: 16px; text-align: center; }
.scm-branch-name { flex: 1; }
.scm-branch-upstream { color: var(--fg-muted, #6c7086); font-size: 10px; }
.scm-branch-hash { color: var(--fg-muted, #585b70); font-family: monospace; font-size: 10px; }
.scm-branch-remote-header { padding: 4px 8px; font-size: 10px; color: var(--fg-muted, #6c7086); font-weight: 600; }
.scm-branch-remote { opacity: 0.7; }

.scm-tag-list { max-height: 200px; overflow-y: auto; }
.scm-tag-entry {
    display: flex; align-items: center; gap: 6px; padding: 3px 8px; font-size: 12px;
}
.scm-tag-icon { min-width: 16px; text-align: center; }
.scm-tag-name { flex: 1; }
.scm-synthesis-tag { color: #f9e2af; font-weight: 600; }
.scm-tag-hash { color: var(--fg-muted, #585b70); font-family: monospace; font-size: 10px; }
.scm-tag-date { color: var(--fg-muted, #585b70); font-size: 10px; }

.scm-quickpick-list { max-height: 300px; overflow-y: auto; margin-bottom: 12px; }
.scm-quickpick-item {
    display: flex; align-items: center; gap: 8px; padding: 6px 10px; cursor: pointer;
    border-radius: 4px;
}
.scm-quickpick-item:hover { background: var(--hover, #313244); }
.scm-quickpick-current { background: rgba(137, 180, 250, 0.1); }

/* Modal */
.scm-modal-overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,0.6); z-index: 10000;
    display: flex; align-items: center; justify-content: center;
}
.scm-modal-dialog {
    background: var(--bg, #1e1e2e); border: 1px solid var(--border, #45475a);
    border-radius: 8px; min-width: 420px; max-width: 560px; box-shadow: 0 8px 32px rgba(0,0,0,0.5);
}
.scm-modal-header {
    padding: 12px 16px; font-size: 14px; font-weight: 600;
    border-bottom: 1px solid var(--border, #333);
}
.scm-modal-content { padding: 16px; }
.scm-dialog-field { margin-bottom: 12px; }
.scm-dialog-field label { display: block; font-size: 11px; color: var(--fg-muted, #a6adc8); margin-bottom: 4px; }
.scm-input, .scm-select {
    width: 100%; box-sizing: border-box; background: var(--input-bg, #181825);
    color: var(--fg, #cdd6f4); border: 1px solid var(--border, #45475a);
    border-radius: 4px; padding: 6px 8px; font-size: 12px; font-family: inherit;
}
.scm-input:focus, .scm-select:focus { border-color: var(--accent, #89b4fa); outline: none; }
.scm-dialog-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; }

/* Blame overlay */
.blame-overlay-panel {
    position: absolute; top: 0; right: 0; bottom: 0; width: 420px;
    background: var(--bg, #1e1e2e); border-left: 2px solid var(--accent, #89b4fa);
    z-index: 500; display: flex; flex-direction: column; overflow: hidden;
}
.blame-header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 8px 12px; border-bottom: 1px solid var(--border, #333);
    font-size: 12px; font-weight: 600;
}
.blame-close {
    background: none; border: none; color: var(--fg, #cdd6f4); cursor: pointer;
    font-size: 14px; padding: 2px 6px;
}
.blame-content { flex: 1; overflow-y: auto; padding: 4px 0; }
.blame-row {
    display: grid; grid-template-columns: 45px 60px 80px 50px 1fr auto;
    gap: 4px; padding: 2px 8px; font-size: 10px; align-items: center;
    cursor: pointer; border-left: 3px solid transparent;
}
.blame-row:hover { background: var(--hover, #313244); }
.blame-row-bio { border-left-color: #a6e3a1; }
.blame-line-range { color: var(--fg-muted, #585b70); font-family: monospace; }
.blame-hash { color: var(--accent, #89b4fa); font-family: monospace; }
.blame-uncommitted { color: var(--fg-muted, #6c7086); font-style: italic; }
.blame-author { color: var(--fg-muted, #a6adc8); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.blame-time { color: var(--fg-muted, #585b70); }
.blame-summary { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.blame-bio-tag {
    background: rgba(166, 227, 161, 0.15); color: #a6e3a1; padding: 0 4px;
    border-radius: 3px; font-size: 9px; white-space: nowrap;
}

/* Diff panel */
.git-diff-panel {
    position: absolute; top: 0; right: 0; bottom: 0; width: 50%;
    background: var(--bg, #1e1e2e); border-left: 2px solid var(--accent, #89b4fa);
    z-index: 500; display: flex; flex-direction: column; overflow: hidden;
}
.diff-header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 8px 12px; border-bottom: 1px solid var(--border, #333);
    font-size: 12px; font-weight: 600;
}
.diff-close {
    background: none; border: none; color: var(--fg, #cdd6f4); cursor: pointer;
    font-size: 14px; padding: 2px 6px;
}
.diff-content { flex: 1; overflow: auto; font-family: 'Cascadia Code', 'Fira Code', monospace; font-size: 12px; }
.diff-line { padding: 1px 12px; white-space: pre-wrap; word-break: break-all; min-height: 18px; }
.diff-add { background: rgba(166, 227, 161, 0.12); color: #a6e3a1; }
.diff-del { background: rgba(243, 139, 168, 0.12); color: #f38ba8; }
.diff-hunk { background: rgba(137, 180, 250, 0.08); color: #89b4fa; font-weight: 600; }
.diff-meta { color: var(--fg-muted, #6c7086); font-style: italic; }
.diff-ctx { color: var(--fg, #cdd6f4); }
.diff-bio-tag {
    background: rgba(166, 227, 161, 0.2); color: #a6e3a1; padding: 0 4px;
    border-radius: 3px; font-size: 9px; margin-left: 8px;
}

/* Commit detail */
.git-commit-detail {
    position: absolute; top: 0; right: 0; bottom: 0; width: 400px;
    background: var(--bg, #1e1e2e); border-left: 2px solid var(--accent, #89b4fa);
    z-index: 500; display: flex; flex-direction: column; overflow: hidden;
}
.commit-detail-header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 8px 12px; border-bottom: 1px solid var(--border, #333);
    font-size: 12px; font-weight: 600;
}
.commit-detail-close {
    background: none; border: none; color: var(--fg, #cdd6f4); cursor: pointer;
    font-size: 14px; padding: 2px 6px;
}
.commit-detail-content { flex: 1; overflow-y: auto; padding: 12px; font-size: 12px; }
.commit-detail-meta div { margin-bottom: 6px; }
.commit-detail-message {
    background: var(--input-bg, #181825); padding: 8px; border-radius: 4px;
    font-family: monospace; white-space: pre-wrap; margin-top: 4px;
}
        `;
        document.head.appendChild(style);
    }

    // ── Initialize styles immediately ───────────────────────────────────
    _injectStyles();

    // ── Keep track of _log_entries internally (avoid collision with _log fn) ──
    let _log_entries = [];

    // ══════════════════════════════════════════════════════════════════════
    // PUBLIC API
    // ══════════════════════════════════════════════════════════════════════

    return {
        init,
        refresh,
        initRepo,
        stage,
        stageAll,
        unstage,
        unstageAll,
        discard,
        commit,
        checkout,
        stash,
        deleteBranch,
        deleteTag,
        generateBioCommitMessage,
        showBlame,
        showDiff,
        // Ref creation (used by the DBTL ↔ Git layer)
        async createBranch(name, startPoint = null) {
            if (!_cwd || !name) return { success: false, error: 'No repo or name' };
            const result = await window.synbio.gitBranchCreate(_cwd, name, startPoint);
            if (result.success) await refresh();
            return result;
        },
        async createTag(name, message = '', ref = null) {
            if (!_cwd || !name) return { success: false, error: 'No repo or name' };
            const result = await window.synbio.gitTagCreate(_cwd, name, message, ref);
            if (result.success) await refresh();
            return result;
        },
        // Enable / disable (performance opt-out, persisted)
        setEnabled,
        isEnabled,
        notifyPanelShown,
        // Getters
        get enabled()    { return _enabled; },
        get cwd()        { return _cwd; },
        get isRepo()     { return _isRepo; },
        get branch()     { return _branch; },
        get files()      { return _files; },
        get branches()   { return _branches; },
        get tags()       { return _tags; },
        get logEntries() { return _log_entries; },
        get ahead()      { return _ahead; },
        get behind()     { return _behind; },
        // Lifecycle
        destroy() { _stopAutoRefresh(); },
    };
})();
