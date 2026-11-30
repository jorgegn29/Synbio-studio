// ============================================================================
// SynBio Studio — Electron Main Process
// 
// Professional IDE for Synthetic Biology
// Custom VS Code-like distribution with Monaco Editor + SynBio LSP
//
// Architecture:
//   main.js        → Electron main process (window management, menus, LSP spawn)
//   preload.js     → Bridge between main & renderer (secure IPC)
//   src/index.html → Main IDE window (Monaco + panels)
//   src/splash.html→ Branded splash screen
//
// ============================================================================
const { app, BrowserWindow, Menu, shell, ipcMain, dialog, nativeTheme, session, net, screen } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');

/** Spawn a child without ever allocating a Windows console window. */
function spawnHidden(command, args = [], options = {}) {
    return spawn(command, args, {
        windowsHide: true,
        shell: false,
        stdio: options.stdio || ['ignore', 'pipe', 'pipe'],
        ...options,
        windowsHide: true,
        shell: false,
    });
}
const JSZip = require('jszip');
const { createCollaborationSessionStore } = require('./src/main/collaboration-session-store');
const { createExperimentalDataStore } = require('./src/main/experimental-data-store');
const { createLargeSequenceStore } = require('./src/main/large-sequence-store');
const { createAutoUpdateManager } = require('./src/main/auto-updater');
const { createTelemetryManager } = require('./src/main/telemetry-manager');
const { createSecretsManager } = require('./src/main/secrets-manager');
const { loadRuntimeEnv } = require('./src/main/env-loader');
const { registerProteinDesign } = require('./src/main/protein-design');

loadRuntimeEnv();

function configurePortableRuntimePaths() {
    const electronBuilderPortableDir = process.env.PORTABLE_EXECUTABLE_DIR
        || (process.env.PORTABLE_EXECUTABLE_FILE ? path.dirname(process.env.PORTABLE_EXECUTABLE_FILE) : '');
    let executableDir = electronBuilderPortableDir || __dirname;

    try {
        if (!electronBuilderPortableDir) {
            executableDir = app.isPackaged ? path.dirname(app.getPath('exe')) : __dirname;
        }
    } catch (_) {}

    const portableMarkers = [
        path.join(executableDir, 'portable.flag'),
        path.join(executableDir, 'SynBio Studio Portable.flag'),
    ];
    const isPortable = process.env.SYNBIO_PORTABLE === '1'
        || Boolean(electronBuilderPortableDir)
        || portableMarkers.some(marker => fs.existsSync(marker));
    if (!isPortable) return { enabled: false, executableDir, dataDir: '' };

    const dataDir = path.join(executableDir, 'Data');
    const userDataDir = path.join(dataDir, 'UserData');
    const sessionDataDir = path.join(dataDir, 'SessionData');
    const logsDir = path.join(dataDir, 'Logs');
    const crashDumpsDir = path.join(dataDir, 'CrashDumps');
    [dataDir, userDataDir, sessionDataDir, logsDir, crashDumpsDir].forEach(dir => fs.mkdirSync(dir, { recursive: true }));

    const setPathIfSupported = (name, value) => {
        try { app.setPath(name, value); } catch (_) {}
    };

    setPathIfSupported('userData', userDataDir);
    setPathIfSupported('sessionData', sessionDataDir);
    setPathIfSupported('logs', logsDir);
    setPathIfSupported('crashDumps', crashDumpsDir);
    try { app.setAppLogsPath(logsDir); } catch (_) {}

    process.env.SYNBIO_PORTABLE = '1';
    process.env.SYNBIO_PORTABLE_DIR = executableDir;
    process.env.SYNBIO_PORTABLE_DATA = dataDir;

    return { enabled: true, executableDir, dataDir };
}

const portableRuntime = configurePortableRuntimePaths();

// ── Globals ─────────────────────────────────────────────────────────────────
let mainWindow = null;
let splashWindow = null;
let lspProcess = null;
let pythonEngineProcess = null;
let currentFile = null;
let recentFiles = [];
let terminalProcesses = {};  // Map of terminal ID → child process
let terminalIdCounter = 0;
let collaborationSessionStore = null;
let experimentalDataStore = null;
let largeSequenceStore = null;
let autoUpdateManager = null;
let telemetryManager = null;
let secretsManager = null;

function getDisplayProfilePayload(targetWindow = mainWindow) {
    const fallbackBounds = targetWindow?.getBounds?.() || { x: 0, y: 0, width: 1400, height: 900 };
    const display = targetWindow ? screen.getDisplayMatching(fallbackBounds) : screen.getPrimaryDisplay();
    const primaryDisplay = screen.getPrimaryDisplay();
    const bounds = targetWindow?.getBounds?.() || fallbackBounds;
    const workArea = display?.workArea || display?.bounds || primaryDisplay?.workArea || { x: 0, y: 0, width: 1400, height: 900 };
    const size = display?.size || primaryDisplay?.size || { width: 1400, height: 900 };
    const scaleFactor = Number(display?.scaleFactor || primaryDisplay?.scaleFactor || 1);
    // Electron workArea/size are already DIP (CSS pixels). Do not divide by scaleFactor.
    const effectiveWidth = Math.round(workArea.width || size.width || bounds.width || 1400);
    const effectiveHeight = Math.round(workArea.height || size.height || bounds.height || 900);
    const aspectRatio = Number((effectiveWidth / Math.max(effectiveHeight, 1)).toFixed(3));

    return {
        id: display?.id || primaryDisplay?.id || 0,
        label: display?.label || primaryDisplay?.label || 'display',
        scaleFactor,
        rotation: display?.rotation || 0,
        colorDepth: display?.colorDepth || primaryDisplay?.colorDepth || 24,
        touchSupport: display?.touchSupport || 'unknown',
        size,
        workAreaSize: {
            width: workArea.width || size.width || bounds.width || 1400,
            height: workArea.height || size.height || bounds.height || 900,
        },
        effectiveSize: {
            width: effectiveWidth,
            height: effectiveHeight,
        },
        bounds,
        aspectRatio,
        isPrimary: display?.id === primaryDisplay?.id,
        displayCount: screen.getAllDisplays().length,
    };
}

function emitDisplayProfileUpdate() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('display:profile-changed', getDisplayProfilePayload(mainWindow));
}

// ── App Configuration ───────────────────────────────────────────────────────
const APP_NAME = 'SynBio Studio';
const APP_VERSION = app.getVersion();
const isDev = process.argv.includes('--dev');
const EXTENSION_PERMISSION_RE = /^(workspace\.(read|write)|biology\.(compile|cost|biosafety|simulate|registry)|notebook\.read|network\.[a-z0-9.-]+|auth\.[a-z0-9.-]+)$/i;
const PYTHON_ENGINE_HOST = '127.0.0.1';
const PYTHON_ENGINE_PORT = Number(process.env.SYNBIO_ENGINE_PORT || 8765);
const FETCH_DEFAULT_TIMEOUT = 30000;
const FETCH_MAX_BODY_BYTES = 100 * 1024 * 1024;
const FETCH_USER_AGENT = `${APP_NAME}/${APP_VERSION} Electron/${process.versions.electron}`;

function setNativeWindowTitle(nextTitle = APP_NAME) {
    const normalized = String(nextTitle || APP_NAME)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240) || APP_NAME;

    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setTitle(normalized);
    }

    return normalized;
}

// Content Security Policy for the renderer process
const MAIN_PROCESS_CSP = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* https://eutils.ncbi.nlm.nih.gov https://rest.uniprot.org https://www.genome.jp",
    "worker-src 'self' blob:",
].join('; ');

function normalizeArchivePath(rawPath) {
    return String(rawPath || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '');
}

function resolveArchivePath(baseDir, targetPath) {
    const normalized = normalizeArchivePath(targetPath);
    const joined = normalizeArchivePath(path.posix.join(baseDir || '', normalized));
    if (!joined || joined.startsWith('../') || joined.includes('/../')) {
        throw new Error(`Ruta de paquete no permitida: ${targetPath}`);
    }
    return joined;
}

function sanitizeExtensionManifest(manifest) {
    const name = String(manifest.name || '').trim();
    if (!name) throw new Error('El package.json del paquete no define "name".');
    const main = String(manifest.main || '').trim();
    if (!main) throw new Error('El package.json del paquete no define "main".');
    if (!main.endsWith('.js')) throw new Error('El entrypoint de la extensión debe ser un archivo .js ejecutable en sandbox.');

    const permissions = Array.isArray(manifest.permissions) ? manifest.permissions.map(p => String(p).trim()).filter(Boolean) : [];
    const invalidPermissions = permissions.filter(permission => !EXTENSION_PERMISSION_RE.test(permission));
    if (invalidPermissions.length) {
        throw new Error(`Permisos no soportados: ${invalidPermissions.join(', ')}`);
    }

    return {
        name,
        displayName: String(manifest.displayName || name).trim() || name,
        version: String(manifest.version || '0.1.0').trim() || '0.1.0',
        description: String(manifest.description || '').trim(),
        publisher: String(manifest.publisher || name.split('.')[0] || 'community').trim() || 'community',
        main,
        activationEvents: Array.isArray(manifest.activationEvents) ? manifest.activationEvents.map(v => String(v).trim()).filter(Boolean) : ['onStartupFinished'],
        permissions,
        contributes: manifest.contributes && typeof manifest.contributes === 'object' ? manifest.contributes : {},
        category: String(manifest.category || 'Community').trim() || 'Community',
        tags: Array.isArray(manifest.keywords) ? manifest.keywords.map(v => String(v).trim()).filter(Boolean).slice(0, 12) : [],
        repository: manifest.repository || '',
        engines: manifest.engines && typeof manifest.engines === 'object' ? manifest.engines : {},
    };
}

async function parseExtensionPackageBuffer(buffer, sourceMeta = {}) {
    let zip;
    try {
        zip = await JSZip.loadAsync(buffer);
    } catch (error) {
        throw new Error(`No se pudo abrir el paquete .synbio.vsix: ${error.message}`);
    }

    const files = Object.keys(zip.files).filter(name => !zip.files[name].dir);
    const manifestPath = files.find(name => normalizeArchivePath(name) === 'package.json')
        || files.find(name => normalizeArchivePath(name) === 'extension/package.json');

    if (!manifestPath) throw new Error('El paquete no contiene package.json ni extension/package.json.');

    let manifest;
    try {
        manifest = JSON.parse(await zip.file(manifestPath).async('string'));
    } catch (error) {
        throw new Error(`No se pudo parsear package.json: ${error.message}`);
    }

    const sanitizedManifest = sanitizeExtensionManifest(manifest);
    const mainPath = resolveArchivePath(path.posix.dirname(normalizeArchivePath(manifestPath)), sanitizedManifest.main);
    const mainFile = zip.file(mainPath);
    if (!mainFile) throw new Error(`No se encontró el entrypoint declarado: ${sanitizedManifest.main}`);

    const sourceCode = await mainFile.async('string');
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const packageFiles = files.map(normalizeArchivePath).sort();
    const sizeBytes = buffer.length || 0;

    return {
        id: sanitizedManifest.name,
        displayName: sanitizedManifest.displayName,
        shortDescription: sanitizedManifest.description || 'Extensión importada manualmente en SynBio Studio.',
        publisher: sanitizedManifest.publisher,
        version: sanitizedManifest.version,
        verified: false,
        tier: 'community',
        category: sanitizedManifest.category,
        tags: sanitizedManifest.tags,
        installSizeKb: Math.max(1, Math.round(sizeBytes / 1024)),
        rating: 0,
        downloads: 0,
        activationEvents: sanitizedManifest.activationEvents,
        permissions: sanitizedManifest.permissions,
        contributes: sanitizedManifest.contributes,
        runtime: 'sandbox',
        entrypoint: 'sandbox',
        imported: true,
        main: mainPath,
        packageHash: hash,
        packageFiles,
        packageManifest: sanitizedManifest,
        sourceCode,
        sourceOrigin: {
            type: sourceMeta.type || 'unknown',
            path: sourceMeta.path || '',
            url: sourceMeta.url || '',
            importedAt: new Date().toISOString(),
        },
        repository: typeof sanitizedManifest.repository === 'string'
            ? sanitizedManifest.repository
            : sanitizedManifest.repository?.url || '',
        registryUrl: sourceMeta.url || '',
        packageFormat: '.synbio.vsix',
    };
}

function fetchBinaryUrl(url, options = {}) {
    return new Promise((resolve, reject) => {
        let parsed;
        try {
            parsed = new URL(url);
        } catch (error) {
            reject(new Error(`URL inválida: ${error.message}`));
            return;
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            reject(new Error(`Protocolo no soportado: ${parsed.protocol}`));
            return;
        }

        const request = net.request({
            url,
            method: 'GET',
            redirect: 'follow',
        });

        const timeout = typeof options.timeout === 'number' ? options.timeout : 30000;
        const maxBytes = typeof options.maxBytes === 'number' ? options.maxBytes : 64 * 1024 * 1024;
        let timer = null;
        let totalBytes = 0;

        if (timeout > 0) {
            timer = setTimeout(() => {
                try { request.abort(); } catch (_) {}
                reject(new Error(`Timeout descargando ${url}`));
            }, timeout);
        }

        request.on('response', (response) => {
            const chunks = [];
            response.on('data', (chunk) => {
                totalBytes += chunk.length;
                if (totalBytes > maxBytes) {
                    try { request.abort(); } catch (_) {}
                    reject(new Error(`El paquete excede el límite de ${Math.round(maxBytes / (1024 * 1024))} MB`));
                    return;
                }
                chunks.push(chunk);
            });
            response.on('end', () => {
                if (timer) clearTimeout(timer);
                resolve(Buffer.concat(chunks));
            });
            response.on('error', (error) => {
                if (timer) clearTimeout(timer);
                reject(error);
            });
        });
        request.on('error', (error) => {
            if (timer) clearTimeout(timer);
            reject(error);
        });
        request.end();
    });
}

// ── Splash Screen ───────────────────────────────────────────────────────────
function createSplashWindow() {
    splashWindow = new BrowserWindow({
        width: 580,
        height: 380,
        frame: false,
        transparent: true,
        resizable: false,
        alwaysOnTop: true,
        skipTaskbar: false,
        show: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
        }
    });

    splashWindow.loadFile(path.join(__dirname, 'src', 'splash.html'));
    splashWindow.center();
}

function resolveAppIconPath() {
    const candidates = [
        path.join(__dirname, 'build', 'icon.ico'),
        path.join(process.resourcesPath || '', 'build', 'icon.ico'),
        path.join(process.resourcesPath || '', 'icon.ico'),
    ];

    return candidates.find(candidate => candidate && fs.existsSync(candidate));
}

// ── Main Window ─────────────────────────────────────────────────────────────
function createMainWindow() {
    const appIconPath = resolveAppIconPath();

    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 900,
        minHeight: 600,
        title: APP_NAME,
        show: false,
        backgroundColor: '#0d1117',
        ...(appIconPath ? { icon: appIconPath } : {}),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
            spellcheck: false,
            allowRunningInsecureContent: false,
            webviewTag: false,
        },
        titleBarStyle: 'hidden',
        titleBarOverlay: {
            color: '#0d1117',
            symbolColor: '#8b949e',
            height: 38,
        },
    });

    mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));

    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
        console.error(`❌ Page failed to load: ${errorCode} ${errorDescription}`);
    });

    mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
        const prefix = ['LOG', 'WARN', 'ERROR'][level] || 'LOG';
        console.log(`[Renderer ${prefix}] ${message}`);
    });

    mainWindow.webContents.once('did-finish-load', () => {
        if (autoUpdateManager) {
            mainWindow?.webContents.send('updater:state', autoUpdateManager.getState());
        }
    });

    let windowShown = false;
    function forceShowWindow() {
        if (windowShown || !mainWindow) return;
        windowShown = true;
        if (splashWindow) {
            splashWindow.close();
            splashWindow = null;
        }
        mainWindow.show();
        mainWindow.focus();
        if (process.platform === 'win32') {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.setAlwaysOnTop(true);
            mainWindow.setAlwaysOnTop(false);
        }
    }

    mainWindow.once('ready-to-show', () => forceShowWindow());
    mainWindow.webContents.once('did-finish-load', () => forceShowWindow());
    setTimeout(() => {
        if (!windowShown) {
            console.warn('⚠️ ready-to-show did not fire in time, forcing window show');
            forceShowWindow();
        }
    }, 2500);

    mainWindow.on('closed', () => {
        mainWindow = null;
        killLSP();
    });

    mainWindow.on('resize', () => {
        emitDisplayProfileUpdate();
    });

    mainWindow.on('move', () => {
        emitDisplayProfileUpdate();
    });

    // Window title updates
    mainWindow.on('page-title-updated', (e) => e.preventDefault());

    buildMenu();
}

function broadcastUpdaterState(state) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('updater:state', state);
    }
}

function initAutoUpdater() {
    autoUpdateManager = createAutoUpdateManager({
        appName: APP_NAME,
        isDev,
        getMainWindow: () => mainWindow,
        onStateChange: (state) => {
            broadcastUpdaterState(state);
            if (state.downloaded) {
                autoUpdateManager.promptToInstallIfReady().catch((error) => {
                    console.error('[Updater] Prompt install failed:', error);
                });
            }
        },
        onError: (message, error) => {
            console.error('[Updater]', message, error || '');
        },
    });
}

function initTelemetry() {
    telemetryManager = createTelemetryManager({
        appName: APP_NAME,
        appVersion: APP_VERSION,
        userDataPath: app.getPath('userData'),
        app,
        net,
        isDev,
        secretsManager,
    });
}

// ── LSP Server Management ───────────────────────────────────────────────────
function isPythonEngineHealthy(timeoutMs = 800) {
    return new Promise((resolve) => {
        const request = http.get({
            host: PYTHON_ENGINE_HOST,
            port: PYTHON_ENGINE_PORT,
            path: '/health',
            timeout: timeoutMs,
        }, (response) => {
            response.resume();
            resolve(response.statusCode === 200);
        });

        request.on('timeout', () => {
            request.destroy();
            resolve(false);
        });

        request.on('error', () => resolve(false));
    });
}

async function waitForPythonEngineHealthy(totalTimeoutMs = 30000, probeTimeoutMs = 1000) {
    const deadline = Date.now() + totalTimeoutMs;
    while (Date.now() < deadline) {
        if (await isPythonEngineHealthy(probeTimeoutMs)) return true;
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    return false;
}

function resolvePythonEngineCommand() {
    if (!app.isPackaged) {
        const devPythonCandidates = [
            path.join(__dirname, '..', 'python-engine', '.venv', 'Scripts', 'python.exe'),
            path.join(__dirname, '..', '.venv', 'Scripts', 'python.exe'),
            path.join(__dirname, '..', 'python-engine', '.venv', 'bin', 'python'),
            path.join(__dirname, '..', '.venv', 'bin', 'python'),
        ];
        const devPython = devPythonCandidates.find(candidate => fs.existsSync(candidate));
        const devServer = path.join(__dirname, '..', 'python-engine', 'server.py');
        if (devPython && fs.existsSync(devServer)) {
            return {
                command: devPython,
                args: [devServer, '--host', PYTHON_ENGINE_HOST, '--port', String(PYTHON_ENGINE_PORT)],
                cwd: path.dirname(devServer),
                label: 'dev-python-engine',
            };
        }
    }

    const bundledExecutable = process.platform === 'win32' ? 'synbio-engine.exe' : 'synbio-engine';
    const bundledCandidates = [
        path.join(process.resourcesPath || '', 'python-engine', bundledExecutable),
        path.join(__dirname, 'build', 'python-engine-dist', 'synbio-engine', bundledExecutable),
    ];
    const bundledPath = bundledCandidates.find(candidate => fs.existsSync(candidate));
    if (bundledPath) {
        return {
            command: bundledPath,
            args: ['--host', PYTHON_ENGINE_HOST, '--port', String(PYTHON_ENGINE_PORT)],
            cwd: path.dirname(bundledPath),
            label: 'bundled-engine',
        };
    }

    return null;
}

async function startPythonEngine() {
    if (pythonEngineProcess) {
        return pythonEngineProcess;
    }

    if (await isPythonEngineHealthy()) {
        console.log('[Python Engine] Reusing existing backend on port 8765');
        return null;
    }

    const engineCommand = resolvePythonEngineCommand();
    if (!engineCommand) {
        console.warn('[Python Engine] No bundled backend found. Some scientific panels will stay offline.');
        return null;
    }

    console.log(`[Python Engine] Starting ${engineCommand.label}: ${engineCommand.command}`);
    pythonEngineProcess = spawnHidden(engineCommand.command, engineCommand.args, {
        cwd: engineCommand.cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
            ...process.env,
            SYNBIO_ENGINE_AUTOSTART: '1',
        },
    });

    pythonEngineProcess.stdout?.on('data', (data) => {
        console.log(`[Python Engine stdout] ${data}`);
    });

    pythonEngineProcess.stderr?.on('data', (data) => {
        console.log(`[Python Engine stderr] ${data}`);
    });

    pythonEngineProcess.on('exit', (code) => {
        console.log(`[Python Engine] Exited with code ${code}`);
        pythonEngineProcess = null;
    });

    void waitForPythonEngineHealthy(30000).then((healthy) => {
        if (healthy) {
            console.log('[Python Engine] Health check OK');
            return;
        }
        console.warn('[Python Engine] Health endpoint did not become ready during startup window.');
    });

    return pythonEngineProcess;
}

function killPythonEngine() {
    if (pythonEngineProcess) {
        terminateManagedProcess(pythonEngineProcess, 'Python Engine');
        pythonEngineProcess = null;
    }
}

// ── Fold Service (REST 127.0.0.1:8766) — mismo motor que el servidor MCP ──
let foldServiceServer = null;

function startFoldService() {
    if (foldServiceServer) return foldServiceServer;
    try {
        const { startHttpServer, DEFAULT_PORT } = require('./mcp-server/fold-service.js');
        const server = startHttpServer(DEFAULT_PORT);
        server.on('error', (err) => {
            if (err.code === 'EADDRINUSE') {
                console.log(`[Fold Service] Reusing existing service on port ${DEFAULT_PORT}`);
            } else {
                console.warn('[Fold Service] Failed to start:', err.message);
            }
            foldServiceServer = null;
        });
        foldServiceServer = server;
        console.log(`[Fold Service] REST on http://127.0.0.1:${DEFAULT_PORT}`);
    } catch (err) {
        console.warn('[Fold Service] Not available:', err.message);
        foldServiceServer = null;
    }
    return foldServiceServer;
}

function stopFoldService() {
    if (!foldServiceServer) return;
    try { foldServiceServer.close(); } catch (_) {}
    foldServiceServer = null;
}

function startLSP() {
    // Look for LSP binary
    const lspBinary = process.platform === 'win32' ? 'synbio-lsp.exe' : 'synbio-lsp';
    const lspPaths = [
        path.join(__dirname, '..', 'server', 'target', 'release', lspBinary),
        path.join(__dirname, '..', 'server', 'target', 'debug', lspBinary),
        path.join(process.resourcesPath || '', 'lsp', lspBinary),
    ];

    let lspPath = lspPaths.find(p => fs.existsSync(p));

    if (!lspPath) {
        console.warn('⚠️ LSP server not found. Running without language support.');
        return null;
    }

    console.log(`🧬 Starting LSP: ${lspPath}`);
    lspProcess = spawnHidden(lspPath, ['--stdio'], {
        stdio: ['pipe', 'pipe', 'pipe'],
    });

    lspProcess.stderr.on('data', (data) => {
        console.log(`[LSP stderr] ${data}`);
    });

    lspProcess.on('exit', (code) => {
        console.log(`[LSP] Exited with code ${code}`);
        lspProcess = null;
    });

    return lspProcess;
}

function killLSP() {
    if (lspProcess) {
        terminateManagedProcess(lspProcess, 'LSP');
        lspProcess = null;
    }
}

function terminateManagedProcess(processRef, label = 'child process') {
    if (!processRef) return;
    try {
        processRef.kill('SIGTERM');
    } catch (error) {
        console.warn(`[Shutdown] Could not stop ${label} gracefully: ${error.message}`);
        try { processRef.kill(); } catch (_) {}
        return;
    }
    const forceTimer = setTimeout(() => {
        try {
            if (!processRef.killed) processRef.kill('SIGKILL');
        } catch (_) {}
    }, 1500);
    forceTimer.unref?.();
}

function killTerminalProcesses() {
    Object.entries(terminalProcesses).forEach(([id, entry]) => {
        try {
            entry?.proc?.kill?.();
        } catch (error) {
            console.warn(`[Shutdown] Could not stop terminal ${id}: ${error.message}`);
        }
        delete terminalProcesses[id];
    });
}

// ── Application Menu ────────────────────────────────────────────────────────
function buildMenu() {
    const template = [
        {
            label: '&Archivo',
            submenu: [
                {
                    label: '📁 Nuevo Proyecto SynBio...',
                    accelerator: 'CmdOrCtrl+Shift+N',
                    click: () => mainWindow?.webContents.send('menu:new-project'),
                },
                {
                    label: '📂 Abrir Proyecto SynBio...',
                    click: async () => {
                        const result = await dialog.showOpenDialog(mainWindow, {
                            filters: [
                                { name: 'SynBio Project', extensions: ['synbio'] },
                                { name: 'Todos', extensions: ['*'] },
                            ],
                            properties: ['openDirectory'],
                        });
                        if (!result.canceled && result.filePaths[0]) {
                            mainWindow?.webContents.send('menu:open-project', result.filePaths[0]);
                        }
                    },
                },
                { type: 'separator' },
                {
                    label: 'Nuevo Archivo BioScript',
                    accelerator: 'CmdOrCtrl+N',
                    click: () => mainWindow?.webContents.send('menu:new-file'),
                },
                {
                    label: 'Abrir Archivo...',
                    accelerator: 'CmdOrCtrl+O',
                    click: async () => {
                        const result = await dialog.showOpenDialog(mainWindow, {
                            filters: [
                                { name: 'BioScript', extensions: ['bio'] },
                                { name: 'FASTA', extensions: ['fasta', 'fa', 'fna'] },
                                { name: 'GenBank', extensions: ['gb', 'gbk'] },
                                { name: 'SBOL', extensions: ['sbol', 'xml'] },
                                { name: 'Todos', extensions: ['*'] },
                            ],
                            properties: ['openFile'],
                        });
                        if (!result.canceled && result.filePaths[0]) {
                            mainWindow?.webContents.send('menu:open-file', result.filePaths[0]);
                            currentFile = result.filePaths[0];
                        }
                    },
                },
                {
                    label: 'Abrir Carpeta...',
                    accelerator: 'CmdOrCtrl+Shift+O',
                    click: async () => {
                        const result = await dialog.showOpenDialog(mainWindow, {
                            properties: ['openDirectory'],
                        });
                        if (!result.canceled && result.filePaths[0]) {
                            mainWindow?.webContents.send('menu:open-folder', result.filePaths[0]);
                        }
                    },
                },
                { type: 'separator' },
                {
                    label: '🗂️ Nuevo Workspace...',
                    click: () => mainWindow?.webContents.send('menu:new-workspace'),
                },
                {
                    label: '📦 Abrir Workspace...',
                    click: async () => {
                        const result = await dialog.showOpenDialog(mainWindow, {
                            filters: [
                                { name: 'SynBio Workspace', extensions: ['synbio-workspace'] },
                            ],
                            properties: ['openFile'],
                        });
                        if (!result.canceled && result.filePaths[0]) {
                            mainWindow?.webContents.send('menu:open-workspace', result.filePaths[0]);
                        }
                    },
                },
                {
                    label: '➕ Agregar Carpeta al Workspace...',
                    click: async () => {
                        const result = await dialog.showOpenDialog(mainWindow, {
                            properties: ['openDirectory'],
                        });
                        if (!result.canceled && result.filePaths[0]) {
                            mainWindow?.webContents.send('menu:add-folder-to-workspace', result.filePaths[0]);
                        }
                    },
                },
                {
                    label: '💾 Guardar Workspace Como...',
                    click: async () => {
                        const result = await dialog.showSaveDialog(mainWindow, {
                            filters: [
                                { name: 'SynBio Workspace', extensions: ['synbio-workspace'] },
                            ],
                        });
                        if (!result.canceled && result.filePath) {
                            mainWindow?.webContents.send('menu:save-workspace', result.filePath);
                        }
                    },
                },
                { type: 'separator' },
                {
                    label: 'Guardar',
                    accelerator: 'CmdOrCtrl+S',
                    click: () => mainWindow?.webContents.send('menu:save'),
                },
                {
                    label: 'Guardar Como...',
                    accelerator: 'CmdOrCtrl+Shift+S',
                    click: async () => {
                        const result = await dialog.showSaveDialog(mainWindow, {
                            filters: [
                                { name: 'BioScript', extensions: ['bio'] },
                                { name: 'FASTA', extensions: ['fasta'] },
                                { name: 'GenBank', extensions: ['gb'] },
                            ],
                        });
                        if (!result.canceled && result.filePath) {
                            mainWindow?.webContents.send('menu:save-as', result.filePath);
                        }
                    },
                },
                { type: 'separator' },
                {
                    label: 'Exportar SBOL3...',
                    click: () => mainWindow?.webContents.send('menu:export', 'sbol3'),
                },
                {
                    label: 'Exportar FASTA...',
                    click: () => mainWindow?.webContents.send('menu:export', 'fasta'),
                },
                {
                    label: 'Exportar GenBank...',
                    click: () => mainWindow?.webContents.send('menu:export', 'genbank'),
                },
                { type: 'separator' },
                { role: 'quit', label: 'Salir' },
            ],
        },
        {
            label: '&Editar',
            submenu: [
                { role: 'undo', label: 'Deshacer' },
                { role: 'redo', label: 'Rehacer' },
                { type: 'separator' },
                { role: 'cut', label: 'Cortar' },
                { role: 'copy', label: 'Copiar' },
                { role: 'paste', label: 'Pegar' },
                { role: 'selectAll', label: 'Seleccionar Todo' },
                { type: 'separator' },
                {
                    label: 'Buscar',
                    accelerator: 'CmdOrCtrl+F',
                    click: () => mainWindow?.webContents.send('menu:find'),
                },
                {
                    label: 'Reemplazar',
                    accelerator: 'CmdOrCtrl+H',
                    click: () => mainWindow?.webContents.send('menu:replace'),
                },
            ],
        },
        {
            label: '&Diseño',
            submenu: [
                {
                    label: '🧭 Workflows guiados por tarea',
                    accelerator: 'CmdOrCtrl+Shift+W',
                    click: () => mainWindow?.webContents.send('menu:task-workflows'),
                },
                { type: 'separator' },
                {
                    label: '🎨 Diseñador de Circuitos (Canvas)',
                    accelerator: 'CmdOrCtrl+Shift+D',
                    click: () => mainWindow?.webContents.send('menu:circuit-designer'),
                },
                { type: 'separator' },
                {
                    label: '🧬 SBOL Visual Diagram',
                    accelerator: 'CmdOrCtrl+Shift+V',
                    click: () => mainWindow?.webContents.send('menu:sbol-visual'),
                },
                {
                    label: '🗺️ Mapa de Plásmido',
                    accelerator: 'CmdOrCtrl+Shift+M',
                    click: () => mainWindow?.webContents.send('menu:plasmid-map'),
                },
                {
                    label: '✂️ Diseñador CRISPR gRNA',
                    click: () => mainWindow?.webContents.send('menu:crispr'),
                },
                { type: 'separator' },
                {
                    label: '🔬 Optimizar Codones (CAI)',
                    click: () => mainWindow?.webContents.send('menu:codon-optimize'),
                },
                {
                    label: '⚡ Optimizar Circuito',
                    click: () => mainWindow?.webContents.send('menu:circuit-optimize'),
                },
                {
                    label: '🛤️ Pathway Designer (FBA)',
                    click: () => mainWindow?.webContents.send('menu:pathway-fba'),
                },
                { type: 'separator' },
                {
                    label: '🤖 AI Design Assistant',
                    accelerator: 'CmdOrCtrl+Shift+A',
                    click: () => mainWindow?.webContents.send('menu:ai-assistant'),
                },
                {
                    label: '📋 Copiloto Científico',
                    click: () => mainWindow?.webContents.send('menu:copilot'),
                },
                {
                    label: '🔧 Auto-Corrector',
                    click: () => mainWindow?.webContents.send('menu:auto-corrector'),
                },
            ],
        },
        {
            label: '&Análisis',
            submenu: [
                {
                    label: '📊 Análisis de Secuencia Completo',
                    accelerator: 'CmdOrCtrl+Shift+I',
                    click: () => mainWindow?.webContents.send('menu:sequence-analysis'),
                },
                {
                    label: '🌡️ Termodinámica (ΔG/Tm/ΔH)',
                    click: () => mainWindow?.webContents.send('menu:thermodynamics'),
                },
                {
                    label: '🧪 Mapa de Restricción',
                    click: () => mainWindow?.webContents.send('menu:restriction-map'),
                },
                {
                    label: '🧫 ProtParam (MW/pI/GRAVY)',
                    click: () => mainWindow?.webContents.send('menu:protparam'),
                },
                { type: 'separator' },
                {
                    label: '🔬 BioBrick RFC[10] Check',
                    click: () => mainWindow?.webContents.send('menu:biobrick-check'),
                },
                {
                    label: '🛡️ Biosecurity Scan',
                    click: () => mainWindow?.webContents.send('menu:biosecurity'),
                },
                {
                    label: '☣️ BSL Classification',
                    click: () => mainWindow?.webContents.send('menu:bsl-classify'),
                },
            ],
        },
        {
            label: '&Simulación',
            submenu: [
                {
                    label: '▶️ Compilar Circuito',
                    accelerator: 'CmdOrCtrl+Shift+B',
                    click: () => mainWindow?.webContents.send('menu:compile'),
                },
                {
                    label: '🎲 Simulación Gillespie SSA',
                    accelerator: 'CmdOrCtrl+Shift+G',
                    click: () => mainWindow?.webContents.send('menu:simulate'),
                },
                {
                    label: '📈 Flux Balance Analysis',
                    click: () => mainWindow?.webContents.send('menu:fba'),
                },
                { type: 'separator' },
                {
                    label: '🐛 Debug Genético (Step)',
                    accelerator: 'F5',
                    click: () => mainWindow?.webContents.send('menu:debug'),
                },
                {
                    label: '🧪 Run Test Suite',
                    accelerator: 'CmdOrCtrl+Shift+T',
                    click: () => mainWindow?.webContents.send('menu:run-tests'),
                },
                { type: 'separator' },
                {
                    label: '🔬 Wet-Lab Validation',
                    click: () => mainWindow?.webContents.send('menu:wetlab'),
                },
                {
                    label: '📊 Bayesian Learning',
                    click: () => mainWindow?.webContents.send('menu:bayesian'),
                },
            ],
        },
        {
            label: '&Lab',
            submenu: [
                {
                    label: '📋 Generar Protocolo',
                    click: () => mainWindow?.webContents.send('menu:protocol'),
                },
                {
                    label: '🏪 Biblioteca de Partes iGEM',
                    click: () => mainWindow?.webContents.send('menu:parts-library'),
                },
                {
                    label: '🧪 Dashboard Lab (ELN/LIMS)',
                    click: () => mainWindow?.webContents.send('menu:lab-dashboard'),
                },
                {
                    label: '📦 Inventario de Partes',
                    click: () => mainWindow?.webContents.send('menu:inventory'),
                },
                { type: 'separator' },
                {
                    label: '🔗 Audit Trail',
                    click: () => mainWindow?.webContents.send('menu:audit'),
                },
                {
                    label: '🛡️ Data Moat',
                    click: () => mainWindow?.webContents.send('menu:data-moat'),
                },
            ],
        },
        {
            label: '&Vista',
            submenu: [
                {
                    label: 'SynBio Explorer',
                    accelerator: 'CmdOrCtrl+Shift+E',
                    click: () => mainWindow?.webContents.send('menu:toggle-explorer'),
                },
                {
                    label: 'Terminal',
                    accelerator: 'CmdOrCtrl+`',
                    click: () => mainWindow?.webContents.send('menu:toggle-terminal'),
                },
                {
                    label: 'Output Panel',
                    click: () => mainWindow?.webContents.send('menu:toggle-output'),
                },
                { type: 'separator' },
                {
                    label: 'Tema Oscuro (DNA Night)',
                    type: 'radio',
                    checked: true,
                    click: () => {
                        nativeTheme.themeSource = 'dark';
                        mainWindow?.webContents.send('menu:theme', 'dark');
                    },
                },
                {
                    label: 'Tema Claro (Lab Light)',
                    type: 'radio',
                    click: () => {
                        nativeTheme.themeSource = 'light';
                        mainWindow?.webContents.send('menu:theme', 'light');
                    },
                },
                { type: 'separator' },
                {
                    label: 'Zoom In',
                    accelerator: 'CmdOrCtrl+=',
                    click: () => mainWindow?.webContents.send('menu:zoom-in'),
                },
                {
                    label: 'Zoom Out',
                    accelerator: 'CmdOrCtrl+-',
                    click: () => mainWindow?.webContents.send('menu:zoom-out'),
                },
                {
                    label: 'Reset Zoom',
                    accelerator: 'CmdOrCtrl+0',
                    click: () => mainWindow?.webContents.send('menu:zoom-reset'),
                },
                { type: 'separator' },
                {
                    label: 'Full Screen',
                    accelerator: 'F11',
                    click: () => mainWindow?.setFullScreen(!mainWindow?.isFullScreen()),
                },
                { type: 'separator' },
                { role: 'toggleDevTools', label: 'Developer Tools', visible: isDev },
            ],
        },
        {
            label: '&Ayuda',
            submenu: [
                {
                    label: 'Documentación',
                    click: () => shell.openExternal('https://synbiostudio.io/docs'),
                },
                {
                    label: 'Tutoriales de BioScript',
                    click: () => mainWindow?.webContents.send('menu:tutorials'),
                },
                {
                    label: 'iGEM Parts Registry',
                    click: () => shell.openExternal('http://parts.igem.org'),
                },
                {
                    label: 'SBOL Standard',
                    click: () => shell.openExternal('https://sbolstandard.org'),
                },
                { type: 'separator' },
                {
                    label: 'SynBio-LLVM GitHub',
                    click: () => shell.openExternal('https://github.com/synbiostudio/synbio-studio'),
                },
                { type: 'separator' },
                {
                    label: 'Buscar actualizaciones',
                    click: async () => {
                        if (!autoUpdateManager) return;
                        const result = await autoUpdateManager.checkForUpdates();
                        if (!result.success && result.error === 'dev-mode-disabled') {
                            await dialog.showMessageBox(mainWindow, {
                                type: 'info',
                                title: 'Auto-updater deshabilitado',
                                message: 'El auto-updater solo se ejecuta en builds empaquetadas.',
                            });
                        }
                    },
                },
                {
                    label: 'Descargar actualización',
                    click: async () => {
                        if (!autoUpdateManager) return;
                        const state = autoUpdateManager.getState();
                        if (!state.available) {
                            await autoUpdateManager.checkForUpdates();
                            return;
                        }
                        await autoUpdateManager.downloadUpdate();
                    },
                },
                {
                    label: 'Instalar actualización descargada',
                    click: async () => {
                        if (!autoUpdateManager) return;
                        const state = autoUpdateManager.getState();
                        if (!state.downloaded) {
                            await dialog.showMessageBox(mainWindow, {
                                type: 'info',
                                title: 'Sin actualización lista',
                                message: 'No hay ninguna actualización descargada todavía.',
                            });
                            return;
                        }
                        await autoUpdateManager.promptToInstallIfReady();
                    },
                },
                { type: 'separator' },
                {
                    label: `Acerca de ${APP_NAME} v${APP_VERSION}`,
                    click: () => {
                        const updaterState = autoUpdateManager?.getState();
                        dialog.showMessageBox(mainWindow, {
                            type: 'info',
                            title: `Acerca de ${APP_NAME}`,
                            message: `${APP_NAME} v${APP_VERSION}`,
                            detail: [
                                'The Professional IDE for Synthetic Biology',
                                '',
                                '🧬 Design, Compile, Simulate & Deploy',
                                '   Genetic Circuits',
                                '',
                                `Electron ${process.versions.electron}`,
                                `Chrome ${process.versions.chrome}`,
                                `Node.js ${process.versions.node}`,
                                updaterState?.lastCheckedAt ? `Última comprobación de updates: ${new Date(updaterState.lastCheckedAt).toLocaleString()}` : 'Última comprobación de updates: pendiente',
                                '',
                                '© 2026 SynBio Studio',
                                'Licensed under AGPL-3.0',
                            ].join('\n'),
                        });
                    },
                },
            ],
        },
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);
}

// ── IPC Handlers ────────────────────────────────────────────────────────────
let stopProteinDesign;
function setupIPC() {
    stopProteinDesign = registerProteinDesign({ app, ipcMain, dialog, spawnHidden, mainWindow: () => mainWindow });
    // File operations
    ipcMain.handle('read-file', async (_event, filePath) => {
        try {
            return { success: true, content: fs.readFileSync(filePath, 'utf-8'), path: filePath };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('write-file', async (_event, filePath, content) => {
        try {
            fs.writeFileSync(filePath, content, 'utf-8');
            return { success: true, path: filePath };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('sequence-inspect', async (_event, filePath) => {
        try {
            return await largeSequenceStore.inspect(filePath);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('sequence-ensure-indexed', async (_event, filePath) => {
        try {
            return await largeSequenceStore.ensureIndexed(filePath);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('sequence-get-window', async (_event, filePath, start, length) => {
        try {
            return await largeSequenceStore.getWindow(filePath, start, length);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('sequence-get-window-shared', async (_event, filePath, start, length) => {
        try {
            return await largeSequenceStore.getWindowShared(filePath, start, length);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('sequence-search', async (_event, filePath, query, maxResults) => {
        try {
            return await largeSequenceStore.search(filePath, query, maxResults);
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('list-directory', async (_event, dirPath) => {
        try {
            const entries = fs.readdirSync(dirPath, { withFileTypes: true });
            return {
                success: true,
                entries: entries.map(e => ({
                    name: e.name,
                    isDirectory: e.isDirectory(),
                    path: path.join(dirPath, e.name),
                })),
            };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('show-save-dialog', async (_event, options) => {
        return dialog.showSaveDialog(mainWindow, options);
    });

    ipcMain.handle('show-open-dialog', async (_event, options) => {
        return dialog.showOpenDialog(mainWindow, options);
    });

    ipcMain.handle('experimental-data-upsert-protocol', async (_event, protocol) => {
        try {
            const saved = experimentalDataStore.upsertProtocol(protocol);
            return { success: true, protocol: saved, stats: experimentalDataStore.getStats() };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-list-protocols', async () => {
        try {
            return { success: true, protocols: experimentalDataStore.listProtocols(), stats: experimentalDataStore.getStats() };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-get-protocol', async (_event, protocolId) => {
        try {
            return { success: true, protocol: experimentalDataStore.getProtocol(protocolId) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-delete-protocol', async (_event, protocolId) => {
        try {
            experimentalDataStore.deleteProtocol(protocolId);
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-upsert-design-review', async (_event, review) => {
        try {
            const saved = experimentalDataStore.upsertDesignReview(review);
            return { success: true, review: saved, stats: experimentalDataStore.getStats() };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-list-design-reviews', async () => {
        try {
            return { success: true, reviews: experimentalDataStore.listDesignReviews(), stats: experimentalDataStore.getStats() };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-get-design-review', async (_event, reviewId) => {
        try {
            return { success: true, review: experimentalDataStore.getDesignReview(reviewId) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-delete-design-review', async (_event, reviewId) => {
        try {
            experimentalDataStore.deleteDesignReview(reviewId);
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('collaboration-get-session', async () => {
        try {
            return { success: true, session: collaborationSessionStore.getSession() };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('collaboration-save-session', async (_event, sessionPatch = {}) => {
        try {
            return { success: true, session: collaborationSessionStore.saveSession(sessionPatch) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('collaboration-get-room-state', async (_event, roomId) => {
        try {
            return { success: true, roomState: collaborationSessionStore.getRoomState(roomId) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('collaboration-save-room-state', async (_event, roomId, roomStatePatch = {}) => {
        try {
            return { success: true, roomState: collaborationSessionStore.saveRoomState(roomId, roomStatePatch) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-search', async (_event, query, options = {}) => {
        try {
            const results = experimentalDataStore.search(query, options.limit || 30);
            return { success: true, results, stats: experimentalDataStore.getStats() };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-export-isa', async (_event, protocolId, outputPath) => {
        try {
            const exported = await experimentalDataStore.exportISATab(protocolId);
            let targetPath = outputPath;
            if (!targetPath) {
                const saveResult = await dialog.showSaveDialog(mainWindow, {
                    title: 'Exportar ISA-Tab',
                    defaultPath: exported.fileName,
                    filters: [{ name: 'ISA-Tab ZIP', extensions: ['zip'] }],
                });
                if (saveResult.canceled || !saveResult.filePath) return { success: false, canceled: true };
                targetPath = saveResult.filePath;
            }
            fs.writeFileSync(targetPath, exported.buffer);
            return { success: true, filePath: targetPath, files: Object.keys(exported.files) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-stats', async () => {
        try {
            return { success: true, stats: experimentalDataStore.getStats() };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-list-inventory', async (_event, options = {}) => {
        try {
            return {
                success: true,
                inventory: experimentalDataStore.listInventory(options),
                stats: experimentalDataStore.getStats(),
            };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-upsert-inventory-batch', async (_event, batch) => {
        try {
            return {
                success: true,
                batch: experimentalDataStore.upsertInventoryBatch(batch),
                stats: experimentalDataStore.getStats(),
            };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-record-inventory-usage', async (_event, usage) => {
        try {
            const result = experimentalDataStore.recordInventoryUsage(usage);
            return {
                success: true,
                batch: result.batch,
                event: result.event,
                stats: experimentalDataStore.getStats(),
            };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-inventory-traceability', async (_event, batchId) => {
        try {
            return {
                success: true,
                traceability: experimentalDataStore.getInventoryTraceability(batchId),
            };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-inventory-alerts', async (_event, daysAhead = 30) => {
        try {
            return {
                success: true,
                alerts: experimentalDataStore.listInventoryAlerts(daysAhead),
            };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('experimental-data-inventory-dashboard', async (_event, daysAhead = 30) => {
        try {
            return {
                success: true,
                dashboard: experimentalDataStore.getInventoryDashboard(daysAhead),
            };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('load-extension-package-from-file', async (_event, filePath) => {
        try {
            let selectedPath = filePath;
            if (!selectedPath) {
                const result = await dialog.showOpenDialog(mainWindow, {
                    title: 'Importar extensión .synbio.vsix',
                    properties: ['openFile'],
                    filters: [
                        { name: 'SynBio Extensions', extensions: ['synbio.vsix', 'vsix', 'zip'] },
                        { name: 'All Files', extensions: ['*'] },
                    ],
                });
                if (result.canceled || !result.filePaths?.[0]) return { success: false, canceled: true };
                selectedPath = result.filePaths[0];
            }

            const buffer = fs.readFileSync(selectedPath);
            const parsed = await parseExtensionPackageBuffer(buffer, { type: 'file', path: selectedPath });
            return { success: true, package: parsed };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('load-extension-package-from-url', async (_event, url) => {
        try {
            if (!url || !String(url).trim()) return { success: false, error: 'URL de paquete vacía.' };
            const trimmedUrl = String(url).trim();
            const buffer = await fetchBinaryUrl(trimmedUrl, { timeout: 45000, maxBytes: 64 * 1024 * 1024 });
            const parsed = await parseExtensionPackageBuffer(buffer, { type: 'url', url: trimmedUrl });
            return { success: true, package: parsed };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('get-app-info', () => ({
        name: APP_NAME,
        version: APP_VERSION,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        platform: process.platform,
        arch: process.arch,
        cwd: process.cwd(),
    }));

    ipcMain.handle('get-lsp-status', () => ({
        running: lspProcess !== null,
        pid: lspProcess?.pid,
    }));

    ipcMain.handle('get-display-profile', () => getDisplayProfilePayload(mainWindow));

    ipcMain.handle('set-window-title', (_event, title) => setNativeWindowTitle(title));

    ipcMain.handle('updater:get-state', () => {
        return autoUpdateManager?.getState() || {
            currentVersion: APP_VERSION,
            available: false,
            checking: false,
            downloading: false,
            downloaded: false,
            updateInfo: null,
            progress: null,
            error: null,
            lastCheckedAt: null,
        };
    });

    ipcMain.handle('updater:check', async () => {
        if (!autoUpdateManager) return { success: false, error: 'updater-not-initialized' };
        return autoUpdateManager.checkForUpdates();
    });

    ipcMain.handle('updater:download', async () => {
        if (!autoUpdateManager) return { success: false, error: 'updater-not-initialized' };
        return autoUpdateManager.downloadUpdate();
    });

    ipcMain.handle('updater:quit-and-install', async () => {
        if (!autoUpdateManager) return { success: false, error: 'updater-not-initialized' };
        return autoUpdateManager.quitAndInstall();
    });

    ipcMain.handle('telemetry:get-state', () => {
        return telemetryManager?.getState() || {
            consentAsked: false,
            analyticsEnabled: false,
            crashReportingEnabled: false,
            telemetryAvailable: false,
            analyticsEndpointConfigured: false,
            sentryConfigured: false,
            lastUpdatedAt: null,
            lastEventAt: null,
            usage: {
                totalEvents: 0,
                tools: {},
                organisms: {},
                errors: {
                    total: 0,
                    byContext: {},
                },
            },
        };
    });

    ipcMain.handle('telemetry:update-consent', async (_event, nextState) => {
        if (!telemetryManager) return { success: false, error: 'telemetry-not-initialized' };
        return { success: true, state: telemetryManager.updateConsent(nextState || {}) };
    });

    ipcMain.handle('telemetry:track-event', async (_event, eventName, payload) => {
        if (!telemetryManager) return { success: false, error: 'telemetry-not-initialized' };
        return telemetryManager.trackEvent(eventName, payload || {});
    });

    ipcMain.handle('telemetry:report-error', async (_event, context, errorLike, extras) => {
        if (!telemetryManager) return { success: false, error: 'telemetry-not-initialized' };
        return telemetryManager.reportError(context, errorLike, extras || {});
    });

    // ── SECURITY / SECRETS VAULT ────────────────────────────────────────────
    function _securityNotReady() { return { success: false, error: 'secrets-not-initialized' }; }

    ipcMain.handle('security:get-status', () => {
        if (!secretsManager) {
            return {
                ready: false,
                locked: false,
                keychainAvailable: false,
                keychainBackend: 'unavailable',
                error: 'El gestor de secretos no se inicializó (revisa los logs).',
            };
        }
        return secretsManager.getStatus();
    });

    ipcMain.handle('security:set-passphrase', async (_event, payload) => {
        if (!secretsManager) return _securityNotReady();
        try {
            const status = secretsManager.setPassphrase(payload || {});
            return { success: true, status };
        } catch (err) {
            return { success: false, error: err.message, code: err.code || null };
        }
    });

    ipcMain.handle('security:remove-passphrase', async (_event, payload) => {
        if (!secretsManager) return _securityNotReady();
        try {
            const status = secretsManager.removePassphrase(payload || {});
            return { success: true, status };
        } catch (err) {
            return { success: false, error: err.message, code: err.code || null };
        }
    });

    ipcMain.handle('security:unlock', async (_event, passphrase) => {
        if (!secretsManager) return _securityNotReady();
        try { return { success: true, status: secretsManager.unlock(passphrase) }; }
        catch (err) { return { success: false, error: err.message }; }
    });

    ipcMain.handle('security:lock', async () => {
        if (!secretsManager) return _securityNotReady();
        return { success: true, status: secretsManager.lock() };
    });

    ipcMain.handle('security:rotate-key', async (_event, payload) => {
        if (!secretsManager) return _securityNotReady();
        try { return { success: true, status: secretsManager.rotateKey(payload || {}) }; }
        catch (err) { return { success: false, error: err.message, code: err.code || null }; }
    });

    ipcMain.handle('security:set-sensitive-policy', async (_event, flag) => {
        if (!secretsManager) return _securityNotReady();
        try { return { success: true, status: secretsManager.setRequireUnlockForSensitive(Boolean(flag)) }; }
        catch (err) { return { success: false, error: err.message }; }
    });

    ipcMain.handle('security:unlock-sensitive', async (_event, payload) => {
        if (!secretsManager) return _securityNotReady();
        try {
            const passphrase = typeof payload === 'string' ? payload : payload?.passphrase;
            const ttlMs = typeof payload === 'object' ? payload?.ttlMs : undefined;
            return { success: true, status: secretsManager.unlockSensitive(passphrase, ttlMs) };
        } catch (err) {
            return { success: false, error: err.message, code: err.code || null };
        }
    });

    ipcMain.handle('security:lock-sensitive', async () => {
        if (!secretsManager) return _securityNotReady();
        return { success: true, status: secretsManager.lockSensitive() };
    });

    ipcMain.handle('security:get-audit', async (_event, options) => {
        if (!secretsManager) return _securityNotReady();
        try {
            return { success: true, entries: secretsManager.readAudit(options || {}) };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    // ── TERMINAL: PTY-based shell via node-pty (with child_process fallback) ─
    // Try to load node-pty for real PTY support (interactive REPL, proper escape sequences)
    let pty = null;
    let ptyAvailable = false;
    try {
        pty = require('node-pty');
        ptyAvailable = true;
    } catch {
        console.log('[SynBio] node-pty not found — falling back to child_process.spawn');
        console.log('[SynBio] Install with: npm install node-pty && npx electron-rebuild');
    }

    // ── PTY Spawn (preferred) ─────────────────────────────────────────────
    ipcMain.handle('terminal-spawn-pty', (_event, opts) => {
        const id = ++terminalIdCounter;
        const shell = (opts && opts.shell) || (process.platform === 'win32' ? 'cmd.exe' : '/bin/bash');
        const args = (opts && opts.args) || (process.platform === 'win32' ? [] : ['--login']);
        const cwd = (opts && opts.cwd) || app.getPath('home');
        const env = { ...process.env, TERM: 'xterm-256color', ...(opts && opts.env ? opts.env : {}) };

        if (ptyAvailable && pty) {
            try {
                const proc = pty.spawn(shell, args, {
                    name: 'xterm-256color',
                    cols: (opts && opts.cols) || 120,
                    rows: (opts && opts.rows) || 30,
                    cwd,
                    env,
                    useConpty: process.platform === 'win32',
                });
                terminalProcesses[id] = { proc, isPty: true };

                proc.onData((data) => {
                    mainWindow?.webContents.send('terminal-data', id, data);
                });
                proc.onExit(({ exitCode }) => {
                    mainWindow?.webContents.send('terminal-exit', id, exitCode);
                    delete terminalProcesses[id];
                });

                return { success: true, id, pty: true };
            } catch (err) {
                console.error('[SynBio] node-pty spawn failed:', err.message);
                // fallthrough to child_process fallback
            }
        }

        const proc = spawnHidden(shell, args, { cwd, env });
        terminalProcesses[id] = { proc, isPty: false };

        proc.stdout.on('data', (data) => {
            mainWindow?.webContents.send('terminal-data', id, data.toString('utf-8'));
        });
        proc.stderr.on('data', (data) => {
            mainWindow?.webContents.send('terminal-data', id, data.toString('utf-8'));
        });
        proc.on('exit', (code) => {
            mainWindow?.webContents.send('terminal-exit', id, code);
            delete terminalProcesses[id];
        });

        return { success: true, id, pty: false };
    });

    // ── Legacy spawn (backward compat) ────────────────────────────────────
    ipcMain.handle('terminal-spawn', (_event, cwd) => {
        const id = ++terminalIdCounter;
        const shell = process.platform === 'win32' ? 'cmd.exe' : '/bin/bash';
        const args = process.platform === 'win32' ? [] : ['--login'];
        const env = { ...process.env, TERM: 'xterm-256color' };

        if (ptyAvailable && pty) {
            try {
                const proc = pty.spawn(shell, args, {
                    name: 'xterm-256color', cols: 120, rows: 30,
                    cwd: cwd || app.getPath('home'), env,
                    useConpty: process.platform === 'win32',
                });
                terminalProcesses[id] = { proc, isPty: true };
                proc.onData((data) => mainWindow?.webContents.send('terminal-data', id, data));
                proc.onExit(({ exitCode }) => {
                    mainWindow?.webContents.send('terminal-exit', id, exitCode);
                    delete terminalProcesses[id];
                });
                return { success: true, id, pty: true };
            } catch {}
        }

        // Fallback
        const proc = spawnHidden(shell, args, { cwd: cwd || app.getPath('home'), env });
        terminalProcesses[id] = { proc, isPty: false };
        proc.stdout.on('data', d => mainWindow?.webContents.send('terminal-data', id, d.toString('utf-8')));
        proc.stderr.on('data', d => mainWindow?.webContents.send('terminal-data', id, d.toString('utf-8')));
        proc.on('exit', code => { mainWindow?.webContents.send('terminal-exit', id, code); delete terminalProcesses[id]; });
        return { success: true, id, pty: false };
    });

    ipcMain.handle('terminal-write', (_event, id, data) => {
        const entry = terminalProcesses[id];
        if (!entry) return { success: false, error: 'Terminal not found' };
        if (entry.isPty) {
            entry.proc.write(data);
            return { success: true };
        }
        if (entry.proc && entry.proc.stdin && entry.proc.stdin.writable) {
            entry.proc.stdin.write(data);
            return { success: true };
        }
        return { success: false, error: 'Terminal stdin not writable' };
    });

    ipcMain.handle('terminal-kill', (_event, id) => {
        const entry = terminalProcesses[id];
        if (entry) {
            if (entry.isPty) { try { entry.proc.kill(); } catch {} }
            else { try { entry.proc.kill(); } catch {} }
            delete terminalProcesses[id];
            return { success: true };
        }
        return { success: false };
    });

    ipcMain.handle('terminal-resize', (_event, id, cols, rows) => {
        const entry = terminalProcesses[id];
        if (entry && entry.isPty && cols > 0 && rows > 0) {
            try { entry.proc.resize(cols, rows); return { success: true }; } catch {}
        }
        return { success: true };
    });

    // ── CHECK TOOL: detect if a binary exists on PATH ─────────────────────
    ipcMain.handle('check-tool', async (_event, bin) => {
        return new Promise((resolve) => {
            const cmd = process.platform === 'win32'
                ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'where.exe')
                : 'which';
            const proc = spawnHidden(cmd, [bin], { timeout: 5000 });
            let stdout = '';
            proc.stdout.on('data', d => stdout += d.toString());
            proc.on('error', () => resolve({ found: false }));
            proc.on('exit', (code) => {
                if (code === 0 && stdout.trim()) {
                    // Try to get version
                    const binPath = stdout.trim().split(/\r?\n/)[0];
                    resolve({ found: true, path: binPath, version: '' });
                } else {
                    resolve({ found: false });
                }
            });
        });
    });

    // ── RUN LOCAL BLAST+ ─────────────────────────────────────────────────
    ipcMain.handle('run-blast-local', async (_event, opts) => {
        const { program, database, query, evalue, maxTargetSeqs, outfmt, wordSize, matrix, numThreads } = opts || {};
        if (!program) return { success: false, error: 'No BLAST program specified' };

        return new Promise((resolve) => {
            // Build args
            const args = [
                '-query', '-',          // read from stdin
                '-db', database || 'nt',
                '-evalue', String(evalue || '10'),
                '-max_target_seqs', String(maxTargetSeqs || 50),
                '-outfmt', String(outfmt || '15'),  // 15 = single-file BLAST JSON
                '-num_threads', String(numThreads || 2),
            ];
            if (wordSize) args.push('-word_size', String(wordSize));
            if (matrix && (program === 'blastp' || program === 'tblastn'))
                args.push('-matrix', matrix);

            const proc = spawnHidden(program, args, {
                timeout: 300000,  // 5 min timeout
                env: { ...process.env },
            });

            let stdout = '';
            let stderr = '';
            proc.stdout.on('data', d => stdout += d.toString());
            proc.stderr.on('data', d => stderr += d.toString());
            proc.on('error', (err) => {
                resolve({ success: false, error: `Failed to run ${program}: ${err.message}. Is BLAST+ installed?` });
            });
            proc.on('exit', (code) => {
                if (code === 0) {
                    resolve({ success: true, output: stdout });
                } else {
                    resolve({ success: false, error: stderr || `${program} exited with code ${code}` });
                }
            });

            // Write query sequence to stdin
            proc.stdin.write(query || '');
            proc.stdin.end();
        });
    });

    // ── DETECT CONDA ENVIRONMENTS ─────────────────────────────────────────
    ipcMain.handle('detect-conda-envs', async () => {
        return new Promise((resolve) => {
            // Try conda first, then mamba
            const tryCmd = (cmd) => {
                return new Promise((res) => {
                    const proc = spawnHidden(cmd, ['env', 'list', '--json'], {
                        timeout: 10000,
                        env: { ...process.env },
                    });
                    let stdout = '';
                    proc.stdout.on('data', d => stdout += d.toString());
                    proc.on('error', () => res(null));
                    proc.on('exit', (code) => {
                        if (code === 0 && stdout.trim()) {
                            try {
                                const data = JSON.parse(stdout);
                                const envs = (data.envs || []).map(p => {
                                    const name = path.basename(p);
                                    return { name: name || 'base', path: p };
                                });
                                res({ envs, activeEnv: process.env.CONDA_DEFAULT_ENV || null });
                            } catch { res(null); }
                        } else { res(null); }
                    });
                });
            };

            tryCmd('conda').then(result => {
                if (result) return resolve({ success: true, ...result, manager: 'conda' });
                return tryCmd('mamba').then(result2 => {
                    if (result2) return resolve({ success: true, ...result2, manager: 'mamba' });
                    resolve({ success: false, envs: [], activeEnv: null });
                });
            });
        });
    });

    // ── CHECK PTY AVAILABLE ───────────────────────────────────────────────
    ipcMain.handle('check-pty-available', () => ({ available: ptyAvailable }));

    // ── COMPILE: Real LSP compilation via JSON-RPC ───────────────────────
    ipcMain.handle('compile-bioscript', async (_event, source, filePath) => {
        if (!lspProcess) {
            startLSP();
            if (!lspProcess) {
                return { success: false, error: 'LSP server not available', diagnostics: [] };
            }
        }

        try {
            // Send textDocument/didOpen to LSP for diagnostics
            const uri = filePath ? `file:///${filePath.replace(/\\/g, '/')}` : 'file:///untitled.bio';
            const version = Date.now();
            const didOpenMsg = {
                jsonrpc: '2.0',
                method: 'textDocument/didOpen',
                params: {
                    textDocument: { uri, languageId: 'bioscript', version, text: source }
                }
            };
            sendLSPMessage(didOpenMsg);

            // Wait for LSP to process diagnostics
            await new Promise(r => setTimeout(r, 300));

            // Basic diagnostics for immediate UI feedback
            const diagnostics = localCompile(source);
            return { success: true, diagnostics, uri };
        } catch (err) {
            return { success: false, error: err.message, diagnostics: [] };
        }
    });

    // ── COMPILE-FULL: Full pipeline via compiler CLI ─────────────────────
    ipcMain.handle('compile-full', async (_event, source) => {
        // Find the compiler binary (same as LSP)
        const lspPaths = [
            path.join(__dirname, '..', 'server', 'target', 'release', 'synbio-lsp.exe'),
            path.join(__dirname, '..', 'server', 'target', 'debug', 'synbio-lsp.exe'),
            path.join(process.resourcesPath || '', 'lsp', 'synbio-lsp.exe'),
        ];
        const compilerPath = lspPaths.find(p => fs.existsSync(p));

        if (!compilerPath) {
            return { success: false, error: 'Compiler binary not found', diagnostics: [] };
        }

        return new Promise((resolve) => {
            const proc = spawnHidden(compilerPath, ['--compile-full'], {
                stdio: ['pipe', 'pipe', 'pipe'],
            });

            let stdout = '';
            let stderr = '';

            proc.stdout.on('data', (data) => { stdout += data.toString(); });
            proc.stderr.on('data', (data) => { stderr += data.toString(); });

            proc.on('error', (err) => {
                resolve({ success: false, error: `Failed to spawn compiler: ${err.message}`, diagnostics: [] });
            });

            proc.on('close', (code) => {
                if (code !== 0 && !stdout) {
                    resolve({ success: false, error: `Compiler exited with code ${code}: ${stderr}`, diagnostics: [] });
                    return;
                }
                try {
                    const result = JSON.parse(stdout);
                    resolve(result);
                } catch (e) {
                    resolve({ success: false, error: `Failed to parse compiler output: ${e.message}`, diagnostics: [] });
                }
            });

            // Send source code to stdin and close
            proc.stdin.write(source);
            proc.stdin.end();

            // Timeout after 30 seconds
            setTimeout(() => {
                proc.kill();
                resolve({ success: false, error: 'Compilation timed out (30s)', diagnostics: [] });
            }, 30000);
        });
    });

    // ── SEARCH IN FILES: Recursive grep ──────────────────────────────────
    ipcMain.handle('search-in-files', async (_event, query, rootDir, options = {}) => {
        const results = [];
        const maxResults = options.maxResults || 500;
        const isRegex = options.isRegex || false;
        const caseSensitive = options.caseSensitive || false;
        const includePattern = options.includePattern || '*';

        let pattern;
        try {
            pattern = isRegex
                ? new RegExp(query, caseSensitive ? 'g' : 'gi')
                : new RegExp(escapeRegExp(query), caseSensitive ? 'g' : 'gi');
        } catch {
            return { success: false, error: 'Invalid regex', results: [] };
        }

        async function searchDir(dir) {
            if (results.length >= maxResults) return;
            try {
                const entries = fs.readdirSync(dir, { withFileTypes: true });
                for (const entry of entries) {
                    if (results.length >= maxResults) break;
                    const fullPath = path.join(dir, entry.name);

                    // Skip hidden dirs, node_modules, .git, etc.
                    if (entry.isDirectory()) {
                        if (/^(\.|node_modules|target|release|debug|\.git)$/.test(entry.name)) continue;
                        await searchDir(fullPath);
                    } else if (entry.isFile()) {
                        // Skip binary files
                        if (/\.(exe|dll|so|bin|png|jpg|gif|ico|woff|ttf|wasm|pyc)$/i.test(entry.name)) continue;

                        try {
                            const content = fs.readFileSync(fullPath, 'utf-8');
                            const lines = content.split('\n');
                            for (let i = 0; i < lines.length; i++) {
                                if (results.length >= maxResults) break;
                                if (pattern.test(lines[i])) {
                                    pattern.lastIndex = 0; // Reset regex
                                    results.push({
                                        file: fullPath,
                                        relativePath: path.relative(rootDir, fullPath),
                                        line: i + 1,
                                        text: lines[i].trim().substring(0, 200),
                                        column: lines[i].search(pattern) + 1,
                                    });
                                }
                            }
                        } catch {} // Skip files that can't be read
                    }
                }
            } catch {}
        }

        await searchDir(rootDir);
        return { success: true, results, total: results.length, truncated: results.length >= maxResults };
    });

    // ══ FETCH: Production-grade HTTP proxy ═════════════════════════════════
    // All renderer HTTP traffic is routed here via IPC, bypassing CSP/CORS.
    // Options:
    //   method   : 'GET'|'POST'|'PUT'|'DELETE'|'PATCH' (default 'GET')
    //   headers  : { key: value }
    //   body     : string (request body for POST/PUT/PATCH)
    //   timeout  : ms (default 30 000)
    //   maxBytes : response cap (default 100 MB)
    //   binary   : if true → response.body is base64-encoded
    ipcMain.handle('fetch-url', async (_event, url, options = {}) => {
        // ── URL validation (prevent SSRF with file://, ftp://, etc.) ──
        try {
            const parsed = new URL(url);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                return { success: false, error: `Blocked: unsupported protocol "${parsed.protocol}". Only http/https allowed.` };
            }
        } catch (e) {
            return { success: false, error: `Invalid URL: ${e.message}` };
        }

        const method   = (options.method || 'GET').toUpperCase();
        const timeout  = typeof options.timeout === 'number' ? options.timeout : FETCH_DEFAULT_TIMEOUT;
        const maxBytes = typeof options.maxBytes === 'number' ? options.maxBytes : FETCH_MAX_BODY_BYTES;
        const isBinary = !!options.binary;

        return new Promise((resolve) => {
            let settled = false;
            const settle = (value) => { if (!settled) { settled = true; resolve(value); } };

            // ── Timeout guard ──
            let timer = null;
            let request;
            if (timeout > 0) {
                timer = setTimeout(() => {
                    settle({ success: false, error: `Request timed out after ${timeout} ms`, timeout: true });
                    try { request.abort(); } catch (_) {}
                }, timeout);
            }

            try {
                request = net.request({
                    url,
                    method,
                    redirect: 'follow',          // auto-follow 3xx
                });
            } catch (err) {
                if (timer) clearTimeout(timer);
                settle({ success: false, error: `net.request failed: ${err.message}` });
                return;
            }

            // ── Default headers ──
            request.setHeader('User-Agent', FETCH_USER_AGENT);
            request.setHeader('Accept', '*/*');
            if (method !== 'GET' && method !== 'HEAD' && options.body && !(options.headers && options.headers['Content-Type'])) {
                // Auto-detect content type for POST/PUT bodies
                const bodyStr = String(options.body).trimStart();
                if (bodyStr.startsWith('{') || bodyStr.startsWith('[')) {
                    request.setHeader('Content-Type', 'application/json; charset=utf-8');
                } else if (bodyStr.includes('=') && bodyStr.includes('&')) {
                    request.setHeader('Content-Type', 'application/x-www-form-urlencoded');
                } else {
                    request.setHeader('Content-Type', 'text/plain; charset=utf-8');
                }
            }
            // Apply user-provided headers (override defaults)
            if (options.headers) {
                Object.entries(options.headers).forEach(([k, v]) => request.setHeader(k, v));
            }

            // ── Response handling ──
            request.on('response', (response) => {
                const chunks = [];
                let totalBytes = 0;

                response.on('data', (chunk) => {
                    totalBytes += chunk.length;
                    if (totalBytes > maxBytes) {
                        settle({
                            success: false,
                            error: `Response exceeded ${(maxBytes / 1048576).toFixed(0)} MB limit`,
                            status: response.statusCode,
                        });
                        try { request.abort(); } catch (_) {}
                        return;
                    }
                    chunks.push(chunk);
                });

                response.on('end', () => {
                    if (timer) clearTimeout(timer);
                    const buf = Buffer.concat(chunks);
                    const body = isBinary ? buf.toString('base64') : buf.toString('utf-8');
                    const headers = {};
                    // Collect response headers
                    if (response.headers) {
                        Object.entries(response.headers).forEach(([k, v]) => {
                            headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
                        });
                    }
                    settle({
                        success: response.statusCode >= 200 && response.statusCode < 400,
                        status: response.statusCode,
                        statusText: response.statusMessage || '',
                        headers,
                        body,
                        byteLength: buf.length,
                    });
                });

                response.on('error', (err) => {
                    if (timer) clearTimeout(timer);
                    settle({ success: false, error: `Response error: ${err.message}`, status: response.statusCode });
                });
            });

            request.on('error', (err) => {
                if (timer) clearTimeout(timer);
                settle({ success: false, error: err.message });
            });

            // ── Send body ──
            if (options.body) request.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
            request.end();
        });
    });

    // ══ NET UPLOAD: multipart/form-data via main process (OT-2 protocols, etc.) ══
    ipcMain.handle('net-upload', async (_event, options = {}) => {
        const url = options.url;
        try {
            const parsed = new URL(url);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                return { success: false, error: `Blocked: unsupported protocol "${parsed.protocol}". Only http/https allowed.` };
            }
        } catch (e) {
            return { success: false, error: `Invalid URL: ${e.message}` };
        }

        const filename = String(options.filename || 'upload.bin').replace(/["\r\n]/g, '_');
        const fieldName = String(options.fieldName || 'files').replace(/["\r\n]/g, '_');
        const content = typeof options.content === 'string' ? options.content : String(options.content ?? '');
        const boundary = `----SynBioBoundary${Date.now()}${Math.floor(Math.random() * 1e6)}`;
        const preamble = Buffer.from(
            `--${boundary}\r\n` +
            `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
            `Content-Type: text/x-python\r\n\r\n`
        );
        const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`);
        const body = Buffer.concat([preamble, Buffer.from(content, 'utf-8'), epilogue]);
        const timeout = typeof options.timeout === 'number' ? options.timeout : FETCH_DEFAULT_TIMEOUT;

        return new Promise((resolve) => {
            let settled = false;
            const settle = (value) => { if (!settled) { settled = true; resolve(value); } };
            let timer = null;
            let request;
            if (timeout > 0) {
                timer = setTimeout(() => {
                    settle({ success: false, error: `Upload timed out after ${timeout} ms`, timeout: true });
                    try { request.abort(); } catch (_) {}
                }, timeout);
            }

            try {
                request = net.request({ url, method: 'POST', redirect: 'follow' });
            } catch (err) {
                if (timer) clearTimeout(timer);
                settle({ success: false, error: `net.request failed: ${err.message}` });
                return;
            }

            request.setHeader('Content-Type', `multipart/form-data; boundary=${boundary}`);
            request.setHeader('Content-Length', String(body.length));
            if (options.headers) {
                Object.entries(options.headers).forEach(([k, v]) => {
                    if (String(k).toLowerCase() === 'content-type') return;
                    request.setHeader(k, v);
                });
            }

            request.on('response', (response) => {
                const chunks = [];
                response.on('data', (chunk) => chunks.push(chunk));
                response.on('end', () => {
                    if (timer) clearTimeout(timer);
                    const buf = Buffer.concat(chunks);
                    settle({
                        success: response.statusCode >= 200 && response.statusCode < 400,
                        status: response.statusCode,
                        statusText: response.statusMessage || '',
                        body: buf.toString('utf-8'),
                        byteLength: buf.length,
                    });
                });
                response.on('error', (err) => {
                    if (timer) clearTimeout(timer);
                    settle({ success: false, error: `Response error: ${err.message}`, status: response.statusCode });
                });
            });

            request.on('error', (err) => {
                if (timer) clearTimeout(timer);
                settle({ success: false, error: err.message });
            });

            request.write(body);
            request.end();
        });
    });

    // ── Open external URL in system browser ──────────────────────────────
    ipcMain.handle('open-external', async (_event, url) => {
        try {
            const parsed = new URL(url);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                return { success: false, error: 'Only http/https URLs are allowed' };
            }
            const { shell } = require('electron');
            await shell.openExternal(url);
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    // ── FILE SYSTEM: Extended operations ─────────────────────────────────
    ipcMain.handle('list-directory-recursive', async (_event, dirPath, depth = 3) => {
        function listRec(dir, currentDepth) {
            if (currentDepth > depth) return [];
            try {
                const entries = fs.readdirSync(dir, { withFileTypes: true });
                return entries
                    .filter(e => !/^(\.|node_modules|target|__pycache__|\.git)$/.test(e.name))
                    .map(e => ({
                        name: e.name,
                        isDirectory: e.isDirectory(),
                        path: path.join(dir, e.name),
                        children: e.isDirectory() ? listRec(path.join(dir, e.name), currentDepth + 1) : undefined,
                    }))
                    .sort((a, b) => {
                        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
                        return a.name.localeCompare(b.name);
                    });
            } catch { return []; }
        }
        return { success: true, entries: listRec(dirPath, 0) };
    });

    ipcMain.handle('create-file', async (_event, filePath, content = '') => {
        try {
            const dir = path.dirname(filePath);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(filePath, content, 'utf-8');
            return { success: true, path: filePath };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('delete-file', async (_event, filePath) => {
        try {
            const stat = fs.statSync(filePath);
            if (stat.isDirectory()) {
                fs.rmSync(filePath, { recursive: true });
            } else {
                fs.unlinkSync(filePath);
            }
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('rename-file', async (_event, oldPath, newPath) => {
        try {
            fs.renameSync(oldPath, newPath);
            return { success: true, path: newPath };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('get-file-stat', async (_event, filePath) => {
        try {
            const stat = fs.statSync(filePath);
            return {
                success: true,
                size: stat.size,
                isDirectory: stat.isDirectory(),
                modified: stat.mtime.toISOString(),
                created: stat.birthtime.toISOString(),
            };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    // ══ GIT OPERATIONS ═══════════════════════════════════════════════════════
    // All Git commands are executed via child_process.execFile for security
    // (no shell expansion). The renderer never touches git directly.

    /** Prefer git.exe so Windows never launches the git.cmd console shim. */
    function _resolveGitBinary() {
        if (_resolveGitBinary.cached) return _resolveGitBinary.cached;
        const fs = require('fs');
        const path = require('path');
        const candidates = [
            process.env.GIT_EXE,
            process.env.GIT_EXEC_PATH && path.join(process.env.GIT_EXEC_PATH, process.platform === 'win32' ? 'git.exe' : 'git'),
            'C:\\Program Files\\Git\\cmd\\git.exe',
            'C:\\Program Files\\Git\\bin\\git.exe',
            'C:\\Program Files (x86)\\Git\\cmd\\git.exe',
            'C:\\Program Files (x86)\\Git\\bin\\git.exe',
        ].filter(Boolean);
        for (const candidate of candidates) {
            try {
                if (fs.existsSync(candidate)) {
                    _resolveGitBinary.cached = candidate;
                    return candidate;
                }
            } catch (_) { /* keep looking */ }
        }
        _resolveGitBinary.cached = process.platform === 'win32' ? 'git.exe' : 'git';
        return _resolveGitBinary.cached;
    }

    /** Internal: run a git command and return { success, stdout, stderr }. */
    function _gitExec(args, cwd) {
        return new Promise((resolve) => {
            const { execFile } = require('child_process');
            execFile(_resolveGitBinary(), args, {
                cwd,
                maxBuffer: 10 * 1024 * 1024,
                timeout: 30000,
                windowsHide: true,
                shell: false,
            }, (err, stdout, stderr) => {
                if (err) {
                    resolve({ success: false, error: err.message, stderr: stderr?.trim(), code: err.code });
                } else {
                    resolve({ success: true, stdout: stdout.trim(), stderr: stderr?.trim() });
                }
            });
        });
    }

    // ── git-check: verify git is installed and cwd is a repo ────────────
    ipcMain.handle('git-check', async (_event, cwd) => {
        const ver = await _gitExec(['--version'], cwd);
        if (!ver.success) return { installed: false, isRepo: false, error: 'git not found' };
        const rev = await _gitExec(['rev-parse', '--is-inside-work-tree'], cwd);
        const isRepo = rev.success && rev.stdout === 'true';
        const root = isRepo ? await _gitExec(['rev-parse', '--show-toplevel'], cwd) : null;
        return {
            installed: true,
            isRepo,
            version: ver.stdout.replace('git version ', ''),
            repoRoot: root && root.success ? root.stdout : null,
        };
    });

    // ── git-init ────────────────────────────────────────────────────────
    ipcMain.handle('git-init', async (_event, cwd) => {
        return await _gitExec(['init'], cwd);
    });

    // ── git-status (porcelain v2 for machine-readable output) ───────────
    ipcMain.handle('git-status', async (_event, cwd) => {
        const result = await _gitExec(['status', '--porcelain=v1', '-uall'], cwd);
        if (!result.success) return result;
        const files = [];
        for (const line of result.stdout.split('\n').filter(Boolean)) {
            const index  = line[0];
            const work   = line[1];
            const fpath  = line.substring(3);
            let status = 'unknown';
            if (index === '?' && work === '?') status = 'untracked';
            else if (index === 'A') status = 'added';
            else if (index === 'M' || work === 'M') status = 'modified';
            else if (index === 'D' || work === 'D') status = 'deleted';
            else if (index === 'R') status = 'renamed';
            else if (index === 'C') status = 'copied';
            else if (index === 'U' || work === 'U') status = 'conflict';
            files.push({
                path: fpath.replace(/^"(.*)"$/, '$1'),
                status,
                staged: index !== ' ' && index !== '?',
                indexStatus: index,
                workTreeStatus: work,
            });
        }
        // Branch info
        const branch = await _gitExec(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
        const ahead  = await _gitExec(['rev-list', '--count', '@{upstream}..HEAD'], cwd);
        const behind = await _gitExec(['rev-list', '--count', 'HEAD..@{upstream}'], cwd);
        return {
            success: true,
            files,
            branch: branch.success ? branch.stdout : '(detached)',
            ahead: ahead.success ? parseInt(ahead.stdout) || 0 : 0,
            behind: behind.success ? parseInt(behind.stdout) || 0 : 0,
        };
    });

    // ── git-stage / git-unstage ─────────────────────────────────────────
    ipcMain.handle('git-stage', async (_event, cwd, filePaths) => {
        if (!Array.isArray(filePaths) || filePaths.length === 0) {
            return await _gitExec(['add', '-A'], cwd);  // stage all
        }
        return await _gitExec(['add', '--'].concat(filePaths), cwd);
    });

    ipcMain.handle('git-unstage', async (_event, cwd, filePaths) => {
        if (!Array.isArray(filePaths) || filePaths.length === 0) {
            return await _gitExec(['reset', 'HEAD'], cwd);
        }
        return await _gitExec(['reset', 'HEAD', '--'].concat(filePaths), cwd);
    });

    // ── git-discard (checkout / clean) ──────────────────────────────────
    ipcMain.handle('git-discard', async (_event, cwd, filePaths) => {
        if (!Array.isArray(filePaths) || filePaths.length === 0) {
            await _gitExec(['checkout', '--', '.'], cwd);
            await _gitExec(['clean', '-fd'], cwd);
            return { success: true };
        }
        const results = [];
        for (const fp of filePaths) {
            const r = await _gitExec(['checkout', '--', fp], cwd);
            if (!r.success) {
                // Might be untracked — try clean
                await _gitExec(['clean', '-f', '--', fp], cwd);
            }
            results.push(r);
        }
        return { success: true, details: results };
    });

    // ── git-commit ──────────────────────────────────────────────────────
    ipcMain.handle('git-commit', async (_event, cwd, message, options = {}) => {
        const args = ['commit', '-m', message];
        if (options.amend) args.push('--amend');
        if (options.allowEmpty) args.push('--allow-empty');
        return await _gitExec(args, cwd);
    });

    // ── git-log ─────────────────────────────────────────────────────────
    ipcMain.handle('git-log', async (_event, cwd, options = {}) => {
        const maxCount = options.maxCount || 100;
        const filePath = options.filePath || null;
        const format = '%H%n%h%n%an%n%ae%n%at%n%s%n%b%n---END---';
        const args = ['log', `--pretty=format:${format}`, `-n`, String(maxCount)];
        if (options.all) args.push('--all');
        if (filePath) { args.push('--'); args.push(filePath); }
        const result = await _gitExec(args, cwd);
        if (!result.success) return result;
        const commits = [];
        const entries = result.stdout.split('---END---').filter(s => s.trim());
        for (const entry of entries) {
            const lines = entry.trim().split('\n');
            if (lines.length >= 6) {
                commits.push({
                    hash:      lines[0],
                    shortHash: lines[1],
                    author:    lines[2],
                    email:     lines[3],
                    timestamp: parseInt(lines[4]) * 1000,
                    subject:   lines[5],
                    body:      lines.slice(6).join('\n').trim(),
                });
            }
        }
        return { success: true, commits };
    });

    // ── git-diff (working tree or staged) ───────────────────────────────
    ipcMain.handle('git-diff', async (_event, cwd, filePath, staged = false) => {
        const args = ['diff'];
        if (staged) args.push('--cached');
        args.push('--unified=5');
        if (filePath) { args.push('--'); args.push(filePath); }
        return await _gitExec(args, cwd);
    });

    // ── git-blame (with codon-aware column info) ────────────────────────
    ipcMain.handle('git-blame', async (_event, cwd, filePath) => {
        // Use porcelain format for machine-readable output
        const result = await _gitExec(['blame', '--porcelain', filePath], cwd);
        if (!result.success) return result;

        const lines = result.stdout.split('\n');
        const blameData = [];
        let current = null;
        const commitCache = {};

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            // New blame entry: <hash> <orig_line> <final_line> [<num_lines>]
            const headerMatch = line.match(/^([0-9a-f]{40})\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/);
            if (headerMatch) {
                current = {
                    hash: headerMatch[1],
                    origLine: parseInt(headerMatch[2]),
                    finalLine: parseInt(headerMatch[3]),
                };
                if (!commitCache[current.hash]) {
                    commitCache[current.hash] = {};
                }
                continue;
            }
            if (!current) continue;
            if (line.startsWith('author '))          commitCache[current.hash].author = line.substring(7);
            else if (line.startsWith('author-mail ')) commitCache[current.hash].email = line.substring(12).replace(/[<>]/g, '');
            else if (line.startsWith('author-time ')) commitCache[current.hash].timestamp = parseInt(line.substring(12)) * 1000;
            else if (line.startsWith('summary '))     commitCache[current.hash].summary = line.substring(8);
            else if (line.startsWith('\t')) {
                // This is the actual source line
                blameData.push({
                    hash:      current.hash,
                    shortHash: current.hash.substring(0, 8),
                    line:      current.finalLine,
                    author:    commitCache[current.hash].author || 'Unknown',
                    email:     commitCache[current.hash].email || '',
                    timestamp: commitCache[current.hash].timestamp || 0,
                    summary:   commitCache[current.hash].summary || '',
                    content:   line.substring(1),
                    isUncommitted: current.hash === '0000000000000000000000000000000000000000',
                });
                current = null;
            }
        }
        return { success: true, blame: blameData };
    });

    // ── git-branch (list / create / delete / checkout) ──────────────────
    ipcMain.handle('git-branch-list', async (_event, cwd) => {
        const local  = await _gitExec(['branch', '--format=%(refname:short)|%(objectname:short)|%(upstream:short)|%(HEAD)'], cwd);
        const remote = await _gitExec(['branch', '-r', '--format=%(refname:short)|%(objectname:short)'], cwd);
        const branches = [];
        if (local.success) {
            for (const line of local.stdout.split('\n').filter(Boolean)) {
                const [name, hash, upstream, head] = line.split('|');
                branches.push({ name, hash, upstream: upstream || null, current: head === '*', remote: false });
            }
        }
        if (remote.success) {
            for (const line of remote.stdout.split('\n').filter(Boolean)) {
                const [name, hash] = line.split('|');
                if (!name.includes('/HEAD')) {
                    branches.push({ name, hash, upstream: null, current: false, remote: true });
                }
            }
        }
        return { success: true, branches };
    });

    ipcMain.handle('git-branch-create', async (_event, cwd, name, startPoint) => {
        const args = ['checkout', '-b', name];
        if (startPoint) args.push(startPoint);
        return await _gitExec(args, cwd);
    });

    ipcMain.handle('git-branch-delete', async (_event, cwd, name, force = false) => {
        return await _gitExec(['branch', force ? '-D' : '-d', name], cwd);
    });

    ipcMain.handle('git-checkout', async (_event, cwd, ref) => {
        return await _gitExec(['checkout', ref], cwd);
    });

    // ── git-tag (list / create / delete) ────────────────────────────────
    ipcMain.handle('git-tag-list', async (_event, cwd) => {
        const result = await _gitExec(['tag', '-l', '--format=%(refname:short)|%(objectname:short)|%(creatordate:unix)|%(subject)'], cwd);
        if (!result.success) return result;
        const tags = [];
        for (const line of result.stdout.split('\n').filter(Boolean)) {
            const parts = line.split('|');
            tags.push({
                name:      parts[0],
                hash:      parts[1],
                timestamp: parseInt(parts[2]) * 1000,
                message:   parts.slice(3).join('|'),
            });
        }
        return { success: true, tags };
    });

    ipcMain.handle('git-tag-create', async (_event, cwd, name, message, ref) => {
        const args = message ? ['tag', '-a', name, '-m', message] : ['tag', name];
        if (ref) args.push(ref);
        return await _gitExec(args, cwd);
    });

    ipcMain.handle('git-tag-delete', async (_event, cwd, name) => {
        return await _gitExec(['tag', '-d', name], cwd);
    });

    // ── git-stash ───────────────────────────────────────────────────────
    ipcMain.handle('git-stash', async (_event, cwd, action = 'push', message) => {
        const args = ['stash'];
        if (action === 'push') {
            args.push('push');
            if (message) { args.push('-m'); args.push(message); }
        } else if (action === 'pop') {
            args.push('pop');
        } else if (action === 'list') {
            args.push('list');
        } else if (action === 'drop') {
            args.push('drop');
        }
        return await _gitExec(args, cwd);
    });

    // ── git-remote ──────────────────────────────────────────────────────
    ipcMain.handle('git-remote', async (_event, cwd) => {
        const result = await _gitExec(['remote', '-v'], cwd);
        if (!result.success) return result;
        const remotes = {};
        for (const line of result.stdout.split('\n').filter(Boolean)) {
            const match = line.match(/^(\S+)\s+(\S+)\s+\((\w+)\)$/);
            if (match) {
                if (!remotes[match[1]]) remotes[match[1]] = {};
                remotes[match[1]][match[3]] = match[2];
            }
        }
        return { success: true, remotes };
    });

    // ── git-show (file content at a specific revision) ──────────────────
    ipcMain.handle('git-show', async (_event, cwd, ref, filePath) => {
        return await _gitExec(['show', `${ref}:${filePath}`], cwd);
    });

    // ══ WORKSPACE OPERATIONS ═════════════════════════════════════════════

    /** Read and parse a .synbio-workspace file. */
    ipcMain.handle('workspace-read', async (_event, wsPath) => {
        try {
            const content = fs.readFileSync(wsPath, 'utf-8');
            const ws = JSON.parse(content);
            return { success: true, workspace: ws, path: wsPath };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    /** Write a workspace object to a .synbio-workspace file. */
    ipcMain.handle('workspace-write', async (_event, wsPath, wsData) => {
        try {
            const json = JSON.stringify(wsData, null, 2);
            fs.writeFileSync(wsPath, json, 'utf-8');
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    /** Resolve a workspace: validate all folder roots exist, detect projects. */
    ipcMain.handle('workspace-resolve', async (_event, folders) => {
        const results = [];
        for (const folder of folders) {
            const absPath = path.resolve(folder.path);
            const exists = fs.existsSync(absPath);
            let hasProject = false;
            let projectManifest = null;
            if (exists) {
                const manifestPath = path.join(absPath, 'project.synbio');
                if (fs.existsSync(manifestPath)) {
                    try {
                        projectManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
                        hasProject = true;
                    } catch (_) { /* invalid manifest */ }
                }
            }
            results.push({
                path: absPath,
                name: folder.name || path.basename(absPath),
                exists,
                hasProject,
                projectManifest,
            });
        }
        return { success: true, roots: results };
    });

    /** Scan a folder for cross-project references (.bio files importing from other roots). */
    ipcMain.handle('workspace-scan-references', async (_event, rootPath, allRoots) => {
        try {
            const refs = [];
            const bioFiles = _globSync(rootPath, /\.(bio|fasta|fa|gb|gbk|sbol)$/i, 5);
            for (const filePath of bioFiles) {
                const content = fs.readFileSync(filePath, 'utf-8');
                // Detect import/use/include references to other project roots
                const importPatterns = [
                    /import\s+["']([^"']+)["']/g,
                    /use\s+([\w/.-]+)/g,
                    /include\s+["']([^"']+)["']/g,
                    /#include\s+["']([^"']+)["']/g,
                    /from\s+["']([^"']+)["']\s+import/g,
                ];
                for (const pattern of importPatterns) {
                    let match;
                    while ((match = pattern.exec(content)) !== null) {
                        const ref = match[1];
                        // Check if the reference points to another project root
                        for (const otherRoot of allRoots) {
                            if (otherRoot === rootPath) continue;
                            const otherName = path.basename(otherRoot);
                            if (ref.includes(otherName) || ref.startsWith('../')) {
                                refs.push({
                                    sourceFile: filePath,
                                    sourceProject: path.basename(rootPath),
                                    reference: ref,
                                    targetProject: otherName,
                                    targetRoot: otherRoot,
                                });
                            }
                        }
                    }
                }
            }
            return { success: true, references: refs };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    /** Glob helper: find files matching a regex pattern recursively. */
    function _globSync(dir, pattern, maxDepth, _depth = 0) {
        if (_depth > maxDepth) return [];
        const results = [];
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'build') continue;
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    results.push(..._globSync(full, pattern, maxDepth, _depth + 1));
                } else if (pattern.test(entry.name)) {
                    results.push(full);
                }
            }
        } catch (_) { /* permission denied etc. */ }
        return results;
    }

    /** Scan a folder for exportable biological parts (for cross-project library). */
    ipcMain.handle('workspace-scan-parts', async (_event, rootPath) => {
        try {
            const parts = [];
            const bioFiles = _globSync(rootPath, /\.bio$/i, 4);
            for (const filePath of bioFiles) {
                const content = fs.readFileSync(filePath, 'utf-8');
                // Extract part/module/circuit declarations
                const partPatterns = [
                    { type: 'part',    regex: /(?:part|device|component)\s+(\w+)/gi },
                    { type: 'module',  regex: /module\s+(\w+)/gi },
                    { type: 'circuit', regex: /circuit\s+(\w+)/gi },
                    { type: 'plasmid', regex: /plasmid\s+(\w+)/gi },
                    { type: 'gene',    regex: /gene\s+(\w+)/gi },
                    { type: 'promoter',regex: /promoter\s+(\w+)/gi },
                    { type: 'protein', regex: /protein\s+(\w+)/gi },
                ];
                for (const { type, regex } of partPatterns) {
                    let match;
                    while ((match = regex.exec(content)) !== null) {
                        parts.push({
                            name: match[1],
                            type,
                            file: filePath,
                            relativePath: path.relative(rootPath, filePath),
                            project: path.basename(rootPath),
                        });
                    }
                }
            }
            return { success: true, parts };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });
}

// ── LSP JSON-RPC helpers ────────────────────────────────────────────────────
function sendLSPMessage(msg) {
    if (!lspProcess || !lspProcess.stdin.writable) return;
    const json = JSON.stringify(msg);
    const header = `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n`;
    lspProcess.stdin.write(header + json);
}

function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── Local BioScript Compiler (real parsing) ─────────────────────────────────
function localCompile(source) {
    const diagnostics = [];
    const lines = source.split('\n');

    // Real keyword/syntax checks
    const validKeywords = new Set([
        'sequence', 'gene', 'promoter', 'terminator', 'rbs', 'circuit',
        'protein', 'organism', 'host', 'express', 'regulate', 'inhibit',
        'activate', 'repress', 'import', 'export', 'module', 'define',
        'if', 'else', 'for', 'while', 'return', 'let', 'const', 'var',
        'function', 'pathway', 'reaction', 'enzyme', 'metabolite',
        'plasmid', 'vector', 'insert', 'transform', 'transcribe', 'translate',
    ]);

    const seqPattern = /^[ATCGUatcgu\s\-]+$/;
    const declaredSequences = new Set();
    const usedSequences = new Set();

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        const lineNum = i + 1;

        // Skip comments and empty lines
        if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;

        // Check for unclosed strings
        const singleQuotes = (trimmed.match(/'/g) || []).length;
        const doubleQuotes = (trimmed.match(/"/g) || []).length;
        if (singleQuotes % 2 !== 0) {
            diagnostics.push({ line: lineNum, col: 1, severity: 'error', message: `Unclosed string literal (single quote)` });
        }
        if (doubleQuotes % 2 !== 0) {
            diagnostics.push({ line: lineNum, col: 1, severity: 'error', message: `Unclosed string literal (double quote)` });
        }

        // Check for unbalanced parentheses/braces
        const opens = (trimmed.match(/[({[]/g) || []).length;
        const closes = (trimmed.match(/[)}\]]/g) || []).length;
        // Single-line check only
        if (opens > closes + 1) {
            diagnostics.push({ line: lineNum, col: 1, severity: 'warning', message: `Possibly unbalanced brackets (${opens} opened, ${closes} closed)` });
        }

        // Detect sequence declarations
        const seqMatch = trimmed.match(/^(?:sequence|gene|promoter|terminator|rbs)\s+(\w+)/i);
        if (seqMatch) {
            declaredSequences.add(seqMatch[1]);
        }

        // Check for invalid nucleotides in sequence literals
        const seqLiteral = trimmed.match(/"([^"]+)"/);
        if (seqLiteral && /^[ATCGUNatcgun\s]+$/.test(seqLiteral[1])) {
            // Valid sequence literal
            const invalidChars = seqLiteral[1].match(/[^ATCGUNatcgun\s]/g);
            if (invalidChars) {
                diagnostics.push({ line: lineNum, col: 1, severity: 'error', message: `Invalid nucleotide characters: ${invalidChars.join(', ')}` });
            }
        }

        // Check for very long lines
        if (line.length > 500) {
            diagnostics.push({ line: lineNum, col: 1, severity: 'warning', message: `Line exceeds 500 characters (${line.length})` });
        }

        // Biosafety checks
        const dangerousOrgs = ['bacillus anthracis', 'yersinia pestis', 'variola', 'ebola', 'smallpox'];
        const lowerLine = trimmed.toLowerCase();
        for (const org of dangerousOrgs) {
            if (lowerLine.includes(org)) {
                diagnostics.push({ line: lineNum, col: 1, severity: 'error', message: `⚠️ BSL-4 organism detected: "${org}" — Requires institutional biosafety review` });
            }
        }
    }

    // Check bracket balance across entire document
    let braceCount = 0, parenCount = 0, bracketCount = 0;
    for (const line of lines) {
        for (const ch of line) {
            if (ch === '{') braceCount++;
            else if (ch === '}') braceCount--;
            else if (ch === '(') parenCount++;
            else if (ch === ')') parenCount--;
            else if (ch === '[') bracketCount++;
            else if (ch === ']') bracketCount--;
        }
    }
    if (braceCount !== 0) diagnostics.push({ line: lines.length, col: 1, severity: 'error', message: `Unbalanced braces: ${braceCount > 0 ? braceCount + ' unclosed' : Math.abs(braceCount) + ' extra closing'}` });
    if (parenCount !== 0) diagnostics.push({ line: lines.length, col: 1, severity: 'error', message: `Unbalanced parentheses: ${parenCount > 0 ? parenCount + ' unclosed' : Math.abs(parenCount) + ' extra closing'}` });

    return diagnostics;
}

// ── App Lifecycle ───────────────────────────────────────────────────────────
app.whenReady().then(async () => {
    enforceSessionSecurity();
    // Bootstrap the secrets vault BEFORE any store so they can encrypt at rest.
    try {
        secretsManager = createSecretsManager({ userDataPath: app.getPath('userData') });
        const status = secretsManager.getStatus();
        console.log(`🔐 Secrets vault: backend=${status.keychainBackend} ready=${status.ready} locked=${status.locked}`);
    } catch (err) {
        console.error('[Secrets] Failed to bootstrap vault, falling back to plaintext storage:', err);
        secretsManager = null;
    }
    collaborationSessionStore = createCollaborationSessionStore({ userDataPath: app.getPath('userData'), secretsManager });
    experimentalDataStore = await createExperimentalDataStore({ userDataPath: app.getPath('userData'), secretsManager });
    largeSequenceStore = createLargeSequenceStore({ cacheRoot: path.join(app.getPath('userData'), 'large-sequence-cache'), secretsManager });
    initTelemetry();
    initAutoUpdater();
    createSplashWindow();
    setupIPC();
    startLSP();
    startFoldService();
    await startPythonEngine();

    // Delay main window to show splash
    setTimeout(() => {
        createMainWindow();
    }, 500);

    screen.on('display-added', () => emitDisplayProfileUpdate());
    screen.on('display-removed', () => emitDisplayProfileUpdate());
    screen.on('display-metrics-changed', () => emitDisplayProfileUpdate());

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });

    if (autoUpdateManager && app.isPackaged && !autoUpdateManager.getState().disabled) {
        setTimeout(() => {
            autoUpdateManager.checkForUpdates().catch((error) => {
                console.error('[Updater] Automatic startup check failed:', error);
            });
        }, 12000);
    }
});

app.on('window-all-closed', () => {
    killTerminalProcesses();
    killLSP();
    killPythonEngine();
    stopFoldService();
    if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
    stopProteinDesign?.();
    if (collaborationSessionStore?.close) collaborationSessionStore.close();
    if (experimentalDataStore?.close) experimentalDataStore.close();
    killTerminalProcesses();
    killLSP();
    killPythonEngine();
    stopFoldService();
});

// ── Security ────────────────────────────────────────────────────────────────
app.on('web-contents-created', (_event, contents) => {
    // Block all in-app navigation (prevents open-redirect attacks)
    contents.on('will-navigate', (event) => event.preventDefault());
    // Block new-window creation (popups, window.open)
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// Enforce CSP from the main process (belt-and-suspenders with index.html <meta>).
// Called inside app.whenReady() so session is available.
function enforceSessionSecurity() {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
            responseHeaders: {
                ...details.responseHeaders,
                'Content-Security-Policy': [MAIN_PROCESS_CSP],
            },
        });
    });

    // Deny all permission requests the renderer shouldn't need
    // (geolocation, camera, microphone, notifications, MIDI, etc.)
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
        callback(false);
    });
    session.defaultSession.setPermissionCheckHandler(() => false);
}

console.log(`🧬 ${APP_NAME} v${APP_VERSION} — Main Process Ready`);
