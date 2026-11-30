/* ============================================================================
   SynBio Studio — Extension Marketplace & SDK

   Feature 19: Extension ecosystem for SynBio Studio.

   Provides:
   - Public extension host API (window.SynBioExtensionHost)
   - Marketplace UI backed by a registry feed (synbiomarketplace.io model)
   - SDK scaffold generation in TypeScript / JavaScript
   - Persistent installed/enabled state in IndexedDB
   - Built-in native adapters for first-party biological extensions
   ============================================================================ */

window.SynBioMarketplaceEngine = (() => {
  'use strict';

  const DB_NAME = 'synbio-extension-marketplace';
  const DB_VERSION = 2;
  const STORE_EXTENSIONS = 'extensions';
  const STORE_SETTINGS = 'settings';
  const REGISTRY_ENDPOINT = 'https://synbiomarketplace.io/api/v1/extensions';
  const API_VERSION = '1.0.0';
  const SDK_VERSION = '0.1.0';
  const SECURITY_AUDIT_KEY = 'security-audit-log';

  let _db = null;
  let _initialized = false;
  let _panel = null;
  let _registry = [];
  let _runtimeState = new Map();
  let _commands = new Map();
  let _activeTab = 'marketplace';
  let _searchQuery = '';
  let _securityEvents = [];

  const REGISTRY_CATALOG = [
    {
      id: 'synbio.benchling-sync',
      displayName: 'Benchling Sync',
      shortDescription: 'Sincronización bidireccional de diseños, secuencias y metadatos con Benchling.',
      publisher: 'synbio',
      version: '1.4.0',
      verified: true,
      tier: 'enterprise',
      category: 'LIMS / ELN',
      tags: ['benchling', 'eln', 'sync', 'registry'],
      installSizeKb: 812,
      rating: 4.8,
      downloads: 18214,
      activationEvents: ['onStartupFinished', 'onCommand:synbio.benchling.sync'],
      permissions: ['workspace.read', 'workspace.write', 'network.benchling', 'auth.oauth2'],
      contributes: {
        commands: ['synbio.benchling.sync', 'synbio.benchling.pull', 'synbio.benchling.push'],
        views: ['benchling.connections', 'benchling.activity'],
      },
      runtime: 'native',
      entrypoint: 'benchling',
      sdkExample: 'benchling',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.benchling-sync',
      repository: 'https://synbiomarketplace.io/repos/synbio/benchling-sync',
      changelog: ['OAuth2 device flow', 'Conflict-aware push/pull', 'Sequence diffing with provenance'],
    },
    {
      id: 'synbio.igem-registry',
      displayName: 'iGEM Registry',
      shortDescription: 'Browser y editor de partes iGEM con inserción directa en BioScript.',
      publisher: 'synbio',
      version: '2.1.2',
      verified: true,
      tier: 'free',
      category: 'Parts Registry',
      tags: ['igem', 'parts', 'registry', 'biobricks'],
      installSizeKb: 246,
      rating: 4.9,
      downloads: 28744,
      activationEvents: ['onView:synbio.igem.parts', 'onCommand:synbio.igem.openPart'],
      permissions: ['workspace.read', 'network.igem'],
      contributes: {
        commands: ['synbio.igem.search', 'synbio.igem.openPart', 'synbio.igem.insertPart'],
        views: ['igem.parts', 'igem.partMetadata'],
      },
      runtime: 'native',
      entrypoint: 'igem',
      sdkExample: 'registry',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.igem-registry',
      repository: 'https://synbiomarketplace.io/repos/synbio/igem-registry',
      changelog: ['Registry XML caching', 'Direct insert in editor', 'Part provenance and compatibility badges'],
    },
    {
      id: 'synbio.alphafold',
      displayName: 'AlphaFold Predictor',
      shortDescription: 'Predicción estructural real (AlphaFold DB, ESMFold, RCSB PDB) abierta en Fold Studio.',
      publisher: 'synbio',
      version: '2.0.0',
      verified: true,
      tier: 'pro',
      category: 'Protein Structure',
      tags: ['alphafold', 'esmfold', 'protein', 'structure', '3d', 'plddt'],
      installSizeKb: 1298,
      rating: 4.7,
      downloads: 15498,
      activationEvents: ['onCommand:synbio.alphafold.predict', 'onProteinSequence'],
      permissions: ['workspace.read', 'biology.structure', 'network.alphafold.ebi.ac.uk', 'network.rest.uniprot.org', 'network.files.rcsb.org', 'network.api.esmatlas.com'],
      contributes: {
        commands: ['synbio.alphafold.predict', 'synbio.alphafold.openViewer', 'synbio.alphafold.predictSelection'],
        views: ['alphafold.predictions'],
      },
      runtime: 'native',
      entrypoint: 'alphafold',
      sdkExample: 'structure',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.alphafold',
      repository: 'https://synbiomarketplace.io/repos/synbio/alphafold',
      changelog: ['AlphaFold DB v6 con fallback de versiones', 'ESMFold de novo vía motor local o ESM Atlas', 'Abre Fold Studio con pLDDT, geometría y tareas'],
    },
    {
      id: 'synbio.fold-mcp',
      displayName: 'Fold Studio MCP Bridge',
      shortDescription: 'Servidor MCP + REST local (127.0.0.1:8766) para usar Fold Studio desde Cursor, Claude Desktop o scripts.',
      publisher: 'synbio',
      version: '1.0.0',
      verified: true,
      tier: 'free',
      category: 'Protein Structure',
      tags: ['mcp', 'agents', 'api', 'alphafold', 'esmfold', 'structure'],
      installSizeKb: 96,
      rating: 5.0,
      downloads: 0,
      activationEvents: ['onStartupFinished', 'onCommand:synbio.fold.serviceHealth'],
      permissions: ['workspace.read', 'workspace.write', 'biology.structure', 'network.127.0.0.1'],
      contributes: {
        commands: ['synbio.fold.serviceHealth', 'synbio.fold.predictViaService', 'synbio.fold.copyMcpConfig', 'synbio.fold.insertReport'],
        views: ['fold.service'],
      },
      runtime: 'native',
      entrypoint: 'fold-mcp',
      sdkExample: 'structure',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.fold-mcp',
      repository: 'https://synbiomarketplace.io/repos/synbio/fold-mcp',
      changelog: ['MCP stdio con 5 herramientas (fold_predict, fold_analyze_pdb, protein_properties, uniprot_lookup, fetch_structure)', 'REST local para SynBio Studio', 'Mismo motor de cálculo que Fold Studio'],
    },
    {
      id: 'synbio.biorender',
      displayName: 'BioRender Figure Builder',
      shortDescription: 'Generación automática de figuras científicas y esquemas para papers.',
      publisher: 'synbio',
      version: '0.9.4',
      verified: true,
      tier: 'pro',
      category: 'Scientific Communication',
      tags: ['biorender', 'figures', 'paper', 'graphics'],
      installSizeKb: 533,
      rating: 4.5,
      downloads: 8122,
      activationEvents: ['onCommand:synbio.biorender.composeFigure'],
      permissions: ['workspace.read', 'notebook.read', 'network.biorender'],
      contributes: {
        commands: ['synbio.biorender.composeFigure', 'synbio.biorender.exportSvg'],
        views: ['biorender.storyboard'],
      },
      runtime: 'native',
      entrypoint: 'biorender',
      sdkExample: 'figure',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.biorender',
      repository: 'https://synbiomarketplace.io/repos/synbio/biorender',
      changelog: ['Circuit-to-figure storyboard', 'SVG export pipeline', 'Notebook snapshot ingestion'],
    },
    {
      id: 'synbio.eln-connector',
      displayName: 'ELN Connector Suite',
      shortDescription: 'Conectores para LabArchives, Labguru y notebooks electrónicos institucionales.',
      publisher: 'synbio',
      version: '1.2.1',
      verified: true,
      tier: 'enterprise',
      category: 'LIMS / ELN',
      tags: ['eln', 'labarchives', 'labguru', 'notebook'],
      installSizeKb: 672,
      rating: 4.6,
      downloads: 9934,
      activationEvents: ['onCommand:synbio.eln.connect', 'onNotebookOpened'],
      permissions: ['workspace.read', 'workspace.write', 'network.eln', 'auth.oauth2'],
      contributes: {
        commands: ['synbio.eln.connect', 'synbio.eln.pushExperiment', 'synbio.eln.pullExperiment'],
        views: ['eln.connections', 'eln.syncStatus'],
      },
      runtime: 'native',
      entrypoint: 'eln',
      sdkExample: 'eln',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.eln-connector',
      repository: 'https://synbiomarketplace.io/repos/synbio/eln-connector',
      changelog: ['Dual-provider connectors', 'Notebook attachment sync', 'Audit-ready transfer logs'],
    },
    {
      id: 'synbio.compliance',
      displayName: 'GMO Compliance',
      shortDescription: 'Chequeo normativo automático para GMO en UE, USA y UK.',
      publisher: 'synbio',
      version: '3.0.0',
      verified: true,
      tier: 'enterprise',
      category: 'Regulatory',
      tags: ['compliance', 'gmo', 'eu', 'usa', 'uk'],
      installSizeKb: 448,
      rating: 4.9,
      downloads: 12644,
      activationEvents: ['onCommand:synbio.compliance.audit', 'onSave'],
      permissions: ['workspace.read', 'workspace.write', 'biology.biosafety'],
      contributes: {
        commands: ['synbio.compliance.audit', 'synbio.compliance.exportReport'],
        views: ['compliance.dashboard', 'compliance.findings'],
      },
      runtime: 'native',
      entrypoint: 'compliance',
      sdkExample: 'compliance',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.compliance',
      repository: 'https://synbiomarketplace.io/repos/synbio/compliance',
      changelog: ['EU/UK/US policy bundles', 'BSL-aware rule engine', 'Export-ready compliance packages'],
    },
    {
      id: 'synbio.cost-optimizer',
      displayName: 'Synthesis Cost Optimizer',
      shortDescription: 'Optimización multi-proveedor de síntesis y ensamblaje usando el pipeline real de costes.',
      publisher: 'synbio',
      version: '1.3.5',
      verified: true,
      tier: 'pro',
      category: 'Procurement',
      tags: ['cost', 'synthesis', 'providers', 'procurement'],
      installSizeKb: 389,
      rating: 4.8,
      downloads: 11287,
      activationEvents: ['onCommand:synbio.cost.optimize', 'onCompileComplete'],
      permissions: ['workspace.read', 'biology.compile', 'biology.cost'],
      contributes: {
        commands: ['synbio.cost.optimize', 'synbio.cost.compareProviders'],
        views: ['cost.optimizer'],
      },
      runtime: 'native',
      entrypoint: 'cost',
      sdkExample: 'cost',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.cost-optimizer',
      repository: 'https://synbiomarketplace.io/repos/synbio/cost-optimizer',
      changelog: ['Compile-backed cost ingestion', 'Per-provider routing', 'Assembly strategy comparison'],
    },
    {
      id: 'synbio.plate-designer',
      displayName: 'Plate Designer',
      shortDescription: 'Diseño visual de placas 96/384 wells con layouts experimentales reutilizables.',
      publisher: 'synbio',
      version: '2.0.1',
      verified: true,
      tier: 'free',
      category: 'Automation',
      tags: ['plates', '96-well', '384-well', 'hts'],
      installSizeKb: 274,
      rating: 4.7,
      downloads: 17420,
      activationEvents: ['onCommand:synbio.plate.openDesigner'],
      permissions: ['workspace.read', 'workspace.write'],
      contributes: {
        commands: ['synbio.plate.openDesigner', 'synbio.plate.exportCsv'],
        views: ['plate.layouts', 'plate.templates'],
      },
      runtime: 'native',
      entrypoint: 'plate',
      sdkExample: 'plate',
      registryUrl: 'https://synbiomarketplace.io/extensions/synbio.plate-designer',
      repository: 'https://synbiomarketplace.io/repos/synbio/plate-designer',
      changelog: ['96/384 layouts', 'Control randomization', 'CSV/Opentrons handoff'],
    },
  ];

  function _uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return `ext-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  }

  function _now() { return new Date().toISOString(); }

  function _basename(value = '') {
    return String(value).split(/[\\/]/).filter(Boolean).pop() || String(value || '');
  }

  function _normalizeNetworkHost(rawUrl) {
    try {
      return new URL(rawUrl).hostname.toLowerCase();
    } catch (_) {
      return '';
    }
  }

  function _networkAllowed(entry, url) {
    const host = _normalizeNetworkHost(url);
    if (!host) return false;
    return (entry.permissions || []).some(permission => {
      if (!permission.startsWith('network.')) return false;
      const scope = permission.slice('network.'.length).toLowerCase();
      return scope === '*' || host === scope || host.endsWith(`.${scope}`);
    });
  }

  function _recordSecurityEvent(event) {
    _securityEvents = [{ id: _uuid(), timestamp: _now(), ...event }, ..._securityEvents].slice(0, 120);
    _put(STORE_SETTINGS, { id: SECURITY_AUDIT_KEY, events: _securityEvents }).catch(() => null);
  }

  function _hasPermission(entry, permission) {
    return (entry.permissions || []).includes(permission);
  }

  function _assertPermission(entry, permission, reason) {
    if (_hasPermission(entry, permission)) return true;
    const message = reason || `La extensión ${entry.id} no tiene permiso ${permission}.`;
    _recordSecurityEvent({ extensionId: entry.id, kind: 'denied', message, permission });
    throw new Error(message);
  }

  function _serializableState(state) {
    return {
      id: state.id,
      installed: !!state.installed,
      enabled: state.enabled !== false,
      active: !!state.active,
      installVersion: state.installVersion || '',
      installedAt: state.installedAt || '',
      lastActivatedAt: state.lastActivatedAt || '',
      config: state.config || {},
      runtimeKind: state.runtimeKind || 'native',
      packageManifest: state.packageManifest || null,
      sourceCode: state.sourceCode || '',
      packageHash: state.packageHash || '',
      packageFiles: Array.isArray(state.packageFiles) ? state.packageFiles : [],
      sourceOrigin: state.sourceOrigin || null,
      imported: !!state.imported,
      shortDescription: state.shortDescription || '',
      publisher: state.publisher || '',
      displayName: state.displayName || '',
      version: state.version || state.installVersion || '',
      permissions: Array.isArray(state.permissions) ? state.permissions : [],
      activationEvents: Array.isArray(state.activationEvents) ? state.activationEvents : [],
      contributes: state.contributes || {},
      category: state.category || 'Community',
      tags: Array.isArray(state.tags) ? state.tags : [],
      installSizeKb: state.installSizeKb || 0,
      registryUrl: state.registryUrl || '',
      repository: state.repository || '',
      packageFormat: state.packageFormat || '.synbio.vsix',
    };
  }

  function _normalizeImportedEntry(state) {
    const manifest = state.packageManifest || {};
    return {
      id: state.id,
      displayName: state.displayName || manifest.displayName || state.id,
      shortDescription: state.shortDescription || manifest.description || 'Extensión importada manualmente.',
      publisher: state.publisher || manifest.publisher || state.id.split('.')[0] || 'community',
      version: state.version || manifest.version || state.installVersion || '0.1.0',
      verified: false,
      tier: 'community',
      category: state.category || manifest.category || 'Community',
      tags: Array.isArray(state.tags) ? state.tags : (Array.isArray(manifest.tags) ? manifest.tags : []),
      installSizeKb: state.installSizeKb || 0,
      rating: 0,
      downloads: 0,
      activationEvents: Array.isArray(state.activationEvents) ? state.activationEvents : (Array.isArray(manifest.activationEvents) ? manifest.activationEvents : ['onStartupFinished']),
      permissions: Array.isArray(state.permissions) ? state.permissions : (Array.isArray(manifest.permissions) ? manifest.permissions : []),
      contributes: state.contributes || manifest.contributes || {},
      runtime: 'sandbox',
      entrypoint: 'sandbox',
      imported: true,
      registryUrl: state.registryUrl || '',
      repository: state.repository || '',
      changelog: [],
      main: manifest.main || '',
    };
  }

  function _escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function _getLogger() {
    return window.ToolPanels && typeof window.ToolPanels.setLogger === 'function' ? null : null;
  }

  function _log(message, cls = 'info') {
    if (window.ToolPanels && typeof window.ToolPanels.setLogger === 'function') {
      // noop: app.js owns the visible output log
    }
    console.log(`[Marketplace:${cls}] ${message}`);
  }

  function _notify(message, kind = 'info') {
    const toast = document.createElement('div');
    toast.className = `sme-toast ${kind}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 220);
    }, 2600);
  }

  function _openDB() {
    return new Promise((resolve, reject) => {
      if (_db) { resolve(_db); return; }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = event => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_EXTENSIONS)) db.createObjectStore(STORE_EXTENSIONS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      };
      request.onsuccess = event => { _db = event.target.result; resolve(_db); };
    });
  }

  function _tx(storeName, mode, callback) {
    return _openDB().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = callback(store);
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    }));
  }

  function _getAll(storeName) { return _tx(storeName, 'readonly', store => store.getAll()); }
  function _put(storeName, value) { return _tx(storeName, 'readwrite', store => store.put(value)); }
  function _delete(storeName, key) { return _tx(storeName, 'readwrite', store => store.delete(key)); }

  function _editor() { return window._synbioState?.editor || null; }

  function _getActiveSource() {
    const editor = _editor();
    return editor ? editor.getValue() : '';
  }

  function _insertIntoEditor(text) {
    const editor = _editor();
    if (!editor) return false;
    const selection = editor.getSelection();
    editor.executeEdits('synbio-marketplace', [{ range: selection, text, forceMoveMarkers: true }]);
    editor.focus();
    return true;
  }

  async function _copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    return false;
  }

  const FOLD_SERVICE_BASE = 'http://127.0.0.1:8766';

  /** Llama al servicio REST de Fold Studio que arranca el proceso principal. */
  async function _foldService(route, body) {
    if (!window.synbio?.fetchUrl) throw new Error('Puente de red no disponible.');
    const res = await window.synbio.fetchUrl(`${FOLD_SERVICE_BASE}${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      timeout: 200000,
    });
    if (!res || res.success === false) {
      throw new Error(res?.error || 'Fold Service no responde en 127.0.0.1:8766.');
    }
    let data;
    try { data = JSON.parse(res.body); } catch (_) { throw new Error('Respuesta de Fold Service no interpretable.'); }
    if (data.ok === false) throw new Error(data.error || 'Fold Service devolvió un error.');
    return data;
  }

  function _foldMcpConfig() {
    return JSON.stringify({
      mcpServers: {
        'synbio-fold-studio': {
          command: 'node',
          args: ['<ruta>/synbio-studio/mcp-server/fold-service.js', '--stdio'],
        },
      },
    }, null, 2);
  }

  function _runtimeRecord(entry, persisted = {}) {
    return {
      id: entry.id,
      installed: persisted.installed || false,
      enabled: persisted.enabled !== false,
      active: persisted.active || false,
      installVersion: persisted.installVersion || entry.version,
      installedAt: persisted.installedAt || '',
      lastActivatedAt: persisted.lastActivatedAt || '',
      config: persisted.config || {},
      runtimeKind: persisted.runtimeKind || entry.runtime || 'native',
      packageManifest: persisted.packageManifest || null,
      sourceCode: persisted.sourceCode || '',
      packageHash: persisted.packageHash || '',
      packageFiles: persisted.packageFiles || [],
      sourceOrigin: persisted.sourceOrigin || null,
      imported: persisted.imported || entry.imported || false,
      shortDescription: persisted.shortDescription || entry.shortDescription || '',
      publisher: persisted.publisher || entry.publisher || '',
      displayName: persisted.displayName || entry.displayName || entry.id,
      version: persisted.version || entry.version,
      permissions: persisted.permissions || entry.permissions || [],
      activationEvents: persisted.activationEvents || entry.activationEvents || [],
      contributes: persisted.contributes || entry.contributes || {},
      category: persisted.category || entry.category || 'Community',
      tags: persisted.tags || entry.tags || [],
      installSizeKb: persisted.installSizeKb || entry.installSizeKb || 0,
      registryUrl: persisted.registryUrl || entry.registryUrl || '',
      repository: persisted.repository || entry.repository || '',
      packageFormat: persisted.packageFormat || entry.packageFormat || '.synbio.vsix',
    };
  }

  async function _loadState() {
    const persisted = await _getAll(STORE_EXTENSIONS).catch(() => []);
    const auditState = await _tx(STORE_SETTINGS, 'readonly', store => store.get(SECURITY_AUDIT_KEY)).catch(() => null);
    _securityEvents = Array.isArray(auditState?.events) ? auditState.events : [];
    const persistedMap = new Map(persisted.map(item => [item.id, item]));
    const importedEntries = persisted
      .filter(item => item.imported && item.packageManifest)
      .map(item => _normalizeImportedEntry(item));
    const catalogIds = new Set(REGISTRY_CATALOG.map(entry => entry.id));
    _registry = [
      ...REGISTRY_CATALOG.map(entry => ({ ...entry })),
      ...importedEntries.filter(entry => !catalogIds.has(entry.id)),
    ];
    _runtimeState = new Map(_registry.map(entry => [entry.id, _runtimeRecord(entry, persistedMap.get(entry.id))]));
    return _runtimeState;
  }

  async function _persistRuntime(id) {
    const state = _runtimeState.get(id);
    if (!state) return;
    if (!state.installed) {
      await _delete(STORE_EXTENSIONS, id).catch(() => null);
      return;
    }
    await _put(STORE_EXTENSIONS, _serializableState(state));
  }

  function _mergedEntry(entry) {
    return { ...entry, runtime: _runtimeState.get(entry.id) || _runtimeRecord(entry) };
  }

  function _filteredRegistry() {
    const query = _searchQuery.trim().toLowerCase();
    return _registry.map(_mergedEntry).filter(entry => {
      if (!query) return true;
      const haystack = [entry.displayName, entry.shortDescription, entry.id, entry.category, ...(entry.tags || [])].join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }

  function _marketplaceStats() {
    const installed = Array.from(_runtimeState.values()).filter(item => item.installed);
    return {
      total: _registry.length,
      installed: installed.length,
      enabled: installed.filter(item => item.enabled).length,
      active: installed.filter(item => item.active).length,
    };
  }

  async function installExtension(id) {
    const entry = _registry.find(item => item.id === id);
    if (!entry) throw new Error(`Extensión no encontrada: ${id}`);
    const state = _runtimeState.get(id) || _runtimeRecord(entry);
    state.installed = true;
    state.enabled = true;
    state.installVersion = entry.version;
    state.installedAt = state.installedAt || _now();
    _runtimeState.set(id, state);
    await _persistRuntime(id);
    _renderAll();
    _notify(`Instalada ${entry.displayName}`, 'success');
    return _mergedEntry(entry);
  }

  async function uninstallExtension(id) {
    const entry = _registry.find(item => item.id === id);
    const state = _runtimeState.get(id);
    if (!entry || !state) return null;
    _teardownRuntime(state);
    state.installed = false;
    state.enabled = false;
    state.active = false;
    await _persistRuntime(id);
    _renderAll();
    _notify(`Desinstalada ${entry.displayName}`, 'warn');
    return _mergedEntry(entry);
  }

  async function enableExtension(id) {
    const state = _runtimeState.get(id);
    if (!state) return null;
    state.installed = true;
    state.enabled = true;
    await _persistRuntime(id);
    _renderAll();
    return state;
  }

  async function disableExtension(id) {
    const state = _runtimeState.get(id);
    if (!state) return null;
    _teardownRuntime(state);
    state.enabled = false;
    state.active = false;
    await _persistRuntime(id);
    _renderAll();
    return state;
  }

  function _showMessage(kind, message) {
    _notify(message, kind === 'error' ? 'error' : kind === 'warning' ? 'warn' : 'success');
    return { kind, message, timestamp: _now() };
  }

  function _teardownRuntime(state) {
    if (!state) return;
    if (state.session?.commandIds && typeof state.session.commandIds.forEach === 'function') {
      state.session.commandIds.forEach(commandId => _commands.delete(commandId));
    }
    if (state.session?.worker) {
      try { state.session.worker.terminate(); } catch (_) {}
    }
    if (state.session?.workerUrl) {
      try { URL.revokeObjectURL(state.session.workerUrl); } catch (_) {}
    }
    state.session = null;
    state.active = false;
  }

  async function _compileSource(source) {
    if (!window.synbio?.compileFullPipeline) throw new Error('Pipeline de compilación no disponible.');
    return window.synbio.compileFullPipeline(source);
  }

  async function _estimateCost(source) {
    const compiled = await _compileSource(source);
    return compiled?.cost_estimate || null;
  }

  async function _assessBiosafety(source) {
    if (!window.BioSafetyEngine?.assess) throw new Error('BioSafetyEngine no disponible.');
    return window.BioSafetyEngine.assess(source);
  }

  function _simulateSource(source, opts = {}) {
    if (!window.SimEngine?.createDebugSession) throw new Error('SimEngine no disponible.');
    return window.SimEngine.createDebugSession(source, opts);
  }

  async function _getIgemPart(partId) {
    if (!window.BioDatabases?.igemGetPart) throw new Error('iGEM Registry API no disponible.');
    return window.BioDatabases.igemGetPart(partId);
  }

  function _buildAPI(entry) {
    const extensionId = entry.id;
    return {
      apiVersion: API_VERSION,
      extensionId,
      permissions: [...(entry.permissions || [])],
      commands: {
        registerCommand(commandId, handler) {
          _commands.set(commandId, { extensionId, handler });
          return { dispose() { _commands.delete(commandId); } };
        },
        async executeCommand(commandId, ...args) {
          const record = _commands.get(commandId);
          if (!record) throw new Error(`Comando no registrado: ${commandId}`);
          return record.handler(...args);
        },
      },
      window: {
        showInfoMessage(message) { return _showMessage('info', message); },
        showWarningMessage(message) { return _showMessage('warning', message); },
        showErrorMessage(message) { return _showMessage('error', message); },
        openToolPanel(name) { if (window.ToolPanels) window.ToolPanels.open(name); },
        openMarketplace() { return show(); },
      },
      workspace: {
        getActiveText() {
          _assertPermission(entry, 'workspace.read');
          return _getActiveSource();
        },
        insertText(text) {
          _assertPermission(entry, 'workspace.write');
          return _insertIntoEditor(text);
        },
        getActiveFileMeta() {
          _assertPermission(entry, 'workspace.read');
          const editor = _editor();
          const model = editor?.getModel?.();
          return model ? { uri: model.uri?.path || '', language: model.getLanguageId?.() || 'bioscript' } : null;
        },
      },
      biology: {
        async compile(source = _getActiveSource()) {
          _assertPermission(entry, 'biology.compile');
          return _compileSource(source);
        },
        async estimateSynthesisCost(source = _getActiveSource()) {
          _assertPermission(entry, 'biology.cost');
          return _estimateCost(source);
        },
        async assessBiosafety(source = _getActiveSource()) {
          _assertPermission(entry, 'biology.biosafety');
          return _assessBiosafety(source);
        },
        simulate(source = _getActiveSource(), opts = { mode: 'ode', tMax: 240, timeStep: 2 }) {
          _assertPermission(entry, 'biology.simulate');
          return _simulateSource(source, opts);
        },
        async getIgemPart(partId) {
          _assertPermission(entry, 'biology.registry', 'La extensión no puede consultar registros biológicos.');
          return _getIgemPart(partId);
        },
        async predictStructure(input, options = {}) {
          _assertPermission(entry, 'biology.structure', 'La extensión no puede predecir estructuras.');
          _recordSecurityEvent({ extensionId: entry.id, kind: 'structure', message: `Predicción de estructura: ${String(input).slice(0, 40)}`, permission: 'biology.structure' });
          return _foldService('/api/fold/predict', { input, mode: options.mode || 'auto' });
        },
        async proteinProperties(sequence) {
          _assertPermission(entry, 'biology.structure', 'La extensión no puede analizar proteínas.');
          return _foldService('/api/fold/properties', { sequence });
        },
        openFoldStudio(input) {
          _assertPermission(entry, 'biology.structure');
          if (!window.FoldStudioWorkbench) throw new Error('Fold Studio no está cargado.');
          return input ? window.FoldStudioWorkbench.predict(input) : window.FoldStudioWorkbench.open();
        },
      },
      notebook: {
        openLabNotebook() {
          _assertPermission(entry, 'notebook.read');
          if (window.LabNotebookEngine?.show) window.LabNotebookEngine.show();
        },
      },
      network: {
        async fetch(url, options = {}) {
          if (!_networkAllowed(entry, url)) {
            throw new Error(`La extensión ${entry.id} no puede acceder a ${url}.`);
          }
          if (!window.synbio?.fetchUrl) throw new Error('Puente de red no disponible.');
          _recordSecurityEvent({ extensionId: entry.id, kind: 'network', message: `Acceso permitido a ${url}`, permission: 'network.*' });
          return window.synbio.fetchUrl(url, options);
        },
      },
      registry: {
        listRegistry() { return _registry.map(item => ({ id: item.id, version: item.version, category: item.category })); },
        listInstalled() { return Array.from(_runtimeState.values()).filter(item => item.installed); },
      },
    };
  }

  async function _activateNativeExtension(entry) {
    const api = _buildAPI(entry);
    switch (entry.entrypoint) {
      case 'benchling':
        api.window.showInfoMessage('Benchling Sync listo. Configura OAuth2 y mappings de proyecto desde el panel.');
        if (window.ToolPanels) window.ToolPanels.open('Benchling Sync');
        break;
      case 'igem':
        if (window.ToolPanels) window.ToolPanels.open('iGEM Registry');
        break;
      case 'alphafold': {
        const openFold = (input) => {
          if (window.FoldStudioWorkbench) {
            window._synbioAPI?.openSidebarPanel?.('fold-studio') || window.FoldStudioWorkbench.open();
            if (input) window.FoldStudioWorkbench.predict(input);
            return true;
          }
          if (window.ProteinStructure?.toggle) { window.ProteinStructure.toggle(); return true; }
          api.window.showWarningMessage('Fold Studio no disponible.');
          return false;
        };
        api.commands.registerCommand('synbio.alphafold.openViewer', () => openFold());
        api.commands.registerCommand('synbio.alphafold.predict', (input) => openFold(input || ''));
        api.commands.registerCommand('synbio.alphafold.predictSelection', () => {
          const editor = _editor();
          const selected = editor?.getModel?.()?.getValueInRange?.(editor.getSelection()) || '';
          if (!selected.trim()) {
            api.window.showWarningMessage('Selecciona una secuencia, accesión o ID de la PDB en el editor.');
            return false;
          }
          return openFold(selected.trim());
        });
        openFold();
        break;
      }
      case 'fold-mcp': {
        api.commands.registerCommand('synbio.fold.serviceHealth', async () => {
          const health = await _foldService('/api/health');
          api.window.showInfoMessage(`Fold Service ${health.status} · ${health.tools.length} herramientas · v${health.version}`);
          return health;
        });
        api.commands.registerCommand('synbio.fold.predictViaService', async (input) => {
          if (!input) throw new Error('Indica una secuencia, accesión o ID de la PDB.');
          const data = await _foldService('/api/fold/predict', { input });
          api.window.showInfoMessage(`${data.summary.id}: ${data.summary.residues} residuos · ${data.summary.foldClass}`);
          return data.summary;
        });
        api.commands.registerCommand('synbio.fold.copyMcpConfig', async () => {
          const ok = await _copyText(_foldMcpConfig());
          api.window.showInfoMessage(ok ? 'Configuración MCP copiada al portapapeles.' : _foldMcpConfig());
          return ok;
        });
        api.commands.registerCommand('synbio.fold.insertReport', () => {
          const report = window.FoldStudioWorkbench?.getReport?.();
          if (!report || !window.SynBioFoldStudioCore) throw new Error('Primero ejecuta una predicción en Fold Studio.');
          return api.workspace.insertText(window.SynBioFoldStudioCore.reportToMarkdown(report));
        });
        try {
          const health = await _foldService('/api/health');
          api.window.showInfoMessage(`Fold Studio MCP Bridge conectado (${health.tools.length} herramientas).`);
        } catch (error) {
          api.window.showWarningMessage(`Fold Service no responde: ${error.message}`);
        }
        break;
      }
      case 'biorender':
        if (window.LabNotebookEngine?.show) window.LabNotebookEngine.show();
        api.window.showInfoMessage('BioRender Figure Builder enlazado al Lab Notebook y al export de paper draft.');
        break;
      case 'eln':
        if (window.LabNotebookEngine?.show) window.LabNotebookEngine.show();
        else if (window.ToolPanels) window.ToolPanels.open('ELN Manager');
        break;
      case 'compliance':
        if (window.ToolPanels) window.ToolPanels.open('Export Compliance');
        break;
      case 'cost': {
        const source = _getActiveSource();
        if (!source.trim()) {
          api.window.showWarningMessage('Abre o escribe un diseño BioScript antes de optimizar costes.');
          break;
        }
        const estimate = await api.biology.estimateSynthesisCost(source);
        const total = estimate?.total_cost_usd != null ? `$${estimate.total_cost_usd.toFixed(2)}` : 'sin estimación';
        api.window.showInfoMessage(`Cost Optimizer activo. Coste actual: ${total}.`);
        break;
      }
      case 'plate':
        if (window.ToolPanels) window.ToolPanels.open('Plate Designer');
        break;
      default:
        api.window.showWarningMessage(`Sin adaptador nativo para ${entry.displayName}.`);
    }
    return api;
  }

  function _workerSource() {
    return `'use strict';
const pending = new Map();
const commandHandlers = new Map();
let rpcCounter = 0;
let extensionModule = { exports: {} };

function callHost(method, args) {
  return new Promise((resolve, reject) => {
    const id = 'rpc-' + (++rpcCounter);
    pending.set(id, { resolve, reject });
    self.postMessage({ type: 'rpc', id, method, args });
  });
}

function createSynbioApi() {
  return {
    commands: {
      registerCommand(commandId, handler) {
        commandHandlers.set(commandId, handler);
        self.postMessage({ type: 'command-registered', commandId });
        return { dispose() { commandHandlers.delete(commandId); self.postMessage({ type: 'command-disposed', commandId }); } };
      },
      executeCommand(commandId, ...args) { return callHost('commands.executeCommand', [commandId, ...args]); },
    },
    window: {
      showInfoMessage(message) { return callHost('window.showInfoMessage', [message]); },
      showWarningMessage(message) { return callHost('window.showWarningMessage', [message]); },
      showErrorMessage(message) { return callHost('window.showErrorMessage', [message]); },
      openToolPanel(name) { return callHost('window.openToolPanel', [name]); },
      openMarketplace() { return callHost('window.openMarketplace', []); },
    },
    workspace: {
      getActiveText() { return callHost('workspace.getActiveText', []); },
      insertText(text) { return callHost('workspace.insertText', [text]); },
      getActiveFileMeta() { return callHost('workspace.getActiveFileMeta', []); },
    },
    biology: {
      compile(source) { return callHost('biology.compile', [source]); },
      estimateSynthesisCost(source) { return callHost('biology.estimateSynthesisCost', [source]); },
      assessBiosafety(source) { return callHost('biology.assessBiosafety', [source]); },
      simulate(source, opts) { return callHost('biology.simulate', [source, opts]); },
      getIgemPart(partId) { return callHost('biology.getIgemPart', [partId]); },
      predictStructure(input, options) { return callHost('biology.predictStructure', [input, options || {}]); },
      proteinProperties(sequence) { return callHost('biology.proteinProperties', [sequence]); },
      openFoldStudio(input) { return callHost('biology.openFoldStudio', [input]); },
    },
    notebook: {
      openLabNotebook() { return callHost('notebook.openLabNotebook', []); },
    },
    network: {
      fetch(url, options) { return callHost('network.fetch', [url, options || {}]); },
    },
    registry: {
      listRegistry() { return callHost('registry.listRegistry', []); },
      listInstalled() { return callHost('registry.listInstalled', []); },
    },
  };
}

async function loadExtension(message) {
  const synbio = createSynbioApi();
  const module = { exports: {} };
  const exports = module.exports;
  const wrapped = new Function('exports', 'module', 'synbio', message.code + '\n//# sourceURL=' + (message.filename || 'extension.js'));
  wrapped(exports, module, synbio);
  extensionModule = module;
  if (typeof extensionModule.exports.activate === 'function') {
    await extensionModule.exports.activate(synbio);
  }
  self.postMessage({ type: 'activated' });
}

self.onmessage = async function (event) {
  const message = event.data || {};
  if (message.type === 'rpc-result') {
    const record = pending.get(message.id);
    if (!record) return;
    pending.delete(message.id);
    if (message.ok) record.resolve(message.result);
    else record.reject(new Error(message.error || 'RPC failed'));
    return;
  }
  if (message.type === 'invoke-command') {
    const handler = commandHandlers.get(message.commandId);
    if (!handler) {
      self.postMessage({ type: 'command-result', id: message.id, ok: false, error: 'Command not registered' });
      return;
    }
    try {
      const result = await handler(...(message.args || []));
      self.postMessage({ type: 'command-result', id: message.id, ok: true, result });
    } catch (error) {
      self.postMessage({ type: 'command-result', id: message.id, ok: false, error: error?.message || String(error) });
    }
    return;
  }
  if (message.type === 'init') {
    try {
      await loadExtension(message);
    } catch (error) {
      self.postMessage({ type: 'activation-error', error: error?.message || String(error) });
    }
  }
};`;
  }

  function _getHostMethod(api, method) {
    const [namespace, fnName] = String(method || '').split('.');
    const owner = api && namespace ? api[namespace] : null;
    const fn = owner && fnName ? owner[fnName] : null;
    if (typeof fn !== 'function') throw new Error(`Host API no disponible: ${method}`);
    return fn.bind(owner);
  }

  async function _activateSandboxedExtension(entry, state) {
    if (!state.sourceCode) throw new Error(`La extensión ${entry.id} no contiene código ejecutable.`);
    _teardownRuntime(state);
    const api = _buildAPI(entry);
    const workerBlob = new Blob([_workerSource()], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(workerBlob);
    const worker = new Worker(workerUrl);

    const registeredCommands = new Set();
    const workerCommands = new Map();
    let rpcCounter = 0;

    const activationPromise = new Promise((resolve, reject) => {
      worker.onmessage = async (event) => {
        const message = event.data || {};
        if (message.type === 'activated') {
          _recordSecurityEvent({ extensionId: entry.id, kind: 'sandbox', message: `Sandbox activado (${state.packageHash || 'sin hash'})` });
          resolve(api);
          return;
        }
        if (message.type === 'activation-error') {
          reject(new Error(message.error || `No se pudo activar ${entry.id}`));
          return;
        }
        if (message.type === 'rpc') {
          try {
            const fn = _getHostMethod(api, message.method);
            const result = await fn(...(message.args || []));
            worker.postMessage({ type: 'rpc-result', id: message.id, ok: true, result });
          } catch (error) {
            worker.postMessage({ type: 'rpc-result', id: message.id, ok: false, error: error?.message || String(error) });
          }
          return;
        }
        if (message.type === 'command-registered') {
          const commandId = String(message.commandId || '').trim();
          if (!commandId) return;
          registeredCommands.add(commandId);
          _commands.set(commandId, {
            extensionId: entry.id,
            handler: (...args) => new Promise((resolve, reject) => {
              const requestId = `cmd-${++rpcCounter}`;
              workerCommands.set(requestId, { resolve, reject });
              worker.postMessage({ type: 'invoke-command', id: requestId, commandId, args });
            }),
          });
          return;
        }
        if (message.type === 'command-disposed') {
          _commands.delete(message.commandId);
          registeredCommands.delete(message.commandId);
          return;
        }
        if (message.type === 'command-result') {
          const record = workerCommands.get(message.id);
          if (!record) return;
          workerCommands.delete(message.id);
          if (message.ok) record.resolve(message.result);
          else record.reject(new Error(message.error || 'Command execution failed'));
        }
      };
      worker.onerror = (event) => {
        reject(new Error(event.message || `Fallo de sandbox en ${entry.id}`));
      };
    });

    worker.postMessage({
      type: 'init',
      code: state.sourceCode,
      filename: state.packageManifest?.main || `${entry.id}.js`,
    });

    state.session = { worker, workerUrl, commandIds: registeredCommands };
    return activationPromise;
  }

  function _registerImportedPackage(pkg) {
    const entry = {
      ...pkg,
      runtime: 'sandbox',
      entrypoint: 'sandbox',
      imported: true,
    };
    const index = _registry.findIndex(item => item.id === entry.id);
    if (index >= 0) _registry.splice(index, 1, entry);
    else _registry.unshift(entry);

    const existing = _runtimeState.get(entry.id) || _runtimeRecord(entry);
    const state = {
      ...existing,
      installed: true,
      enabled: true,
      active: false,
      installVersion: entry.version,
      installedAt: existing.installedAt || _now(),
      runtimeKind: 'sandbox',
      packageManifest: pkg.packageManifest,
      sourceCode: pkg.sourceCode,
      packageHash: pkg.packageHash,
      packageFiles: pkg.packageFiles,
      sourceOrigin: pkg.sourceOrigin,
      imported: true,
      shortDescription: entry.shortDescription,
      publisher: entry.publisher,
      displayName: entry.displayName,
      version: entry.version,
      permissions: entry.permissions,
      activationEvents: entry.activationEvents,
      contributes: entry.contributes,
      category: entry.category,
      tags: entry.tags,
      installSizeKb: entry.installSizeKb,
      registryUrl: entry.registryUrl,
      repository: entry.repository,
      packageFormat: entry.packageFormat || '.synbio.vsix',
    };
    _runtimeState.set(entry.id, state);
    _recordSecurityEvent({ extensionId: entry.id, kind: 'import', message: `Paquete importado desde ${pkg.sourceOrigin?.url || pkg.sourceOrigin?.path || 'origen desconocido'}`, permission: 'sandbox' });
    return { entry, state };
  }

  async function importExtensionFromFile(filePath) {
    if (!window.synbio?.loadExtensionPackageFromFile) throw new Error('Importador de paquetes no disponible.');
    const result = await window.synbio.loadExtensionPackageFromFile(filePath);
    if (result?.canceled) return null;
    if (!result?.success || !result.package) throw new Error(result?.error || 'No se pudo importar el paquete desde disco.');
    const { entry, state } = _registerImportedPackage(result.package);
    await _persistRuntime(entry.id);
    _renderAll();
    _notify(`Importada ${entry.displayName} desde ${_basename(state.sourceOrigin?.path || '') || 'disco'}`, 'success');
    return _mergedEntry(entry);
  }

  async function importExtensionFromUrl(url) {
    if (!window.synbio?.loadExtensionPackageFromUrl) throw new Error('Importador remoto no disponible.');
    const result = await window.synbio.loadExtensionPackageFromUrl(url);
    if (!result?.success || !result.package) throw new Error(result?.error || 'No se pudo importar el paquete desde URL.');
    const { entry } = _registerImportedPackage(result.package);
    await _persistRuntime(entry.id);
    _renderAll();
    _notify(`Importada ${entry.displayName} desde URL`, 'success');
    return _mergedEntry(entry);
  }

  async function activateExtension(id) {
    const entry = _registry.find(item => item.id === id);
    const state = _runtimeState.get(id);
    if (!entry || !state || !state.installed) throw new Error(`La extensión ${id} no está instalada.`);
    if (!state.enabled) throw new Error(`La extensión ${id} está deshabilitada.`);
    const api = entry.runtime === 'sandbox'
      ? await _activateSandboxedExtension(entry, state)
      : await _activateNativeExtension(entry);
    state.active = true;
    state.lastActivatedAt = _now();
    await _persistRuntime(id);
    _renderAll();
    return api;
  }

  function listRegistry() { return _registry.map(_mergedEntry); }
  function listInstalled() { return _registry.map(_mergedEntry).filter(item => item.runtime.installed); }

  function getStatusSummary() {
    const stats = _marketplaceStats();
    const sandboxed = Array.from(_runtimeState.values()).filter(item => item.installed && item.runtimeKind === 'sandbox').length;
    return Promise.resolve({ ...stats, sandboxed, auditEvents: _securityEvents.length });
  }

  function getApiReference() {
    return `# SynBio Studio Extension API\n\n` +
      `API version: ${API_VERSION}\n\n` +
      `Runtime modes: native | sandbox\n` +
      `Third-party .synbio.vsix packages run inside an isolated Worker and only receive the permissions declared in package.json.\n\n` +
      `## Namespaces\n` +
      `- commands.registerCommand(id, handler)\n` +
      `- commands.executeCommand(id, ...args)\n` +
      `- window.showInfoMessage(message)\n` +
      `- window.showWarningMessage(message)\n` +
      `- window.showErrorMessage(message)\n` +
      `- window.openToolPanel(name)\n` +
      `- workspace.getActiveText()\n` +
      `- workspace.insertText(text)\n` +
      `- biology.compile(source?)\n` +
      `- biology.estimateSynthesisCost(source?)\n` +
      `- biology.assessBiosafety(source?)\n` +
      `- biology.simulate(source?, opts?)\n` +
      `- biology.getIgemPart(partId)\n` +
      `- notebook.openLabNotebook()\n` +
      `- network.fetch(url, options?)\n` +
      `- registry.listRegistry()\n` +
      `- registry.listInstalled()\n\n` +
      `## Permission model\n` +
      `- workspace.read | workspace.write\n` +
      `- biology.compile | biology.cost | biology.biosafety | biology.simulate | biology.registry\n` +
      `- notebook.read\n` +
      `- network.<host>\n\n` +
      `## Activation model\n` +
      `- onStartupFinished\n` +
      `- onCommand:<commandId>\n` +
      `- onSave\n` +
      `- onCompileComplete\n` +
      `- onNotebookOpened\n\n` +
      `## Manifest fields\n` +
      `id, displayName, version, activationEvents, permissions, contributes, main\n`;
  }

  function generateScaffold(options = {}) {
    const safeName = String(options.id || 'acme.my-extension').trim() || 'acme.my-extension';
    const displayName = String(options.displayName || 'My SynBio Extension').trim() || 'My SynBio Extension';
    const language = options.language === 'javascript' ? 'javascript' : 'typescript';
    const commandId = `${safeName}.hello`;
    const entryFile = language === 'typescript' ? 'src/extension.ts' : 'src/extension.js';

    const manifest = {
      name: safeName,
      displayName,
      version: '0.1.0',
      engines: { synbioStudio: '^1.0.0' },
      main: entryFile,
      activationEvents: ['onStartupFinished', `onCommand:${commandId}`],
      permissions: ['workspace.read', 'biology.compile'],
      contributes: {
        commands: [{ id: commandId, title: `${displayName}: Hello` }],
      },
    };

    const source = language === 'typescript'
      ? `export async function activate(synbio: any) {
  synbio.commands.registerCommand('${commandId}', async () => {
    const source = synbio.workspace.getActiveText();
    const compiled = await synbio.biology.compile(source);
    synbio.window.showInfoMessage('Compilacion completada con ' + ((compiled.diagnostics || []).length) + ' diagnosticos.');
  });
}

export function deactivate() {}
`
      : `exports.activate = async function activate(synbio) {
  synbio.commands.registerCommand('${commandId}', async function () {
    const source = synbio.workspace.getActiveText();
    const compiled = await synbio.biology.compile(source);
    synbio.window.showInfoMessage('Compilacion completada con ' + ((compiled.diagnostics || []).length) + ' diagnosticos.');
  });
};

exports.deactivate = function deactivate() {};
`;

    const readme = `# ${displayName}\n\nExtensión para SynBio Studio generada con SDK ${SDK_VERSION}.\n\n## Development\n\n- Usa activationEvents para carga lazy.\n- Declara permissions mínimas.\n- Consume APIs de biology para simulación, biosafety y coste.\n`;

    return {
      language,
      files: {
        'package.json': JSON.stringify(manifest, null, 2),
        [entryFile]: source,
        'README.md': readme,
      },
    };
  }

  function _renderMarketplace() {
    const body = _panel.querySelector('#sme-body');
    const stats = _marketplaceStats();
    const cards = _filteredRegistry().map(entry => {
      const state = entry.runtime;
      const installBtn = !state.installed
        ? `<button class="sme-btn primary" data-action="install" data-id="${entry.id}">Instalar</button>`
        : `<button class="sme-btn" data-action="${state.enabled ? 'disable' : 'enable'}" data-id="${entry.id}">${state.enabled ? 'Deshabilitar' : 'Habilitar'}</button>`;
      const openBtn = state.installed
        ? `<button class="sme-btn" data-action="activate" data-id="${entry.id}">Abrir</button>`
        : '';
      const uninstallBtn = state.installed
        ? `<button class="sme-btn danger" data-action="uninstall" data-id="${entry.id}">Desinstalar</button>`
        : '';
      return `
        <article class="sme-card">
          <div class="sme-card-top">
            <div>
              <div class="sme-card-title">${_escapeHTML(entry.displayName)}</div>
              <div class="sme-card-sub">${_escapeHTML(entry.id)} · ${_escapeHTML(entry.publisher)} · v${_escapeHTML(entry.version)}</div>
            </div>
            <div class="sme-badges">
              <span class="sme-badge ${entry.verified ? 'verified' : ''}">${entry.verified ? 'Verified' : 'Community'}</span>
              <span class="sme-badge">${_escapeHTML(entry.tier)}</span>
            </div>
          </div>
          <div class="sme-card-desc">${_escapeHTML(entry.shortDescription)}</div>
          <div class="sme-meta-grid">
            <div><span>Categoria</span><strong>${_escapeHTML(entry.category)}</strong></div>
            <div><span>Descargas</span><strong>${entry.downloads.toLocaleString('es-ES')}</strong></div>
            <div><span>Rating</span><strong>${entry.rating.toFixed(1)}/5</strong></div>
            <div><span>Tamaño</span><strong>${entry.installSizeKb} KB</strong></div>
          </div>
          <div class="sme-tags">${entry.tags.map(tag => `<span>${_escapeHTML(tag)}</span>`).join('')}</div>
          <div class="sme-permissions"><strong>Permisos:</strong> ${entry.permissions.map(_escapeHTML).join(', ')}</div>
          ${entry.imported ? `<div class="sme-card-sub">Sandbox · hash ${_escapeHTML((state.packageHash || '').slice(0, 12) || 'n/a')} · ${_escapeHTML(state.sourceOrigin?.url || state.sourceOrigin?.path || 'origen local')}</div>` : ''}
          <div class="sme-actions">
            ${installBtn}
            ${openBtn}
            ${uninstallBtn}
            <button class="sme-btn" data-action="copy-sdk" data-id="${entry.id}">SDK</button>
          </div>
        </article>`;
    }).join('');

    body.innerHTML = `
      <section class="sme-stats">
        <div class="sme-stat"><strong>${stats.total}</strong><span>Registry</span></div>
        <div class="sme-stat"><strong>${stats.installed}</strong><span>Instaladas</span></div>
        <div class="sme-stat"><strong>${stats.enabled}</strong><span>Habilitadas</span></div>
        <div class="sme-stat"><strong>${stats.active}</strong><span>Activas</span></div>
      </section>
      <section class="sme-section-head">
        <div>
          <div class="sme-section-title">Registry synbiomarketplace.io</div>
          <div class="sme-section-sub">Feed curado y paquetes .synbio.vsix importados con manifiestos, permisos y activation events.</div>
        </div>
        <div class="sme-market-actions">
          <div class="sme-search-wrap">
            <input id="sme-search" class="sme-input" placeholder="Buscar Benchling, iGEM, compliance..." value="${_escapeHTML(_searchQuery)}" />
          </div>
          <button class="sme-btn" id="sme-import-file">Importar .synbio.vsix</button>
          <button class="sme-btn" id="sme-import-url">Instalar desde URL</button>
        </div>
      </section>
      <section class="sme-card-grid">${cards}</section>`;

    body.querySelector('#sme-search')?.addEventListener('input', event => {
      _searchQuery = event.target.value;
      _renderMarketplace();
    });
    body.querySelector('#sme-import-file')?.addEventListener('click', async () => {
      try { await importExtensionFromFile(); } catch (error) { _notify(error.message || String(error), 'error'); }
    });
    body.querySelector('#sme-import-url')?.addEventListener('click', async () => {
      const url = window.prompt('URL del paquete .synbio.vsix', 'https://');
      if (!url || !url.trim()) return;
      try { await importExtensionFromUrl(url.trim()); } catch (error) { _notify(error.message || String(error), 'error'); }
    });
  }

  function _renderInstalled() {
    const body = _panel.querySelector('#sme-body');
    const installed = listInstalled();
    body.innerHTML = `
      <section class="sme-section-head">
        <div>
          <div class="sme-section-title">Runtime local de extensiones</div>
          <div class="sme-section-sub">Estados persistidos en IndexedDB, activación lazy y permisos mínimos.</div>
        </div>
      </section>
      ${installed.length === 0 ? '<div class="sme-empty">No hay extensiones instaladas todavía.</div>' : installed.map(entry => `
        <article class="sme-installed-row">
          <div class="sme-installed-detail">
            <div class="sme-card-title">${_escapeHTML(entry.displayName)}</div>
            <div class="sme-card-sub">${_escapeHTML(entry.id)} · instalada ${entry.runtime.installedAt ? new Date(entry.runtime.installedAt).toLocaleDateString('es-ES') : 'ahora'}</div>
            <div class="sme-card-sub">${entry.runtime.runtimeKind === 'sandbox' ? 'Sandbox worker' : 'Runtime nativo'} · permisos ${_escapeHTML((entry.permissions || []).join(', ') || 'sin permisos')}</div>
            ${entry.runtime.sourceOrigin ? `<div class="sme-card-sub">Origen: ${_escapeHTML(entry.runtime.sourceOrigin.url || entry.runtime.sourceOrigin.path || 'desconocido')} · hash ${_escapeHTML((entry.runtime.packageHash || '').slice(0, 16) || 'n/a')}</div>` : ''}
          </div>
          <div class="sme-installed-meta">
            <span class="sme-pill ${entry.runtime.enabled ? 'ok' : 'off'}">${entry.runtime.enabled ? 'Enabled' : 'Disabled'}</span>
            <span class="sme-pill ${entry.runtime.active ? 'active' : 'off'}">${entry.runtime.active ? 'Active' : 'Inactive'}</span>
            <button class="sme-btn" data-action="activate" data-id="${entry.id}">Activar</button>
          </div>
        </article>`).join('')}`;
  }

  function _renderSecurity() {
    const body = _panel.querySelector('#sme-body');
    const sandboxed = listInstalled().filter(entry => entry.runtime.runtimeKind === 'sandbox');
    body.innerHTML = `
      <section class="sme-section-head">
        <div>
          <div class="sme-section-title">Sandbox y permisos efectivos</div>
          <div class="sme-section-sub">Terceros ejecutados en Worker aislado, con API filtrada por manifiesto y rastro de seguridad persistido.</div>
        </div>
      </section>
      <section class="sme-registry-grid">
        <div class="sme-info-card">
          <h4>Paquetes sandbox</h4>
          <p>${sandboxed.length} extensiones de terceros instaladas en sandbox.</p>
        </div>
        <div class="sme-info-card">
          <h4>Eventos auditados</h4>
          <p>${_securityEvents.length} eventos recientes de importación, red, activación o denegación.</p>
        </div>
        <div class="sme-info-card">
          <h4>Política</h4>
          <p>Sin permiso declarado no hay acceso a workspace, biology, notebook ni network.</p>
        </div>
      </section>
      ${sandboxed.length ? sandboxed.map(entry => `
        <article class="sme-sdk-file">
          <div class="sme-card-title">${_escapeHTML(entry.displayName)}</div>
          <div class="sme-card-sub">${_escapeHTML(entry.id)} · ${_escapeHTML(entry.runtime.sourceOrigin?.url || entry.runtime.sourceOrigin?.path || 'origen desconocido')}</div>
          <div class="sme-permissions"><strong>Permisos:</strong> ${_escapeHTML((entry.permissions || []).join(', ') || 'sin permisos')}</div>
          <div class="sme-card-sub">Hash SHA-256: ${_escapeHTML(entry.runtime.packageHash || 'n/a')}</div>
        </article>`).join('') : '<div class="sme-empty">No hay paquetes de terceros importados todavía.</div>'}
      <section class="sme-section-head" style="margin-top:16px;">
        <div>
          <div class="sme-section-title">Audit Trail</div>
          <div class="sme-section-sub">Últimos eventos de seguridad del host.</div>
        </div>
      </section>
      ${_securityEvents.length ? `<pre class="sme-code">${_escapeHTML(_securityEvents.map(event => `[${event.timestamp}] ${event.extensionId || 'host'} :: ${event.kind} :: ${event.message}`).join('\n'))}</pre>` : '<div class="sme-empty">Aún no hay eventos de seguridad.</div>'}`;
  }

  function _renderApiDocs() {
    const body = _panel.querySelector('#sme-body');
    body.innerHTML = `
      <section class="sme-section-head">
        <div>
          <div class="sme-section-title">API pública para extensiones</div>
          <div class="sme-section-sub">Modelo inspirado en VS Code con commands, window, workspace y biology.</div>
        </div>
        <div class="sme-actions-inline">
          <button class="sme-btn" id="sme-copy-api">Copiar API.md</button>
        </div>
      </section>
      <pre class="sme-code">${_escapeHTML(getApiReference())}</pre>`;
    body.querySelector('#sme-copy-api')?.addEventListener('click', async () => {
      const ok = await _copyText(getApiReference());
      _notify(ok ? 'API copiada al portapapeles' : 'No se pudo copiar la API', ok ? 'success' : 'error');
    });
  }

  function _sdkBundleText(scaffold) {
    return Object.entries(scaffold.files).map(([name, content]) => `// FILE: ${name}\n${content}`).join('\n\n');
  }

  function _renderSdk() {
    const body = _panel.querySelector('#sme-body');
    const scaffold = generateScaffold({});
    body.innerHTML = `
      <section class="sme-section-head">
        <div>
          <div class="sme-section-title">SDK para escribir extensiones</div>
          <div class="sme-section-sub">Scaffold en JS/TS, manifest, activation events y permisos. Version ${SDK_VERSION}.</div>
        </div>
      </section>
      <section class="sme-sdk-form">
        <input class="sme-input" id="sme-sdk-id" value="acme.my-extension" placeholder="publisher.extension-id" />
        <input class="sme-input" id="sme-sdk-name" value="My SynBio Extension" placeholder="Display name" />
        <select class="sme-input" id="sme-sdk-lang">
          <option value="typescript">TypeScript</option>
          <option value="javascript">JavaScript</option>
        </select>
        <button class="sme-btn primary" id="sme-sdk-generate">Generar scaffold</button>
        <button class="sme-btn" id="sme-sdk-copy">Copiar bundle</button>
        <button class="sme-btn" id="sme-sdk-insert">Insertar en editor</button>
      </section>
      <div class="sme-sdk-files" id="sme-sdk-files"></div>`;

    const renderFiles = () => {
      const next = generateScaffold({
        id: body.querySelector('#sme-sdk-id').value,
        displayName: body.querySelector('#sme-sdk-name').value,
        language: body.querySelector('#sme-sdk-lang').value,
      });
      body.querySelector('#sme-sdk-files').innerHTML = Object.entries(next.files).map(([name, content]) => `
        <div class="sme-sdk-file">
          <div class="sme-sdk-file-name">${_escapeHTML(name)}</div>
          <pre class="sme-code small">${_escapeHTML(content)}</pre>
        </div>`).join('');
      return next;
    };

    let current = renderFiles();
    body.querySelector('#sme-sdk-generate').addEventListener('click', () => { current = renderFiles(); });
    body.querySelector('#sme-sdk-copy').addEventListener('click', async () => {
      current = renderFiles();
      const ok = await _copyText(_sdkBundleText(current));
      _notify(ok ? 'Scaffold SDK copiado' : 'No se pudo copiar el scaffold', ok ? 'success' : 'error');
    });
    body.querySelector('#sme-sdk-insert').addEventListener('click', () => {
      current = renderFiles();
      const inserted = _insertIntoEditor(_sdkBundleText(current));
      _notify(inserted ? 'Scaffold insertado en el editor' : 'No hay editor activo para insertar el scaffold', inserted ? 'success' : 'warn');
    });
  }

  function _renderRegistryInfra() {
    const body = _panel.querySelector('#sme-body');
    body.innerHTML = `
      <section class="sme-section-head">
        <div>
          <div class="sme-section-title">Registry y publishing model</div>
          <div class="sme-section-sub">Infraestructura prevista para synbiomarketplace.io y publicación de paquetes firmados.</div>
        </div>
      </section>
      <div class="sme-registry-grid">
        <div class="sme-info-card">
          <h4>Registry Feed</h4>
          <p>${_escapeHTML(REGISTRY_ENDPOINT)}</p>
          <ul>
            <li>Manifest semántico con id, version, activationEvents, permissions y contributes.</li>
            <li>Canales stable, beta y enterprise con firma del publisher.</li>
            <li>Compatibilidad con scorecards de seguridad y compliance.</li>
          </ul>
        </div>
        <div class="sme-info-card">
          <h4>Publicación</h4>
          <ul>
            <li>Empaquetado .synbio.vsix con manifest y assets.</li>
            <li>Validación de permisos y activation events antes del publish.</li>
            <li>Ingesta de changelog, capturas, categorías y badges verificadas.</li>
          </ul>
        </div>
        <div class="sme-info-card">
          <h4>Seguridad</h4>
          <ul>
            <li>Permisos mínimos: workspace, network, biology.</li>
            <li>Sandbox de comandos y allow-list para integración con engines.</li>
            <li>Trazabilidad de instalación, enable/disable y última activación.</li>
          </ul>
        </div>
      </div>
      <pre class="sme-code">${_escapeHTML(JSON.stringify({
        registry: REGISTRY_ENDPOINT,
        packageFormat: '.synbio.vsix',
        apiVersion: API_VERSION,
        sdkVersion: SDK_VERSION,
        exampleManifest: generateScaffold({ id: 'acme.example', displayName: 'Example Extension' }).files['package.json']
      }, null, 2))}</pre>`;
  }

  function _renderTabs() {
    const tabs = _panel.querySelectorAll('.sme-tab');
    tabs.forEach(tab => tab.classList.toggle('active', tab.dataset.tab === _activeTab));
  }

  function _renderBody() {
    switch (_activeTab) {
      case 'installed': _renderInstalled(); break;
      case 'security': _renderSecurity(); break;
      case 'api': _renderApiDocs(); break;
      case 'sdk': _renderSdk(); break;
      case 'registry': _renderRegistryInfra(); break;
      default: _renderMarketplace();
    }
    _bindBodyActions();
  }

  function _renderAll() {
    if (!_panel) return;
    _renderTabs();
    _renderBody();
    _refreshSettingsSummary();
  }

  function _bindBodyActions() {
    _panel.querySelectorAll('[data-action]').forEach(button => {
      button.addEventListener('click', async () => {
        const id = button.dataset.id;
        const action = button.dataset.action;
        try {
          if (action === 'install') await installExtension(id);
          else if (action === 'uninstall') await uninstallExtension(id);
          else if (action === 'enable') await enableExtension(id);
          else if (action === 'disable') await disableExtension(id);
          else if (action === 'activate') await activateExtension(id);
          else if (action === 'copy-sdk') {
            const scaffold = generateScaffold({ id, displayName: _registry.find(item => item.id === id)?.displayName || id });
            const ok = await _copyText(_sdkBundleText(scaffold));
            _notify(ok ? `SDK de ${id} copiado` : `No se pudo copiar SDK de ${id}`, ok ? 'success' : 'error');
          }
        } catch (error) {
          _notify(error.message || String(error), 'error');
        }
      });
    });
  }

  function _refreshSettingsSummary() {
    const el = document.querySelector('#extensionMarketplaceSummary');
    if (!el) return;
    const stats = _marketplaceStats();
    const sandboxed = Array.from(_runtimeState.values()).filter(item => item.installed && item.runtimeKind === 'sandbox').length;
    el.textContent = `${stats.installed} instaladas · ${sandboxed} sandbox · ${_securityEvents.length} eventos de seguridad`;
  }

  function _injectCSS() {
    if (document.getElementById('synbio-marketplace-css')) return;
    const style = document.createElement('style');
    style.id = 'synbio-marketplace-css';
    style.textContent = `
.sme-panel { position: absolute; inset: 18px; z-index: 1800; display: none; background: linear-gradient(180deg,#0d1117,#111827); color: #e6edf3; border: 1px solid #30363d; border-radius: 18px; box-shadow: 0 28px 80px rgba(0,0,0,.45); overflow: hidden; }
.sme-shell { display: grid; grid-template-columns: 220px 1fr; height: 100%; }
.sme-sidebar { background: linear-gradient(180deg,#0f1724,#0b1320); border-right: 1px solid #21262d; padding: 16px 12px; display: flex; flex-direction: column; gap: 8px; }
.sme-brand { padding: 8px 10px 14px; border-bottom: 1px solid #21262d; margin-bottom: 8px; }
.sme-brand h3 { margin: 0 0 6px; font-size: 16px; }
.sme-brand p { margin: 0; font-size: 12px; color: #8b949e; }
.sme-tab { border: 1px solid transparent; background: transparent; color: #c9d1d9; padding: 10px 12px; border-radius: 10px; text-align: left; cursor: pointer; }
.sme-tab.active { background: #161b22; border-color: #30363d; color: #58a6ff; }
.sme-main { display: grid; grid-template-rows: auto 1fr; min-width: 0; }
.sme-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 18px; border-bottom: 1px solid #21262d; background: rgba(13,17,23,.7); }
.sme-header-title { font-weight: 800; letter-spacing: .02em; }
.sme-header-sub { color: #8b949e; font-size: 12px; margin-top: 3px; }
.sme-btn { border: 1px solid #30363d; background: #161b22; color: #e6edf3; padding: 8px 12px; border-radius: 9px; cursor: pointer; font-size: 12px; }
.sme-btn:hover { background: #1f2937; }
.sme-btn.primary { border-color: #1f6feb55; color: #58a6ff; background: #0f2746; }
.sme-btn.danger { border-color: #f8514955; color: #f85149; }
.sme-body { overflow: auto; padding: 16px 18px 22px; }
.sme-stats { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px; margin-bottom: 16px; }
.sme-stat { padding: 14px; border-radius: 12px; border: 1px solid #21262d; background: rgba(17,22,29,.9); }
.sme-stat strong { display: block; font-size: 24px; color: #f0f6fc; }
.sme-stat span { color: #8b949e; font-size: 11px; text-transform: uppercase; }
.sme-section-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 16px; }
.sme-section-title { font-size: 18px; font-weight: 800; }
.sme-section-sub { font-size: 12px; color: #8b949e; margin-top: 4px; }
.sme-market-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.sme-search-wrap { min-width: 280px; }
.sme-input { width: 100%; border: 1px solid #30363d; background: #0d1117; color: #f0f6fc; border-radius: 10px; padding: 10px 12px; font-size: 12px; }
.sme-card-grid { display: grid; grid-template-columns: repeat(auto-fill,minmax(320px,1fr)); gap: 14px; }
.sme-card { border: 1px solid #21262d; border-radius: 14px; background: linear-gradient(180deg,#11161d,#0d1117); padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.sme-card-top { display: flex; justify-content: space-between; gap: 10px; }
.sme-card-title { font-size: 15px; font-weight: 800; }
.sme-card-sub { font-size: 11px; color: #8b949e; margin-top: 4px; }
.sme-card-desc { color: #c9d1d9; font-size: 13px; min-height: 38px; }
.sme-badges, .sme-tags, .sme-actions, .sme-actions-inline, .sme-installed-meta { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.sme-badge, .sme-pill { border: 1px solid #30363d; border-radius: 999px; padding: 4px 8px; font-size: 11px; color: #8b949e; }
.sme-badge.verified, .sme-pill.ok, .sme-pill.active { color: #3fb950; border-color: #3fb95055; }
.sme-pill.off { color: #8b949e; }
.sme-tags span { background: #161b22; border: 1px solid #21262d; color: #58a6ff; padding: 4px 8px; border-radius: 999px; font-size: 11px; }
.sme-meta-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
.sme-meta-grid div { border: 1px solid #21262d; background: #11161d; border-radius: 10px; padding: 8px 10px; }
.sme-meta-grid span { display: block; color: #8b949e; font-size: 10px; text-transform: uppercase; }
.sme-meta-grid strong { display: block; margin-top: 4px; }
.sme-permissions { font-size: 12px; color: #c9d1d9; }
.sme-installed-row, .sme-info-card, .sme-sdk-file { border: 1px solid #21262d; background: #11161d; border-radius: 12px; padding: 14px; }
.sme-installed-row { display: flex; justify-content: space-between; gap: 12px; align-items: center; margin-bottom: 10px; }
.sme-installed-detail { min-width: 0; }
.sme-registry-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; margin-bottom: 16px; }
.sme-info-card h4 { margin: 0 0 10px; }
.sme-info-card p, .sme-info-card li { color: #c9d1d9; font-size: 12px; }
.sme-sdk-form { display: grid; grid-template-columns: 1.2fr 1fr .7fr auto auto auto; gap: 10px; margin-bottom: 16px; }
.sme-sdk-files { display: grid; gap: 12px; }
.sme-sdk-file-name { font-weight: 700; margin-bottom: 8px; }
.sme-code { margin: 0; background: #0b1118; border: 1px solid #21262d; border-radius: 12px; padding: 14px; white-space: pre-wrap; color: #e6edf3; font-size: 12px; line-height: 1.55; overflow: auto; }
.sme-code.small { max-height: 300px; }
.sme-empty { border: 1px dashed #30363d; padding: 18px; border-radius: 12px; color: #8b949e; }
.sme-toast { position: fixed; right: 18px; bottom: 18px; z-index: 2000; opacity: 0; transform: translateY(8px); transition: all .2s ease; padding: 10px 12px; border-radius: 10px; background: #11161d; border: 1px solid #30363d; color: #f0f6fc; }
.sme-toast.show { opacity: 1; transform: translateY(0); }
.sme-toast.success { border-color: #3fb95055; }
.sme-toast.warn { border-color: #d2992255; }
.sme-toast.error { border-color: #f8514955; }
@media (max-width: 1220px) {
  .sme-shell { grid-template-columns: 1fr; }
  .sme-sidebar { flex-direction: row; overflow: auto; border-right: 0; border-bottom: 1px solid #21262d; }
  .sme-brand { display: none; }
  .sme-stats, .sme-registry-grid, .sme-sdk-form { grid-template-columns: 1fr; }
}
`;
    document.head.appendChild(style);
  }

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;
    _injectCSS();
    _panel = document.createElement('section');
    _panel.className = 'sme-panel';
    _panel.innerHTML = `
      <div class="sme-shell">
        <aside class="sme-sidebar">
          <div class="sme-brand">
            <h3>Extension Marketplace</h3>
            <p>Registry, SDK, importación .synbio.vsix y sandbox de terceros.</p>
          </div>
          <button class="sme-tab active" data-tab="marketplace">Marketplace</button>
          <button class="sme-tab" data-tab="installed">Instaladas</button>
          <button class="sme-tab" data-tab="security">Security</button>
          <button class="sme-tab" data-tab="api">API</button>
          <button class="sme-tab" data-tab="sdk">SDK</button>
          <button class="sme-tab" data-tab="registry">Registry</button>
        </aside>
        <main class="sme-main">
          <header class="sme-header">
            <div>
              <div class="sme-header-title">SynBio Extension Host</div>
              <div class="sme-header-sub">Extensiones científicas con manifiestos, permisos y activation events.</div>
            </div>
            <div class="sme-actions-inline">
              <button class="sme-btn" id="sme-copy-host-api">Copiar Host API</button>
              <button class="sme-btn" id="sme-close">Cerrar</button>
            </div>
          </header>
          <div class="sme-body" id="sme-body"></div>
        </main>
      </div>`;
    (document.querySelector('.main-content') || document.body).appendChild(_panel);
    _panel.querySelectorAll('.sme-tab').forEach(tab => tab.addEventListener('click', () => {
      _activeTab = tab.dataset.tab;
      _renderAll();
    }));
    _panel.querySelector('#sme-close').addEventListener('click', hide);
    _panel.querySelector('#sme-copy-host-api').addEventListener('click', async () => {
      const ok = await _copyText(getApiReference());
      _notify(ok ? 'Host API copiada' : 'No se pudo copiar Host API', ok ? 'success' : 'error');
    });
  }

  async function show() {
    if (!_initialized) _initPanel();
    await _loadState();
    _panel.style.display = 'block';
    _renderAll();
    return true;
  }

  function hide() {
    if (_panel) _panel.style.display = 'none';
  }

  function isVisible() {
    return !!_panel && _panel.style.display !== 'none';
  }

  async function toggle() {
    if (isVisible()) hide();
    else await show();
  }

  return {
    show,
    hide,
    toggle,
    isVisible,
    listRegistry,
    listInstalled,
    installExtension,
    uninstallExtension,
    enableExtension,
    disableExtension,
    activateExtension,
    importExtensionFromFile,
    importExtensionFromUrl,
    getStatusSummary,
    getApiReference,
    generateScaffold,
  };
})();

window.SynBioExtensionHost = {
  get apiVersion() { return '1.0.0'; },
  listRegistry() { return window.SynBioMarketplaceEngine.listRegistry(); },
  listInstalled() { return window.SynBioMarketplaceEngine.listInstalled(); },
  install(id) { return window.SynBioMarketplaceEngine.installExtension(id); },
  activate(id) { return window.SynBioMarketplaceEngine.activateExtension(id); },
  importFromFile(filePath) { return window.SynBioMarketplaceEngine.importExtensionFromFile(filePath); },
  importFromUrl(url) { return window.SynBioMarketplaceEngine.importExtensionFromUrl(url); },
  generateScaffold(options) { return window.SynBioMarketplaceEngine.generateScaffold(options); },
  getApiReference() { return window.SynBioMarketplaceEngine.getApiReference(); },
};

window.SynBioExtensionSDK = {
  version: '0.1.0',
  createScaffold(options) { return window.SynBioMarketplaceEngine.generateScaffold(options); },
  getApiReference() { return window.SynBioMarketplaceEngine.getApiReference(); },
};