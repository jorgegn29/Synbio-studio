// ============================================================================
// SynBio Studio — Preload Script (Secure IPC Bridge)
// ============================================================================
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('synbio', {
    proteinDesignRuntime: () => ipcRenderer.invoke('protein-design-runtime'),
    proteinDesignChoosePython: () => ipcRenderer.invoke('protein-design-python'),
    proteinDesignRun: (request) => ipcRenderer.invoke('protein-design-run', request),
    proteinDesignCancel: () => ipcRenderer.invoke('protein-design-cancel'),
    // File operations
    readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
    writeFile: (filePath, content) => ipcRenderer.invoke('write-file', filePath, content),
    sequenceInspect: (filePath) => ipcRenderer.invoke('sequence-inspect', filePath),
    sequenceEnsureIndexed: (filePath) => ipcRenderer.invoke('sequence-ensure-indexed', filePath),
    sequenceGetWindow: (filePath, start, length) => ipcRenderer.invoke('sequence-get-window', filePath, start, length),
    sequenceGetWindowShared: (filePath, start, length) => ipcRenderer.invoke('sequence-get-window-shared', filePath, start, length),
    sequenceSearch: (filePath, query, maxResults) => ipcRenderer.invoke('sequence-search', filePath, query, maxResults),
    listDirectory: (dirPath) => ipcRenderer.invoke('list-directory', dirPath),
    listDirectoryRecursive: (dirPath, depth) => ipcRenderer.invoke('list-directory-recursive', dirPath, depth),
    createFile: (filePath, content) => ipcRenderer.invoke('create-file', filePath, content),
    deleteFile: (filePath) => ipcRenderer.invoke('delete-file', filePath),
    renameFile: (oldPath, newPath) => ipcRenderer.invoke('rename-file', oldPath, newPath),
    getFileStat: (filePath) => ipcRenderer.invoke('get-file-stat', filePath),
    showSaveDialog: (options) => ipcRenderer.invoke('show-save-dialog', options),
    showOpenDialog: (options) => ipcRenderer.invoke('show-open-dialog', options),
    loadExtensionPackageFromFile: (filePath) => ipcRenderer.invoke('load-extension-package-from-file', filePath),
    loadExtensionPackageFromUrl: (url) => ipcRenderer.invoke('load-extension-package-from-url', url),
    experimentalDataUpsertProtocol: (protocol) => ipcRenderer.invoke('experimental-data-upsert-protocol', protocol),
    experimentalDataListProtocols: () => ipcRenderer.invoke('experimental-data-list-protocols'),
    experimentalDataGetProtocol: (protocolId) => ipcRenderer.invoke('experimental-data-get-protocol', protocolId),
    experimentalDataDeleteProtocol: (protocolId) => ipcRenderer.invoke('experimental-data-delete-protocol', protocolId),
    experimentalDataUpsertDesignReview: (review) => ipcRenderer.invoke('experimental-data-upsert-design-review', review),
    experimentalDataListDesignReviews: () => ipcRenderer.invoke('experimental-data-list-design-reviews'),
    experimentalDataGetDesignReview: (reviewId) => ipcRenderer.invoke('experimental-data-get-design-review', reviewId),
    experimentalDataDeleteDesignReview: (reviewId) => ipcRenderer.invoke('experimental-data-delete-design-review', reviewId),
    collaborationGetSession: () => ipcRenderer.invoke('collaboration-get-session'),
    collaborationSaveSession: (sessionPatch) => ipcRenderer.invoke('collaboration-save-session', sessionPatch),
    collaborationGetRoomState: (roomId) => ipcRenderer.invoke('collaboration-get-room-state', roomId),
    collaborationSaveRoomState: (roomId, roomStatePatch) => ipcRenderer.invoke('collaboration-save-room-state', roomId, roomStatePatch),
    experimentalDataSearch: (query, options) => ipcRenderer.invoke('experimental-data-search', query, options),
    experimentalDataExportISA: (protocolId, outputPath) => ipcRenderer.invoke('experimental-data-export-isa', protocolId, outputPath),
    experimentalDataStats: () => ipcRenderer.invoke('experimental-data-stats'),
    experimentalDataListInventory: (options) => ipcRenderer.invoke('experimental-data-list-inventory', options),
    experimentalDataUpsertInventoryBatch: (batch) => ipcRenderer.invoke('experimental-data-upsert-inventory-batch', batch),
    experimentalDataRecordInventoryUsage: (usage) => ipcRenderer.invoke('experimental-data-record-inventory-usage', usage),
    experimentalDataInventoryTraceability: (batchId) => ipcRenderer.invoke('experimental-data-inventory-traceability', batchId),
    experimentalDataInventoryAlerts: (daysAhead) => ipcRenderer.invoke('experimental-data-inventory-alerts', daysAhead),
    experimentalDataInventoryDashboard: (daysAhead) => ipcRenderer.invoke('experimental-data-inventory-dashboard', daysAhead),

    // App info
    getAppInfo: () => ipcRenderer.invoke('get-app-info'),
    getLspStatus: () => ipcRenderer.invoke('get-lsp-status'),
    getDisplayProfile: () => ipcRenderer.invoke('get-display-profile'),
    setWindowTitle: (title) => ipcRenderer.invoke('set-window-title', title),
    onDisplayProfileChanged: (callback) => ipcRenderer.on('display:profile-changed', (_event, profile) => callback(profile)),
    telemetryGetState: () => ipcRenderer.invoke('telemetry:get-state'),
    telemetryUpdateConsent: (nextState) => ipcRenderer.invoke('telemetry:update-consent', nextState),
    telemetryTrackEvent: (eventName, payload) => ipcRenderer.invoke('telemetry:track-event', eventName, payload),
    telemetryReportError: (context, errorLike, extras) => ipcRenderer.invoke('telemetry:report-error', context, errorLike, extras),

    // ── Security / data-at-rest vault ──────────────────────────────────
    securityGetStatus:           ()                  => ipcRenderer.invoke('security:get-status'),
    securitySetPassphrase:       (payload)           => ipcRenderer.invoke('security:set-passphrase', payload),
    securityRemovePassphrase:    (payload)           => ipcRenderer.invoke('security:remove-passphrase', payload),
    securityUnlock:              (passphrase)        => ipcRenderer.invoke('security:unlock', passphrase),
    securityLock:                ()                  => ipcRenderer.invoke('security:lock'),
    securityRotateKey:           (payload)           => ipcRenderer.invoke('security:rotate-key', payload),
    securitySetSensitivePolicy:  (flag)              => ipcRenderer.invoke('security:set-sensitive-policy', flag),
    securityUnlockSensitive:     (payload)           => ipcRenderer.invoke('security:unlock-sensitive', payload),
    securityLockSensitive:       ()                  => ipcRenderer.invoke('security:lock-sensitive'),
    securityGetAudit:            (options)           => ipcRenderer.invoke('security:get-audit', options),
    updaterGetState: () => ipcRenderer.invoke('updater:get-state'),
    updaterCheck: () => ipcRenderer.invoke('updater:check'),
    updaterDownload: () => ipcRenderer.invoke('updater:download'),
    updaterQuitAndInstall: () => ipcRenderer.invoke('updater:quit-and-install'),
    onUpdaterState: (callback) => ipcRenderer.on('updater:state', (_event, state) => callback(state)),

    // Terminal (real PTY shell with child_process fallback)
    terminalSpawn: (cwd) => ipcRenderer.invoke('terminal-spawn', cwd),
    terminalSpawnPty: (opts) => ipcRenderer.invoke('terminal-spawn-pty', opts),
    terminalWrite: (id, data) => ipcRenderer.invoke('terminal-write', id, data),
    terminalKill: (id) => ipcRenderer.invoke('terminal-kill', id),
    terminalResize: (id, cols, rows) => ipcRenderer.invoke('terminal-resize', id, cols, rows),
    onTerminalData: (callback) => ipcRenderer.on('terminal-data', (_e, id, data) => callback(id, data)),
    onTerminalExit: (callback) => ipcRenderer.on('terminal-exit', (_e, id, code) => callback(id, code)),

    // Bioinformatics tool detection
    checkTool: (bin) => ipcRenderer.invoke('check-tool', bin),

    // Local BLAST+ execution
    runBlastLocal: (opts) => ipcRenderer.invoke('run-blast-local', opts),

    // Conda/Mamba environment detection
    detectCondaEnvs: () => ipcRenderer.invoke('detect-conda-envs'),

    // PTY availability check
    checkPtyAvailable: () => ipcRenderer.invoke('check-pty-available'),

    // Compilation (real LSP)
    compileBioScript: (source, filePath) => ipcRenderer.invoke('compile-bioscript', source, filePath),

    // Full pipeline compilation (real Rust compiler — all outputs)
    compileFullPipeline: (source) => ipcRenderer.invoke('compile-full', source),

    // Search in files
    searchInFiles: (query, rootDir, options) => ipcRenderer.invoke('search-in-files', query, rootDir, options),

    // Network requests (for bio databases, LLM, synth providers)
    fetchUrl: (url, options) => ipcRenderer.invoke('fetch-url', url, options),
    netUpload: (options) => ipcRenderer.invoke('net-upload', options),

    // Open external URL in system browser
    openExternal: (url) => ipcRenderer.invoke('open-external', url),

    // ── Git operations (real git via main process) ──────────────────────
    gitCheck:        (cwd)                         => ipcRenderer.invoke('git-check', cwd),
    gitInit:         (cwd)                         => ipcRenderer.invoke('git-init', cwd),
    gitStatus:       (cwd)                         => ipcRenderer.invoke('git-status', cwd),
    gitStage:        (cwd, files)                  => ipcRenderer.invoke('git-stage', cwd, files),
    gitUnstage:      (cwd, files)                  => ipcRenderer.invoke('git-unstage', cwd, files),
    gitDiscard:      (cwd, files)                  => ipcRenderer.invoke('git-discard', cwd, files),
    gitCommit:       (cwd, message, opts)          => ipcRenderer.invoke('git-commit', cwd, message, opts),
    gitLog:          (cwd, opts)                   => ipcRenderer.invoke('git-log', cwd, opts),
    gitDiff:         (cwd, filePath, staged)       => ipcRenderer.invoke('git-diff', cwd, filePath, staged),
    gitBlame:        (cwd, filePath)               => ipcRenderer.invoke('git-blame', cwd, filePath),
    gitBranchList:   (cwd)                         => ipcRenderer.invoke('git-branch-list', cwd),
    gitBranchCreate: (cwd, name, startPoint)       => ipcRenderer.invoke('git-branch-create', cwd, name, startPoint),
    gitBranchDelete: (cwd, name, force)            => ipcRenderer.invoke('git-branch-delete', cwd, name, force),
    gitCheckout:     (cwd, ref)                    => ipcRenderer.invoke('git-checkout', cwd, ref),
    gitTagList:      (cwd)                         => ipcRenderer.invoke('git-tag-list', cwd),
    gitTagCreate:    (cwd, name, message, ref)     => ipcRenderer.invoke('git-tag-create', cwd, name, message, ref),
    gitTagDelete:    (cwd, name)                   => ipcRenderer.invoke('git-tag-delete', cwd, name),
    gitStash:        (cwd, action, message)        => ipcRenderer.invoke('git-stash', cwd, action, message),
    gitRemote:       (cwd)                         => ipcRenderer.invoke('git-remote', cwd),
    gitShow:         (cwd, ref, filePath)          => ipcRenderer.invoke('git-show', cwd, ref, filePath),

    // ── Workspace operations (multi-project workspace) ──────────────────
    workspaceRead:           (wsPath)                => ipcRenderer.invoke('workspace-read', wsPath),
    workspaceWrite:          (wsPath, wsData)         => ipcRenderer.invoke('workspace-write', wsPath, wsData),
    workspaceResolve:        (folders)                => ipcRenderer.invoke('workspace-resolve', folders),
    workspaceScanReferences: (rootPath, allRoots)     => ipcRenderer.invoke('workspace-scan-references', rootPath, allRoots),
    workspaceScanParts:      (rootPath)               => ipcRenderer.invoke('workspace-scan-parts', rootPath),

    // Menu events (main → renderer)
    onMenuEvent: (channel, callback) => {
        const validChannels = [
            'menu:new-project', 'menu:open-project',
            'menu:new-workspace', 'menu:open-workspace',
            'menu:add-folder-to-workspace', 'menu:save-workspace',
            'menu:new-file', 'menu:open-file', 'menu:open-folder', 'menu:save',
            'menu:save-as', 'menu:export', 'menu:find', 'menu:replace',
            'menu:circuit-designer',
            'menu:sbol-visual', 'menu:plasmid-map', 'menu:crispr',
            'menu:codon-optimize', 'menu:circuit-optimize', 'menu:pathway-fba',
            'menu:ai-assistant', 'menu:copilot', 'menu:auto-corrector',
            'menu:sequence-analysis', 'menu:thermodynamics', 'menu:restriction-map',
            'menu:protparam', 'menu:biobrick-check', 'menu:biosecurity', 'menu:bsl-classify',
            'menu:compile', 'menu:simulate', 'menu:fba', 'menu:debug',
            'menu:run-tests', 'menu:wetlab', 'menu:bayesian',
            'menu:task-workflows',
            'menu:protocol', 'menu:parts-library', 'menu:lab-dashboard', 'menu:inventory',
            'menu:audit', 'menu:data-moat',
            'menu:toggle-explorer', 'menu:toggle-terminal', 'menu:toggle-output',
            'menu:theme', 'menu:zoom-in', 'menu:zoom-out', 'menu:zoom-reset',
            'menu:tutorials',
        ];
        if (validChannels.includes(channel)) {
            ipcRenderer.on(channel, (_event, ...args) => callback(...args));
        }
    },

    // Remove listener
    removeMenuEvent: (channel) => {
        ipcRenderer.removeAllListeners(channel);
    },
    removeUpdaterListeners: () => {
        ipcRenderer.removeAllListeners('updater:state');
    },
});
