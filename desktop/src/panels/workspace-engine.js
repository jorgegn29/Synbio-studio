// ============================================================================
// SynBio Studio — Workspace Engine (Multi-Project Management)
// ============================================================================
// Provides:
//  • .synbio-workspace file format (JSON) for multi-root workspaces
//  • Multiple project roots with independent .synbio manifests
//  • Cross-project references (plasmid libraries, shared parts, imports)
//  • Multi-root file explorer with per-project tree rendering
//  • Dependency graph between workspace projects
//  • Shared parts catalog across all projects in workspace
//  • Reference integrity validation
//  • Workspace lifecycle: create → open → add/remove roots → save → close
// ============================================================================

window.SynBioWorkspace = (() => {
    'use strict';

    // ═══════════════════════════════════════════════════════════════════════════
    // §1 — Constants & Schema
    // ═══════════════════════════════════════════════════════════════════════════

    const WS_EXTENSION    = '.synbio-workspace';
    const WS_SCHEMA_VER   = '1.0.0';
    const RECENT_KEY      = 'synbio_recent_workspaces';
    const MAX_RECENT      = 8;
    const FS              = window.synbio;

    function hasNativeWorkspaceFs() {
        return !!(FS && typeof FS.workspaceRead === 'function' && typeof FS.workspaceWrite === 'function');
    }

    function hasNativeDialogs() {
        return !!(FS && typeof FS.showOpenDialog === 'function');
    }

    function browserImport() {
        return window.SynBioBrowserImport || null;
    }

    function isBrowserPath(path) {
        return !!browserImport()?.isBrowserPath?.(path);
    }

    async function readBrowserText(path) {
        const text = await browserImport()?.readText?.(path);
        return typeof text === 'string' ? text : null;
    }

    function downloadWorkspace(path, workspace) {
        const name = _basename(path || `${workspace?.name || 'synbio-workspace'}.synbio-workspace`).replace(/\.json$/i, '') || 'synbio-workspace.synbio-workspace';
        const filename = name.endsWith(WS_EXTENSION) ? name : `${name}${WS_EXTENSION}`;
        browserImport()?.downloadText?.(filename, JSON.stringify(workspace, null, 2) + '\n', 'application/json;charset=utf-8');
    }

    /** Biological part types recognized for cross-project references. */
    const BIO_PART_TYPES = new Set([
        'part', 'module', 'circuit', 'plasmid', 'gene', 'promoter', 'protein',
        'terminator', 'rbs', 'reporter', 'resistance', 'origin', 'vector',
    ]);

    /** Reference relationship types between projects. */
    const REF_TYPES = {
        IMPORTS:    'imports',      // Project A imports parts from Project B
        EXTENDS:    'extends',      // Project A extends a design from Project B
        DEPENDS:    'depends',      // Project A depends on build artifacts from B
        SHARES:     'shares',       // Bidirectional sharing (library pattern)
    };

    // ═══════════════════════════════════════════════════════════════════════════
    // §2 — State
    // ═══════════════════════════════════════════════════════════════════════════

    let _workspace     = null;   // Current workspace object
    let _wsPath        = null;   // Absolute path to .synbio-workspace file
    let _roots         = [];     // Resolved root entries [{path, name, exists, hasProject, projectManifest}]
    let _references    = [];     // Cross-project references found
    let _sharedParts   = [];     // All exported parts across workspace
    let _dirty         = false;  // Has unsaved changes
    let _listeners     = [];     // Event listeners

    // ═══════════════════════════════════════════════════════════════════════════
    // §3 — Workspace Schema
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Create a new blank workspace descriptor.
     * @param {Object} opts - Options
     * @returns {Object} Workspace descriptor
     */
    function createWorkspace(opts = {}) {
        const now = new Date().toISOString();
        return {
            // ── Identity ─────────────────────────────────────────────────────
            name:           opts.name        || 'Untitled Workspace',
            schema_version: WS_SCHEMA_VER,
            description:    opts.description || '',
            created:        now,
            modified:       now,

            // ── Folder Roots ─────────────────────────────────────────────────
            // Each entry: { path: string, name?: string, role?: string }
            // Roles: 'primary', 'library', 'shared', 'reference', 'sandbox'
            folders: opts.folders || [],

            // ── Cross-project References ─────────────────────────────────────
            // Explicit declared references (auto-detected ones supplement these)
            references: opts.references || [],
            // Format: { from: 'projectA', to: 'projectB', type: 'imports', parts: ['partX'] }

            // ── Workspace-level Settings ─────────────────────────────────────
            settings: {
                autoDetectReferences:  true,
                showCrossProjectParts: true,
                syncGitBranches:       false,  // All projects on same branch
                sharedCompilerTarget:  null,   // Override per-project compiler
                defaultOrganism:       opts.defaultOrganism || null,
                ...(opts.settings || {}),
            },

            // ── Launch configurations ────────────────────────────────────────
            launch: opts.launch || [],
            // Format: { name: 'Build All', projects: ['*'], command: 'synbio build' }

            // ── Tags / Labels ────────────────────────────────────────────────
            tags: opts.tags || [],
        };
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §4 — Workspace Lifecycle
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Create a new workspace from options and save it.
     * @param {string} savePath - Where to save the .synbio-workspace file
     * @param {Object} opts - Workspace creation options
     * @returns {Object} { success, workspace, path }
     */
    async function create(savePath, opts) {
        const ws = createWorkspace(opts);
        if (!hasNativeWorkspaceFs()) {
            _workspace = ws;
            _wsPath = savePath || `${ws.name.replace(/\s+/g, '-').toLowerCase()}${WS_EXTENSION}`;
            _dirty = false;

            await _resolveRoots();
            downloadWorkspace(_wsPath, ws);
            _emit('workspace-created');
            _log(`Workspace creado como descarga: ${ws.name} (${ws.folders.length} proyecto(s))`, 'success');
            return { success: true, workspace: ws, path: _wsPath };
        }

        const result = await FS.workspaceWrite(savePath, ws);
        if (!result.success) return result;

        _workspace = ws;
        _wsPath = savePath;
        _dirty = false;

        await _resolveRoots();
        _addToRecent(savePath, ws.name);
        _emit('workspace-created');
        _log(`Workspace creado: ${ws.name} (${ws.folders.length} proyecto(s))`, 'success');
        return { success: true, workspace: ws, path: savePath };
    }

    /**
     * Open an existing workspace file.
     * @param {string} wsPath - Path to .synbio-workspace file
     * @returns {Object} { success, workspace, roots }
     */
    async function open(wsPath) {
        if (!hasNativeWorkspaceFs()) {
            const raw = await readBrowserText(wsPath);
            if (!raw) {
                _log('Error abriendo workspace: archivo no disponible en memoria', 'error');
                return { success: false, error: 'Archivo no disponible en memoria' };
            }

            let ws;
            try {
                ws = JSON.parse(raw);
            } catch (err) {
                _log(`Workspace inválido: ${err.message}`, 'error');
                return { success: false, error: err.message };
            }

            const validation = validateWorkspace(ws);
            if (!validation.valid) {
                _log(`Workspace inválido: ${validation.errors.join(', ')}`, 'error');
                return { success: false, error: validation.errors.join(', ') };
            }

            _workspace = ws;
            _wsPath = wsPath;
            _dirty = false;

            await _resolveRoots();
            if (ws.settings?.autoDetectReferences !== false) await scanAllReferences();
            await scanAllParts();

            _emit('workspace-opened');
            _log(`Workspace abierto: ${ws.name} (${_roots.length} raíces)`, 'success');
            return { success: true, workspace: ws, roots: _roots };
        }

        const result = await FS.workspaceRead(wsPath);
        if (!result.success) {
            _log(`Error abriendo workspace: ${result.error}`, 'error');
            return result;
        }

        const ws = result.workspace;
        // Validate schema
        const validation = validateWorkspace(ws);
        if (!validation.valid) {
            _log(`Workspace inválido: ${validation.errors.join(', ')}`, 'error');
            return { success: false, error: validation.errors.join(', ') };
        }

        _workspace = ws;
        _wsPath = wsPath;
        _dirty = false;

        await _resolveRoots();
        if (ws.settings?.autoDetectReferences !== false) {
            await scanAllReferences();
        }
        await scanAllParts();

        _addToRecent(wsPath, ws.name);
        _emit('workspace-opened');
        _log(`Workspace abierto: ${ws.name} (${_roots.length} raíces)`, 'success');
        return { success: true, workspace: ws, roots: _roots };
    }

    /**
     * Save the current workspace.
     */
    async function save(savePath) {
        if (!_workspace) return { success: false, error: 'No workspace open' };
        const target = savePath || _wsPath;
        if (!target) return { success: false, error: 'No save path specified' };

        _workspace.modified = new Date().toISOString();
        if (!hasNativeWorkspaceFs()) {
            downloadWorkspace(target, _workspace);
            _dirty = false;
            _emit('workspace-saved');
            _log('Workspace guardado como descarga', 'success');
            return { success: true, workspace: _workspace, path: target };
        }

        const result = await FS.workspaceWrite(target, _workspace);
        if (result.success) {
            _wsPath = target;
            _dirty = false;
            _emit('workspace-saved');
            _log('Workspace guardado', 'success');
        }
        return result;
    }

    /**
     * Close the current workspace.
     */
    function close() {
        const name = _workspace?.name;
        _workspace = null;
        _wsPath = null;
        _roots = [];
        _references = [];
        _sharedParts = [];
        _dirty = false;
        _emit('workspace-closed');
        if (name) _log(`Workspace cerrado: ${name}`, 'info');
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §5 — Root Management (add/remove/reorder folders)
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Add a folder root to the workspace.
     * @param {string} folderPath - Absolute path to the folder
     * @param {Object} opts - { name, role }
     */
    async function addRoot(folderPath, opts = {}) {
        if (!_workspace) return { success: false, error: 'No workspace open' };

        // Prevent duplicates
        const normalized = _normPath(folderPath);
        if (_workspace.folders.some(f => _normPath(f.path) === normalized)) {
            return { success: false, error: 'Folder already in workspace' };
        }

        const entry = {
            path: folderPath,
            name: opts.name || _basename(folderPath),
            role: opts.role || 'primary',
        };
        _workspace.folders.push(entry);
        _dirty = true;

        await _resolveRoots();
        await scanAllParts();
        _emit('root-added');
        _log(`Raíz añadida: ${entry.name} (${entry.role})`, 'info');
        return { success: true, entry };
    }

    /**
     * Remove a folder root from the workspace.
     * @param {string} folderPath - Absolute path
     */
    async function removeRoot(folderPath) {
        if (!_workspace) return { success: false, error: 'No workspace open' };
        const normalized = _normPath(folderPath);
        const idx = _workspace.folders.findIndex(f => _normPath(f.path) === normalized);
        if (idx < 0) return { success: false, error: 'Folder not found in workspace' };

        const removed = _workspace.folders.splice(idx, 1)[0];
        _dirty = true;

        // Clean up references involving this root
        _workspace.references = _workspace.references.filter(
            r => r.from !== removed.name && r.to !== removed.name
        );

        await _resolveRoots();
        _emit('root-removed');
        _log(`Raíz eliminada: ${removed.name}`, 'info');
        return { success: true };
    }

    /**
     * Update a root's metadata (name, role).
     */
    function updateRoot(folderPath, updates) {
        if (!_workspace) return { success: false, error: 'No workspace open' };
        const normalized = _normPath(folderPath);
        const folder = _workspace.folders.find(f => _normPath(f.path) === normalized);
        if (!folder) return { success: false, error: 'Folder not found' };

        if (updates.name) folder.name = updates.name;
        if (updates.role) folder.role = updates.role;
        _dirty = true;
        _emit('root-updated');
        return { success: true };
    }

    /**
     * Reorder roots (drag & drop support).
     */
    function reorderRoots(orderedPaths) {
        if (!_workspace) return;
        const map = {};
        for (const f of _workspace.folders) map[_normPath(f.path)] = f;
        const reordered = [];
        for (const p of orderedPaths) {
            const entry = map[_normPath(p)];
            if (entry) reordered.push(entry);
        }
        // Add any that were missed
        for (const f of _workspace.folders) {
            if (!reordered.some(r => _normPath(r.path) === _normPath(f.path))) {
                reordered.push(f);
            }
        }
        _workspace.folders = reordered;
        _dirty = true;
        _emit('roots-reordered');
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §6 — Cross-Project References
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Scan all roots for cross-project references.
     * Updates _references with detected import/include/use statements.
     */
    async function scanAllReferences() {
        if (!_workspace || _roots.length < 2) {
            _references = [];
            return;
        }

        const allPaths = _roots.map(r => r.path);
        const allRefs = [];

        if (!FS?.workspaceScanReferences) {
            _references = (_workspace.references || []).map(r => ({
                sourceProject: r.from,
                targetProject: r.to,
                reference: r.parts?.join(', ') || '(declared)',
                type: r.type || REF_TYPES.IMPORTS,
                declared: true,
            }));
            _emit('references-updated');
            return;
        }

        for (const root of _roots) {
            if (!root.exists) continue;
            const result = await FS.workspaceScanReferences(root.path, allPaths);
            if (result.success && result.references.length) {
                allRefs.push(...result.references);
            }
        }

        _references = _deduplicateRefs(allRefs);

        // Merge with explicit declared references
        const declared = (_workspace.references || []).map(r => ({
            sourceProject: r.from,
            targetProject: r.to,
            reference: r.parts?.join(', ') || '(declared)',
            type: r.type || REF_TYPES.IMPORTS,
            declared: true,
        }));

        _references = [...declared, ..._references.filter(r => !r.declared)];
        _emit('references-updated');
    }

    /**
     * Add a declared cross-project reference.
     * @param {string} from - Source project name
     * @param {string} to - Target project name
     * @param {string} type - Relationship type
     * @param {string[]} parts - Specific parts referenced
     */
    function addReference(from, to, type = REF_TYPES.IMPORTS, parts = []) {
        if (!_workspace) return;
        _workspace.references.push({ from, to, type, parts });
        _dirty = true;
        _emit('references-updated');
    }

    /**
     * Remove a declared reference by index.
     */
    function removeReference(index) {
        if (!_workspace || index < 0 || index >= _workspace.references.length) return;
        _workspace.references.splice(index, 1);
        _dirty = true;
        _emit('references-updated');
    }

    /**
     * Validate cross-project reference integrity.
     * Checks that referenced parts actually exist in target projects.
     */
    async function validateReferences() {
        const issues = [];
        if (!_workspace || _references.length === 0) return { valid: true, issues };

        for (const ref of _references) {
            // Check target project exists
            const target = _roots.find(r => r.name === ref.targetProject);
            if (!target) {
                issues.push({
                    severity: 'error',
                    message: `Reference target "${ref.targetProject}" not found in workspace`,
                    source: ref.sourceProject,
                    reference: ref.reference,
                });
                continue;
            }
            if (!target.exists) {
                issues.push({
                    severity: 'error',
                    message: `Target folder for "${ref.targetProject}" does not exist on disk`,
                    source: ref.sourceProject,
                    reference: ref.reference,
                });
            }
        }

        // Check that declared parts exist in scanned parts
        for (const declRef of (_workspace.references || [])) {
            if (declRef.parts && declRef.parts.length) {
                for (const partName of declRef.parts) {
                    const found = _sharedParts.find(
                        p => p.name === partName && p.project === declRef.to
                    );
                    if (!found) {
                        issues.push({
                            severity: 'warning',
                            message: `Part "${partName}" declared in reference but not found in project "${declRef.to}"`,
                            source: declRef.from,
                            reference: partName,
                        });
                    }
                }
            }
        }

        return { valid: issues.filter(i => i.severity === 'error').length === 0, issues };
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §7 — Shared Parts Catalog
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Scan all workspace roots for exportable biological parts.
     * Builds a unified cross-project parts catalog.
     */
    async function scanAllParts() {
        if (!_workspace) { _sharedParts = []; return; }

        const allParts = [];
        if (!FS?.workspaceScanParts) {
            for (const root of _roots) {
                if (!root.exists || !isBrowserPath(root.path)) continue;
                const entries = browserImport()?.getTreeEntries?.(root.path) || [];
                const files = [];
                const collect = (items) => {
                    for (const entry of items || []) {
                        if (entry.isDirectory) collect(entry.children || []);
                        else if (/\.(bio|bioscript)$/i.test(entry.name || '')) files.push(entry);
                    }
                };
                collect(entries);
                for (const file of files) {
                    const content = await readBrowserText(file.path) || '';
                    const match = content.match(/\b(circuit|part|module|plasmid|gene|promoter|protein|terminator|rbs|reporter)\s+([A-Za-z_][\w-]*)/i);
                    if (match) {
                        allParts.push({
                            project: root.name,
                            name: match[2],
                            type: match[1].toLowerCase(),
                            file: file.path,
                            relativePath: file.path.replace(`${root.path}/`, ''),
                        });
                    }
                }
            }
            _sharedParts = allParts;
            _emit('parts-updated');
            return;
        }

        for (const root of _roots) {
            if (!root.exists) continue;
            const result = await FS.workspaceScanParts(root.path);
            if (result.success && result.parts.length) {
                allParts.push(...result.parts);
            }
        }

        _sharedParts = allParts;
        _emit('parts-updated');
    }

    /**
     * Get parts from a specific project, or from all projects.
     * @param {string} [projectName] - Filter by project name; null = all
     * @param {string} [type] - Filter by part type; null = all
     */
    function getParts(projectName, type) {
        let result = _sharedParts;
        if (projectName) result = result.filter(p => p.project === projectName);
        if (type) result = result.filter(p => p.type === type);
        return result;
    }

    /**
     * Get parts grouped by project for the catalog view.
     */
    function getPartsCatalog() {
        const catalog = {};
        for (const part of _sharedParts) {
            if (!catalog[part.project]) {
                catalog[part.project] = { parts: [], types: new Set() };
            }
            catalog[part.project].parts.push(part);
            catalog[part.project].types.add(part.type);
        }
        // Convert Sets to arrays
        for (const key of Object.keys(catalog)) {
            catalog[key].types = [...catalog[key].types];
        }
        return catalog;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §8 — Dependency Graph
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Build an adjacency-list dependency graph from references.
     * Returns { nodes: [{id, name, role, hasProject}], edges: [{from, to, type, parts}] }
     */
    function buildDependencyGraph() {
        const nodes = _roots.map(r => ({
            id: r.name,
            name: r.name,
            path: r.path,
            role: _workspace?.folders.find(f => _normPath(f.path) === _normPath(r.path))?.role || 'primary',
            hasProject: r.hasProject,
            partCount: _sharedParts.filter(p => p.project === r.name).length,
        }));

        const edgeMap = new Map();
        for (const ref of _references) {
            const key = `${ref.sourceProject}→${ref.targetProject}`;
            if (!edgeMap.has(key)) {
                edgeMap.set(key, {
                    from: ref.sourceProject,
                    to: ref.targetProject,
                    type: ref.type || REF_TYPES.IMPORTS,
                    references: [],
                });
            }
            edgeMap.get(key).references.push(ref.reference);
        }

        return { nodes, edges: [...edgeMap.values()] };
    }

    /**
     * Detect circular dependencies.
     */
    function detectCircularDeps() {
        const graph = buildDependencyGraph();
        const adj = {};
        for (const edge of graph.edges) {
            if (!adj[edge.from]) adj[edge.from] = [];
            adj[edge.from].push(edge.to);
        }

        const visited = new Set();
        const stack = new Set();
        const cycles = [];

        function dfs(node, path) {
            if (stack.has(node)) {
                const cycleStart = path.indexOf(node);
                cycles.push(path.slice(cycleStart).concat(node));
                return;
            }
            if (visited.has(node)) return;
            visited.add(node);
            stack.add(node);
            for (const next of (adj[node] || [])) {
                dfs(next, [...path, node]);
            }
            stack.delete(node);
        }

        for (const node of graph.nodes) {
            dfs(node.id, []);
        }

        return cycles;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §9 — Validation
    // ═══════════════════════════════════════════════════════════════════════════

    function validateWorkspace(ws) {
        const errors = [];
        const warnings = [];

        if (!ws || typeof ws !== 'object') {
            return { valid: false, errors: ['Workspace is not an object'], warnings };
        }
        if (!ws.name) errors.push('Missing workspace name');
        if (!ws.schema_version) errors.push('Missing schema_version');
        if (!ws.folders || !Array.isArray(ws.folders)) {
            errors.push('Missing or invalid folders array');
        } else {
            for (let i = 0; i < ws.folders.length; i++) {
                const f = ws.folders[i];
                if (!f.path) errors.push(`Folder ${i}: missing path`);
            }
            // Check for duplicate paths
            const paths = ws.folders.map(f => _normPath(f.path));
            const unique = new Set(paths);
            if (unique.size < paths.length) {
                warnings.push('Duplicate folder paths detected');
            }
        }
        if (ws.references && !Array.isArray(ws.references)) {
            errors.push('references must be an array');
        }
        if (ws.settings && typeof ws.settings !== 'object') {
            errors.push('settings must be an object');
        }

        return { valid: errors.length === 0, errors, warnings };
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §10 — Multi-Root Explorer Rendering
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Render the multi-root workspace explorer in the sidebar.
     * Shows each project root as a collapsible tree section with status badges.
     */
    function renderExplorer(container, callbacks) {
        if (!container) return;
        container.innerHTML = '';

        if (!_workspace) {
            container.innerHTML = `
                <div class="ws-placeholder">
                    <div class="ws-placeholder-icon">📦</div>
                    <div class="ws-placeholder-title">Sin workspace abierto</div>
                    <div class="ws-placeholder-desc">Crea o abre un workspace para gestionar múltiples proyectos.</div>
                    <div class="ws-placeholder-actions">
                        <button class="ws-btn-primary" id="ws-btn-new">+ Nuevo Workspace</button>
                        <button class="ws-btn-secondary" id="ws-btn-open">Abrir Workspace</button>
                    </div>
                    ${_renderRecentWorkspaces()}
                </div>
            `;
            container.querySelector('#ws-btn-new')?.addEventListener('click', () => _showNewWorkspaceDialog(callbacks));
            container.querySelector('#ws-btn-open')?.addEventListener('click', () => _triggerOpenWorkspace(callbacks));
            _wireRecentButtons(container, callbacks);
            return;
        }

        // ── Workspace header ──
        const header = _el('div', 'ws-header');
        header.innerHTML = `
            <div class="ws-title">
                <span class="ws-name">${_escHtml(_workspace.name)}</span>
                <span class="ws-badge">${_roots.length} proyecto${_roots.length !== 1 ? 's' : ''}</span>
                ${_dirty ? '<span class="ws-dirty-dot">●</span>' : ''}
            </div>
            <div class="ws-header-actions">
                <button class="ws-btn-icon" title="Agregar carpeta" id="ws-add-root">+</button>
                <button class="ws-btn-icon" title="Guardar workspace" id="ws-save">💾</button>
                <button class="ws-btn-icon" title="Cerrar workspace" id="ws-close">✕</button>
            </div>
        `;
        container.appendChild(header);

        header.querySelector('#ws-add-root')?.addEventListener('click', async () => {
            if (hasNativeDialogs()) {
                const result = await FS.showOpenDialog({ properties: ['openDirectory'] });
                if (!result.canceled && result.filePaths?.[0]) {
                    await addRoot(result.filePaths[0]);
                    renderExplorer(container, callbacks);
                }
                return;
            }

            const bi = browserImport();
            const files = await bi?.requestFiles?.('browserWorkspaceAddRootInput', { directory: true });
            if (!files?.length) return;
            const registration = bi.registerFiles(files, { directory: true });
            await addRoot(registration.rootPath, { name: registration.rootLabel || _basename(registration.rootPath) });
            renderExplorer(container, callbacks);
        });
        header.querySelector('#ws-save')?.addEventListener('click', () => save());
        header.querySelector('#ws-close')?.addEventListener('click', () => {
            close();
            renderExplorer(container, callbacks);
        });

        // ── Per-root sections ──
        for (const root of _roots) {
            container.appendChild(_renderRootSection(root, callbacks));
        }

        // ── Cross-project references section ──
        if (_references.length > 0) {
            container.appendChild(_renderReferencesSection());
        }

        // ── Shared parts catalog ──
        if (_sharedParts.length > 0) {
            container.appendChild(_renderPartsCatalog(callbacks));
        }

        // ── Dependency graph section ──
        if (_roots.length >= 2) {
            container.appendChild(_renderDependencySection());
        }

        // ── Workspace settings ──
        container.appendChild(_renderSettingsSection());
    }

    function _renderRootSection(root, callbacks) {
        const section = _el('div', `ws-root-section ${root.exists ? '' : 'ws-root-missing'}`);

        // Determine role icon
        const roleIcons = {
            primary:   '📁', library:   '📚', shared:    '🔗',
            reference: '📌', sandbox:   '🧪',
        };
        const folderEntry = _workspace?.folders.find(f => _normPath(f.path) === _normPath(root.path));
        const role = folderEntry?.role || 'primary';
        const roleIcon = roleIcons[role] || '📂';

        const header = _el('div', 'ws-root-header');
        header.innerHTML = `
            <span class="ws-root-chevron">▸</span>
            <span class="ws-root-icon">${roleIcon}</span>
            <span class="ws-root-name">${_escHtml(root.name)}</span>
            ${root.hasProject ? '<span class="ws-project-badge">🧬</span>' : ''}
            ${!root.exists ? '<span class="ws-missing-badge">⚠ No existe</span>' : ''}
            <span class="ws-root-role">${role}</span>
        `;

        const content = _el('div', 'ws-root-content ws-collapsed');
        const fileTree = _el('div', 'ws-root-tree');
        fileTree.dataset.rootPath = root.path;

        // Actions row
        const actions = _el('div', 'ws-root-actions');
        const btnOpen = _elBtn('📂 Abrir', 'Abrir como carpeta principal', () => {
            if (callbacks?.openFolder) callbacks.openFolder(root.path);
        });
        const btnRole = _elBtn('🏷️ Rol', 'Cambiar rol del proyecto', () => {
            _showRoleDialog(root, () => renderExplorer(section.closest('.sidebar-content') || section.parentElement, callbacks));
        });
        const btnRemove = _elBtn('🗑️ Quitar', 'Quitar del workspace', async () => {
            if (confirm(`¿Quitar "${root.name}" del workspace?`)) {
                await removeRoot(root.path);
                const parentContainer = section.closest('.sidebar-content') || section.parentElement;
                renderExplorer(parentContainer, callbacks);
            }
        });
        const btnScanParts = _elBtn('🔍 Partes', 'Escanear partes exportables', async () => {
            if (FS?.workspaceScanParts) {
                const result = await FS.workspaceScanParts(root.path);
                if (result.success) {
                    const count = result.parts.length;
                    _log(`${root.name}: ${count} parte(s) encontrada(s)`, 'info');
                }
            } else {
                await scanAllParts();
                const count = _sharedParts.filter(part => part.project === root.name).length;
                _log(`${root.name}: ${count} parte(s) encontrada(s)`, 'info');
            }
        });
        actions.append(btnOpen, btnRole, btnScanParts, btnRemove);

        content.append(actions, fileTree);
        section.append(header, content);

        // Toggle expand/collapse + lazy-load tree
        header.addEventListener('click', async () => {
            const isOpen = !content.classList.contains('ws-collapsed');
            content.classList.toggle('ws-collapsed');
            header.querySelector('.ws-root-chevron').textContent = isOpen ? '▸' : '▾';

            // Lazy-load the file tree
            if (!isOpen && root.exists && fileTree.childElementCount === 0) {
                try {
                    if (FS?.listDirectoryRecursive) {
                        const result = await FS.listDirectoryRecursive(root.path, 3);
                        if (result.success) {
                            _renderFileTree(result.entries, fileTree, 0, root.path, callbacks);
                        }
                    } else if (isBrowserPath(root.path)) {
                        _renderFileTree(browserImport()?.getTreeEntries?.(root.path) || [], fileTree, 0, root.path, callbacks);
                    }
                } catch (err) {
                    fileTree.innerHTML = `<div class="ws-tree-error">Error: ${err.message}</div>`;
                }
            }
        });

        return section;
    }

    function _renderFileTree(entries, container, depth, rootPath, callbacks) {
        for (const entry of entries) {
            const item = _el('div', 'ws-tree-item');
            item.style.paddingLeft = `${(depth * 14) + 6}px`;

            if (entry.isDirectory) {
                const icon = _getDirIcon(entry.name);
                item.innerHTML = `<span class="ws-tree-chevron">▸</span> ${icon} ${_escHtml(entry.name)}`;
                item.classList.add('ws-tree-dir');
                container.appendChild(item);

                const childContainer = _el('div', 'ws-tree-children ws-collapsed');
                container.appendChild(childContainer);

                if (entry.children && entry.children.length > 0) {
                    _renderFileTree(entry.children, childContainer, depth + 1, rootPath, callbacks);
                }

                item.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const isOpen = !childContainer.classList.contains('ws-collapsed');
                    childContainer.classList.toggle('ws-collapsed');
                    item.querySelector('.ws-tree-chevron').textContent = isOpen ? '▸' : '▾';
                });
            } else {
                const icon = _getFileIcon(entry.name);
                item.innerHTML = `${icon} ${_escHtml(entry.name)}`;
                item.classList.add('ws-tree-file');
                item.title = entry.path;
                container.appendChild(item);

                item.addEventListener('click', async () => {
                    if (callbacks?.openFile) {
                        try {
                            if (FS?.readFile) {
                                const result = await FS.readFile(entry.path);
                                if (result.success) {
                                    callbacks.openFile(entry.path, entry.name, result.content);
                                }
                            } else {
                                const content = await readBrowserText(entry.path);
                                if (typeof content === 'string') {
                                    callbacks.openFile(entry.path, entry.name, content);
                                }
                            }
                        } catch (err) {
                            _log(`Error abriendo ${entry.name}: ${err.message}`, 'error');
                        }
                    }
                });

                // Contextual: detect if this is a part file usable as cross-ref
                item.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    _showFileContextMenu(e, entry, rootPath, callbacks);
                });
            }
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §11 — References Section  
    // ═══════════════════════════════════════════════════════════════════════════

    function _renderReferencesSection() {
        const section = _el('div', 'ws-section');
        const header = _el('div', 'ws-section-header');
        header.innerHTML = `<span class="ws-section-chevron">▸</span> 🔗 REFERENCIAS ENTRE PROYECTOS <span class="ws-badge">${_references.length}</span>`;
        const content = _el('div', 'ws-section-content ws-collapsed');

        for (const ref of _references) {
            const entry = _el('div', 'ws-ref-entry');
            const typeIcon = ref.declared ? '📌' : '🔍';
            entry.innerHTML = `
                <span class="ws-ref-icon">${typeIcon}</span>
                <span class="ws-ref-from">${_escHtml(ref.sourceProject || ref.from || '?')}</span>
                <span class="ws-ref-arrow">→</span>
                <span class="ws-ref-to">${_escHtml(ref.targetProject || ref.to || '?')}</span>
                <span class="ws-ref-detail" title="${_escHtml(ref.reference || '')}">${_escHtml(_truncate(ref.reference || '', 30))}</span>
            `;
            content.appendChild(entry);
        }

        header.addEventListener('click', () => {
            content.classList.toggle('ws-collapsed');
            header.querySelector('.ws-section-chevron').textContent =
                content.classList.contains('ws-collapsed') ? '▸' : '▾';
        });

        section.append(header, content);
        return section;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §12 — Shared Parts Catalog
    // ═══════════════════════════════════════════════════════════════════════════

    function _renderPartsCatalog(callbacks) {
        const section = _el('div', 'ws-section');
        const catalog = getPartsCatalog();
        const totalParts = _sharedParts.length;

        const header = _el('div', 'ws-section-header');
        header.innerHTML = `<span class="ws-section-chevron">▸</span> 🧬 CATÁLOGO DE PARTES COMPARTIDAS <span class="ws-badge">${totalParts}</span>`;
        const content = _el('div', 'ws-section-content ws-collapsed');

        for (const [projectName, data] of Object.entries(catalog)) {
            const projGroup = _el('div', 'ws-catalog-project');
            const projHeader = _el('div', 'ws-catalog-project-header');
            projHeader.innerHTML = `
                <span class="ws-catalog-chevron">▸</span>
                <span class="ws-catalog-project-name">${_escHtml(projectName)}</span>
                <span class="ws-badge">${data.parts.length}</span>
                <span class="ws-catalog-types">${data.types.map(t => _partTypeIcon(t)).join(' ')}</span>
            `;
            const projContent = _el('div', 'ws-catalog-parts ws-collapsed');

            // Group by type within project
            const byType = {};
            for (const part of data.parts) {
                if (!byType[part.type]) byType[part.type] = [];
                byType[part.type].push(part);
            }

            for (const [type, parts] of Object.entries(byType)) {
                const typeHeader = _el('div', 'ws-catalog-type-header');
                typeHeader.innerHTML = `${_partTypeIcon(type)} ${type} (${parts.length})`;
                projContent.appendChild(typeHeader);

                for (const part of parts) {
                    const partEl = _el('div', 'ws-catalog-part');
                    partEl.innerHTML = `
                        <span class="ws-part-name">${_escHtml(part.name)}</span>
                        <span class="ws-part-file" title="${_escHtml(part.file)}">${_escHtml(part.relativePath)}</span>
                    `;
                    partEl.addEventListener('click', async () => {
                        if (callbacks?.openFile) {
                            try {
                                const result = await FS.readFile(part.file);
                                if (result.success) callbacks.openFile(part.file, part.name + '.bio', result.content);
                            } catch (_) {}
                        }
                    });
                    // Right-click to copy import statement
                    partEl.addEventListener('contextmenu', (e) => {
                        e.preventDefault();
                        const importStatement = `use ${part.project}/${part.relativePath.replace(/\\/g, '/').replace(/\.bio$/, '')}::${part.name};`;
                        navigator.clipboard.writeText(importStatement).then(() => {
                            _log(`Import copiado: ${importStatement}`, 'info');
                        }).catch(() => {});
                    });
                    projContent.appendChild(partEl);
                }
            }

            projHeader.addEventListener('click', () => {
                projContent.classList.toggle('ws-collapsed');
                projHeader.querySelector('.ws-catalog-chevron').textContent =
                    projContent.classList.contains('ws-collapsed') ? '▸' : '▾';
            });

            projGroup.append(projHeader, projContent);
            content.appendChild(projGroup);
        }

        header.addEventListener('click', () => {
            content.classList.toggle('ws-collapsed');
            header.querySelector('.ws-section-chevron').textContent =
                content.classList.contains('ws-collapsed') ? '▸' : '▾';
        });

        section.append(header, content);
        return section;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §13 — Dependency Graph Visualization
    // ═══════════════════════════════════════════════════════════════════════════

    function _renderDependencySection() {
        const section = _el('div', 'ws-section');
        const graph = buildDependencyGraph();
        const cycles = detectCircularDeps();

        const header = _el('div', 'ws-section-header');
        header.innerHTML = `<span class="ws-section-chevron">▸</span> 📊 GRAFO DE DEPENDENCIAS`;
        const content = _el('div', 'ws-section-content ws-collapsed');

        // Text-based graph representation
        const graphView = _el('div', 'ws-dep-graph');
        let graphHtml = '<div class="ws-dep-nodes">';

        for (const node of graph.nodes) {
            const roleIcon = { primary: '📁', library: '📚', shared: '🔗', reference: '📌', sandbox: '🧪' }[node.role] || '📂';
            const incoming = graph.edges.filter(e => e.to === node.id).length;
            const outgoing = graph.edges.filter(e => e.from === node.id).length;
            graphHtml += `
                <div class="ws-dep-node" data-id="${_escHtml(node.id)}">
                    <span class="ws-dep-node-icon">${roleIcon}</span>
                    <span class="ws-dep-node-name">${_escHtml(node.name)}</span>
                    <span class="ws-dep-node-parts">${node.partCount} partes</span>
                    <span class="ws-dep-node-edges">↓${incoming} ↑${outgoing}</span>
                </div>
            `;
        }
        graphHtml += '</div>';

        if (graph.edges.length > 0) {
            graphHtml += '<div class="ws-dep-edges">';
            for (const edge of graph.edges) {
                const typeLabel = { imports: 'importa de', extends: 'extiende', depends: 'depende de', shares: 'comparte con' }[edge.type] || edge.type;
                graphHtml += `
                    <div class="ws-dep-edge">
                        <span class="ws-dep-edge-from">${_escHtml(edge.from)}</span>
                        <span class="ws-dep-edge-type">${typeLabel}</span>
                        <span class="ws-dep-edge-to">${_escHtml(edge.to)}</span>
                        <span class="ws-dep-edge-count">(${edge.references.length} ref${edge.references.length !== 1 ? 's' : ''})</span>
                    </div>
                `;
            }
            graphHtml += '</div>';
        }

        if (cycles.length > 0) {
            graphHtml += '<div class="ws-dep-cycles">';
            graphHtml += '<div class="ws-dep-cycle-header">⚠️ Dependencias circulares detectadas:</div>';
            for (const cycle of cycles) {
                graphHtml += `<div class="ws-dep-cycle">${cycle.map(n => _escHtml(n)).join(' → ')}</div>`;
            }
            graphHtml += '</div>';
        }

        graphView.innerHTML = graphHtml;
        content.appendChild(graphView);

        // Add validation button
        const btnValidate = _elBtn('✅ Validar integridad', 'Verificar todas las referencias', async () => {
            const result = await validateReferences();
            if (result.valid && result.issues.length === 0) {
                _log('✅ Todas las referencias del workspace son válidas', 'success');
            } else {
                for (const issue of result.issues) {
                    _log(`${issue.severity === 'error' ? '❌' : '⚠️'} ${issue.message}`, issue.severity === 'error' ? 'error' : 'warn');
                }
            }
        });
        content.appendChild(btnValidate);

        header.addEventListener('click', () => {
            content.classList.toggle('ws-collapsed');
            header.querySelector('.ws-section-chevron').textContent =
                content.classList.contains('ws-collapsed') ? '▸' : '▾';
        });

        section.append(header, content);
        return section;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §14 — Settings Section
    // ═══════════════════════════════════════════════════════════════════════════

    function _renderSettingsSection() {
        const section = _el('div', 'ws-section');
        const header = _el('div', 'ws-section-header');
        header.innerHTML = '<span class="ws-section-chevron">▸</span> ⚙️ CONFIGURACIÓN DEL WORKSPACE';
        const content = _el('div', 'ws-section-content ws-collapsed');

        if (_workspace) {
            const settings = _workspace.settings || {};
            content.innerHTML = `
                <div class="ws-settings-grid">
                    <label class="ws-setting">
                        <input type="checkbox" ${settings.autoDetectReferences !== false ? 'checked' : ''} data-setting="autoDetectReferences" />
                        <span>Auto-detectar referencias entre proyectos</span>
                    </label>
                    <label class="ws-setting">
                        <input type="checkbox" ${settings.showCrossProjectParts ? 'checked' : ''} data-setting="showCrossProjectParts" />
                        <span>Mostrar partes de otros proyectos en IntelliSense</span>
                    </label>
                    <label class="ws-setting">
                        <input type="checkbox" ${settings.syncGitBranches ? 'checked' : ''} data-setting="syncGitBranches" />
                        <span>Sincronizar rama Git entre proyectos</span>
                    </label>
                    <div class="ws-setting-row">
                        <span>Organismo por defecto:</span>
                        <span class="ws-setting-value">${settings.defaultOrganism || '(por proyecto)'}</span>
                    </div>
                </div>
            `;

            content.querySelectorAll('input[data-setting]').forEach(input => {
                input.addEventListener('change', () => {
                    const key = input.dataset.setting;
                    _workspace.settings[key] = input.checked;
                    _dirty = true;
                    _emit('settings-changed');
                });
            });
        }

        header.addEventListener('click', () => {
            content.classList.toggle('ws-collapsed');
            header.querySelector('.ws-section-chevron').textContent =
                content.classList.contains('ws-collapsed') ? '▸' : '▾';
        });

        section.append(header, content);
        return section;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §15 — Dialogs
    // ═══════════════════════════════════════════════════════════════════════════

    function _showNewWorkspaceDialog(callbacks) {
        const overlay = _el('div', 'ws-modal-overlay');
        const dialog = _el('div', 'ws-modal-dialog');
        dialog.innerHTML = `
            <div class="ws-modal-header">Nuevo Workspace Multi-Proyecto</div>
            <div class="ws-modal-content">
                <div class="ws-field">
                    <label>Nombre del workspace:</label>
                    <input type="text" id="ws-dlg-name" class="ws-input" placeholder="Mi Workspace SynBio" />
                </div>
                <div class="ws-field">
                    <label>Descripción:</label>
                    <input type="text" id="ws-dlg-desc" class="ws-input" placeholder="Workspace para proyecto de toggle switch + plasmid library" />
                </div>
                <div class="ws-field">
                    <label>Carpetas del workspace:</label>
                    <div id="ws-dlg-folders" class="ws-dlg-folder-list"></div>
                    <button class="ws-btn-secondary" id="ws-dlg-add-folder">+ Agregar carpeta</button>
                </div>
                <div class="ws-modal-actions">
                    <button class="ws-btn-primary" id="ws-dlg-create">Crear Workspace</button>
                    <button class="ws-btn-cancel" id="ws-dlg-cancel">Cancelar</button>
                </div>
            </div>
        `;
        overlay.appendChild(dialog);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);

        const folderList = dialog.querySelector('#ws-dlg-folders');
        const dlgFolders = [];

        function renderFolderList() {
            folderList.innerHTML = '';
            dlgFolders.forEach((f, i) => {
                const row = _el('div', 'ws-dlg-folder-row');
                row.innerHTML = `
                    <span class="ws-dlg-folder-path">${_escHtml(_basename(f.path))}</span>
                    <select class="ws-select-small" data-idx="${i}">
                        <option value="primary" ${f.role === 'primary' ? 'selected' : ''}>📁 Primario</option>
                        <option value="library" ${f.role === 'library' ? 'selected' : ''}>📚 Librería</option>
                        <option value="shared" ${f.role === 'shared' ? 'selected' : ''}>🔗 Compartido</option>
                        <option value="reference" ${f.role === 'reference' ? 'selected' : ''}>📌 Referencia</option>
                        <option value="sandbox" ${f.role === 'sandbox' ? 'selected' : ''}>🧪 Sandbox</option>
                    </select>
                    <button class="ws-btn-icon ws-dlg-remove-folder" data-idx="${i}">🗑️</button>
                `;
                folderList.appendChild(row);
            });
            folderList.querySelectorAll('select').forEach(sel => {
                sel.addEventListener('change', () => {
                    dlgFolders[parseInt(sel.dataset.idx)].role = sel.value;
                });
            });
            folderList.querySelectorAll('.ws-dlg-remove-folder').forEach(btn => {
                btn.addEventListener('click', () => {
                    dlgFolders.splice(parseInt(btn.dataset.idx), 1);
                    renderFolderList();
                });
            });
        }

        dialog.querySelector('#ws-dlg-add-folder').addEventListener('click', async () => {
            if (hasNativeDialogs()) {
                const result = await FS.showOpenDialog({ properties: ['openDirectory'] });
                if (!result.canceled && result.filePaths?.[0]) {
                    dlgFolders.push({ path: result.filePaths[0], role: 'primary' });
                    renderFolderList();
                }
                return;
            }

            const bi = browserImport();
            const files = await bi?.requestFiles?.('browserWorkspaceNewRootInput', { directory: true });
            if (files?.length) {
                const registration = bi.registerFiles(files, { directory: true });
                dlgFolders.push({ path: registration.rootPath, name: registration.rootLabel, role: 'primary' });
                renderFolderList();
            }
        });

        dialog.querySelector('#ws-dlg-create').addEventListener('click', async () => {
            const name = dialog.querySelector('#ws-dlg-name').value.trim();
            const desc = dialog.querySelector('#ws-dlg-desc').value.trim();
            if (!name) { _log('Escribe un nombre para el workspace', 'warn'); return; }
            if (dlgFolders.length === 0) { _log('Agrega al menos una carpeta', 'warn'); return; }

            let savePath = name.replace(/\s+/g, '-').toLowerCase() + WS_EXTENSION;
            if (FS?.showSaveDialog) {
                const saveResult = await FS.showSaveDialog({
                    filters: [{ name: 'SynBio Workspace', extensions: ['synbio-workspace'] }],
                    defaultPath: savePath,
                });
                if (saveResult.canceled || !saveResult.filePath) return;
                savePath = saveResult.filePath;
            }

            const folders = dlgFolders.map(f => ({
                path: f.path,
                name: _basename(f.path),
                role: f.role,
            }));

            const result = await create(savePath, { name, description: desc, folders });
            if (result.success) {
                overlay.remove();
                if (callbacks?.onWorkspaceOpened) callbacks.onWorkspaceOpened(result);
            }
        });

        dialog.querySelector('#ws-dlg-cancel').addEventListener('click', () => overlay.remove());
        setTimeout(() => dialog.querySelector('#ws-dlg-name')?.focus(), 50);
    }

    async function _triggerOpenWorkspace(callbacks) {
        if (hasNativeDialogs()) {
            const result = await FS.showOpenDialog({
                filters: [{ name: 'SynBio Workspace', extensions: ['synbio-workspace'] }],
                properties: ['openFile'],
            });
            if (!result.canceled && result.filePaths?.[0]) {
                const openResult = await open(result.filePaths[0]);
                if (openResult.success && callbacks?.onWorkspaceOpened) {
                    callbacks.onWorkspaceOpened(openResult);
                }
            }
            return;
        }

        const bi = browserImport();
        const files = await bi?.requestFiles?.('browserOpenWorkspaceInput', {
            accept: '.synbio-workspace,.json',
            multiple: false,
        });
        if (!files?.length) return;
        const registration = bi.registerFiles(files);
        const openResult = await open(registration.paths[0]);
        if (openResult.success && callbacks?.onWorkspaceOpened) {
            callbacks.onWorkspaceOpened(openResult);
        }
    }

    function _showRoleDialog(root, onDone) {
        const overlay = _el('div', 'ws-modal-overlay');
        const dialog = _el('div', 'ws-modal-dialog ws-modal-small');
        const folderEntry = _workspace?.folders.find(f => _normPath(f.path) === _normPath(root.path));
        const currentRole = folderEntry?.role || 'primary';

        dialog.innerHTML = `
            <div class="ws-modal-header">Cambiar Rol: ${_escHtml(root.name)}</div>
            <div class="ws-modal-content">
                <div class="ws-role-options">
                    <label class="ws-role-option ${currentRole === 'primary' ? 'ws-role-selected' : ''}">
                        <input type="radio" name="ws-role" value="primary" ${currentRole === 'primary' ? 'checked' : ''} />
                        <span>📁 Primario</span>
                        <small>Proyecto principal del workspace</small>
                    </label>
                    <label class="ws-role-option ${currentRole === 'library' ? 'ws-role-selected' : ''}">
                        <input type="radio" name="ws-role" value="library" ${currentRole === 'library' ? 'checked' : ''} />
                        <span>📚 Librería</span>
                        <small>Colección de partes reutilizables (plasmid library, parts collection)</small>
                    </label>
                    <label class="ws-role-option ${currentRole === 'shared' ? 'ws-role-selected' : ''}">
                        <input type="radio" name="ws-role" value="shared" ${currentRole === 'shared' ? 'checked' : ''} />
                        <span>🔗 Compartido</span>
                        <small>Módulos compartidos entre proyectos</small>
                    </label>
                    <label class="ws-role-option ${currentRole === 'reference' ? 'ws-role-selected' : ''}">
                        <input type="radio" name="ws-role" value="reference" ${currentRole === 'reference' ? 'checked' : ''} />
                        <span>📌 Referencia</span>
                        <small>Proyecto de solo lectura como referencia</small>
                    </label>
                    <label class="ws-role-option ${currentRole === 'sandbox' ? 'ws-role-selected' : ''}">
                        <input type="radio" name="ws-role" value="sandbox" ${currentRole === 'sandbox' ? 'checked' : ''} />
                        <span>🧪 Sandbox</span>
                        <small>Espacio experimental / pruebas</small>
                    </label>
                </div>
                <div class="ws-modal-actions">
                    <button class="ws-btn-primary" id="ws-role-ok">Aplicar</button>
                    <button class="ws-btn-cancel" id="ws-role-cancel">Cancelar</button>
                </div>
            </div>
        `;
        overlay.appendChild(dialog);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);

        dialog.querySelector('#ws-role-ok').addEventListener('click', () => {
            const selected = dialog.querySelector('input[name="ws-role"]:checked')?.value;
            if (selected) {
                updateRoot(root.path, { role: selected });
                overlay.remove();
                if (onDone) onDone();
            }
        });
        dialog.querySelector('#ws-role-cancel').addEventListener('click', () => overlay.remove());
    }

    function _showFileContextMenu(e, entry, rootPath, callbacks) {
        const existing = document.querySelector('.ws-context-menu');
        if (existing) existing.remove();

        const menu = _el('div', 'ws-context-menu');
        menu.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;z-index:10000;`;

        const isBioFile = /\.(bio|fasta|fa|gb|gbk|sbol)$/i.test(entry.name);
        const items = [
            { label: '📝 Abrir', action: async () => {
                if (callbacks?.openFile) {
                    const result = await FS.readFile(entry.path);
                    if (result.success) callbacks.openFile(entry.path, entry.name, result.content);
                }
            }},
        ];

        if (isBioFile) {
            items.push({ label: '📋 Copiar import', action: () => {
                const projectName = _basename(rootPath);
                const relPath = entry.path.replace(rootPath, '').replace(/\\/g, '/').replace(/^\//, '').replace(/\.bio$/, '');
                const importStr = `use ${projectName}/${relPath};`;
                navigator.clipboard.writeText(importStr).then(() => {
                    _log(`Import copiado: ${importStr}`, 'info');
                }).catch(() => {});
            }});
            items.push({ label: '🔗 Crear referencia', action: () => {
                _showAddReferenceDialog(rootPath, entry);
            }});
        }

        for (const item of items) {
            const el = _el('div', 'ws-context-item');
            el.textContent = item.label;
            el.addEventListener('click', () => { menu.remove(); item.action(); });
            menu.appendChild(el);
        }

        document.body.appendChild(menu);
        const closeMenu = (ev) => {
            if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', closeMenu); }
        };
        setTimeout(() => document.addEventListener('click', closeMenu), 10);
    }

    function _showAddReferenceDialog(fromRootPath, entry) {
        const fromProject = _basename(fromRootPath);
        const otherRoots = _roots.filter(r => _normPath(r.path) !== _normPath(fromRootPath));
        if (otherRoots.length === 0) {
            _log('No hay otros proyectos en el workspace para referenciar', 'warn');
            return;
        }

        const overlay = _el('div', 'ws-modal-overlay');
        const dialog = _el('div', 'ws-modal-dialog ws-modal-small');
        dialog.innerHTML = `
            <div class="ws-modal-header">Crear Referencia</div>
            <div class="ws-modal-content">
                <div class="ws-field">
                    <label>Desde: <strong>${_escHtml(fromProject)}</strong></label>
                </div>
                <div class="ws-field">
                    <label>Hacia:</label>
                    <select id="ws-ref-target" class="ws-input">
                        ${otherRoots.map(r => `<option value="${_escHtml(r.name)}">${_escHtml(r.name)}</option>`).join('')}
                    </select>
                </div>
                <div class="ws-field">
                    <label>Tipo:</label>
                    <select id="ws-ref-type" class="ws-input">
                        <option value="imports">Importa partes de</option>
                        <option value="extends">Extiende diseño de</option>
                        <option value="depends">Depende de build de</option>
                        <option value="shares">Comparte bidireccionalmente con</option>
                    </select>
                </div>
                <div class="ws-field">
                    <label>Partes específicas (opcional, separadas por coma):</label>
                    <input type="text" id="ws-ref-parts" class="ws-input" placeholder="partA, partB" />
                </div>
                <div class="ws-modal-actions">
                    <button class="ws-btn-primary" id="ws-ref-ok">Crear</button>
                    <button class="ws-btn-cancel" id="ws-ref-cancel">Cancelar</button>
                </div>
            </div>
        `;
        overlay.appendChild(dialog);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);

        dialog.querySelector('#ws-ref-ok').addEventListener('click', () => {
            const to = dialog.querySelector('#ws-ref-target').value;
            const type = dialog.querySelector('#ws-ref-type').value;
            const partsStr = dialog.querySelector('#ws-ref-parts').value.trim();
            const parts = partsStr ? partsStr.split(',').map(s => s.trim()).filter(Boolean) : [];
            addReference(fromProject, to, type, parts);
            _log(`Referencia creada: ${fromProject} → ${to} (${type})`, 'success');
            overlay.remove();
        });
        dialog.querySelector('#ws-ref-cancel').addEventListener('click', () => overlay.remove());
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §16 — Recent Workspaces
    // ═══════════════════════════════════════════════════════════════════════════

    function _addToRecent(wsPath, name) {
        try {
            let recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
            recent = recent.filter(r => r.path !== wsPath);
            recent.unshift({ path: wsPath, name, timestamp: Date.now() });
            if (recent.length > MAX_RECENT) recent = recent.slice(0, MAX_RECENT);
            localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
        } catch (_) {}
    }

    function getRecentWorkspaces() {
        try {
            return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
        } catch (_) { return []; }
    }

    function _renderRecentWorkspaces() {
        const recent = getRecentWorkspaces();
        if (recent.length === 0) return '';
        let html = '<div class="ws-recent-section">';
        html += '<div class="ws-recent-header">Workspaces recientes:</div>';
        for (const r of recent) {
            const time = new Date(r.timestamp);
            html += `<button class="ws-recent-item" data-ws-path="${_escHtml(r.path)}" title="${_escHtml(r.path)}">
                <span class="ws-recent-name">📦 ${_escHtml(r.name)}</span>
                <span class="ws-recent-time">${_relativeTime(time)}</span>
            </button>`;
        }
        html += '</div>';
        return html;
    }

    function _wireRecentButtons(container, callbacks) {
        container.querySelectorAll('.ws-recent-item').forEach(btn => {
            btn.addEventListener('click', async () => {
                const wsPath = btn.dataset.wsPath;
                if (wsPath) {
                    const result = await open(wsPath);
                    if (result.success && callbacks?.onWorkspaceOpened) {
                        callbacks.onWorkspaceOpened(result);
                    }
                }
            });
        });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §17 — Internal Helpers
    // ═══════════════════════════════════════════════════════════════════════════

    async function _resolveRoots() {
        if (!_workspace || !_workspace.folders.length) {
            _roots = [];
            return;
        }
        if (!FS?.workspaceResolve) {
            _roots = [];
            for (const folder of _workspace.folders) {
                const path = folder.path;
                const exists = isBrowserPath(path) && !!browserImport()?.hasRoot?.(path);
                let projectManifest = null;
                if (exists) {
                    const manifestText = await readBrowserText(`${path}/project.synbio`);
                    if (manifestText) {
                        try { projectManifest = JSON.parse(manifestText); } catch { projectManifest = null; }
                    }
                }
                _roots.push({
                    path,
                    name: folder.name || projectManifest?.name || _basename(path),
                    exists,
                    hasProject: !!projectManifest,
                    projectManifest,
                });
            }
            return;
        }
        const result = await FS.workspaceResolve(_workspace.folders);
        if (result.success) {
            _roots = result.roots;
        }
    }

    function _deduplicateRefs(refs) {
        const seen = new Set();
        return refs.filter(r => {
            const key = `${r.sourceProject}|${r.targetProject}|${r.reference}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    function _el(tag, cls) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        return e;
    }

    function _elBtn(text, title, onclick) {
        const btn = _el('button', 'ws-btn');
        btn.innerHTML = text;
        btn.title = title;
        btn.addEventListener('click', (e) => { e.stopPropagation(); onclick(e); });
        return btn;
    }

    function _basename(filepath) {
        return (filepath || '').replace(/\\/g, '/').split('/').pop() || filepath;
    }

    function _normPath(p) {
        return (p || '').replace(/\\/g, '/').toLowerCase();
    }

    function _escHtml(text) {
        if (!text) return '';
        return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function _truncate(str, len) {
        return str.length > len ? str.substring(0, len - 3) + '...' : str;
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
        return date.toLocaleDateString();
    }

    function _getDirIcon(name) {
        if (/^(src|lib|source)$/i.test(name)) return '📁';
        if (/^(parts|components)$/i.test(name)) return '🧬';
        if (/^(circuits)$/i.test(name)) return '⚡';
        if (/^(experiments|exp)$/i.test(name)) return '🔬';
        if (/^(simulations|sim)$/i.test(name)) return '📊';
        if (/^(protocols)$/i.test(name)) return '📋';
        if (/^(data)$/i.test(name)) return '💾';
        if (/^(docs|documentation)$/i.test(name)) return '📝';
        if (/^(build|dist|out)$/i.test(name)) return '📦';
        if (/^(test|tests|__tests__)$/i.test(name)) return '🧪';
        return '📂';
    }

    function _getFileIcon(name) {
        const ext = name.split('.').pop().toLowerCase();
        const icons = {
            bio: '🧬', fasta: '🧬', fa: '🧬', gb: '📋', gbk: '📋',
            sbol: '🔗', xml: '📄', json: '{}', js: '⚡', ts: '💠',
            py: '🐍', rs: '🦀', html: '🌐', css: '🎨', md: '📝', txt: '📄',
            toml: '⚙️', yaml: '⚙️', yml: '⚙️', lock: '🔒', synbio: '🧬',
        };
        return icons[ext] || '📄';
    }

    function _partTypeIcon(type) {
        const icons = {
            part: '🧩', module: '📦', circuit: '⚡', plasmid: '🔄',
            gene: '🧬', promoter: '➡️', protein: '🔵',
            terminator: '⬛', rbs: '🟢', reporter: '💡',
            resistance: '🛡️', origin: '⭕', vector: '🔄',
        };
        return icons[type] || '🧩';
    }

    function _log(msg, level = 'info') {
        if (typeof window._synbioLog === 'function') {
            window._synbioLog(msg, level);
        } else if (typeof window.log === 'function') {
            window.log(msg, level);
        } else {
            console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](`[Workspace] ${msg}`);
        }
    }

    function _emit(event) {
        for (const fn of _listeners) {
            try { fn(event); } catch (_) {}
        }
    }

    function onEvent(fn) {
        _listeners.push(fn);
        return () => { _listeners = _listeners.filter(f => f !== fn); };
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // §18 — CSS Injection
    // ═══════════════════════════════════════════════════════════════════════════

    function _injectStyles() {
        if (document.getElementById('synbio-workspace-styles')) return;
        const style = document.createElement('style');
        style.id = 'synbio-workspace-styles';
        style.textContent = `
/* ═══ SynBio Workspace Engine Styles ═══ */

/* Header */
.ws-header { padding: 8px; border-bottom: 1px solid var(--border, #333); }
.ws-title { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
.ws-name { font-weight: 600; font-size: 13px; }
.ws-badge {
    background: var(--accent, #89b4fa); color: #1e1e2e;
    border-radius: 8px; padding: 0 6px; font-size: 10px; font-weight: 700;
}
.ws-dirty-dot { color: #f9e2af; font-size: 16px; }
.ws-header-actions { display: flex; gap: 4px; }
.ws-btn-icon {
    background: transparent; border: 1px solid var(--border, #45475a);
    color: var(--fg, #cdd6f4); border-radius: 3px; padding: 2px 6px;
    cursor: pointer; font-size: 11px;
}
.ws-btn-icon:hover { background: var(--btn-hover, #45475a); }

/* Root sections */
.ws-root-section { border-bottom: 1px solid var(--border, #333); }
.ws-root-section.ws-root-missing { opacity: 0.6; }
.ws-root-header {
    display: flex; align-items: center; gap: 4px; padding: 6px 8px;
    cursor: pointer; font-size: 12px; user-select: none;
}
.ws-root-header:hover { background: var(--hover, #313244); }
.ws-root-chevron { font-size: 10px; min-width: 12px; color: var(--fg-muted, #6c7086); }
.ws-root-icon { min-width: 16px; text-align: center; }
.ws-root-name { flex: 1; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ws-project-badge { font-size: 10px; }
.ws-missing-badge { color: #f38ba8; font-size: 10px; }
.ws-root-role {
    font-size: 9px; color: var(--fg-muted, #6c7086); text-transform: uppercase;
    letter-spacing: 0.5px; padding: 0 4px; border: 1px solid var(--border, #45475a);
    border-radius: 3px;
}
.ws-root-content { padding: 0 0 0 8px; }
.ws-root-actions { display: flex; gap: 4px; padding: 4px 0; flex-wrap: wrap; }
.ws-collapsed { display: none !important; }

/* File tree */
.ws-root-tree { }
.ws-tree-item {
    padding: 2px 8px; cursor: pointer; font-size: 12px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ws-tree-item:hover { background: var(--hover, #313244); }
.ws-tree-dir { font-weight: 500; }
.ws-tree-file { color: var(--fg, #cdd6f4); }
.ws-tree-chevron { font-size: 9px; color: var(--fg-muted, #6c7086); }
.ws-tree-children { }
.ws-tree-error { color: #f38ba8; font-size: 11px; padding: 4px 8px; font-style: italic; }

/* Buttons */
.ws-btn {
    background: var(--btn-bg, #313244); color: var(--fg, #cdd6f4);
    border: 1px solid var(--border, #45475a); border-radius: 3px;
    padding: 3px 8px; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.ws-btn:hover { background: var(--btn-hover, #45475a); }
.ws-btn-primary {
    background: var(--accent, #89b4fa); color: #1e1e2e;
    border: none; border-radius: 4px; padding: 6px 16px; font-weight: 600; cursor: pointer;
}
.ws-btn-primary:hover { background: #74c7ec; }
.ws-btn-secondary {
    background: transparent; color: var(--accent, #89b4fa);
    border: 1px solid var(--accent, #89b4fa); border-radius: 4px;
    padding: 6px 16px; cursor: pointer;
}
.ws-btn-secondary:hover { background: rgba(137, 180, 250, 0.1); }
.ws-btn-cancel {
    background: transparent; color: var(--fg, #cdd6f4);
    padding: 6px 16px; border-radius: 4px; border: 1px solid var(--border, #45475a); cursor: pointer;
}

/* Sections */
.ws-section { border-top: 1px solid var(--border, #333); }
.ws-section-header {
    display: flex; align-items: center; gap: 6px; padding: 6px 8px;
    font-size: 11px; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.5px; color: var(--fg-muted, #a6adc8);
    cursor: pointer; user-select: none;
}
.ws-section-header:hover { background: var(--hover, #181825); }
.ws-section-chevron { font-size: 9px; min-width: 10px; }
.ws-section-content { padding: 0 8px 8px; }

/* References */
.ws-ref-entry {
    display: flex; align-items: center; gap: 4px; padding: 3px 0;
    font-size: 11px;
}
.ws-ref-icon { min-width: 16px; text-align: center; }
.ws-ref-from { color: var(--accent, #89b4fa); font-weight: 600; }
.ws-ref-arrow { color: var(--fg-muted, #6c7086); }
.ws-ref-to { color: #a6e3a1; font-weight: 600; }
.ws-ref-detail { color: var(--fg-muted, #6c7086); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Parts catalog */
.ws-catalog-project { margin-bottom: 4px; }
.ws-catalog-project-header {
    display: flex; align-items: center; gap: 6px; padding: 3px 0;
    font-size: 11px; cursor: pointer;
}
.ws-catalog-project-header:hover { background: var(--hover, #313244); }
.ws-catalog-chevron { font-size: 9px; min-width: 10px; color: var(--fg-muted, #6c7086); }
.ws-catalog-project-name { font-weight: 600; }
.ws-catalog-types { font-size: 10px; }
.ws-catalog-parts { padding-left: 12px; }
.ws-catalog-type-header {
    font-size: 10px; font-weight: 600; color: var(--fg-muted, #a6adc8);
    padding: 2px 0; text-transform: capitalize;
}
.ws-catalog-part {
    display: flex; align-items: center; gap: 8px; padding: 2px 0;
    font-size: 11px; cursor: pointer;
}
.ws-catalog-part:hover { background: var(--hover, #313244); }
.ws-part-name { font-weight: 500; color: var(--fg, #cdd6f4); }
.ws-part-file { color: var(--fg-muted, #6c7086); font-size: 10px; overflow: hidden; text-overflow: ellipsis; }

/* Dependency graph */
.ws-dep-graph { font-size: 11px; }
.ws-dep-nodes { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; }
.ws-dep-node {
    display: flex; align-items: center; gap: 6px; padding: 4px 8px;
    background: var(--input-bg, #181825); border-radius: 4px;
    border-left: 3px solid var(--accent, #89b4fa);
}
.ws-dep-node-icon { min-width: 16px; }
.ws-dep-node-name { font-weight: 600; flex: 1; }
.ws-dep-node-parts { color: var(--fg-muted, #6c7086); font-size: 10px; }
.ws-dep-node-edges { color: var(--fg-muted, #585b70); font-size: 10px; font-family: monospace; }
.ws-dep-edges { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; }
.ws-dep-edge {
    display: flex; align-items: center; gap: 6px; padding: 2px 8px;
    font-size: 11px;
}
.ws-dep-edge-from { color: var(--accent, #89b4fa); font-weight: 500; }
.ws-dep-edge-type { color: var(--fg-muted, #6c7086); font-style: italic; }
.ws-dep-edge-to { color: #a6e3a1; font-weight: 500; }
.ws-dep-edge-count { color: var(--fg-muted, #585b70); font-size: 10px; }
.ws-dep-cycles { margin-top: 8px; padding: 8px; background: rgba(243, 139, 168, 0.1); border-radius: 4px; }
.ws-dep-cycle-header { color: #f38ba8; font-weight: 600; margin-bottom: 4px; }
.ws-dep-cycle { color: #f38ba8; font-size: 10px; font-family: monospace; }

/* Settings */
.ws-settings-grid { display: flex; flex-direction: column; gap: 6px; }
.ws-setting {
    display: flex; align-items: center; gap: 6px; font-size: 12px;
    cursor: pointer;
}
.ws-setting input[type="checkbox"] { accent-color: var(--accent, #89b4fa); }
.ws-setting-row {
    display: flex; align-items: center; gap: 8px; font-size: 12px;
    padding: 2px 0;
}
.ws-setting-value { color: var(--fg-muted, #a6adc8); font-style: italic; }

/* Placeholder */
.ws-placeholder {
    padding: 30px 16px; text-align: center; color: var(--fg-muted, #a6adc8);
}
.ws-placeholder-icon { font-size: 32px; margin-bottom: 8px; }
.ws-placeholder-title { font-size: 14px; font-weight: 600; margin-bottom: 4px; }
.ws-placeholder-desc { font-size: 12px; color: var(--fg-muted, #6c7086); margin-bottom: 16px; }
.ws-placeholder-actions { display: flex; gap: 8px; justify-content: center; margin-bottom: 16px; }
.ws-recent-section { margin-top: 12px; text-align: left; }
.ws-recent-header { font-size: 11px; font-weight: 600; color: var(--fg-muted, #6c7086); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px; }
.ws-recent-item {
    display: flex; justify-content: space-between; align-items: center;
    width: 100%; padding: 4px 8px; background: transparent; border: none;
    color: var(--fg, #cdd6f4); font-size: 12px; cursor: pointer;
    text-align: left; border-radius: 3px;
}
.ws-recent-item:hover { background: var(--hover, #313244); }
.ws-recent-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ws-recent-time { color: var(--fg-muted, #585b70); font-size: 10px; white-space: nowrap; }

/* Modals */
.ws-modal-overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,0.6); z-index: 10000;
    display: flex; align-items: center; justify-content: center;
}
.ws-modal-dialog {
    background: var(--bg, #1e1e2e); border: 1px solid var(--border, #45475a);
    border-radius: 8px; min-width: 460px; max-width: 600px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.5);
}
.ws-modal-dialog.ws-modal-small { min-width: 380px; max-width: 460px; }
.ws-modal-header {
    padding: 12px 16px; font-size: 14px; font-weight: 600;
    border-bottom: 1px solid var(--border, #333);
}
.ws-modal-content { padding: 16px; }
.ws-modal-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; }
.ws-field { margin-bottom: 12px; }
.ws-field label { display: block; font-size: 11px; color: var(--fg-muted, #a6adc8); margin-bottom: 4px; }
.ws-input, .ws-select-small {
    width: 100%; box-sizing: border-box; background: var(--input-bg, #181825);
    color: var(--fg, #cdd6f4); border: 1px solid var(--border, #45475a);
    border-radius: 4px; padding: 6px 8px; font-size: 12px; font-family: inherit;
}
.ws-input:focus { border-color: var(--accent, #89b4fa); outline: none; }
.ws-select-small { width: auto; padding: 2px 6px; font-size: 11px; }
.ws-dlg-folder-list { margin-bottom: 8px; max-height: 200px; overflow-y: auto; }
.ws-dlg-folder-row {
    display: flex; align-items: center; gap: 6px; padding: 4px 0;
    border-bottom: 1px solid var(--border, #21262d); font-size: 12px;
}
.ws-dlg-folder-path { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ws-dlg-remove-folder {
    background: none; border: none; color: #f38ba8; cursor: pointer; font-size: 12px;
}

/* Role dialog */
.ws-role-options { display: flex; flex-direction: column; gap: 6px; }
.ws-role-option {
    display: flex; flex-direction: column; gap: 2px; padding: 8px 12px;
    border: 1px solid var(--border, #45475a); border-radius: 6px; cursor: pointer;
}
.ws-role-option:hover { background: var(--hover, #313244); }
.ws-role-option.ws-role-selected, .ws-role-option:has(input:checked) {
    border-color: var(--accent, #89b4fa); background: rgba(137, 180, 250, 0.08);
}
.ws-role-option input[type="radio"] { display: none; }
.ws-role-option span { font-size: 13px; font-weight: 500; }
.ws-role-option small { font-size: 11px; color: var(--fg-muted, #6c7086); }

/* Context menu */
.ws-context-menu {
    background: var(--bg, #1c2128); border: 1px solid var(--border, #30363d);
    border-radius: 6px; padding: 4px 0; min-width: 180px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.4);
}
.ws-context-item {
    padding: 6px 14px; font-size: 12px; cursor: pointer;
    color: var(--fg, #cdd6f4);
}
.ws-context-item:hover { background: var(--hover, #313244); }
        `;
        document.head.appendChild(style);
    }

    _injectStyles();

    // ═══════════════════════════════════════════════════════════════════════════
    // §19 — Public API
    // ═══════════════════════════════════════════════════════════════════════════

    return {
        // Lifecycle
        create,
        open,
        save,
        close,

        // Root management
        addRoot,
        removeRoot,
        updateRoot,
        reorderRoots,

        // Cross-project references
        scanAllReferences,
        addReference,
        removeReference,
        validateReferences,

        // Shared parts
        scanAllParts,
        getParts,
        getPartsCatalog,

        // Dependency graph
        buildDependencyGraph,
        detectCircularDeps,

        // Validation
        validateWorkspace,

        // Rendering
        renderExplorer,

        // Events
        onEvent,

        // Recent
        getRecentWorkspaces,

        // Getters
        get workspace()   { return _workspace; },
        get wsPath()      { return _wsPath; },
        get roots()       { return _roots; },
        get references()  { return _references; },
        get sharedParts() { return _sharedParts; },
        get isDirty()     { return _dirty; },
        get isOpen()      { return !!_workspace; },
    };
})();
