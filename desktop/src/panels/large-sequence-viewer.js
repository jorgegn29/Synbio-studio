window.LargeSequenceViewer = (() => {
  'use strict';

  const LINE_HEIGHT = 22;
  const DEFAULT_BASES_PER_LINE = 80;
  const sequenceDecoder = typeof TextDecoder === 'function' ? new TextDecoder('utf-8') : null;

  let panel = null;
  let viewport = null;
  let content = null;
  let spacer = null;
  let summary = null;
  let jumpInput = null;
  let searchInput = null;
  let searchResults = null;
  let densitySelect = null;
  let currentFile = null;
  let currentMeta = null;
  let renderToken = 0;
  let visible = false;
  let lastSearchQuery = '';

  function ensureStyles() {
    if (document.getElementById('lsv-styles')) return;
    const style = document.createElement('style');
    style.id = 'lsv-styles';
    style.textContent = `
      .lsv-panel { position:absolute; inset:0; display:none; flex-direction:column; background:#0d1117; color:#e6edf3; min-width:0; }
      .lsv-toolbar { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 16px; border-bottom:1px solid #30363d; background:#11161d; }
      .lsv-toolbar-left, .lsv-toolbar-right { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
      .lsv-title { font-weight:700; font-size:14px; }
      .lsv-meta { color:#8b949e; font-size:12px; }
      .lsv-input, .lsv-select { background:#0d1117; color:#e6edf3; border:1px solid #30363d; border-radius:6px; padding:6px 10px; font-size:12px; }
      .lsv-button { background:#1f6feb; color:#fff; border:none; border-radius:6px; padding:6px 10px; cursor:pointer; font-size:12px; }
      .lsv-button.secondary { background:#21262d; color:#c9d1d9; }
      .lsv-layout { display:grid; grid-template-columns:minmax(0,1fr) 320px; flex:1; min-height:0; }
      .lsv-main { position:relative; min-width:0; min-height:0; }
      .lsv-viewport { position:relative; overflow:auto; height:100%; font-family:'Cascadia Code','JetBrains Mono',Consolas,monospace; font-size:12px; }
      .lsv-spacer { position:relative; width:100%; }
      .lsv-content { position:absolute; left:0; right:0; top:0; }
      .lsv-line { display:grid; grid-template-columns:96px minmax(0,1fr); align-items:center; height:${LINE_HEIGHT}px; padding:0 16px; white-space:pre; }
      .lsv-line:nth-child(odd) { background:rgba(255,255,255,0.015); }
      .lsv-coord { color:#8b949e; }
      .lsv-seq { overflow:hidden; text-overflow:clip; letter-spacing:0.4px; }
      .lsv-side { border-left:1px solid #30363d; display:flex; flex-direction:column; min-height:0; background:#0f141a; }
      .lsv-side-section { padding:12px 14px; border-bottom:1px solid #21262d; }
      .lsv-side-title { font-size:11px; letter-spacing:0.08em; text-transform:uppercase; color:#8b949e; margin-bottom:8px; }
      .lsv-results { overflow:auto; min-height:0; flex:1; }
      .lsv-hit { width:100%; text-align:left; border:none; background:transparent; color:#c9d1d9; padding:10px 14px; border-bottom:1px solid #21262d; cursor:pointer; }
      .lsv-hit:hover { background:#161b22; }
      .lsv-hit-pos { color:#58a6ff; font-weight:700; display:block; margin-bottom:4px; }
      .lsv-hit-preview { font-family:'Cascadia Code','JetBrains Mono',Consolas,monospace; font-size:11px; color:#8b949e; }
      .lsv-empty { color:#8b949e; font-size:12px; padding:14px; }
      .lsv-badge { display:inline-flex; align-items:center; gap:6px; background:#161b22; border:1px solid #30363d; border-radius:999px; padding:5px 10px; font-size:12px; color:#c9d1d9; }
      @media (max-width: 1100px) { .lsv-layout { grid-template-columns:minmax(0,1fr); } .lsv-side { border-left:none; border-top:1px solid #30363d; max-height:240px; } }
    `;
    document.head.appendChild(style);
  }

  function formatInt(value) {
    return new Intl.NumberFormat('es-ES').format(value || 0);
  }

  function groupSequence(sequence) {
    return sequence.replace(/(.{10})/g, '$1 ').trimEnd();
  }

  function decodeSequencePayload(windowResult) {
    if (!windowResult) return '';
    if (typeof windowResult.sequence === 'string') return windowResult.sequence;
    if (!windowResult.buffer || !Number.isFinite(windowResult.byteLength)) return '';

    const bytes = new Uint8Array(windowResult.buffer, 0, windowResult.byteLength);
    if (sequenceDecoder) return sequenceDecoder.decode(bytes);

    let sequence = '';
    for (let index = 0; index < bytes.length; index += 1) {
      sequence += String.fromCharCode(bytes[index]);
    }
    return sequence;
  }

  async function fetchSequenceWindow(startBase, fetchLength) {
    if (window.synbio?.sequenceGetWindowShared) {
      return window.synbio.sequenceGetWindowShared(currentFile.path, startBase, fetchLength);
    }
    return window.synbio.sequenceGetWindow(currentFile.path, startBase, fetchLength);
  }

  function ensurePanel() {
    if (panel) return;
    ensureStyles();
    panel = document.createElement('section');
    panel.className = 'lsv-panel';
    panel.innerHTML = `
      <div class="lsv-toolbar">
        <div class="lsv-toolbar-left">
          <div>
            <div class="lsv-title">Long Sequence Viewer</div>
            <div class="lsv-meta" id="lsv-summary">Sin secuencia cargada.</div>
          </div>
          <span class="lsv-badge" id="lsv-format-badge">virtualizado</span>
        </div>
        <div class="lsv-toolbar-right">
          <input class="lsv-input" id="lsv-jump" type="number" min="1" step="1" placeholder="Ir a base" />
          <button class="lsv-button secondary" id="lsv-jump-btn">Ir</button>
          <select class="lsv-select" id="lsv-density">
            <option value="50">50 bp/línea</option>
            <option value="80" selected>80 bp/línea</option>
            <option value="120">120 bp/línea</option>
            <option value="240">240 bp/línea</option>
          </select>
        </div>
      </div>
      <div class="lsv-layout">
        <div class="lsv-main">
          <div class="lsv-viewport" id="lsv-viewport">
            <div class="lsv-spacer" id="lsv-spacer">
              <div class="lsv-content" id="lsv-content"></div>
            </div>
          </div>
        </div>
        <aside class="lsv-side">
          <div class="lsv-side-section">
            <div class="lsv-side-title">Búsqueda indexada</div>
            <div style="display:flex; gap:8px;">
              <input class="lsv-input" id="lsv-search" type="text" placeholder="Motivo / subsecuencia ACGT" style="flex:1;" />
              <button class="lsv-button" id="lsv-search-btn">Buscar</button>
            </div>
          </div>
          <div class="lsv-results" id="lsv-results">
            <div class="lsv-empty">Indexa la secuencia y lanza búsquedas exactas sin cargar millones de bases en Monaco.</div>
          </div>
        </aside>
      </div>
    `;

    const mainContent = document.querySelector('.main-content');
    if (!mainContent) throw new Error('No se encontro .main-content para LongSequenceViewer');
    mainContent.appendChild(panel);

    viewport = panel.querySelector('#lsv-viewport');
    content = panel.querySelector('#lsv-content');
    spacer = panel.querySelector('#lsv-spacer');
    summary = panel.querySelector('#lsv-summary');
    jumpInput = panel.querySelector('#lsv-jump');
    searchInput = panel.querySelector('#lsv-search');
    searchResults = panel.querySelector('#lsv-results');
    densitySelect = panel.querySelector('#lsv-density');

    viewport.addEventListener('scroll', () => {
      renderVisibleWindow();
    });

    panel.querySelector('#lsv-jump-btn').addEventListener('click', () => {
      const base = Number(jumpInput.value || 1);
      jumpToBase(base - 1);
    });

    panel.querySelector('#lsv-search-btn').addEventListener('click', () => {
      runSearch();
    });

    searchInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') runSearch();
    });

    densitySelect.addEventListener('change', () => {
      if (!currentMeta) return;
      updateViewportMetrics();
      jumpToBase(viewport.scrollTop / LINE_HEIGHT * currentMeta.lineBases);
    });

    window.addEventListener('resize', () => {
      if (visible) renderVisibleWindow();
    });
  }

  function hideEditorSurfaces() {
    const ids = ['welcomeScreen', 'editorContainer', 'circuitCanvasContainer', 'toolPanelContainer'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
  }

  function updateViewportMetrics() {
    currentMeta.lineBases = Number(densitySelect.value || DEFAULT_BASES_PER_LINE);
    const totalLines = Math.ceil(currentMeta.sequenceLength / currentMeta.lineBases);
    spacer.style.height = `${totalLines * LINE_HEIGHT}px`;
  }

  async function renderVisibleWindow() {
    if (!panel || !currentFile || !currentMeta) return;
    const token = ++renderToken;
    const lineBases = currentMeta.lineBases;
    const viewportHeight = viewport.clientHeight || 600;
    const visibleLines = Math.ceil(viewportHeight / LINE_HEIGHT) + 10;
    const firstLine = Math.max(0, Math.floor(viewport.scrollTop / LINE_HEIGHT) - 5);
    const startBase = firstLine * lineBases;
    const fetchLength = visibleLines * lineBases;

    const windowResult = await fetchSequenceWindow(startBase, fetchLength);
    if (!windowResult.success || token !== renderToken) return;

    const lines = [];
    const sequence = decodeSequencePayload(windowResult);
    for (let offset = 0; offset < sequence.length; offset += lineBases) {
      const lineIndex = firstLine + Math.floor(offset / lineBases);
      const lineStart = startBase + offset;
      const lineSeq = sequence.slice(offset, offset + lineBases);
      lines.push(`
        <div class="lsv-line" data-line="${lineIndex}">
          <div class="lsv-coord">${formatInt(lineStart + 1)}</div>
          <div class="lsv-seq">${groupSequence(lineSeq)}</div>
        </div>
      `);
    }

    content.style.transform = `translateY(${firstLine * LINE_HEIGHT}px)`;
    content.innerHTML = lines.join('');
  }

  function jumpToBase(baseIndex) {
    if (!currentMeta) return;
    const safeBase = Math.max(0, Math.min(currentMeta.sequenceLength - 1, Number(baseIndex) || 0));
    const line = Math.floor(safeBase / currentMeta.lineBases);
    viewport.scrollTop = line * LINE_HEIGHT;
    renderVisibleWindow();
  }

  function renderResults(results) {
    if (!results.length) {
      searchResults.innerHTML = '<div class="lsv-empty">Sin coincidencias exactas para la consulta.</div>';
      return;
    }

    searchResults.innerHTML = results.map(hit => {
      const marked = hit.preview.replace(lastSearchQuery, `<mark>${lastSearchQuery}</mark>`);
      return `
        <button class="lsv-hit" data-position="${hit.position}">
          <span class="lsv-hit-pos">Base ${formatInt(hit.position + 1)}</span>
          <span class="lsv-hit-preview">${marked}</span>
        </button>
      `;
    }).join('');

    searchResults.querySelectorAll('.lsv-hit').forEach(button => {
      button.addEventListener('click', () => {
        jumpToBase(Number(button.dataset.position || 0));
      });
    });
  }

  async function runSearch() {
    if (!currentFile) return;
    lastSearchQuery = String(searchInput.value || '').toUpperCase().replace(/[^ACGTN]/g, '');
    if (!lastSearchQuery) {
      searchResults.innerHTML = '<div class="lsv-empty">Introduce una subsecuencia exacta en A/C/G/T/N.</div>';
      return;
    }
    searchResults.innerHTML = '<div class="lsv-empty">Buscando en indice k-mer…</div>';
    const result = await window.synbio.sequenceSearch(currentFile.path, lastSearchQuery, 250);
    if (!result.success) {
      searchResults.innerHTML = `<div class="lsv-empty">Error en busqueda: ${result.error}</div>`;
      return;
    }
    renderResults(result.matches || []);
  }

  async function showFile(file) {
    ensurePanel();
    currentFile = file;
    hideEditorSurfaces();
    panel.style.display = 'flex';
    visible = true;

    const meta = file.sequenceMeta?.storePath ? file.sequenceMeta : await window.synbio.sequenceEnsureIndexed(file.path);
    if (!meta.success) {
      summary.textContent = `Error indexando secuencia: ${meta.error}`;
      searchResults.innerHTML = '<div class="lsv-empty">No se pudo inicializar el indice de secuencia.</div>';
      return;
    }

    currentMeta = { ...meta, lineBases: Number(densitySelect.value || DEFAULT_BASES_PER_LINE) };
    file.sequenceMeta = meta;
    summary.textContent = `${file.name} · ${meta.format.toUpperCase()} · ${formatInt(meta.sequenceLength)} bp · chunk ${formatInt(meta.chunkSize)} · indice ${meta.kmerSize}-mer`;
    panel.querySelector('#lsv-format-badge').textContent = `${meta.header || meta.format}`;
    updateViewportMetrics();
    jumpToBase(0);
  }

  function hide() {
    if (!panel) return;
    panel.style.display = 'none';
    visible = false;
  }

  function isVisible() {
    return visible;
  }

  return {
    showFile,
    hide,
    isVisible,
    jumpToBase,
  };
})();
