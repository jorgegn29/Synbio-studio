/* ============================================================================
   SynBio Studio — Scientific Memory & Module Navigation Engine

   Workspace-oriented scientific memory for biological projects:

   ① Scientific Memory
     – Workspace-global entries, not limited to the active file
     – Categories for hypotheses, failures, checkpoints, sequence regions,
       design decisions, risks, pending experiments and cross-links
     – Cross-file navigation with quick jump to the exact line

   ② Module Navigation
     – Indexes BioScript modules across the workspace
     – Groups memory by module instead of only by file
     – Provides a dedicated module navigator for fast exploration

   ③ Biological Breadcrumbs
     – Keeps the original breadcrumb experience inside the current editor
     – Reuses the BioScript AST for context-aware memory annotations
   ============================================================================ */
'use strict';

window.BioBookmarks = (function () {

  /* ═══════════════════════════════════════════════════════════════════════
     §1 — CONSTANTS & CATEGORY DEFINITIONS
     ═══════════════════════════════════════════════════════════════════════ */

  const CATEGORIES = {
    'generic':            { label: 'Referencia',             color: '#58a6ff', icon: '🔖', priority: 0 },
    'hypothesis':         { label: 'Hipótesis',              color: '#1f6feb', icon: '🧠', priority: 1 },
    'design-decision':    { label: 'Decisión de Diseño',    color: '#3fb950', icon: '📝', priority: 2 },
    'checkpoint':         { label: 'Checkpoint',            color: '#d29922', icon: '📍', priority: 3 },
    'sequence-region':    { label: 'Región de Secuencia',   color: '#79c0ff', icon: '🧬', priority: 4 },
    'risk':               { label: 'Riesgo',                color: '#f85149', icon: '⚠️', priority: 5 },
    'failure':            { label: 'Fallo',                 color: '#ff7b72', icon: '⛔', priority: 6 },
    'pending-experiment': { label: 'Experimento Pendiente', color: '#f778ba', icon: '🧪', priority: 7 },
    'cross-link':         { label: 'Enlace Cruzado',        color: '#bc8cff', icon: '🔗', priority: 8 },
    'milestone':          { label: 'Hito',                  color: '#8b949e', icon: '🏁', priority: 9 },
  };

  const CATEGORY_ALIASES = {
    'design-note': 'design-decision',
    'hazard': 'risk',
    'experiment': 'pending-experiment',
    'todo': 'checkpoint',
  };

  const ELEMENT_ICONS = {
    'device':     { icon: '🔲', color: '#58a6ff', label: 'Device' },
    'circuit':    { icon: '🧬', color: '#3fb950', label: 'Circuit' },
    'pathway':    { icon: '🔀', color: '#bc8cff', label: 'Pathway' },
    'gene':       { icon: '▶',  color: '#3fb950', label: 'Gene' },
    'promoter':   { icon: '➤',  color: '#3fb950', label: 'Promoter' },
    'terminator': { icon: '⊤',  color: '#f85149', label: 'Terminator' },
    'rbs':        { icon: '◆',  color: '#d29922', label: 'RBS' },
    'sequence':   { icon: '〰',  color: '#58a6ff', label: 'Sequence' },
    'protein':    { icon: '🔷', color: '#f778ba', label: 'Protein' },
    'plasmid':    { icon: '⭕', color: '#d29922', label: 'Plasmid' },
    'organism':   { icon: '🦠', color: '#3fb950', label: 'Organism' },
    'step':       { icon: '→',  color: '#bc8cff', label: 'Step' },
    'struct':     { icon: '⬢',  color: '#8b949e', label: 'Struct' },
    'fn':         { icon: 'ƒ',  color: '#d2a8ff', label: 'Function' },
    'import':     { icon: '📦', color: '#8b949e', label: 'Import' },
    'let':        { icon: '𝑥',  color: '#8b949e', label: 'Variable' },
    'const':      { icon: '𝐊',  color: '#79c0ff', label: 'Constant' },
    'prop:promoter':    { icon: '➤',  color: '#3fb950', label: 'promoter' },
    'prop:rbs':         { icon: '◆',  color: '#d29922', label: 'rbs' },
    'prop:gene':        { icon: '▶',  color: '#3fb950', label: 'gene' },
    'prop:terminator':  { icon: '⊤',  color: '#f85149', label: 'terminator' },
    'prop:sequence':    { icon: '〰',  color: '#58a6ff', label: 'sequence' },
    'prop:organism':    { icon: '🦠', color: '#3fb950', label: 'organism' },
    'prop:product':     { icon: '🔷', color: '#f778ba', label: 'product' },
    'prop:enzyme':      { icon: '⚡', color: '#d29922', label: 'enzyme' },
    'prop:biosafety':   { icon: '🛡️', color: '#f85149', label: 'biosafety' },
    'prop:copy_number': { icon: '#',  color: '#8b949e', label: 'copy_number' },
  };

  const SOURCE_FILE_RE = /\.(bio|bioscript|synbio|dna)$/i;

  /* ═══════════════════════════════════════════════════════════════════════
     §2 — GLOBAL SCIENTIFIC MEMORY STORE
     ═══════════════════════════════════════════════════════════════════════ */

  const _bookmarksByFile = new Map();
  const _workspaceModulesByFile = new Map();
  const _workspaceAstByFile = new Map();
  const _workspaceIndexMeta = {
    rootPath: null,
    fileCount: 0,
    moduleCount: 0,
    lastIndexedAt: 0,
    isIndexing: false,
  };

  let _activeFile = '(untitled)';
  let _decorationIds = [];
  let _nextBookmarkId = 1;
  let _breadcrumbBar = null;
  let _cachedAST = null;
  let _astCacheVersion = -1;
  let _activeDropdown = null;
  let _dropdownTimeout = null;
  let _sidebarContainer = null;
  let _lastEditor = null;
  let _lastMonaco = null;
  let _syncTimer = null;
  const _sidebarState = {
    view: 'memory',
    groupBy: 'module',
    filter: 'all',
    search: '',
    sort: 'recent',
  };

  function _normalizePath(filePath) {
    return String(filePath || '').replace(/\\/g, '/');
  }

  function _getBookmarks(file) {
    const key = file || '(untitled)';
    if (!_bookmarksByFile.has(key)) _bookmarksByFile.set(key, []);
    return _bookmarksByFile.get(key);
  }

  function _safeCategory(category) {
    const normalized = CATEGORY_ALIASES[category] || category;
    return CATEGORIES[normalized] ? normalized : 'generic';
  }

  function _getAllBookmarksFlat(scope) {
    if (scope === 'file') {
      return _getBookmarks(_activeFile).slice();
    }

    const items = [];
    for (const bookmarks of _bookmarksByFile.values()) {
      items.push(...bookmarks);
    }
    return items.sort((a, b) => {
      if (a.file !== b.file) return a.file.localeCompare(b.file);
      return a.lineNumber - b.lineNumber;
    });
  }

  function _escapeAttr(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function _toRelativePath(filePath) {
    const normalized = _normalizePath(filePath);
    const root = _normalizePath(_workspaceIndexMeta.rootPath);
    if (!normalized) return '(sin archivo)';
    if (root && normalized.toLowerCase().startsWith(root.toLowerCase() + '/')) {
      return normalized.slice(root.length + 1);
    }
    if (root && normalized.toLowerCase() === root.toLowerCase()) {
      return normalized.split('/').pop() || normalized;
    }
    return normalized.replace(/^.*\//, '');
  }

  function _fileBaseName(filePath) {
    const normalized = _normalizePath(filePath);
    return normalized.split('/').pop() || normalized;
  }

  function _moduleKey(bookmark) {
    return `${bookmark.file || '(untitled)'}::${bookmark.moduleType || 'file'}::${bookmark.moduleName || _fileBaseName(bookmark.file)}`;
  }

  function _getFileModuleInfo(filePath) {
    return _workspaceModulesByFile.get(filePath) || [];
  }

  function addBookmark(lineNumber, column, category, label, extraInfo) {
    const filePath = _activeFile;
    const bookmarks = _getBookmarks(filePath);
    const safeCategory = _safeCategory(category || 'generic');
    const existing = bookmarks.findIndex(b => b.lineNumber === lineNumber);
    const now = Date.now();
    const mergedInfo = Object.assign({
      blockType: null,
      blockName: null,
      moduleType: null,
      moduleName: null,
      codonInfo: null,
      sequenceRegion: null,
      crossLinks: [],
      relativePath: _toRelativePath(filePath),
    }, extraInfo || {});

    if (existing !== -1) {
      const current = bookmarks[existing];
      current.category = safeCategory;
      current.label = label || current.label;
      current.column = column || current.column || 1;
      current.timestamp = now;
      current.blockType = mergedInfo.blockType;
      current.blockName = mergedInfo.blockName;
      current.moduleType = mergedInfo.moduleType;
      current.moduleName = mergedInfo.moduleName;
      current.codonInfo = mergedInfo.codonInfo;
      current.sequenceRegion = mergedInfo.sequenceRegion;
      current.crossLinks = mergedInfo.crossLinks || [];
      current.relativePath = mergedInfo.relativePath;
      return current;
    }

    const bookmark = {
      id: _nextBookmarkId++,
      lineNumber: lineNumber,
      column: column || 1,
      category: safeCategory,
      label: label || '',
      file: filePath,
      timestamp: now,
      blockType: mergedInfo.blockType,
      blockName: mergedInfo.blockName,
      moduleType: mergedInfo.moduleType,
      moduleName: mergedInfo.moduleName,
      codonInfo: mergedInfo.codonInfo,
      sequenceRegion: mergedInfo.sequenceRegion,
      crossLinks: mergedInfo.crossLinks || [],
      relativePath: mergedInfo.relativePath,
    };

    bookmarks.push(bookmark);
    bookmarks.sort((a, b) => a.lineNumber - b.lineNumber);
    return bookmark;
  }

  function removeBookmark(lineNumber, filePath) {
    const targetFile = filePath || _activeFile;
    const bookmarks = _getBookmarks(targetFile);
    const idx = bookmarks.findIndex(b => b.lineNumber === lineNumber);
    if (idx !== -1) {
      bookmarks.splice(idx, 1);
      return true;
    }
    return false;
  }

  function toggleBookmark(lineNumber, column, category, label, extraInfo) {
    const bookmarks = _getBookmarks(_activeFile);
    const idx = bookmarks.findIndex(b => b.lineNumber === lineNumber);
    if (idx !== -1) {
      bookmarks.splice(idx, 1);
      return null;
    }
    return addBookmark(lineNumber, column, category, label, extraInfo);
  }

  function clearAllBookmarks(scope) {
    if (scope === 'workspace') {
      _bookmarksByFile.clear();
      return;
    }
    _bookmarksByFile.set(_activeFile, []);
  }

  function getAllBookmarks() {
    return _getAllBookmarksFlat('workspace');
  }

  function getNextBookmark(currentLine) {
    const bookmarks = _getBookmarks(_activeFile);
    if (bookmarks.length === 0) return null;
    const next = bookmarks.find(b => b.lineNumber > currentLine);
    return next || bookmarks[0];
  }

  function getPrevBookmark(currentLine) {
    const bookmarks = _getBookmarks(_activeFile);
    if (bookmarks.length === 0) return null;
    for (let i = bookmarks.length - 1; i >= 0; i--) {
      if (bookmarks[i].lineNumber < currentLine) return bookmarks[i];
    }
    return bookmarks[bookmarks.length - 1];
  }

  function setActiveFile(filePath) {
    _activeFile = filePath || '(untitled)';
    _refreshSidebarIfReady();
  }

  function setWorkspaceRoot(rootPath) {
    _workspaceIndexMeta.rootPath = rootPath || null;
    if (rootPath) {
      syncWorkspaceIndex(rootPath, { silent: true }).catch(() => null);
    }
    _refreshSidebarIfReady();
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §3 — BREADCRUMB AST PARSER
     ═══════════════════════════════════════════════════════════════════════ */

  function parseAST(text) {
    const lines = String(text || '').split('\n');
    const nodes = [];
    const stack = [];
    const blockPattern = /^\s*(circuit|device|pathway|gene|protein|plasmid|struct|fn)\s+(\w+)\s*(\{)?/;
    const propPatterns = [
      { regex: /^\s*promoter\s*:\s*(\S+)/i, type: 'prop:promoter' },
      { regex: /^\s*rbs\s*:\s*(\S+)/i, type: 'prop:rbs' },
      { regex: /^\s*gene\s*:\s*(\S+)/i, type: 'prop:gene' },
      { regex: /^\s*terminator\s*:\s*(\S+)/i, type: 'prop:terminator' },
      { regex: /^\s*sequence\s*[:\s]\s*"?(\S+)/i, type: 'prop:sequence' },
      { regex: /^\s*organism\s*:\s*(\S+)/i, type: 'prop:organism' },
      { regex: /^\s*product\s*:\s*(\S+)/i, type: 'prop:product' },
      { regex: /^\s*enzyme\s*:\s*(\S+)/i, type: 'prop:enzyme' },
      { regex: /^\s*biosafety\s*:\s*(\S+)/i, type: 'prop:biosafety' },
      { regex: /^\s*copy_number\s*:\s*(\d+)/i, type: 'prop:copy_number' },
    ];
    const topDeclPattern = /^\s*(sequence|import|let|const|organism)\s+(\w+)/;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;
      const stripped = line.replace(/\/\/.*$/, '');
      const blockMatch = stripped.match(blockPattern);

      if (blockMatch) {
        const node = {
          type: blockMatch[1],
          name: blockMatch[2],
          startLine: lineNum,
          endLine: lineNum,
          startCol: line.search(/\S/) + 1,
          children: [],
          properties: [],
        };

        let braceCount = 0;
        for (const ch of stripped) {
          if (ch === '{') braceCount++;
          if (ch === '}') braceCount--;
        }

        if (braceCount > 0) {
          stack.push(node);
        } else if (braceCount === 0 && stripped.includes('{') && stripped.includes('}')) {
          node.endLine = lineNum;
          if (stack.length > 0) stack[stack.length - 1].children.push(node);
          else nodes.push(node);
        } else {
          stack.push(node);
        }
        continue;
      }

      if (stack.length === 0) {
        const topMatch = stripped.match(topDeclPattern);
        if (topMatch) {
          nodes.push({
            type: topMatch[1],
            name: topMatch[2],
            startLine: lineNum,
            endLine: lineNum,
            startCol: line.search(/\S/) + 1,
            children: [],
            properties: [],
          });
          continue;
        }
      }

      if (stack.length > 0) {
        for (const prop of propPatterns) {
          const match = stripped.match(prop.regex);
          if (match) {
            stack[stack.length - 1].properties.push({
              type: prop.type,
              value: match[1].replace(/[",;]/g, ''),
              line: lineNum,
              col: line.search(/\S/) + 1,
            });
            break;
          }
        }
      }

      let braceAdjust = 0;
      for (const ch of stripped) {
        if (ch === '{') braceAdjust++;
        if (ch === '}') braceAdjust--;
      }

      while (braceAdjust < 0 && stack.length > 0) {
        const closed = stack.pop();
        closed.endLine = lineNum;
        if (stack.length > 0) stack[stack.length - 1].children.push(closed);
        else nodes.push(closed);
        braceAdjust++;
      }
    }

    while (stack.length > 0) {
      const unclosed = stack.pop();
      unclosed.endLine = lines.length;
      if (stack.length > 0) stack[stack.length - 1].children.push(unclosed);
      else nodes.push(unclosed);
    }

    return nodes;
  }

  function computeBreadcrumbs(ast, lineNumber) {
    const segments = [];

    function walk(nodes, depth) {
      for (const node of nodes) {
        if (lineNumber >= node.startLine && lineNumber <= node.endLine) {
          segments.push({
            type: node.type,
            name: node.name,
            startLine: node.startLine,
            endLine: node.endLine,
            depth: depth,
            isProperty: false,
          });

          if (node.children.length > 0) walk(node.children, depth + 1);

          for (const prop of node.properties) {
            if (prop.line === lineNumber) {
              segments.push({
                type: prop.type,
                name: prop.value,
                startLine: prop.line,
                endLine: prop.line,
                depth: depth + 1,
                isProperty: true,
              });
            }
          }
          return;
        }
      }
    }

    walk(ast || [], 0);
    return segments;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §4 — MODULE INDEXING
     ═══════════════════════════════════════════════════════════════════════ */

  function _buildModuleEntries(filePath, ast) {
    const relativePath = _toRelativePath(filePath);
    const modules = [];
    for (const node of ast || []) {
      modules.push({
        key: `${filePath}::${node.type}::${node.name}`,
        file: filePath,
        relativePath: relativePath,
        name: node.name,
        type: node.type,
        startLine: node.startLine,
        endLine: node.endLine,
        childCount: Array.isArray(node.children) ? node.children.length : 0,
        propertyCount: Array.isArray(node.properties) ? node.properties.length : 0,
      });
    }

    if (modules.length === 0) {
      modules.push({
        key: `${filePath}::file::${_fileBaseName(filePath)}`,
        file: filePath,
        relativePath: relativePath,
        name: _fileBaseName(filePath),
        type: 'file',
        startLine: 1,
        endLine: 1,
        childCount: 0,
        propertyCount: 0,
      });
    }

    return modules;
  }

  function syncActiveDocument(filePath, text) {
    if (!filePath) return;
    const ast = parseAST(text || '');
    _workspaceAstByFile.set(filePath, ast);
    _workspaceModulesByFile.set(filePath, _buildModuleEntries(filePath, ast));
    _recountWorkspaceModules();
    _refreshSidebarIfReady();
  }

  async function syncWorkspaceIndex(rootPath, options) {
    if (!rootPath || !window.synbio || !window.synbio.listDirectoryRecursive || !window.synbio.readFile) return;
    const opts = Object.assign({ depth: 6, silent: false }, options || {});
    if (_workspaceIndexMeta.isIndexing) return;

    _workspaceIndexMeta.rootPath = rootPath;
    _workspaceIndexMeta.isIndexing = true;
    _refreshSidebarIfReady();

    try {
      const result = await window.synbio.listDirectoryRecursive(rootPath, opts.depth);
      if (!result || !result.success) throw new Error((result && result.error) || 'No se pudo indexar el workspace');

      const files = [];
      _flattenEntries(result.entries || [], files);
      const sourceFiles = files.filter(entry => !entry.isDirectory && SOURCE_FILE_RE.test(entry.name || entry.path || ''));

      for (const entry of sourceFiles) {
        const filePath = entry.path || entry.fullPath || entry.name;
        if (!filePath) continue;
        try {
          const read = await window.synbio.readFile(filePath);
          if (!read || !read.success) continue;
          const ast = parseAST(read.content || '');
          _workspaceAstByFile.set(filePath, ast);
          _workspaceModulesByFile.set(filePath, _buildModuleEntries(filePath, ast));
        } catch (_) {
          continue;
        }
      }

      _workspaceIndexMeta.fileCount = sourceFiles.length;
      _workspaceIndexMeta.lastIndexedAt = Date.now();
      _recountWorkspaceModules();
      if (!opts.silent) {
        _showNotification(`Memoria científica indexada: ${_workspaceIndexMeta.fileCount} archivos, ${_workspaceIndexMeta.moduleCount} módulos`);
      }
    } catch (err) {
      if (!opts.silent) _showNotification(`Error indexando workspace: ${err.message}`);
    } finally {
      _workspaceIndexMeta.isIndexing = false;
      _refreshSidebarIfReady();
    }
  }

  function _flattenEntries(entries, collector) {
    for (const entry of entries || []) {
      collector.push(entry);
      if (entry.isDirectory && Array.isArray(entry.children) && entry.children.length > 0) {
        _flattenEntries(entry.children, collector);
      }
    }
  }

  function _recountWorkspaceModules() {
    let total = 0;
    for (const modules of _workspaceModulesByFile.values()) total += modules.length;
    _workspaceIndexMeta.moduleCount = total;
    _workspaceIndexMeta.fileCount = _workspaceModulesByFile.size;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §5 — BREADCRUMB BAR RENDERER
     ═══════════════════════════════════════════════════════════════════════ */

  function initBreadcrumbBar() {
    _breadcrumbBar = document.getElementById('breadcrumbBar');
  }

  function updateBreadcrumbs(editor) {
    if (!_breadcrumbBar || !editor) return;
    const model = editor.getModel();
    if (!model) {
      _breadcrumbBar.innerHTML = '';
      return;
    }

    const version = model.getVersionId();
    if (version !== _astCacheVersion) {
      _cachedAST = parseAST(model.getValue());
      _astCacheVersion = version;
      syncActiveDocument(_activeFile, model.getValue());
    }

    const pos = editor.getPosition();
    if (!pos) return;
    const segments = computeBreadcrumbs(_cachedAST, pos.lineNumber);

    let html = _renderSegment({ type: 'file', name: _fileBaseName(_activeFile) || 'untitled.bio', startLine: 1 }, 0, true);
    for (let i = 0; i < segments.length; i++) {
      html += '<span class="breadcrumb-separator">›</span>';
      html += _renderSegment(segments[i], i + 1, false);
    }

    _breadcrumbBar.innerHTML = html;
    _breadcrumbBar.querySelectorAll('.breadcrumb-segment[data-line]').forEach(el => {
      el.addEventListener('click', () => {
        const line = parseInt(el.dataset.line, 10);
        if (!line) return;
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column: 1 });
        editor.focus();
      });
      el.addEventListener('mouseenter', () => {
        _showBreadcrumbDropdown(el, editor);
      });
    });
  }

  function _renderSegment(seg, index, isFile) {
    const elemInfo = ELEMENT_ICONS[seg.type] || null;
    const icon = isFile ? '📄' : (elemInfo ? elemInfo.icon : '•');
    const color = isFile ? '#8b949e' : (elemInfo ? elemInfo.color : '#e6edf3');
    const line = seg.startLine || 1;

    return `<span class="breadcrumb-segment" data-line="${line}" data-type="${_escapeAttr(seg.type)}" data-index="${index}"
                  title="${_escapeAttr(seg.type)}: ${_escapeAttr(seg.name)} (línea ${line})"
                  style="color:${color};">
      <span class="breadcrumb-icon">${icon}</span>
      <span class="breadcrumb-label">${_escapeHtml(seg.name)}</span>
    </span>`;
  }

  function _showBreadcrumbDropdown(segmentEl, editor) {
    _clearDropdown();

    const segIndex = parseInt(segmentEl.dataset.index, 10);
    let siblings = [];
    if (segIndex === 0) {
      siblings = (_cachedAST || []).map(node => ({ type: node.type, name: node.name, line: node.startLine }));
    } else if (_cachedAST && editor) {
      const pos = editor.getPosition();
      const path = computeBreadcrumbs(_cachedAST, pos.lineNumber);
      if (segIndex - 1 < path.length) {
        const currentSeg = path[segIndex - 1];
        const parentChildren = _findSiblings(_cachedAST, currentSeg.startLine);
        siblings = parentChildren.map(node => ({
          type: node.type,
          name: node.name || node.value,
          line: node.startLine || node.line,
        }));
      }
    }

    if (siblings.length <= 1) return;

    const dropdown = document.createElement('div');
    dropdown.className = 'breadcrumb-dropdown';
    dropdown.style.cssText = 'position:absolute; z-index:10000; background:#1c2128; border:1px solid #30363d; border-radius:6px; padding:4px 0; min-width:180px; max-width:320px; max-height:260px; overflow-y:auto; box-shadow:0 8px 24px rgba(0,0,0,0.4); font-family:Cascadia Code, monospace; font-size:11px;';

    for (const sibling of siblings) {
      const elemInfo = ELEMENT_ICONS[sibling.type] || {};
      const item = document.createElement('div');
      item.className = 'breadcrumb-dropdown-item';
      item.style.cssText = 'padding:4px 12px; cursor:pointer; display:flex; align-items:center; gap:6px; color:#e6edf3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;';
      item.innerHTML = `
        <span style="color:${elemInfo.color || '#8b949e'}; flex-shrink:0;">${elemInfo.icon || '•'}</span>
        <span style="flex:1; overflow:hidden; text-overflow:ellipsis;">${_escapeHtml(sibling.name)}</span>
        <span style="color:#484f58; font-size:10px; flex-shrink:0;">:${sibling.line}</span>
      `;
      item.addEventListener('mouseenter', () => { item.style.background = '#263040'; });
      item.addEventListener('mouseleave', () => { item.style.background = 'transparent'; });
      item.addEventListener('click', event => {
        event.stopPropagation();
        editor.revealLineInCenter(sibling.line);
        editor.setPosition({ lineNumber: sibling.line, column: 1 });
        editor.focus();
        _clearDropdown();
      });
      dropdown.appendChild(item);
    }

    const rect = segmentEl.getBoundingClientRect();
    dropdown.style.left = rect.left + 'px';
    dropdown.style.top = rect.bottom + 2 + 'px';
    dropdown.style.position = 'fixed';

    document.body.appendChild(dropdown);
    _activeDropdown = dropdown;

    dropdown.addEventListener('mouseleave', () => {
      _dropdownTimeout = setTimeout(_clearDropdown, 300);
    });
    dropdown.addEventListener('mouseenter', () => {
      if (_dropdownTimeout) clearTimeout(_dropdownTimeout);
    });
    segmentEl.addEventListener('mouseleave', () => {
      _dropdownTimeout = setTimeout(_clearDropdown, 300);
    });
  }

  function _clearDropdown() {
    if (_activeDropdown) {
      _activeDropdown.remove();
      _activeDropdown = null;
    }
  }

  function _findSiblings(ast, targetLine) {
    function searchIn(nodes) {
      for (const node of nodes) {
        if (node.startLine === targetLine) return nodes;
        for (const property of (node.properties || [])) {
          if (property.line === targetLine) return node.properties;
        }
        if (node.children && node.children.length > 0 && targetLine >= node.startLine && targetLine <= node.endLine) {
          const result = searchIn(node.children);
          if (result) return result;
        }
      }
      return null;
    }
    return searchIn(ast) || ast;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §6 — GUTTER DECORATIONS
     ═══════════════════════════════════════════════════════════════════════ */

  function updateGutterDecorations(editor, monacoNS) {
    if (!editor || !monacoNS) return;
    const bookmarks = _getBookmarks(_activeFile);
    const decorations = bookmarks.map(bookmark => {
      const category = CATEGORIES[bookmark.category] || CATEGORIES.generic;
      return {
        range: new monacoNS.Range(bookmark.lineNumber, 1, bookmark.lineNumber, 1),
        options: {
          isWholeLine: true,
          overviewRuler: {
            color: category.color,
            position: monacoNS.editor.OverviewRulerLane.Left,
          },
          minimap: {
            color: category.color,
            position: monacoNS.editor.MinimapPosition.Inline,
          },
          glyphMarginClassName: 'bookmark-glyph bookmark-glyph-' + bookmark.category,
          glyphMarginHoverMessage: {
            value: `${category.icon} **${category.label}**` +
              (bookmark.label ? ` — ${bookmark.label}` : '') +
              `\n\n${bookmark.relativePath || _toRelativePath(bookmark.file)} · línea ${bookmark.lineNumber}` +
              (bookmark.moduleName ? `\nMódulo: ${bookmark.moduleType} ${bookmark.moduleName}` : '') +
              (bookmark.codonInfo ? `\n${bookmark.codonInfo}` : ''),
          },
          stickiness: monacoNS.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      };
    });

    _decorationIds = editor.deltaDecorations(_decorationIds, decorations);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §7 — SIDEBAR: WORKSPACE MEMORY + MODULES
     ═══════════════════════════════════════════════════════════════════════ */

  function renderSidebar(container, editor, monacoNS) {
    if (!container) return;

    _sidebarContainer = container;
    _lastEditor = editor;
    _lastMonaco = monacoNS;

    container.innerHTML = `
      <div class="sb-memory-shell">
        <div class="sb-memory-hero bm-panel-card">
          <div>
            <div class="sb-kicker">Scientific Navigation Matrix</div>
            <div class="sb-memory-title">Bookmarks & Navegación</div>
            <div class="sb-memory-subtitle">
              Memoria científica del workspace, navegador de módulos, breadcrumbs biológicos y saltos directos a decisiones, riesgos, hipótesis y regiones relevantes.
            </div>
          </div>
          <div class="sb-memory-actions">
            <button id="bmQuickBookmarkBtn" class="bm-primary-btn">Registrar cursor</button>
            <button id="bmReindexBtn" class="bm-secondary-btn">Reindexar</button>
            <button id="bmExportBtn" class="bm-secondary-btn">Exportar</button>
            <button id="bmImportBtn" class="bm-secondary-btn">Importar</button>
          </div>
        </div>

        <div id="bmWorkspaceStats" class="bm-panel-card bm-stats-card">Indexando memoria del workspace...</div>

        <div class="bm-view-switch">
          <button id="bmViewMemory" class="bm-toggle-btn is-active" data-view="memory">Memoria</button>
          <button id="bmViewModules" class="bm-toggle-btn" data-view="modules">Módulos</button>
          <button id="bmViewFile" class="bm-toggle-btn" data-view="file">Archivo Activo</button>
        </div>

        <div class="bm-panel-card bm-toolbar-card">
          <div class="bm-toolbar-grid">
            <div>
              <label class="bm-field-label">Agrupar por</label>
              <select id="bmGroupBy" class="bm-control">
                <option value="module">Módulo</option>
                <option value="category">Categoría</option>
                <option value="file">Archivo</option>
              </select>
            </div>
            <div>
              <label class="bm-field-label">Filtrar categoría</label>
              <select id="bmFilterCategory" class="bm-control">
                <option value="all">Todas las categorías</option>
                ${Object.entries(CATEGORIES).map(([key, cat]) => `<option value="${key}">${cat.icon} ${cat.label}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="bm-field-label">Ordenar</label>
              <select id="bmSortBy" class="bm-control">
                <option value="recent">Más recientes</option>
                <option value="line">Línea</option>
                <option value="priority">Prioridad científica</option>
                <option value="name">Nombre</option>
              </select>
            </div>
            <div style="grid-column:1 / -1;">
              <label class="bm-field-label">Buscar</label>
              <input type="search" id="bmSearchInput" class="bm-control" placeholder="Buscar módulo, riesgo, hipótesis, secuencia, archivo o etiqueta...">
            </div>
          </div>
          <div class="bm-quick-actions">
            <button id="bmPrevBtn" class="bm-secondary-btn">← Anterior</button>
            <button id="bmNextBtn" class="bm-secondary-btn">Siguiente →</button>
            <button id="bmClearFileBtn" class="bm-secondary-btn bm-warn-btn">Limpiar archivo</button>
            <button id="bmClearWorkspaceBtn" class="bm-secondary-btn bm-danger-btn">Limpiar workspace</button>
          </div>
        </div>

        <div class="bm-panel-card bm-composer-card">
          <div class="bm-section-title">Nueva entrada científica</div>
          <div class="bm-composer-grid">
            <select id="bmCategorySelect" class="bm-control">
              ${Object.entries(CATEGORIES).map(([key, cat]) => `<option value="${key}">${cat.icon} ${cat.label}</option>`).join('')}
            </select>
            <input type="text" id="bmLabelInput" class="bm-control" placeholder="Hipótesis, decisión, checkpoint, riesgo, experimento...">
            <button id="bmAddBtn" class="bm-primary-btn">Registrar</button>
          </div>
          <div class="bm-helper-copy">La entrada hereda módulo, bloque biológico, ruta relativa, contexto de secuencia y cross-links detectados en la línea activa.</div>
        </div>

        <div class="bm-two-column">
          <div class="bm-panel-card">
            <div id="bmCountHeader" class="bm-section-title">Memoria científica</div>
            <div id="bmList" class="bm-main-list">
              <div class="bm-empty-state">Sin entradas</div>
            </div>
          </div>
          <div class="bm-panel-card">
            <div class="bm-section-title">Spotlight</div>
            <div id="bmSpotlight" class="bm-spotlight-panel">Calculando hotspots de navegación...</div>
          </div>
        </div>
      </div>
    `;

    _bindSidebarEvents(container, editor, monacoNS);
    _refreshSidebarList(container, editor, monacoNS);

    if (_workspaceIndexMeta.rootPath) {
      syncWorkspaceIndex(_workspaceIndexMeta.rootPath, { silent: true }).catch(() => null);
    }
  }

  function _bindSidebarEvents(container, editor, monacoNS) {
    const addBtn = container.querySelector('#bmAddBtn');
    const quickBtn = container.querySelector('#bmQuickBookmarkBtn');
    const prevBtn = container.querySelector('#bmPrevBtn');
    const nextBtn = container.querySelector('#bmNextBtn');
    const reindexBtn = container.querySelector('#bmReindexBtn');
    const clearFileBtn = container.querySelector('#bmClearFileBtn');
    const clearWorkspaceBtn = container.querySelector('#bmClearWorkspaceBtn');
    const exportBtn = container.querySelector('#bmExportBtn');
    const importBtn = container.querySelector('#bmImportBtn');
    const filterSelect = container.querySelector('#bmFilterCategory');
    const groupBySelect = container.querySelector('#bmGroupBy');
    const sortBySelect = container.querySelector('#bmSortBy');
    const searchInput = container.querySelector('#bmSearchInput');
    const labelInput = container.querySelector('#bmLabelInput');

    container.querySelectorAll('.bm-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        _sidebarState.view = btn.dataset.view;
        container.querySelectorAll('.bm-toggle-btn').forEach(item => item.classList.toggle('is-active', item === btn));
        _refreshSidebarList(container, editor, monacoNS);
      });
    });

    if (groupBySelect) {
      groupBySelect.value = _sidebarState.groupBy;
      groupBySelect.addEventListener('change', () => {
        _sidebarState.groupBy = groupBySelect.value;
        _refreshSidebarList(container, editor, monacoNS);
      });
    }

    if (filterSelect) {
      filterSelect.value = _sidebarState.filter;
      filterSelect.addEventListener('change', () => {
        _sidebarState.filter = filterSelect.value;
        _refreshSidebarList(container, editor, monacoNS);
      });
    }

    if (sortBySelect) {
      sortBySelect.value = _sidebarState.sort;
      sortBySelect.addEventListener('change', () => {
        _sidebarState.sort = sortBySelect.value;
        _refreshSidebarList(container, editor, monacoNS);
      });
    }

    if (searchInput) {
      searchInput.value = _sidebarState.search;
      searchInput.addEventListener('input', () => {
        _sidebarState.search = searchInput.value;
        _refreshSidebarList(container, editor, monacoNS);
      });
    }

    if (labelInput) {
      labelInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          if (addBtn) addBtn.click();
        }
      });
    }

    if (addBtn) addBtn.addEventListener('click', () => {
      if (!editor) return;
      const pos = editor.getPosition();
      const category = container.querySelector('#bmCategorySelect').value;
      const label = container.querySelector('#bmLabelInput').value.trim();
      const model = editor.getModel();
      const extraInfo = _getContextInfo(model, pos.lineNumber);
      addBookmark(pos.lineNumber, pos.column, category, label, extraInfo);
      container.querySelector('#bmLabelInput').value = '';
      _refreshSidebarList(container, editor, monacoNS);
      updateGutterDecorations(editor, monacoNS);
    });

    if (quickBtn) quickBtn.addEventListener('click', () => {
      if (!editor) return;
      const pos = editor.getPosition();
      const model = editor.getModel();
      const extraInfo = _getContextInfo(model, pos.lineNumber);
      const linePreview = (model.getLineContent(pos.lineNumber) || '').trim();
      const autoLabel = linePreview ? linePreview.slice(0, 72) : `Entrada rápida L${pos.lineNumber}`;
      addBookmark(pos.lineNumber, pos.column, 'generic', autoLabel, extraInfo);
      _refreshSidebarList(container, editor, monacoNS);
      updateGutterDecorations(editor, monacoNS);
    });

    if (nextBtn) nextBtn.addEventListener('click', () => {
      if (!editor) return;
      const pos = editor.getPosition();
      const next = getNextBookmark(pos.lineNumber);
      if (next) _navigateToLocation(next.file, next.lineNumber, next.column, editor);
    });

    if (prevBtn) prevBtn.addEventListener('click', () => {
      if (!editor) return;
      const pos = editor.getPosition();
      const prev = getPrevBookmark(pos.lineNumber);
      if (prev) _navigateToLocation(prev.file, prev.lineNumber, prev.column, editor);
    });

    if (reindexBtn) reindexBtn.addEventListener('click', () => {
      if (!_workspaceIndexMeta.rootPath) {
        _showNotification('No hay workspace abierto para indexar');
        return;
      }
      syncWorkspaceIndex(_workspaceIndexMeta.rootPath).catch(err => {
        _showNotification(`Error reindexando: ${err.message}`);
      });
    });

    if (clearFileBtn) clearFileBtn.addEventListener('click', () => {
      clearAllBookmarks('file');
      _refreshSidebarList(container, editor, monacoNS);
      updateGutterDecorations(editor, monacoNS);
    });

    if (clearWorkspaceBtn) clearWorkspaceBtn.addEventListener('click', () => {
      clearAllBookmarks('workspace');
      _refreshSidebarList(container, editor, monacoNS);
      updateGutterDecorations(editor, monacoNS);
    });

    if (exportBtn) exportBtn.addEventListener('click', () => {
      _exportBookmarks();
    });

    if (importBtn) importBtn.addEventListener('click', () => {
      _importBookmarks(container, editor, monacoNS);
    });
  }

  function _refreshSidebarList(container, editor, monacoNS) {
    if (!container) return;
    _lastEditor = editor;
    _lastMonaco = monacoNS;

    const listEl = container.querySelector('#bmList');
    const countHeader = container.querySelector('#bmCountHeader');
    const statsEl = container.querySelector('#bmWorkspaceStats');
    const allBookmarks = _getAllBookmarksFlat('workspace');
    const activeBookmarks = _getBookmarks(_activeFile);

    if (statsEl) {
      const indexedTime = _workspaceIndexMeta.lastIndexedAt ? new Date(_workspaceIndexMeta.lastIndexedAt).toLocaleTimeString() : 'pendiente';
      statsEl.innerHTML = `
        <div>Entradas: <strong style="color:#e6edf3;">${allBookmarks.length}</strong></div>
        <div>Módulos indexados: <strong style="color:#e6edf3;">${_workspaceIndexMeta.moduleCount}</strong></div>
        <div>Archivos fuente: <strong style="color:#e6edf3;">${_workspaceIndexMeta.fileCount}</strong></div>
        <div>Estado: <strong style="color:${_workspaceIndexMeta.isIndexing ? '#d29922' : '#3fb950'};">${_workspaceIndexMeta.isIndexing ? 'indexando' : 'listo'}</strong></div>
        <div>Última indexación: <strong style="color:#e6edf3;">${indexedTime}</strong></div>
      `;
    }

    if (countHeader) {
      if (_sidebarState.view === 'modules') {
        countHeader.textContent = `🧭 Navegación por módulos (${_workspaceIndexMeta.moduleCount})`;
      } else if (_sidebarState.view === 'file') {
        countHeader.textContent = `📄 Archivo activo (${activeBookmarks.length})`;
      } else {
        countHeader.textContent = `📚 Memoria científica (${allBookmarks.length})`;
      }
    }

    if (!listEl) return;

    if (_sidebarState.view === 'modules') {
      listEl.innerHTML = _renderModulesView();
      _bindModuleItems(listEl, editor);
      const spotlightEl = container.querySelector('#bmSpotlight');
      if (spotlightEl) spotlightEl.innerHTML = _renderSpotlight(allBookmarks, activeBookmarks, 'modules');
      return;
    }

    const scope = _sidebarState.view === 'file' ? 'file' : 'workspace';
    const bookmarks = _applyBookmarkFilters(_getAllBookmarksFlat(scope));
    const spotlightEl = container.querySelector('#bmSpotlight');
    if (spotlightEl) spotlightEl.innerHTML = _renderSpotlight(bookmarks, activeBookmarks, _sidebarState.view);
    if (bookmarks.length === 0) {
      listEl.innerHTML = '<div class="bm-empty-state">Sin entradas científicas para la vista actual. Ajusta filtros, cambia la vista o registra una nueva entrada desde el editor.</div>';
      return;
    }

    listEl.innerHTML = _renderBookmarksView(bookmarks);
    _bindBookmarkItems(listEl, editor, monacoNS);
  }

  function _applyBookmarkFilters(bookmarks) {
    const search = String(_sidebarState.search || '').toLowerCase().trim();
    const filtered = bookmarks.filter(bookmark => {
      if (_sidebarState.filter !== 'all' && bookmark.category !== _sidebarState.filter) return false;
      if (search) {
        const haystack = [
          bookmark.label,
          bookmark.file,
          bookmark.relativePath,
          bookmark.moduleType,
          bookmark.moduleName,
          bookmark.blockType,
          bookmark.blockName,
          bookmark.sequenceRegion,
          bookmark.codonInfo,
          ...(bookmark.crossLinks || []),
        ].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
    return _sortBookmarks(filtered);
  }

  function _renderBookmarksView(bookmarks) {
    const groups = _groupBookmarks(bookmarks, _sidebarState.groupBy);
    let html = '';

    for (const group of groups) {
      html += `
        <div style="margin-bottom:12px;">
          <div class="bm-group-header">
            <div style="font-size:11px; font-weight:700; color:#e6edf3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
              ${group.title}
            </div>
            <div style="font-size:10px; color:#8b949e; flex-shrink:0;">${group.items.length}</div>
          </div>
      `;

      for (const bookmark of group.items) {
        const category = CATEGORIES[bookmark.category] || CATEGORIES.generic;
        const time = new Date(bookmark.timestamp).toLocaleTimeString();
        const metaBits = [
          `${bookmark.relativePath || _toRelativePath(bookmark.file)}:${bookmark.lineNumber}`,
          bookmark.moduleName ? `${bookmark.moduleType} ${bookmark.moduleName}` : null,
          bookmark.blockName ? `${bookmark.blockType} ${bookmark.blockName}` : null,
          bookmark.sequenceRegion || bookmark.codonInfo || null,
          bookmark.crossLinks && bookmark.crossLinks.length ? `${bookmark.crossLinks.length} enlace(s)` : null,
          time,
        ].filter(Boolean);

        html += `
          <div class="bm-list-item" data-file="${_escapeAttr(bookmark.file)}" data-line="${bookmark.lineNumber}" data-column="${bookmark.column}" data-id="${bookmark.id}" data-active="${bookmark.file === _activeFile ? 'true' : 'false'}"
               style="display:flex; gap:10px; padding:10px; margin-bottom:6px; border-radius:12px; cursor:pointer; background:${bookmark.file === _activeFile ? 'linear-gradient(180deg, rgba(24,33,51,0.95), rgba(15,23,34,0.95))' : 'linear-gradient(180deg, rgba(15,23,34,0.96), rgba(13,17,23,0.96))'}; border:1px solid ${bookmark.file === _activeFile ? '#31548a' : '#21262d'}; transition:all 0.1s;">
            <div class="bm-category-badge" style="color:${category.color}; border-color:${category.color}33;">${category.icon}</div>
            <div style="flex:1; min-width:0;">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px;">
                <div style="font-size:12px; color:#e6edf3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:700;">
                ${_escapeHtml(bookmark.label || _defaultBookmarkLabel(bookmark))}
                </div>
                <span class="bm-mini-pill">${category.label}</span>
              </div>
              <div style="font-size:10px; color:#8b949e; line-height:1.5;">
                ${_escapeHtml(metaBits.join(' · '))}
              </div>
              ${bookmark.crossLinks && bookmark.crossLinks.length ? `<div style="margin-top:6px; display:flex; gap:6px; flex-wrap:wrap;">${bookmark.crossLinks.slice(0, 3).map(link => `<span class="bm-mini-pill bm-mini-pill-link">${_escapeHtml(link)}</span>`).join('')}</div>` : ''}
            </div>
            <button class="bm-remove-btn" data-file="${_escapeAttr(bookmark.file)}" data-line="${bookmark.lineNumber}" title="Eliminar"
                    style="background:none; border:none; color:#6e7681; cursor:pointer; font-size:14px; padding:0 4px; flex-shrink:0;">✕</button>
          </div>
        `;
      }

      html += '</div>';
    }

    return html;
  }

  function _renderModulesView() {
    const modules = [];
    for (const fileModules of _workspaceModulesByFile.values()) modules.push(...fileModules);
    const search = String(_sidebarState.search || '').toLowerCase().trim();
    const filteredModules = modules.filter(module => {
      if (!search) return true;
      const haystack = `${module.relativePath} ${module.type} ${module.name}`.toLowerCase();
      return haystack.includes(search);
    });
    filteredModules.sort((a, b) => {
      if (a.relativePath !== b.relativePath) return a.relativePath.localeCompare(b.relativePath);
      return a.startLine - b.startLine;
    });

    if (filteredModules.length === 0) {
      return '<div class="bm-empty-state">Sin módulos indexados para el filtro actual.</div>';
    }

    let html = '';
    let currentFile = null;
    const allBookmarks = _getAllBookmarksFlat('workspace');

    for (const module of filteredModules) {
      if (currentFile !== module.relativePath) {
        currentFile = module.relativePath;
        html += `
          <div class="bm-group-header" style="margin:10px 0 6px;">
            ${_escapeHtml(currentFile)}
          </div>
        `;
      }

      const iconInfo = ELEMENT_ICONS[module.type] || { icon: '•', color: '#8b949e' };
      const bookmarkCount = allBookmarks.filter(bookmark => bookmark.file === module.file && bookmark.moduleName === module.name && bookmark.moduleType === module.type).length;

      html += `
        <div class="bm-module-item" data-file="${_escapeAttr(module.file)}" data-line="${module.startLine}" data-column="1"
             style="display:flex; gap:10px; align-items:flex-start; padding:10px; margin-bottom:6px; border-radius:12px; cursor:pointer; background:linear-gradient(180deg, rgba(15,23,34,0.96), rgba(13,17,23,0.96)); border:1px solid #21262d; transition:all 0.1s;">
          <div class="bm-category-badge" style="color:${iconInfo.color}; border-color:${iconInfo.color}33;">${iconInfo.icon}</div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <div style="font-size:12px; color:#e6edf3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:700;">
              ${_escapeHtml(module.type)} ${_escapeHtml(module.name)}
              </div>
              <span class="bm-mini-pill">${bookmarkCount} notas</span>
            </div>
            <div style="font-size:10px; color:#8b949e; line-height:1.5; margin-top:4px;">
              líneas ${module.startLine}-${module.endLine} · ${bookmarkCount} entrada(s) científicas · ${module.childCount} submódulos · ${module.propertyCount} propiedades
            </div>
          </div>
        </div>
      `;
    }

    return html;
  }

  function _groupBookmarks(bookmarks, groupBy) {
    const groups = new Map();
    for (const bookmark of bookmarks) {
      let key = '';
      let title = '';
      if (groupBy === 'file') {
        key = bookmark.file;
        title = `📄 ${bookmark.relativePath || _toRelativePath(bookmark.file)}`;
      } else if (groupBy === 'category') {
        const category = CATEGORIES[bookmark.category] || CATEGORIES.generic;
        key = bookmark.category;
        title = `${category.icon} ${category.label}`;
      } else {
        key = _moduleKey(bookmark);
        title = bookmark.moduleName
          ? `🧭 ${bookmark.moduleType} ${bookmark.moduleName}`
          : `🧭 ${bookmark.relativePath || _toRelativePath(bookmark.file)}`;
      }

      if (!groups.has(key)) groups.set(key, { title, items: [] });
      groups.get(key).items.push(bookmark);
    }

    return Array.from(groups.values())
      .map(group => ({
        title: group.title,
        items: _sortBookmarks(group.items),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  function _sortBookmarks(items) {
    const list = items.slice();
    list.sort((a, b) => {
      if (_sidebarState.sort === 'recent') return b.timestamp - a.timestamp;
      if (_sidebarState.sort === 'priority') {
        const ap = (CATEGORIES[a.category] || CATEGORIES.generic).priority;
        const bp = (CATEGORIES[b.category] || CATEGORIES.generic).priority;
        if (ap !== bp) return bp - ap;
        return b.timestamp - a.timestamp;
      }
      if (_sidebarState.sort === 'name') {
        const al = (a.label || _defaultBookmarkLabel(a)).toLowerCase();
        const bl = (b.label || _defaultBookmarkLabel(b)).toLowerCase();
        if (al !== bl) return al.localeCompare(bl);
      }
      if (a.file !== b.file) return a.file.localeCompare(b.file);
      return a.lineNumber - b.lineNumber;
    });
    return list;
  }

  function _defaultBookmarkLabel(bookmark) {
    if (bookmark.blockName) return `${bookmark.blockType} ${bookmark.blockName}`;
    if (bookmark.moduleName) return `${bookmark.moduleType} ${bookmark.moduleName}`;
    return `Línea ${bookmark.lineNumber}`;
  }

  function _bindBookmarkItems(listEl, editor, monacoNS) {
    listEl.querySelectorAll('.bm-list-item').forEach(item => {
      item.addEventListener('click', event => {
        if (event.target.classList.contains('bm-remove-btn')) return;
        _navigateToLocation(item.dataset.file, parseInt(item.dataset.line, 10), parseInt(item.dataset.column, 10) || 1, editor);
      });
      item.addEventListener('mouseenter', () => {
        item.style.borderColor = '#30363d';
        item.style.background = 'linear-gradient(180deg, rgba(22,27,34,0.98), rgba(18,28,42,0.98))';
      });
      item.addEventListener('mouseleave', () => {
        const active = item.dataset.active === 'true';
        item.style.borderColor = active ? '#31548a' : '#21262d';
        item.style.background = active
          ? 'linear-gradient(180deg, rgba(24,33,51,0.95), rgba(15,23,34,0.95))'
          : 'linear-gradient(180deg, rgba(15,23,34,0.96), rgba(13,17,23,0.96))';
      });
    });

    listEl.querySelectorAll('.bm-remove-btn').forEach(btn => {
      btn.addEventListener('click', event => {
        event.stopPropagation();
        removeBookmark(parseInt(btn.dataset.line, 10), btn.dataset.file);
        _refreshSidebarList(_sidebarContainer, editor, monacoNS);
        if (btn.dataset.file === _activeFile) updateGutterDecorations(editor, monacoNS);
      });
    });
  }

  function _bindModuleItems(listEl, editor) {
    listEl.querySelectorAll('.bm-module-item').forEach(item => {
      item.addEventListener('click', () => {
        _navigateToLocation(item.dataset.file, parseInt(item.dataset.line, 10), parseInt(item.dataset.column, 10) || 1, editor);
      });
      item.addEventListener('mouseenter', () => {
        item.style.borderColor = '#30363d';
        item.style.background = 'linear-gradient(180deg, rgba(22,27,34,0.98), rgba(18,28,42,0.98))';
      });
      item.addEventListener('mouseleave', () => {
        item.style.borderColor = '#21262d';
        item.style.background = 'linear-gradient(180deg, rgba(15,23,34,0.96), rgba(13,17,23,0.96))';
      });
    });
  }

  function _renderSpotlight(bookmarks, activeBookmarks, mode) {
    const currentFile = _toRelativePath(_activeFile);
    const recent = _sortBookmarks(bookmarks).slice(0, 4);
    const risky = bookmarks.filter(item => item.category === 'risk' || item.category === 'failure').slice(0, 3);
    const moduleHotspots = _topModuleHotspots(bookmarks).slice(0, 4);
    return `
      <div class="bm-spotlight-grid">
        <div class="bm-spot-card">
          <div class="bm-spot-title">Archivo activo</div>
          <div class="bm-spot-value">${_escapeHtml(currentFile || '(sin archivo)')}</div>
          <div class="bm-spot-meta">${activeBookmarks.length} entrada(s) locales en la vista actual</div>
        </div>
        <div class="bm-spot-card">
          <div class="bm-spot-title">Modo actual</div>
          <div class="bm-spot-value">${mode === 'modules' ? 'Navegación modular' : mode === 'file' ? 'Memoria del archivo' : 'Memoria workspace'}</div>
          <div class="bm-spot-meta">Agrupado por ${_sidebarState.groupBy}, orden ${_sidebarState.sort}</div>
        </div>
      </div>
      <div class="bm-spot-card">
        <div class="bm-spot-title">Hotspots de módulo</div>
        ${moduleHotspots.length ? moduleHotspots.map(item => `<div class="bm-spot-row"><span>${_escapeHtml(item.title)}</span><span>${item.count}</span></div>`).join('') : '<div class="bm-empty-inline">Sin hotspots todavía</div>'}
      </div>
      <div class="bm-spot-card">
        <div class="bm-spot-title">Riesgos recientes</div>
        ${risky.length ? risky.map(item => `<div class="bm-spot-row bm-spot-row-risk"><span>${_escapeHtml(item.label || _defaultBookmarkLabel(item))}</span><span>L${item.lineNumber}</span></div>`).join('') : '<div class="bm-empty-inline">Sin riesgos ni fallos registrados</div>'}
      </div>
      <div class="bm-spot-card">
        <div class="bm-spot-title">Actividad reciente</div>
        ${recent.length ? recent.map(item => `<div class="bm-spot-row"><span>${_escapeHtml(item.label || _defaultBookmarkLabel(item))}</span><span>${new Date(item.timestamp).toLocaleTimeString()}</span></div>`).join('') : '<div class="bm-empty-inline">Sin actividad reciente</div>'}
      </div>
    `;
  }

  function _topModuleHotspots(bookmarks) {
    const counts = new Map();
    for (const bookmark of bookmarks) {
      const key = bookmark.moduleName
        ? `${bookmark.moduleType || 'module'} ${bookmark.moduleName}`
        : bookmark.relativePath || _toRelativePath(bookmark.file);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([title, count]) => ({ title, count }))
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  }

  function _navigateToLocation(filePath, lineNumber, column, editor) {
    if (!filePath) return;
    if (filePath === _activeFile && editor) {
      editor.revealLineInCenter(lineNumber || 1);
      editor.setPosition({ lineNumber: lineNumber || 1, column: column || 1 });
      editor.focus();
      return;
    }

    document.dispatchEvent(new CustomEvent('synbio:open-file-location', {
      detail: {
        filePath: filePath,
        lineNumber: lineNumber || 1,
        column: column || 1,
      },
    }));
  }

  function _refreshSidebarIfReady() {
    if (_sidebarContainer) {
      _refreshSidebarList(_sidebarContainer, _lastEditor, _lastMonaco);
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §8 — CONTEXT EXTRACTION
     ═══════════════════════════════════════════════════════════════════════ */

  function _getContextInfo(model, lineNumber) {
    if (!model) return {};
    const text = model.getValue();
    const ast = parseAST(text);
    const breadcrumbs = computeBreadcrumbs(ast, lineNumber);

    let blockType = null;
    let blockName = null;
    let moduleType = null;
    let moduleName = null;
    let codonInfo = null;
    let sequenceRegion = null;

    const blockTrail = breadcrumbs.filter(seg => !seg.isProperty);
    if (blockTrail.length > 0) {
      moduleType = blockTrail[0].type;
      moduleName = blockTrail[0].name;
      blockType = blockTrail[blockTrail.length - 1].type;
      blockName = blockTrail[blockTrail.length - 1].name;
    }

    const lineText = model.getLineContent(lineNumber);
    const seqInlineMatch = lineText.match(/sequence\s+\w+\s*=\s*"([ACGTacgt]+)"/i) || lineText.match(/sequence\s*:\s*"?([ACGTacgt]{6,})"?/i);
    if (seqInlineMatch) {
      const dna = seqInlineMatch[1].toUpperCase();
      const numCodons = Math.floor(dna.length / 3);
      codonInfo = `${dna.length} nt, ${numCodons} codones`;
      sequenceRegion = `Región ${dna.slice(0, 12)}${dna.length > 12 ? '…' : ''}`;
      if (window.BioMultiCursor) {
        const orfs = window.BioMultiCursor.findORFs(dna);
        if (orfs.length > 0) codonInfo += `, ORF +${orfs[0].frame}`;
      }
    }

    return {
      blockType,
      blockName,
      moduleType,
      moduleName,
      codonInfo,
      sequenceRegion,
      crossLinks: _extractCrossLinks(lineText),
      relativePath: _toRelativePath(_activeFile),
    };
  }

  function _extractCrossLinks(lineText) {
    const links = [];
    const regex = /["']([^"']+\.(?:bio|bioscript|md|json|txt))["']/ig;
    let match = regex.exec(lineText || '');
    while (match) {
      links.push(match[1]);
      match = regex.exec(lineText || '');
    }
    return links;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §9 — EXPORT / IMPORT
     ═══════════════════════════════════════════════════════════════════════ */

  function _exportBookmarks() {
    const payload = {
      version: 2,
      workspaceRoot: _workspaceIndexMeta.rootPath,
      generatedAt: new Date().toISOString(),
      bookmarks: {},
    };

    for (const [file, bookmarks] of _bookmarksByFile.entries()) {
      if (bookmarks.length === 0) continue;
      payload.bookmarks[file] = bookmarks.map(bookmark => ({
        lineNumber: bookmark.lineNumber,
        column: bookmark.column,
        category: bookmark.category,
        label: bookmark.label,
        blockType: bookmark.blockType,
        blockName: bookmark.blockName,
        moduleType: bookmark.moduleType,
        moduleName: bookmark.moduleName,
        codonInfo: bookmark.codonInfo,
        sequenceRegion: bookmark.sequenceRegion,
        crossLinks: bookmark.crossLinks,
        relativePath: bookmark.relativePath,
        timestamp: bookmark.timestamp,
      }));
    }

    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'synbio-scientific-memory.json';
    anchor.click();
    URL.revokeObjectURL(url);

    _showNotification(`Exportadas ${getAllBookmarks().length} entradas científicas`);
  }

  function _importBookmarks(container, editor, monacoNS) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = event => {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = loadEvent => {
        try {
          const raw = JSON.parse(loadEvent.target.result);
          const dataset = raw && raw.bookmarks ? raw.bookmarks : raw;
          let count = 0;

          for (const [filePath, bookmarks] of Object.entries(dataset || {})) {
            const fileStore = _getBookmarks(filePath);
            for (const imported of bookmarks || []) {
              fileStore.push({
                id: _nextBookmarkId++,
                lineNumber: imported.lineNumber,
                column: imported.column || 1,
                category: _safeCategory(imported.category || 'generic'),
                label: imported.label || '',
                file: filePath,
                timestamp: imported.timestamp || Date.now(),
                blockType: imported.blockType || null,
                blockName: imported.blockName || null,
                moduleType: imported.moduleType || imported.blockType || null,
                moduleName: imported.moduleName || imported.blockName || null,
                codonInfo: imported.codonInfo || null,
                sequenceRegion: imported.sequenceRegion || null,
                crossLinks: imported.crossLinks || [],
                relativePath: imported.relativePath || _toRelativePath(filePath),
              });
              count++;
            }
            fileStore.sort((a, b) => a.lineNumber - b.lineNumber);
          }

          if (raw && raw.workspaceRoot && !_workspaceIndexMeta.rootPath) {
            _workspaceIndexMeta.rootPath = raw.workspaceRoot;
          }
          _refreshSidebarList(container, editor, monacoNS);
          updateGutterDecorations(editor, monacoNS);
          _showNotification(`Importadas ${count} entradas científicas`);
        } catch (err) {
          _showNotification('Error al importar memoria científica: ' + err.message);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §10 — MONACO EDITOR ACTIONS
     ═══════════════════════════════════════════════════════════════════════ */

  function registerEditorActions(editor, monacoNS) {
    if (!editor || !monacoNS) return;
    _lastEditor = editor;
    _lastMonaco = monacoNS;

    editor.addAction({
      id: 'bio.toggleBookmark',
      label: '🔖 Registrar en Memoria Científica',
      keybindings: [monacoNS.KeyMod.CtrlCmd | monacoNS.KeyCode.F2],
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 20,
      run: function (ed) {
        const pos = ed.getPosition();
        const model = ed.getModel();
        const extraInfo = _getContextInfo(model, pos.lineNumber);
        const bookmark = toggleBookmark(pos.lineNumber, pos.column, 'generic', '', extraInfo);
        updateGutterDecorations(ed, monacoNS);
        _refreshSidebarIfReady();
        _showNotification(bookmark ? `Entrada científica registrada en línea ${pos.lineNumber}` : `Entrada científica eliminada de línea ${pos.lineNumber}`);
      },
    });

    editor.addAction({
      id: 'bio.nextBookmark',
      label: '🔖 Siguiente Entrada Científica',
      keybindings: [monacoNS.KeyCode.F2],
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 21,
      run: function (ed) {
        const pos = ed.getPosition();
        const next = getNextBookmark(pos.lineNumber);
        if (next) _navigateToLocation(next.file, next.lineNumber, next.column, ed);
        else _showNotification('No hay entradas científicas en el archivo activo');
      },
    });

    editor.addAction({
      id: 'bio.prevBookmark',
      label: '🔖 Entrada Científica Anterior',
      keybindings: [monacoNS.KeyMod.Shift | monacoNS.KeyCode.F2],
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 22,
      run: function (ed) {
        const pos = ed.getPosition();
        const prev = getPrevBookmark(pos.lineNumber);
        if (prev) _navigateToLocation(prev.file, prev.lineNumber, prev.column, ed);
        else _showNotification('No hay entradas científicas en el archivo activo');
      },
    });

    editor.addAction({
      id: 'bio.clearBookmarks',
      label: '🔖 Limpiar Memoria del Archivo Activo',
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 23,
      run: function (ed) {
        clearAllBookmarks('file');
        updateGutterDecorations(ed, monacoNS);
        _refreshSidebarIfReady();
        _showNotification('Memoria del archivo activo eliminada');
      },
    });

    editor.addAction({
      id: 'bio.bookmarkHypothesis',
      label: '🧠 Registrar Hipótesis',
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 24,
      run: function (ed) { _addCategorizedBookmark(ed, monacoNS, 'hypothesis'); },
    });

    editor.addAction({
      id: 'bio.bookmarkDesignDecision',
      label: '📝 Registrar Decisión de Diseño',
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 25,
      run: function (ed) { _addCategorizedBookmark(ed, monacoNS, 'design-decision'); },
    });

    editor.addAction({
      id: 'bio.bookmarkRisk',
      label: '⚠️ Registrar Riesgo',
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 26,
      run: function (ed) { _addCategorizedBookmark(ed, monacoNS, 'risk'); },
    });

    editor.addAction({
      id: 'bio.bookmarkFailure',
      label: '⛔ Registrar Fallo',
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 27,
      run: function (ed) { _addCategorizedBookmark(ed, monacoNS, 'failure'); },
    });

    editor.addAction({
      id: 'bio.bookmarkPendingExperiment',
      label: '🧪 Registrar Experimento Pendiente',
      contextMenuGroupId: 'synbio_bookmarks',
      contextMenuOrder: 28,
      run: function (ed) { _addCategorizedBookmark(ed, monacoNS, 'pending-experiment'); },
    });

    let breadcrumbTimer = null;
    editor.onDidChangeCursorPosition(() => {
      if (breadcrumbTimer) clearTimeout(breadcrumbTimer);
      breadcrumbTimer = setTimeout(() => {
        updateBreadcrumbs(editor);
      }, 80);
    });

    editor.onDidChangeModelContent(() => {
      _astCacheVersion = -1;
      if (_syncTimer) clearTimeout(_syncTimer);
      _syncTimer = setTimeout(() => {
        const model = editor.getModel();
        if (!model) return;
        syncActiveDocument(_activeFile, model.getValue());
      }, 160);
    });

    editor.updateOptions({ glyphMargin: true });
    initBreadcrumbBar();
    updateBreadcrumbs(editor);
  }

  function _addCategorizedBookmark(editor, monacoNS, category) {
    const pos = editor.getPosition();
    const model = editor.getModel();
    const extraInfo = _getContextInfo(model, pos.lineNumber);
    const cat = CATEGORIES[category];
    addBookmark(pos.lineNumber, pos.column, category, '', extraInfo);
    updateGutterDecorations(editor, monacoNS);
    _refreshSidebarIfReady();
    _showNotification(`${cat.icon} ${cat.label} registrada en línea ${pos.lineNumber}`);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §11 — STYLES
     ═══════════════════════════════════════════════════════════════════════ */

  function injectStyles() {
    if (document.getElementById('bio-bookmarks-styles')) return;

    const categoryGlyphCss = Object.entries(CATEGORIES)
      .map(([key, category]) => `.bookmark-glyph-${key}::after { color: ${category.color}; }`)
      .join('\n');

    const style = document.createElement('style');
    style.id = 'bio-bookmarks-styles';
    style.textContent = `
      .bookmark-glyph {
        display: flex !important;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }
      .bookmark-glyph::after {
        content: '●';
        font-size: 10px;
        line-height: 1;
      }
      ${categoryGlyphCss}

      .breadcrumb-bar {
        display: flex;
        align-items: center;
        height: 24px;
        min-height: 24px;
        padding: 0 12px;
        background: #161b22;
        border-bottom: 1px solid #21262d;
        font-family: Cascadia Code, monospace;
        font-size: 11px;
        color: #8b949e;
        overflow: hidden;
        white-space: nowrap;
        user-select: none;
        flex-shrink: 0;
      }
      .breadcrumb-segment {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 5px;
        border-radius: 3px;
        cursor: pointer;
        transition: background 0.1s;
        max-width: 180px;
        overflow: hidden;
      }
      .breadcrumb-segment:hover {
        background: rgba(88,166,255,0.12);
        color: #e6edf3 !important;
      }
      .breadcrumb-icon {
        font-size: 11px;
        flex-shrink: 0;
      }
      .breadcrumb-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .breadcrumb-separator {
        color: #484f58;
        margin: 0 1px;
        font-size: 11px;
        flex-shrink: 0;
      }
      .bm-toggle-btn,
      .bm-secondary-btn {
        background: #21262d;
        border: 1px solid #30363d;
        color: #e6edf3;
        padding: 5px 8px;
        border-radius: 4px;
        cursor: pointer;
        font-size: 11px;
      }
      .bm-toggle-btn.is-active {
        background: #1f6feb;
        border-color: #1f6feb;
        color: #ffffff;
      }
      .sb-memory-shell {
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .bm-panel-card {
        background: linear-gradient(180deg, rgba(22,27,34,0.98), rgba(13,17,23,0.98));
        border: 1px solid #263345;
        border-radius: 14px;
        box-shadow: 0 18px 40px rgba(0,0,0,0.18);
        padding: 12px;
      }
      .sb-memory-hero {
        background:
          radial-gradient(circle at top right, rgba(31,111,235,0.24), transparent 35%),
          radial-gradient(circle at left bottom, rgba(63,185,80,0.18), transparent 30%),
          linear-gradient(135deg, #111827, #0d1117 58%, #111827);
      }
      .sb-kicker {
        color: #79c0ff;
        text-transform: uppercase;
        letter-spacing: 0.12em;
        font-size: 10px;
        font-weight: 800;
        margin-bottom: 6px;
      }
      .sb-memory-title {
        color: #e6edf3;
        font-size: 20px;
        font-weight: 800;
        line-height: 1.05;
        margin-bottom: 6px;
      }
      .sb-memory-subtitle,
      .bm-helper-copy,
      .bm-empty-state,
      .bm-empty-inline {
        color: #9fb0c3;
        font-size: 11px;
        line-height: 1.5;
      }
      .sb-memory-actions,
      .bm-quick-actions,
      .bm-view-switch,
      .bm-composer-grid {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .bm-view-switch { gap: 6px; }
      .bm-toolbar-grid,
      .bm-two-column,
      .bm-spotlight-grid,
      .bm-stats-grid {
        display: grid;
        gap: 10px;
      }
      .bm-toolbar-grid { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
      .bm-two-column { grid-template-columns: minmax(0, 1.75fr) minmax(260px, 0.95fr); }
      .bm-spotlight-grid,
      .bm-stats-grid { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }
      .bm-control {
        width: 100%;
        background: #0f1722;
        border: 1px solid #2f3a49;
        color: #e6edf3;
        padding: 10px 12px;
        border-radius: 12px;
        font-size: 11px;
        outline: none;
      }
      .bm-control:focus {
        border-color: #58a6ff;
        box-shadow: 0 0 0 3px rgba(88,166,255,0.12);
      }
      .bm-field-label,
      .bm-section-title {
        color: #9ecbff;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        font-size: 10px;
        font-weight: 800;
        margin-bottom: 6px;
      }
      .bm-section-title { margin-bottom: 10px; }
      .bm-primary-btn,
      .bm-secondary-btn,
      .bm-toggle-btn {
        border-radius: 999px;
        padding: 8px 12px;
        font-size: 11px;
        font-weight: 700;
        transition: transform 120ms ease, border-color 120ms ease, background 120ms ease;
      }
      .bm-primary-btn:hover,
      .bm-secondary-btn:hover,
      .bm-toggle-btn:hover { transform: translateY(-1px); }
      .bm-primary-btn {
        background: linear-gradient(135deg, #1f6feb, #3584ff);
        border: 1px solid #2c6de0;
        color: #fff;
        cursor: pointer;
      }
      .bm-warn-btn { color: #f0b35e; }
      .bm-danger-btn { color: #ff8e86; }
      .bm-stats-card strong { color: #e6edf3; }
      .bm-main-list {
        max-height: calc(100vh - 360px);
        overflow-y: auto;
        min-height: 280px;
        border: 1px solid #21262d;
        border-radius: 12px;
        background: #0d1117;
        padding: 8px;
      }
      .bm-group-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        margin-bottom: 8px;
        background: #161b22;
        border: 1px solid #21262d;
        border-radius: 10px;
      }
      .bm-category-badge {
        width: 34px;
        height: 34px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 10px;
        border: 1px solid #2f3a49;
        background: rgba(17,24,39,0.88);
        font-size: 15px;
        flex-shrink: 0;
      }
      .bm-mini-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 8px;
        border-radius: 999px;
        border: 1px solid #2f3a49;
        background: #111827;
        color: #9fb0c3;
        font-size: 10px;
        white-space: nowrap;
      }
      .bm-mini-pill-link {
        color: #79c0ff;
        border-color: rgba(121,192,255,0.28);
      }
      .bm-spotlight-panel { display: grid; gap: 10px; }
      .bm-spot-card {
        border: 1px solid #223041;
        border-radius: 12px;
        background: linear-gradient(180deg, rgba(15,23,34,0.96), rgba(13,17,23,0.96));
        padding: 10px;
      }
      .bm-spot-title {
        color: #9ecbff;
        font-size: 10px;
        font-weight: 800;
        text-transform: uppercase;
        margin-bottom: 6px;
        letter-spacing: 0.08em;
      }
      .bm-spot-value {
        color: #e6edf3;
        font-size: 12px;
        font-weight: 700;
        margin-bottom: 4px;
      }
      .bm-spot-meta {
        color: #8b9bb0;
        font-size: 10px;
        line-height: 1.45;
      }
      .bm-spot-row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        color: #d7e3f0;
        font-size: 10px;
        padding: 6px 0;
        border-bottom: 1px solid rgba(47,58,73,0.55);
      }
      .bm-spot-row:last-child { border-bottom: none; }
      .bm-spot-row-risk span:first-child { color: #ffb4ad; }
      @media (max-width: 900px) {
        .bm-two-column { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §12 — UTILITY
     ═══════════════════════════════════════════════════════════════════════ */

  function _escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _showNotification(message) {
    const pane = document.querySelector('#pane-output');
    if (pane) {
      const div = document.createElement('div');
      div.className = 'output-line info';
      const ts = new Date().toLocaleTimeString();
      div.textContent = `[${ts}] [ScientificMemory] ${message}`;
      pane.appendChild(div);
      pane.scrollTop = pane.scrollHeight;
    }

    const statusMsg = document.querySelector('#statusMessage');
    if (statusMsg) {
      statusMsg.textContent = message;
      setTimeout(() => {
        if (statusMsg.textContent === message) statusMsg.textContent = '';
      }, 4000);
    }
  }

  function setSidebarContainer(container) {
    _sidebarContainer = container;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     §13 — PUBLIC API
     ═══════════════════════════════════════════════════════════════════════ */

  return {
    addBookmark,
    removeBookmark,
    toggleBookmark,
    clearAllBookmarks,
    getAllBookmarks,
    getNextBookmark,
    getPrevBookmark,
    setActiveFile,
    setWorkspaceRoot,
    syncActiveDocument,
    syncWorkspaceIndex,
    CATEGORIES,
    parseAST,
    computeBreadcrumbs,
    updateBreadcrumbs,
    initBreadcrumbBar,
    ELEMENT_ICONS,
    updateGutterDecorations,
    renderSidebar,
    setSidebarContainer,
    registerEditorActions,
    injectStyles,
  };

})();