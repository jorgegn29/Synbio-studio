/* ============================================================================
   SynBio Studio — Lab Notebook Engine (lab-notebook-engine.js)

   Feature 13.2: Shared Lab Notebook — collaborative protocol editing,
   task assignment, experiment notifications, and electronic signatures.

   §1   Protocol Document Model
        ────────────────────────
        Protocols are structured JSON documents following ISA-Tab/SBOL
        conventions, with rich-text sections rendered as Quill-compatible
        deltas (operational transforms). Each protocol is a versioned,
        immutable-history document stored in SQLite via the Electron main
        process (with IndexedDB fallback for legacy notification stores) with the following
        schema:

          Protocol {
            id:           UUID v4
            title:        string
            version:      semver (Major.Minor.Patch)
            status:       'draft' | 'review' | 'approved' | 'archived'
            author:       { siteId, name, email, orcid, affiliation }
            collaborators: Author[]
            authorship: {
              contributors: Contributor[]
              assignments:  AuthorshipAssignment[]
              componentIndex: string[]
              doi: { prefix, repository, conceptDoi, landingPage, versionRecords[] }
            }
            sections:     Section[]          ← ordered array
            metadata: {
              organism, strains[], plasmids[], equipment[],
              biosafety_level, lab_name, project_code,
              tags[], created_at, updated_at
            }
            history:      VersionEntry[]     ← append-only audit log
            signatures:   Signature[]        ← electronic approvals
            tasks:        Task[]
            notifications: Notification[]
            attachments:  Attachment[]       ← references to files
          }

          Section {
            id, title, type, content, order, locked_by, updated_at
            type ∈ { 'objective', 'materials', 'procedure', 'observations',
                     'results', 'analysis', 'safety', 'references',
                     'custom' }
          }

          Task {
            id, title, description, assignee: Author, reporter: Author,
            status: 'pending'|'in-progress'|'completed'|'blocked',
            priority: 'low'|'medium'|'high'|'critical',
            due_date, section_ref, created_at, completed_at,
            experiment_link, comments: Comment[]
          }

          Signature {
            id, signer: Author, role: 'author'|'reviewer'|'approver'|'witness',
            timestamp, hash_sha256, ip_fingerprint, meaning,
            protocol_version, status: 'valid'|'revoked',
            revocation_reason
          }

          Notification {
            id, type, title, message, severity, timestamp,
            read, actionUrl, related_experiment, source_user
          }

   §2   Version Control & Diff Engine
   §3   Task Management (Kanban-style)
   §4   Notification System
   §5   Electronic Signature Engine (SHA-256, 21 CFR Part 11 model)
   §6   Template Library (PCR, Cloning, Transformation, CRISPR, etc.)
  §7   Export (PDF, JSON, ISA-Tab, Markdown, DataCite-ready DOI metadata)
  §8   Panel UI (7 tabs: Protocols | Editor | Notebook | Tasks | Notifications | Signatures | Templates)
   §9   CSS (dark theme, consistent with SynBio Studio)
   §10  Public API

   Regulatory model:
   ─────────────────
   Electronic signatures follow the principles of FDA 21 CFR Part 11
   and EU Annex 11 for computerised systems. Each signature is:
     - Non-repudiable (SHA-256 hash of protocol content at sign time)
     - Timestamped (ISO 8601 with timezone)
     - Role-identified (author / reviewer / approver / witness)
     - Purpose-annotated (meaning field: why they signed)
     - Immutable once created (append-only log)
     - Revocation with mandatory reason and audit trail

   Storage:
   ────────
   SQLite database "synbio-experiments.sqlite" with normalized tables:
     Experiments, Protocols, Parts, Results, Measurements, Notes
   Legacy client-side IndexedDB stores remain only for transient UI entities
     (notifications, signatures, templates) during migration.

   References:
   ───────────
   - ISA-Tab: https://isa-tools.org/format/specification.html
   - SBOL: https://sbolstandard.org/
   - 21 CFR Part 11: https://www.ecfr.gov/current/title-21/chapter-I/subchapter-A/part-11
   - EU Annex 11: https://health.ec.europa.eu/system/files/2016-11/annex11_01-2011_en_0.pdf
   ============================================================================ */

window.LabNotebookEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — PROTOCOL DOCUMENT MODEL
  // ═══════════════════════════════════════════════════════════════════════════

  const DB_NAME    = 'synbio-lab-notebook';
  const DB_VERSION = 1;

  const PROTOCOL_STATUS = ['draft', 'review', 'approved', 'archived'];
  const SECTION_TYPES   = ['objective', 'materials', 'procedure', 'observations',
                           'results', 'analysis', 'safety', 'references', 'custom'];
  const NOTEBOOK_CELL_TYPES = ['markdown', 'bioscript', 'simulation'];
  const CREDIT_ROLES    = ['Conceptualization', 'Data curation', 'Formal analysis',
                           'Funding acquisition', 'Investigation', 'Methodology',
                           'Project administration', 'Resources', 'Software',
                           'Supervision', 'Validation', 'Visualization',
                           'Writing - original draft', 'Writing - review & editing'];
  const TASK_STATUS     = ['pending', 'in-progress', 'completed', 'blocked'];
  const TASK_PRIORITY   = ['low', 'medium', 'high', 'critical'];
  const SIG_ROLES       = ['author', 'reviewer', 'approver', 'witness'];
  const NOTIF_TYPES     = ['experiment-complete', 'experiment-failed', 'task-assigned',
                           'task-completed', 'signature-requested', 'signature-added',
                           'protocol-approved', 'protocol-updated', 'comment-added',
                           'deadline-approaching'];

  const PRIORITY_ICONS = { low: '🟢', medium: '🟡', high: '🟠', critical: '🔴' };
  const STATUS_ICONS   = { pending: '⏳', 'in-progress': '🔄', completed: '✅', blocked: '🚫' };
  const NOTIF_ICONS    = {
    'experiment-complete': '🧪✅', 'experiment-failed': '🧪❌',
    'task-assigned': '📋', 'task-completed': '✅',
    'signature-requested': '✍️', 'signature-added': '🖊️',
    'protocol-approved': '📗', 'protocol-updated': '📝',
    'comment-added': '💬', 'deadline-approaching': '⏰',
  };

  let _db = null;
  let _protocols = [];
  let _activeProtocol = null;
  let _tasks = [];
  let _notifications = [];
  let _signatures = [];
  let _limsState = {
    batches: [],
    alerts: [],
    summary: null,
    activeBatchId: null,
    query: '',
    stockType: '',
    alertOnly: false,
    traceability: {},
  };

  /**
   * Generate a UUID v4.
   */
  function _uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c =>
      (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  }

  function _now() { return new Date().toISOString(); }

  function _localUser() {
    const collab = window.CollaborativeEngine;
    if (collab && collab.localUser) {
      return { siteId: collab.localUser.siteId, name: collab.localUser.name, color: collab.localUser.color };
    }
    const stored = JSON.parse(localStorage.getItem('synbio-collab-session') || '{}');
    return {
      siteId: stored.siteId || 'local-user',
      name: stored.name || 'Local User',
      color: stored.color || '#c77dff',
    };
  }

  // ── IndexedDB initialization ──
  function _openDB() {
    return new Promise((resolve, reject) => {
      if (_db) { resolve(_db); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => reject(req.error);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('protocols'))     db.createObjectStore('protocols',     { keyPath: 'id' });
        if (!db.objectStoreNames.contains('tasks'))          db.createObjectStore('tasks',          { keyPath: 'id' });
        if (!db.objectStoreNames.contains('signatures'))     db.createObjectStore('signatures',     { keyPath: 'id' });
        if (!db.objectStoreNames.contains('notifications'))  db.createObjectStore('notifications',  { keyPath: 'id' });
        if (!db.objectStoreNames.contains('templates'))      db.createObjectStore('templates',      { keyPath: 'id' });
      };
      req.onsuccess = e => { _db = e.target.result; resolve(_db); };
    });
  }

  async function _dbPut(store, item)   { const db = await _openDB(); return _tx(db, store, 'readwrite', s => s.put(item)); }
  async function _dbGet(store, id)     { const db = await _openDB(); return _tx(db, store, 'readonly',  s => s.get(id)); }
  async function _dbGetAll(store)      { const db = await _openDB(); return _tx(db, store, 'readonly',  s => s.getAll()); }
  async function _dbDelete(store, id)  { const db = await _openDB(); return _tx(db, store, 'readwrite', s => s.delete(id)); }

  function _tx(db, storeName, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      tx.oncomplete = () => resolve(req.result);
      tx.onerror    = () => reject(tx.error);
    });
  }

  function _hasExperimentalDb() {
    return !!window.synbio?.experimentalDataUpsertProtocol;
  }

  async function _sqliteSaveProtocol(proto) {
    const result = await window.synbio.experimentalDataUpsertProtocol(proto);
    if (!result?.success) throw new Error(result?.error || 'Error guardando protocolo en SQLite.');
    return result.protocol || proto;
  }

  async function _sqliteLoadAllProtocols() {
    const result = await window.synbio.experimentalDataListProtocols();
    if (!result?.success) throw new Error(result?.error || 'Error cargando protocolos desde SQLite.');
    return result.protocols || [];
  }

  async function _sqliteGetProtocol(id) {
    const result = await window.synbio.experimentalDataGetProtocol(id);
    if (!result?.success) throw new Error(result?.error || 'Error cargando protocolo desde SQLite.');
    return result.protocol || null;
  }

  async function _sqliteDeleteProtocol(id) {
    const result = await window.synbio.experimentalDataDeleteProtocol(id);
    if (!result?.success) throw new Error(result?.error || 'Error eliminando protocolo de SQLite.');
  }

  async function _sqliteSearchExperimental(query) {
    const result = await window.synbio.experimentalDataSearch(query, { limit: 40 });
    if (!result?.success) throw new Error(result?.error || 'Error ejecutando búsqueda full-text.');
    return result.results || [];
  }

  async function _sqliteListInventory(options = {}) {
    const result = await window.synbio.experimentalDataListInventory(options);
    if (!result?.success) throw new Error(result?.error || 'Error cargando inventario LIMS.');
    return result.inventory || [];
  }

  async function _sqliteUpsertInventoryBatch(batch) {
    const result = await window.synbio.experimentalDataUpsertInventoryBatch(batch);
    if (!result?.success) throw new Error(result?.error || 'Error guardando batch de inventario.');
    return result.batch;
  }

  async function _sqliteRecordInventoryUsage(usage) {
    const result = await window.synbio.experimentalDataRecordInventoryUsage(usage);
    if (!result?.success) throw new Error(result?.error || 'Error registrando consumo de inventario.');
    return result;
  }

  async function _sqliteInventoryTraceability(batchId) {
    const result = await window.synbio.experimentalDataInventoryTraceability(batchId);
    if (!result?.success) throw new Error(result?.error || 'Error consultando trazabilidad del batch.');
    return result.traceability || { batch: null, usageEvents: [], protocols: [] };
  }

  async function _sqliteInventoryDashboard(daysAhead = 30) {
    const result = await window.synbio.experimentalDataInventoryDashboard(daysAhead);
    if (!result?.success) throw new Error(result?.error || 'Error cargando dashboard de inventario.');
    return result.dashboard || { batches: [], alerts: [], summary: null };
  }

  async function _migrateLegacyProtocolsIfNeeded() {
    if (!_hasExperimentalDb()) return [];
    const sqliteProtocols = await _sqliteLoadAllProtocols();
    if (sqliteProtocols.length > 0) return sqliteProtocols;
    const legacyProtocols = await _dbGetAll('protocols').catch(() => []);
    for (const legacy of legacyProtocols) {
      await _sqliteSaveProtocol(legacy);
    }
    return _sqliteLoadAllProtocols();
  }

  // ── Protocol CRUD ──

  function createProtocol(title, templateId) {
    const user = _localUser();
    const proto = {
      id: _uuid(),
      title: title || 'Untitled Protocol',
      version: '1.0.0',
      status: 'draft',
      author: { ...user, email: '', orcid: '', affiliation: '' },
      collaborators: [],
      authorship: null,
      sections: _defaultSections(),
      metadata: {
        organism: '', strains: [], plasmids: [], equipment: [],
        biosafety_level: 1, lab_name: '', project_code: '',
        tags: [], created_at: _now(), updated_at: _now(),
      },
      history: [{
        version: '1.0.0',
        timestamp: _now(),
        author: user.name,
        action: 'created',
        description: `Protocol created${templateId ? ` from template ${templateId}` : ''}`,
      }],
      signatures: [],
      tasks: [],
      notifications: [],
      attachments: [],
      instrumentData: _defaultInstrumentData(),
      notebook: _defaultNotebook(title || 'Untitled Protocol'),
    };
    proto.authorship = _defaultAuthorship(proto.author);
    proto.notebook.paperDraft.authors = _derivePaperAuthors(proto);
    return proto;
  }

  function _defaultSections() {
    return [
      { id: _uuid(), title: 'Objetivo',       type: 'objective',     content: '', order: 0, locked_by: null, updated_at: _now() },
      { id: _uuid(), title: 'Materiales',      type: 'materials',     content: '', order: 1, locked_by: null, updated_at: _now() },
      { id: _uuid(), title: 'Procedimiento',   type: 'procedure',     content: '', order: 2, locked_by: null, updated_at: _now() },
      { id: _uuid(), title: 'Observaciones',   type: 'observations',  content: '', order: 3, locked_by: null, updated_at: _now() },
      { id: _uuid(), title: 'Resultados',      type: 'results',       content: '', order: 4, locked_by: null, updated_at: _now() },
      { id: _uuid(), title: 'Análisis',        type: 'analysis',      content: '', order: 5, locked_by: null, updated_at: _now() },
      { id: _uuid(), title: 'Seguridad',       type: 'safety',        content: '', order: 6, locked_by: null, updated_at: _now() },
      { id: _uuid(), title: 'Referencias',     type: 'references',    content: '', order: 7, locked_by: null, updated_at: _now() },
    ];
  }

  function _defaultNotebook(title) {
    const initialCode = _captureActiveBioScriptSource();
    return {
      id: _uuid(),
      title: `${title || 'Notebook'} — Integrated Notebook`,
      created_at: _now(),
      updated_at: _now(),
      executionCount: 0,
      paperDraft: { journal: 'Nature Biotechnology', runningTitle: '', authors: '' },
      cells: [
        {
          id: _uuid(),
          type: 'markdown',
          title: 'Overview',
          source: `# Experimental notebook\n\nDocumenta aquí la hipótesis, el diseño y la interpretación de resultados del circuito.`,
          output: null,
          executionCount: null,
          updated_at: _now(),
        },
        {
          id: _uuid(),
          type: 'bioscript',
          title: 'Circuit model',
          source: initialCode || `circuit NotebookDemo {\n  promoter: BBa_J23100\n  rbs: BBa_B0034\n  gene: BBa_E0040\n  terminator: BBa_B0015\n}`,
          output: null,
          executionCount: 0,
          updated_at: _now(),
        },
      ],
    };
  }

  function _defaultInstrumentData() {
    return {
      items: [],
      activeItemId: null,
      updated_at: _now(),
    };
  }

  function _ensureProtocolNotebook(proto) {
    if (!proto.notebook) proto.notebook = _defaultNotebook(proto.title);
    if (!Array.isArray(proto.notebook.cells)) proto.notebook.cells = [];
    if (!proto.notebook.paperDraft) proto.notebook.paperDraft = { journal: 'Nature Biotechnology', runningTitle: '', authors: '' };
    _ensureAuthorshipModel(proto);
    if (!proto.notebook.paperDraft.authors) proto.notebook.paperDraft.authors = _derivePaperAuthors(proto);
    if (typeof proto.notebook.executionCount !== 'number') proto.notebook.executionCount = 0;
    if (!proto.notebook.updated_at) proto.notebook.updated_at = _now();
    return proto.notebook;
  }

  function _ensureInstrumentData(proto) {
    if (!proto.instrumentData) proto.instrumentData = _defaultInstrumentData();
    if (!Array.isArray(proto.instrumentData.items)) proto.instrumentData.items = [];
    if (!proto.instrumentData.updated_at) proto.instrumentData.updated_at = _now();
    if (!proto.instrumentData.activeItemId && proto.instrumentData.items[0]?.id) {
      proto.instrumentData.activeItemId = proto.instrumentData.items[0].id;
    }
    return proto.instrumentData;
  }

  function _captureActiveBioScriptSource() {
    try {
      const models = window.monaco?.editor?.getModels?.() || [];
      const bioModel = models.find(model => model?.getLanguageId?.() === 'bioscript') || models[0];
      return bioModel?.getValue?.() || '';
    } catch (_) {
      return '';
    }
  }

  function _defaultContributorFromAuthor(author) {
    return {
      id: author.siteId || _uuid(),
      siteId: author.siteId || 'local-user',
      name: author.name || 'Local User',
      email: author.email || '',
      orcid: _normalizeORCID(author.orcid || '') || '',
      affiliation: author.affiliation || '',
      isPrimary: true,
    };
  }

  function _defaultAuthorship(author) {
    const primary = _defaultContributorFromAuthor(author);
    return {
      primaryContributorId: primary.id,
      contributors: [primary],
      assignments: [],
      componentIndex: [],
      doi: {
        prefix: '',
        repository: 'SynBio Studio Local Registry',
        conceptDoi: '',
        landingPage: '',
        versionRecords: [],
      },
    };
  }

  function _stripOrcid(value) {
    return String(value || '')
      .trim()
      .replace(/^https?:\/\/(sandbox\.)?orcid\.org\//i, '')
      .replace(/[^0-9X]/gi, '')
      .toUpperCase();
  }

  function _normalizeORCID(value) {
    const stripped = _stripOrcid(value);
    if (!stripped) return '';
    if (!/^\d{15}[\dX]$/.test(stripped)) return null;

    let total = 0;
    for (const char of stripped.slice(0, 15)) {
      total = (total + Number(char)) * 2;
    }
    const remainder = total % 11;
    const result = (12 - remainder) % 11;
    const expected = result === 10 ? 'X' : String(result);
    if (expected !== stripped[15]) return null;
    return stripped.replace(/(.{4})(?=.)/g, '$1-');
  }

  function _orcidUrl(value) {
    const normalized = _normalizeORCID(value);
    return normalized ? `https://orcid.org/${normalized}` : '';
  }

  function _requireValidORCID(value, label) {
    const normalized = _normalizeORCID(value);
    if (String(value || '').trim() && !normalized) {
      throw new Error(`ORCID inválido para ${label}. Usa el formato 0000-0000-0000-0000.`);
    }
    return normalized || '';
  }

  function _ensureAuthorshipModel(proto) {
    if (!proto.author) proto.author = { ..._localUser(), email: '', orcid: '', affiliation: '' };
    if (!('affiliation' in proto.author)) proto.author.affiliation = '';
    if (!proto.authorship) proto.authorship = _defaultAuthorship(proto.author);

    const authorship = proto.authorship;
    if (!Array.isArray(authorship.contributors)) authorship.contributors = [];
    if (!Array.isArray(authorship.assignments)) authorship.assignments = [];
    if (!Array.isArray(authorship.componentIndex)) authorship.componentIndex = [];
    if (!authorship.doi) authorship.doi = { prefix: '', repository: 'SynBio Studio Local Registry', conceptDoi: '', landingPage: '', versionRecords: [] };
    if (!Array.isArray(authorship.doi.versionRecords)) authorship.doi.versionRecords = [];

    const primaryId = authorship.primaryContributorId || proto.author.siteId || _uuid();
    let primary = authorship.contributors.find(contrib => contrib.id === primaryId || contrib.siteId === proto.author.siteId);
    if (!primary) {
      primary = _defaultContributorFromAuthor({ ...proto.author, siteId: primaryId });
      authorship.contributors.unshift(primary);
    }

    primary.id = primary.id || primaryId;
    primary.siteId = primary.siteId || proto.author.siteId || primaryId;
    primary.name = proto.author.name || primary.name || 'Local User';
    primary.email = proto.author.email || primary.email || '';
    primary.orcid = _normalizeORCID(proto.author.orcid || primary.orcid || '') || '';
    primary.affiliation = proto.author.affiliation || primary.affiliation || '';
    primary.isPrimary = true;
    authorship.primaryContributorId = primary.id;

    authorship.contributors = authorship.contributors
      .filter(contrib => contrib && (contrib.name || contrib.email || contrib.orcid))
      .map(contrib => ({
        id: contrib.id || _uuid(),
        siteId: contrib.siteId || '',
        name: contrib.name || 'Unnamed contributor',
        email: contrib.email || '',
        orcid: _normalizeORCID(contrib.orcid || '') || '',
        affiliation: contrib.affiliation || '',
        isPrimary: Boolean(contrib.id === authorship.primaryContributorId || contrib.isPrimary),
      }));

    if (!proto.notebook) proto.notebook = _defaultNotebook(proto.title);
    if (!proto.notebook.paperDraft) proto.notebook.paperDraft = { journal: 'Nature Biotechnology', runningTitle: '', authors: '' };
    if (!proto.notebook.paperDraft.authors) {
      const names = authorship.contributors.map(contrib => contrib.name).filter(Boolean);
      proto.notebook.paperDraft.authors = [...new Set(names)].join(', ');
    }

    return authorship;
  }

  function _collectBioScriptSources(proto) {
    const sources = [];
    const activeSource = _captureActiveBioScriptSource();
    if (activeSource.trim()) sources.push(activeSource);
    const notebook = _ensureProtocolNotebook(proto);
    for (const cell of notebook.cells || []) {
      if ((cell.type === 'bioscript' || cell.type === 'simulation') && String(cell.source || '').trim()) {
        sources.push(cell.source);
      }
    }
    return [...new Set(sources.filter(Boolean))];
  }

  function _extractCircuitComponents(source) {
    const components = new Set();
    const add = label => {
      const normalized = String(label || '').trim().replace(/\s+/g, ' ');
      if (normalized) components.add(normalized);
    };

    String(source || '').split(/\r?\n/).forEach(line => {
      const declared = line.match(/^\s*let\s+([A-Za-z_][\w]*)\s*:\s*([A-Za-z_][\w]*)\s*=\s*([A-Za-z0-9_]+)/);
      if (declared) add(`${declared[2]} ${declared[1]} = ${declared[3]}`);

      const assigned = line.match(/^\s*(promoter|rbs|cds|gene|protein|terminator|operator|marker|origin|backbone)\s*:\s*([A-Za-z0-9_.:-]+)/i);
      if (assigned) add(`${assigned[1].toUpperCase()}: ${assigned[2]}`);

      const arrow = line.includes('->') ? line.split('->').map(part => part.trim()).filter(Boolean) : [];
      if (arrow.length > 1) arrow.forEach((token, index) => add(`TU${index + 1}: ${token}`));

      const circuitName = line.match(/^\s*(circuit|module)\s+([A-Za-z_][\w]*)/i);
      if (circuitName) add(`${circuitName[1]} ${circuitName[2]}`);
    });

    return [...components];
  }

  function refreshCircuitComponentIndex(proto) {
    const authorship = _ensureAuthorshipModel(proto);
    const extracted = _collectBioScriptSources(proto).flatMap(_extractCircuitComponents);
    authorship.componentIndex = [...new Set([...(authorship.componentIndex || []), ...extracted])].sort((a, b) => a.localeCompare(b));
    return authorship.componentIndex;
  }

  function _derivePaperAuthors(proto) {
    const contributors = proto?.authorship?.contributors || [];
    const names = contributors.map(contrib => contrib.name).filter(Boolean);
    if (names.length > 0) return [...new Set(names)].join(', ');
    return proto?.author?.name || '';
  }

  function _citationCreators(proto) {
    const authorship = _ensureAuthorshipModel(proto);
    return authorship.contributors.map(contrib => ({
      name: contrib.name,
      nameIdentifiers: contrib.orcid ? [{ nameIdentifier: _orcidUrl(contrib.orcid), nameIdentifierScheme: 'ORCID', schemeUri: 'https://orcid.org' }] : [],
      affiliation: contrib.affiliation ? [contrib.affiliation] : [],
    }));
  }

  async function registerVersionDOI(proto) {
    const authorship = _ensureAuthorshipModel(proto);
    if (!authorship.doi.prefix) {
      throw new Error('Configura un prefijo DOI antes de registrar una versión.');
    }

    const suffixBase = `${_safeFilename(proto.metadata.project_code || proto.title).toLowerCase()}.${proto.id.slice(0, 8)}`;
    const conceptDoi = authorship.doi.conceptDoi || `${authorship.doi.prefix}/${suffixBase}`;
    const versionDoi = `${conceptDoi}.v${proto.version.replace(/\./g, '-')}`;
    const contentHash = await _hashProtocolContent(proto);
    const existing = authorship.doi.versionRecords.find(record => record.version === proto.version);

    const datacite = {
      identifiers: [{ identifier: versionDoi, identifierType: 'DOI' }],
      creators: _citationCreators(proto),
      titles: [{ title: proto.title }],
      publisher: authorship.doi.repository || 'SynBio Studio Local Registry',
      publicationYear: new Date().getFullYear(),
      types: { resourceTypeGeneral: 'Dataset', resourceType: 'Synthetic biology design version' },
      version: proto.version,
      subjects: [...(proto.metadata.tags || []).map(tag => ({ subject: tag })), { subject: 'Synthetic Biology' }],
      descriptions: [{ description: `Version ${proto.version} of ${proto.title} with CRediT authorship metadata and protocol-linked notebook evidence.`, descriptionType: 'Abstract' }],
      relatedIdentifiers: [{ relatedIdentifier: conceptDoi, relatedIdentifierType: 'DOI', relationType: 'IsVersionOf' }],
    };

    const record = {
      id: existing?.id || _uuid(),
      version: proto.version,
      doi: versionDoi,
      conceptDoi,
      status: existing?.status || 'reserved',
      repository: authorship.doi.repository || 'SynBio Studio Local Registry',
      landingPage: authorship.doi.landingPage || '',
      created_at: existing?.created_at || _now(),
      contentHash,
      datacite,
    };

    authorship.doi.conceptDoi = conceptDoi;
    authorship.doi.versionRecords = [
      ...authorship.doi.versionRecords.filter(item => item.version !== proto.version),
      record,
    ].sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));

    proto.history.push({
      version: proto.version,
      timestamp: _now(),
      author: _localUser().name,
      siteId: _localUser().siteId,
      action: 'doi-registered',
      description: `Version DOI registered for v${proto.version}: ${versionDoi}`,
      contentHash,
    });

    await saveProtocol(proto);
    return record;
  }

  function exportDataCiteJSON(proto, version = proto.version) {
    const authorship = _ensureAuthorshipModel(proto);
    const record = authorship.doi.versionRecords.find(item => item.version === version);
    if (!record) throw new Error(`No existe un registro DOI para la versión ${version}.`);
    _downloadBlob(JSON.stringify(record.datacite, null, 2), `${_safeFilename(proto.title)}_v${version}_datacite.json`, 'application/json');
    return record;
  }

  async function saveProtocol(proto) {
    proto.metadata.updated_at = _now();
    if (_hasExperimentalDb()) {
      await _sqliteSaveProtocol(proto);
    } else {
      await _dbPut('protocols', proto);
    }
    const idx = _protocols.findIndex(p => p.id === proto.id);
    if (idx >= 0) _protocols[idx] = proto;
    else _protocols.push(proto);
    _renderProtocolList();
    _log(`Protocol saved: "${proto.title}" v${proto.version}`);
    return proto;
  }

  async function loadAllProtocols() {
    _protocols = _hasExperimentalDb()
      ? await _migrateLegacyProtocolsIfNeeded()
      : await _dbGetAll('protocols');
    _protocols.sort((a, b) => (b.metadata?.updated_at || '').localeCompare(a.metadata?.updated_at || ''));
    return _protocols;
  }

  async function deleteProtocol(id) {
    if (_hasExperimentalDb()) {
      await _sqliteDeleteProtocol(id);
    } else {
      await _dbDelete('protocols', id);
    }
    _protocols = _protocols.filter(p => p.id !== id);
    if (_activeProtocol?.id === id) _activeProtocol = null;
    _renderProtocolList();
    _log(`Protocol deleted: ${id}`);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — VERSION CONTROL & DIFF ENGINE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Immutable append-only history log per protocol.
  // Semantic versioning: patch for minor edits, minor for section adds,
  // major for approval-cycle events.
  //
  // Diff engine: character-level diff (Myers algorithm — O(ND)) for
  // showing what changed between versions.
  // ═══════════════════════════════════════════════════════════════════════════

  function bumpVersion(proto, action) {
    const parts = proto.version.split('.').map(Number);
    if (action === 'approved' || action === 'major')  { parts[0]++; parts[1] = 0; parts[2] = 0; }
    else if (action === 'section-added' || action === 'minor') { parts[1]++; parts[2] = 0; }
    else { parts[2]++; }
    proto.version = parts.join('.');
    return proto.version;
  }

  function addHistoryEntry(proto, action, description) {
    const user = _localUser();
    const entry = {
      version: proto.version,
      timestamp: _now(),
      author: user.name,
      siteId: user.siteId,
      action,
      description,
      contentHash: _hashProtocolContentSnapshot(proto),
    };
    proto.history.push(entry);
    return entry;
  }

  /**
   * Myers diff algorithm — O(ND) shortest edit script.
   * Returns array of { type: 'equal'|'insert'|'delete', value: string }
   */
  function diffTexts(oldText, newText) {
    if (oldText === newText) return [{ type: 'equal', value: oldText }];
    if (!oldText) return [{ type: 'insert', value: newText }];
    if (!newText) return [{ type: 'delete', value: oldText }];

    const oldLines = oldText.split('\n');
    const newLines = newText.split('\n');
    const result = [];

    // Simple LCS-based line diff for readability
    const lcs = _lcsMatrix(oldLines, newLines);
    let i = oldLines.length, j = newLines.length;
    const stack = [];

    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
        stack.push({ type: 'equal', value: oldLines[i - 1] });
        i--; j--;
      } else if (j > 0 && (i === 0 || lcs[i][j - 1] >= lcs[i - 1][j])) {
        stack.push({ type: 'insert', value: newLines[j - 1] });
        j--;
      } else {
        stack.push({ type: 'delete', value: oldLines[i - 1] });
        i--;
      }
    }

    stack.reverse();
    return stack;
  }

  function _lcsMatrix(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1] + 1
          : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
    return dp;
  }

  /**
   * Render a diff as HTML for display.
   */
  function renderDiffHTML(diffs) {
    return diffs.map(d => {
      const escaped = _escapeHTML(d.value);
      switch (d.type) {
        case 'insert': return `<div class="lnb-diff-insert">+ ${escaped}</div>`;
        case 'delete': return `<div class="lnb-diff-delete">- ${escaped}</div>`;
        default:       return `<div class="lnb-diff-equal">  ${escaped}</div>`;
      }
    }).join('');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — TASK MANAGEMENT (Kanban-style)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Tasks bound to protocols, assignable to collaborators.
  // Four-column Kanban: Pending | In Progress | Completed | Blocked
  // Each task references a protocol section and can trigger notifications.
  // ═══════════════════════════════════════════════════════════════════════════

  function createTask(protocolId, title, opts = {}) {
    const user = _localUser();
    const task = {
      id: _uuid(),
      protocolId,
      title,
      description: opts.description || '',
      assignee: opts.assignee || null,
      reporter: { siteId: user.siteId, name: user.name },
      status: 'pending',
      priority: opts.priority || 'medium',
      due_date: opts.due_date || null,
      section_ref: opts.section_ref || null,
      experiment_link: opts.experiment_link || null,
      created_at: _now(),
      completed_at: null,
      comments: [],
    };

    if (_activeProtocol && _activeProtocol.id === protocolId) {
      _activeProtocol.tasks.push(task);
    }

    // Notification to assignee
    if (task.assignee) {
      _createNotification({
        type: 'task-assigned',
        title: 'Nueva tarea asignada',
        message: `"${title}" asignada por ${user.name}`,
        severity: task.priority,
        related_experiment: protocolId,
        source_user: user.name,
      });
    }

    _log(`Task created: "${title}" [${task.priority}]`);
    return task;
  }

  function updateTaskStatus(taskId, newStatus) {
    const task = _findTask(taskId);
    if (!task) return null;
    const oldStatus = task.status;
    task.status = newStatus;

    if (newStatus === 'completed') {
      task.completed_at = _now();
      _createNotification({
        type: 'task-completed',
        title: 'Tarea completada',
        message: `"${task.title}" completada por ${_localUser().name}`,
        severity: 'low',
        related_experiment: task.protocolId,
        source_user: _localUser().name,
      });
    }

    _log(`Task "${task.title}": ${oldStatus} → ${newStatus}`);
    _renderKanban();
    return task;
  }

  function addTaskComment(taskId, text) {
    const task = _findTask(taskId);
    if (!task) return null;
    const user = _localUser();
    const comment = { id: _uuid(), author: user.name, color: user.color, text, timestamp: _now() };
    task.comments.push(comment);
    _createNotification({
      type: 'comment-added',
      title: 'Nuevo comentario',
      message: `${user.name} comentó en "${task.title}"`,
      severity: 'low',
      related_experiment: task.protocolId,
      source_user: user.name,
    });
    return comment;
  }

  function _findTask(taskId) {
    if (!_activeProtocol) return null;
    return _activeProtocol.tasks.find(t => t.id === taskId);
  }

  function getTasksByStatus(status) {
    if (!_activeProtocol) return [];
    return _activeProtocol.tasks.filter(t => t.status === status);
  }

  function getOverdueTasks() {
    if (!_activeProtocol) return [];
    const now = Date.now();
    return _activeProtocol.tasks.filter(t =>
      t.status !== 'completed' && t.due_date && new Date(t.due_date).getTime() < now
    );
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — NOTIFICATION SYSTEM
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Event-driven notifications for experiment lifecycle events:
  // - Experiment complete / failed (from Gillespie simulator, plate reader, etc.)
  // - Task assigned / completed
  // - Signature requested / added
  // - Protocol status changes
  // - Deadline approaching
  //
  // Notifications are persistent (IndexedDB) and shown as toasts + badge.
  // ═══════════════════════════════════════════════════════════════════════════

  function _createNotification(opts) {
    const notif = {
      id: _uuid(),
      type: opts.type || 'protocol-updated',
      title: opts.title || 'Notificación',
      message: opts.message || '',
      severity: opts.severity || 'low',
      timestamp: _now(),
      read: false,
      actionUrl: null,
      related_experiment: opts.related_experiment || null,
      source_user: opts.source_user || null,
    };

    _notifications.unshift(notif);
    if (_notifications.length > 200) _notifications.pop();
    _dbPut('notifications', notif).catch(() => {});
    _renderNotificationBadge();
    _renderNotificationList();
    _showNotificationToast(notif);
    return notif;
  }

  function markNotificationRead(id) {
    const notif = _notifications.find(n => n.id === id);
    if (notif) {
      notif.read = true;
      _dbPut('notifications', notif).catch(() => {});
      _renderNotificationBadge();
      _renderNotificationList();
    }
  }

  function markAllRead() {
    _notifications.forEach(n => { n.read = true; _dbPut('notifications', n).catch(() => {}); });
    _renderNotificationBadge();
    _renderNotificationList();
  }

  function getUnreadCount() {
    return _notifications.filter(n => !n.read).length;
  }

  /**
   * External event hook: experiment engines can call this to push notifications.
   *
   * Example:
   *   window.LabNotebookEngine.notifyExperimentEvent({
   *     type: 'experiment-complete',
   *     title: 'Simulación completada',
   *     message: 'Gillespie simulation finished after 5000 iterations',
   *     protocolId: '...',
   *   });
   */
  function notifyExperimentEvent(event) {
    return _createNotification({
      type: event.type || 'experiment-complete',
      title: event.title || 'Evento de experimento',
      message: event.message || '',
      severity: event.severity || 'medium',
      related_experiment: event.protocolId || null,
      source_user: event.source || 'System',
    });
  }

  function _showNotificationToast(notif) {
    const icon = NOTIF_ICONS[notif.type] || '🔔';
    const toast = document.createElement('div');
    toast.className = 'lnb-toast';
    toast.innerHTML = `
      <div class="lnb-toast-icon">${icon}</div>
      <div class="lnb-toast-body">
        <div class="lnb-toast-title">${_escapeHTML(notif.title)}</div>
        <div class="lnb-toast-msg">${_escapeHTML(notif.message)}</div>
      </div>
    `;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('lnb-toast-show'));
    setTimeout(() => { toast.classList.remove('lnb-toast-show'); setTimeout(() => toast.remove(), 500); }, 5000);
  }

  // Deadline checker — runs every 60 s
  setInterval(() => {
    if (!_activeProtocol) return;
    const overdue = getOverdueTasks();
    overdue.forEach(t => {
      // Only notify once per task (check last notification)
      const alreadyNotified = _notifications.some(n =>
        n.type === 'deadline-approaching' && n.message.includes(t.id));
      if (!alreadyNotified) {
        _createNotification({
          type: 'deadline-approaching',
          title: 'Fecha límite superada',
          message: `Tarea "${t.title}" venció el ${new Date(t.due_date).toLocaleDateString()} [${t.id.substring(0, 8)}]`,
          severity: 'high',
          related_experiment: t.protocolId,
        });
      }
    });
  }, 60000);


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — ELECTRONIC SIGNATURE ENGINE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // FDA 21 CFR Part 11 / EU Annex 11 compliance model:
  //
  //   1. Identity:     siteId + user name (non-repudiation)
  //   2. Content hash: SHA-256 over protocol JSON at sign time (integrity)
  //   3. Timestamp:    ISO 8601 UTC (auditability)
  //   4. Meaning:      free-text purpose of signing (intent)
  //   5. Role:         author/reviewer/approver/witness (authority)
  //   6. Immutability: signatures are append-only, never modified
  //   7. Revocation:   possible with mandatory reason + audit entry
  //
  // The hash covers: protocol title + version + all section contents +
  // metadata + all previous signatures. This forms a Merkle-like chain —
  // any retroactive modification of the protocol invalidates all
  // subsequent signatures.
  //
  // Note: In production, this would use X.509 certificates or OIDC
  // tokens. Here we provide the cryptographic foundation and audit
  // trail; certificate management is delegated to the deployment.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Compute SHA-256 hash of protocol content.
   * Uses Web Crypto API (SubtleCrypto).
   *
   * Hash input = concatenation of:
   *   protocol.title | protocol.version | each section.content |
   *   metadata JSON | previous signatures (hash chain)
   */
  async function _hashProtocolContent(proto) {
    const parts = [
      proto.title,
      proto.version,
      ...proto.sections.map(s => `${s.id}:${s.content}`),
      JSON.stringify(proto.metadata),
      ...proto.signatures.map(s => s.hash_sha256 || ''),
    ];
    const text = parts.join('|');
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function _hashProtocolContentSnapshot(proto) {
    const sections = Array.isArray(proto.sections) ? proto.sections : [];
    const signatures = Array.isArray(proto.signatures) ? proto.signatures : [];
    const parts = [
      proto.title || '',
      proto.version || '',
      ...sections.map(s => `${s.id || ''}:${s.content || ''}`),
      JSON.stringify(proto.metadata || {}),
      ...signatures.map(s => s.hash_sha256 || ''),
    ];
    const text = parts.join('|');
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
  }

  /**
   * Sign a protocol electronically.
   *
   * @param {Object} proto — the protocol document
   * @param {string} role — 'author'|'reviewer'|'approver'|'witness'
   * @param {string} meaning — purpose of the signature (free text)
   * @param {string} passphrase — user passphrase for non-repudiation
   * @returns {Object} signature record
   */
  async function signProtocol(proto, role, meaning, passphrase) {
    if (!SIG_ROLES.includes(role)) throw new Error(`Invalid role: ${role}`);
    if (!meaning || meaning.trim().length === 0) throw new Error('Signature meaning is required (21 CFR Part 11 §11.50)');
    if (!passphrase || passphrase.length < 6) throw new Error('Passphrase must be at least 6 characters');

    const user = _localUser();

    // §5b — Executable compliance: segregation of duties
    _assertSegregationOfDuties(proto, role, user);

    // Verify passphrase by hashing it with siteId (non-repudiation binding)
    const passphraseHash = await _sha256(`${user.siteId}:${passphrase}`);

    // Compute hash of protocol content at this point in time
    const contentHash = await _hashProtocolContent(proto);

    // Build signature chain hash (links this sig to all previous)
    const prevSigHash = proto.signatures.length > 0
      ? proto.signatures[proto.signatures.length - 1].hash_sha256
      : '0'.repeat(64);
    const chainInput = `${contentHash}|${prevSigHash}|${user.siteId}|${role}|${meaning}`;
    const sigHash = await _sha256(chainInput);

    const signature = {
      id: _uuid(),
      signer: { siteId: user.siteId, name: user.name, passphraseHash },
      role,
      timestamp: _now(),
      hash_sha256: sigHash,
      content_hash: contentHash,
      chain_prev: prevSigHash,
      protocol_version: proto.version,
      meaning: meaning.trim(),
      status: 'valid',
      revocation_reason: null,
    };

    proto.signatures.push(signature);
    await _dbPut('signatures', signature);

    addHistoryEntry(proto, 'signed', `${role} signature by ${user.name}: "${meaning}"`);
    await saveProtocol(proto);

    _createNotification({
      type: 'signature-added',
      title: 'Firma electrónica añadida',
      message: `${user.name} firmó como ${role}: "${meaning}"`,
      severity: 'medium',
      related_experiment: proto.id,
      source_user: user.name,
    });

    // If role = 'approver' and protocol is in 'review', auto-transition to 'approved'
    if (role === 'approver' && proto.status === 'review') {
      proto.status = 'approved';
      bumpVersion(proto, 'approved');
      addHistoryEntry(proto, 'approved', `Protocol approved by ${user.name}`);
      await saveProtocol(proto);
      _createNotification({
        type: 'protocol-approved',
        title: 'Protocolo aprobado',
        message: `"${proto.title}" v${proto.version} aprobado por ${user.name}`,
        severity: 'high',
        related_experiment: proto.id,
        source_user: user.name,
      });
    }

    _renderSignatureList();
    _renderCompliancePanel?.();
    _log(`Protocol signed by ${user.name} as ${role}`);
    return signature;
  }

  /**
   * Verify the integrity of a signature against the current protocol.
   */
  async function verifySignature(proto, signatureId) {
    const sig = proto.signatures.find(s => s.id === signatureId);
    if (!sig) return { valid: false, reason: 'Signature not found' };
    if (sig.status === 'revoked') return { valid: false, reason: `Revoked: ${sig.revocation_reason}` };

    // Re-compute the chain hash
    const contentHash = await _hashProtocolContent({
      ...proto,
      signatures: proto.signatures.slice(0, proto.signatures.indexOf(sig)),
    });

    const prevSigHash = proto.signatures.indexOf(sig) > 0
      ? proto.signatures[proto.signatures.indexOf(sig) - 1].hash_sha256
      : '0'.repeat(64);
    const chainInput = `${contentHash}|${prevSigHash}|${sig.signer.siteId}|${sig.role}|${sig.meaning}`;
    const expectedHash = await _sha256(chainInput);

    if (expectedHash !== sig.hash_sha256) {
      return { valid: false, reason: 'Content modified after signature — hash mismatch' };
    }
    return { valid: true, reason: 'Signature integrity verified' };
  }

  /**
   * Revoke a signature (with mandatory reason).
   */
  async function revokeSignature(proto, signatureId, reason) {
    if (!reason || reason.trim().length === 0) throw new Error('Revocation reason is required');
    const sig = proto.signatures.find(s => s.id === signatureId);
    if (!sig) throw new Error('Signature not found');
    sig.status = 'revoked';
    sig.revocation_reason = reason.trim();
    addHistoryEntry(proto, 'signature-revoked', `Signature revoked by ${_localUser().name}: "${reason}"`);
    await saveProtocol(proto);
    _renderSignatureList();
    return sig;
  }

  async function _sha256(text) {
    const data = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5b — EXECUTABLE COMPLIANCE  (21 CFR Part 11 §11.10 / EU Annex 11 §9, §10)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Real enforcement on top of the signature model:
  //
  //   • Approved / archived protocols are LOCKED. Section content, metadata,
  //     section add/remove and direct status changes are rejected at the API
  //     layer (not just hidden in the UI).
  //   • Re-opening a locked protocol REQUIRES an explicit Change Request with
  //     a documented reason (≥ 20 chars), scope and requester role. The CR
  //     bumps a minor version, returns status to 'draft' and freezes a
  //     pre-change content hash for evidence.
  //   • Self-approval is forbidden: an 'approver' signature cannot share the
  //     siteId of the protocol author nor of any prior reviewer/approver of
  //     the same protocol version (segregation of duties — Annex 11 §2).
  //   • Validation evidence (IQ / OQ / PQ / SOP / Training / Risk assessment)
  //     is registered with file SHA-256 hash, document type, signer identity
  //     and immutable timestamp.
  //
  // All compliance events are appended to history with reason text so the
  // audit trail is complete and human-readable.
  // ═══════════════════════════════════════════════════════════════════════════

  const VALIDATION_TYPES   = ['IQ', 'OQ', 'PQ', 'SOP', 'Training', 'Risk-Assessment', 'Calibration', 'Other'];
  const MIN_CHANGE_REASON  = 20;   // characters
  const CHANGE_SCOPES      = ['minor-edit', 'corrective-action', 'deviation', 'amendment', 'major-revision'];

  function _ensureCompliance(proto) {
    if (!proto.compliance) {
      proto.compliance = {
        changeRequests:     [],     // { id, reason, scope, role, requestedBy, requestedAt, baseVersion, baseHash, status, closedAt, resolution }
        validationEvidence: [],     // { id, type, title, description, fileName, fileSize, fileHash, signer, timestamp, version }
        lockSnapshots:      [],     // { version, lockedAt, lockedBy, reason, contentHash }
      };
    }
    return proto.compliance;
  }

  /**
   * A protocol is locked when its lifecycle says so OR when a valid approver
   * signature exists for the current version.
   */
  function isProtocolLocked(proto) {
    if (!proto) return false;
    if (proto.status === 'approved' || proto.status === 'archived') return true;
    return (proto.signatures || []).some(s =>
      s.role === 'approver' && s.status === 'valid' && s.protocol_version === proto.version
    );
  }

  function _getOpenChangeRequest(proto) {
    const c = _ensureCompliance(proto);
    return c.changeRequests.find(cr => cr.status === 'open') || null;
  }

  /**
   * Throw if the protocol is locked and there is no open Change Request that
   * authorises the edit. Use this guard at every mutation entry point.
   */
  function _assertWritable(proto, action = 'edit') {
    if (!proto) return;
    if (!isProtocolLocked(proto)) return;
    const cr = _getOpenChangeRequest(proto);
    if (!cr) {
      const err = new Error(
        `Protocolo bloqueado (v${proto.version}, estado "${proto.status}"). ` +
        `Abre una Solicitud de Cambio con motivo documentado antes de ${action}. ` +
        `(21 CFR Part 11 §11.10(e) / EU Annex 11 §9)`
      );
      err.code = 'PROTOCOL_LOCKED';
      throw err;
    }
  }

  /**
   * Open a Change Request: documents the reason, freezes the pre-change
   * content hash, returns the protocol to 'draft' and bumps a minor version
   * so post-approval edits live on a new version line.
   */
  async function openChangeRequest(proto, opts = {}) {
    if (!proto) throw new Error('Protocolo no proporcionado');
    const compliance = _ensureCompliance(proto);
    if (_getOpenChangeRequest(proto)) {
      throw new Error('Ya existe una Solicitud de Cambio abierta. Ciérrala antes de abrir otra.');
    }
    if (!isProtocolLocked(proto)) {
      throw new Error('El protocolo no está bloqueado: no es necesaria una Solicitud de Cambio.');
    }
    const reason = (opts.reason || '').trim();
    if (reason.length < MIN_CHANGE_REASON) {
      throw new Error(`El motivo del cambio es obligatorio (mínimo ${MIN_CHANGE_REASON} caracteres). 21 CFR Part 11 §11.10(k).`);
    }
    const scope = CHANGE_SCOPES.includes(opts.scope) ? opts.scope : 'minor-edit';
    const role  = ['author', 'reviewer', 'approver'].includes(opts.role) ? opts.role : 'author';

    const user = _localUser();
    const baseHash = await _hashProtocolContent(proto);

    // Snapshot the locked state before unlocking
    compliance.lockSnapshots.push({
      version:     proto.version,
      lockedAt:    _now(),
      lockedBy:    user.name,
      reason:      'Pre-change snapshot',
      contentHash: baseHash,
    });

    const cr = {
      id:          _uuid(),
      reason,
      scope,
      role,
      requestedBy: { siteId: user.siteId, name: user.name },
      requestedAt: _now(),
      baseVersion: proto.version,
      baseHash,
      status:      'open',
      closedAt:    null,
      resolution:  null,
    };
    compliance.changeRequests.push(cr);

    // Unlock by transitioning back to draft and bumping minor version
    proto.status = 'draft';
    bumpVersion(proto, 'minor');
    addHistoryEntry(proto, 'change-request-opened',
      `CR ${cr.id.slice(0, 8)} · ${scope} por ${user.name} (${role}): "${reason}"`);

    await saveProtocol(proto);
    _renderCompliancePanel?.();
    _renderHistory?.();
    _log(`Change Request opened on "${proto.title}" (base v${cr.baseVersion} → v${proto.version})`);
    return cr;
  }

  async function closeChangeRequest(proto, opts = {}) {
    const cr = _getOpenChangeRequest(proto);
    if (!cr) throw new Error('No hay ninguna Solicitud de Cambio abierta.');
    const resolution = (opts.resolution || '').trim();
    if (resolution.length < 5) throw new Error('Indica una resolución para cerrar la Solicitud de Cambio.');
    cr.status     = 'closed';
    cr.closedAt   = _now();
    cr.resolution = resolution;
    addHistoryEntry(proto, 'change-request-closed', `CR ${cr.id.slice(0, 8)} cerrada: "${resolution}"`);
    await saveProtocol(proto);
    _renderCompliancePanel?.();
    _renderHistory?.();
    return cr;
  }

  /**
   * Hash an arbitrary file (ArrayBuffer) with SHA-256.
   */
  async function _hashFile(file) {
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Register a piece of validation evidence (IQ/OQ/PQ/SOP/Training/Risk).
   * The file content is hashed locally (it is NOT uploaded anywhere).
   */
  async function addValidationEvidence(proto, opts = {}) {
    if (!proto) throw new Error('Protocolo no proporcionado');
    const compliance = _ensureCompliance(proto);

    const type = VALIDATION_TYPES.includes(opts.type) ? opts.type : 'Other';
    const title = (opts.title || '').trim();
    if (!title) throw new Error('El título de la evidencia es obligatorio.');
    const description = (opts.description || '').trim();
    if (!description) throw new Error('La descripción de la evidencia es obligatoria.');

    let fileName = null, fileSize = 0, fileHash = null;
    if (opts.file) {
      fileName = opts.file.name;
      fileSize = opts.file.size;
      fileHash = await _hashFile(opts.file);
    }

    const user = _localUser();
    const evidence = {
      id:          _uuid(),
      type, title, description,
      fileName, fileSize, fileHash,
      signer:      { siteId: user.siteId, name: user.name },
      timestamp:   _now(),
      version:     proto.version,
    };
    compliance.validationEvidence.push(evidence);
    addHistoryEntry(proto, 'validation-evidence', `${type} · "${title}" registrada por ${user.name}${fileHash ? ` (sha256:${fileHash.slice(0, 12)}…)` : ''}`);
    await saveProtocol(proto);
    _renderCompliancePanel?.();
    _renderHistory?.();
    return evidence;
  }

  async function removeValidationEvidence(proto, evidenceId, reason) {
    const compliance = _ensureCompliance(proto);
    const ev = compliance.validationEvidence.find(e => e.id === evidenceId);
    if (!ev) throw new Error('Evidencia no encontrada.');
    const why = (reason || '').trim();
    if (why.length < MIN_CHANGE_REASON) {
      throw new Error(`Indica un motivo (mín. ${MIN_CHANGE_REASON} caracteres) para retirar la evidencia.`);
    }
    compliance.validationEvidence = compliance.validationEvidence.filter(e => e.id !== evidenceId);
    addHistoryEntry(proto, 'validation-evidence-removed',
      `${ev.type} · "${ev.title}" retirada por ${_localUser().name}: "${why}"`);
    await saveProtocol(proto);
    _renderCompliancePanel?.();
    _renderHistory?.();
  }

  /**
   * Segregation of duties (Annex 11 §2): an approver cannot be the author,
   * cannot have already signed as author/reviewer/approver in this version,
   * and a reviewer cannot be the author either.
   */
  function _assertSegregationOfDuties(proto, role, user) {
    if (!proto || !user) return;
    const authorSiteId = proto.author?.siteId;

    if ((role === 'approver' || role === 'reviewer') && authorSiteId && authorSiteId === user.siteId) {
      throw new Error(
        `No puedes firmar como ${role}: eres el autor original del protocolo. ` +
        `Segregación de funciones (EU Annex 11 §2).`
      );
    }
    if (role === 'approver') {
      const sameVersionSigs = (proto.signatures || []).filter(s =>
        s.protocol_version === proto.version && s.status === 'valid'
      );
      const alreadySigned = sameVersionSigs.find(s => s.signer?.siteId === user.siteId);
      if (alreadySigned) {
        throw new Error(
          `No puedes aprobar: ya firmaste esta versión como "${alreadySigned.role}". ` +
          `Segregación de funciones (EU Annex 11 §2).`
        );
      }
      // Require at least one prior reviewer signature (cannot self-approve own draft chain)
      const hasReviewer = sameVersionSigs.some(s => s.role === 'reviewer' && s.signer?.siteId !== user.siteId);
      if (!hasReviewer) {
        throw new Error(
          `Esta versión no tiene firma de revisor independiente. ` +
          `Un revisor distinto al aprobador debe firmar primero (Annex 11 §2 / 21 CFR §11.10(g)).`
        );
      }
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — TEMPLATE LIBRARY
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Pre-built protocol templates for common synthetic biology workflows.
  // Each template provides pre-filled sections with standard content.
  // ═══════════════════════════════════════════════════════════════════════════

  const BUILT_IN_TEMPLATES = [
    {
      id: 'tpl-pcr',
      name: 'PCR Amplification',
      icon: '🔬',
      description: 'Standard PCR protocol with gradient optimization',
      category: 'Molecular Biology',
      sections: {
        objective: 'Amplify target DNA region using polymerase chain reaction (PCR).',
        materials: '- Template DNA (10-100 ng/µL)\n- Forward primer (10 µM)\n- Reverse primer (10 µM)\n- 2× PCR Master Mix (Phusion/Q5/Taq)\n- Nuclease-free water\n- PCR tubes (0.2 mL)\n- Thermocycler',
        procedure: '1. Prepare reaction mix on ice:\n   - Template DNA: 1 µL\n   - Forward primer: 2.5 µL\n   - Reverse primer: 2.5 µL\n   - 2× Master Mix: 25 µL\n   - H₂O: 19 µL\n   - Total: 50 µL\n\n2. Thermocycler program:\n   - Initial denaturation: 98°C, 30s\n   - 30 cycles:\n     • Denaturation: 98°C, 10s\n     • Annealing: Tm-5°C, 30s\n     • Extension: 72°C, 30s/kb\n   - Final extension: 72°C, 5 min\n   - Hold: 4°C\n\n3. Run 5 µL on 1% agarose gel to verify amplification.\n4. Purify product using spin column or gel extraction.',
        safety: 'BSL-1. UV transilluminator requires eye protection. EtBr is mutagenic — use GelRed alternative if possible.',
        observations: '',
        results: '',
        analysis: '',
        references: '- Sambrook & Russell, Molecular Cloning (4th ed.), 2012\n- NEB PCR protocols: https://www.neb.com/protocols/pcr',
      },
    },
    {
      id: 'tpl-gibson',
      name: 'Gibson Assembly',
      icon: '🧬',
      description: 'Isothermal assembly of multiple DNA fragments',
      category: 'Cloning',
      sections: {
        objective: 'Assemble multiple overlapping DNA fragments using Gibson isothermal assembly.',
        materials: '- Linearized vector backbone\n- Insert fragment(s) with 20-40 bp overlaps\n- 2× Gibson Assembly Master Mix (NEB E2611)\n- Competent E. coli (DH5α / TOP10)\n- SOC medium\n- LB + antibiotic plates\n- Ice bucket\n- Thermocycler or water bath (50°C)',
        procedure: '1. Design primers with 20-40 bp overlaps between adjacent fragments.\n2. Amplify and gel-purify all fragments.\n3. Calculate equimolar amounts:\n   - 2-3 fragment assembly: 50-100 ng vector, 3× molar excess of inserts\n   - 4-6 fragment assembly: 50-100 ng vector, 2× molar excess of inserts\n4. Assembly reaction:\n   - DNA fragments: X µL (total 5 µL)\n   - 2× Gibson Master Mix: 5 µL\n   - Total: 10 µL\n5. Incubate at 50°C for 60 min (15 min for 2-fragment).\n6. Transform 2 µL into 50 µL chemically competent cells.\n7. Plate on selective media. Incubate 37°C overnight.',
        safety: 'BSL-1. Standard molecular biology precautions.',
        observations: '',
        results: '',
        analysis: '',
        references: '- Gibson et al., Nature Methods 6:343-345, 2009\n- NEB Gibson Assembly: https://www.neb.com/products/e2611',
      },
    },
    {
      id: 'tpl-transformation',
      name: 'Bacterial Transformation',
      icon: '🦠',
      description: 'Chemical transformation of competent E. coli',
      category: 'Microbiology',
      sections: {
        objective: 'Transform plasmid DNA into chemically competent E. coli cells.',
        materials: '- Chemically competent E. coli (DH5α/BL21/TOP10)\n- Plasmid DNA (1-100 ng)\n- SOC medium (pre-warmed to 37°C)\n- LB + antibiotic agar plates\n- Ice bucket\n- 42°C water bath or heat block\n- 37°C incubator/shaker',
        procedure: '1. Thaw competent cells on ice (5 min).\n2. Add 1-5 µL plasmid DNA (1-100 ng). Mix gently by flicking.\n3. Incubate on ice for 30 min.\n4. Heat shock at 42°C for 30 seconds (EXACTLY).\n5. Return to ice for 2 min.\n6. Add 950 µL pre-warmed SOC medium.\n7. Recover at 37°C, 250 rpm for 1 hour.\n8. Plate 100 µL on selective agar plates.\n9. Centrifuge remaining, resuspend in 100 µL, plate.\n10. Incubate 37°C overnight (12-16 hours).',
        safety: 'BSL-1. Autoclave all bacterial waste. Wear gloves.',
        observations: '',
        results: '',
        analysis: 'Calculate transformation efficiency: CFU/µg DNA = (colonies × dilution factor × 1000 ng/µg) / (ng DNA plated)',
        references: '- Hanahan, J Mol Biol 166:557-580, 1983\n- Inoue et al., Gene 96:23-28, 1990',
      },
    },
    {
      id: 'tpl-crispr',
      name: 'CRISPR-Cas9 Gene Editing',
      icon: '✂️',
      description: 'Guide RNA design, RNP delivery, and screening',
      category: 'Gene Editing',
      sections: {
        objective: 'Knock out / edit target gene using CRISPR-Cas9 ribonucleoprotein (RNP) complex.',
        materials: '- Cas9 protein (Alt-R, IDT)\n- Guide RNA (crRNA + tracrRNA, or sgRNA)\n- Electroporation cuvettes\n- Target cells (culture at ~70% confluency)\n- T7E1 or Surveyor nuclease\n- Genomic DNA extraction kit\n- PCR primers flanking cut site\n- Agarose gel supplies',
        procedure: '1. sgRNA Design:\n   - Use CRISPOR or Benchling to select 20-nt guide targeting exon\n   - Check off-target score (>70), on-target efficiency (>60)\n   - Order as crRNA + tracrRNA (IDT Alt-R system)\n\n2. RNP Formation:\n   - Anneal crRNA:tracrRNA 1:1 at 95°C 5 min, cool to RT\n   - Mix 120 pmol gRNA + 104 pmol Cas9 protein\n   - Incubate 10 min RT → RNP complex\n\n3. Delivery by electroporation:\n   - Resuspend 2×10⁵ cells in electroporation buffer\n   - Add RNP complex\n   - Electroporate per manufacturer protocol\n   - Transfer to pre-warmed growth medium\n\n4. Screening (72h post-transfection):\n   - Extract genomic DNA\n   - PCR across target site (500-800 bp amplicon)\n   - T7E1 assay: denature/re-anneal, digest with T7E1, run gel\n   - Calculate editing efficiency: % cleavage = 1 - √(1-fraction cut)\n\n5. Clone isolation:\n   - Limiting dilution or FACS into 96-well\n   - Expand, PCR screen, Sanger sequence.',
        safety: 'BSL-1/BSL-2 (depending on cell type). CRISPR reagents are non-hazardous. Follow institutional biosafety committee (IBC) protocols.',
        observations: '',
        results: '',
        analysis: '',
        references: '- Ran et al., Nature Protocols 8:2281-2308, 2013\n- IDT Alt-R CRISPR-Cas9 User Guide\n- CRISPOR: http://crispor.tefor.net/',
      },
    },
    {
      id: 'tpl-flow-cytometry',
      name: 'Flow Cytometry Analysis',
      icon: '📊',
      description: 'Sample preparation, acquisition, and gating strategy',
      category: 'Analytical',
      sections: {
        objective: 'Quantify fluorescent reporter expression and cell population characteristics using flow cytometry.',
        materials: '- Cell samples (≥10⁶ cells per condition)\n- PBS (Ca²⁺/Mg²⁺-free)\n- FACS buffer (PBS + 2% FBS + 2mM EDTA)\n- Propidium iodide (PI) or DAPI for viability\n- Compensation beads (if multi-color)\n- Flow cytometry tubes (5 mL polystyrene)\n- 40 µm cell strainers\n- Flow cytometer (calibrated)',
        procedure: '1. Sample preparation:\n   - Harvest cells, centrifuge 300×g 5 min\n   - Wash 2× with PBS\n   - Resuspend at 1×10⁶/mL in FACS buffer\n   - Filter through 40 µm strainer\n   - Add viability dye (1:1000 PI)\n\n2. Controls:\n   - Unstained cells (autofluorescence)\n   - Single-color controls (compensation)\n   - FMO controls (fluorescence minus one)\n   - Positive control (known GFP+ sample)\n\n3. Acquisition:\n   - Set voltages using unstained control\n   - Run compensation beads\n   - Acquire ≥10,000 events per sample\n   - Gate on FSC-A vs SSC-A → singlets → live cells → reporter\n\n4. Analysis:\n   - Export .fcs files\n   - Load into SynBio Studio Flow Cytometry engine\n   - Apply gating hierarchy\n   - Calculate MFI, %positive, CV',
        safety: 'BSL-1/BSL-2. PI is a DNA intercalator — wear gloves. Treat all cell suspensions as potentially biohazardous.',
        observations: '',
        results: '',
        analysis: '',
        references: '- Shapiro, Practical Flow Cytometry (4th ed.), 2003\n- ISAC guidelines for flow cytometry data reporting',
      },
    },
    {
      id: 'tpl-blank',
      name: 'Blank Protocol',
      icon: '📄',
      description: 'Empty protocol template with standard sections',
      category: 'General',
      sections: {
        objective: '', materials: '', procedure: '', safety: '',
        observations: '', results: '', analysis: '', references: '',
      },
    },
  ];

  function applyTemplate(proto, templateId) {
    const tpl = BUILT_IN_TEMPLATES.find(t => t.id === templateId);
    if (!tpl) return;
    for (const section of proto.sections) {
      if (tpl.sections[section.type] !== undefined) {
        section.content = tpl.sections[section.type];
        section.updated_at = _now();
      }
    }
    addHistoryEntry(proto, 'template-applied', `Template "${tpl.name}" applied`);
    _log(`Template applied: ${tpl.name}`);
  }

  function createNotebookCell(type = 'markdown', source = '') {
    return {
      id: _uuid(),
      type: NOTEBOOK_CELL_TYPES.includes(type) ? type : 'markdown',
      title: type === 'bioscript' ? 'BioScript cell' : type === 'simulation' ? 'Simulation result' : 'Markdown cell',
      source,
      output: null,
      executionCount: type === 'markdown' ? null : 0,
      updated_at: _now(),
    };
  }

  function _escapeAttribute(value) {
    return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  }

  function _renderMarkdownToHTML(source) {
    const text = String(source || '').trim();
    if (!text) return '<p class="lnb-muted">Markdown vacío.</p>';
    const lines = text.split('\n');
    const html = [];
    let listOpen = false;

    const flushList = () => {
      if (listOpen) {
        html.push('</ul>');
        listOpen = false;
      }
    };

    const inline = value => _escapeHTML(value)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) { flushList(); continue; }
      const heading = line.match(/^(#{1,3})\s+(.*)$/);
      if (heading) {
        flushList();
        const level = heading[1].length;
        html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
        continue;
      }
      if (/^[-*]\s+/.test(line)) {
        if (!listOpen) {
          html.push('<ul>');
          listOpen = true;
        }
        html.push(`<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`);
        continue;
      }
      flushList();
      html.push(`<p>${inline(line)}</p>`);
    }
    flushList();
    return html.join('');
  }

  function _findNotebookCell(cellId) {
    const notebook = _activeProtocol ? _ensureProtocolNotebook(_activeProtocol) : null;
    return notebook?.cells?.find(cell => cell.id === cellId) || null;
  }

  function _resolveBioScriptForCell(cellId) {
    const notebook = _activeProtocol ? _ensureProtocolNotebook(_activeProtocol) : null;
    if (!notebook) return '';
    const idx = notebook.cells.findIndex(cell => cell.id === cellId);
    if (idx < 0) return '';
    for (let i = idx; i >= 0; i--) {
      if (notebook.cells[i].type === 'bioscript' && notebook.cells[i].source.trim()) {
        return notebook.cells[i].source;
      }
    }
    return _captureActiveBioScriptSource();
  }

  function _plotTimecourseFigure(session) {
    const trajectory = session?.timeline || [];
    if (!trajectory.length) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 920;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const pad = { left: 68, right: 24, top: 24, bottom: 46 };
    const plotW = canvas.width - pad.left - pad.right;
    const plotH = canvas.height - pad.top - pad.bottom;
    const xMax = Math.max(...trajectory.map(point => point.t || 0), 1);
    const yMax = Math.max(...trajectory.map(point => Math.max(point.mRNA_nM || 0, point.protein_nM || 0, point.fluorescence || 0)), 1);
    const toX = value => pad.left + (value / xMax) * plotW;
    const toY = value => pad.top + plotH - (value / yMax) * plotH;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * plotH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + plotW, y); ctx.stroke();
    }
    for (let i = 0; i <= 5; i++) {
      const x = pad.left + (i / 5) * plotW;
      ctx.beginPath(); ctx.moveTo(x, pad.top); ctx.lineTo(x, pad.top + plotH); ctx.stroke();
    }

    ctx.strokeStyle = '#8b949e';
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);
    ctx.fillStyle = '#c9d1d9';
    ctx.font = '12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Time (min)', pad.left + plotW / 2, canvas.height - 12);
    ctx.save();
    ctx.translate(18, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('Concentration / signal', 0, 0);
    ctx.restore();

    const series = [
      { key: 'mRNA_nM', color: '#58a6ff', label: 'mRNA' },
      { key: 'protein_nM', color: '#3fb950', label: 'Protein' },
      { key: 'fluorescence', color: '#ffa657', label: 'Fluorescence' },
    ];

    series.forEach((serie, index) => {
      ctx.strokeStyle = serie.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      trajectory.forEach((point, pointIdx) => {
        const x = toX(point.t || 0);
        const y = toY(point[serie.key] || 0);
        if (pointIdx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.fillStyle = serie.color;
      ctx.fillRect(pad.left + index * 120, 10, 18, 6);
      ctx.fillStyle = '#c9d1d9';
      ctx.textAlign = 'left';
      ctx.fillText(serie.label, pad.left + index * 120 + 26, 18);
    });

    return {
      id: _uuid(),
      title: `Time-course simulation — ${session.circuit?.name || 'Circuit'}`,
      mime: 'image/png',
      dataUrl: canvas.toDataURL('image/png'),
      caption: 'Deterministic/stochastic trajectory generated from the BioScript model.',
    };
  }

  function _plotPhaseFigure(session) {
    const portrait = session?.steadyStateAnalysis?.phasePortrait;
    if (!portrait?.trajectories?.length) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const pad = { left: 60, right: 20, top: 20, bottom: 44 };
    const plotW = canvas.width - pad.left - pad.right;
    const plotH = canvas.height - pad.top - pad.bottom;
    const xMax = Math.max(portrait.xMax || 1, 1);
    const yMax = Math.max(portrait.yMax || 1, 1);
    const toX = value => pad.left + (value / xMax) * plotW;
    const toY = value => pad.top + plotH - (value / yMax) * plotH;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#30363d';
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);

    portrait.trajectories.forEach(traj => {
      ctx.strokeStyle = 'rgba(139, 148, 158, 0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      traj.points.forEach((point, idx) => {
        const x = toX(point[0]);
        const y = toY(point[1]);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    (session.steadyStateAnalysis?.equilibria || []).forEach(eq => {
      const x = toX(eq.state?.mRNA || 0);
      const y = toY(eq.state?.proteinTotal || 0);
      ctx.fillStyle = eq.classification?.key === 'stable' ? '#3fb950' : eq.classification?.key === 'saddle' ? '#d29922' : '#f85149';
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    });

    ctx.fillStyle = '#c9d1d9';
    ctx.font = '12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('mRNA (nM)', pad.left + plotW / 2, canvas.height - 10);
    ctx.save();
    ctx.translate(18, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('Total protein (nM)', 0, 0);
    ctx.restore();

    return {
      id: _uuid(),
      title: `Phase portrait — ${session.circuit?.name || 'Circuit'}`,
      mime: 'image/png',
      dataUrl: canvas.toDataURL('image/png'),
      caption: 'Local phase portrait and equilibrium classification from steady-state analysis.',
    };
  }

  function _buildNotebookOutput(session, mode) {
    const last = session?.timeline?.[session.timeline.length - 1] || {};
    const figures = [_plotTimecourseFigure(session), _plotPhaseFigure(session)].filter(Boolean);
    return {
      type: 'simulation-output',
      generated_at: _now(),
      mode,
      summary: {
        circuit: session?.circuit?.name || 'Unknown circuit',
        totalSamples: session?.timeline?.length || 0,
        finalTimeMin: Number(last.t || 0).toFixed(2),
        finalMRNAnM: Number(last.mRNA_nM || 0).toFixed(2),
        finalProteinNM: Number(last.protein_nM || 0).toFixed(2),
        finalFluorescence: Number(last.fluorescence || 0).toFixed(2),
        eventCount: session?.events?.length || 0,
        equilibria: session?.steadyStateAnalysis?.equilibria?.length || 0,
      },
      steadyStateAnalysis: session?.steadyStateAnalysis || null,
      figures,
      previewTimeline: (session?.timeline || []).slice(0, 40),
    };
  }

  async function runNotebookCell(proto, cellId) {
    const notebook = _ensureProtocolNotebook(proto);
    const cell = notebook.cells.find(item => item.id === cellId);
    if (!cell || cell.type === 'markdown') return cell;

    const source = cell.type === 'bioscript'
      ? (cell.source || _captureActiveBioScriptSource())
      : _resolveBioScriptForCell(cell.id);

    if (!source.trim()) {
      cell.output = { type: 'error', message: 'No hay código BioScript para ejecutar en esta celda.' };
      cell.updated_at = _now();
      return cell;
    }

    const simEngine = window.SimEngine;
    if (!simEngine?.createDebugSession) {
      cell.output = { type: 'error', message: 'Simulation Engine no disponible.' };
      cell.updated_at = _now();
      return cell;
    }

    const mode = cell.type === 'simulation' && /gillespie|ssa/i.test(cell.source) ? 'ssa' : 'ode';
    try {
      const session = simEngine.createDebugSession(source, { mode, tMax: 360, timeStep: 5, maxEvents: 8000 });
      if (!session) throw new Error('No se pudo construir una sesión de simulación desde el código BioScript.');

      cell.output = _buildNotebookOutput(session, mode);
      cell.executionCount = (cell.executionCount || 0) + 1;
      cell.updated_at = _now();
      notebook.executionCount += 1;
      notebook.updated_at = _now();
      proto.attachments = [
        ...(proto.attachments || []).filter(att => att.origin !== `notebook:${cell.id}`),
        ...cell.output.figures.map(fig => ({
          id: fig.id,
          origin: `notebook:${cell.id}`,
          type: 'figure',
          title: fig.title,
          mime: fig.mime,
          dataUrl: fig.dataUrl,
          created_at: _now(),
        })),
      ];
      _createNotification({
        type: 'experiment-complete',
        title: 'Notebook cell ejecutada',
        message: `${cell.title} produjo ${cell.output.figures.length} figura(s) para ${session.circuit?.name || 'el circuito activo'}`,
        severity: 'low',
        related_experiment: proto.id,
        source_user: _localUser().name,
      });
    } catch (err) {
      cell.output = { type: 'error', message: err.message || String(err) };
      cell.updated_at = _now();
    }
    return cell;
  }

  function exportPaperDraft(proto) {
    const notebook = _ensureProtocolNotebook(proto);
    const authorship = _ensureAuthorshipModel(proto);
    const markdownCells = notebook.cells.filter(cell => cell.type === 'markdown');
    const codeCells = notebook.cells.filter(cell => cell.type !== 'markdown');
    const figures = codeCells.flatMap(cell => cell.output?.figures || []);
    const latestDoi = authorship.doi.versionRecords.find(record => record.version === proto.version);

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${_escapeHTML(proto.title)} — Paper Draft</title>
  <style>
    body { font-family: Georgia, 'Times New Roman', serif; margin: 0; background: #f5f2ea; color: #1c1c1c; }
    .paper { max-width: 980px; margin: 0 auto; background: #fffdf8; padding: 48px 64px; box-shadow: 0 18px 60px rgba(0,0,0,.12); }
    h1, h2, h3 { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111827; }
    h1 { font-size: 34px; margin-bottom: 10px; }
    h2 { font-size: 20px; margin-top: 30px; border-bottom: 1px solid #d1d5db; padding-bottom: 6px; }
    .meta { color: #4b5563; font-size: 14px; margin-bottom: 20px; }
    .abstract { font-size: 15px; line-height: 1.7; background: #f8fafc; border-left: 4px solid #0f766e; padding: 16px 18px; }
    .markdown, .methods, .results { font-size: 15px; line-height: 1.75; }
    .code-block { background: #0f172a; color: #e5e7eb; border-radius: 10px; padding: 16px; font-family: 'JetBrains Mono', monospace; font-size: 12px; overflow-x: auto; }
    figure { margin: 28px 0; }
    figure img { width: 100%; border: 1px solid #d1d5db; border-radius: 12px; background: #fff; }
    figcaption { font-size: 13px; color: #4b5563; margin-top: 8px; }
    .result-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 10px; }
    .result-card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px; background: #fafaf9; }
  </style>
</head>
<body>
  <article class="paper">
    <h1>${_escapeHTML(proto.title)}</h1>
    <div class="meta">${_escapeHTML(notebook.paperDraft.authors || _derivePaperAuthors(proto) || 'Authors pending')} | Version ${_escapeHTML(proto.version)}${latestDoi ? ` | DOI ${_escapeHTML(latestDoi.doi)}` : ''} | ${_escapeHTML(notebook.paperDraft.journal || 'Target journal not set')}</div>
    <section>
      <h2>Abstract</h2>
      <div class="abstract">${markdownCells[0] ? _renderMarkdownToHTML(markdownCells[0].source) : '<p>Draft abstract pending.</p>'}</div>
    </section>
    <section>
      <h2>Methods</h2>
      <div class="methods">
        <p>The notebook contains ${codeCells.length} executable cell(s) and ${figures.length} derived figure(s). BioScript cells were executed through the SynBio Studio simulation engine to obtain deterministic/stochastic trajectories and steady-state analyses.</p>
        ${codeCells.map(cell => `<h3>${_escapeHTML(cell.title)}</h3><pre class="code-block">${_escapeHTML(cell.source || '')}</pre>`).join('')}
      </div>
    </section>
    <section>
      <h2>Results</h2>
      <div class="results">
        ${codeCells.map(cell => cell.output?.summary ? `
          <div class="result-card">
            <strong>${_escapeHTML(cell.title)}</strong>
            <div class="result-grid">
              <div>Final time: ${_escapeHTML(cell.output.summary.finalTimeMin)} min</div>
              <div>mRNA: ${_escapeHTML(cell.output.summary.finalMRNAnM)} nM</div>
              <div>Protein: ${_escapeHTML(cell.output.summary.finalProteinNM)} nM</div>
              <div>Fluorescence: ${_escapeHTML(cell.output.summary.finalFluorescence)}</div>
            </div>
          </div>
        ` : '').join('')}
        ${figures.map((fig, idx) => `
          <figure>
            <img src="${fig.dataUrl}" alt="${_escapeAttribute(fig.title)}" />
            <figcaption>Figure ${idx + 1}. ${_escapeHTML(fig.title)}. ${_escapeHTML(fig.caption || '')}</figcaption>
          </figure>
        `).join('')}
      </div>
    </section>
    <section>
      <h2>Discussion</h2>
      <div class="markdown">${markdownCells.slice(1).map(cell => `<h3>${_escapeHTML(cell.title)}</h3>${_renderMarkdownToHTML(cell.source)}`).join('') || '<p>Discussion draft pending.</p>'}</div>
    </section>
    <section>
      <h2>CRediT authorship contribution statement</h2>
      <div class="markdown">
        ${authorship.assignments.length > 0
          ? authorship.assignments.map(assignment => {
              const contributor = authorship.contributors.find(item => item.id === assignment.contributorId);
              return `<p><strong>${_escapeHTML(contributor?.name || 'Unknown contributor')}</strong>: ${_escapeHTML(assignment.role)}${assignment.component ? ` (${_escapeHTML(assignment.component)})` : ''}${assignment.notes ? `. ${_escapeHTML(assignment.notes)}` : ''}.</p>`;
            }).join('')
          : '<p>Contribution statement pending.</p>'}
      </div>
    </section>
  </article>
</body>
</html>`;

    _downloadBlob(html, `${_safeFilename(proto.title)}_paper_draft.html`, 'text/html');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — EXPORT ENGINE (PDF, JSON, ISA-Tab, Markdown)
  // ═══════════════════════════════════════════════════════════════════════════

  function exportJSON(proto) {
    const json = JSON.stringify(proto, null, 2);
    _downloadBlob(json, `${_safeFilename(proto.title)}_v${proto.version}.json`, 'application/json');
  }

  function exportMarkdown(proto) {
    const authorship = _ensureAuthorshipModel(proto);
    const versionDoi = authorship.doi.versionRecords.find(record => record.version === proto.version);
    let md = `# ${proto.title}\n\n`;
    md += `**Version:** ${proto.version}  \n`;
    md += `**Status:** ${proto.status}  \n`;
    md += `**Author:** ${proto.author.name}  \n`;
    if (proto.author.orcid) md += `**Author ORCID:** ${proto.author.orcid}  \n`;
    if (versionDoi) md += `**Version DOI:** ${versionDoi.doi}  \n`;
    md += `**Created:** ${proto.metadata.created_at}  \n`;
    md += `**Updated:** ${proto.metadata.updated_at}  \n\n`;

    if (proto.metadata.organism) md += `**Organism:** ${proto.metadata.organism}  \n`;
    if (proto.metadata.biosafety_level) md += `**Biosafety Level:** BSL-${proto.metadata.biosafety_level}  \n`;
    if (proto.metadata.tags.length) md += `**Tags:** ${proto.metadata.tags.join(', ')}  \n`;
    md += '\n---\n\n';

    for (const sec of proto.sections.sort((a, b) => a.order - b.order)) {
      md += `## ${sec.title}\n\n${sec.content || '_No content_'}\n\n`;
    }

    if (authorship.contributors.length > 0) {
      md += '---\n\n## CRediT Authorship\n\n';
      for (const contributor of authorship.contributors) {
        const roles = authorship.assignments.filter(item => item.contributorId === contributor.id).map(item => item.role);
        md += `- **${contributor.name}**${contributor.orcid ? ` (${contributor.orcid})` : ''}${contributor.affiliation ? ` — ${contributor.affiliation}` : ''}${roles.length ? `: ${[...new Set(roles)].join(', ')}` : ''}\n`;
      }
      md += '\n';
    }

    if (authorship.assignments.length > 0) {
      md += '## Diseño por componente\n\n';
      for (const assignment of authorship.assignments) {
        const contributor = authorship.contributors.find(item => item.id === assignment.contributorId);
        md += `- **${assignment.component || 'Diseño general'}** — ${contributor?.name || 'Unknown'} · ${assignment.role}${assignment.notes ? ` · ${assignment.notes}` : ''}\n`;
      }
      md += '\n';
    }

    if (proto.signatures.length > 0) {
      md += '---\n\n## Firmas Electrónicas\n\n';
      md += '| Firmante | Rol | Fecha | Propósito | Hash (SHA-256) | Estado |\n';
      md += '|----------|-----|-------|-----------|----------------|--------|\n';
      for (const sig of proto.signatures) {
        md += `| ${sig.signer.name} | ${sig.role} | ${sig.timestamp} | ${sig.meaning} | \`${sig.hash_sha256.substring(0, 12)}…\` | ${sig.status} |\n`;
      }
      md += '\n';
    }

    if (proto.history.length > 0) {
      md += '---\n\n## Historial de Versiones\n\n';
      for (const h of proto.history.slice().reverse()) {
        md += `- **v${h.version}** (${h.timestamp}) — ${h.author}: ${h.description}\n`;
      }
    }

    _downloadBlob(md, `${_safeFilename(proto.title)}_v${proto.version}.md`, 'text/markdown');
  }

  async function exportISATab(proto) {
    if (_hasExperimentalDb()) {
      await saveProtocol(proto);
      const result = await window.synbio.experimentalDataExportISA(proto.id);
      if (!result?.success && !result?.canceled) {
        throw new Error(result?.error || 'No se pudo exportar ISA-Tab.');
      }
      if (result?.success) {
        _log(`ISA-Tab exportado: ${result.filePath}`);
      }
      return result;
    }

    const authorship = _ensureAuthorshipModel(proto);
    let tsv = 'STUDY\n';
    tsv += `Study Identifier\t${proto.id}\n`;
    tsv += `Study Title\t${proto.title}\n`;
    tsv += `Study Description\t${proto.sections.find(s => s.type === 'objective')?.content || ''}\n`;
    tsv += `Study Submission Date\t${proto.metadata.created_at}\n`;
    tsv += `Study Public Release Date\t${proto.metadata.updated_at}\n`;
    tsv += `Study File Name\ts_${_safeFilename(proto.title)}.txt\n`;
    tsv += '\nSTUDY CONTACTS\n';
    tsv += `Study Person Last Name\t${proto.author.name.split(' ').pop()}\n`;
    tsv += `Study Person First Name\t${proto.author.name.split(' ')[0]}\n`;
    if (proto.author.orcid) tsv += `Study Person ORCID\t${proto.author.orcid}\n`;
    if (authorship.doi.conceptDoi) tsv += `Study DOI\t${authorship.doi.conceptDoi}\n`;
    tsv += '\nSTUDY PROTOCOLS\n';
    tsv += `Study Protocol Name\t${proto.title}\n`;
    tsv += `Study Protocol Type\tprotocol\n`;
    tsv += `Study Protocol Description\t${proto.sections.find(s => s.type === 'procedure')?.content.replace(/\n/g, ' ') || ''}\n`;
    _downloadBlob(tsv, `i_${_safeFilename(proto.title)}.txt`, 'text/tab-separated-values');
  }

  function _downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
  }

  function _safeFilename(s) {
    return s.replace(/[^a-zA-Z0-9_\-]/g, '_').substring(0, 64);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _activeTab = 'protocols';

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'lnb-panel';
    _panel.className = 'lnb-panel';
    _panel.innerHTML = `
      <div class="lnb-header">
        <span class="lnb-title">📓 Lab Notebook</span>
        <div class="lnb-toolbar">
          <span class="lnb-notif-badge" id="lnb-notif-badge">0</span>
          <div class="lnb-tab-group">
            <button class="lnb-tab active" data-tab="protocols">Protocolos</button>
            <button class="lnb-tab" data-tab="editor">Editor</button>
            <button class="lnb-tab" data-tab="notebook">Notebook</button>
            <button class="lnb-tab" data-tab="instrument">Instrumental</button>
            <button class="lnb-tab" data-tab="lims">LIMS</button>
            <button class="lnb-tab" data-tab="tasks">Tareas</button>
            <button class="lnb-tab" data-tab="notifications">Notif.</button>
            <button class="lnb-tab" data-tab="signatures">Firmas</button>
            <button class="lnb-tab" data-tab="templates">Plantillas</button>
          </div>
          <button class="lnb-close" id="lnb-close">✕</button>
        </div>
      </div>
      <div class="lnb-body">

        <!-- ═══ Protocols Tab ═══ -->
        <div class="lnb-tc active" id="lnb-tc-protocols">
          <div class="lnb-toolbar-row">
            <button class="lnb-btn lnb-btn-primary" id="lnb-btn-new-protocol">＋ Nuevo Protocolo</button>
            <input class="lnb-input lnb-search" id="lnb-search-protocols" placeholder="Buscar protocolos…"/>
          </div>
          <div id="lnb-protocol-list" class="lnb-protocol-list">
            <p class="lnb-muted">Cargando protocolos…</p>
          </div>
        </div>

        <!-- ═══ Editor Tab ═══ -->
        <div class="lnb-tc" id="lnb-tc-editor">
          <div id="lnb-editor-placeholder" class="lnb-editor-placeholder">
            <p class="lnb-muted">Selecciona o crea un protocolo para editarlo.</p>
          </div>
          <div id="lnb-editor-main" class="lnb-editor-main" style="display:none;">
            <div class="lnb-editor-top">
              <div class="lnb-editor-meta">
                <input class="lnb-input lnb-title-input" id="lnb-proto-title" placeholder="Título del protocolo"/>
                <div class="lnb-meta-badges">
                  <span class="lnb-badge" id="lnb-proto-version">v1.0.0</span>
                  <span class="lnb-badge" id="lnb-proto-status">draft</span>
                  <span class="lnb-badge" id="lnb-proto-author">—</span>
                </div>
              </div>
              <div class="lnb-editor-actions">
                <select class="lnb-select" id="lnb-proto-status-select">
                  <option value="draft">Draft</option>
                  <option value="review">Review</option>
                  <option value="approved">Approved</option>
                  <option value="archived">Archived</option>
                </select>
                <button class="lnb-btn lnb-btn-sm" id="lnb-btn-save">💾 Guardar</button>
                <button class="lnb-btn lnb-btn-sm" id="lnb-btn-add-section">＋ Sección</button>
                <div class="lnb-export-group">
                  <button class="lnb-btn lnb-btn-sm" id="lnb-btn-export-md">📄 MD</button>
                  <button class="lnb-btn lnb-btn-sm" id="lnb-btn-export-json">📦 JSON</button>
                  <button class="lnb-btn lnb-btn-sm" id="lnb-btn-export-isa">🔬 ISA</button>
                  <button class="lnb-btn lnb-btn-sm" id="lnb-btn-export-paper">📝 Draft</button>
                </div>
              </div>
            </div>
            <div class="lnb-metadata-panel" id="lnb-metadata-panel">
              <div class="lnb-meta-row">
                <label>Organismo</label><input class="lnb-input lnb-meta-inp" id="lnb-meta-organism" placeholder="E. coli DH5α"/>
                <label>Lab</label><input class="lnb-input lnb-meta-inp" id="lnb-meta-lab" placeholder="Lab name"/>
              </div>
              <div class="lnb-meta-row">
                <label>BSL</label>
                <select class="lnb-select lnb-meta-inp" id="lnb-meta-bsl">
                  <option value="1">BSL-1</option><option value="2">BSL-2</option>
                  <option value="3">BSL-3</option><option value="4">BSL-4</option>
                </select>
                <label>Proyecto</label><input class="lnb-input lnb-meta-inp" id="lnb-meta-project" placeholder="Código proyecto"/>
              </div>
              <div class="lnb-meta-row">
                <label>Tags</label><input class="lnb-input" id="lnb-meta-tags" placeholder="pcr, cloning, crispr" style="flex:1"/>
              </div>
              <div class="lnb-meta-block">
                <div class="lnb-meta-block-title">CRediT authorship</div>
                <div class="lnb-meta-row">
                  <label>Autor</label><input class="lnb-input lnb-meta-inp" id="lnb-author-name" placeholder="Nombre completo"/>
                  <label>Email</label><input class="lnb-input lnb-meta-inp" id="lnb-author-email" placeholder="autor@lab.org"/>
                </div>
                <div class="lnb-meta-row">
                  <label>ORCID</label><input class="lnb-input lnb-meta-inp" id="lnb-author-orcid" placeholder="0000-0000-0000-0000"/>
                  <button class="lnb-btn lnb-btn-sm" id="lnb-btn-author-orcid">ORCID</button>
                  <label>Afiliación</label><input class="lnb-input lnb-meta-inp" id="lnb-author-affiliation" placeholder="Institución / grupo"/>
                </div>
                <div class="lnb-meta-row">
                  <label>Autores paper</label><input class="lnb-input" id="lnb-paper-authors" placeholder="Orden de autores para el manuscrito" style="flex:1"/>
                  <button class="lnb-btn lnb-btn-sm" id="lnb-btn-sync-components">Importar componentes</button>
                </div>
                <div class="lnb-authorship-grid">
                  <div class="lnb-authorship-col">
                    <div class="lnb-section-title">Contribuyentes</div>
                    <div id="lnb-contributor-list" class="lnb-credit-list"></div>
                    <div class="lnb-inline-grid">
                      <input class="lnb-input" id="lnb-contrib-name" placeholder="Nombre"/>
                      <input class="lnb-input" id="lnb-contrib-email" placeholder="Email"/>
                      <input class="lnb-input" id="lnb-contrib-orcid" placeholder="ORCID"/>
                      <input class="lnb-input" id="lnb-contrib-affiliation" placeholder="Afiliación"/>
                    </div>
                    <button class="lnb-btn lnb-btn-sm lnb-btn-primary" id="lnb-btn-add-contributor">＋ Añadir contribuyente</button>
                  </div>
                  <div class="lnb-authorship-col">
                    <div class="lnb-section-title">Diseño por componente</div>
                    <div id="lnb-contribution-list" class="lnb-credit-list"></div>
                    <div class="lnb-inline-grid lnb-inline-grid-compact">
                      <select class="lnb-select" id="lnb-contribution-contributor"></select>
                      <select class="lnb-select" id="lnb-contribution-role">
                        ${CREDIT_ROLES.map(role => `<option value="${role}">${role}</option>`).join('')}
                      </select>
                      <input class="lnb-input" id="lnb-contribution-component" list="lnb-component-options" placeholder="Componente o módulo"/>
                      <input class="lnb-input" id="lnb-contribution-notes" placeholder="Notas / alcance"/>
                    </div>
                    <datalist id="lnb-component-options"></datalist>
                    <button class="lnb-btn lnb-btn-sm lnb-btn-primary" id="lnb-btn-add-contribution">＋ Añadir atribución</button>
                  </div>
                </div>
              </div>
              <div class="lnb-meta-block">
                <div class="lnb-meta-block-title">DOI de versiones del diseño</div>
                <div class="lnb-meta-row">
                  <label>Prefijo</label><input class="lnb-input lnb-meta-inp" id="lnb-doi-prefix" placeholder="10.xxxx"/>
                  <label>Repositorio</label><input class="lnb-input lnb-meta-inp" id="lnb-doi-repository" placeholder="Zenodo / repositorio institucional"/>
                </div>
                <div class="lnb-meta-row">
                  <label>Concept DOI</label><input class="lnb-input lnb-meta-inp" id="lnb-doi-concept" placeholder="10.xxxx/proyecto"/>
                  <label>Landing</label><input class="lnb-input lnb-meta-inp" id="lnb-doi-landing" placeholder="https://..."/>
                </div>
                <div class="lnb-meta-row">
                  <button class="lnb-btn lnb-btn-sm lnb-btn-primary" id="lnb-btn-register-doi">Registrar DOI vActual</button>
                  <button class="lnb-btn lnb-btn-sm" id="lnb-btn-export-datacite">Exportar DataCite</button>
                  <span class="lnb-muted" id="lnb-doi-summary">Sin DOI registrado todavía.</span>
                </div>
                <div id="lnb-doi-record-list" class="lnb-credit-list"></div>
              </div>
            </div>
            <div class="lnb-sections-container" id="lnb-sections-container">
              <!-- sections rendered here -->
            </div>
            <div class="lnb-history-panel" id="lnb-history-panel">
              <div class="lnb-section-title">📜 Historial de versiones</div>
              <div id="lnb-history-list" class="lnb-history-list"></div>
            </div>
          </div>
        </div>

        <!-- ═══ Notebook Tab ═══ -->
        <div class="lnb-tc" id="lnb-tc-notebook">
          <div id="lnb-notebook-placeholder" class="lnb-editor-placeholder">
            <p class="lnb-muted">Selecciona o crea un protocolo para abrir el notebook integrado.</p>
          </div>
          <div id="lnb-notebook-main" class="lnb-notebook-main" style="display:none;">
            <div class="lnb-toolbar-row lnb-notebook-toolbar">
              <button class="lnb-btn lnb-btn-primary" id="lnb-btn-add-bioscript-cell">＋ BioScript</button>
              <button class="lnb-btn" id="lnb-btn-add-markdown-cell">＋ Markdown</button>
              <button class="lnb-btn" id="lnb-btn-add-sim-cell">＋ Result cell</button>
              <button class="lnb-btn" id="lnb-btn-run-all-cells">▶ Ejecutar todo</button>
              <button class="lnb-btn" id="lnb-btn-notebook-paper">📝 Exportar paper draft</button>
              <span class="lnb-muted" id="lnb-notebook-meta">0 celdas</span>
            </div>
            <div id="lnb-notebook-cells" class="lnb-notebook-cells"></div>
          </div>
        </div>

        <!-- ═══ Instrumental Tab ═══ -->
        <div class="lnb-tc" id="lnb-tc-instrument">
          <div id="lnb-instrument-placeholder" class="lnb-editor-placeholder">
            <p class="lnb-muted">Selecciona o crea un protocolo para importar datos instrumentales reales.</p>
          </div>
          <div id="lnb-instrument-main" class="lnb-instrument-main" style="display:none;">
            <div class="lnb-toolbar-row lnb-instrument-toolbar">
              <button class="lnb-btn lnb-btn-primary" id="lnb-btn-import-spectro">＋ CSV espectrofotómetro</button>
              <button class="lnb-btn" id="lnb-btn-import-gel">＋ Imagen de gel</button>
              <button class="lnb-btn" id="lnb-btn-import-ab1">＋ Sanger .ab1</button>
              <button class="lnb-btn" id="lnb-btn-import-cfu">＋ CFU counts</button>
              <span class="lnb-muted" id="lnb-instrument-meta">0 datasets</span>
              <input type="file" id="lnb-input-spectro" accept=".csv,.tsv,.txt" style="display:none;" />
              <input type="file" id="lnb-input-gel" accept="image/*" style="display:none;" />
              <input type="file" id="lnb-input-ab1" accept=".ab1,.AB1" style="display:none;" />
              <input type="file" id="lnb-input-cfu" accept=".csv,.tsv,.txt" style="display:none;" />
            </div>
            <div class="lnb-instrument-shell">
              <aside id="lnb-instrument-list" class="lnb-instrument-list"></aside>
              <section id="lnb-instrument-detail" class="lnb-instrument-detail"></section>
            </div>
          </div>
        </div>

        <!-- ═══ LIMS Tab ═══ -->
        <div class="lnb-tc" id="lnb-tc-lims">
          <div class="lnb-lims-main">
            <div class="lnb-toolbar-row lnb-lims-toolbar">
              <button class="lnb-btn lnb-btn-primary" id="lnb-btn-lims-new-batch">＋ Nuevo stock</button>
              <input class="lnb-input lnb-search" id="lnb-lims-search" placeholder="Buscar por stock, batch, proveedor o ubicación…" />
              <select class="lnb-select" id="lnb-lims-filter-type">
                <option value="">Todos</option>
                <option value="dna">DNA</option>
                <option value="cells">Células</option>
                <option value="reagent">Reactivos</option>
              </select>
              <label class="lnb-lims-alert-toggle"><input type="checkbox" id="lnb-lims-alert-only" /> Sólo alertas</label>
              <span class="lnb-muted" id="lnb-lims-meta">0 batches</span>
            </div>
            <div class="lnb-lims-shell">
              <aside id="lnb-lims-list" class="lnb-lims-list"></aside>
              <section id="lnb-lims-detail" class="lnb-lims-detail"></section>
            </div>
          </div>
        </div>

        <!-- ═══ Tasks Tab (Kanban) ═══ -->
        <div class="lnb-tc" id="lnb-tc-tasks">
          <div class="lnb-toolbar-row">
            <button class="lnb-btn lnb-btn-primary" id="lnb-btn-new-task">＋ Nueva Tarea</button>
            <span class="lnb-muted" id="lnb-task-proto-label">Sin protocolo activo</span>
          </div>
          <div class="lnb-kanban" id="lnb-kanban">
            <div class="lnb-kanban-col" data-status="pending">
              <div class="lnb-kanban-header">⏳ Pendiente <span class="lnb-kanban-count" id="lnb-kc-pending">0</span></div>
              <div class="lnb-kanban-cards" id="lnb-kl-pending"></div>
            </div>
            <div class="lnb-kanban-col" data-status="in-progress">
              <div class="lnb-kanban-header">🔄 En progreso <span class="lnb-kanban-count" id="lnb-kc-in-progress">0</span></div>
              <div class="lnb-kanban-cards" id="lnb-kl-in-progress"></div>
            </div>
            <div class="lnb-kanban-col" data-status="completed">
              <div class="lnb-kanban-header">✅ Completado <span class="lnb-kanban-count" id="lnb-kc-completed">0</span></div>
              <div class="lnb-kanban-cards" id="lnb-kl-completed"></div>
            </div>
            <div class="lnb-kanban-col" data-status="blocked">
              <div class="lnb-kanban-header">🚫 Bloqueado <span class="lnb-kanban-count" id="lnb-kc-blocked">0</span></div>
              <div class="lnb-kanban-cards" id="lnb-kl-blocked"></div>
            </div>
          </div>
        </div>

        <!-- ═══ Notifications Tab ═══ -->
        <div class="lnb-tc" id="lnb-tc-notifications">
          <div class="lnb-toolbar-row">
            <button class="lnb-btn lnb-btn-sm" id="lnb-btn-mark-all-read">✓ Marcar todo leído</button>
            <span class="lnb-muted" id="lnb-unread-label">0 sin leer</span>
          </div>
          <div id="lnb-notification-list" class="lnb-notification-list">
            <p class="lnb-muted">Sin notificaciones.</p>
          </div>
        </div>

        <!-- ═══ Signatures Tab ═══ -->
        <div class="lnb-tc" id="lnb-tc-signatures">
          <div class="lnb-toolbar-row">
            <button class="lnb-btn lnb-btn-primary" id="lnb-btn-sign">✍️ Firmar Protocolo</button>
            <button class="lnb-btn lnb-btn-sm" id="lnb-btn-verify-all">🔍 Verificar Todas</button>
          </div>
          <div class="lnb-sig-info">
            <p class="lnb-hint">Las firmas electrónicas siguen el modelo <b>FDA 21 CFR Part 11</b> y <b>EU Annex 11</b>.<br/>
            Cada firma incluye: identidad, hash SHA-256 del contenido, timestamp, rol, propósito y cadena con firmas previas.</p>
          </div>

          <!-- §5b — Cumplimiento ejecutable -->
          <div id="lnb-compliance-panel" class="lnb-compliance-panel">
            <div class="lnb-compliance-header">
              <span class="lnb-compliance-title">🛡️ Cumplimiento ejecutable</span>
              <span id="lnb-compliance-lock" class="lnb-compliance-lock">—</span>
            </div>
            <div class="lnb-compliance-actions">
              <button class="lnb-btn lnb-btn-sm" id="lnb-btn-open-cr">📝 Solicitar cambio</button>
              <button class="lnb-btn lnb-btn-sm" id="lnb-btn-close-cr" disabled>✅ Cerrar solicitud</button>
              <button class="lnb-btn lnb-btn-sm" id="lnb-btn-add-evidence">📎 Añadir evidencia de validación</button>
            </div>
            <div class="lnb-compliance-body">
              <div class="lnb-compliance-col">
                <div class="lnb-section-title">Solicitudes de cambio</div>
                <div id="lnb-cr-list" class="lnb-cr-list"><p class="lnb-muted">Sin solicitudes registradas.</p></div>
              </div>
              <div class="lnb-compliance-col">
                <div class="lnb-section-title">Evidencias de validación (IQ/OQ/PQ · SOP · Training)</div>
                <div id="lnb-evidence-list" class="lnb-evidence-list"><p class="lnb-muted">Sin evidencias registradas.</p></div>
              </div>
            </div>
          </div>

          <div id="lnb-signature-list" class="lnb-signature-list">
            <p class="lnb-muted">Sin firmas. Selecciona un protocolo y firma.</p>
          </div>
        </div>

        <!-- ═══ Templates Tab ═══ -->
        <div class="lnb-tc" id="lnb-tc-templates">
          <div class="lnb-template-grid" id="lnb-template-grid">
            ${BUILT_IN_TEMPLATES.map(t => `
              <div class="lnb-template-card" data-tpl="${t.id}">
                <div class="lnb-template-icon">${t.icon}</div>
                <div class="lnb-template-name">${_escapeHTML(t.name)}</div>
                <div class="lnb-template-cat">${_escapeHTML(t.category)}</div>
                <div class="lnb-template-desc">${_escapeHTML(t.description)}</div>
                <button class="lnb-btn lnb-btn-sm lnb-btn-primary lnb-tpl-use">Usar plantilla</button>
              </div>
            `).join('')}
          </div>
        </div>

      </div><!-- end lnb-body -->

      <!-- ═══ Task Detail Modal ═══ -->
      <div class="lnb-modal-overlay" id="lnb-modal-overlay" style="display:none;">
        <div class="lnb-modal" id="lnb-modal">
          <div class="lnb-modal-header">
            <span id="lnb-modal-title">Detalle</span>
            <button class="lnb-close lnb-modal-close" id="lnb-modal-close">✕</button>
          </div>
          <div class="lnb-modal-body" id="lnb-modal-body"></div>
          <div class="lnb-modal-footer" id="lnb-modal-footer"></div>
        </div>
      </div>

      <!-- ═══ Signature Modal ═══ -->
      <div class="lnb-modal-overlay" id="lnb-sig-modal-overlay" style="display:none;">
        <div class="lnb-modal" id="lnb-sig-modal">
          <div class="lnb-modal-header">
            <span>✍️ Firma Electrónica</span>
            <button class="lnb-close lnb-modal-close" id="lnb-sig-modal-close">✕</button>
          </div>
          <div class="lnb-modal-body">
            <div class="lnb-field-group">
              <label>Rol</label>
              <select class="lnb-select" id="lnb-sig-role">
                <option value="author">Autor</option>
                <option value="reviewer">Revisor</option>
                <option value="approver">Aprobador</option>
                <option value="witness">Testigo</option>
              </select>
            </div>
            <div class="lnb-field-group">
              <label>Propósito de la firma (21 CFR §11.50)</label>
              <textarea class="lnb-textarea" id="lnb-sig-meaning" rows="3"
                placeholder="Ej: Revisé y apruebo este protocolo para su ejecución en el laboratorio."></textarea>
            </div>
            <div class="lnb-field-group">
              <label>Contraseña de confirmación (no-repudio)</label>
              <input type="password" class="lnb-input" id="lnb-sig-passphrase" placeholder="Mínimo 6 caracteres"
                autocomplete="off"/>
            </div>
            <div class="lnb-sig-preview" id="lnb-sig-preview">
              <div class="lnb-sig-preview-line"><span>Documento:</span> <span id="lnb-sig-doc-name">—</span></div>
              <div class="lnb-sig-preview-line"><span>Versión:</span> <span id="lnb-sig-doc-ver">—</span></div>
              <div class="lnb-sig-preview-line"><span>Firmante:</span> <span id="lnb-sig-doc-signer">—</span></div>
              <div class="lnb-sig-preview-line"><span>Timestamp:</span> <span id="lnb-sig-doc-ts">—</span></div>
            </div>
            <div class="lnb-sig-warning">
              ⚠️ Al firmar, confirmo que he leído el protocolo completo y que la información es correcta.
              Esta firma queda registrada de forma inmutable en el log de auditoría.
            </div>
          </div>
          <div class="lnb-modal-footer">
            <button class="lnb-btn" id="lnb-sig-cancel">Cancelar</button>
            <button class="lnb-btn lnb-btn-primary" id="lnb-sig-confirm">🖊️ Firmar</button>
          </div>
        </div>
      </div>

      <!-- ═══ Change Request Modal (§5b) ═══ -->
      <div class="lnb-modal-overlay" id="lnb-cr-modal-overlay" style="display:none;">
        <div class="lnb-modal" id="lnb-cr-modal">
          <div class="lnb-modal-header">
            <span>📝 Solicitud de Cambio (Reason for Change)</span>
            <button class="lnb-close lnb-modal-close" id="lnb-cr-modal-close">✕</button>
          </div>
          <div class="lnb-modal-body">
            <div class="lnb-sig-warning">
              ⚠️ Este protocolo está aprobado/bloqueado. Para modificarlo debes documentar el motivo.
              Al confirmar, el protocolo volverá a estado <b>draft</b> y se incrementará la versión menor.
              Quedará evidencia inmutable en el log de auditoría (21 CFR Part 11 §11.10(k)).
            </div>
            <div class="lnb-field-group">
              <label>Tipo de cambio</label>
              <select class="lnb-select" id="lnb-cr-scope">
                <option value="minor-edit">Edición menor</option>
                <option value="corrective-action">Acción correctiva (CAPA)</option>
                <option value="deviation">Desviación documentada</option>
                <option value="amendment">Enmienda</option>
                <option value="major-revision">Revisión mayor</option>
              </select>
            </div>
            <div class="lnb-field-group">
              <label>Tu rol en este cambio</label>
              <select class="lnb-select" id="lnb-cr-role">
                <option value="author">Autor</option>
                <option value="reviewer">Revisor</option>
                <option value="approver">Aprobador</option>
              </select>
            </div>
            <div class="lnb-field-group">
              <label>Motivo del cambio (mínimo 20 caracteres) *</label>
              <textarea class="lnb-textarea" id="lnb-cr-reason" rows="4"
                placeholder="Ej: Corrección de la concentración del primer F_lacZ tras desviación detectada en lote LB-2026-04-12."></textarea>
              <span class="lnb-muted" id="lnb-cr-reason-count">0 / 20</span>
            </div>
          </div>
          <div class="lnb-modal-footer">
            <button class="lnb-btn" id="lnb-cr-cancel">Cancelar</button>
            <button class="lnb-btn lnb-btn-primary" id="lnb-cr-confirm">🔓 Abrir solicitud y desbloquear</button>
          </div>
        </div>
      </div>

      <!-- ═══ Validation Evidence Modal (§5b) ═══ -->
      <div class="lnb-modal-overlay" id="lnb-ev-modal-overlay" style="display:none;">
        <div class="lnb-modal" id="lnb-ev-modal">
          <div class="lnb-modal-header">
            <span>📎 Evidencia documental de validación</span>
            <button class="lnb-close lnb-modal-close" id="lnb-ev-modal-close">✕</button>
          </div>
          <div class="lnb-modal-body">
            <div class="lnb-sig-warning">
              Adjunta documentos de validación (IQ/OQ/PQ, SOPs aprobados, certificados de calibración,
              registros de formación o evaluaciones de riesgo). El archivo se hashea localmente con
              SHA-256 — nunca sale del equipo. Annex 11 §4 (Validation).
            </div>
            <div class="lnb-field-row">
              <div class="lnb-field-group">
                <label>Tipo</label>
                <select class="lnb-select" id="lnb-ev-type">
                  <option value="IQ">IQ — Installation Qualification</option>
                  <option value="OQ">OQ — Operational Qualification</option>
                  <option value="PQ">PQ — Performance Qualification</option>
                  <option value="SOP">SOP aprobado</option>
                  <option value="Training">Registro de formación</option>
                  <option value="Risk-Assessment">Evaluación de riesgo</option>
                  <option value="Calibration">Calibración / metrología</option>
                  <option value="Other">Otro</option>
                </select>
              </div>
              <div class="lnb-field-group">
                <label>Título *</label>
                <input class="lnb-input" id="lnb-ev-title" placeholder="Ej: OQ termociclador BioRad T100 — 2026-04-10"/>
              </div>
            </div>
            <div class="lnb-field-group">
              <label>Descripción / alcance *</label>
              <textarea class="lnb-textarea" id="lnb-ev-description" rows="3"
                placeholder="Resultados, criterios de aceptación, responsables…"></textarea>
            </div>
            <div class="lnb-field-group">
              <label>Documento (PDF, imagen, etc.) — opcional pero recomendado</label>
              <input type="file" class="lnb-input" id="lnb-ev-file"/>
              <span class="lnb-muted" id="lnb-ev-file-info">Sin archivo seleccionado.</span>
            </div>
          </div>
          <div class="lnb-modal-footer">
            <button class="lnb-btn" id="lnb-ev-cancel">Cancelar</button>
            <button class="lnb-btn lnb-btn-primary" id="lnb-ev-confirm">📎 Registrar evidencia</button>
          </div>
        </div>
      </div>

      <!-- ═══ New Task Modal ═══ -->
      <div class="lnb-modal-overlay" id="lnb-task-modal-overlay" style="display:none;">
        <div class="lnb-modal" id="lnb-task-modal">
          <div class="lnb-modal-header">
            <span>📋 Nueva Tarea</span>
            <button class="lnb-close lnb-modal-close" id="lnb-task-modal-close">✕</button>
          </div>
          <div class="lnb-modal-body">
            <div class="lnb-field-group">
              <label>Título</label>
              <input class="lnb-input" id="lnb-task-title-inp" placeholder="Ej: Preparar muestras para PCR"/>
            </div>
            <div class="lnb-field-group">
              <label>Descripción</label>
              <textarea class="lnb-textarea" id="lnb-task-desc-inp" rows="3" placeholder="Detalles…"></textarea>
            </div>
            <div class="lnb-field-row">
              <div class="lnb-field-group">
                <label>Prioridad</label>
                <select class="lnb-select" id="lnb-task-priority-inp">
                  <option value="low">🟢 Baja</option>
                  <option value="medium" selected>🟡 Media</option>
                  <option value="high">🟠 Alta</option>
                  <option value="critical">🔴 Crítica</option>
                </select>
              </div>
              <div class="lnb-field-group">
                <label>Fecha límite</label>
                <input type="date" class="lnb-input" id="lnb-task-due-inp"/>
              </div>
            </div>
            <div class="lnb-field-group">
              <label>Asignar a</label>
              <input class="lnb-input" id="lnb-task-assignee-inp" placeholder="Nombre del colaborador"/>
            </div>
          </div>
          <div class="lnb-modal-footer">
            <button class="lnb-btn" id="lnb-task-cancel">Cancelar</button>
            <button class="lnb-btn lnb-btn-primary" id="lnb-task-confirm">✅ Crear Tarea</button>
          </div>
        </div>
      </div>
    `;

    document.querySelector('.main-content').appendChild(_panel);
    _injectCSS();
    _bindEvents();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8b — EVENT BINDINGS
  // ═══════════════════════════════════════════════════════════════════════════

  function _bindEvents() {
    _panel.querySelector('#lnb-close').addEventListener('click', hide);

    // ── Tabs ──
    _panel.querySelectorAll('.lnb-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _activeTab = tab.dataset.tab;
        _panel.querySelectorAll('.lnb-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.lnb-tc').forEach(tc => tc.classList.remove('active'));
        tab.classList.add('active');
        const target = _panel.querySelector(`#lnb-tc-${tab.dataset.tab}`);
        if (!target) {
          _log(`Tab target no encontrado: lnb-tc-${tab.dataset.tab}`);
          return;
        }
        target.classList.add('active');
      });
    });

    // ── New protocol ──
    _panel.querySelector('#lnb-btn-new-protocol').addEventListener('click', async () => {
      const proto = createProtocol('Nuevo Protocolo');
      await saveProtocol(proto);
      _openProtocol(proto);
    });

    // ── Search ──
    _panel.querySelector('#lnb-search-protocols').addEventListener('input', async e => {
      const q = e.target.value.trim();
      if (!q) {
        _renderProtocolList();
        return;
      }
      if (_hasExperimentalDb()) {
        try {
          const results = await _sqliteSearchExperimental(q);
          _renderSearchResults(results);
          return;
        } catch (error) {
          _log(`Búsqueda FTS fallida: ${error.message}`);
        }
      }
      const lowerQ = q.toLowerCase();
      _panel.querySelectorAll('.lnb-proto-item').forEach(el => {
        const text = el.textContent.toLowerCase();
        el.style.display = text.includes(lowerQ) ? '' : 'none';
      });
    });

    // ── Save ──
    _panel.querySelector('#lnb-btn-save').addEventListener('click', () => _saveActiveProtocol());

    // ── Add section ──
    _panel.querySelector('#lnb-btn-add-section').addEventListener('click', () => {
      if (!_activeProtocol) return;
      try { _assertWritable(_activeProtocol, 'añadir secciones'); }
      catch (err) {
        _showNotificationToast({ title: 'Edición bloqueada', message: err.message, type: 'experiment-failed' });
        return;
      }
      const section = {
        id: _uuid(), title: 'Nueva sección', type: 'custom',
        content: '', order: _activeProtocol.sections.length,
        locked_by: null, updated_at: _now(),
      };
      _activeProtocol.sections.push(section);
      bumpVersion(_activeProtocol, 'section-added');
      addHistoryEntry(_activeProtocol, 'section-added', `Section "${section.title}" added`);
      _renderSections();
    });

    // ── Status change ──
    _panel.querySelector('#lnb-proto-status-select').addEventListener('change', e => {
      if (!_activeProtocol) return;
      const oldStatus = _activeProtocol.status;
      const newStatus = e.target.value;

      // §5b — Compliance enforcement
      // Direct transition to 'approved' is forbidden: must come from an approver signature.
      if (newStatus === 'approved' && oldStatus !== 'approved') {
        _showNotificationToast({
          title: 'Aprobación requiere firma',
          message: 'No se puede aprobar manualmente. Firma como "approver" desde la pestaña Firmas (Annex 11 §2).',
          type: 'experiment-failed',
        });
        e.target.value = oldStatus;
        return;
      }
      // Leaving an approved protocol requires an open Change Request
      if (oldStatus === 'approved' && newStatus !== 'approved' && !_getOpenChangeRequest(_activeProtocol)) {
        _showNotificationToast({
          title: 'Protocolo bloqueado',
          message: 'Abre primero una Solicitud de Cambio en la pestaña Firmas → Cumplimiento.',
          type: 'experiment-failed',
        });
        e.target.value = oldStatus;
        return;
      }

      _activeProtocol.status = newStatus;
      addHistoryEntry(_activeProtocol, 'status-change', `Status: ${oldStatus} → ${newStatus}`);
      _panel.querySelector('#lnb-proto-status').textContent = newStatus;
      _panel.querySelector('#lnb-proto-status').className = `lnb-badge lnb-status-${newStatus}`;
      _renderCompliancePanel?.();
      _renderSections();
    });

    // ── Exports ──
    _panel.querySelector('#lnb-btn-export-md').addEventListener('click', () => { if (_activeProtocol) exportMarkdown(_activeProtocol); });
    _panel.querySelector('#lnb-btn-export-json').addEventListener('click', () => { if (_activeProtocol) exportJSON(_activeProtocol); });
    _panel.querySelector('#lnb-btn-export-isa').addEventListener('click', async () => {
      if (!_activeProtocol) return;
      try {
        await exportISATab(_activeProtocol);
      } catch (error) {
        _log(`Error exportando ISA-Tab: ${error.message}`);
      }
    });
    _panel.querySelector('#lnb-btn-export-paper').addEventListener('click', () => { if (_activeProtocol) exportPaperDraft(_activeProtocol); });

    // ── Authorship / ORCID / DOI ──
    _panel.querySelector('#lnb-btn-author-orcid').addEventListener('click', () => {
      const normalized = _normalizeORCID(_panel.querySelector('#lnb-author-orcid').value);
      if (!normalized) {
        _showNotificationToast({ title: 'ORCID', message: 'Introduce un ORCID válido para abrir el perfil.', type: 'experiment-failed' });
        return;
      }
      window.open(_orcidUrl(normalized), '_blank', 'noopener');
    });

    _panel.querySelector('#lnb-btn-sync-components').addEventListener('click', () => {
      if (!_activeProtocol) return;
      const components = refreshCircuitComponentIndex(_activeProtocol);
      _renderAuthorship();
      _showNotificationToast({ title: 'Componentes indexados', message: `${components.length} componente(s) detectados desde BioScript`, type: 'protocol-updated' });
    });

    _panel.querySelector('#lnb-btn-add-contributor').addEventListener('click', () => {
      if (!_activeProtocol) return;
      try {
        const authorship = _ensureAuthorshipModel(_activeProtocol);
        const name = _panel.querySelector('#lnb-contrib-name').value.trim();
        if (!name) throw new Error('El nombre del contribuyente es obligatorio.');
        authorship.contributors.push({
          id: _uuid(),
          siteId: '',
          name,
          email: _panel.querySelector('#lnb-contrib-email').value.trim(),
          orcid: _requireValidORCID(_panel.querySelector('#lnb-contrib-orcid').value, name),
          affiliation: _panel.querySelector('#lnb-contrib-affiliation').value.trim(),
          isPrimary: false,
        });
        _panel.querySelector('#lnb-contrib-name').value = '';
        _panel.querySelector('#lnb-contrib-email').value = '';
        _panel.querySelector('#lnb-contrib-orcid').value = '';
        _panel.querySelector('#lnb-contrib-affiliation').value = '';
        if (!_panel.querySelector('#lnb-paper-authors').value.trim()) {
          _panel.querySelector('#lnb-paper-authors').value = _derivePaperAuthors(_activeProtocol);
        }
        _renderAuthorship();
      } catch (err) {
        _showNotificationToast({ title: 'Contribuyente', message: err.message, type: 'experiment-failed' });
      }
    });

    _panel.querySelector('#lnb-contributor-list').addEventListener('click', e => {
      if (!_activeProtocol) return;
      const authorship = _ensureAuthorshipModel(_activeProtocol);
      const removeBtn = e.target.closest('.lnb-remove-contributor');
      const orcidBtn = e.target.closest('.lnb-open-orcid');

      if (removeBtn) {
        const contributorId = removeBtn.dataset.contributorId;
        const contributor = authorship.contributors.find(item => item.id === contributorId);
        if (contributor?.isPrimary) {
          _showNotificationToast({ title: 'CRediT authorship', message: 'El autor principal no puede eliminarse.', type: 'experiment-failed' });
          return;
        }
        authorship.contributors = authorship.contributors.filter(item => item.id !== contributorId);
        authorship.assignments = authorship.assignments.filter(item => item.contributorId !== contributorId);
        _renderAuthorship();
      }

      if (orcidBtn) {
        window.open(orcidBtn.dataset.orcidUrl, '_blank', 'noopener');
      }
    });

    _panel.querySelector('#lnb-contribution-list').addEventListener('click', e => {
      if (!_activeProtocol) return;
      const removeBtn = e.target.closest('.lnb-remove-assignment');
      if (!removeBtn) return;
      const authorship = _ensureAuthorshipModel(_activeProtocol);
      authorship.assignments = authorship.assignments.filter(item => item.id !== removeBtn.dataset.assignmentId);
      _renderAuthorship();
    });

    _panel.querySelector('#lnb-btn-add-contribution').addEventListener('click', () => {
      if (!_activeProtocol) return;
      const authorship = _ensureAuthorshipModel(_activeProtocol);
      const contributorId = _panel.querySelector('#lnb-contribution-contributor').value;
      if (!contributorId) {
        _showNotificationToast({ title: 'CRediT authorship', message: 'Selecciona un contribuyente antes de añadir una atribución.', type: 'experiment-failed' });
        return;
      }
      const assignment = {
        id: _uuid(),
        contributorId,
        role: _panel.querySelector('#lnb-contribution-role').value,
        component: _panel.querySelector('#lnb-contribution-component').value.trim(),
        notes: _panel.querySelector('#lnb-contribution-notes').value.trim(),
        created_at: _now(),
      };
      authorship.assignments.push(assignment);
      if (assignment.component && !authorship.componentIndex.includes(assignment.component)) authorship.componentIndex.push(assignment.component);
      _panel.querySelector('#lnb-contribution-component').value = '';
      _panel.querySelector('#lnb-contribution-notes').value = '';
      _renderAuthorship();
    });

    _panel.querySelector('#lnb-btn-register-doi').addEventListener('click', async () => {
      if (!_activeProtocol) return;
      try {
        _applyMetadataInputsToActiveProtocol();
        const record = await registerVersionDOI(_activeProtocol);
        _renderAuthorship();
        _showNotificationToast({ title: 'DOI registrado', message: `${record.doi} asociado a v${record.version}`, type: 'protocol-updated' });
      } catch (err) {
        _showNotificationToast({ title: 'DOI', message: err.message, type: 'experiment-failed' });
      }
    });

    _panel.querySelector('#lnb-btn-export-datacite').addEventListener('click', () => {
      if (!_activeProtocol) return;
      try {
        _applyMetadataInputsToActiveProtocol();
        exportDataCiteJSON(_activeProtocol, _activeProtocol.version);
      } catch (err) {
        _showNotificationToast({ title: 'DataCite', message: err.message, type: 'experiment-failed' });
      }
    });

    // ── Notebook ──
    _panel.querySelector('#lnb-btn-add-bioscript-cell').addEventListener('click', () => {
      if (!_activeProtocol) return;
      const notebook = _ensureProtocolNotebook(_activeProtocol);
      notebook.cells.push(createNotebookCell('bioscript', _captureActiveBioScriptSource()));
      notebook.updated_at = _now();
      _renderNotebook();
    });
    _panel.querySelector('#lnb-btn-add-markdown-cell').addEventListener('click', () => {
      if (!_activeProtocol) return;
      const notebook = _ensureProtocolNotebook(_activeProtocol);
      notebook.cells.push(createNotebookCell('markdown', '## New note\n\nDescribe experiment rationale here.'));
      notebook.updated_at = _now();
      _renderNotebook();
    });
    _panel.querySelector('#lnb-btn-add-sim-cell').addEventListener('click', () => {
      if (!_activeProtocol) return;
      const notebook = _ensureProtocolNotebook(_activeProtocol);
      notebook.cells.push(createNotebookCell('simulation', 'mode: ode'));
      notebook.updated_at = _now();
      _renderNotebook();
    });
    _panel.querySelector('#lnb-btn-run-all-cells').addEventListener('click', async () => {
      if (!_activeProtocol) return;
      const notebook = _ensureProtocolNotebook(_activeProtocol);
      for (const cell of notebook.cells.filter(item => item.type !== 'markdown')) {
        await runNotebookCell(_activeProtocol, cell.id);
      }
      _renderNotebook();
      _saveActiveProtocol();
    });
    _panel.querySelector('#lnb-btn-notebook-paper').addEventListener('click', () => {
      if (_activeProtocol) exportPaperDraft(_activeProtocol);
    });

    // ── Instrumental ──
    _panel.querySelector('#lnb-btn-import-spectro').addEventListener('click', () => _panel.querySelector('#lnb-input-spectro').click());
    _panel.querySelector('#lnb-btn-import-gel').addEventListener('click', () => _panel.querySelector('#lnb-input-gel').click());
    _panel.querySelector('#lnb-btn-import-ab1').addEventListener('click', () => _panel.querySelector('#lnb-input-ab1').click());
    _panel.querySelector('#lnb-btn-import-cfu').addEventListener('click', () => _panel.querySelector('#lnb-input-cfu').click());

    _panel.querySelector('#lnb-input-spectro').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (file) await _handleInstrumentImport('spectro', file);
      e.target.value = '';
    });
    _panel.querySelector('#lnb-input-gel').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (file) await _handleInstrumentImport('gel', file);
      e.target.value = '';
    });
    _panel.querySelector('#lnb-input-ab1').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (file) await _handleInstrumentImport('ab1', file);
      e.target.value = '';
    });
    _panel.querySelector('#lnb-input-cfu').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (file) await _handleInstrumentImport('cfu', file);
      e.target.value = '';
    });

    // ── LIMS ──
    _panel.querySelector('#lnb-btn-lims-new-batch').addEventListener('click', () => {
      _limsState.activeBatchId = null;
      _safeRenderLimsPanel();
      _panel.querySelector('.lnb-tab[data-tab="lims"]').click();
    });
    _panel.querySelector('#lnb-lims-search').addEventListener('input', e => {
      _limsState.query = e.target.value || '';
      _safeRenderLimsPanel();
    });
    _panel.querySelector('#lnb-lims-filter-type').addEventListener('change', e => {
      _limsState.stockType = e.target.value || '';
      _safeRenderLimsPanel();
    });
    _panel.querySelector('#lnb-lims-alert-only').addEventListener('change', e => {
      _limsState.alertOnly = !!e.target.checked;
      _safeRenderLimsPanel();
    });

    // ── Templates ──
    _panel.querySelector('#lnb-template-grid').addEventListener('click', async e => {
      const btn = e.target.closest('.lnb-tpl-use');
      if (!btn) return;
      const card = btn.closest('.lnb-template-card');
      const tplId = card.dataset.tpl;
      const tpl = BUILT_IN_TEMPLATES.find(t => t.id === tplId);
      if (!tpl) return;

      const proto = createProtocol(tpl.name, tplId);
      applyTemplate(proto, tplId);
      await saveProtocol(proto);
      _openProtocol(proto);
      // Switch to editor tab
      _panel.querySelector('.lnb-tab[data-tab="editor"]').click();
    });

    // ── New Task ──
    _panel.querySelector('#lnb-btn-new-task').addEventListener('click', () => {
      if (!_activeProtocol) { _showNotificationToast({ title: 'Sin protocolo', message: 'Selecciona un protocolo primero', type: 'info' }); return; }
      _showTaskModal();
    });

    _panel.querySelector('#lnb-task-confirm').addEventListener('click', () => {
      const title = _panel.querySelector('#lnb-task-title-inp').value.trim();
      if (!title || !_activeProtocol) return;
      const task = createTask(_activeProtocol.id, title, {
        description: _panel.querySelector('#lnb-task-desc-inp').value.trim(),
        priority: _panel.querySelector('#lnb-task-priority-inp').value,
        due_date: _panel.querySelector('#lnb-task-due-inp').value || null,
        assignee: _panel.querySelector('#lnb-task-assignee-inp').value.trim()
          ? { name: _panel.querySelector('#lnb-task-assignee-inp').value.trim() }
          : null,
      });
      _activeProtocol.tasks.push(task);
      _hideModal('lnb-task-modal-overlay');
      _renderKanban();
      _saveActiveProtocol();
    });
    _panel.querySelector('#lnb-task-cancel').addEventListener('click', () => _hideModal('lnb-task-modal-overlay'));
    _panel.querySelector('#lnb-task-modal-close').addEventListener('click', () => _hideModal('lnb-task-modal-overlay'));

    // ── Signature ──
    _panel.querySelector('#lnb-btn-sign').addEventListener('click', () => {
      if (!_activeProtocol) { _showNotificationToast({ title: 'Sin protocolo', message: 'Selecciona un protocolo primero', type: 'info' }); return; }
      _showSignatureModal();
    });

    _panel.querySelector('#lnb-sig-confirm').addEventListener('click', async () => {
      const role = _panel.querySelector('#lnb-sig-role').value;
      const meaning = _panel.querySelector('#lnb-sig-meaning').value.trim();
      const passphrase = _panel.querySelector('#lnb-sig-passphrase').value;
      try {
        await signProtocol(_activeProtocol, role, meaning, passphrase);
        _hideModal('lnb-sig-modal-overlay');
        _panel.querySelector('#lnb-sig-passphrase').value = '';
      } catch (err) {
        _showNotificationToast({ title: 'Error de firma', message: err.message, type: 'experiment-failed' });
      }
    });
    _panel.querySelector('#lnb-sig-cancel').addEventListener('click', () => { _panel.querySelector('#lnb-sig-passphrase').value = ''; _hideModal('lnb-sig-modal-overlay'); });
    _panel.querySelector('#lnb-sig-modal-close').addEventListener('click', () => { _panel.querySelector('#lnb-sig-passphrase').value = ''; _hideModal('lnb-sig-modal-overlay'); });

    // ── Verify all signatures ──
    _panel.querySelector('#lnb-btn-verify-all').addEventListener('click', async () => {
      if (!_activeProtocol) return;
      for (const sig of _activeProtocol.signatures) {
        const result = await verifySignature(_activeProtocol, sig.id);
        const el = _panel.querySelector(`.lnb-sig-card[data-sig-id="${sig.id}"] .lnb-sig-verify-result`);
        if (el) {
          el.textContent = result.valid ? '✅ Verificada' : `❌ ${result.reason}`;
          el.className = `lnb-sig-verify-result ${result.valid ? 'lnb-sig-valid' : 'lnb-sig-invalid'}`;
        }
      }
    });

    // ── §5b Compliance: Change Request modal ──
    const crReason = _panel.querySelector('#lnb-cr-reason');
    const crCount = _panel.querySelector('#lnb-cr-reason-count');
    crReason.addEventListener('input', () => {
      crCount.textContent = `${crReason.value.trim().length} / ${MIN_CHANGE_REASON}`;
      crCount.style.color = crReason.value.trim().length >= MIN_CHANGE_REASON ? '#3fb950' : '#d29922';
    });
    _panel.querySelector('#lnb-btn-open-cr').addEventListener('click', () => {
      if (!_activeProtocol) return;
      crReason.value = '';
      crCount.textContent = `0 / ${MIN_CHANGE_REASON}`;
      crCount.style.color = '#d29922';
      _panel.querySelector('#lnb-cr-scope').value = 'minor-edit';
      _panel.querySelector('#lnb-cr-role').value = 'author';
      _showModal('lnb-cr-modal-overlay');
    });
    _panel.querySelector('#lnb-cr-cancel').addEventListener('click', () => _hideModal('lnb-cr-modal-overlay'));
    _panel.querySelector('#lnb-cr-modal-close').addEventListener('click', () => _hideModal('lnb-cr-modal-overlay'));
    _panel.querySelector('#lnb-cr-confirm').addEventListener('click', async () => {
      try {
        await openChangeRequest(_activeProtocol, {
          reason: crReason.value,
          scope:  _panel.querySelector('#lnb-cr-scope').value,
          role:   _panel.querySelector('#lnb-cr-role').value,
        });
        _hideModal('lnb-cr-modal-overlay');
        // Refresh editor lock state
        _panel.querySelector('#lnb-proto-version').textContent = `v${_activeProtocol.version}`;
        _panel.querySelector('#lnb-proto-status').textContent = _activeProtocol.status;
        _panel.querySelector('#lnb-proto-status').className = `lnb-badge lnb-status-${_activeProtocol.status}`;
        _panel.querySelector('#lnb-proto-status-select').value = _activeProtocol.status;
        _renderSections();
        _renderHistory();
        _showNotificationToast({ title: 'Solicitud de Cambio abierta', message: `Versión ahora v${_activeProtocol.version} · estado draft`, type: 'protocol-updated' });
      } catch (err) {
        _showNotificationToast({ title: 'No se pudo abrir CR', message: err.message, type: 'experiment-failed' });
      }
    });

    _panel.querySelector('#lnb-btn-close-cr').addEventListener('click', async () => {
      if (!_activeProtocol) return;
      const resolution = prompt('Resolución / cierre de la Solicitud de Cambio (mín. 5 caracteres):');
      if (!resolution) return;
      try {
        await closeChangeRequest(_activeProtocol, { resolution });
        _showNotificationToast({ title: 'CR cerrada', message: 'Resolución registrada en el audit trail.', type: 'protocol-updated' });
      } catch (err) {
        _showNotificationToast({ title: 'Error', message: err.message, type: 'experiment-failed' });
      }
    });

    // ── §5b Compliance: Validation Evidence modal ──
    const evFile = _panel.querySelector('#lnb-ev-file');
    const evFileInfo = _panel.querySelector('#lnb-ev-file-info');
    evFile.addEventListener('change', () => {
      const f = evFile.files?.[0];
      evFileInfo.textContent = f ? `${f.name} · ${(f.size / 1024).toFixed(1)} KB` : 'Sin archivo seleccionado.';
    });
    _panel.querySelector('#lnb-btn-add-evidence').addEventListener('click', () => {
      if (!_activeProtocol) {
        _showNotificationToast({ title: 'Sin protocolo', message: 'Selecciona un protocolo primero.', type: 'experiment-failed' });
        return;
      }
      _panel.querySelector('#lnb-ev-type').value = 'OQ';
      _panel.querySelector('#lnb-ev-title').value = '';
      _panel.querySelector('#lnb-ev-description').value = '';
      evFile.value = '';
      evFileInfo.textContent = 'Sin archivo seleccionado.';
      _showModal('lnb-ev-modal-overlay');
    });
    _panel.querySelector('#lnb-ev-cancel').addEventListener('click', () => _hideModal('lnb-ev-modal-overlay'));
    _panel.querySelector('#lnb-ev-modal-close').addEventListener('click', () => _hideModal('lnb-ev-modal-overlay'));
    _panel.querySelector('#lnb-ev-confirm').addEventListener('click', async () => {
      try {
        await addValidationEvidence(_activeProtocol, {
          type:        _panel.querySelector('#lnb-ev-type').value,
          title:       _panel.querySelector('#lnb-ev-title').value,
          description: _panel.querySelector('#lnb-ev-description').value,
          file:        evFile.files?.[0] || null,
        });
        _hideModal('lnb-ev-modal-overlay');
        _showNotificationToast({ title: 'Evidencia registrada', message: 'Hash SHA-256 calculado y firmado.', type: 'protocol-updated' });
      } catch (err) {
        _showNotificationToast({ title: 'Error registrando evidencia', message: err.message, type: 'experiment-failed' });
      }
    });

    // ── Notifications ──
    _panel.querySelector('#lnb-btn-mark-all-read').addEventListener('click', () => markAllRead());

    // ── Modal overlay close ──
    _panel.querySelector('#lnb-modal-overlay').addEventListener('click', e => {
      if (e.target === e.currentTarget) _hideModal('lnb-modal-overlay');
    });
    _panel.querySelector('#lnb-modal-close').addEventListener('click', () => _hideModal('lnb-modal-overlay'));
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8c — RENDER HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  async function _openProtocol(proto) {
    _activeProtocol = proto;
    _ensureProtocolNotebook(proto);
    _ensureInstrumentData(proto);
    const authorship = _ensureAuthorshipModel(proto);
    _panel.querySelector('#lnb-editor-placeholder').style.display = 'none';
    _panel.querySelector('#lnb-editor-main').style.display = 'flex';
    _panel.querySelector('#lnb-notebook-placeholder').style.display = 'none';
    _panel.querySelector('#lnb-notebook-main').style.display = 'flex';
    _panel.querySelector('#lnb-instrument-placeholder').style.display = 'none';
    _panel.querySelector('#lnb-instrument-main').style.display = 'flex';

    _panel.querySelector('#lnb-proto-title').value = proto.title;
    _panel.querySelector('#lnb-proto-version').textContent = `v${proto.version}`;
    _panel.querySelector('#lnb-proto-status').textContent = proto.status;
    _panel.querySelector('#lnb-proto-status').className = `lnb-badge lnb-status-${proto.status}`;
    _panel.querySelector('#lnb-proto-author').textContent = proto.author.name;
    _panel.querySelector('#lnb-proto-status-select').value = proto.status;

    // Metadata
    _panel.querySelector('#lnb-meta-organism').value = proto.metadata.organism || '';
    _panel.querySelector('#lnb-meta-lab').value = proto.metadata.lab_name || '';
    _panel.querySelector('#lnb-meta-bsl').value = proto.metadata.biosafety_level || '1';
    _panel.querySelector('#lnb-meta-project').value = proto.metadata.project_code || '';
    _panel.querySelector('#lnb-meta-tags').value = (proto.metadata.tags || []).join(', ');
    _panel.querySelector('#lnb-author-name').value = proto.author.name || '';
    _panel.querySelector('#lnb-author-email').value = proto.author.email || '';
    _panel.querySelector('#lnb-author-orcid').value = proto.author.orcid || '';
    _panel.querySelector('#lnb-author-affiliation').value = proto.author.affiliation || '';
    _panel.querySelector('#lnb-paper-authors').value = proto.notebook?.paperDraft?.authors || _derivePaperAuthors(proto);
    _panel.querySelector('#lnb-doi-prefix').value = authorship.doi.prefix || '';
    _panel.querySelector('#lnb-doi-repository').value = authorship.doi.repository || '';
    _panel.querySelector('#lnb-doi-concept').value = authorship.doi.conceptDoi || '';
    _panel.querySelector('#lnb-doi-landing').value = authorship.doi.landingPage || '';

    _renderSections();
    _renderAuthorship();
    _renderNotebook();
    _renderInstrumentPanel();
    _safeRenderLimsPanel();
    _renderHistory();
    _renderKanban();
    _renderSignatureList();

    _panel.querySelector('#lnb-task-proto-label').textContent = `📋 ${proto.title}`;

    // Switch to editor tab
    _panel.querySelector('.lnb-tab[data-tab="editor"]').click();
  }

  function _renderSearchResults(results) {
    const el = _panel?.querySelector('#lnb-protocol-list');
    if (!el) return;
    if (!results.length) {
      el.innerHTML = '<p class="lnb-muted">Sin resultados en Experiments, Protocols, Parts, Results, Measurements o Notes.</p>';
      return;
    }
    el.innerHTML = results.map(item => `
      <div class="lnb-proto-item lnb-search-hit" data-protocol-id="${item.protocolId}">
        <div class="lnb-proto-item-top">
          <span class="lnb-proto-item-title">${_escapeHTML(item.title || item.entityId)}</span>
          <span class="lnb-badge">${_escapeHTML(item.entityType)}</span>
        </div>
        <div class="lnb-proto-item-meta">
          <span>${_escapeHTML(item.protocolId || '')}</span>
        </div>
        <div style="font-size:12px;color:#8b949e;line-height:1.5;">${item.snippet || ''}</div>
        <div class="lnb-proto-item-actions">
          <button class="lnb-btn lnb-btn-sm lnb-search-open">Abrir protocolo</button>
        </div>
      </div>
    `).join('');

    el.querySelectorAll('.lnb-search-open').forEach(btn => {
      btn.addEventListener('click', async e => {
        const protocolId = e.target.closest('.lnb-search-hit').dataset.protocolId;
        let proto = _protocols.find(item => item.id === protocolId);
        if (!proto && _hasExperimentalDb()) {
          proto = await _sqliteGetProtocol(protocolId);
          if (proto && !_protocols.find(item => item.id === proto.id)) {
            _protocols.push(proto);
          }
        }
        if (proto) _openProtocol(proto);
      });
    });
  }

  function _renderProtocolList() {
    const el = _panel?.querySelector('#lnb-protocol-list');
    if (!el) return;

    if (_protocols.length === 0) {
      el.innerHTML = '<p class="lnb-muted">No hay protocolos. Crea uno nuevo o usa una plantilla.</p>';
      return;
    }

    el.innerHTML = _protocols.map(p => `
      <div class="lnb-proto-item" data-id="${p.id}">
        <div class="lnb-proto-item-top">
          <span class="lnb-proto-item-title">${_escapeHTML(p.title)}</span>
          <span class="lnb-badge lnb-status-${p.status}">${p.status}</span>
        </div>
        <div class="lnb-proto-item-meta">
          <span>v${p.version}</span>
          <span>•</span>
          <span>${p.author.name}</span>
          <span>•</span>
          <span>${_timeAgo(p.metadata.updated_at)}</span>
          <span>•</span>
          <span>${p.sections.length} secciones</span>
          <span>•</span>
          <span>${_ensureProtocolNotebook(p).cells.length} celdas</span>
          <span>•</span>
          <span>${p.tasks?.length || 0} tareas</span>
          <span>•</span>
          <span>${p.signatures?.length || 0} firmas</span>
        </div>
        <div class="lnb-proto-item-actions">
          <button class="lnb-btn lnb-btn-sm lnb-proto-open">Abrir</button>
          <button class="lnb-btn lnb-btn-sm lnb-proto-delete">🗑️</button>
        </div>
      </div>
    `).join('');

    // Bind open/delete
    el.querySelectorAll('.lnb-proto-open').forEach(btn => {
      btn.addEventListener('click', e => {
        const id = e.target.closest('.lnb-proto-item').dataset.id;
        const proto = _protocols.find(p => p.id === id);
        if (proto) _openProtocol(proto);
      });
    });
    el.querySelectorAll('.lnb-proto-delete').forEach(btn => {
      btn.addEventListener('click', e => {
        const id = e.target.closest('.lnb-proto-item').dataset.id;
        const proto = _protocols.find(p => p.id === id);
        if (proto && confirm(`¿Eliminar "${proto.title}"? Esta acción no se puede deshacer.`)) {
          deleteProtocol(id);
        }
      });
    });
  }

  function _renderSections() {
    if (!_activeProtocol || !_panel) return;
    const container = _panel.querySelector('#lnb-sections-container');
    if (!container) return;

    const sections = _activeProtocol.sections.sort((a, b) => a.order - b.order);
    const locked = isProtocolLocked(_activeProtocol) && !_getOpenChangeRequest(_activeProtocol);

    // Reflect lock state on global edit controls
    const addBtn = _panel.querySelector('#lnb-btn-add-section');
    if (addBtn) addBtn.disabled = locked;
    const saveBtn = _panel.querySelector('#lnb-btn-save');
    if (saveBtn) saveBtn.disabled = locked;

    const lockBanner = locked
      ? `<div class="lnb-lock-banner">🔒 Protocolo bloqueado (v${_activeProtocol.version} · ${_activeProtocol.status}). Abre una Solicitud de Cambio en <b>Firmas → Cumplimiento</b> para editar.</div>`
      : '';

    container.innerHTML = lockBanner + sections.map((sec, idx) => `
      <div class="lnb-section ${locked ? 'lnb-section-locked' : ''}" data-section-id="${sec.id}">
        <div class="lnb-section-header">
          <div class="lnb-section-drag">☰</div>
          <input class="lnb-input lnb-section-title-inp" value="${_escapeHTML(sec.title)}" data-field="title" ${locked ? 'readonly' : ''}/>
          <select class="lnb-select lnb-section-type-select" data-field="type" ${locked ? 'disabled' : ''}>
            ${SECTION_TYPES.map(t => `<option value="${t}" ${t === sec.type ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
          <span class="lnb-section-updated">${_timeAgo(sec.updated_at)}</span>
          ${sec.locked_by ? `<span class="lnb-section-lock">🔒 ${_escapeHTML(sec.locked_by)}</span>` : ''}
          <button class="lnb-btn lnb-btn-sm lnb-section-remove" data-idx="${idx}" ${locked ? 'disabled' : ''}>✕</button>
        </div>
        <textarea class="lnb-textarea lnb-section-content" data-field="content" rows="8" ${locked ? 'readonly' : ''}
          placeholder="Escribe aquí el contenido de la sección…">${_escapeHTML(sec.content)}</textarea>
      </div>
    `).join('');

    // Bind section events
    container.querySelectorAll('.lnb-section').forEach(el => {
      const secId = el.dataset.sectionId;

      const _guard = (action) => {
        try { _assertWritable(_activeProtocol, action); return true; }
        catch (err) {
          _showNotificationToast({ title: 'Edición bloqueada', message: err.message, type: 'experiment-failed' });
          return false;
        }
      };

      el.querySelector('.lnb-section-title-inp').addEventListener('change', e => {
        if (!_guard('renombrar la sección')) { _renderSections(); return; }
        const sec = _activeProtocol.sections.find(s => s.id === secId);
        if (sec) { sec.title = e.target.value; sec.updated_at = _now(); }
      });

      el.querySelector('.lnb-section-type-select').addEventListener('change', e => {
        if (!_guard('cambiar el tipo de sección')) { _renderSections(); return; }
        const sec = _activeProtocol.sections.find(s => s.id === secId);
        if (sec) { sec.type = e.target.value; sec.updated_at = _now(); }
      });

      el.querySelector('.lnb-section-content').addEventListener('input', e => {
        if (!_guard('editar el contenido')) { _renderSections(); return; }
        const sec = _activeProtocol.sections.find(s => s.id === secId);
        if (sec) { sec.content = e.target.value; sec.updated_at = _now(); }
      });

      el.querySelector('.lnb-section-remove')?.addEventListener('click', () => {
        if (!_guard('eliminar la sección')) return;
        _activeProtocol.sections = _activeProtocol.sections.filter(s => s.id !== secId);
        _renderSections();
      });
    });
  }

  function _renderAuthorship() {
    if (!_activeProtocol || !_panel) return;
    const authorship = _ensureAuthorshipModel(_activeProtocol);
    refreshCircuitComponentIndex(_activeProtocol);

    const contributorList = _panel.querySelector('#lnb-contributor-list');
    const contributionList = _panel.querySelector('#lnb-contribution-list');
    const contributorSelect = _panel.querySelector('#lnb-contribution-contributor');
    const componentOptions = _panel.querySelector('#lnb-component-options');
    const doiSummary = _panel.querySelector('#lnb-doi-summary');
    const doiRecordList = _panel.querySelector('#lnb-doi-record-list');

    if (!contributorList || !contributionList || !contributorSelect || !componentOptions || !doiSummary || !doiRecordList) return;

    contributorList.innerHTML = authorship.contributors.map(contributor => {
      const assignedRoles = [...new Set(authorship.assignments.filter(item => item.contributorId === contributor.id).map(item => item.role))];
      return `
        <div class="lnb-credit-card">
          <div class="lnb-credit-card-top">
            <span class="lnb-credit-name">${_escapeHTML(contributor.name)}</span>
            ${contributor.isPrimary ? '<span class="lnb-badge lnb-credit-primary">primary</span>' : ''}
          </div>
          <div class="lnb-credit-card-meta">
            ${contributor.email ? `<span>${_escapeHTML(contributor.email)}</span>` : '<span>Sin email</span>'}
            ${contributor.affiliation ? `<span>• ${_escapeHTML(contributor.affiliation)}</span>` : ''}
          </div>
          <div class="lnb-credit-card-meta">
            ${contributor.orcid ? `<span class="lnb-credit-orcid">${_escapeHTML(contributor.orcid)}</span>` : '<span>Sin ORCID</span>'}
            ${assignedRoles.length ? `<span>• ${_escapeHTML(assignedRoles.join(', '))}</span>` : ''}
          </div>
          <div class="lnb-credit-card-actions">
            ${contributor.orcid ? `<button class="lnb-btn lnb-btn-sm lnb-open-orcid" data-orcid-url="${_orcidUrl(contributor.orcid)}">ORCID</button>` : ''}
            ${!contributor.isPrimary ? `<button class="lnb-btn lnb-btn-sm lnb-remove-contributor" data-contributor-id="${contributor.id}">Quitar</button>` : ''}
          </div>
        </div>
      `;
    }).join('') || '<p class="lnb-muted">Sin contribuyentes adicionales.</p>';

    contributorSelect.innerHTML = authorship.contributors.map(contributor => `
      <option value="${contributor.id}">${_escapeHTML(contributor.name)}</option>
    `).join('');

    contributionList.innerHTML = authorship.assignments.map(assignment => {
      const contributor = authorship.contributors.find(item => item.id === assignment.contributorId);
      return `
        <div class="lnb-credit-card">
          <div class="lnb-credit-card-top">
            <span class="lnb-credit-name">${_escapeHTML(assignment.component || 'Diseño general')}</span>
            <span class="lnb-badge">${_escapeHTML(assignment.role)}</span>
          </div>
          <div class="lnb-credit-card-meta">${_escapeHTML(contributor?.name || 'Contribuyente desconocido')}</div>
          ${assignment.notes ? `<div class="lnb-credit-card-notes">${_escapeHTML(assignment.notes)}</div>` : ''}
          <div class="lnb-credit-card-actions">
            <button class="lnb-btn lnb-btn-sm lnb-remove-assignment" data-assignment-id="${assignment.id}">Quitar</button>
          </div>
        </div>
      `;
    }).join('') || '<p class="lnb-muted">Sin atribuciones registradas.</p>';

    componentOptions.innerHTML = authorship.componentIndex.map(component => `<option value="${_escapeAttribute(component)}"></option>`).join('');

    const latestRecord = authorship.doi.versionRecords.find(item => item.version === _activeProtocol.version) || authorship.doi.versionRecords[authorship.doi.versionRecords.length - 1];
    doiSummary.textContent = latestRecord ? `${latestRecord.status} · ${latestRecord.doi}` : 'Sin DOI registrado todavía.';

    doiRecordList.innerHTML = authorship.doi.versionRecords.slice().reverse().map(record => `
      <div class="lnb-credit-card">
        <div class="lnb-credit-card-top">
          <span class="lnb-credit-name">v${_escapeHTML(record.version)}</span>
          <span class="lnb-badge">${_escapeHTML(record.status)}</span>
        </div>
        <div class="lnb-credit-card-meta">${_escapeHTML(record.doi)}</div>
        <div class="lnb-credit-card-meta">${_escapeHTML(record.repository || 'Repositorio local')}${record.landingPage ? ` • ${_escapeHTML(record.landingPage)}` : ''}</div>
      </div>
    `).join('') || '<p class="lnb-muted">Aún no hay versiones DOI registradas.</p>';
  }

  function _renderNotebookOutput(cell) {
    if (!cell.output) return '<div class="lnb-muted">Sin salida todavía.</div>';
    if (cell.output.type === 'error') {
      return `<div class="lnb-notebook-output-error">${_escapeHTML(cell.output.message)}</div>`;
    }
    const summary = cell.output.summary || {};
    const figures = cell.output.figures || [];
    return `
      <div class="lnb-notebook-output-summary">
        <div class="lnb-notebook-metric"><span>Circuit</span><strong>${_escapeHTML(summary.circuit || '—')}</strong></div>
        <div class="lnb-notebook-metric"><span>Tiempo final</span><strong>${_escapeHTML(summary.finalTimeMin || '0')} min</strong></div>
        <div class="lnb-notebook-metric"><span>mRNA final</span><strong>${_escapeHTML(summary.finalMRNAnM || '0')} nM</strong></div>
        <div class="lnb-notebook-metric"><span>Proteína final</span><strong>${_escapeHTML(summary.finalProteinNM || '0')} nM</strong></div>
        <div class="lnb-notebook-metric"><span>Fluorescencia</span><strong>${_escapeHTML(summary.finalFluorescence || '0')}</strong></div>
        <div class="lnb-notebook-metric"><span>Equilibrios</span><strong>${_escapeHTML(String(summary.equilibria || 0))}</strong></div>
      </div>
      ${figures.map(fig => `
        <figure class="lnb-notebook-figure">
          <img src="${fig.dataUrl}" alt="${_escapeAttribute(fig.title)}" />
          <figcaption>${_escapeHTML(fig.title)} — ${_escapeHTML(fig.caption || '')}</figcaption>
        </figure>
      `).join('')}
    `;
  }

  function _bindNotebookCellEvents(container) {
    container.querySelectorAll('.lnb-cell').forEach(cellEl => {
      const cellId = cellEl.dataset.cellId;
      const cell = _findNotebookCell(cellId);
      if (!cell) return;

      cellEl.querySelector('.lnb-cell-type').addEventListener('change', e => {
        cell.type = e.target.value;
        cell.updated_at = _now();
        if (cell.type === 'simulation' && !cell.source.trim()) cell.source = 'mode: ode';
        _renderNotebook();
      });

      cellEl.querySelector('.lnb-cell-title').addEventListener('input', e => {
        cell.title = e.target.value;
        cell.updated_at = _now();
      });

      cellEl.querySelector('.lnb-cell-source').addEventListener('input', e => {
        cell.source = e.target.value;
        cell.updated_at = _now();
        if (cell.type === 'markdown') {
          const preview = cellEl.querySelector('.lnb-notebook-markdown-preview');
          if (preview) preview.innerHTML = _renderMarkdownToHTML(cell.source);
        }
      });

      cellEl.querySelector('.lnb-cell-run')?.addEventListener('click', async () => {
        await runNotebookCell(_activeProtocol, cellId);
        _renderNotebook();
        _saveActiveProtocol();
      });

      cellEl.querySelector('.lnb-cell-delete')?.addEventListener('click', () => {
        const notebook = _ensureProtocolNotebook(_activeProtocol);
        notebook.cells = notebook.cells.filter(item => item.id !== cellId);
        notebook.updated_at = _now();
        _renderNotebook();
      });

      cellEl.querySelector('.lnb-cell-up')?.addEventListener('click', () => {
        const notebook = _ensureProtocolNotebook(_activeProtocol);
        const idx = notebook.cells.findIndex(item => item.id === cellId);
        if (idx <= 0) return;
        [notebook.cells[idx - 1], notebook.cells[idx]] = [notebook.cells[idx], notebook.cells[idx - 1]];
        notebook.updated_at = _now();
        _renderNotebook();
      });

      cellEl.querySelector('.lnb-cell-down')?.addEventListener('click', () => {
        const notebook = _ensureProtocolNotebook(_activeProtocol);
        const idx = notebook.cells.findIndex(item => item.id === cellId);
        if (idx < 0 || idx >= notebook.cells.length - 1) return;
        [notebook.cells[idx + 1], notebook.cells[idx]] = [notebook.cells[idx], notebook.cells[idx + 1]];
        notebook.updated_at = _now();
        _renderNotebook();
      });
    });
  }

  function _renderNotebook() {
    if (!_activeProtocol || !_panel) return;
    const notebook = _ensureProtocolNotebook(_activeProtocol);
    const container = _panel.querySelector('#lnb-notebook-cells');
    if (!container) return;

    _panel.querySelector('#lnb-notebook-meta').textContent = `${notebook.cells.length} celdas · ${notebook.executionCount || 0} ejecuciones`;

    container.innerHTML = notebook.cells.map((cell, index) => `
      <section class="lnb-cell" data-cell-id="${cell.id}">
        <div class="lnb-cell-header">
          <div class="lnb-cell-pill">${index + 1}</div>
          <input class="lnb-input lnb-cell-title" value="${_escapeAttribute(cell.title)}" />
          <select class="lnb-select lnb-cell-type">
            ${NOTEBOOK_CELL_TYPES.map(type => `<option value="${type}" ${type === cell.type ? 'selected' : ''}>${type}</option>`).join('')}
          </select>
          <span class="lnb-cell-meta">${cell.executionCount != null ? `run #${cell.executionCount}` : 'markdown'}</span>
          <button class="lnb-btn lnb-btn-sm lnb-cell-up">↑</button>
          <button class="lnb-btn lnb-btn-sm lnb-cell-down">↓</button>
          <button class="lnb-btn lnb-btn-sm lnb-cell-run" ${cell.type === 'markdown' ? 'disabled' : ''}>▶ Run</button>
          <button class="lnb-btn lnb-btn-sm lnb-cell-delete">✕</button>
        </div>
        <div class="lnb-cell-body">
          <textarea class="lnb-textarea lnb-cell-source" rows="${cell.type === 'markdown' ? 6 : 10}" placeholder="${cell.type === 'markdown' ? 'Write markdown narrative…' : 'Write BioScript or simulation directives…'}">${_escapeHTML(cell.source || '')}</textarea>
          ${cell.type === 'markdown'
            ? `<div class="lnb-notebook-markdown-preview">${_renderMarkdownToHTML(cell.source)}</div>`
            : `<div class="lnb-notebook-output">${_renderNotebookOutput(cell)}</div>`}
        </div>
      </section>
    `).join('');

    _bindNotebookCellEvents(container);
  }

  function _instrumentIcon(type) {
    return ({ spectrophotometer: '📈', gel: '🧫', sanger: '🧬', cfu: '🦠' }[type] || '🔬');
  }

  function _activeInstrumentItem() {
    if (!_activeProtocol) return null;
    const instrumentData = _ensureInstrumentData(_activeProtocol);
    const selected = instrumentData.items.find(item => item.id === instrumentData.activeItemId);
    return selected || instrumentData.items[0] || null;
  }

  function _syncInstrumentAttachment(proto, item) {
    if (!item?.previewFigure?.dataUrl) return;
    proto.attachments = [
      ...(proto.attachments || []).filter(att => att.origin !== `instrument:${item.id}`),
      {
        id: `${item.id}:preview`,
        origin: `instrument:${item.id}`,
        type: 'instrument-preview',
        title: item.title,
        mime: 'image/png',
        dataUrl: item.previewFigure.dataUrl,
        created_at: _now(),
      },
    ];
  }

  async function _handleInstrumentImport(kind, file) {
    if (!_activeProtocol) return;
    const engine = window.InstrumentImportEngine;
    if (!engine) {
      _showNotificationToast({ title: 'Instrumental', message: 'Instrument Import Engine no disponible.', type: 'experiment-failed' });
      return;
    }
    try {
      let item;
      if (kind === 'spectro') item = await engine.importSpectrophotometerCsv(file);
      else if (kind === 'gel') item = await engine.analyzeGelImage(file, { markerSet: '100bp' });
      else if (kind === 'ab1') item = await engine.importAb1(file, '');
      else item = await engine.importCfuCsv(file);

      const instrumentData = _ensureInstrumentData(_activeProtocol);
      instrumentData.items.unshift(item);
      instrumentData.activeItemId = item.id;
      instrumentData.updated_at = _now();
      _syncInstrumentAttachment(_activeProtocol, item);
      _renderInstrumentPanel();
      await _saveActiveProtocol();
      _panel.querySelector('.lnb-tab[data-tab="instrument"]').click();
      _showNotificationToast({ title: 'Datos instrumentales', message: `${item.title} importado correctamente`, type: 'experiment-complete' });
    } catch (err) {
      _showNotificationToast({ title: 'Importación instrumental', message: err.message || String(err), type: 'experiment-failed' });
    }
  }

  function _renderInstrumentList() {
    const listEl = _panel?.querySelector('#lnb-instrument-list');
    if (!listEl) return;
    const instrumentData = _activeProtocol ? _ensureInstrumentData(_activeProtocol) : null;
    if (!instrumentData || instrumentData.items.length === 0) {
      listEl.innerHTML = '<p class="lnb-muted">Sin datasets todavía. Importa CSV, gel, AB1 o CFU.</p>';
      return;
    }
    listEl.innerHTML = instrumentData.items.map(item => `
      <article class="lnb-instrument-item ${item.id === instrumentData.activeItemId ? 'active' : ''}" data-inst-id="${item.id}">
        <div class="lnb-instrument-item-top">
          <span class="lnb-instrument-icon">${_instrumentIcon(item.type)}</span>
          <div class="lnb-instrument-item-head">
            <div class="lnb-instrument-item-title">${_escapeHTML(item.title)}</div>
            <div class="lnb-instrument-item-meta">${_escapeHTML(item.sourceFileName || '')} • ${_timeAgo(item.created_at)}</div>
          </div>
        </div>
        <div class="lnb-instrument-item-actions">
          <span class="lnb-badge">${_escapeHTML(item.type)}</span>
          <button class="lnb-btn lnb-btn-sm lnb-inst-delete">🗑️</button>
        </div>
      </article>
    `).join('');
  }

  function _renderInstrumentDetail() {
    const detailEl = _panel?.querySelector('#lnb-instrument-detail');
    if (!detailEl) return;
    const item = _activeInstrumentItem();
    const engine = window.InstrumentImportEngine;
    if (!item || !engine) {
      detailEl.innerHTML = '<p class="lnb-muted">Selecciona un dataset instrumental.</p>';
      return;
    }

    let extra = '';
    if (item.type === 'spectrophotometer') {
      const rows = item.payload.rows || [];
      const series = item.payload.series || [];
      extra = `
        <div class="lnb-inst-block">
          <div class="lnb-section-title">Series detectadas</div>
          <div class="lnb-inst-tags">${series.map(serie => `<span class="lnb-badge">${_escapeHTML(serie.label)} · ${serie.points.length} pts</span>`).join('') || '<span class="lnb-muted">Sin series</span>'}</div>
          ${rows.length ? `<div class="lnb-inst-table-wrap"><table class="lnb-inst-table"><thead><tr><th>${_escapeHTML(item.payload.xLabel || 'X')}</th>${series.map(serie => `<th>${_escapeHTML(serie.label)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 12).map(row => `<tr><td>${_escapeHTML(String(row.x))}</td>${row.values.map(value => `<td>${value == null ? '—' : _escapeHTML(Number(value).toFixed(4))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
        </div>`;
    } else if (item.type === 'gel') {
      const presets = engine.listLadderPresets();
      extra = `
        <div class="lnb-inst-block">
          <div class="lnb-section-title">Recalibración ladder</div>
          <div class="lnb-meta-row">
            <label>Ladder lane</label>
            <select class="lnb-select" id="lnb-gel-ladder-lane">${item.payload.lanes.map((lane, idx) => `<option value="${idx}" ${idx === item.payload.ladderLaneIndex ? 'selected' : ''}>Lane ${idx + 1} (${lane.bands.length} bandas)</option>`).join('')}</select>
            <label>Marker set</label>
            <select class="lnb-select" id="lnb-gel-marker-set">${presets.map(name => `<option value="${name}" ${name === item.payload.markerSet ? 'selected' : ''}>${name}</option>`).join('')}</select>
            <button class="lnb-btn lnb-btn-sm" id="lnb-gel-recompute">Recalcular</button>
          </div>
          <div class="lnb-inst-table-wrap"><table class="lnb-inst-table"><thead><tr><th>Carril</th><th>Banda</th><th>y</th><th>Tamaño</th></tr></thead><tbody>${item.payload.lanes.flatMap((lane, laneIdx) => lane.bands.map((band, bandIdx) => `<tr><td>Lane ${laneIdx + 1}</td><td>${bandIdx + 1}</td><td>${_escapeHTML(String(Math.round(band.y)))}</td><td>${band.sizeBp ? `${_escapeHTML(String(Math.round(band.sizeBp)))} bp` : 'n/a'}</td></tr>`)).join('')}</tbody></table></div>
        </div>`;
    } else if (item.type === 'sanger') {
      const alignment = item.payload.alignment;
      extra = `
        <div class="lnb-inst-block">
          <div class="lnb-section-title">Alineación contra secuencia esperada</div>
          <textarea class="lnb-textarea" id="lnb-sanger-expected" rows="5" placeholder="Pega aquí la secuencia esperada (A/C/G/T)">${_escapeHTML(item.payload.expectedSequence || '')}</textarea>
          <div class="lnb-meta-row">
            <button class="lnb-btn lnb-btn-sm" id="lnb-sanger-realign">Alinear</button>
            <span class="lnb-muted">Secuencia observada: ${_escapeHTML(String(item.payload.observedSequence.length))} nt</span>
          </div>
          ${alignment ? `<div class="lnb-inst-alignment"><div><strong>Observed</strong><pre>${_escapeHTML(alignment.observedAligned.slice(0, 240))}</pre></div><div><strong>Expected</strong><pre>${_escapeHTML(alignment.expectedAligned.slice(0, 240))}</pre></div><div class="lnb-muted">Mismatches: ${alignment.mismatches.slice(0, 12).map(m => `${m.index + 1}:${m.observed}/${m.expected}`).join(', ') || '0'}</div></div>` : '<p class="lnb-muted">Sin alineación todavía.</p>'}
        </div>`;
    } else if (item.type === 'cfu') {
      extra = `
        <div class="lnb-inst-block">
          <div class="lnb-section-title">Conteos y CFU/mL</div>
          <div class="lnb-inst-table-wrap"><table class="lnb-inst-table"><thead><tr><th>Dilución</th><th>Colonias</th><th>Volumen (mL)</th><th>CFU/mL</th></tr></thead><tbody>${item.payload.rows.map(row => `<tr><td>${_escapeHTML(row.dilutionLabel)}</td><td>${_escapeHTML(String(row.colonies))}</td><td>${_escapeHTML(String(row.volumeMl))}</td><td>${_escapeHTML(row.cfuPerMl.toExponential(3))}</td></tr>`).join('')}</tbody></table></div>
        </div>`;
    }

    detailEl.innerHTML = `
      <div class="lnb-inst-detail-head">
        <div>
          <h3 class="lnb-inst-title">${_instrumentIcon(item.type)} ${_escapeHTML(item.title)}</h3>
          <div class="lnb-inst-subtitle">${_escapeHTML(item.sourceFileName || '')} • ${_escapeHTML(item.type)}</div>
        </div>
      </div>
      ${engine.renderInstrumentSummaryHtml(item)}
      ${item.previewFigure?.dataUrl ? `<figure class="lnb-notebook-figure"><img src="${item.previewFigure.dataUrl}" alt="${_escapeAttribute(item.title)}"/><figcaption>${_escapeHTML(item.previewFigure.caption || '')}</figcaption></figure>` : ''}
      ${extra}
    `;
  }

  function _bindInstrumentEvents() {
    const instrumentData = _activeProtocol ? _ensureInstrumentData(_activeProtocol) : null;
    const listEl = _panel?.querySelector('#lnb-instrument-list');
    if (!listEl || !instrumentData) return;

    listEl.querySelectorAll('.lnb-instrument-item').forEach(el => {
      el.addEventListener('click', e => {
        if (e.target.closest('.lnb-inst-delete')) return;
        instrumentData.activeItemId = el.dataset.instId;
        _renderInstrumentPanel();
      });
    });

    listEl.querySelectorAll('.lnb-inst-delete').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        const id = e.target.closest('.lnb-instrument-item').dataset.instId;
        instrumentData.items = instrumentData.items.filter(item => item.id !== id);
        if (instrumentData.activeItemId === id) instrumentData.activeItemId = instrumentData.items[0]?.id || null;
        _activeProtocol.attachments = (_activeProtocol.attachments || []).filter(att => att.origin !== `instrument:${id}`);
        instrumentData.updated_at = _now();
        _renderInstrumentPanel();
        await _saveActiveProtocol();
      });
    });

    const activeItem = _activeInstrumentItem();
    if (activeItem?.type === 'gel') {
      _panel.querySelector('#lnb-gel-recompute')?.addEventListener('click', async () => {
        try {
          await window.InstrumentImportEngine.recalibrateGelItem(activeItem, {
            ladderLaneIndex: Number(_panel.querySelector('#lnb-gel-ladder-lane')?.value || 0),
            markerSet: _panel.querySelector('#lnb-gel-marker-set')?.value || activeItem.payload.markerSet,
          });
          _syncInstrumentAttachment(_activeProtocol, activeItem);
          _renderInstrumentPanel();
          await _saveActiveProtocol();
        } catch (err) {
          _showNotificationToast({ title: 'Gel', message: err.message || String(err), type: 'experiment-failed' });
        }
      });
    }

    if (activeItem?.type === 'sanger') {
      _panel.querySelector('#lnb-sanger-realign')?.addEventListener('click', async () => {
        try {
          window.InstrumentImportEngine.realignAb1(activeItem, _panel.querySelector('#lnb-sanger-expected')?.value || '');
          _syncInstrumentAttachment(_activeProtocol, activeItem);
          _renderInstrumentPanel();
          await _saveActiveProtocol();
        } catch (err) {
          _showNotificationToast({ title: 'Sanger', message: err.message || String(err), type: 'experiment-failed' });
        }
      });
    }
  }

  function _renderInstrumentPanel() {
    if (!_activeProtocol || !_panel) return;
    const instrumentData = _ensureInstrumentData(_activeProtocol);
    const metaEl = _panel.querySelector('#lnb-instrument-meta');
    if (metaEl) metaEl.textContent = `${instrumentData.items.length} datasets instrumentales`;
    _renderInstrumentList();
    _renderInstrumentDetail();
    _bindInstrumentEvents();
  }

  async function _loadLimsData(options = {}) {
    if (!_hasExperimentalDb()) return;
    const dashboard = await _sqliteInventoryDashboard(30);
    _limsState.batches = dashboard.batches || [];
    _limsState.alerts = dashboard.alerts || [];
    _limsState.summary = dashboard.summary || null;

    const preferredId = options.focusBatchId !== undefined
      ? options.focusBatchId
      : (_limsState.activeBatchId && _limsState.batches.some(item => item.id === _limsState.activeBatchId)
        ? _limsState.activeBatchId
        : (_limsState.batches[0]?.id || null));

    _limsState.activeBatchId = preferredId;
    if (_limsState.activeBatchId) {
      await _loadLimsTraceability(_limsState.activeBatchId, !!options.forceTraceability);
    }
  }

  async function _safeLoadLimsData(options = {}) {
    try {
      await _loadLimsData(options);
    } catch (error) {
      _log(`LIMS load failed: ${error.message}`);
      _limsState.batches = [];
      _limsState.alerts = [];
      _limsState.summary = { totalBatches: 0, dna: 0, cells: 0, reagents: 0, expiringSoon: 0, expired: 0, depleted: 0 };
      _limsState.activeBatchId = null;
    }
  }

  async function _loadLimsTraceability(batchId, force = false) {
    if (!batchId || !_hasExperimentalDb()) return null;
    if (!force && _limsState.traceability[batchId]) return _limsState.traceability[batchId];
    const traceability = await _sqliteInventoryTraceability(batchId);
    _limsState.traceability[batchId] = traceability;
    return traceability;
  }

  function _activeLimsBatch() {
    return _limsState.batches.find(item => item.id === _limsState.activeBatchId) || null;
  }

  function _filteredLimsBatches() {
    const query = String(_limsState.query || '').trim().toLowerCase();
    return _limsState.batches.filter(batch => {
      if (_limsState.stockType && batch.stockType !== _limsState.stockType) return false;
      if (_limsState.alertOnly && batch.alert?.severity === 'ok') return false;
      if (!query) return true;
      const haystack = [
        batch.name,
        batch.batchCode,
        batch.supplier,
        batch.catalogNumber,
        batch.storageLocation,
        batch.notes,
      ].join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }

  function _formatLimsDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString();
  }

  function _toDateInputValue(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
  }

  function _formatQuantity(value, unit) {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return '—';
    const short = Math.abs(num) >= 100 ? num.toFixed(1) : Math.abs(num) >= 10 ? num.toFixed(2) : num.toFixed(3);
    return `${Number(short)}${unit ? ` ${unit}` : ''}`;
  }

  function _limsSeverityClass(batch) {
    return batch?.alert?.severity || 'ok';
  }

  function _renderLimsSummaryCards() {
    const summary = _limsState.summary || { totalBatches: 0, dna: 0, cells: 0, reagents: 0, expiringSoon: 0, expired: 0, depleted: 0 };
    return `
      <div class="lnb-lims-summary-grid">
        <div class="lnb-inst-card"><span>Batches</span><strong>${summary.totalBatches || 0}</strong></div>
        <div class="lnb-inst-card"><span>DNA / Células / Reactivos</span><strong>${summary.dna || 0} / ${summary.cells || 0} / ${summary.reagents || 0}</strong></div>
        <div class="lnb-inst-card"><span>Alertas</span><strong>${(summary.expiringSoon || 0) + (summary.expired || 0)}</strong></div>
        <div class="lnb-inst-card"><span>Agotados</span><strong>${summary.depleted || 0}</strong></div>
      </div>
    `;
  }

  function _renderLimsAlertStrip() {
    if (!_limsState.alerts.length) {
      return '<div class="lnb-lims-alert-strip"><span class="lnb-muted">Sin alertas de caducidad ni agotamiento.</span></div>';
    }
    return `
      <div class="lnb-lims-alert-strip">
        ${_limsState.alerts.slice(0, 5).map(batch => `
          <div class="lnb-lims-alert-pill ${_limsSeverityClass(batch)}">
            <strong>${_escapeHTML(batch.name)}</strong>
            <span>${_escapeHTML(batch.alert.label)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  function _renderLimsBatchForm(batch) {
    const active = batch || {};
    const canUseProtocol = !!_activeProtocol;
    return `
      <div class="lnb-inst-block">
        <div class="lnb-section-title">${batch ? 'Editar stock' : 'Nuevo stock'}</div>
        <div class="lnb-inline-grid lnb-lims-form-grid">
          <select class="lnb-select" id="lnb-lims-stock-type">
            <option value="dna" ${active.stockType === 'dna' ? 'selected' : ''}>DNA</option>
            <option value="cells" ${active.stockType === 'cells' ? 'selected' : ''}>Células</option>
            <option value="reagent" ${(active.stockType || 'reagent') === 'reagent' ? 'selected' : ''}>Reactivo</option>
          </select>
          <input class="lnb-input" id="lnb-lims-name" placeholder="Nombre del stock" value="${_escapeAttribute(active.name || '')}" />
          <input class="lnb-input" id="lnb-lims-batch-code" placeholder="Código de batch/lote" value="${_escapeAttribute(active.batchCode || '')}" />
          <select class="lnb-select" id="lnb-lims-status">
            <option value="active" ${(!active.status || active.status === 'active') ? 'selected' : ''}>Activo</option>
            <option value="discarded" ${active.status === 'discarded' ? 'selected' : ''}>Descartado</option>
            <option value="archived" ${active.status === 'archived' ? 'selected' : ''}>Archivado</option>
          </select>
          <input class="lnb-input" id="lnb-lims-qty-initial" type="number" step="0.001" placeholder="Cantidad inicial" value="${_escapeAttribute(active.quantityInitial ?? '')}" />
          <input class="lnb-input" id="lnb-lims-qty-available" type="number" step="0.001" placeholder="Cantidad disponible" value="${_escapeAttribute(active.quantityAvailable ?? '')}" />
          <input class="lnb-input" id="lnb-lims-qty-unit" placeholder="Unidad (µL, mL, viales...)" value="${_escapeAttribute(active.quantityUnit || '')}" />
          <input class="lnb-input" id="lnb-lims-concentration" type="number" step="0.001" placeholder="Concentración" value="${_escapeAttribute(active.concentration ?? '')}" />
          <input class="lnb-input" id="lnb-lims-concentration-unit" placeholder="Unidad conc. (ng/µL, OD...)" value="${_escapeAttribute(active.concentrationUnit || '')}" />
          <input class="lnb-input" id="lnb-lims-expiry" type="date" value="${_toDateInputValue(active.expiryDate)}" />
          <input class="lnb-input" id="lnb-lims-opened-at" type="date" value="${_toDateInputValue(active.openedAt)}" />
          <input class="lnb-input" id="lnb-lims-supplier" placeholder="Proveedor" value="${_escapeAttribute(active.supplier || '')}" />
          <input class="lnb-input" id="lnb-lims-catalog" placeholder="Catálogo / SKU" value="${_escapeAttribute(active.catalogNumber || '')}" />
          <input class="lnb-input" id="lnb-lims-supplier-batch" placeholder="Ref. batch proveedor" value="${_escapeAttribute(active.supplierBatchRef || '')}" />
          <input class="lnb-input" id="lnb-lims-storage" placeholder="Ubicación de almacenamiento" value="${_escapeAttribute(active.storageLocation || '')}" />
          <input class="lnb-input" id="lnb-lims-storage-temp" type="number" step="0.1" placeholder="Temperatura °C" value="${_escapeAttribute(active.storageTemperatureC ?? '')}" />
        </div>
        <textarea class="lnb-textarea" id="lnb-lims-notes" rows="4" placeholder="Notas de lote, QC, proveedor, freeze-thaw...">${_escapeHTML(active.notes || '')}</textarea>
        <div class="lnb-lims-actions-row">
          <button class="lnb-btn lnb-btn-primary" id="lnb-lims-save-batch">💾 Guardar stock</button>
          ${batch ? '<button class="lnb-btn" id="lnb-lims-clone-batch">Duplicar como nuevo</button>' : ''}
          <span class="lnb-muted">${batch ? `Última actualización: ${_escapeHTML(_formatLimsDate(batch.updatedAt))}` : 'El stock quedará persistido en SQLite.'}</span>
        </div>
      </div>
      <div class="lnb-inst-block">
        <div class="lnb-section-title">Registrar consumo / alícuota</div>
        <div class="lnb-meta-row">
          <span class="lnb-badge">${canUseProtocol ? _escapeHTML(_activeProtocol.title) : 'Sin protocolo activo'}</span>
          <span class="lnb-muted">${canUseProtocol ? 'El consumo quedará trazado contra este experimento.' : 'Abre un protocolo para registrar trazabilidad experimental.'}</span>
        </div>
        <div class="lnb-inline-grid lnb-lims-usage-grid">
          <input class="lnb-input" id="lnb-lims-use-qty" type="number" step="0.001" placeholder="Cantidad usada" />
          <input class="lnb-input" id="lnb-lims-use-aliquot" placeholder="Etiqueta de alícuota" />
          <input class="lnb-input" id="lnb-lims-use-operator" placeholder="Operador" value="${_escapeAttribute((_activeProtocol?.author?.name || _localUser().name || ''))}" />
          <input class="lnb-input" id="lnb-lims-use-notes" placeholder="Notas del consumo" />
        </div>
        <div class="lnb-lims-actions-row">
          <button class="lnb-btn" id="lnb-lims-record-usage" ${(!batch || !canUseProtocol) ? 'disabled' : ''}>Registrar uso</button>
          <span class="lnb-muted">Disponible: ${batch ? _escapeHTML(_formatQuantity(batch.quantityAvailable, batch.quantityUnit)) : '—'}</span>
        </div>
      </div>
    `;
  }

  function _renderLimsTraceability(batch) {
    const trace = batch ? _limsState.traceability[batch.id] : null;
    if (!batch) return '';
    const protocolRows = trace?.protocols || [];
    const usageRows = trace?.usageEvents || [];
    return `
      <div class="lnb-inst-block">
        <div class="lnb-section-title">Trazabilidad experimental</div>
        <div class="lnb-meta-row">
          <span class="lnb-badge">${protocolRows.length} protocolo(s)</span>
          <button class="lnb-btn lnb-btn-sm" id="lnb-lims-refresh-traceability">Actualizar trazabilidad</button>
        </div>
        ${protocolRows.length ? `
          <div class="lnb-lims-trace-grid">
            ${protocolRows.map(item => `
              <div class="lnb-credit-card">
                <div class="lnb-credit-card-top">
                  <span class="lnb-credit-name">${_escapeHTML(item.protocolTitle || item.protocolId || 'Protocolo')}</span>
                  ${item.protocolStatus ? `<span class="lnb-badge lnb-status-${_escapeAttribute(item.protocolStatus)}">${_escapeHTML(item.protocolStatus)}</span>` : ''}
                </div>
                <div class="lnb-credit-card-meta">${_escapeHTML(item.experimentTitle || item.experimentId || 'Experimento sin título')}</div>
                <div class="lnb-credit-card-meta">Primer uso registrado: ${_escapeHTML(_formatLimsDate(item.firstUsedAt))}</div>
              </div>
            `).join('')}
          </div>
        ` : '<p class="lnb-muted">Todavía no hay experimentos trazados contra este batch.</p>'}
        ${usageRows.length ? `
          <div class="lnb-inst-table-wrap">
            <table class="lnb-inst-table">
              <thead><tr><th>Fecha</th><th>Protocolo</th><th>Cantidad</th><th>Alícuota</th><th>Operador</th><th>Notas</th></tr></thead>
              <tbody>
                ${usageRows.map(event => `
                  <tr>
                    <td>${_escapeHTML(_formatLimsDate(event.createdAt))}</td>
                    <td>${_escapeHTML(event.protocolTitle || event.protocolId || '—')}</td>
                    <td>${_escapeHTML(_formatQuantity(event.quantityValue, event.quantityUnit))}</td>
                    <td>${_escapeHTML(event.aliquotLabel || '—')}</td>
                    <td>${_escapeHTML(event.operatorName || '—')}</td>
                    <td>${_escapeHTML(event.notes || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
      </div>
    `;
  }

  function _renderLimsList() {
    const listEl = _panel?.querySelector('#lnb-lims-list');
    if (!listEl) return;
    if (!_hasExperimentalDb()) {
      listEl.innerHTML = '<p class="lnb-muted">LIMS requiere la base experimental habilitada.</p>';
      return;
    }
    const batches = _filteredLimsBatches();
    if (!batches.length) {
      listEl.innerHTML = '<p class="lnb-muted">No hay batches para este filtro. Crea un stock nuevo o amplía la búsqueda.</p>';
      return;
    }
    listEl.innerHTML = batches.map(batch => `
      <article class="lnb-lims-item ${batch.id === _limsState.activeBatchId ? 'active' : ''}" data-batch-id="${batch.id}">
        <div class="lnb-lims-item-top">
          <div>
            <div class="lnb-lims-item-title">${_escapeHTML(batch.name)}</div>
            <div class="lnb-lims-item-meta">${_escapeHTML(batch.batchCode)} • ${_escapeHTML(batch.supplier || 'Proveedor n/d')}</div>
          </div>
          <span class="lnb-badge">${_escapeHTML(batch.stockType)}</span>
        </div>
        <div class="lnb-lims-item-meta">${_escapeHTML(batch.storageLocation || 'Ubicación n/d')} • ${_escapeHTML(batch.status)}</div>
        <div class="lnb-lims-item-footer">
          <strong>${_escapeHTML(_formatQuantity(batch.quantityAvailable, batch.quantityUnit))}</strong>
          <span class="lnb-lims-alert-chip ${_limsSeverityClass(batch)}">${_escapeHTML(batch.alert?.label || 'OK')}</span>
        </div>
      </article>
    `).join('');
  }

  function _renderLimsDetail() {
    const detailEl = _panel?.querySelector('#lnb-lims-detail');
    if (!detailEl) return;
    if (!_hasExperimentalDb()) {
      detailEl.innerHTML = '<p class="lnb-muted">LIMS no disponible en este entorno.</p>';
      return;
    }
    const batch = _activeLimsBatch();
    detailEl.innerHTML = `
      <div class="lnb-inst-detail-head">
        <div>
          <h3 class="lnb-inst-title">🧪 Laboratory Inventory Management</h3>
          <div class="lnb-inst-subtitle">Stocks persistentes, alertas de caducidad y trazabilidad batch → experimento</div>
        </div>
      </div>
      ${_renderLimsSummaryCards()}
      ${_renderLimsAlertStrip()}
      ${batch ? `
        <div class="lnb-inst-block">
          <div class="lnb-section-title">Batch seleccionado</div>
          <div class="lnb-inst-summary-grid">
            <div class="lnb-inst-card"><span>Batch</span><strong>${_escapeHTML(batch.batchCode)}</strong></div>
            <div class="lnb-inst-card"><span>Disponible</span><strong>${_escapeHTML(_formatQuantity(batch.quantityAvailable, batch.quantityUnit))}</strong></div>
            <div class="lnb-inst-card"><span>Caducidad</span><strong>${_escapeHTML(_formatLimsDate(batch.expiryDate))}</strong></div>
            <div class="lnb-inst-card"><span>Estado</span><strong>${_escapeHTML(batch.alert?.label || batch.status)}</strong></div>
          </div>
        </div>
      ` : ''}
      ${_renderLimsBatchForm(batch)}
      ${_renderLimsTraceability(batch)}
    `;
  }

  function _bindLimsEvents() {
    const listEl = _panel?.querySelector('#lnb-lims-list');
    listEl?.querySelectorAll('.lnb-lims-item').forEach(el => {
      el.addEventListener('click', async () => {
        _limsState.activeBatchId = el.dataset.batchId;
        await _loadLimsTraceability(_limsState.activeBatchId);
        _safeRenderLimsPanel();
      });
    });

    _panel?.querySelector('#lnb-lims-save-batch')?.addEventListener('click', async () => {
      try {
        const active = _activeLimsBatch();
        const batch = {
          id: active?.id || undefined,
          stockType: _panel.querySelector('#lnb-lims-stock-type')?.value || 'reagent',
          status: _panel.querySelector('#lnb-lims-status')?.value || 'active',
          name: _panel.querySelector('#lnb-lims-name')?.value || '',
          batchCode: _panel.querySelector('#lnb-lims-batch-code')?.value || '',
          quantityInitial: Number(_panel.querySelector('#lnb-lims-qty-initial')?.value || 0),
          quantityAvailable: Number(_panel.querySelector('#lnb-lims-qty-available')?.value || 0),
          quantityUnit: _panel.querySelector('#lnb-lims-qty-unit')?.value || '',
          concentration: _panel.querySelector('#lnb-lims-concentration')?.value || '',
          concentrationUnit: _panel.querySelector('#lnb-lims-concentration-unit')?.value || '',
          expiryDate: _panel.querySelector('#lnb-lims-expiry')?.value || '',
          openedAt: _panel.querySelector('#lnb-lims-opened-at')?.value || '',
          supplier: _panel.querySelector('#lnb-lims-supplier')?.value || '',
          catalogNumber: _panel.querySelector('#lnb-lims-catalog')?.value || '',
          supplierBatchRef: _panel.querySelector('#lnb-lims-supplier-batch')?.value || '',
          storageLocation: _panel.querySelector('#lnb-lims-storage')?.value || '',
          storageTemperatureC: _panel.querySelector('#lnb-lims-storage-temp')?.value || '',
          notes: _panel.querySelector('#lnb-lims-notes')?.value || '',
        };
        const saved = await _sqliteUpsertInventoryBatch(batch);
        await _loadLimsData({ focusBatchId: saved.id, forceTraceability: true });
        _safeRenderLimsPanel();
        _showNotificationToast({ title: 'LIMS', message: `Stock ${saved.name} guardado`, type: 'experiment-complete' });
      } catch (err) {
        _showNotificationToast({ title: 'LIMS', message: err.message || String(err), type: 'experiment-failed' });
      }
    });

    _panel?.querySelector('#lnb-lims-clone-batch')?.addEventListener('click', () => {
      _limsState.activeBatchId = null;
      _safeRenderLimsPanel();
    });

    _panel?.querySelector('#lnb-lims-record-usage')?.addEventListener('click', async () => {
      const batch = _activeLimsBatch();
      if (!batch || !_activeProtocol) return;
      try {
        await saveProtocol(_activeProtocol);
        await _sqliteRecordInventoryUsage({
          batchId: batch.id,
          protocolId: _activeProtocol.id,
          protocolTitle: _activeProtocol.title,
          experimentTitle: _activeProtocol.title,
          quantityUsed: Number(_panel.querySelector('#lnb-lims-use-qty')?.value || 0),
          quantityUnit: batch.quantityUnit,
          aliquotLabel: _panel.querySelector('#lnb-lims-use-aliquot')?.value || '',
          operatorName: _panel.querySelector('#lnb-lims-use-operator')?.value || _localUser().name,
          notes: _panel.querySelector('#lnb-lims-use-notes')?.value || '',
        });
        await _loadLimsData({ focusBatchId: batch.id, forceTraceability: true });
        _safeRenderLimsPanel();
        _showNotificationToast({ title: 'LIMS', message: `Consumo registrado para ${batch.name}`, type: 'experiment-complete' });
      } catch (err) {
        _showNotificationToast({ title: 'LIMS', message: err.message || String(err), type: 'experiment-failed' });
      }
    });

    _panel?.querySelector('#lnb-lims-refresh-traceability')?.addEventListener('click', async () => {
      const batch = _activeLimsBatch();
      if (!batch) return;
      try {
        await _loadLimsTraceability(batch.id, true);
        _safeRenderLimsPanel();
      } catch (err) {
        _showNotificationToast({ title: 'LIMS', message: err.message || String(err), type: 'experiment-failed' });
      }
    });
  }

  function _renderLimsPanel() {
    if (!_panel) return;
    const searchEl = _panel.querySelector('#lnb-lims-search');
    const typeEl = _panel.querySelector('#lnb-lims-filter-type');
    const alertOnlyEl = _panel.querySelector('#lnb-lims-alert-only');
    if (searchEl && searchEl.value !== _limsState.query) searchEl.value = _limsState.query;
    if (typeEl && typeEl.value !== _limsState.stockType) typeEl.value = _limsState.stockType;
    if (alertOnlyEl) alertOnlyEl.checked = !!_limsState.alertOnly;
    const metaEl = _panel.querySelector('#lnb-lims-meta');
    if (metaEl) {
      const total = _limsState.summary?.totalBatches || _limsState.batches.length;
      const alertCount = (_limsState.summary?.expiringSoon || 0) + (_limsState.summary?.expired || 0);
      metaEl.textContent = `${total} batches • ${alertCount} alertas`;
    }
    _renderLimsList();
    _renderLimsDetail();
    _bindLimsEvents();
  }

  function _safeRenderLimsPanel() {
    try {
      _renderLimsPanel();
    } catch (error) {
      _log(`LIMS render failed: ${error.message}`);
      const detailEl = _panel?.querySelector('#lnb-lims-detail');
      if (detailEl) {
        detailEl.innerHTML = `<div class="lnb-notebook-output-error">${_escapeHTML(error.message || String(error))}</div>`;
      }
    }
  }

  function _renderHistory() {
    if (!_activeProtocol || !_panel) return;
    const el = _panel.querySelector('#lnb-history-list');
    if (!el) return;

    const history = _activeProtocol.history.slice().reverse();
    el.innerHTML = history.map(h => `
      <div class="lnb-history-entry">
        <span class="lnb-history-ver">v${h.version}</span>
        <span class="lnb-history-action">${_escapeHTML(h.action)}</span>
        <span class="lnb-history-desc">${_escapeHTML(h.description)}</span>
        <span class="lnb-history-author">${_escapeHTML(h.author)}</span>
        <span class="lnb-history-ts">${_timeAgo(h.timestamp)}</span>
      </div>
    `).join('');
  }

  function _renderKanban() {
    if (!_activeProtocol || !_panel) return;

    for (const status of TASK_STATUS) {
      const tasks = _activeProtocol.tasks.filter(t => t.status === status);
      const listEl = _panel.querySelector(`#lnb-kl-${status}`);
      const countEl = _panel.querySelector(`#lnb-kc-${status}`);
      if (!listEl) continue;
      if (countEl) countEl.textContent = tasks.length;

      listEl.innerHTML = tasks.map(t => `
        <div class="lnb-kanban-card" data-task-id="${t.id}" draggable="true">
          <div class="lnb-kanban-card-top">
            <span class="lnb-kanban-priority">${PRIORITY_ICONS[t.priority] || ''}</span>
            <span class="lnb-kanban-card-title">${_escapeHTML(t.title)}</span>
          </div>
          ${t.assignee ? `<div class="lnb-kanban-assignee">👤 ${_escapeHTML(t.assignee.name)}</div>` : ''}
          ${t.due_date ? `<div class="lnb-kanban-due ${new Date(t.due_date) < Date.now() && t.status !== 'completed' ? 'lnb-overdue' : ''}">📅 ${new Date(t.due_date).toLocaleDateString()}</div>` : ''}
          <div class="lnb-kanban-card-actions">
            ${TASK_STATUS.filter(s => s !== t.status).map(s =>
              `<button class="lnb-btn lnb-btn-sm lnb-task-move" data-new-status="${s}">${STATUS_ICONS[s]} ${s}</button>`
            ).join('')}
          </div>
          <div class="lnb-kanban-comments">${t.comments?.length || 0} 💬</div>
        </div>
      `).join('');

      // Bind task actions
      listEl.querySelectorAll('.lnb-task-move').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const taskId = e.target.closest('.lnb-kanban-card').dataset.taskId;
          const newStatus = btn.dataset.newStatus;
          updateTaskStatus(taskId, newStatus);
          _saveActiveProtocol();
        });
      });

      // Bind card click → detail modal
      listEl.querySelectorAll('.lnb-kanban-card').forEach(card => {
        card.addEventListener('click', () => _showTaskDetail(card.dataset.taskId));
      });

      // Drag-and-drop support
      listEl.querySelectorAll('.lnb-kanban-card').forEach(card => {
        card.addEventListener('dragstart', e => {
          e.dataTransfer.setData('text/plain', card.dataset.taskId);
          card.classList.add('lnb-dragging');
        });
        card.addEventListener('dragend', () => card.classList.remove('lnb-dragging'));
      });
    }

    // Drop zones
    _panel.querySelectorAll('.lnb-kanban-cards').forEach(zone => {
      zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('lnb-dragover'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('lnb-dragover'));
      zone.addEventListener('drop', e => {
        e.preventDefault();
        zone.classList.remove('lnb-dragover');
        const taskId = e.dataTransfer.getData('text/plain');
        const newStatus = zone.closest('.lnb-kanban-col').dataset.status;
        updateTaskStatus(taskId, newStatus);
        _saveActiveProtocol();
      });
    });
  }

  function _showTaskDetail(taskId) {
    const task = _findTask(taskId);
    if (!task) return;

    const modal = _panel.querySelector('#lnb-modal-body');
    modal.innerHTML = `
      <div class="lnb-task-detail">
        <div class="lnb-field-group">
          <label>Título</label>
          <div class="lnb-detail-value">${_escapeHTML(task.title)}</div>
        </div>
        <div class="lnb-field-group">
          <label>Descripción</label>
          <div class="lnb-detail-value">${_escapeHTML(task.description) || '<span class="lnb-muted">Sin descripción</span>'}</div>
        </div>
        <div class="lnb-field-row">
          <div class="lnb-field-group"><label>Estado</label><div>${STATUS_ICONS[task.status]} ${task.status}</div></div>
          <div class="lnb-field-group"><label>Prioridad</label><div>${PRIORITY_ICONS[task.priority]} ${task.priority}</div></div>
        </div>
        <div class="lnb-field-row">
          <div class="lnb-field-group"><label>Asignado a</label><div>${task.assignee?.name || '—'}</div></div>
          <div class="lnb-field-group"><label>Reportado por</label><div>${task.reporter?.name || '—'}</div></div>
        </div>
        <div class="lnb-field-row">
          <div class="lnb-field-group"><label>Creado</label><div>${_timeAgo(task.created_at)}</div></div>
          <div class="lnb-field-group"><label>Fecha límite</label><div>${task.due_date ? new Date(task.due_date).toLocaleDateString() : '—'}</div></div>
        </div>
        <div class="lnb-task-comments">
          <div class="lnb-section-title">💬 Comentarios</div>
          <div class="lnb-comment-list">
            ${(task.comments || []).map(c => `
              <div class="lnb-comment">
                <span class="lnb-comment-author" style="color:${c.color || '#c77dff'}">${_escapeHTML(c.author)}</span>
                <span class="lnb-comment-ts">${_timeAgo(c.timestamp)}</span>
                <div class="lnb-comment-text">${_escapeHTML(c.text)}</div>
              </div>
            `).join('') || '<p class="lnb-muted">Sin comentarios.</p>'}
          </div>
          <div class="lnb-comment-add">
            <textarea class="lnb-textarea" id="lnb-task-comment-inp" rows="2" placeholder="Añadir comentario…"></textarea>
            <button class="lnb-btn lnb-btn-sm lnb-btn-primary" id="lnb-btn-add-comment">💬 Comentar</button>
          </div>
        </div>
      </div>
    `;

    _panel.querySelector('#lnb-modal-title').textContent = `Tarea: ${task.title}`;
    _showModal('lnb-modal-overlay');

    const addCommentBtn = _panel.querySelector('#lnb-btn-add-comment');
    const commentInput = _panel.querySelector('#lnb-task-comment-inp');
    if (!addCommentBtn || !commentInput) {
      _log('Controles de comentarios de tarea no disponibles en el modal.');
      return;
    }

    addCommentBtn.addEventListener('click', () => {
      const text = commentInput.value.trim();
      if (!text) return;
      addTaskComment(taskId, text);
      commentInput.value = '';
      _showTaskDetail(taskId); // re-render
      _saveActiveProtocol();
    });
  }

  function _renderCompliancePanel() {
    if (!_panel) return;
    const lockEl = _panel.querySelector('#lnb-compliance-lock');
    const crListEl = _panel.querySelector('#lnb-cr-list');
    const evListEl = _panel.querySelector('#lnb-evidence-list');
    const openBtn = _panel.querySelector('#lnb-btn-open-cr');
    const closeBtn = _panel.querySelector('#lnb-btn-close-cr');
    const evBtn = _panel.querySelector('#lnb-btn-add-evidence');
    if (!lockEl || !crListEl || !evListEl) return;

    if (!_activeProtocol) {
      lockEl.textContent = 'Sin protocolo activo';
      lockEl.className = 'lnb-compliance-lock';
      crListEl.innerHTML = '<p class="lnb-muted">Sin protocolo activo.</p>';
      evListEl.innerHTML = '<p class="lnb-muted">Sin protocolo activo.</p>';
      if (openBtn) openBtn.disabled = true;
      if (closeBtn) closeBtn.disabled = true;
      if (evBtn) evBtn.disabled = true;
      return;
    }

    const compliance = _ensureCompliance(_activeProtocol);
    const locked = isProtocolLocked(_activeProtocol);
    const cr = _getOpenChangeRequest(_activeProtocol);

    if (locked && !cr) {
      lockEl.textContent = `🔒 Bloqueado · v${_activeProtocol.version} · ${_activeProtocol.status}`;
      lockEl.className = 'lnb-compliance-lock lnb-compliance-locked';
    } else if (locked && cr) {
      lockEl.textContent = `🟠 Bloqueado con CR abierta — ${cr.scope}`;
      lockEl.className = 'lnb-compliance-lock lnb-compliance-cr-open';
    } else {
      lockEl.textContent = `🔓 Editable · v${_activeProtocol.version} · ${_activeProtocol.status}`;
      lockEl.className = 'lnb-compliance-lock lnb-compliance-unlocked';
    }

    if (openBtn) openBtn.disabled = !locked || !!cr;
    if (closeBtn) closeBtn.disabled = !cr;
    if (evBtn) evBtn.disabled = false;

    if (compliance.changeRequests.length === 0) {
      crListEl.innerHTML = '<p class="lnb-muted">Sin solicitudes registradas.</p>';
    } else {
      crListEl.innerHTML = [...compliance.changeRequests].reverse().map(item => `
        <div class="lnb-cr-card lnb-cr-${item.status}">
          <div class="lnb-cr-top">
            <span class="lnb-badge lnb-cr-badge-${item.status}">${item.status === 'open' ? '🟠 abierta' : '✅ cerrada'}</span>
            <span class="lnb-mono">${item.scope}</span>
            <span class="lnb-cr-version">base v${item.baseVersion}</span>
            <span class="lnb-cr-ts">${new Date(item.requestedAt).toLocaleString()}</span>
          </div>
          <div class="lnb-cr-reason">📝 "${_escapeHTML(item.reason)}"</div>
          <div class="lnb-cr-meta">
            Solicitada por <b>${_escapeHTML(item.requestedBy.name)}</b> como <i>${item.role}</i>
            · hash base <span class="lnb-mono">${item.baseHash.slice(0, 12)}…</span>
          </div>
          ${item.resolution ? `<div class="lnb-cr-resolution">✅ Resolución: "${_escapeHTML(item.resolution)}" (${new Date(item.closedAt).toLocaleString()})</div>` : ''}
        </div>
      `).join('');
    }

    if (compliance.validationEvidence.length === 0) {
      evListEl.innerHTML = '<p class="lnb-muted">Sin evidencias registradas.</p>';
    } else {
      evListEl.innerHTML = [...compliance.validationEvidence].reverse().map(ev => `
        <div class="lnb-ev-card" data-ev-id="${ev.id}">
          <div class="lnb-ev-top">
            <span class="lnb-badge lnb-ev-type">${ev.type}</span>
            <span class="lnb-ev-title">${_escapeHTML(ev.title)}</span>
            <span class="lnb-ev-ts">${new Date(ev.timestamp).toLocaleString()}</span>
          </div>
          <div class="lnb-ev-desc">${_escapeHTML(ev.description)}</div>
          <div class="lnb-ev-meta">
            ${ev.fileName ? `📎 ${_escapeHTML(ev.fileName)} (${(ev.fileSize / 1024).toFixed(1)} KB) · sha256 <span class="lnb-mono">${ev.fileHash.slice(0, 16)}…</span>` : '<span class="lnb-muted">Sin archivo adjunto</span>'}
            · firmada por <b>${_escapeHTML(ev.signer.name)}</b> sobre v${ev.version}
          </div>
          <button class="lnb-btn lnb-btn-sm lnb-ev-remove" data-ev-id="${ev.id}">🗑️ Retirar</button>
        </div>
      `).join('');

      evListEl.querySelectorAll('.lnb-ev-remove').forEach(btn => {
        btn.addEventListener('click', async () => {
          const evId = btn.dataset.evId;
          const why = prompt(`Motivo para retirar la evidencia (mínimo ${MIN_CHANGE_REASON} caracteres):`);
          if (!why) return;
          try {
            await removeValidationEvidence(_activeProtocol, evId, why);
            _showNotificationToast({ title: 'Evidencia retirada', message: 'Registrada en el log de auditoría.', type: 'protocol-updated' });
          } catch (err) {
            _showNotificationToast({ title: 'Error', message: err.message, type: 'experiment-failed' });
          }
        });
      });
    }
  }

  function _renderSignatureList() {
    if (!_panel) return;
    _renderCompliancePanel();
    const el = _panel.querySelector('#lnb-signature-list');
    if (!el) return;

    const sigs = _activeProtocol?.signatures || [];
    if (sigs.length === 0) {
      el.innerHTML = '<p class="lnb-muted">Sin firmas. Selecciona un protocolo y firma.</p>';
      return;
    }

    el.innerHTML = sigs.map((sig, idx) => `
      <div class="lnb-sig-card ${sig.status === 'revoked' ? 'lnb-sig-revoked' : ''}" data-sig-id="${sig.id}">
        <div class="lnb-sig-chain">${idx === 0 ? '🔗 Raíz' : `🔗 #${idx + 1}`}</div>
        <div class="lnb-sig-top">
          <span class="lnb-sig-signer">${_escapeHTML(sig.signer.name)}</span>
          <span class="lnb-badge lnb-sig-role-${sig.role}">${sig.role}</span>
          <span class="lnb-sig-ts">${new Date(sig.timestamp).toLocaleString()}</span>
        </div>
        <div class="lnb-sig-meaning">"${_escapeHTML(sig.meaning)}"</div>
        <div class="lnb-sig-hash">
          <span class="lnb-mono">SHA-256: ${sig.hash_sha256.substring(0, 24)}…</span>
        </div>
        <div class="lnb-sig-chain-hash">
          <span class="lnb-mono">Chain prev: ${sig.chain_prev?.substring(0, 16) || '—'}…</span>
        </div>
        <div class="lnb-sig-meta">
          <span>Protocolo v${sig.protocol_version}</span>
          <span class="lnb-sig-verify-result"></span>
        </div>
        ${sig.status === 'revoked' ? `<div class="lnb-sig-revoked-reason">⚠️ Revocada: ${_escapeHTML(sig.revocation_reason)}</div>` : ''}
        ${sig.status !== 'revoked' ? `<button class="lnb-btn lnb-btn-sm lnb-sig-revoke-btn" data-sig-id="${sig.id}">🔚 Revocar</button>` : ''}
      </div>
    `).join('');

    // Bind revoke
    el.querySelectorAll('.lnb-sig-revoke-btn').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        const sigId = btn.dataset.sigId;
        const reason = prompt('Razón de la revocación (obligatorio):');
        if (!reason) return;
        try {
          await revokeSignature(_activeProtocol, sigId, reason);
          _saveActiveProtocol();
        } catch (err) {
          _showNotificationToast({ title: 'Error', message: err.message, type: 'experiment-failed' });
        }
      });
    });
  }

  function _renderNotificationBadge() {
    const badge = _panel?.querySelector('#lnb-notif-badge');
    if (!badge) return;
    const unread = getUnreadCount();
    badge.textContent = unread;
    badge.style.display = unread > 0 ? 'inline-flex' : 'none';

    const label = _panel?.querySelector('#lnb-unread-label');
    if (label) label.textContent = `${unread} sin leer`;
  }

  function _renderNotificationList() {
    if (!_panel) return;
    const el = _panel.querySelector('#lnb-notification-list');
    if (!el) return;

    if (_notifications.length === 0) {
      el.innerHTML = '<p class="lnb-muted">Sin notificaciones.</p>';
      return;
    }

    el.innerHTML = _notifications.slice(0, 50).map(n => `
      <div class="lnb-notif-item ${n.read ? '' : 'lnb-notif-unread'}" data-notif-id="${n.id}">
        <div class="lnb-notif-icon">${NOTIF_ICONS[n.type] || '🔔'}</div>
        <div class="lnb-notif-body">
          <div class="lnb-notif-title">${_escapeHTML(n.title)}</div>
          <div class="lnb-notif-msg">${_escapeHTML(n.message)}</div>
          <div class="lnb-notif-ts">${_timeAgo(n.timestamp)}${n.source_user ? ` — ${_escapeHTML(n.source_user)}` : ''}</div>
        </div>
      </div>
    `).join('');

    el.querySelectorAll('.lnb-notif-item').forEach(item => {
      item.addEventListener('click', () => {
        markNotificationRead(item.dataset.notifId);
      });
    });
  }

  function _applyMetadataInputsToActiveProtocol() {
    if (!_activeProtocol) return;

    // Gather metadata from inputs
    _activeProtocol.title = _panel.querySelector('#lnb-proto-title').value || 'Untitled';
    _activeProtocol.metadata.organism = _panel.querySelector('#lnb-meta-organism').value;
    _activeProtocol.metadata.lab_name = _panel.querySelector('#lnb-meta-lab').value;
    _activeProtocol.metadata.biosafety_level = parseInt(_panel.querySelector('#lnb-meta-bsl').value) || 1;
    _activeProtocol.metadata.project_code = _panel.querySelector('#lnb-meta-project').value;
    _activeProtocol.metadata.tags = _panel.querySelector('#lnb-meta-tags').value.split(',').map(t => t.trim()).filter(Boolean);
    _activeProtocol.author.name = _panel.querySelector('#lnb-author-name').value.trim() || _activeProtocol.author.name || 'Local User';
    _activeProtocol.author.email = _panel.querySelector('#lnb-author-email').value.trim();
    _activeProtocol.author.orcid = _requireValidORCID(_panel.querySelector('#lnb-author-orcid').value, 'el autor principal');
    _activeProtocol.author.affiliation = _panel.querySelector('#lnb-author-affiliation').value.trim();

    const authorship = _ensureAuthorshipModel(_activeProtocol);
    authorship.doi.prefix = _panel.querySelector('#lnb-doi-prefix').value.trim();
    authorship.doi.repository = _panel.querySelector('#lnb-doi-repository').value.trim() || 'SynBio Studio Local Registry';
    authorship.doi.conceptDoi = _panel.querySelector('#lnb-doi-concept').value.trim();
    authorship.doi.landingPage = _panel.querySelector('#lnb-doi-landing').value.trim();

    const notebook = _ensureProtocolNotebook(_activeProtocol);
    notebook.paperDraft.authors = _panel.querySelector('#lnb-paper-authors').value.trim() || _derivePaperAuthors(_activeProtocol);
    refreshCircuitComponentIndex(_activeProtocol);
  }

  async function _saveActiveProtocol() {
    if (!_activeProtocol) return;
    try { _assertWritable(_activeProtocol, 'guardar cambios'); }
    catch (err) {
      _showNotificationToast({ title: 'Guardado bloqueado', message: err.message, type: 'experiment-failed' });
      return;
    }
    _applyMetadataInputsToActiveProtocol();

    bumpVersion(_activeProtocol, 'patch');
    addHistoryEntry(_activeProtocol, 'edited', 'Protocol content updated');
    await saveProtocol(_activeProtocol);
    _renderHistory();
    _renderAuthorship();

    _panel.querySelector('#lnb-proto-version').textContent = `v${_activeProtocol.version}`;
    _showNotificationToast({ title: 'Guardado', message: `"${_activeProtocol.title}" v${_activeProtocol.version}`, type: 'protocol-updated' });
  }

  function _showSignatureModal() {
    const user = _localUser();
    _panel.querySelector('#lnb-sig-doc-name').textContent = _activeProtocol.title;
    _panel.querySelector('#lnb-sig-doc-ver').textContent = `v${_activeProtocol.version}`;
    _panel.querySelector('#lnb-sig-doc-signer').textContent = user.name;
    _panel.querySelector('#lnb-sig-doc-ts').textContent = new Date().toLocaleString();
    _panel.querySelector('#lnb-sig-meaning').value = '';
    _panel.querySelector('#lnb-sig-passphrase').value = '';
    _showModal('lnb-sig-modal-overlay');
  }

  function _showTaskModal() {
    _panel.querySelector('#lnb-task-title-inp').value = '';
    _panel.querySelector('#lnb-task-desc-inp').value = '';
    _panel.querySelector('#lnb-task-priority-inp').value = 'medium';
    _panel.querySelector('#lnb-task-due-inp').value = '';
    _panel.querySelector('#lnb-task-assignee-inp').value = '';
    _showModal('lnb-task-modal-overlay');
  }

  function _showModal(id) {
    const el = _panel.querySelector(`#${id}`);
    if (el) el.style.display = 'flex';
  }

  function _hideModal(id) {
    const el = _panel.querySelector(`#${id}`);
    if (el) el.style.display = 'none';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — CSS
  // ═══════════════════════════════════════════════════════════════════════════

  function _injectCSS() {
    if (document.querySelector('#lnb-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'lnb-engine-css';
    style.textContent = `
/* ── Lab Notebook Panel ────────────────────────────── */
.lnb-panel {
  display: none;
  flex-direction: column;
  position: absolute;
  top: 0; left: 0;
  width: 100%; height: 100%;
  background: #0d1117;
  color: #c9d1d9;
  z-index: 1700;
  font-family: 'Inter', -apple-system, 'Segoe UI', sans-serif;
  font-size: 13px;
}

.lnb-header {
  display: flex;
  flex-direction: column;
  background: #161b22;
  border-bottom: 1px solid #30363d;
  flex-shrink: 0;
}
.lnb-title {
  padding: 10px 14px 4px;
  font-weight: 700; font-size: 14px; color: #ffa657;
}
.lnb-toolbar {
  display: flex; align-items: center; gap: 6px; padding: 0 14px 8px;
}

.lnb-notif-badge {
  background: #da3633; color: #fff;
  font-size: 10px; font-weight: 700;
  min-width: 18px; height: 18px; line-height: 18px;
  text-align: center; border-radius: 999px;
  display: none;
}

.lnb-tab-group { display: flex; gap: 1px; flex: 1; }
.lnb-tab {
  flex: 1; padding: 4px 6px; background: transparent;
  color: #8b949e; border: none; cursor: pointer;
  font-size: 11px; font-weight: 500; border-radius: 4px;
  transition: all 0.15s; white-space: nowrap;
}
.lnb-tab:hover { color: #c9d1d9; background: #21262d; }
.lnb-tab.active { color: #ffa657; background: #1f1508; }

.lnb-close {
  background: transparent; border: none;
  color: #8b949e; font-size: 15px; cursor: pointer;
  padding: 3px 7px; border-radius: 4px;
}
.lnb-close:hover { background: #da3633; color: #fff; }

.lnb-body { flex: 1; overflow: hidden; }
.lnb-tc { display: none; height: 100%; overflow-y: auto; flex-direction: column; }
.lnb-tc.active { display: flex; }

.lnb-toolbar-row {
  display: flex; gap: 8px; padding: 10px 14px; align-items: center;
  border-bottom: 1px solid #21262d; flex-shrink: 0;
}
.lnb-search { flex: 1; }

/* ── Buttons / Inputs ── */
.lnb-btn {
  padding: 5px 12px; border: 1px solid #30363d; border-radius: 6px;
  background: #21262d; color: #c9d1d9; cursor: pointer;
  font-size: 12px; transition: all 0.15s; white-space: nowrap;
}
.lnb-btn:hover:not(:disabled) { background: #30363d; }
.lnb-btn:disabled { opacity: .4; cursor: default; }
.lnb-btn-primary { background: #7c4100; border-color: #a65a00; color: #ffa657; }
.lnb-btn-primary:hover:not(:disabled) { background: #a65a00; }
.lnb-btn-sm { padding: 3px 9px; font-size: 11px; }

.lnb-input, .lnb-textarea, .lnb-select {
  padding: 5px 8px; background: #21262d; color: #c9d1d9;
  border: 1px solid #30363d; border-radius: 4px; font-size: 12px;
}
.lnb-input:focus, .lnb-textarea:focus, .lnb-select:focus { outline: none; border-color: #ffa657; }
.lnb-textarea { font-family: 'JetBrains Mono', monospace; line-height: 1.6; resize: vertical; width: 100%; }
.lnb-title-input { font-size: 16px; font-weight: 700; flex: 1; }

.lnb-badge {
  font-size: 10px; font-weight: 600; padding: 2px 8px;
  border-radius: 999px; text-transform: uppercase;
  background: #21262d; color: #8b949e;
}
.lnb-status-draft    { background: #21262d; color: #8b949e; }
.lnb-status-review   { background: #2a2a1b; color: #d29922; }
.lnb-status-approved { background: #1b3a2a; color: #3fb950; }
.lnb-status-archived { background: #1b2a3a; color: #58a6ff; }

.lnb-muted { color: #484f58; font-style: italic; font-size: 12px; }
.lnb-hint { font-size: 12px; color: #8b949e; line-height: 1.6; }
.lnb-hint b { color: #c9d1d9; }
.lnb-mono { font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #8b949e; }

/* ── Protocol List ── */
.lnb-protocol-list { padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; flex: 1; }
.lnb-proto-item {
  padding: 10px 12px; border: 1px solid #21262d; border-radius: 8px;
  background: #161b22; cursor: pointer; transition: all 0.15s;
}
.lnb-proto-item:hover { border-color: #ffa657; }
.lnb-proto-item-top { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.lnb-proto-item-title { font-weight: 600; flex: 1; }
.lnb-proto-item-meta { display: flex; gap: 6px; flex-wrap: wrap; font-size: 11px; color: #8b949e; }
.lnb-proto-item-actions { display: flex; gap: 4px; margin-top: 6px; }

/* ── Editor ── */
.lnb-editor-placeholder { flex: 1; display: flex; align-items: center; justify-content: center; }
.lnb-editor-main { flex-direction: column; overflow-y: auto; padding: 14px; gap: 12px; }
.lnb-editor-top { display: flex; flex-direction: column; gap: 8px; }
.lnb-editor-meta { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.lnb-meta-badges { display: flex; gap: 4px; }
.lnb-editor-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.lnb-export-group { display: flex; gap: 3px; }

.lnb-metadata-panel {
  display: flex; flex-direction: column; gap: 6px;
  padding: 10px; background: #161b22; border: 1px solid #21262d; border-radius: 8px;
}
.lnb-meta-block {
  display: flex; flex-direction: column; gap: 8px;
  padding-top: 6px; border-top: 1px solid #21262d;
}
.lnb-meta-block:first-of-type { border-top: none; padding-top: 0; }
.lnb-meta-block-title {
  font-size: 11px; font-weight: 700; text-transform: uppercase;
  letter-spacing: .06em; color: #ffa657;
}
.lnb-meta-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.lnb-meta-row label { font-size: 11px; color: #8b949e; min-width: 55px; }
.lnb-meta-inp { flex: 1; min-width: 80px; }
.lnb-authorship-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.lnb-authorship-col {
  border: 1px solid #21262d; border-radius: 8px; overflow: hidden; background: #11161d;
}
.lnb-credit-list { display: flex; flex-direction: column; gap: 8px; padding: 10px; }
.lnb-credit-card {
  border: 1px solid #21262d; border-radius: 8px; padding: 10px; background: #161b22;
}
.lnb-credit-card-top { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.lnb-credit-name { font-weight: 600; color: #f0f6fc; }
.lnb-credit-primary { background: #1b3a2a; color: #3fb950; }
.lnb-credit-card-meta { font-size: 11px; color: #8b949e; line-height: 1.6; }
.lnb-credit-card-notes { font-size: 12px; color: #c9d1d9; line-height: 1.6; margin-top: 6px; }
.lnb-credit-card-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
.lnb-credit-orcid { color: #58a6ff; font-family: 'JetBrains Mono', monospace; }
.lnb-inline-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; padding: 0 10px 10px; }
.lnb-inline-grid-compact { grid-template-columns: repeat(2, minmax(0, 1fr)); }

/* ── Sections ── */
.lnb-sections-container { display: flex; flex-direction: column; gap: 10px; }
.lnb-section {
  border: 1px solid #21262d; border-radius: 8px; overflow: hidden;
}
.lnb-section-header {
  display: flex; align-items: center; gap: 6px;
  padding: 8px 10px; background: #161b22; border-bottom: 1px solid #21262d;
}
.lnb-section-drag { cursor: grab; color: #484f58; font-size: 14px; }
.lnb-section-title-inp { flex: 1; font-weight: 600; }
.lnb-section-type-select { max-width: 120px; }
.lnb-section-updated { font-size: 10px; color: #484f58; }
.lnb-section-lock { font-size: 10px; color: #d29922; }
.lnb-section-remove { color: #da3633; border-color: #da363366; }
.lnb-section-content { border: none; border-radius: 0; min-height: 120px; }

/* ── Notebook ── */
.lnb-notebook-main { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
.lnb-notebook-toolbar { gap: 6px; flex-wrap: wrap; }
.lnb-notebook-cells { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 14px; }
.lnb-cell { border: 1px solid #21262d; border-radius: 12px; background: #11161d; overflow: hidden; box-shadow: 0 8px 28px rgba(0,0,0,.18); }
.lnb-cell-header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: linear-gradient(90deg, #161b22, #12171f); border-bottom: 1px solid #21262d; }
.lnb-cell-pill { min-width: 28px; height: 28px; border-radius: 999px; background: #1f6feb22; color: #58a6ff; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; }
.lnb-cell-title { flex: 1; font-weight: 600; }
.lnb-cell-type { min-width: 120px; }
.lnb-cell-meta { font-size: 11px; color: #8b949e; margin-left: auto; }
.lnb-cell-body { display: grid; grid-template-columns: minmax(320px, 1.05fr) minmax(280px, 0.95fr); }
.lnb-cell-source { border: none; border-right: 1px solid #21262d; min-height: 180px; border-radius: 0; background: #0d1117; }
.lnb-notebook-output, .lnb-notebook-markdown-preview { padding: 14px; overflow: auto; min-height: 180px; }
.lnb-notebook-markdown-preview h1, .lnb-notebook-markdown-preview h2, .lnb-notebook-markdown-preview h3 { color: #ffa657; margin: 0 0 10px; }
.lnb-notebook-markdown-preview p, .lnb-notebook-markdown-preview li { color: #c9d1d9; line-height: 1.7; }
.lnb-notebook-markdown-preview ul { margin: 0 0 0 18px; }
.lnb-notebook-markdown-preview code { background: #21262d; border-radius: 4px; padding: 1px 5px; font-family: 'JetBrains Mono', monospace; }
.lnb-notebook-output-summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
.lnb-notebook-metric { border: 1px solid #21262d; border-radius: 8px; padding: 10px; background: #161b22; }
.lnb-notebook-metric span { display: block; font-size: 10px; color: #8b949e; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 3px; }
.lnb-notebook-metric strong { font-size: 13px; color: #f0f6fc; }
.lnb-notebook-figure { margin: 12px 0 0; }
.lnb-notebook-figure img { width: 100%; border-radius: 10px; border: 1px solid #30363d; background: #fff; }
.lnb-notebook-figure figcaption { font-size: 11px; color: #8b949e; margin-top: 6px; line-height: 1.5; }
.lnb-notebook-output-error { color: #f85149; background: #3a1b1b; border: 1px solid #da363366; border-radius: 8px; padding: 12px; line-height: 1.6; }

/* ── Instrumental ── */
.lnb-instrument-main { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
.lnb-instrument-toolbar { gap: 6px; flex-wrap: wrap; }
.lnb-instrument-shell { flex: 1; min-height: 0; display: grid; grid-template-columns: 320px minmax(0, 1fr); }
.lnb-instrument-list {
  overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px;
  border-right: 1px solid #21262d; background: #0d1117;
}
.lnb-instrument-item {
  border: 1px solid #21262d; border-radius: 10px; padding: 10px 12px; background: #161b22;
  cursor: pointer; transition: border-color 0.15s ease, transform 0.15s ease;
}
.lnb-instrument-item:hover { border-color: #ffa657; transform: translateY(-1px); }
.lnb-instrument-item.active { border-color: #58a6ff; box-shadow: inset 0 0 0 1px #58a6ff33; }
.lnb-instrument-item-top { display: flex; gap: 10px; align-items: flex-start; }
.lnb-instrument-icon { font-size: 18px; line-height: 1; margin-top: 2px; }
.lnb-instrument-item-head { flex: 1; min-width: 0; }
.lnb-instrument-item-title { font-weight: 600; color: #f0f6fc; }
.lnb-instrument-item-meta { font-size: 11px; color: #8b949e; margin-top: 4px; line-height: 1.5; }
.lnb-instrument-item-actions { display: flex; justify-content: space-between; gap: 8px; margin-top: 8px; align-items: center; }
.lnb-instrument-detail { overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 14px; }
.lnb-inst-detail-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.lnb-inst-title { margin: 0; font-size: 18px; color: #f0f6fc; }
.lnb-inst-subtitle { margin-top: 4px; font-size: 12px; color: #8b949e; }
.lnb-inst-summary-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.lnb-inst-card { border: 1px solid #21262d; border-radius: 8px; background: #161b22; padding: 10px; }
.lnb-inst-card span { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #8b949e; margin-bottom: 4px; }
.lnb-inst-card strong { color: #f0f6fc; font-size: 13px; }
.lnb-inst-block { border: 1px solid #21262d; border-radius: 10px; background: #11161d; overflow: hidden; }
.lnb-lims-main { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
.lnb-lims-toolbar { gap: 6px; flex-wrap: wrap; }
.lnb-lims-shell { flex: 1; min-height: 0; display: grid; grid-template-columns: 340px minmax(0, 1fr); }
.lnb-lims-list {
  overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px;
  border-right: 1px solid #21262d; background: #0d1117;
}
.lnb-lims-detail { overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 14px; }
.lnb-lims-item {
  border: 1px solid #21262d; border-radius: 10px; padding: 12px; background: #161b22;
  cursor: pointer; transition: border-color 0.15s ease, transform 0.15s ease;
}
.lnb-lims-item:hover { border-color: #ffa657; transform: translateY(-1px); }
.lnb-lims-item.active { border-color: #58a6ff; box-shadow: inset 0 0 0 1px #58a6ff33; }
.lnb-lims-item-top, .lnb-lims-item-footer {
  display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
}
.lnb-lims-item-title { font-weight: 700; color: #f0f6fc; }
.lnb-lims-item-meta { font-size: 11px; color: #8b949e; line-height: 1.6; margin-top: 4px; }
.lnb-lims-item-footer { margin-top: 10px; align-items: center; }
.lnb-lims-summary-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.lnb-lims-alert-toggle {
  display: inline-flex; align-items: center; gap: 6px; color: #8b949e; font-size: 12px;
}
.lnb-lims-alert-strip {
  display: flex; gap: 8px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid #21262d;
  border-radius: 10px; background: linear-gradient(180deg, #11161d, #0d1117);
}
.lnb-lims-alert-pill, .lnb-lims-alert-chip {
  display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 6px 10px;
  font-size: 11px; border: 1px solid transparent;
}
.lnb-lims-alert-pill.ok, .lnb-lims-alert-chip.ok { background: #16321f; color: #7ee787; border-color: #23863666; }
.lnb-lims-alert-pill.warning, .lnb-lims-alert-chip.warning { background: #3a2d11; color: #f2cc60; border-color: #9e6a03aa; }
.lnb-lims-alert-pill.expired, .lnb-lims-alert-chip.expired,
.lnb-lims-alert-pill.critical, .lnb-lims-alert-chip.critical { background: #3a1b1b; color: #ffb3b3; border-color: #da363366; }
.lnb-lims-form-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.lnb-lims-usage-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 10px; }
.lnb-lims-actions-row {
  display: flex; justify-content: space-between; gap: 10px; align-items: center;
  padding: 10px; flex-wrap: wrap;
}
.lnb-lims-trace-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 10px; }
.lnb-inst-table-wrap { overflow-x: auto; padding: 10px; }
.lnb-inst-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.lnb-inst-table th, .lnb-inst-table td { padding: 8px 10px; border-bottom: 1px solid #21262d; text-align: left; }
.lnb-inst-table th { color: #8b949e; text-transform: uppercase; font-size: 10px; letter-spacing: .04em; }
.lnb-inst-tags { padding: 12px; display: flex; flex-wrap: wrap; gap: 6px; }
.lnb-inst-table-wrap { overflow-x: auto; }
.lnb-inst-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.lnb-inst-table th, .lnb-inst-table td { padding: 8px 10px; border-top: 1px solid #21262d; text-align: left; }
.lnb-inst-table th { color: #8b949e; font-weight: 600; background: #161b22; }
.lnb-inst-alignment { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.lnb-inst-alignment pre {
  margin: 0; padding: 10px; border-radius: 8px; background: #0d1117; border: 1px solid #21262d;
  white-space: pre-wrap; word-break: break-all; color: #c9d1d9; font-size: 11px;
}

.lnb-section-title {
  font-size: 11px; font-weight: 600; text-transform: uppercase;
  color: #8b949e; padding: 8px 10px; background: #161b22;
  letter-spacing: 0.5px; border-bottom: 1px solid #21262d;
}

/* ── History ── */
.lnb-history-panel { border: 1px solid #21262d; border-radius: 8px; overflow: hidden; }
.lnb-history-list { max-height: 200px; overflow-y: auto; }
.lnb-history-entry {
  display: flex; gap: 8px; align-items: center; padding: 6px 10px;
  font-size: 12px; border-bottom: 1px solid #21262d11;
}
.lnb-history-ver { font-weight: 700; color: #ffa657; min-width: 50px; }
.lnb-history-action { color: #58a6ff; min-width: 80px; }
.lnb-history-desc { flex: 1; color: #8b949e; }
.lnb-history-author { color: #c9d1d9; min-width: 70px; text-align: right; }
.lnb-history-ts { color: #484f58; min-width: 60px; text-align: right; }

/* ── Kanban ── */
.lnb-kanban {
  display: flex; gap: 8px; padding: 10px;
  overflow-x: auto; flex: 1;
}
.lnb-kanban-col {
  flex: 1; min-width: 180px;
  background: #161b22; border: 1px solid #21262d;
  border-radius: 8px; display: flex; flex-direction: column; overflow: hidden;
}
.lnb-kanban-header {
  padding: 8px 10px; font-size: 12px; font-weight: 600;
  background: #161b22; border-bottom: 1px solid #21262d;
  display: flex; align-items: center; gap: 6px;
}
.lnb-kanban-count {
  background: #21262d; color: #8b949e;
  font-size: 10px; padding: 1px 6px; border-radius: 999px;
}
.lnb-kanban-cards { flex: 1; padding: 6px; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; min-height: 60px; }
.lnb-kanban-card {
  padding: 8px 10px; background: #0d1117; border: 1px solid #30363d;
  border-radius: 6px; cursor: pointer; transition: all 0.15s;
}
.lnb-kanban-card:hover { border-color: #ffa657; }
.lnb-kanban-card-top { display: flex; gap: 6px; align-items: flex-start; }
.lnb-kanban-priority { font-size: 12px; }
.lnb-kanban-card-title { font-size: 12px; font-weight: 500; flex: 1; }
.lnb-kanban-assignee { font-size: 11px; color: #8b949e; margin-top: 4px; }
.lnb-kanban-due { font-size: 11px; color: #8b949e; margin-top: 2px; }
.lnb-overdue { color: #da3633 !important; font-weight: 600; }
.lnb-kanban-card-actions { display: flex; gap: 3px; margin-top: 6px; flex-wrap: wrap; }
.lnb-kanban-comments { font-size: 10px; color: #484f58; margin-top: 4px; }

.lnb-dragging { opacity: 0.5; }
.lnb-dragover { background: #1f150822; border: 1px dashed #ffa657; border-radius: 6px; }

/* ── Notifications ── */
.lnb-notification-list { padding: 10px 14px; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; flex: 1; }
.lnb-notif-item {
  display: flex; gap: 10px; padding: 8px 10px;
  border: 1px solid #21262d; border-radius: 6px;
  cursor: pointer; transition: all 0.15s;
}
.lnb-notif-item:hover { border-color: #30363d; }
.lnb-notif-unread { background: #161b22; border-left: 3px solid #ffa657; }
.lnb-notif-icon { font-size: 18px; width: 30px; text-align: center; flex-shrink: 0; }
.lnb-notif-body { flex: 1; }
.lnb-notif-title { font-weight: 600; font-size: 12px; }
.lnb-notif-msg { font-size: 12px; color: #8b949e; margin-top: 2px; }
.lnb-notif-ts { font-size: 10px; color: #484f58; margin-top: 2px; }

/* ── Signatures ── */
.lnb-sig-info { padding: 10px 14px; }
.lnb-signature-list { padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; flex: 1; }
.lnb-sig-card {
  padding: 12px; border: 1px solid #21262d; border-radius: 8px;
  background: #161b22; transition: all 0.15s;
}
.lnb-sig-revoked { opacity: 0.6; border-color: #da363644; }
.lnb-sig-chain { font-size: 10px; color: #484f58; margin-bottom: 4px; }
.lnb-sig-top { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; }
.lnb-sig-signer { font-weight: 600; }
.lnb-sig-ts { font-size: 11px; color: #8b949e; margin-left: auto; }
.lnb-sig-meaning { font-size: 12px; color: #ffa657; font-style: italic; margin-bottom: 4px; padding: 4px 8px; background: #1f150833; border-radius: 4px; }
.lnb-sig-hash, .lnb-sig-chain-hash { margin-top: 3px; }
.lnb-sig-meta { display: flex; gap: 8px; align-items: center; font-size: 11px; color: #8b949e; margin-top: 6px; }
.lnb-sig-verify-result { font-weight: 600; }
.lnb-sig-valid { color: #3fb950; }
.lnb-sig-invalid { color: #da3633; }
.lnb-sig-revoked-reason { font-size: 11px; color: #da3633; margin-top: 6px; padding: 4px 8px; background: #da363611; border-radius: 4px; }
.lnb-sig-revoke-btn { margin-top: 6px; color: #da3633; border-color: #da363644; }

.lnb-sig-role-author   { background: #1f1508; color: #ffa657; }
.lnb-sig-role-reviewer  { background: #1b2a3a; color: #58a6ff; }
.lnb-sig-role-approver  { background: #1b3a2a; color: #3fb950; }
.lnb-sig-role-witness   { background: #2a1b3a; color: #c77dff; }

/* ── §5b Compliance enforcement ── */
.lnb-compliance-panel { margin: 10px 14px; padding: 12px; border: 1px solid #21262d; border-radius: 10px; background: #0d1117; }
.lnb-compliance-header { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.lnb-compliance-title { font-weight: 600; font-size: 13px; color: #c9d1d9; }
.lnb-compliance-lock { margin-left: auto; padding: 3px 10px; border-radius: 999px; font-size: 11px; background: #21262d; color: #8b949e; }
.lnb-compliance-locked   { background: #3a1b1b; color: #ff7b72; border: 1px solid #da363344; }
.lnb-compliance-cr-open  { background: #3a2a1b; color: #ffa657; border: 1px solid #d2992244; }
.lnb-compliance-unlocked { background: #1b3a2a; color: #3fb950; border: 1px solid #3fb95044; }
.lnb-compliance-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.lnb-compliance-body { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
@media (max-width: 880px) { .lnb-compliance-body { grid-template-columns: 1fr; } }
.lnb-compliance-col .lnb-section-title { font-size: 12px; color: #8b949e; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px; }
.lnb-cr-list, .lnb-evidence-list { display: flex; flex-direction: column; gap: 6px; max-height: 280px; overflow-y: auto; }
.lnb-cr-card { padding: 8px 10px; border: 1px solid #21262d; border-radius: 6px; background: #161b22; font-size: 12px; }
.lnb-cr-open { border-color: #d2992266; }
.lnb-cr-closed { opacity: 0.75; }
.lnb-cr-top { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; }
.lnb-cr-version { color: #8b949e; }
.lnb-cr-ts { margin-left: auto; color: #8b949e; font-size: 11px; }
.lnb-cr-reason { color: #ffa657; font-style: italic; margin: 4px 0; }
.lnb-cr-meta { color: #8b949e; font-size: 11px; }
.lnb-cr-resolution { margin-top: 4px; color: #3fb950; font-size: 11px; padding: 3px 6px; background: #1b3a2a44; border-radius: 4px; }
.lnb-cr-badge-open   { background: #3a2a1b; color: #ffa657; }
.lnb-cr-badge-closed { background: #1b3a2a; color: #3fb950; }
.lnb-ev-card { padding: 8px 10px; border: 1px solid #21262d; border-radius: 6px; background: #161b22; font-size: 12px; }
.lnb-ev-top { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; }
.lnb-ev-title { font-weight: 600; }
.lnb-ev-ts { margin-left: auto; color: #8b949e; font-size: 11px; }
.lnb-ev-desc { color: #c9d1d9; margin: 4px 0; }
.lnb-ev-meta { color: #8b949e; font-size: 11px; }
.lnb-ev-type { background: #1b2a3a; color: #58a6ff; }
.lnb-ev-remove { margin-top: 6px; color: #da3633; border-color: #da363644; }
.lnb-lock-banner {
  padding: 10px 14px; margin-bottom: 10px; border-radius: 8px;
  background: #3a1b1b44; border: 1px solid #da363366; color: #ff7b72; font-size: 12px;
}
.lnb-section-locked { opacity: 0.85; }
.lnb-section-locked .lnb-textarea { background: #0d1117; cursor: not-allowed; }

/* ── Templates ── */
.lnb-template-grid {
  padding: 14px; display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px; overflow-y: auto; flex: 1;
}
.lnb-template-card {
  padding: 14px; background: #161b22; border: 1px solid #21262d;
  border-radius: 8px; display: flex; flex-direction: column; gap: 6px;
  transition: all 0.15s;
}
.lnb-template-card:hover { border-color: #ffa657; }
.lnb-template-icon { font-size: 28px; }
.lnb-template-name { font-weight: 700; font-size: 14px; }
.lnb-template-cat { font-size: 11px; color: #ffa657; }
.lnb-template-desc { font-size: 12px; color: #8b949e; flex: 1; }
.lnb-tpl-use { margin-top: 8px; align-self: flex-start; }

/* ── Modals ── */
.lnb-modal-overlay {
  position: absolute; top: 0; left: 0; width: 100%; height: 100%;
  background: rgba(0,0,0,.6); z-index: 1800;
  display: flex; align-items: center; justify-content: center;
}
.lnb-modal {
  background: #0d1117; border: 1px solid #30363d; border-radius: 12px;
  width: 500px; max-width: 90%; max-height: 80%;
  display: flex; flex-direction: column; overflow: hidden;
  box-shadow: 0 8px 32px rgba(0,0,0,.6);
}
.lnb-modal-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; background: #161b22; border-bottom: 1px solid #30363d;
  font-weight: 600;
}
.lnb-modal-body { padding: 16px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 12px; }
.lnb-modal-footer { padding: 12px 16px; border-top: 1px solid #21262d; display: flex; gap: 8px; justify-content: flex-end; }

.lnb-field-group { display: flex; flex-direction: column; gap: 4px; }
.lnb-field-group label { font-size: 11px; color: #8b949e; font-weight: 500; }
.lnb-field-row { display: flex; gap: 12px; }
.lnb-field-row > * { flex: 1; }

.lnb-detail-value { font-size: 13px; padding: 4px 0; white-space: pre-wrap; }

.lnb-sig-preview {
  padding: 10px; background: #161b22; border: 1px solid #21262d; border-radius: 6px;
}
.lnb-sig-preview-line { display: flex; justify-content: space-between; font-size: 12px; padding: 2px 0; }
.lnb-sig-preview-line span:first-child { color: #8b949e; }
.lnb-sig-warning {
  font-size: 11px; color: #d29922; background: #2a2a1b; padding: 8px 12px;
  border-radius: 6px; border-left: 3px solid #d29922; line-height: 1.6;
}

/* ── Task comments ── */
.lnb-task-comments { margin-top: 8px; }
.lnb-comment-list { max-height: 200px; overflow-y: auto; }
.lnb-comment {
  padding: 6px 0; border-bottom: 1px solid #21262d11;
}
.lnb-comment-author { font-weight: 600; font-size: 12px; }
.lnb-comment-ts { font-size: 10px; color: #484f58; margin-left: 8px; }
.lnb-comment-text { font-size: 12px; color: #c9d1d9; margin-top: 2px; white-space: pre-wrap; }
.lnb-comment-add { display: flex; gap: 6px; align-items: flex-end; margin-top: 8px; }
.lnb-comment-add textarea { flex: 1; }

/* ── Diff ── */
.lnb-diff-insert { color: #3fb950; background: #1b3a2a; padding: 1px 4px; font-family: monospace; font-size: 12px; }
.lnb-diff-delete { color: #da3633; background: #3a1b1b; padding: 1px 4px; font-family: monospace; font-size: 12px; text-decoration: line-through; }
.lnb-diff-equal  { color: #8b949e; padding: 1px 4px; font-family: monospace; font-size: 12px; }

/* ── Toast ── */
.lnb-toast {
  position: fixed; bottom: 20px; right: 20px;
  max-width: 340px; background: #161b22; border: 1px solid #30363d;
  border-radius: 10px; padding: 10px 14px;
  z-index: 9999; display: flex; gap: 10px; align-items: flex-start;
  opacity: 0; transform: translateY(10px);
  transition: all 0.35s ease;
  box-shadow: 0 4px 16px rgba(0,0,0,.5);
}
.lnb-toast-show { opacity: 1; transform: translateY(0); }
.lnb-toast-icon { font-size: 20px; }
.lnb-toast-body { flex: 1; }
.lnb-toast-title { font-weight: 600; font-size: 12px; color: #ffa657; }
.lnb-toast-msg { font-size: 12px; color: #8b949e; margin-top: 2px; }

/* ── Scrollbars ── */
.lnb-panel ::-webkit-scrollbar { width: 5px; }
.lnb-panel ::-webkit-scrollbar-track { background: #0d1117; }
.lnb-panel ::-webkit-scrollbar-thumb { background: #30363d; border-radius: 3px; }
.lnb-panel ::-webkit-scrollbar-thumb:hover { background: #484f58; }

@media (max-width: 1080px) {
  .lnb-cell-body { grid-template-columns: 1fr; }
  .lnb-cell-source { border-right: none; border-bottom: 1px solid #21262d; }
  .lnb-authorship-grid { grid-template-columns: 1fr; }
  .lnb-inline-grid, .lnb-inline-grid-compact { grid-template-columns: 1fr; }
  .lnb-instrument-shell { grid-template-columns: 1fr; }
  .lnb-instrument-list { border-right: none; border-bottom: 1px solid #21262d; }
  .lnb-inst-summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;
    document.head.appendChild(style);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  function _escapeHTML(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  function _timeAgo(ts) {
    if (!ts) return '—';
    const secs = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (secs < 60) return `hace ${secs}s`;
    if (secs < 3600) return `hace ${Math.floor(secs / 60)}m`;
    if (secs < 86400) return `hace ${Math.floor(secs / 3600)}h`;
    return `hace ${Math.floor(secs / 86400)}d`;
  }

  function _log(msg) { console.log(`[LabNotebook] ${msg}`); }

  async function show() {
    if (!_initialized) _initPanel();
    if (_panel) _panel.style.display = 'flex';
    await loadAllProtocols();
    await _safeLoadLimsData();
    _notifications = await _dbGetAll('notifications').catch(() => []);
    _notifications.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    _renderProtocolList();
    _safeRenderLimsPanel();
    _renderNotificationBadge();
    _renderNotificationList();
  }

  function hide()      { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel?.style.display !== 'none' && !!_panel; }
  function toggle()    { isVisible() ? hide() : show(); }

  return {
    show, hide, isVisible, toggle,

    // Protocols
    createProtocol,
    saveProtocol,
    loadAllProtocols,
    deleteProtocol,
    applyTemplate,

    // Version control
    bumpVersion,
    addHistoryEntry,
    diffTexts,
    renderDiffHTML,

    // Tasks
    createTask,
    updateTaskStatus,
    addTaskComment,
    getTasksByStatus,
    getOverdueTasks,

    // Notifications
    notifyExperimentEvent,
    markNotificationRead,
    markAllRead,
    getUnreadCount,

    // Signatures
    signProtocol,
    verifySignature,
    revokeSignature,

    // Executable compliance (§5b)
    isProtocolLocked,
    openChangeRequest,
    closeChangeRequest,
    addValidationEvidence,
    removeValidationEvidence,

    // Export
    exportJSON,
    exportMarkdown,
    exportISATab,
    exportDataCiteJSON,
    registerVersionDOI,
    refreshCircuitComponentIndex,

    // Data access
    get activeProtocol() { return _activeProtocol; },
    get protocols()      { return [..._protocols]; },
    get notifications()  { return [..._notifications]; },
    get templates()      { return BUILT_IN_TEMPLATES; },
  };
})();
